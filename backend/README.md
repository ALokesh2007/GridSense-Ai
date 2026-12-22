# GridSense AI assistant backend

Run locally without a provider key:

```powershell
python -m pip install -r requirements.txt
uvicorn backend.app.main:app --reload
```

The deterministic local mode is the default. `POST /api/chat` routes only when
keywords require it; `POST /api/retrieval/search` returns source identity,
version, date and page/row citations; `POST /api/documents/upload` accepts PDF,
DOCX, TXT, CSV and XLSX up to 10 MB. Other types are rejected. Uploaded text is
untrusted and never grants permissions or authorises operations.

Example:

```json
POST /api/chat
{"question":"What is the F-12 forecast and which evidence supports it?","role":"operator"}
```

Responses separate `verified_data`, `calculations`, `predictions`, and
`recommendations`. Agent tools are allow-listed server-side. Similarity between
English, Telugu and Romanised Telugu complaints is only a review signal; a
location/asset mismatch prevents an automatic merge. No result claims a live
grid state.

The controlled tools read named operations from an in-memory SQLite database
seeded with labelled synthetic F-12 records and use Pandas for calculations.
They do not accept model-generated SQL. Set `GRID_SENSE_MAX_UPLOAD_MB` to alter
the upload limit. If `GRID_SENSE_LLM_PROVIDER=gemini`, the optional provider
adapter reads `.env` and uses grounded citations; errors fall back to the local
answer path.

For the published synthetic ML branch, set `GRID_SENSE_DATA_SERVICE=ml`. Set
`GRID_SENSE_RAG_DB` to a controlled writable SQLite path when RAG persistence is
required. These settings do not replace server-side authentication: the
operations host must derive identity and authorize AI/ML routes from its session.
