# GridSense AI assistant backend

Run locally without a provider key, with multilingual embeddings enabled:

```powershell
python -m pip install -r requirements-embeddings.txt
Copy-Item .env.example .env
./start-backend.ps1
```

The deterministic local answer mode is the default. The central RAG uses the
configured local multilingual model and structured, area-scoped synthetic
network evidence. See `docs/agent-notes/central-rag.md`. `POST /api/chat` routes only when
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
the upload limit. Set `GRID_SENSE_LLM_PROVIDER=gemini` and `GEMINI_API_KEY` in
the repository root `.env` to enable a short explanation of aggregate findings.
The TSX evidence desk labels the explanation as a draft and continues to show
local findings and citations if Gemini is unavailable.

For the published synthetic ML branch, set `GRID_SENSE_DATA_SERVICE=ml`. Set
`GRID_SENSE_RAG_DB` to a controlled writable SQLite path when RAG persistence is
required. These settings do not replace server-side authentication: the
operations host must derive identity and authorize AI/ML routes from its session.
## Operations session

For the PS03 demonstration, support can search complaint wording across English, Telugu and Romanised Telugu using limited local alias-normalised TF-IDF signals via `GET /api/complaints?q=...`. Results remain separate tickets. Staff can get a source-labelled English or simple Telugu template through `GET /api/complaints/{id}/draft-update?language=en|te`; it is never sent automatically. Admin, manager and engineer can inspect `GET /api/field/plan` for ranked draft inspections with synthetic skill/availability matched crew suggestions. No crew is assigned or dispatched.

The integrated host exposes local-session operations routes for complaints,
field observations, review decisions, admin users and audit records. Login with
`POST /api/auth/login`; the server sets an opaque HttpOnly cookie and enforces
the role on every route. Cookie-authenticated mutations also require the
`X-CSRF-Token` header matching the `gridsense_csrf` cookie, and repeated failed
logins are throttled. The development fixture creates `admin`, `manager`,
`engineer`, `technician`, `support` and `consumer` accounts using
`GRID_SENSE_LOCAL_PASSWORD` (default `grid-sense-local`). Configure
`GRID_SENSE_USERS_JSON` with pre-hashed passwords for a shared environment.

### Email verification with EmailJS

To require a code after password sign-in, connect a sending service in the
[EmailJS dashboard](https://dashboard.emailjs.com/). Create a dedicated template
with `{{to_email}}` in **To Email** and `{{verification_code}}` and
`{{expires_minutes}}` in the body. In **Account → Security**, enable sending
from non-browser applications and enable private-key authorization. The backend
calls the [EmailJS send API](https://www.emailjs.com/docs/rest-api/send/).

In the gitignored backend `.env`, set `EMAILJS_SERVICE_ID`,
`EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY` and `EMAILJS_PRIVATE_KEY`.
Configure `GRID_SENSE_USERS_JSON` with each account's existing role, password
hash, and email address. Use distinct account credentials and the address
assigned to that account. Set `GRID_SENSE_EMAIL_VERIFICATION=1` and restart the
backend. Missing credentials or active account emails prevent startup in this
mode. The setting defaults to `0` for the local password-only demo.

After a valid password, `POST /api/auth/login` responds with HTTP 202, a
challenge ID and a masked email. Send the challenge ID and the entered code to
`POST /api/auth/verify-email` to create the usual eight-hour session. Codes
expire after five minutes, allow five attempts and can only be used once.
Starting another send is limited to once per minute per account. Pending
challenges are held by the single backend process and expire on restart.
Password-only sessions require a fresh sign-in after you enable verification.

Set `GRID_SENSE_OPERATIONS_DB` and `GRID_SENSE_SESSION_DB` to SQLite paths to
preserve operational records and hashed sessions across local restarts. Empty
values use isolated in-memory state for tests.

The supplied React role pages use `GET /api/workspace` for role-filtered SQLite
records and `PUT /api/workspace/records/{module}/{record_id}` for versioned
planning edits. Set `GRID_SENSE_WORKSPACE_DB`, or let it default to
`workspace.sqlite` beside `GRID_SENSE_OPERATIONS_DB`. New consumer and support
complaints use the canonical `POST /api/complaints` route and are visible to the
consumer agent; owner-only follow-ups use `POST /api/complaints/{id}/followups`.
See `docs/agent-notes/database-backed-workspace.md` for the exact contract and
the distinction between planning drafts and verified ML/operational evidence.

Field notes and statuses are observations only. The backend has no equipment
switching, crew dispatch, public-send or unverified-restoration endpoint. See
`docs/agent-notes/backend-operations.md` for the route matrix and limitations.


Live case runs are exposed under `/api/cases`, with durable generation history
and authenticated SSE at `/api/cases/{id}/stream`. Set `GRID_SENSE_WORKFLOW_DB`
for a persistent case database, or use the file alongside the operations DB.
Run one application worker. See `docs/agent-notes/live-agent-caseflow.md` for the
complete contract, source invalidation and generation-bound staff review.
