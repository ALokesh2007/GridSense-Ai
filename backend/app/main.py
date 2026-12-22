from __future__ import annotations
import os
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from .agents import CoordinatorAgent
from .retrieval import Chunk, DocumentStore, IngestionError
from .tools import RestrictedToolRegistry


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    role: str = "operator"


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=20)


def create_app() -> FastAPI:
    store = DocumentStore(max_bytes=int(os.getenv("GRID_SENSE_MAX_UPLOAD_MB", "10")) * 1024 * 1024)
    store.add(Chunk("OPS-001", "Feeder and transformer map", "2026.1", "2026-01-15", "row 12", "F-12 serves Village A and transformer T-04; T-09 serves Village B.", "mapping"))
    store.add(Chunk("LIMIT-001", "Operating limits", "2026.1", "2026-02-01", "page 3", "Normal operating limit is 100 percent capacity; predicted overload requires staff review.", "operating-limit"))
    store.add(Chunk("LIMIT-OLD", "Operating limits", "2024.2", "2024-02-01", "page 2", "Old operating limit is 90 percent capacity; supersession is unclear in this fixture.", "operating-limit", "stale"))
    store.add(Chunk("ESC-001", "Escalation rules", "2025.1", "2025-02-01", "page 4", "Escalate critical service, conflicting asset evidence, stale rules, or unverified restoration to staff.", "escalation"))
    store.add(Chunk("OUT-001", "Outage procedure", "2026.1", "2026-03-01", "page 2", "Only authorised staff may approve switching, dispatch, public communication, or restoration confirmation.", "outage-procedure"))
    store.add(Chunk("COMMS-001", "Communication guidelines", "2026.1", "2026-03-05", "page 1", "Use masked personal information and label drafts; do not claim an unverified restoration.", "communication"))
    coordinator = CoordinatorAgent(store, RestrictedToolRegistry())
    app = FastAPI(title="GridSense AI Assistant", version="0.1.0")
    app.state.store, app.state.coordinator = store, coordinator

    @app.get("/health")
    def health(): return {"status": "ok", "mode": "local-deterministic", "provider": "optional", "supported_uploads": sorted(store.allowed)}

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
