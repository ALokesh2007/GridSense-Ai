from __future__ import annotations
import os
from fastapi import FastAPI, File, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field
from .agents import CoordinatorAgent
from .data_factory import create_data_service
from .operations import AuthService, OperationsStore, SESSION_COOKIE, draft_is_safe, role_to_ai
from .retrieval import Chunk, DocumentStore, IngestionError
from .tools import RestrictedToolRegistry


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    role: str = "operator"


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=256)


class ComplaintCreate(BaseModel):
    type: str = Field(pattern=r"^(Power cut|Low voltage|Meter issue|Equipment damage)$")
    location: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=10, max_length=1000)
    service_number: str | None = Field(default=None, max_length=64)


class EscalationDraft(BaseModel):
    draft: str = Field(min_length=10, max_length=1500)


class FieldNote(BaseModel):
    note: str = Field(min_length=1, max_length=1500)
    verification: str = Field(default="observation", pattern="^observation$")


class TaskStatus(BaseModel):
    status: str = Field(pattern=r"^(In progress|Inspection complete|Blocked)$")


class ReviewDecision(BaseModel):
    decision: str = Field(pattern=r"^(request_evidence|approve_review|reject_review)$")


def create_app() -> FastAPI:
    store = DocumentStore(max_bytes=int(os.getenv("GRID_SENSE_MAX_UPLOAD_MB", "10")) * 1024 * 1024)
    store.add(Chunk("OPS-001", "Feeder and transformer map", "2026.1", "2026-01-15", "row 12", "F-12 serves Village A/T-04 and Village B/T-03; Village C/T-09 is on F-08.", "mapping"))
    store.add(Chunk("LIMIT-001", "Operating limits", "2026.1", "2026-02-01", "page 3", "Normal operating limit is 100 percent capacity; predicted overload requires staff review.", "operating-limit"))
    store.add(Chunk("LIMIT-OLD", "Operating limits", "2024.2", "2024-02-01", "page 2", "Old operating limit is 90 percent capacity; supersession is unclear in this fixture.", "operating-limit", "stale"))
    store.add(Chunk("ESC-001", "Escalation rules", "2025.1", "2025-02-01", "page 4", "Escalate critical service, conflicting asset evidence, stale rules, or unverified restoration to staff.", "escalation"))
    store.add(Chunk("OUT-001", "Outage procedure", "2026.1", "2026-03-01", "page 2", "Only authorised staff may approve switching, dispatch, public communication, or restoration confirmation.", "outage-procedure"))
    store.add(Chunk("COMMS-001", "Communication guidelines", "2026.1", "2026-03-05", "page 1", "Use masked personal information and label drafts; do not claim an unverified restoration.", "communication"))
    data_service = create_data_service()
    coordinator = CoordinatorAgent(store, RestrictedToolRegistry(data_service=data_service))
    auth = AuthService()
    operations = OperationsStore()
    app = FastAPI(title="GridSense AI Assistant", version="0.1.0")
    app.state.store, app.state.coordinator = store, coordinator
    app.state.auth, app.state.operations = auth, operations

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

    def ml_authorize(request: Request):
        # Synthetic ML is decision support.  It is readable by authenticated
        # staff, but never by an unauthenticated standalone caller when mounted.
        return authorized(request, "admin", "manager", "engineer", "technician", "support")

    @app.get("/health")
    def health(): return {"status": "ok", "mode": "local-deterministic", "provider": "optional", "data_service": type(data_service).__name__, "supported_uploads": sorted(store.allowed), "operations_auth": "local-session"}

    @app.post("/api/auth/login")
    def login(request: LoginRequest, response: Response):
        user = auth.authenticate(request.username, request.password)
        if not user:
            raise HTTPException(status_code=401, detail="Invalid credentials")
        token, expires = auth.create_session(user)
        response.set_cookie(SESSION_COOKIE, token, httponly=True, secure=os.getenv("GRID_SENSE_COOKIE_SECURE", "0") == "1", samesite="lax", max_age=8 * 60 * 60, path="/")
        audit(user, "auth.login", "success")
        profile = auth.profile(user)
        profile["session_expires_at"] = expires.isoformat()
        return profile

    @app.post("/api/auth/logout", status_code=204)
    def logout(request: Request, response: Response):
        token = request.cookies.get(SESSION_COOKIE)
        user = auth.resolve(token)
        if user:
            audit(user, "auth.logout", "success")
        auth.revoke(token)
        response.delete_cookie(SESSION_COOKIE, path="/")

    @app.get("/api/auth/me")
    def me(request: Request):
        return auth.profile(current_user(request))

    @app.get("/api/network/assets")
    def network_assets(request: Request):
        authorized(request, "admin", "manager", "engineer", "technician", "support")
        return {"items": operations.network_assets(), "simulated": True, "verification": "unverified"}

    @app.get("/api/complaints")
    def complaints(request: Request, q: str = ""):
        user = authorized(request, "admin", "manager", "engineer", "support")
        rows = operations.list_complaints(q)
        audit(user, "complaints.search", "success", details={"query_present": bool(q)})
        return {"items": rows, "count": len(rows), "query": q, "pii": "masked"}

    @app.get("/api/complaints/mine")
    def my_complaints(request: Request):
        user = current_user(request)
        rows = operations.list_complaints(owner_id=user["id"] if user["role"] == "consumer" else None)
        return {"items": rows, "count": len(rows), "pii": "masked"}

    @app.post("/api/complaints")
    def create_complaint(payload: ComplaintCreate, request: Request):
        user = authorized(request, "admin", "manager", "support", "consumer")
        created = operations.create_complaint(user, payload.model_dump())
        audit(user, "complaint.create", "success", created["id"])
        return {**created, "sent": False, "public_message_sent": False}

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

    @app.get("/api/field/tasks")
    def field_tasks(request: Request):
        authorized(request, "admin", "manager", "engineer")
        return {"items": operations.list_tasks(), "count": len(operations.list_tasks()), "dispatch_requested": False}

    @app.get("/api/field/tasks/mine")
    def my_field_tasks(request: Request):
        user = authorized(request, "admin", "manager", "engineer", "technician")
        rows = operations.list_tasks(user["id"] if user["role"] == "technician" else None)
        return {"items": rows, "count": len(rows), "dispatch_requested": False}

    @app.post("/api/field/tasks/{task_id}/notes")
    def field_note(task_id: str, payload: FieldNote, request: Request):
        user = authorized(request, "admin", "technician")
        task = next((item for item in operations.list_tasks() if item["id"] == task_id), None)
        if not task:
            raise HTTPException(status_code=404, detail="Field task not found")
        if user["role"] == "technician" and operations.task_assignee(task_id) not in {None, user["id"]}:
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
        if user["role"] == "technician" and operations.task_assignee(task_id) not in {None, user["id"]}:
            raise HTTPException(status_code=403, detail="Task is not assigned to this technician")
        updated = operations.update_task_status(task_id, user, payload.status)
        audit(user, "field.status.observation", "success", task_id, {"status": payload.status})
        return {"task": updated, "verification": "observation", "confirmation": False, "restoration_confirmed": False, "dispatch_requested": False}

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

    @app.post("/api/chat")
    def chat(request: ChatRequest, http_request: Request):
        user = current_user(http_request)
        return coordinator.run(request.question, role_to_ai(user["role"]))

    @app.post("/api/retrieval/search")
    def search(request: SearchRequest, http_request: Request):
        authorized(http_request, "admin", "manager", "engineer", "technician", "support", "consumer")
        return store.search(request.query, request.top_k)

    @app.post("/api/documents/upload")
    async def upload(http_request: Request, file: UploadFile = File(...)):
        authorized(http_request, "admin", "manager", "engineer")
        try: chunks = store.ingest(file.filename or "upload", await file.read())
        except IngestionError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"source": file.filename, "chunks": len(chunks), "citations": [c.citation() for c in chunks], "trusted": False}

    try:
        from backend.ml_data.api import create_router as create_ml_router
        app.include_router(create_ml_router(ml_authorize))
    except ImportError:
        # The core backend remains usable when optional ML dependencies are not installed.
        pass
    return app


app = create_app()
