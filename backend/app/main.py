from __future__ import annotations
import asyncio
import json
from contextlib import asynccontextmanager
import hmac
import logging
import os
import secrets
import sqlite3
from pathlib import Path
from threading import RLock
import uuid
from fastapi import FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator
from .rag.rag_engine import RAGEngine
from .communication import draft_update
from .data_factory import create_data_service
from .email_verification import EmailVerification
from .operations import AuthService, CSRF_COOKIE, OperationsStore, SESSION_COOKIE, draft_is_safe, role_to_ai
from .rag.ingestion import Chunk, IngestionError
from .rag.retriever import DocumentStore
from .agents.agent_tools import RestrictedToolRegistry
from .workspace import WorkspaceError, WorkspaceStore
from .orchestration.workflow import CaseWorkflow
from .rag.embeddings import _embedding_model

logger = logging.getLogger(__name__)


class LiveCaseCreate(BaseModel):
    asset_id: str = Field(default="F-12", pattern=r"^[FT]-[0-9]{2}$")


class LiveCaseReview(BaseModel):
    generation: int = Field(ge=1)
    decision: str = Field(pattern=r"^(request_evidence|accept_recommendation|reject_recommendation)$")


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    role: str = "operator"


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=256)


class VerifyEmailRequest(BaseModel):
    challenge_id: str = Field(min_length=43, max_length=43, pattern=r"^[A-Za-z0-9_-]+$")
    code: str = Field(pattern=r"^[0-9]{6}$")


class RegisterRequest(BaseModel):
    model_config = {'extra': 'forbid'}
    username: str = Field(min_length=3, max_length=40, pattern=r'^[A-Za-z0-9][A-Za-z0-9_.-]+$')
    display_name: str = Field(min_length=2, max_length=80)
    email: str = Field(min_length=5, max_length=254, pattern=r'^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$')
    password: str = Field(min_length=10, max_length=128)

    @field_validator('display_name')
    @classmethod
    def meaningful_name(cls, value):
        if len(value.strip()) < 2:
            raise ValueError('Enter your name')
        return value.strip()


class AccountDeleteRequest(BaseModel):
    model_config = {'extra': 'forbid'}
    password: str = Field(min_length=8, max_length=256)
    confirmation: str = Field(pattern=r'^DELETE$')


class ComplaintCreate(BaseModel):
    type: str = Field(pattern=r"^(Power [Cc]ut|Low [Vv]oltage|High Voltage|Transformer Fault|Feeder Fault|Meter [Ii]ssue|Meter Problem|Damaged Supply Equipment|Equipment damage|Electricity Connection Issue|Billing-Related Query|Incorrect Meter Reading|New Connection Request|Load Enhancement|Load Reduction|Meter Inspection|Meter Replacement|Name Correction|Address Update|Service Feedback|Other)$")
    location: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=10, max_length=1000)
    service_number: str | None = Field(default=None, max_length=64)


class EscalationDraft(BaseModel):
    draft: str = Field(min_length=10, max_length=1500)


class ConsumerFollowup(BaseModel):
    kind: str = Field(pattern=r"^(Additional information|Request an update|Service feedback|Request reopening)$")
    note: str = Field(default="", max_length=600)


class FieldNote(BaseModel):
    note: str = Field(min_length=1, max_length=1500)
    verification: str = Field(default="observation", pattern="^observation$")


class TaskStatus(BaseModel):
    status: str = Field(pattern=r"^(In progress|Inspection complete|Blocked)$")


class ReviewDecision(BaseModel):
    decision: str = Field(pattern=r"^(request_evidence|approve_review|reject_review)$")


class EvidenceConfirmation(BaseModel):
    state: str = Field(pattern=r"^(authorized_confirmed|confirmed_outage|confirmed_restoration)$")
    confirmation_source: str = Field(min_length=3, max_length=300)
    evidence_refs: list[str] = Field(min_length=1, max_length=12)
    evidence_verified: bool = False

    @field_validator("evidence_refs")
    @classmethod
    def nonempty_evidence_refs(cls, values):
        cleaned = [str(value).strip() for value in values]
        if not cleaned or any(not value or len(value) > 160 for value in cleaned):
            raise ValueError("evidence_refs must contain non-empty identifiers")
        return cleaned


class WorkspaceRecord(BaseModel):
    record: dict[str, str]


def create_app() -> FastAPI:
    store = DocumentStore(max_bytes=int(os.getenv("GRID_SENSE_MAX_UPLOAD_MB", "10")) * 1024 * 1024, db_path=os.getenv('GRID_SENSE_RAG_DB') or None)
    store.add(Chunk("OPS-001", "Feeder and transformer map", "2026.1", "2026-01-15", "row 12", "F-12 serves Village A/T-04 and Village B/T-03; Village C/T-09 is on F-08.", "mapping"))
    store.add(Chunk("LIMIT-001", "Operating limits", "2026.1", "2026-02-01", "page 3", "Normal operating limit is 100 percent capacity; predicted overload requires staff review.", "operating-limit"))
    store.add(Chunk("LIMIT-OLD", "Operating limits", "2024.2", "2024-02-01", "page 2", "Old operating limit is 90 percent capacity; supersession is unclear in this fixture.", "operating-limit", "stale"))
    store.add(Chunk("ESC-001", "Escalation rules", "2025.1", "2025-02-01", "page 4", "Escalate critical service, conflicting asset evidence, stale rules, or unverified restoration to staff.", "escalation"))
    store.add(Chunk("OUT-001", "Outage procedure", "2026.1", "2026-03-01", "page 2", "Only authorised staff may approve switching, dispatch, public communication, or restoration confirmation.", "outage-procedure"))
    store.add(Chunk("COMMS-001", "Communication guidelines", "2026.1", "2026-03-05", "page 1", "Use masked personal information and label drafts; do not claim an unverified restoration.", "communication"))
    data_service = create_data_service()
    email_verification = EmailVerification()
    auth = AuthService(email_verification_required=email_verification.enabled)
    operations = OperationsStore()
    if hasattr(data_service, 'analytics'):
        operations.service_registry = {row['service_id']: {**row, 'mapping_source': 'synthetic-service-record'} for row in data_service.analytics.bundle['services']}
    workspace = WorkspaceStore(operations=operations)
    operations.service_registry.update(workspace.connection_registry())
    if hasattr(data_service, 'analytics'):
        from .integration import IntegratedData, seed_operational_reports
        seed_operational_reports(operations, data_service.analytics)
        data_service = IntegratedData(data_service.analytics, operations, workspace)
    else:
        from .operational_data import OperationalEvidence
        data_service = OperationalEvidence(data_service, operations, workspace)
    from .central_evidence import evidence_chunks
    from .workbook_data import WorkbookData
    workbook_data = WorkbookData(os.getenv('GRID_SENSE_WORKBOOK_DB'))
    store.source_fingerprint = lambda: workbook_data.report().get('sha256')
    def central_evidence(query, role):
        if 'workbook:' in query.casefold():
            return workbook_data.evidence(query, role)
        return evidence_chunks(query, role, data_service)
    store.evidence_provider = central_evidence
    engine = RAGEngine(store, RestrictedToolRegistry(data_service=data_service, workbook=workbook_data))
    workflow = CaseWorkflow(engine, operations, workspace, store)

    @asynccontextmanager
    async def lifespan(app):
        if os.getenv('GRID_SENSE_DEMO_WARMUP', '1') == '1':
            logger.info('Warming local RAG and complaint embeddings before startup completes')
            app.state.rag_warmup = await run_in_threadpool(engine.warm_demo)
            logger.info('Local RAG startup warmup: %s', app.state.rag_warmup)
        if os.getenv('GRID_SENSE_EMBEDDING_REQUIRED') == '1':
            if await run_in_threadpool(_embedding_model) is None:
                raise RuntimeError('Local embedding model is required but unavailable')
        workflow.start()
        yield
        await run_in_threadpool(workflow.close)

    app = FastAPI(title="GridSense AI Assistant", version="0.2.0", lifespan=lifespan)
    app.state.workflow = workflow
    app.state.rag_warmup = {'status': 'disabled' if os.getenv('GRID_SENSE_DEMO_WARMUP', '1') != '1' else 'pending'}
    app.state.store, app.state.rag_engine = store, engine
    app.state.auth, app.state.operations = auth, operations
    app.state.workspace = workspace

    @app.middleware("http")
    async def csrf_protect(request: Request, call_next):
        # Cookie-authenticated state-changing requests must prove that the
        # caller could read the non-HttpOnly CSRF cookie. Bearer clients are
        # not exposed to browser cookie CSRF and do not need this header.
        if request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.url.path != "/api/auth/login":
            session_token = request.cookies.get(SESSION_COOKIE)
            authorization = request.headers.get("authorization", "")
            if session_token:
                expected = request.cookies.get(CSRF_COOKIE, "")
                supplied = request.headers.get("x-csrf-token", "")
                if not expected or not supplied or not hmac.compare_digest(expected, supplied):
                    return JSONResponse(status_code=403, content={"detail": "CSRF token required"})
        response = await call_next(request)
        response.headers['X-Request-ID'] = str(uuid.uuid4())
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Cache-Control'] = 'no-store'
        return response

    def current_user(request: Request) -> dict:
        token = request.cookies.get(SESSION_COOKIE)
        if not token:
            header = request.headers.get("authorization", "")
            if header.lower().startswith("bearer "):
                token = header[7:].strip()
        user = auth.resolve(token)
        if not user:
            raise HTTPException(status_code=401, detail="Authenticated server session required")
        return user

    def authorized(request: Request, *roles: str) -> dict:
        user = current_user(request)
        if roles and user["role"] not in roles:
            raise HTTPException(status_code=403, detail="Role is not authorised for this operation")
        return user

    def audit(user: dict, action: str, outcome: str, target: str | None = None, details: dict | None = None) -> None:
        operations.add_audit(user, action, outcome, target, details)
        workflow.notify()

    def ml_authorize(request: Request):
        # Synthetic ML is decision support.  It is readable by authenticated
        # staff, but never by an unauthenticated standalone caller when mounted.
        return authorized(request, "admin", "manager", "engineer")

    from .database.inspector import DatabaseInspector, sqlite_path
    photo_path = os.getenv('GRID_SENSE_PHOTOS_DB') or (str(Path(operations.db_path).with_name('complaint-photos.sqlite')) if operations.db_path else None)
    inspector = DatabaseInspector({
        'operations': (operations._db, operations.db_path, operations._lock),
        'workspace': (workspace._db, workspace.path, workspace._lock),
        'workflow': (workflow.db, workflow.path, workflow.lock),
        'rag': (store.db, sqlite_path(store.db), workflow.source_lock),
        'sessions': (auth._session_db, sqlite_path(auth._session_db), auth._lock),
        'photos': (None, photo_path, RLock()),
        'workbook': (None, workbook_data.path, workbook_data.lock),
    })

    @app.get('/api/admin/storage')
    def storage_catalog(request: Request):
        authorized(request, 'admin')
        return inspector.catalog()

    @app.get('/api/admin/storage/{database}/{table}')
    def storage_sample(database: str, table: str, request: Request, offset: int = 0, limit: int = 20):
        authorized(request, 'admin')
        try:
            return inspector.sample(database, table, offset, limit)
        except KeyError as exc:
            raise HTTPException(404, 'Unknown database or table') from exc
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        except (sqlite3.Error, OSError):
            raise HTTPException(503, 'Database is unavailable for inspection') from None

    from .service_desk import create_router as create_service_desk_router
    app.include_router(create_service_desk_router(authorized, operations, workspace, engine, workbook_data, auth, audit))
    app.state.workbook_data = workbook_data

    from .investigation_actions import create_router as create_investigation_router
    app.include_router(create_investigation_router(authorized, engine, operations, data_service, workflow))

    @app.get('/api/datasets/workbook')
    def workbook_report(request: Request):
        authorized(request, 'admin','manager','engineer','support')
        return workbook_data.report()

    @app.post('/api/datasets/workbook')
    async def import_workbook(request: Request, file: UploadFile = File(...)):
        user = authorized(request, 'admin')
        content = await file.read(25 * 1024 * 1024 + 1)
        try:
            report = await run_in_threadpool(workbook_data.import_bytes, content, file.filename or 'dataset.xlsx')
        except (ValueError, OSError) as exc:
            raise HTTPException(422, str(exc)) from exc
        audit(user, 'workbook.import', 'success', report['sha256'])
        return report

    @app.get('/api/datasets/workbook/areas')
    def workbook_areas(request: Request):
        authorized(request, 'admin','manager','engineer','support')
        return workbook_data.areas()

    @app.get('/api/datasets/workbook/forecast/{asset_id}')
    def workbook_forecast(asset_id: str, request: Request):
        authorized(request, 'admin','manager','engineer')
        try:
            return {**workbook_data.forecast(asset_id), 'weather_forecast': workbook_data.weather(asset_id)}
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    @app.get("/health")
    def health(): return {"status": "ok", "mode": "local-deterministic", "provider": "optional", "embedding_model": os.getenv('GRID_SENSE_EMBEDDING_MODEL') or None, "rag_warmup": app.state.rag_warmup, "central_rag": "hybrid policy and structured evidence", "orchestration": "LangGraph", "vector_store": "Qdrant local", "specialist_agents": ["demand_network", "consumer_field"], "data_service": type(getattr(data_service, "data", data_service)).__name__, "evidence_adapter": type(data_service).__name__, "supported_uploads": sorted(store.allowed), "operations_auth": "local-session", "deployment_ready": False, "deployment_scope": "synthetic single-host demonstration"}

    def complete_sign_in(user: dict, response: Response):
        try:
            token, expires = auth.create_session(user)
        except ValueError as exc:
            raise HTTPException(401, 'Account is not active') from exc
        csrf = secrets.token_urlsafe(24)
        response.set_cookie(SESSION_COOKIE, token, httponly=True, secure=os.getenv("GRID_SENSE_COOKIE_SECURE", "0") == "1", samesite="lax", max_age=8 * 60 * 60, path="/")
        response.set_cookie(CSRF_COOKIE, csrf, httponly=False, secure=os.getenv("GRID_SENSE_COOKIE_SECURE", "0") == "1", samesite="lax", max_age=8 * 60 * 60, path="/")
        audit(user, "auth.login", "success")
        profile = auth.profile(user)
        profile["session_expires_at"] = expires.isoformat()
        profile["csrf_required"] = True
        return profile

    @app.get('/api/auth/options')
    def auth_options():
        demos = [user for user in auth.users.values() if user.get('demo') and not auth._is_deleted(user)]
        return {'registration_enabled': os.getenv('GRID_SENSE_ALLOW_REGISTRATION','1') == '1' and auth._session_db is not None,
                'registration_role':'consumer','email_verification':email_verification.enabled,
                'demo_accounts':[{'username':user['username'],'role':user['role']} for user in demos],
                'demo_password':'grid-sense-demo' if demos else None,
                'note':'Demo credentials belong only to the explicitly enabled local sample accounts.'}

    @app.post('/api/auth/register', status_code=201)
    def register(payload: RegisterRequest, request: Request):
        if os.getenv('GRID_SENSE_ALLOW_REGISTRATION','1') != '1' or auth._session_db is None:
            raise HTTPException(403, 'Account registration is unavailable on this server')
        client_key = request.client.host if request.client else 'unknown'
        if auth.rate_limited('registration', client_key):
            raise HTTPException(429, 'Too many account requests. Try again in one minute.')
        auth.record_failure('registration', client_key)
        try:
            profile = auth.register(payload.username, payload.password, payload.display_name, payload.email)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        audit(profile, 'auth.account.registered', 'success', profile['id'])
        return {'account':profile,'message':'Account created. Sign in to continue.',
                'email_verification_required':email_verification.enabled}

    @app.post("/api/auth/login")
    def login(payload: LoginRequest, response: Response, http_request: Request):
        client_key = http_request.client.host if http_request.client else "unknown"
        if auth.rate_limited(payload.username, client_key):
            raise HTTPException(status_code=429, detail="Too many failed login attempts; try again later")
        user = auth.authenticate(payload.username, payload.password)
        if not user:
            auth.record_failure(payload.username, client_key)
            raise HTTPException(status_code=401, detail="Invalid credentials")
        auth.record_success(payload.username, client_key)
        if email_verification.enabled and not user.get('demo'):
            challenge = email_verification.start(user['username'], user['email'])
            return JSONResponse(challenge, status_code=202)
        return complete_sign_in(user, response)

    @app.post("/api/auth/verify-email")
    def verify_email(payload: VerifyEmailRequest, response: Response):
        if not email_verification.enabled:
            raise HTTPException(404, 'Email verification is disabled')
        username = email_verification.consume(payload.challenge_id, payload.code)
        user = auth.users.get(username)
        if not user or user['status'] != 'active':
            raise HTTPException(400, 'Invalid or expired verification code. Try again or start a new sign-in.')
        return complete_sign_in(user, response)

    @app.post("/api/auth/logout", status_code=204)
    def logout(request: Request, response: Response):
        token = request.cookies.get(SESSION_COOKIE)
        user = auth.resolve(token)
        if user:
            audit(user, "auth.logout", "success")
        auth.revoke(token)
        response.delete_cookie(SESSION_COOKIE, path="/")
        response.delete_cookie(CSRF_COOKIE, path="/")

    @app.get("/api/auth/me")
    def me(request: Request):
        return auth.profile(current_user(request))

    @app.delete('/api/auth/account', status_code=204)
    def delete_own_account(payload: AccountDeleteRequest, request: Request, response: Response):
        user = current_user(request)
        client_key = request.client.host if request.client else 'unknown'
        throttle_key = 'account-delete:' + user['username']
        if auth.rate_limited(throttle_key, client_key):
            raise HTTPException(429, 'Too many password attempts; try again in one minute')
        if not auth.delete_account(user['id'], payload.password):
            auth.record_failure(throttle_key, client_key)
            raise HTTPException(401, 'Current password is incorrect')
        auth.record_success(throttle_key, client_key)
        audit(user, 'auth.account.deleted', 'success', user['id'])
        response.delete_cookie(SESSION_COOKIE, path='/')
        response.delete_cookie(CSRF_COOKIE, path='/')

    @app.get("/api/workspace")
    def workspace_snapshot(request: Request):
        user = current_user(request)
        return workspace.snapshot(user)

    @app.put("/api/workspace/records/{module}/{record_id}")
    def workspace_record(module: int, record_id: str, payload: WorkspaceRecord, request: Request):
        user = current_user(request)
        match = request.headers.get("if-match")
        create = request.headers.get("if-none-match") == "*"
        if (not create and not match) or (create and match):
            raise HTTPException(428, "Send If-Match: version to update or If-None-Match: * to create")
        try:
            expected = None if create else int(match.strip('"'))
        except (ValueError, AttributeError) as exc:
            raise HTTPException(422, "If-Match must be an integer version") from exc
        try:
            result = workspace.save(module, record_id, payload.record, user, expected, create)
        except WorkspaceError as exc:
            raise HTTPException(exc.status, exc.detail) from exc
        audit(user, "workspace.create" if create else "workspace.update", "success", f"{module}:{record_id}", {"version": result["version"]})
        return result

    @app.get("/api/network/assets")
    def network_assets(request: Request):
        authorized(request, "admin", "manager", "engineer")
        if hasattr(data_service, 'analytics'):
            from .integration import network_cards
            return {'items': network_cards(data_service.analytics), 'simulated': True}
        return {"items": operations.network_assets(), "simulated": True, "verification": "unverified"}

    @app.get("/api/complaints")
    def complaints(request: Request, q: str = ""):
        user = authorized(request, "admin", "manager", "support")
        rows = operations.list_complaints(q)
        audit(user, "complaints.search", "success", details={"query_present": bool(q)})
        return {"items": rows, "count": len(rows), "query": q, "pii": "masked"}

    @app.get("/api/complaints/area-groups")
    def complaint_area_groups(request: Request, window_hours: int = 72):
        user = authorized(request, "admin", "manager", "support")
        if not 1 <= window_hours <= 720:
            raise HTTPException(422, "window_hours must be between 1 and 720")
        from .area_groups import group_by_area
        result = group_by_area(data_service.complaints(), window_hours)
        audit(user, "complaints.area_groups", "success")
        return result

    @app.get("/api/complaints/mine")
    def my_complaints(request: Request):
        user = authorized(request, 'consumer')
        rows = operations.list_complaints(owner_id=user["id"] if user["role"] == "consumer" else None)
        return {"items": rows, "count": len(rows), "pii": "masked"}

    @app.get("/api/complaints/{complaint_id}")
    def complaint_detail(complaint_id: str, request: Request):
        user = authorized(request, 'admin', 'manager', 'support', 'consumer')
        complaint = operations.get_complaint(complaint_id)
        if not complaint:
            raise HTTPException(status_code=404, detail="Complaint not found")
        if user["role"] == "consumer" and complaint_id not in {item["id"] for item in operations.list_complaints(owner_id=user["id"])}:
            raise HTTPException(status_code=403, detail="Complaint is not owned by this consumer")
        return operations.consumer_view(complaint) if user['role'] == 'consumer' else complaint

    @app.get("/api/complaints/{complaint_id}/timeline")
    def complaint_timeline(complaint_id: str, request: Request):
        user = authorized(request, 'admin', 'manager', 'support', 'consumer')
        complaint = operations.get_complaint(complaint_id)
        if not complaint:
            raise HTTPException(404, 'Complaint not found')
        if user['role'] == 'consumer' and complaint_id not in {item['id'] for item in operations.list_complaints(owner_id=user['id'])}:
            raise HTTPException(403, 'Complaint is not owned by this consumer')
        events = [{'at': complaint['created_at'], 'stage': 'received', 'verified': True}]
        if complaint.get('mapping_status'):
            events.append({'at': complaint['created_at'], 'stage': 'location_checked',
                           'verified': complaint['mapping_status'] == 'service_match',
                           'result': complaint['mapping_status']})
        for followup in complaint.get('consumer_followups', []):
            events.append({'at': followup['at'], 'stage': 'consumer_followup', 'verified': False,
                           'kind': followup['kind']})
        for change in complaint.get('journey', {}).get('events', []):
            events.append({'at': change['at'], 'stage': change['stage'], 'verified': change['stage'] == 'completion_approved'})
        for confirmation in complaint.get('confirmation_history', []):
            events.append({'at': confirmation['at'], 'stage': confirmation['state'],
                           'verified': True, 'evidence_refs': confirmation['evidence_refs']})
        events.sort(key=lambda item: item['at'])
        return {'complaint_id': complaint_id, 'status': complaint['status'], 'events': events,
                'outage_confirmed': complaint.get('confirmation_state') == 'confirmed_outage',
                'restoration_confirmed': complaint.get('confirmation_state') == 'confirmed_restoration',
                'public_message_sent': False}

    @app.post("/api/complaints")
    def create_complaint(payload: ComplaintCreate, request: Request):
        user = authorized(request, "consumer", "support", "admin", "manager")
        operations.service_registry.update(workspace.connection_registry())
        if user['role'] == 'consumer' and payload.service_number in operations.service_registry:
            owned = {row['id'] for row in workspace.snapshot(user)['modules'][4]}
            if payload.service_number not in owned:
                raise HTTPException(403, 'Service connection is not assigned to this consumer')
        created = operations.create_complaint(user, payload.model_dump())
        audit(user, "complaint.create", "success", created["id"])
        return {**created, "sent": False, "public_message_sent": False}

    @app.post("/api/complaints/{complaint_id}/followups")
    def consumer_followup(complaint_id: str, payload: ConsumerFollowup, request: Request):
        user = authorized(request, "consumer")
        try:
            updated = operations.add_consumer_followup(complaint_id, user, payload.kind, payload.note)
        except PermissionError as exc:
            raise HTTPException(403, str(exc)) from exc
        if not updated:
            raise HTTPException(404, "Complaint not found")
        audit(user, "complaint.followup", "success", complaint_id)
        return {"complaint": updated, "sent": False, "public_message_sent": False}

    @app.post("/api/complaints/{complaint_id}/escalations")
    def escalation(complaint_id: str, payload: EscalationDraft, request: Request):
        user = authorized(request, "admin", "manager", "support")
        complaint = operations.get_complaint(complaint_id)
        if not complaint:
            raise HTTPException(status_code=404, detail="Complaint not found")
        masked, flags = draft_is_safe(payload.draft)
        review = operations.create_escalation(user, complaint, masked)
        audit(user, "complaint.escalation_draft", "success", complaint_id, {"safety_flags": flags})
        return {"review": review, "draft": masked, "sent": False, "public_message_sent": False, "safety_flags": flags}

    @app.get('/api/complaints/{complaint_id}/draft-update')
    def complaint_draft(complaint_id: str, request: Request, language: str = 'en'):
        authorized(request, 'admin', 'manager', 'support')
        complaint = operations.get_complaint(complaint_id)
        if not complaint:
            raise HTTPException(404, 'Complaint not found')
        try:
            return draft_update(complaint, language)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc

    @app.post("/api/complaints/{complaint_id}/confirmation")
    def complaint_confirmation(complaint_id: str, payload: EvidenceConfirmation, request: Request):
        user = authorized(request, "admin", "manager", "engineer")
        if not payload.evidence_verified:
            raise HTTPException(status_code=422, detail="Authorised evidence verification is required")
        updated = operations.confirm_complaint(complaint_id, user, payload.state, payload.confirmation_source, payload.evidence_refs)
        if not updated:
            raise HTTPException(status_code=404, detail="Complaint not found")
        audit(user, "complaint.confirmation", "success", complaint_id, {"state": payload.state, "evidence_refs": payload.evidence_refs})
        return {"complaint": updated, "verification": "authorized_confirmed", "operational_action_performed": False, "public_message_sent": False}

    @app.get("/api/field/tasks")
    def field_tasks(request: Request):
        authorized(request, "admin", "manager", "engineer")
        return {"items": operations.list_tasks(), "count": len(operations.list_tasks()), "dispatch_requested": False}

    @app.get("/api/field/tasks/mine")
    def my_field_tasks(request: Request):
        user = authorized(request, "admin", "manager", "engineer", "technician")
        rows = operations.list_tasks(user["id"] if user["role"] == "technician" else None)
        return {"items": rows, "count": len(rows), "dispatch_requested": False}

    @app.get("/api/field/tasks/priority")
    def priority_tasks(request: Request):
        authorized(request, "admin", "manager", "engineer")
        rows = operations.priority_tasks()
        return {"items": rows, "count": len(rows), "ranking_basis": ["critical_service", "urgency", "verified_interruption_duration", "priority_score"], "dispatch_requested": False, "crew_assigned": False}

    @app.get('/api/field/plan')
    def field_plan(request: Request):
        authorized(request, 'admin', 'manager', 'engineer')
        if not hasattr(data_service, 'analytics'):
            raise HTTPException(503, 'Synthetic crew data unavailable')
        from .integration import inspection_plan
        return inspection_plan(operations, data_service.analytics)

    @app.post("/api/field/tasks/{task_id}/notes")
    def field_note(task_id: str, payload: FieldNote, request: Request):
        user = authorized(request, "admin", "technician")
        task = next((item for item in operations.list_tasks() if item["id"] == task_id), None)
        if not task:
            raise HTTPException(status_code=404, detail="Field task not found")
        if user["role"] == "technician" and operations.task_assignee(task_id) != user["id"]:
            raise HTTPException(status_code=403, detail="Task is not assigned to this technician")
        updated = operations.add_note(task_id, user, payload.note)
        audit(user, "field.note.observation", "success", task_id)
        return {"task": updated, "verification": "observation", "confirmation": False, "restoration_confirmed": False}

    @app.post("/api/field/tasks/{task_id}/status")
    def field_status(task_id: str, payload: TaskStatus, request: Request):
        user = authorized(request, "admin", "technician")
        task = next((item for item in operations.list_tasks() if item["id"] == task_id), None)
        if not task:
            raise HTTPException(status_code=404, detail="Field task not found")
        if user["role"] == "technician" and operations.task_assignee(task_id) != user["id"]:
            raise HTTPException(status_code=403, detail="Task is not assigned to this technician")
        updated = operations.update_task_status(task_id, user, payload.status)
        audit(user, "field.status.observation", "success", task_id, {"status": payload.status})
        return {"task": updated, "verification": "observation", "confirmation": False, "restoration_confirmed": False, "dispatch_requested": False}

    @app.post("/api/field/tasks/{task_id}/confirmation")
    def field_confirmation(task_id: str, payload: EvidenceConfirmation, request: Request):
        user = authorized(request, "admin", "manager", "engineer")
        if not payload.evidence_verified:
            raise HTTPException(status_code=422, detail="Authorised evidence verification is required")
        updated = operations.confirm_task(task_id, user, payload.state, payload.confirmation_source, payload.evidence_refs)
        if not updated:
            raise HTTPException(status_code=404, detail="Field task not found")
        audit(user, "field.confirmation", "success", task_id, {"state": payload.state, "evidence_refs": payload.evidence_refs})
        return {"task": updated, "verification": "authorized_confirmed", "confirmation": True, "operational_action_performed": False, "restoration_confirmed": payload.state == "confirmed_restoration", "dispatch_requested": False}

    @app.get("/api/reviews")
    def reviews(request: Request):
        authorized(request, "admin", "manager")
        rows = operations.list_reviews()
        return {"items": rows, "count": len(rows), "operational_action_performed": False}

    @app.post("/api/reviews/{review_id}/decision")
    def review_decision(review_id: str, payload: ReviewDecision, request: Request):
        user = authorized(request, "admin", "manager")
        updated = operations.decide_review(review_id, user, payload.decision)
        if not updated:
            raise HTTPException(status_code=404, detail="Review not found")
        audit(user, "review.decision", "success", review_id, {"decision": payload.decision})
        return {"review": updated, "operational_action_performed": False, "crew_dispatched": False, "public_message_sent": False, "restoration_confirmed": False}

    @app.get("/api/admin/users")
    def users(request: Request):
        user = authorized(request, "admin")
        audit(user, "admin.users.read", "success")
        return {"items": auth.public_users(), "count": len(auth.users), "pii": "masked"}

    @app.get("/api/admin/audit")
    def audit_log(request: Request):
        user = authorized(request, "admin")
        audit(user, "admin.audit.read", "success")
        return {"items": operations.audit, "count": len(operations.audit), "pii": "masked"}

    @app.post('/api/cases', status_code=202)
    def create_live_case(payload: LiveCaseCreate, request: Request):
        user = authorized(request, 'admin', 'manager')
        try:
            if not data_service.capacity(payload.asset_id).get('verified_data'):
                raise ValueError('Missing capacity')
        except (KeyError, ValueError) as exc:
            raise HTTPException(422, 'Unknown canonical network asset') from exc
        question = f'{payload.asset_id} forecast, low voltage complaints, field note and maintenance'
        return workflow.create(question, payload.asset_id, user)

    @app.get('/api/cases')
    def live_cases(request: Request):
        authorized(request, 'admin', 'manager')
        return {'items': [{key: value for key, value in case.items() if key != 'result'} for case in workflow.list()]}

    def existing_case(case_id):
        try:
            return workflow.get(case_id)
        except KeyError as exc:
            raise HTTPException(404, 'Case not found') from exc

    @app.get('/api/cases/{case_id}')
    def live_case(case_id: str, request: Request):
        authorized(request, 'admin', 'manager')
        return existing_case(case_id)

    @app.get('/api/cases/{case_id}/events')
    def live_case_events(case_id: str, request: Request, after: int = 0):
        authorized(request, 'admin', 'manager')
        existing_case(case_id)
        if after < 0:
            raise HTTPException(422, 'Cursor must be non-negative')
        return {'items': workflow.events(case_id, after)}

    @app.get('/api/cases/{case_id}/stream')
    async def live_case_stream(case_id: str, request: Request, after: int = 0):
        authorized(request, 'admin', 'manager')
        existing_case(case_id)
        try:
            cursor = max(after, int(request.headers.get('last-event-id', '0')))
            if cursor < 0:
                raise ValueError()
        except ValueError as exc:
            raise HTTPException(422, 'Invalid event cursor') from exc

        async def stream():
            nonlocal cursor
            while not await request.is_disconnected():
                try:
                    authorized(request, 'admin', 'manager')
                except HTTPException:
                    yield 'event: session_expired\ndata: {}\n\n'
                    return
                events = workflow.events(case_id, cursor)
                for event in events:
                    cursor = event['sequence']
                    yield f"id: {cursor}\nevent: case_event\ndata: {json.dumps(event, ensure_ascii=False)}\n\n"
                if not events:
                    yield ': heartbeat\n\n'
                await asyncio.sleep(0.5)
        return StreamingResponse(stream(), media_type='text/event-stream', headers={'X-Accel-Buffering': 'no', 'Cache-Control': 'no-store'})

    @app.post('/api/cases/{case_id}/retry', status_code=202)
    def retry_case(case_id: str, request: Request):
        authorized(request, 'admin', 'manager')
        existing_case(case_id)
        workflow.retry(case_id)
        return workflow.get(case_id)

    @app.post('/api/cases/{case_id}/review')
    def review_case(case_id: str, payload: LiveCaseReview, request: Request):
        user = authorized(request, 'admin', 'manager')
        existing_case(case_id)
        try:
            return workflow.review(case_id, payload.generation, payload.decision, user)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.post("/api/chat")
    def chat(request: ChatRequest, http_request: Request):
        user = authorized(http_request, "admin", "manager", "engineer", "support")
        try:
            return engine.run(request.question, role_to_ai(user["role"]))
        except (KeyError, ValueError):
            raise HTTPException(422, 'Requested asset or forecast data unavailable')

    @app.post("/api/retrieval/search")
    def search(request: SearchRequest, http_request: Request):
        user = authorized(http_request, "admin", "manager", "engineer", "support")
        return engine.retrieve(request.query, role_to_ai(user['role']), top_k=request.top_k)

    @app.post("/api/documents/upload")
    async def upload(http_request: Request, file: UploadFile = File(...)):
        authorized(http_request, "admin", "manager", "engineer")
        content = await file.read(store.max_bytes + 1)
        def ingest():
            with workflow.source_lock:
                return store.ingest(file.filename or "upload", content)
        try: chunks = await run_in_threadpool(ingest)
        except IngestionError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc
        workflow.notify()
        return {"source": file.filename, "chunks": len(chunks), "citations": [c.citation() for c in chunks], "trusted": False}

    try:
        from backend.ml_data.api import create_router as create_ml_router
        app.include_router(create_ml_router(ml_authorize))
    except ImportError:
        # The core backend remains usable when optional ML dependencies are not installed.
        pass
    return app


app = create_app()
