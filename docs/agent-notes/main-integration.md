# Main integration verification

Starting main: `db38c8f`. Integration branch: `codex/integrate-main`.

All local and GitHub branch tips are included. The latest `codex/account-settings` history already included the current backend, supplied TSX frontend, ML, central RAG, live agent workflow, workbook integration and email verification. The remote-only `feature/frontend-ps03-completion` commit `6398f58` was merged separately to preserve its additional legacy role modules and tests.

Conflict resolution preserves the current TSX entries at `/` and `/connected.html`, Tailwind setup, existing backend proxy, email verification, session handling, account settings, evidence confirmations and case center. The older role-management additions are available through `/legacy.html`. Synthetic preview navigation now ignores unauthenticated API rejection events; actual connected sessions still expire normally. Legacy management screens retain their optional `/api/operations/*` contracts and show errors when those endpoints are unavailable; active workspace and complaint-journey flows use the existing backend contracts.

The account-deletion table is included in the SQLite inventory (26 schema tables overall; 15 in the seven configured demo stores). A migration check verifies that reapplying the session schema retains deletion markers.

Validation on the combined source:

- `python -m pytest backend/tests tests/ml_data -q`: **137 passed**, using isolated no-key settings, disabled startup warmup and optional embeddings, and no live provider credentials.
- Frontend unit tests: **37 passed**.
- Supplied TypeScript check, ESLint and Vite build: passed for all three entry points.
- `frontend/tests/legacy_navigation_smoke.py`: **36 role pages rendered**, across all six roles, with no browser runtime errors. API rejection is mocked to avoid altering real accounts or operational data.
- All remote branch heads were verified as ancestors of the integration branch before publication.

Existing boundaries remain documented in the feature notes: utility data is synthetic/imported, deployment is a single host, optional legacy integration endpoints are not a claim of a completed production API, and public messages/equipment actions remain controlled drafts.
