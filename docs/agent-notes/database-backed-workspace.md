# Database-backed supplied workspace

Branch start: `3b3d905` on `main`. This branch adds server-backed data to the supplied React role dashboards while preserving the canonical GridSense operations, ML and RAG routes.

## Data path

```text
Supplied React role page
  -> authenticated /api/workspace snapshot
  -> role-filtered SQLite workspace_records (synthetic planning records)
  -> versioned PUT draft edit + workspace_audit

Consumer/support new complaint
  -> POST /api/complaints
  -> OperationsStore in operations.sqlite
  -> /api/workspace complaint projection + /api/chat consumer agent

Consumer follow-up
  -> POST /api/complaints/{id}/followups
  -> owner check + masked note + no status change
```

The initial ~2,300 supplied records are exported from `frontend/src/supplied/Management.tsx` to `backend/data/supplied-workspace.json` and inserted once on a fresh workspace database. Later restarts read the stored rows; seed values do not overwrite edits. `start-backend.ps1` sets `GRID_SENSE_OPERATIONS_DB=runtime/operations.sqlite`, so the workspace defaults to `runtime/workspace.sqlite`. Set `GRID_SENSE_WORKSPACE_DB` for another file. Without either path the workspace uses isolated memory, as in tests. SQLite WAL, parameterized statements, a lock, a record version precondition and a transaction protect local writes. This supports a single demo host; multi-process coordination needs a shared transactional service.

## API contract

All endpoints use the existing opaque server session. Cookie-authenticated writes require the existing CSRF header. JSON responses use `Cache-Control: no-store`.

| Route | Access | Response / write rule |
|---|---|---|
| `GET /api/workspace` | signed-in users | `modules` is a 14-element array of role-filtered records, plus `versions`, `allowed_modules`, `writable_modules`, `updated_at`, `source`, `operational_verification`. |
| `PUT /api/workspace/records/{module}/{record_id}` | module-specific staff role | Body `{"record": { ... }}`. Use `If-Match: 1` for update or `If-None-Match: *` for create. Returns record, new version, timestamp and `draft_only: true`. Stale writes return 409. |
| `POST /api/complaints` | consumer, support, manager, admin | Canonical complaint registration. Allows the documented service categories; reports remain unverified. |
| `POST /api/complaints/{id}/followups` | owning consumer only | Body `{"kind":"Additional information","note":"..."}`. Appends a masked note without changing complaint verification or sending a message. |

Example after logging in as admin:

```http
GET /api/workspace
Cookie: gridsense_session=<opaque>
```

```http
PUT /api/workspace/records/8/INS-812
Cookie: gridsense_session=<opaque>
X-CSRF-Token: <cookie value>
If-Match: 1
Content-Type: application/json

{"record":{"id":"INS-812","name":"Feeder protection review","area":"NTR","info":"FDR-610","status":"Awaiting review","evidence":"Synthetic observation for staff review"}}
```

Read access is role-specific. The consumer is scoped to the synthetic `CON-531` connection and canonical complaints owned by its session. The technician sees only its own inspection drafts and linked assets. The engineer sees its own staff/inspection records and NTR consumer records. Server checks apply independently of URL hash or page navigation. Workspace rows cannot edit the auth permission table, historical workbook rows, confirmed restoration, dispatch, public sends, or approved shutdowns. Canonical `C-` complaints cannot be edited through generic workspace PUT.

## Important boundary

The supplied plant overview, weather chart, sample bills, consumer notices and several explanatory panels remain **illustrative fixtures**. There is no live utility telemetry, billing gateway, equipment control, public notification, crew dispatch or external identity provider. Workspace feeder/transformer edits are planning drafts in a separate SQLite table and **do not retrain the ML model or alter canonical capacity evidence**. This prevents a visual edit from silently becoming a verified operating limit. Dedicated asset import/validation and authorised evidence workflows are needed for that integration.

The canonical assistant reads registered complaints through `IntegratedData`; text similarity remains review-only and asset mapping unknown for new locations is left unknown. Uploaded inspection photos remain local previews and are rejected by the workspace API; a separate scoped evidence upload and verification pipeline is required. The consumer UI's rule-based mini assistant remains a preview; the full chatbot and RAG are at `/connected.html`.

The consumer-field agent also reads the supplied SQLite complaint and transformer-mapping rows through a read-only adapter. Each row has its workspace source ID and stays unverified synthetic evidence. The demand agent's rated capacities and ML predictions continue to use the controlled ML dataset, so a planning edit cannot change a forecast silently.

The supplied workbook and ML fixture both contain IDs such as `T-04` but disagree on their feeder (`F-03` versus `F-12`). The adapter exposes supplied asset IDs as `workspace:T-04` and `workspace:F-03`. This is an explicit source namespace, not a verified mapping to the ML asset. It prevents a sample workbook row from overwriting the F-12 mapping or falsely grouping complaints. Reconciliation across sources requires staff validation.

## Changed files

- `backend/app/workspace.py`: SQLite workspace, seed, role scoping, version checks, draft validation and audit.
- `backend/data/supplied-workspace.json`: exported synthetic seed.
- `backend/app/main.py`, `backend/app/operations.py`, `backend/app/integration.py`: routes, canonical complaint registration, owner-only follow-ups and source-scoped agent reads.
- `frontend/src/supplied/App.tsx`, `ConnectedCase.tsx`, `ConsumerPortal.tsx`, `Management.tsx`, `SupportData.ts`: server load, auth gate, saves and canonical complaint path.
- `.env.example`, READMEs and test files: setup and checks.

## Verification

Run `python -m pytest backend/tests -q`, `npm run typecheck:supplied`, `npm run lint`, `npm test`, `npm run build`, and `python -u tests/supplied_smoke.py` in `frontend/` while the two dev servers are running. `test_workspace_api.py` covers auth, role scope, CSRF, version conflict, persisted edit after restart, shutdown coverage, false restoration, owner-only follow-up, PII masking and assistant visibility of a newly registered complaint. Browser smoke signs into all five supplied role pages and runs the three-agent F-12 case.

Measured on this branch: full backend suite **70 passed** after source namespacing, frontend unit suite **18 passed**, supplied role TypeScript check, ESLint and Vite build passed. After the final technician read-scope adjustment, the targeted workspace suite **5 passed**. Browser smoke signed into all five supplied role pages, found the technician's assigned inspection, and displayed the three-agent F-12 case on the final backend.

The backend still has an operations JSON state blob in SQLite, a separate synthetic ML data store, and environment-configured local accounts. These are suitable for the local demo; a shared production service would need normalized operational persistence, migrations, a real identity provider and real source integration.

Design references: [SQLite WAL](https://www.sqlite.org/wal.html) and [transaction isolation](https://www.sqlite.org/isolation.html) for local persistence; [FastAPI dependency/security features](https://fastapi.tiangolo.com/features/) for server-side route checks; [OWASP Agent Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html) for keeping retrieved or user-entered data outside the permission boundary.
