# API contracts
Status: **implemented on `feature/backend-operations` and covered by backend tests**.

The concrete operations contract is documented in `docs/agent-notes/backend-operations.md`.
Each endpoint uses server-side authorization, masked PII, timezone-aware ISO
timestamps and explicit verification state. The local implementation is a
synthetic local store with optional SQLite persistence and is not a production
identity solution. Cookie-authenticated mutations require the `X-CSRF-Token`
header matching the non-HttpOnly `gridsense_csrf` cookie.

Shared principles: ISO 8601 timestamps with timezone, explicit units, stable asset IDs, forecast vs observation labels, evidence references, and explicit unknown/unverified values. Enforce permissions server-side. Never place secrets in this repository.
