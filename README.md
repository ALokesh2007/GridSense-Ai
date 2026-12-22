# GridSense-Ai

The Kinetiq React/TypeScript frontend is at `http://127.0.0.1:5173/`. Open **Service desk** to use the authenticated complaint workflow and workbook forecasts. The F-12 evidence desk uses the same local FastAPI backend.

The [admin dashboard](http://127.0.0.1:5173/#admin) includes the A1 load forecast chatbot. The chatbot defaults to the imported electricity workbook. Pick an asset from the register or import a replacement workbook on the dashboard. A1 computes 24-hour, 7-day, and 30-day forecasts and cites the data used. The response names the cloud provider or identifies the local fallback. Select **PS03 scripted sample** to run the F-12 demonstration. Workbook forecasts report peak days, and transformer capacity risk requires comparable load and rating units.

See the [SQLite schema and verification guide](docs/agent-notes/sqlite-schema.md) for the database files, table definitions, and integrity checks.

The [two-agent architecture](docs/agent-notes/two-agent-architecture.md) defines central RAG routing, the exact backend package structure, and the weather predictions in A1.

Run `python -m pip install -r requirements-embeddings.txt`, copy `.env.example` to `.env`, and run `./start-backend.ps1` from the root. Then run `cd frontend; npm ci; npm run dev` in another terminal. The local multilingual embedding model downloads once; no API key is needed. The AI/RAG backend lives in `backend/`. See `frontend/README.md`, `backend/README.md`, and `docs/agent-notes/ai-rag-agents.md` for contracts, safety limits and provider setup.

For area-based complaint review, exact service mapping, customer timelines and optional local multilingual embeddings, see `docs/agent-notes/area-complaint-intelligence.md`.

The central RAG now combines cited policy documents with live read-only snapshots of the synthetic asset graph, utilization, recent load, modelled risk, alerts, maintenance, area complaint groups and field observations. See `docs/agent-notes/central-rag.md` for retrieval, role boundaries, and deployment limits.

The supplied electricity workbook now powers an area distribution and forecast desk, with a connected customer → engineer → admin → technician photo → admin completion draft journey. See `docs/agent-notes/workbook-service-desk.md` for source mapping, data-quality findings, roles and setup.
