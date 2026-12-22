# Backend operations and RBAC

Status: implemented and locally verified on `feature/backend-operations`.

The host now provides a local, server-authorised operations contract. It uses
an opaque `HttpOnly`, `SameSite=Lax` cookie whose token is resolved on the
server; the browser never selects its effective role. A bearer token with the
same value is accepted for API clients. Local users can be supplied through
`GRID_SENSE_USERS_JSON` with pre-hashed PBKDF2 passwords. If that setting is
absent, the local fixture creates one account per role using
`GRID_SENSE_LOCAL_PASSWORD` for development only.

Set `GRID_SENSE_OPERATIONS_DB` and `GRID_SENSE_SESSION_DB` to SQLite paths for
durable local state and hashed server sessions across process restarts. Empty
values intentionally use in-memory state for tests. SQLite is a local fallback,
not a substitute for a production transactional database or identity provider.

## Roles

`admin`, `manager`, `engineer`, `technician`, `support`, and `consumer` are the
only accepted roles. The server checks these roles on every route. The UI's
navigation visibility is not an authorization boundary.

## Routes

| Method and path | Access | Contract notes |
|---|---|---|
| `POST /api/auth/login` | public | Accepts `username` and `password`; sets an opaque session cookie. |
| `GET /api/auth/me` | authenticated | Returns role and masked profile only. |
| `POST /api/auth/logout` | public/session | Revokes the current server session. |
| `GET /api/network/assets` | admin/manager/engineer | Synthetic assets; verification is explicit. |
| `GET /api/complaints?q=` | admin/manager/engineer/support | Search returns masked records. |
| `GET /api/complaints/mine` | authenticated | Consumers are limited to their own records. |
| `POST /api/complaints` | consumer/support/manager/admin | Creates an unverified complaint; only the last four service digits are retained. Staff registration is never assigned to the staff actor as consumer owner. |
| `POST /api/complaints/{id}/followups` | owning consumer | Adds a masked note without changing verification or sending a message. |
| `GET /api/workspace` | authenticated; role-scoped | SQLite planning records and per-record versions for the supplied dashboards. |
| `PUT /api/workspace/records/{module}/{id}` | module-specific staff roles | Versioned, audited draft edits; requires `If-Match` or `If-None-Match`. |
| `POST /api/complaints/{id}/escalations` | admin/manager/support | Creates a review draft with `sent=false`; no public communication occurs. |
| `GET /api/complaints/{id}` | authenticated | Returns a scoped masked complaint; consumers cannot read another consumer's record. |
| `POST /api/complaints/{id}/confirmation` | admin/manager/engineer | Requires `evidence_verified=true`, evidence references and a source; explicitly records authorized confirmation only. |
| `GET /api/field/tasks` | admin/manager/engineer | Lists proposed/assigned tasks; no dispatch. |
| `GET /api/field/tasks/mine` | admin/manager/engineer/technician | Technicians receive assigned work. |
| `GET /api/field/tasks/priority` | admin/manager/engineer | Ranks critical-service and long-duration work; never assigns or dispatches. |
| `POST /api/field/tasks/{id}/notes` | admin/technician | Requires `verification=observation`; never confirms restoration. |
| `POST /api/field/tasks/{id}/status` | admin/technician | Records a work observation, not outage/restoration confirmation. |
| `POST /api/field/tasks/{id}/confirmation` | admin/manager/engineer | Requires verified evidence; records confirmation separately from observations. |
| `GET /api/reviews` | admin/manager | Lists the human review queue. |
| `POST /api/reviews/{id}/decision` | admin/manager | Records a staff decision; never dispatches or sends a message. |
| `GET /api/admin/users` | admin | Returns masked user profiles, never password material. |
| `GET /api/admin/audit` | admin | Returns actor, role, action, target and timestamp. |
| `POST /api/chat`, `POST /api/retrieval/search` | admin/manager/engineer/support | Existing AI/RAG routes use the server role/session. Client role fields are ignored for authorization. |
| `/api/ml/*` | admin/manager/engineer | Existing synthetic ML router is mounted behind a server-side read dependency. |

All timestamps are timezone-aware ISO 8601 strings. Operational responses carry
explicit `verification` fields. Field notes and status updates use
`verification=observation`; there is no endpoint that turns an observation into
a confirmed outage or restoration. Crew dispatch, equipment switching and
public message sending are intentionally not implemented.

## Verification

`backend/tests/test_operations.py` covers unauthenticated rejection, login and
server-side role selection, CSRF, login throttling, masked complaint
creation/search, draft escalation, observation-only field updates, authorized
evidence confirmation, priority ranking, staff review decisions, admin audit
access, mounted ML RBAC, and SQLite persistence. The records remain synthetic;
replace the local fallback with a production transactional database and
enterprise identity provider before live use.
