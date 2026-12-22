"""Source document parsing and bounded ingestion."""
import csv
import io
from pathlib import Path
import uuid
import zipfile
from dataclasses import dataclass

from ..safety import mask_pii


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
    trusted: bool = True

    def citation(self) -> str:
        where = f", {self.page_or_row}" if self.page_or_row else ""
        return f"{self.source_id} — {self.title} v{self.version} ({self.effective_date}{where})"


class IngestionError(ValueError):
    pass


class DocumentIngestion:
    allowed = {".pdf", ".docx", ".txt", ".csv", ".xlsx"}

    def ingest(self, filename: str, content: bytes, source_id: str | None = None) -> list[Chunk]:
        if not content or len(content) > self.max_bytes:
            raise IngestionError('Empty upload or file exceeds configured size limit')
        suffix = Path(filename).suffix.lower()
        if suffix == '.pdf' and not content.startswith(b'%PDF-'):
            raise IngestionError('Invalid PDF signature')
        if suffix in {'.docx', '.xlsx'}:
            try:
                with zipfile.ZipFile(io.BytesIO(content)) as archive:
                    entries = archive.infolist()
                    if len(entries) > 2000 or sum(i.file_size for i in entries) > 40*1024*1024:
                        raise IngestionError('Expanded document exceeds limits')
                    expected = 'word/document.xml' if suffix == '.docx' else 'xl/workbook.xml'
                    if expected not in archive.namelist():
                        raise IngestionError('Document content does not match extension')
            except zipfile.BadZipFile as exc:
                raise IngestionError('Unreadable Office document') from exc
        try:
            return self._ingest(filename, content, source_id)
        except IngestionError:
            raise
        except Exception as exc:
            raise IngestionError('Unreadable document; encrypted/scanned documents require text extraction first') from exc

    def _ingest(self, filename: str, content: bytes, source_id: str | None = None) -> list[Chunk]:
        suffix = Path(filename).suffix.lower()
        if suffix not in self.allowed:
            raise IngestionError(f"Unsupported file type {suffix or '[none]'}; use PDF, DOCX, TXT, CSV or XLSX")
        if len(content) > self.max_bytes:
            raise IngestionError(f"File exceeds {self.max_bytes // (1024 * 1024)} MB limit")
        source = source_id or Path(filename).stem + '-' + uuid.uuid4().hex[:12]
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
                book = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
                try:
                    rows = [(f"sheet {sheet.title}, row {i}", " | ".join(str(v) for v in row if v is not None)) for sheet in book.worksheets for i, row in enumerate(sheet.iter_rows(values_only=True), 1)]
                finally:
                    book.close()
            except ImportError as exc:
                raise IngestionError("XLSX support requires openpyxl") from exc
        if len(rows) > 10000 or sum(len(t) for _, t in rows) > 2000000:
            raise IngestionError('Extracted text exceeds indexing limit')
        chunks = [Chunk(source, mask_pii(Path(filename).name), "unknown", "unknown", (ref or 'text')+f', part {n//2000+1}', mask_pii(text[n:n+2000]), "uploaded", "unverified", False) for ref, text in rows if text.strip() for n in range(0,len(text),2000)]
        if not chunks:
            raise IngestionError('No readable text found; OCR is not supported')
        for chunk in chunks:
            self.add(chunk)
        return chunks
