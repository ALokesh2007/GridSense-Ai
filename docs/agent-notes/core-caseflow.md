# Core PS03 agent case flow

Starting commit on `feature/ps03-core-caseflow`: `bdbf4c5`. The judge's combined question is: `F-12 forecast, low voltage complaints, field note and maintenance`. The signed-in manager calls `POST /api/chat`. The server derives the manager role from the session and runs the following read-only workflow. The response includes a structured `case_brief` and the visible assistant decision-path panel.

```mermaid
flowchart LR
  R[Central RAG snapshot: mapping, limits, escalation, outage, communication] --> C[Coordinator]
  C --> D[Demand/network agent]
  D -->|24h/7d/30d forecasts, capacity, Ridge evaluation, alerts, maintenance| F[Consumer/field agent]
  F -->|Pandas location/asset groups, field mapping, coverage, bilingual drafts| D
  D -->|Reconciled risk and conflict| C
  C --> B[Case brief: claims, citations, review gates, draft actions]
```

1. **Central policy retrieval.** `DocumentStore.case_policies` searches the question and adds every trusted version of the five required rule categories. It reports missing, stale and conflicting rules. Uploaded text may appear as evidence but never becomes a trusted policy or a permission source.
2. **Network evidence.** The demand agent calls only its permitted load, capacity, forecast, risk, model-evaluation, weather, alert and maintenance tools. The canonical synthetic ML service uses a Ridge regression with time-ordered train/calibration/holdout data; the returned metric includes model and recent-average baseline MAE. Its handoff includes the 24h peak, typical peak, time, uncertainty, connected-consumer aggregate and source IDs. The 108% stress event is an explicit scenario assumption, not a learned outage prediction.
3. **Consumer and field evidence.** The consumer/field agent receives the network handoff and calls only complaint, Pandas summary, mapping, field, priority and draft tools. It groups reports by actual village and transformer. The F-12 fixture starts with 14 Village A/T-04 and 12 Village B/T-03 reports. The similar Village C/T-09/F-08 report C-127 remains separate. New tickets change the count without changing the grouping rule. It checks that M-12 is planned for Village A only and that FE-12 inspected T-09 while T-04 remains unverified. It creates English and simple Telugu drafts from C-101 with source IDs; neither is sent.
4. **Return and synthesis.** Demand receives only the report count and structured asset-conflict flag, then returns a review assessment. The coordinator builds `case_brief`: network facts, complaint groups, coverage gap, field discrepancy, current confirmed/unverified counts, policy issues, three ordered inspection/communication drafts and explicit staff-review reasons. Each draft action carries source IDs. There is no equipment operation, crew dispatch, public message or automatic ticket merge.

The flow is specific to an evidence-rich combined case. Simpler questions can use one specialist or just retrieval. Engineer sessions cannot access the consumer/field tools; support sessions cannot access demand/model tools. Each tool call is checked by the server. The assistant answer is deterministic without an API key; optional Gemini can suggest only an already retrieved source ID.

## API shape and ownership

`POST /api/chat` with `{"question":"F-12 forecast, low voltage complaints, field note and maintenance"}` returns the existing `answer`, `evidence`, `agent_results`, `tool_permissions`, `handoff_trace`, `evidence_ledger` and `staff_review_required` fields plus `case_brief`. The case brief has `network`, `complaints`, `field`, `maintenance`, `inspection_priority`, `communication_drafts`, `policy`, `review_reasons`, `recommended_actions` and four false side-effect flags. Each action has ordered draft text, evidence references and `requires_staff_approval: true`. The full RAG citations in `evidence` include source ID, version, effective date and page/row. Client-supplied role does not elevate the signed-in session.

Changed files: `backend/app/caseflow.py`, `agents.py`, `retrieval.py`, `tools.py`, `integration.py`, `communication.py`, `data.py`, `backend/ml_data/ai_adapter.py`, `frontend/src/Assistant.jsx`, backend tests, the connected frontend smoke test and the API/agent notes. The code uses existing FastAPI, SQLite, Pandas, scikit-learn and React dependencies. There is no new paid dependency. Optional provider setup, missing/invalid key, quota and connectivity behaviour, and the no-key path are documented in `ai-rag-agents.md` and `.env.example`. ChatGPT Plus does not automatically include an API key.

## Review gates

- Predicted peak at or above capacity, missing forecast, uncertain model input or conflicting asset data requires staff review.
- An unverified or delayed field note cannot confirm a service state. A mapped transformer on another feeder is an explicit contradiction, regardless of the note's wording.
- Planned maintenance is checked against each reporting village; no completion or restoration is inferred from a notice.
- Missing, stale, conflicting or instruction-like policy evidence blocks a confident conclusion. The case brief names the relevant source IDs and issues.
- Confirmed outage/restoration counts are computed from current authorised records. Draft wording stays cautious and always requires staff review.

Validation: see `backend/tests/test_integrated_flow.py` for the F-12 evidence assertions, `backend/tests/test_ai_rag_agents.py` for the mapping and injection gates, and `frontend/tests/connected_smoke.py` for the manager decision-path panel. `shared-evidence-research.md` links the orchestration, RAG safety and time-series validation guidance behind this design.

Actual verification on this branch: 102 backend tests passed; frontend ESLint, production build and 18 tests passed; connected Chromium smoke passed all six roles. The previously observed fallback-field test and browser build race were resolved and rerun successfully.
