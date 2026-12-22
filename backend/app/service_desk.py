"""Customer intake and a human-approved, versioned complaint lifecycle."""
from __future__ import annotations

import io
import os
from pathlib import Path
import sqlite3
import uuid
import warnings
from copy import deepcopy

from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from .complaint_intake import ComplaintIntake, ComplaintRecommendation, ComplaintRouting
from .operations import now_iso
from .safety import mask_pii

STAFF = ('admin', 'manager', 'engineer', 'support')


class Intake(BaseModel):
    message: str = Field(min_length=10, max_length=1000)
    location: str = Field(min_length=1, max_length=200)
    service_number: str = Field(default='', max_length=64)
    issue: str = Field(default='Low voltage', pattern='^(Low voltage|Power Cut|Meter Issue|Damaged Supply Equipment|Other)$')


class Decision(BaseModel):
    action: str = Field(pattern='^(recommend|advance|prepare_draft|approve|request_evidence)$')
    version: int = Field(ge=1)
    note: str = Field(default='', max_length=1500)
    assignee_id: str = Field(default='', max_length=120)
    evidence_verified: bool = False


class MappingDecision(BaseModel):
    version: int = Field(ge=1)
    service_number: str = Field(min_length=1, max_length=64)
    verification_note: str = Field(min_length=10, max_length=1500)


def safe_photo(content):
    if not content or len(content) > 5 * 1024 * 1024:
        raise ValueError('Upload a JPEG or PNG photo up to 5 MB')
    from PIL import Image, ImageOps
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(content)) as image:
                if image.format not in {'JPEG', 'PNG'} or image.width * image.height > 20000000:
                    raise ValueError('Use a JPEG or PNG below 20 megapixels')
                image.load()
                clean = ImageOps.exif_transpose(image).convert('RGB')
                output = io.BytesIO()
                clean.save(output, format='JPEG', quality=88)
                return output.getvalue()
    except (OSError, SyntaxError, Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise ValueError('The file is not a readable JPEG or PNG photo') from exc


def create_router(authorize, operations, workspace, rag, workbook, auth, audit):
    router = APIRouter(prefix='/api/service-desk', tags=['Complaint journey'])
    intake_form = ComplaintIntake()
    routing = ComplaintRouting()
    recommendations = ComplaintRecommendation(rag, workbook)
    configured = os.getenv('GRID_SENSE_PHOTOS_DB')
    if not configured and operations.db_path:
        configured = str(Path(operations.db_path).with_name('complaint-photos.sqlite'))
    if configured:
        Path(configured).parent.mkdir(parents=True, exist_ok=True)
    photo_db = sqlite3.connect(configured or ':memory:', check_same_thread=False)
    photo_db.execute('CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, complaint TEXT, content BLOB)')
    photo_db.commit()

    def raw(reference):
        row = operations.complaints.get(reference)
        if not row or not row.get('journey'):
            raise HTTPException(404, 'Service case not found')
        return row

    def allowed(row, user):
        if user['role'] == 'consumer' and row['owner_id'] != user['id']:
            raise HTTPException(403, 'This case belongs to another consumer')
        if user['role'] == 'technician' and row['journey'].get('assignee_id') != user['id']:
            raise HTTPException(403, 'This case is not assigned to you')

    def public(row, user):
        if user['role'] == 'consumer':
            return operations.consumer_view(row)
        result = operations.public(row)
        if user['role'] == 'technician':
            result['journey'].pop('recommendation', None)
        return result

    def owned_service(user, number):
        if user['role'] != 'consumer' or not number:
            return
        owned = {record['id'] for record in workspace.snapshot(user)['modules'][4]}
        sample = os.getenv('GRID_SENSE_CONSUMER_SAMPLE_SERVICE', 'SVC-00001') if user['id'] == 'USR-consumer' else ''
        if number not in owned and number != sample:
            raise HTTPException(403, 'Service is not assigned to this account')

    def event(row, user, stage, note=''):
        journey = row['journey']
        journey['stage'] = stage
        journey['version'] += 1
        journey['events'].append({'at': now_iso(), 'stage': stage, 'actor': user['role'], 'note': mask_pii(note)})
        row['updated_at'] = now_iso()

    @router.get('/context')
    def context(request: Request):
        user = authorize(request, *STAFF, 'consumer', 'technician')
        sample = os.getenv('GRID_SENSE_CONSUMER_SAMPLE_SERVICE', 'SVC-00001') if user['id'] == 'USR-consumer' else ''
        service = workbook.service(sample) if sample else None
        return {'role': user['role'], 'sample_service': sample, 'sample_location': service['locality'] if service else '',
                'workbook': workbook.report() if user['role'] in STAFF else {'active': workbook.active},
                'technicians': [{'id': person['id'], 'name': person['display_name']} for person in auth.users.values() if person['role'] == 'technician' and person['status'] == 'active'] if user['role'] in {'admin','manager'} else []}

    @router.post('/assistant')
    def assistant(payload: Intake, request: Request):
        user = authorize(request, 'consumer', 'support', 'admin', 'manager')
        owned_service(user, payload.service_number)
        return intake_form.prepare(payload, workbook.service(payload.service_number))

    @router.post('/intake', status_code=201)
    def intake(payload: Intake, request: Request):
        user = authorize(request, 'consumer', 'support', 'admin', 'manager')
        owned_service(user, payload.service_number)
        service = workbook.service(payload.service_number)
        created = operations.create_complaint(user, {
            'type': payload.issue, 'location': payload.location, 'description': payload.message,
            'service_number': payload.service_number,
        }, route=lambda row: routing.apply_mapping(row, service, payload.location))
        audit(user, 'service_desk.intake', 'success', created['id'])
        return public(created, user)

    @router.get('/queue')
    def queue(request: Request):
        user = authorize(request, *STAFF, 'consumer', 'technician')
        with operations._lock:
            rows = [row for row in operations.complaints.values() if row.get('journey')]
            if user['role'] == 'consumer':
                rows = [row for row in rows if row['owner_id'] == user['id']]
            if user['role'] == 'technician':
                rows = [row for row in rows if row['journey'].get('assignee_id') == user['id']]
            return {'items': [public(row, user) for row in sorted(rows, key=lambda row: row['updated_at'], reverse=True)]}

    @router.post('/{reference}/mapping')
    def mapping(reference: str, payload: MappingDecision, request: Request):
        user = authorize(request, 'admin','manager')
        service = workbook.service(payload.service_number)
        if not service or service['mapping_status'] != 'source_consistent':
            raise HTTPException(422, 'Select a service consistent with the source asset register')
        with operations._lock:
            row = raw(reference)
            if row['journey']['version'] != payload.version or row['journey']['stage'] not in {'staff_review','recommended'}:
                raise HTTPException(409, 'Refresh this case; mapping can be reviewed before field follow-up')
            row.update(asset='workbook:' + service['asset'], feeder='workbook:' + service['feeder'], location=service['locality'], village=service['locality'], area=service['area'],
                       mapping_status='service_match', mapping_review_required=False, mapping_source='supplied-workbook-admin-review')
            row['journey']['recommendation'] = None
            routing.apply_mapping(row, service, service['locality'])
            event(row, user, 'staff_review', payload.verification_note)
            operations._persist_locked()
            result = public(row, user)
        audit(user, 'service_desk.mapping_verified', 'success', reference)
        return result

    @router.post('/{reference}/decision')
    def decision(reference: str, payload: Decision, request: Request):
        user = authorize(request, 'admin', 'manager', 'engineer')
        if payload.action != 'recommend' and user['role'] not in {'admin', 'manager'}:
            raise HTTPException(403, 'An administrator or manager must approve this step')
        if payload.action == 'recommend':
            # Embed/retrieve outside the complaint lock so queues remain responsive.
            with operations._lock:
                snapshot = deepcopy(raw(reference))
                if snapshot['journey']['version'] != payload.version or snapshot['journey']['stage'] not in {'staff_review', 'recommended'}:
                    raise HTTPException(409, 'Refresh the case before preparing a recommendation')
            recommendation = recommendations.recommend(snapshot, user['role'])
        with operations._lock:
            row = raw(reference)
            if row['journey']['version'] != payload.version:
                raise HTTPException(409, 'Case changed; refresh before making a decision')
            journey = row['journey']
            stage = journey['stage']
            if payload.action == 'recommend':
                journey['recommendation'] = recommendation
                event(row, user, 'recommended', payload.note)
            elif payload.action == 'advance':
                if stage != 'recommended':
                    raise HTTPException(409, 'Prepare an evidence recommendation first')
                if row.get('mapping_review_required'):
                    raise HTTPException(409, 'Resolve the service/area mapping before field follow-up')
                technician = next((person for person in auth.users.values() if person['id'] == payload.assignee_id and person['role'] == 'technician' and person['status'] == 'active'), None)
                if not technician:
                    raise HTTPException(422, 'Select an active technician')
                if journey['recommendation'].get('source_fingerprint') != workbook.report().get('sha256'):
                    raise HTTPException(409, 'Workbook changed; prepare a fresh recommendation')
                journey['assignee_id'] = technician['id']
                row['status'] = 'Authorised field follow-up'
                event(row, user, 'field_followup', payload.note)
            elif payload.action == 'prepare_draft':
                if stage != 'photo_submitted' or not journey['photos']:
                    raise HTTPException(409, 'Technician completion evidence is required first')
                journey['draft'] = f'Draft completion update for {reference}: the assigned technician submitted a completion report for {row["location"]} with {len(journey["photos"])} photo(s). Authorised staff must verify the work and supply state. No restoration is confirmed by the photo alone.'
                row['status'] = 'Completion draft awaiting approval'
                event(row, user, 'resolution_draft', payload.note)
            elif payload.action == 'approve':
                if stage != 'resolution_draft' or not payload.evidence_verified or len(payload.note.strip()) < 10:
                    raise HTTPException(422, 'Review the completion draft, verify evidence and record your verification note')
                journey['approved_at'] = now_iso()
                journey['approved_by'] = user['id']
                journey['draft'] = f'Completion of complaint {reference} at {row["location"]} was accepted by authorised staff after reviewing the technician report and attached photos. Supply restoration status requires its own authorised confirmation.'
                row['status'] = 'Completion approved'
                event(row, user, 'completion_approved', payload.note)
            elif payload.action == 'request_evidence':
                if stage not in {'photo_submitted', 'resolution_draft'}:
                    raise HTTPException(409, 'No completion evidence is awaiting review')
                journey['draft'] = None
                row['status'] = 'Additional field evidence requested'
                event(row, user, 'field_followup', payload.note)
            operations._persist_locked()
            result = public(row, user)
        audit(user, 'service_desk.' + payload.action, 'success', reference)
        return result

    @router.post('/{reference}/photos', status_code=201)
    async def upload_photo(reference: str, request: Request, file: UploadFile = File(...)):
        user = authorize(request, 'technician')
        with operations._lock:
            row = raw(reference)
            allowed(row, user)
            if row['journey']['stage'] not in {'field_followup', 'photo_submitted'} or len(row['journey']['photos']) >= 6:
                raise HTTPException(409, 'This case cannot receive another completion photo')
        content = await file.read(5 * 1024 * 1024 + 1)
        try:
            clean = await run_in_threadpool(safe_photo, content)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        with operations._lock:
            row = raw(reference)
            allowed(row, user)
            if row['journey']['stage'] not in {'field_followup', 'photo_submitted'} or len(row['journey']['photos']) >= 6:
                raise HTTPException(409, 'Case changed during upload; refresh')
            photo_id = uuid.uuid4().hex
            with photo_db:
                photo_db.execute('INSERT INTO photos VALUES (?,?,?)', (photo_id, reference, clean))
            row['journey']['photos'].append({'id': photo_id, 'at': now_iso(), 'mime': 'image/jpeg'})
            row['status'] = 'Technician evidence awaiting admin review'
            event(row, user, 'photo_submitted', 'Completion photo submitted; content has not been verified.')
            operations._persist_locked()
            result = public(row, user)
        audit(user, 'service_desk.photo', 'success', reference)
        return result

    @router.get('/{reference}/photos/{photo_id}')
    def photo(reference: str, photo_id: str, request: Request):
        user = authorize(request, 'admin','manager','engineer','technician')
        with operations._lock:
            row = raw(reference)
            allowed(row, user)
            if not any(photo['id'] == photo_id for photo in row['journey']['photos']):
                raise HTTPException(404, 'Photo not found')
            image = photo_db.execute('SELECT content FROM photos WHERE id=? AND complaint=?', (photo_id, reference)).fetchone()
        if not image:
            raise HTTPException(404, 'Photo not found')
        return Response(image[0], media_type='image/jpeg', headers={'Cache-Control':'no-store','Content-Disposition':'inline; filename="evidence.jpg"'})

    return router
