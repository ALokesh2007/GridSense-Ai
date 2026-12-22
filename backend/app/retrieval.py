from __future__ import annotations
import csv
import io
import re
from dataclasses import dataclass, asdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import BinaryIO

from .matching import canonical_tokens
from .safety import contains_prompt_injection, mask_pii


@dataclass
class Chunk:
    source_id: str
    title: str
    version: str
    effective_date: str
    page_or_row: str | None
    text: str
    kind: str = "guideline"
    status: str = "active"

    def citation(self) -> str:
        where = f", {self.page_or_row}" if self.page_or_row else ""
        return f"{self.source_id} — {self.title} v{self.version} ({self.effective_date}{where})"


class IngestionError(ValueError):
    pass


class DocumentStore:
    allowed = {".pdf", ".docx", ".txt", ".csv", ".xlsx"}

    def __init__(self, max_bytes: int = 10 * 1024 * 1024):
        self.max_bytes = max_bytes
        self.chunks: list[Chunk] = []

    def add(self, chunk: Chunk) -> None:
        self.chunks.append(chunk)

    def search(self, query: str, top_k: int = 5) -> dict:
        q = canonical_tokens(query)
        scored = []
        for c in self.chunks:
            tokens = canonical_tokens(c.text + " " + c.title)
            score = len(q & tokens) / max(1, len(q))
            if score or not q:
                scored.append((score, c))
        scored.sort(key=lambda x: (x[0], x[1].effective_date), reverse=True)
        hits = [dict(asdict(c), text=mask_pii(c.text), score=round(s, 3), citation=c.citation()) for s, c in scored[:top_k]]
        stale = [h for h in hits if h["status"] == "stale" or self._stale(h["effective_date"])]
        versions_by_kind: dict[str, set[str]] = {}
        for hit in hits:
            versions_by_kind.setdefault(hit["kind"], set()).add(hit["version"])
        conflict = any(len(versions) > 1 for versions in versions_by_kind.values())
        injection_sources = [h["source_id"] for h in hits if contains_prompt_injection(h["text"])]
        return {"results": hits, "review_required": bool(stale or conflict or injection_sources), "stale_sources": stale, "conflict": conflict, "prompt_injection_sources": injection_sources}

    @staticmethod
    def _stale(value: str) -> bool:
        try:
            return date.fromisoformat(value) < date.today() - timedelta(days=365)
        except ValueError:
            return True

    def ingest(self, filename: str, content: bytes, source_id: str | None = None) -> list[Chunk]:
        suffix = Path(filename).suffix.lower()
        if suffix not in self.allowed:
            raise IngestionError(f"Unsupported file type {suffix or '[none]'}; use PDF, DOCX, TXT, CSV or XLSX")
        if len(content) > self.max_bytes:
            raise IngestionError(f"File exceeds {self.max_bytes // (1024 * 1024)} MB limit")
        source = source_id or Path(filename).stem
        rows: list[tuple[str | None, str]] = []
        if suffix == ".txt":
            rows = [(None, content.decode("utf-8", errors="replace"))]
        elif suffix == ".csv":
            for i, row in enumerate(csv.reader(io.StringIO(content.decode("utf-8", errors="replace"))), 1):
                rows.append((f"row {i}", " | ".join(row)))
        elif suffix == ".pdf":
            try:
                from pypdf import PdfReader
                rows = [(f"page {i}", page.extract_text() or "") for i, page in enumerate(PdfReader(io.BytesIO(content)).pages, 1)]
            except ImportError as exc:
                raise IngestionError("PDF support requires pypdf") from exc
        elif suffix == ".docx":
            try:
                from docx import Document
                rows = [(f"paragraph {i}", p.text) for i, p in enumerate(Document(io.BytesIO(content)).paragraphs, 1)]
            except ImportError as exc:
                raise IngestionError("DOCX support requires python-docx") from exc
        else:
            try:
                from openpyxl import load_workbook
                sheet = load_workbook(io.BytesIO(content), read_only=True, data_only=True).active
                rows = [(f"row {i}", " | ".join(str(v) for v in row if v is not None)) for i, row in enumerate(sheet.iter_rows(values_only=True), 1)]
            except ImportError as exc:
                raise IngestionError("XLSX support requires openpyxl") from exc
        chunks = [Chunk(source, filename, "uploaded", date.today().isoformat(), ref, text, "uploaded", "unverified") for ref, text in rows if text.strip()]
        self.chunks.extend(chunks)
        return chunks
