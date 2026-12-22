# Frontend + ML + RAG integration handoff

- Branch: `feature/frontend-ml-rag`
- Base: `803a4d6`, containing the fetched frontend, ML/data, and AI/RAG heads.
- Scope: production-readiness work for the three available workstreams. The operations/auth branch is intentionally separate.

## Completed

- RAG chunks can persist in SQLite using `GRID_SENSE_RAG_DB`; uploaded files remain `trusted=false`.
- RAG search detects stale/conflicting versions and instruction-like uploaded text; retrieved text cannot authorize actions.
- Coordinator, demand/network, and consumer/field agents retain explicit allow-listed tool permissions.
- `GRID_SENSE_DATA_SERVICE=ml` selects the published read-only `MLDataAdapter`; default `sqlite` remains fast and no-key.
- ML fixture SQLite read/reset/export handling closes connections before Windows file replacement/cleanup.
- CORS is opt-in through `GRID_SENSE_CORS_ORIGINS`; each response receives an `X-Request-ID`.
- Frontend remains six-role, evidence-first UI with no optimistic operational actions.
- The preview now includes a detailed authentication surface: real server login/session resume, password visibility control, role-derived navigation messaging, sign-out, and clearly labelled synthetic preview identities for demos without credentials.
- Admin UI now includes a role/permission matrix, service status, and data-quality watchlist; Engineer UI includes investigation signals and maintenance priority.

## Verification

- `OPENBLAS_NUM_THREADS=1 python -m pytest -q`: **77 passed**.
- `cd frontend; npm test`: **17 passed**.
- `cd frontend; npm run lint`: passed.
- `cd frontend; npm run build`: passed with Vite 6.4.6.

## Required merge step

The separate `feature/backend-operations` chat must provide authenticated
session/RBAC, complaints, field tasks, review decisions, and audit APIs. It
must mount or authorize the AI and ML routes server-side; frontend role labels
and the AI request body must never be treated as identity. Production still
requires HTTPS, secure session cookies, CSRF protection, rate limits, secrets
management, dependency scanning, persistent backups, and live-service review.
