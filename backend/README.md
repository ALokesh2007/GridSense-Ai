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
