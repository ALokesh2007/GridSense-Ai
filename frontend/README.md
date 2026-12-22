# GridSense AI frontend

The default page at `/` is the React/TypeScript frontend supplied in `C:/Users/Admin/Downloads/code/`. Its original files are copied to `src/supplied/` and images to `public/`; the source folder in Downloads is unchanged. The Kinetiq plant, power sector, role dashboards and editable workspace remain **visual/sample data**, not authenticated utility records.

The supplied page now contains an **F-12 evidence desk**. Sign in there with an existing manager/admin demo account and run the combined case. It calls the real FastAPI `/api/chat` endpoint and displays the central RAG citations, network forecast, complaint groups, field conflict and coordinator review. The top strip links to that desk and to `/connected.html`.

`/connected.html` is the authenticated GridSense operations app. It includes the full case center, chatbot, retrieval/document upload, role dashboards, forecasts, complaint workflow, field evidence and review queue. Its server session and CSRF handling enforce access. The backend and ML data remain local synthetic fixtures; no switching, dispatch or public message is automatic.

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
