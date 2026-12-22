# Backend operations and RBAC

Status: implemented and locally verified on `feature/backend-operations`.

The host now provides a local-only, server-authorised operations contract. It
uses an opaque `HttpOnly`, `SameSite=Lax` cookie whose token is resolved on the
server; the browser never selects its effective role. A bearer token with the
same value is accepted for API clients. Local users can be supplied through
`GRID_SENSE_USERS_JSON` with pre-hashed PBKDF2 passwords. If that setting is
absent, the local fixture creates one account per role using
`GRID_SENSE_LOCAL_PASSWORD` for development only.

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
| `GET /api/network/assets` | staff | Synthetic assets; verification is explicit. |
| `GET /api/complaints?q=` | admin/manager/engineer/support | Search returns masked records. |
| `GET /api/complaints/mine` | authenticated | Consumers are limited to their own records. |
| `POST /api/complaints` | admin/manager/support/consumer | Creates an unverified complaint; only the last four service digits are retained. |
| `POST /api/complaints/{id}/escalations` | admin/manager/support | Creates a review draft with `sent=false`; no public communication occurs. |
| `GET /api/field/tasks` | admin/manager/engineer | Lists proposed/assigned tasks; no dispatch. |
| `GET /api/field/tasks/mine` | admin/manager/engineer/technician | Technicians receive assigned work. |
| `POST /api/field/tasks/{id}/notes` | admin/technician | Requires `verification=observation`; never confirms restoration. |
| `POST /api/field/tasks/{id}/status` | admin/technician | Records a work observation, not outage/restoration confirmation. |
| `GET /api/reviews` | admin/manager | Lists the human review queue. |
| `POST /api/reviews/{id}/decision` | admin/manager | Records a staff decision; never dispatches or sends a message. |
| `GET /api/admin/users` | admin | Returns masked user profiles, never password material. |
| `GET /api/admin/audit` | admin | Returns actor, role, action, target and timestamp. |
| `POST /api/chat`, `POST /api/retrieval/search` | authenticated | Existing AI/RAG routes use the server role/session. Client role fields are ignored for authorization. |
| `/api/ml/*` | authenticated staff | Existing synthetic ML router is mounted behind a server-side read dependency. |

All timestamps are timezone-aware ISO 8601 strings. Operational responses carry
explicit `verification` fields. Field notes and status updates use
`verification=observation`; there is no endpoint that turns an observation into
a confirmed outage or restoration. Crew dispatch, equipment switching and
public message sending are intentionally not implemented.

## Verification

`backend/tests/test_operations.py` covers unauthenticated rejection, login and
server-side role selection, masked complaint creation/search, draft escalation,
observation-only field updates, staff review decisions, admin audit access and
mounted ML RBAC. The operations store is in-memory and synthetic; it must be
replaced by a transactional persistence layer and an enterprise identity
provider before production use.
