"""Fixed, role-checked investigation actions; no caller-authored prompts or SQL."""
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from .caseflow import REQUIRED_POLICIES
from .communication import draft_update
from .operations import role_to_ai


class InvestigationAction(BaseModel):
    model_config = ConfigDict(extra='forbid')
    action: Literal['full_review', 'risk', 'related_reports', 'rules', 'draft_update']
    asset_id: str = Field(pattern=r'^[FT]-[0-9]{2}$')
    complaint_id: str | None = Field(default=None, pattern=r'^C-[0-9]+$', max_length=40)
    language: Literal['en', 'te'] = 'en'


ACCESS = {
    'full_review': ('admin', 'manager'),
    'risk': ('admin', 'manager', 'engineer'),
    'related_reports': ('admin', 'manager', 'support'),
    'rules': ('admin', 'manager', 'engineer', 'support'),
    'draft_update': ('admin', 'manager', 'support'),
}


def create_router(authorize, engine, operations, data, workflow):
    router = APIRouter(prefix='/api/investigations', tags=['Investigations'])

    @router.post('/actions')
    def run_action(payload: InvestigationAction, request: Request):
        user = authorize(request, *ACCESS[payload.action])
        asset = payload.asset_id
        # Match the workflow's source lock order so context and findings use the
        # same canonical records. Read audit entries are excluded from its hash.
        with workflow.source_lock, operations._lock, workflow.workspace._lock:
            try:
                if not data.capacity(asset).get('verified_data'):
                    raise ValueError()
            except (KeyError, ValueError):
                raise HTTPException(422, 'Choose an available network asset') from None
            complaint = None
            if payload.complaint_id:
                if user['role'] == 'engineer':
                    raise HTTPException(403, 'Complaint records are not available to this role')
                complaint = operations.get_complaint(payload.complaint_id)
                if not complaint:
                    raise HTTPException(404, 'Complaint not found')
                if asset not in {complaint.get('asset'), complaint.get('feeder')}:
                    raise HTTPException(409, 'The complaint maps to another asset. Check its recorded mapping.')
            if payload.action == 'draft_update' and not complaint:
                raise HTTPException(422, 'Select a complaint before preparing an update')
            if payload.action == 'rules':
                retrieval = engine.retrieve(f'{asset} operating limits escalation outage procedures communication',
                                            role_to_ai(user['role']), required_policies=REQUIRED_POLICIES)
                result = {
                    'answer': 'Check the dated sources below. Outdated or conflicting rules need staff review.',
                    'route': ['retrieval_only'], 'evidence': retrieval['results'],
                    'retrieval_method': retrieval['retrieval_method'], 'embedding': retrieval.get('embedding'),
                    'staff_review_required': retrieval['review_required'],
                    'conflicts': ['Rules have conflicting versions'] if retrieval.get('conflict') else [],
                    'agent_results': [], 'handoff_trace': [], 'case_brief': None,
                    'mode': 'local-deterministic',
                }
            else:
                reference = f" report {complaint['id']}" if complaint else ''
                questions = {
                    'full_review': f'{asset} forecast, low voltage complaints, field note and maintenance',
                    'risk': f'{asset} load demand forecast capacity weather overload alerts',
                    'related_reports': f'{asset}{reference} low voltage complaints location mapping and field evidence',
                    'draft_update': f'{asset}{reference} complaint field evidence and communication guidelines',
                }
                try:
                    result = engine.run(questions[payload.action], role_to_ai(user['role']))
                except (KeyError, ValueError):
                    raise HTTPException(422, 'Evidence for this asset is unavailable') from None
            if payload.action == 'draft_update':
                result['draft_update'] = draft_update(complaint, payload.language)
            result['context'] = {'action': payload.action, 'asset_id': asset,
                                 'complaint_id': complaint['id'] if complaint else None,
                                 'checked_at': datetime.now(timezone.utc).isoformat(),
                                 'input_fingerprint': workflow._fingerprint(),
                                 'synthetic': True}
            operations.add_audit(user, 'investigation.' + payload.action, 'success', asset)
            return result

    return router
