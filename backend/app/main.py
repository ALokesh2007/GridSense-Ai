from __future__ import annotations
import os
import uuid
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from .agents import CoordinatorAgent
from .data_factory import create_data_service
from .retrieval import Chunk, DocumentStore, IngestionError
from .tools import RestrictedToolRegistry


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    role: str = "operator"


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)


def create_app() -> FastAPI:
    db_path = os.getenv("GRID_SENSE_RAG_DB") or None
    store = DocumentStore(max_bytes=int(os.getenv("GRID_SENSE_MAX_UPLOAD_MB", "10")) * 1024 * 1024, db_path=db_path)
    store.add(Chunk("OPS-001", "Feeder and transformer map", "2026.1", "2026-01-15", "row 12", "F-12 serves Village A/T-04 and Village B/T-03; Village C/T-09 is on F-08.", "mapping"))
    store.add(Chunk("LIMIT-001", "Operating limits", "2026.1", "2026-02-01", "page 3", "Normal operating limit is 100 percent capacity; predicted overload requires staff review.", "operating-limit"))
    store.add(Chunk("LIMIT-OLD", "Operating limits", "2024.2", "2024-02-01", "page 2", "Old operating limit is 90 percent capacity; supersession is unclear in this fixture.", "operating-limit", "stale"))
    store.add(Chunk("ESC-001", "Escalation rules", "2025.1", "2025-02-01", "page 4", "Escalate critical service, conflicting asset evidence, stale rules, or unverified restoration to staff.", "escalation"))
    store.add(Chunk("OUT-001", "Outage procedure", "2026.1", "2026-03-01", "page 2", "Only authorised staff may approve switching, dispatch, public communication, or restoration confirmation.", "outage-procedure"))
    store.add(Chunk("COMMS-001", "Communication guidelines", "2026.1", "2026-03-05", "page 1", "Use masked personal information and label drafts; do not claim an unverified restoration.", "communication"))
    data_service = create_data_service()
    coordinator = CoordinatorAgent(store, RestrictedToolRegistry(data_service=data_service))
    app = FastAPI(title="GridSense AI Assistant", version="0.1.0")
    origins = [value.strip() for value in os.getenv("GRID_SENSE_CORS_ORIGINS", "").split(",") if value.strip()]
    if origins:
        app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["GET", "POST"], allow_headers=["Content-Type", "Authorization", "X-Request-ID"])
    app.state.store, app.state.coordinator = store, coordinator

    @app.middleware("http")
    async def request_id(request, call_next):
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response

    @app.get("/health")
    def health(): return {"status": "ok", "mode": "local-deterministic", "provider": "optional", "data_service": type(data_service).__name__, "rag_persistence": bool(db_path), "supported_uploads": sorted(store.allowed)}

    @app.post("/api/chat")
    def chat(request: ChatRequest): return coordinator.run(request.question, request.role)

    @app.post("/api/retrieval/search")
    def search(request: SearchRequest): return store.search(request.query, request.top_k)

    @app.post("/api/documents/upload")
    async def upload(file: UploadFile = File(...)):
        try: chunks = store.ingest(file.filename or "upload", await file.read())
        except IngestionError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"source": file.filename, "chunks": len(chunks), "citations": [c.citation() for c in chunks], "trusted": False}
    return app


app = create_app()
