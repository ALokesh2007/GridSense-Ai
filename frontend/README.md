# GridSense AI frontend

The default page at `/` is the React/TypeScript frontend supplied in `C:/Users/Admin/Downloads/code/`. Its original files are copied to `src/supplied/` and images to `public/`; the source folder in Downloads is unchanged. The Kinetiq plant, weather, bills and sector panels remain illustrative. The five role dashboards now require a backend session and load synthetic planning records from SQLite through `/api/workspace`.

The TSX dashboard includes an **F-12 evidence desk** for citations and agent handoffs. Its top navigation opens the **Service desk** at `/#service-desk` for customer intake, engineer recommendations, admin approval, technician photos and workbook forecasts.

`/connected.html` also opens the TSX dashboard. The older GridSense operations console is available at `/legacy.html`.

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

Open `http://127.0.0.1:5173/` for the TSX preview. The local demo usernames are `admin`, `manager`, `engineer`, `technician`, `support`, `consumer`. The demo password is `grid-sense-local`. Both Vite development and build previews proxy `/api` to `http://127.0.0.1:8002` by default. Set `GRIDSENSE_API_TARGET` to use a different local backend.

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

The remaining PS03 role modules are preserved at `/legacy.html`; the main `/` and `/connected.html` entries continue to use the supplied TSX application. Legacy management modules include optional `/api/operations/*` integrations. The current backend implements the workspace and service-desk contracts instead; unavailable legacy operations show an API error and do not report a successful write. See [the preserved PS03 branch notes](../docs/agent-notes/frontend-ps03-completion.md).
