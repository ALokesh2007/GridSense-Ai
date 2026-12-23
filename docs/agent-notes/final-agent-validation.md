# Final two-agent and central RAG validation

Run on 2026-12-23 against commit `a67738ac662260feb60b066c97aa5cf733301071`. No implementation change was needed. There are two restricted specialist agents, Demand and Network Risk (`demand_network`) and Consumer Complaint and Field Coordination (`consumer_field`), with central RAG routing, validation and reconciliation.

## Automated regression results

**140 passed in 115.27 seconds**, covering `backend/tests` and `tests/ml_data`. The run disabled cloud providers, local embeddings, email verification and startup warmup, and selected isolated/in-memory stores rather than the demo's persistent databases. Individual fixtures used temporary SQLite files where persistence was under test.

| Relevant test module | Passed | What was checked |
| --- | ---: | --- |
| test_ai_rag_agents | 14 | No-key operation, citations, real tool permission denials, multilingual matching, location separation, injection, restoration guards, provider failure handling and untrusted upload persistence |
| test_central_rag | 4 | Asset and role scoping, untrusted policy uploads, injection review and startup vector reuse (controlled model fixture) |
| test_integrated_flow | 9 | Real ML-backed calculations, structured handoffs, shared RAG source IDs, policy and field conflicts, safe communication drafts and permissions |
| test_live_workflow | 4 | Committed complaint/document/field-note changes trigger new generations; obsolete reviews rejected; persistence, event replay and safe failed runs |
| test_prompt_matrix | 30 | 28 routing scenarios plus combined conflict handling and separated numerical output checks |

The remaining 79 tests cover supporting application, dataset, database, account, permissions and ML behavior. Routing assertions alone are not evidence of forecast accuracy: outcome assertions in the integration and ML suites provide separate checks. Synthetic sample results do not establish real-grid performance.

The machine-readable local report is `runtime/final-agent-tests.xml` (ignored by Git). Pytest also emitted the existing warning about the unset future pytest-asyncio fixture-loop default; no tests failed.

## Actual BGE-M3 and HTTP checks

A separate temporary backend on port 8013 used the real cached `BAAI/bge-m3` model (1,024 dimensions), local Qdrant, LangGraph, ML-backed synthetic records and isolated SQLite databases. Cloud explanation providers were disabled. The normal demo backend and its data were preserved. Three real `/api/chat` requests passed:

| Request | Actual specialist route | Cited evidence items | Elapsed |
| --- | --- | ---: | ---: |
| F-12 next-day demand and weather | demand_network only | 5 | 47.92 s |
| Two-village low-voltage complaints | consumer_field only | 5 | 59.73 s |
| Combined F-12 forecast, complaints and field evidence | demand_network, consumer_field | 16 | 2.25 s |

Each response used the local deterministic answer mode with real semantic retrieval and included source IDs, versions and page/row citations. The combined assertion verified matching RAG source IDs delivered to both agents, the scripted 108% forecast, the separate C-127 complaint on another feeder, a reported conflict, required staff review, and no crew dispatch or public message.

These timings were collected during concurrent browser checks with a cold document-vector cache; they are observations, not a performance benchmark. First requests were slow. Before a presentation, start with `GRID_SENSE_DEMO_WARMUP=1` and wait for startup completion. The 108% figure is the scripted PS03 sample, not a claim about live telemetry. Structured HTTP results are saved locally at `runtime/final-agent-http-results.json` (ignored by Git).

## Real frontend and event delivery

The Vite test frontend on port 5174 pointed to the isolated backend. Both existing Playwright scripts passed:

- `frontend/tests/supplied_smoke.py`: five authenticated role workspaces; the combined F-12 result with all five required policy sources and weather; separate A1 and A2 questions invoked only the expected specialist; no browser JavaScript errors.
- `frontend/tests/live_flow_smoke.py`: authenticated EventSource stream displayed actual agent/tool/RAG events; saving a synthetic complaint and uploading a document each advanced the visible case generation without a page reload. Screenshot: `runtime/live-agent-flow.png`.

Test API: `http://127.0.0.1:8013`; test frontend: `http://127.0.0.1:5174`. The test servers were temporary; the normal website remains on port 5173 with backend port 8002. Test-generated databases were kept under `runtime/final-agent-qa-*`, separate from the demo files.

No live utility systems, public messaging, crew dispatch or equipment operations were exercised. Optional paid-provider connectivity was outside this no-key validation; provider error/fallback behavior was covered using test doubles.
