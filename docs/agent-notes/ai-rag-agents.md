# AI RAG Agents branch notes

- Base commit: `62f89c4` (main, synced with origin/main on 2026-12-22)
- Branch: `feature/ai-rag-agents`
- Owner: AI, retrieval and agent-workflow
- Status: implementation complete on branch; PR pending

## Integrated branch update

This local branch now includes the fetched `feature/ml-data-integration`,
`feature/frontend-dashboards` and `feature/backend-operations` work via
integration commits. The backend operations contract is documented separately
in `docs/agent-notes/backend-operations.md`.

Combined verification: `OPENBLAS_NUM_THREADS=1 python -m pytest -q` — **89
passed**; `cd frontend; npm test` — **18 passed**; `npm run lint` — passed;
`npm run build` — passed with Vite 6.4.6. The ML branch's Windows SQLite
fixture writer now closes read/write connections before replacement/cleanup;
the import/reset test passes on Windows. Operations/auth is now mounted by the
integrated host; its local-session and server-RBAC contract is documented in
`docs/agent-notes/backend-operations.md`.

## Changed files

- `backend/app/main.py`: FastAPI chat, retrieval and upload contracts.
- `backend/app/agents.py`: coordinator, demand/network agent and consumer/field agent.
- `backend/app/tools.py`: server-side allow-listed tools with Pandas calculations and synthetic F-12 fixture.
- `backend/app/data.py`: parameterised SQLite schema and named data services; no model SQL.
- `backend/app/retrieval.py`: cited local retrieval and PDF/DOCX/TXT/CSV/XLSX ingestion.
- `backend/app/matching.py`: English, Telugu and Romanised Telugu matching signal with no automatic cross-asset merge.
- `backend/app/safety.py`: prompt-injection/action guard and PII masking.
- `backend/app/provider.py`: optional Gemini REST adapter; no-key mode is default.
- `backend/tests/test_ai_rag_agents.py`, `backend/tests/test_prompt_matrix.py`: safety, citations, restrictions, multilingual matching, stale/conflicting evidence, F-12 and 28 prompt cases.
- `requirements.txt`, `.env.example`, `backend/README.md`.

## API contracts

`POST /api/chat` accepts `{"question":"...","role":"operator"}` and returns `answer`, `route`, `evidence`, `agent_results`, `conflicts`, `staff_review_required`, `safety_reasons`, `mode`, and `limitations`.

`POST /api/retrieval/search` accepts `{"query":"...","top_k":5}` and returns `results` with source ID, title, version, effective date, page/row and citation, plus stale/conflict review state.

`POST /api/documents/upload` accepts one multipart `file`; supported types are PDF, DOCX, TXT, CSV and XLSX, maximum 10 MB. It returns chunk count and citations. Uploaded content is untrusted and `trusted: false`.

## Verification

Command: `python -m pytest -q`

Result: **38 passed** on 2026-12-22. This covers no-key local operation, citations, restricted tool access, SQLite/Pandas calculations, 24h/7d/30d forecasts, Telugu/Romanised Telugu matching, similar text at different assets, stale/conflicting rules, prompt injection, false restoration claims, PII masking, unsupported uploads, optional-provider fallback, and all 28 prompt cases.

## Provider setup

The demo runs without a key. To optionally use Gemini, create a key at `https://aistudio.google.com/apikey`, copy `.env.example` to `.env`, set `GRID_SENSE_LLM_PROVIDER=gemini` and `GEMINI_API_KEY=...` locally, and never commit `.env`. ChatGPT Plus does not automatically provide a Gemini/API key. Missing or invalid keys, quota (`429`) and connectivity errors produce actionable messages; unset the provider to return to local mode.

## Limitations and integration

Data in this branch is synthetic and not live telemetry. The integrated host
enforces server-side session/RBAC checks for AI/RAG access; agent tool
permissions and operational draft-only safety remain in place. The supplied
problem-statement images were not present in the checkout, so this
implementation follows the repository's written PS03 context and shared
contracts.
