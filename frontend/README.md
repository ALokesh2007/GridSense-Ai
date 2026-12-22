# GridSense AI frontend

The default page at `/` is the React/TypeScript frontend supplied in `C:/Users/Admin/Downloads/code/`. Its original files are copied to `src/supplied/` and images to `public/`; the source folder in Downloads is unchanged. The Kinetiq plant, weather, bills and sector panels remain illustrative. The five role dashboards now require a backend session and load synthetic planning records from SQLite through `/api/workspace`.

The supplied page now contains an **F-12 evidence desk**. Sign in there with an existing manager/admin demo account and run the combined case. It calls the real FastAPI `/api/chat` endpoint and displays the central RAG citations, network forecast, complaint groups, field conflict and coordinator review. The top strip links to that desk and to `/connected.html`.

`/connected.html` is the authenticated GridSense operations app. It includes the full case center, chatbot, retrieval/document upload, role dashboards, forecasts, complaint workflow, field evidence and review queue. Its server session and CSRF handling enforce access. The backend and ML data remain local synthetic fixtures; no switching, dispatch or public message is automatic.

On the supplied page, URL hashes cannot grant a role. Sign in with the matching account to open `#manager`, `#engineer`, `#support`, `#field` or `#consumer`. Workspace edits go to SQLite with a version check and audit entry. New consumer and support complaints go to the canonical complaint API and become visible to the complaint agent; consumer follow-ups are owner-scoped. Generic workspace edits cannot confirm restoration, dispatch crews or approve shutdowns. Image evidence is a local preview and is not accepted by the backend. See [workspace API and integration boundaries](../docs/agent-notes/database-backed-workspace.md).

## Run

From the repository root:

```powershell
python -m pip install -r requirements.txt
./start-backend.ps1
```

In another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/` for the supplied frontend, or `http://127.0.0.1:5173/connected.html` for the authenticated workspace. The local demo usernames are `admin`, `manager`, `engineer`, `technician`, `support`, `consumer`; password is `grid-sense-local`. Use `manager` to demonstrate all three agents. Keep these demo credentials on a local machine only. Vite proxies `/api` to `http://127.0.0.1:8002` by default; override `GRIDSENSE_API_TARGET` for a different local backend.

## Verify

```powershell
npm run typecheck:supplied
npm run lint
npm test
npm run build
python -u tests/supplied_smoke.py
python -u tests/connected_smoke.py
```

The browser scripts need Playwright and an installed Microsoft Edge browser. See [exact frontend integration notes](../docs/agent-notes/supplied-frontend-integration.md) for the two entry points, source mapping and limitations. Backend/RAG setup, optional Gemini key and no-key operation are in [AI agent notes](../docs/agent-notes/ai-rag-agents.md).

## Live case communication

Sign into the supplied frontend as manager/admin and open **Live agent data flow**.
The panel streams actual central RAG retrieval, tool calls, specialist handoffs,
reconciliation and coordinator decisions. Save a complaint in the panel or upload
a document to trigger a new database-backed case generation without reloading.
The same panel appears in the connected case center. Full API, data-flow diagram,
recovery behaviour and deployment boundaries are in
[the live workflow notes](../docs/agent-notes/live-agent-caseflow.md).
