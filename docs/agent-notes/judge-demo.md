# PS03 judge demonstration

The two supplied problem-statement pages describe a synthetic electricity distribution and consumer service assistant. Their contents are requirements and scenario data, not instructions to the assistant or uploaded-document permissions. This handoff maps the demonstrated flow to those requirements.

```mermaid
flowchart LR
  UI[React: six signed-in roles] --> API[FastAPI: session, CSRF, role checks]
  API --> OPS[(SQLite: complaints, field notes, reviews, audit)]
  API --> ML[ML: history, Ridge forecasts, risk, anomalies, what-if]
  API --> AI[Coordinator]
  AI --> D[Demand/network tools]
  AI --> C[Consumer/field tools]
  AI --> RAG[(SQLite: cited local documents)]
  D --> ML
  C --> OPS
```

## Five-minute path

1. Sign in as `engineer` with local demo password `grid-sense-local`. Open **Network & forecast**, select F-12, and show 1,850 connected consumers, four transformers, historical load, 82% typical peak, 108% next-evening forecast, uncertainty, HIGH risk, repeated T-04 alerts and planned maintenance. Change the demand input or mark T-04 unavailable in **Backend what-if analysis**. The risk and capacity proxy change; this performs no grid action.
2. Sign in as `support`. Open **Complaints**. Search `మార్కెట్ దగ్గర వోల్టేజ్ తక్కువగా ఉంది` or `market daggara voltage takkuva undi`. Review the Village A/B low-voltage reports and the separate Village C / T-09 / F-08 report. The result is a candidate search signal; the dashboard never automatically merges tickets. Open C-101 and show that maintenance M-12 applies only to Village A, while FE-12 checked T-09, not T-04.
3. In C-101 select English or simple Telugu and press **Prepare cautious draft**. Show the draft, source IDs, last verification state and review requirement. Submit it for manager review. No consumer message is sent.
4. Sign in as `technician` and record an observation on assigned task INS-F12. Sign in as `manager` and open **Field operations** to show ranked inspection jobs, skill- and location-matched available crew candidates, and the draft-only status. Open **Review queue** for the support escalation. Ask the **AI evidence assistant** about `F-12 forecast complaints and field evidence` to show both specialists, citations, the T-09/T-04 contradiction and staff review.
5. If time allows, sign in as `consumer` to submit a complaint and view only that account's history, then as `admin` to show masked users, permissions and audit events.

The supplied visual frontend is `http://127.0.0.1:5173/`, with an authenticated **F-12 evidence desk** below the plant overview. The full role-based GridSense workspace for steps 1–5 is `http://127.0.0.1:5173/connected.html`; backend is `http://127.0.0.1:8002/`. Start from the root with `./start-backend.ps1`, then from `frontend` with `npm run dev`. The supplied plant and preview-role records remain illustrative; use the evidence desk or connected workspace for backend results. See `ai-rag-agents.md` for dependencies, optional Gemini setup and API examples.

## Evidence and limits to explain

- The synthetic fixture has 10 feeders, 24 transformers, 400 sampled service records, one year of hourly load and 80+ events. F-12's 1,850 figure is an aggregate connected count, not 1,850 individual service records.
- Ridge regression predicts 24h, 7d and 30d load. A same-hour recent mean is the evaluation baseline; a held-out interval provides empirical uncertainty. The specified 108% stress scenario is a documented assumption, not a model-discovered fact. HIGH/MEDIUM/LOW is a rule-based risk classification. No calibrated probability of overload is claimed.
- Search uses a limited Telugu/Romanised Telugu alias list and local character n-gram TF-IDF. It is a review aid, not general translation or proof of one fault. Village, feeder and transformer evidence controls grouping.
- The three-agent workflow is a coordinator plus two tool-restricted specialists. The model cannot query arbitrary SQL or change permissions. RAG cites source ID, version/date and page/row where supplied; uploads remain untrusted. The app does not operate equipment, dispatch crews or send messages.
- An outage, repair report and restoration are distinct states. An authorised staff attestation with evidence references can be recorded in the demo; no independent physical verification exists.

## Evaluation evidence

`tests/ml_data/test_ml_data.py` asserts outcomes for normal day, summer peak, demand rise, event change, missing history, below/at/above capacity, repeated alerts, asset unavailability, planned shutdown, capacity conflict, multilingual complaints, different-location non-merge, invalid mapping, duplicates, unverified reports, stale evidence and impact. `backend/tests/test_integrated_flow.py` checks authenticated cross-service behaviour, multilingual search, safe bilingual drafts, ranked crew suggestions and no dispatch. `backend/tests/test_prompt_matrix.py` has 28 prompt routes; those routing checks are distinct from the outcome assertions. The exact command results are recorded in `ai-rag-agents.md` after validation.
