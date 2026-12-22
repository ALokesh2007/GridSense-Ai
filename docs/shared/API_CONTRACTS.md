# API contracts
Status: **not yet agreed or verified**. Do not assume endpoints already exist.

Each owner must document actual endpoint, method, auth role, request and response examples, errors, source timestamp, verification state and migration impact in `docs/agent-notes/<branch>.md` and PR. Agent 4 consolidates after review. Coordinate existing schema before adding a new one.

Shared principles: ISO 8601 timestamps with timezone, explicit units, stable asset IDs, forecast vs observation labels, evidence references, and explicit unknown/unverified values. Enforce permissions server-side. Never place secrets in this repository.
