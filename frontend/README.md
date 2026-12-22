# GridSense AI frontend

React + Vite control-room workspace for the PS03 electricity distribution scenario.

## Run locally

Requirements: Node.js 18+ (tested on Node 24), npm.

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. The app opens in **synthetic demonstration** mode. Use the **Demo role** selector to review all six workspaces. Demo complaint, approval, escalation and field-note actions prepare local drafts only; they do not claim a server wrote a record. The consumer's example history is restricted to one synthetic account.

### Connect the actual AI/RAG service

The current integration branch contains the AI/RAG service and ML/data service. For an isolated AI-only checkout, use:

```sh
# from repository root, if you specifically need the isolated AI branch
git fetch --all
git worktree add --detach ../gridsense-ai-service origin/feature/ai-rag-agents
cd ../gridsense-ai-service
python -m pip install -r requirements.txt
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

In another terminal run the frontend. Vite proxies `/api` and `/health` to `http://127.0.0.1:8000`. Override `GRIDSENSE_API_TARGET` in frontend/.env for development. Production hosting must configure its own same-origin reverse proxy; `VITE_API_BASE` optionally supports a known trusted API base with appropriate CORS and session configuration. Do not set secrets in Vite variables.

Use a staff demo role and open **AI evidence assistant**. The chat, source search and supported document upload call the actual endpoints; unavailable endpoints show errors, not simulated answers. Only synthetic data should be used in the AI demo (its request role is not an authenticated identity). Connected mode uses the backend's local session cookie and server-enforced role permissions.

**Connected mode**: the sign-in screen calls the operations contracts. The app takes the role from a successful `GET /api/auth/me` response, disables the demo selector, and requests authorised records. The backend remains a local synthetic demo: server RBAC, opaque HttpOnly sessions, masked PII, audit records and draft-only operational actions are implemented, but this is not a live utility control system.

## Checks

```sh
npm ci
npm run lint
npm test
npm run build
```

Optional Chromium smoke test (with Vite and AI backend running in separate terminals):

```sh
python -m pip install playwright
# Supply the installed browser binary; e.g. /usr/bin/chromium on Linux.
CHROMIUM_PATH=/usr/bin/chromium python tests/smoke.py
```

The smoke test performs synthetic chat, retrieval and one synthetic upload against the AI service. Operations authentication and ticket behavior are covered by backend `TestClient` tests. Set `GRIDSENSE_FRONTEND_URL` and `GRIDSENSE_SMOKE_REPORT` as needed. Screenshots are generated outside the repository.

See [frontend branch notes](../docs/agent-notes/frontend-dashboards.md) for the exact base, contracts, integration blockers, test results and handoff.
