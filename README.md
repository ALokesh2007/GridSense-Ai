# GridSense-Ai

Open `http://127.0.0.1:5173/` for **Sign in / Register**, then the original **Kinetiq / GridSense dashboard**. Its layout and role dashboards are preserved. Run `./start-demo.ps1` to enable the public local sample accounts shown on the login page: `demo-admin`, `demo-manager`, `demo-engineer`, `demo-support`, `demo-technician`, `demo-consumer`, password `grid-sense-demo`. Registration creates a persistent consumer account; it cannot grant staff permissions or ownership of an existing service. See [login, registration and the full AI flow](docs/agent-notes/login-register-and-ai-flow.md).

The **F-12 evidence desk** includes real case-specific RAG/agent actions, citations and live case updates. Administrators can open **Database explorer** from the account bar to inspect actual SQLite records. Open **Service desk** for field follow-up, completion evidence and workbook forecasts. The separate investigation workspace remains available at `/#investigate`. See the [connected investigation guide](docs/agent-notes/connected-investigation.md) for permissions and test results.

The [admin dashboard](http://127.0.0.1:5173/#admin) includes the A1 load forecast chatbot. The chatbot defaults to the imported electricity workbook. Pick an asset from the register or import a replacement workbook on the dashboard. A1 computes 24-hour, 7-day, and 30-day forecasts and cites the data used. The response names the cloud provider or identifies the local fallback. Select **PS03 scripted sample** to run the F-12 demonstration. Workbook forecasts report peak days, and transformer capacity risk requires comparable load and rating units.

See the [SQLite schema and verification guide](docs/agent-notes/sqlite-schema.md) for the database files, table definitions, and integrity checks.

The [two-agent architecture](docs/agent-notes/two-agent-architecture.md) defines central RAG routing, the exact backend package structure, and the weather predictions in A1.

Run `python -m pip install -r requirements-embeddings.txt`, copy `.env.example` to `.env`, and run `./start-backend.ps1` from the root. Then run `cd frontend; npm ci; npm run dev` in another terminal. The local multilingual embedding model downloads once; no API key is needed. The AI/RAG backend lives in `backend/`. See `frontend/README.md`, `backend/README.md`, and `docs/agent-notes/ai-rag-agents.md` for contracts, safety limits and provider setup.

For area-based complaint review, exact service mapping, customer timelines and optional local multilingual embeddings, see `docs/agent-notes/area-complaint-intelligence.md`.

The central RAG now combines cited policy documents with live read-only snapshots of the synthetic asset graph, utilization, recent load, modelled risk, alerts, maintenance, area complaint groups and field observations. See `docs/agent-notes/central-rag.md` for retrieval, role boundaries, and deployment limits.

The supplied electricity workbook now powers an area distribution and forecast desk, with a connected customer → engineer → admin → technician photo → admin completion draft journey. See `docs/agent-notes/workbook-service-desk.md` for source mapping, data-quality findings, roles and setup.
