# Central RAG and two specialist agents

The [TSX control room](http://127.0.0.1:5173/#live-case) accepts a question, applies the signed-in user's permissions and invokes one LangGraph workflow. The central RAG node classifies the question and retrieves one evidence snapshot. A1 and A2 consume that snapshot and use their own restricted tools. The workflow validates and combines the results for staff review.

```mermaid
flowchart LR
    UI[TSX control room] --> RAG[Central RAG: classify and retrieve]
    DB[(Qdrant vectors, source documents and grid records)] --> RAG
    RAG --> A1[A1 Demand and Network Risk]
    RAG --> A2[A2 Consumer and Field]
    A1 --> V[Validate and combine evidence]
    A2 --> V
    V --> UI
    UI --> Staff[Human review and approval]
```

```text
backend/app/
├── rag/
│   ├── ingestion.py
│   ├── embeddings.py
│   ├── vector_store.py
│   ├── retriever.py
│   ├── classifier.py
│   └── rag_engine.py
├── agents/
│   ├── demand_risk.py
│   ├── consumer_field.py
│   └── agent_tools.py
├── orchestration/
│   ├── state.py
│   └── workflow.py
├── ml/
│   ├── forecasting.py
│   ├── risk_prediction.py
│   └── anomaly_detection.py
├── database/
│   └── connection.py
└── main.py
```

The graph supports demand, consumer, combined and policy-only requests. For a combined request, A1's findings are available to A2 as supporting evidence. Validation records mapping disputes, outdated and conflicting policy, and missing field confirmation. Complaint intake, queue assignment and technician photo review are application workflow steps.

Qdrant uses one local vector collection. The retriever scopes candidates by dataset, assets and role before similarity scoring. Hybrid ranking combines vector similarity with weighted keywords, exact references and source coverage. Required policy versions are included for combined cases. Citations retain the source ID, date and sheet row or page. The local vector index is rebuilt on demand from persisted sources.

A1 uses the existing validated demand model, overload and anomaly calculations. Its weather model reports recent observations and forecasts for 24 hours, 7 days and 30 days, with dated source references and ranges based on the final 30 days of historical error. Workbook records provide high and low temperatures and rainfall where available. The PS03 fixture supplies its temperature proxy only. The workbook series represents all sample cities and begins forecasting after the workbook cutoff. These are synthetic weather projections.

The demo uses BGE-M3 dense embeddings, keyword matching and local Qdrant. Allow the initial weight download, then set `GRID_SENSE_EMBEDDING_LOCAL_ONLY=1` for offline startup. The control room reports the embedding model and the vector dimension used for each retrieval. The graph invokes the two constrained tool-backed specialists directly.

The demo runs without API keys by default. For an optional plain-language draft in the TSX evidence desk, create one key in [Google AI Studio](https://aistudio.google.com/apikey) and set `GRID_SENSE_LLM_PROVIDER=gemini` and `GEMINI_API_KEY` in the repository root `.env`. Restart the backend after saving. The default model is `gemini-3.1-flash-lite`; use `GEMINI_MODEL` to override it. One request can explain the combined findings. The request carries only selected aggregate metrics and status flags. Local findings and citations remain available when Gemini is disabled, unavailable, or over quota.

Set `GRID_SENSE_LLM_FALLBACKS=groq,openrouter` to try those providers in order after Gemini. Configure the distinct `GROQ_API_KEY` and `OPENROUTER_API_KEY` values in the same `.env`. A provider with a missing key is skipped. The default models are `openai/gpt-oss-20b` on Groq and `openrouter/free` on OpenRouter. The TSX desk names the provider that supplied the explanation. Local findings are still available if all cloud providers fail.

Demo startup loads the local model, fills Qdrant with the broad complaint and F-12 evidence, and precomputes the current complaint vectors. The server accepts requests after this finishes. `GET /health` reports the warmed record count and vector index size. A new complaint can reuse the vectors for earlier reports. Set `GRID_SENSE_DEMO_WARMUP=0` for development runs where faster startup matters more than first-request latency.

Example questions for the control room:

- Predict the next 24-hour demand and weather for feeder F-12.
- Why are consumers in these two villages reporting low voltage?
- Feeder F-12 is overloaded and consumers are experiencing low voltage. Investigate.
- Forecast weather and demand for workbook:F-01.
