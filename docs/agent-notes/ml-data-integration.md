# ML/data/integration owner handoff

Branch: `feature/ml-data-integration`
Base: `62f89c48a40bfe9a1be08754deac526ad1138d58` (fast-forward checked against remote main, 2026-12-22).
Owner: synthetic data, ML, evaluation, integration.

## Inventory and scope

Main contained shared Markdown and agent prompts only, no AGENTS.md, existing ML application or tests. Original two problem-statement images were not present; the attached owner brief and shared PS03 context were used. No working main code was replaced. The AI/RAG branch at `753a76c` has a separate SQLite fixture and API; its published data contract was reviewed. Frontend and operations branches were not yet remote-visible at initial inspection. See integration status for final checks. No team branch was overwritten or merged into main.

## Files and data

- `backend/ml_data/dataset.py`: deterministic synthetic fixture (seed 1204, fixed clock).
- `storage.py`: validated JSON-gzip export/import and isolated SQLite seed/reset; tables prefixed `ml_`.
- `analytics.py`: ridge regression, time-ordered evaluation, risk, maintenance priority, anomaly detection and F-12 scenario; no operations.
- `api.py`: standalone local preview and mountable FastAPI router.
- `ai_adapter.py`: compatibility adapter exposing the existing AI branch's named data service operations; no raw SQL or unrestricted tools.
- `requirements.txt`, `Dockerfile`: module-scoped dependencies and optional local container.
- `tests/ml_data/test_ml_data.py`: tests; shared evaluation matrix in `docs/shared/REQUIREMENTS_AND_TESTS.md`.
- `docs/shared/ML_DATA_DEMO.md`: exact start, seed, deployment, and demo instructions.

Fixture IDs are stable; all records are simulated. 10 feeders / 24 transformers / 400 sample services / 297,840 hourly observations / 21,200 weekly kWh usage observations / 80 event records. Location coordinates are fictional. F-12 has an aggregate 1,850 consumers; the 40 F-12 sample service IDs are illustrative only. Do not extrapolate counts from the sample.

## API contract (actual)

All endpoints under `/api/ml`, relative to the host. Use ISO 8601 with +05:30 offset. Every response labels simulated data, and evidence keys are stable fixture IDs or `ps03-synthetic-v1:history:<asset>:<timestamp>`. All methods are read-only including POST what-if. Standalone preview is synthetic, no login, bound to loopback; integrated host MUST use trusted server-side read authorization. Do not trust a supplied role string. No access to operations database, PII, switching, dispatch, restoration, or public messaging. Router factory requires `authorize` dependency.

| Method/path | Request/example | Response contract |
|---|---|---|
| GET /assets | none | assets[] with asset_id, feeder_id, kind, rated_kva, connected_consumers, village, age_years, synthetic coordinates, availability; counts |
| GET /history/{asset_id} | F-12?hours=168 (1–8760) | rated_capacity_kva, unit=kVA, observations[] with timestamp, load_kva, temperature_c, calendar_event, source; warnings |
| GET /forecast/{asset_id} | F-12?horizon=24h (24h/7d/30d) | values[] with timestamp, predicted_kva, baseline_kva, lower_kva, upper_kva, temperature_c, calendar_event; peak, peak_capacity_pct, observed, forecast_origin, rated_capacity_kva, assumptions, warnings, limitations, evidence |
| GET /evaluation/{asset_id} | T-04 | evaluation train/calibration/holdout boundaries, counts, MAE/RMSE (kVA), empirical interval coverage, baseline_method; synthetic_holdout |
| GET /risk/{asset_id} | F-12?horizon=24h | classification HIGH/MEDIUM/LOW, peak, rated_capacity_kva, available_capacity_proxy_kva, first_expected_overload, probability=null, contributing_factors, evidence, exposed connected-consumer estimate where supported, review_actions, approval_required |
| GET /anomalies/{asset_id} | F-09 | signals[] with type, evidence, timestamp and available values; investigation-only interpretation |
| GET /maintenance-priority | none | priorities[] ranked by transparent heuristic, factors, evidence, draft recommendation; approval_required |
| GET /scenario/f12 | none | scenario_id, aggregate counts, forecast, risk, location/asset review clusters, excluded report, maintenance, conflicting field note, inspection/communication drafts, request_field_confirmation, confirmed_outage=false, confirmed_restoration=false |
| POST /what-if | see below | baseline and scenario risk, peak_change_kva, assumptions, missing_data, operational_action_performed=false |

Sample what-if JSON:
```json
{"asset_id":"F-12","horizon":"24h","demand_pct":-10,"temperature_delta_c":2,"unavailable_assets":["T-04"],"planned_shutdown_assets":[],"conflicting_capacity":false}
```
Bounds: demand change -50 to +100%; temperature change -15 to +15 °C; unavailable/shutdown IDs must be a transformer on the selected feeder or the selected transformer itself. Duplicates are deduplicated. No overload probability is available: rule-based classifications are not probabilistic. Errors: 404 unknown asset, 422 invalid input/unsupported horizon/unrelated asset or insufficient history, integrated permission denial (401/403 per host). Fixture-import errors are CLI errors, not public HTTP endpoints.

## Coordination / integration to-do

**Backend**: use your existing app and auth, not a second independent operational app. Mount after review:
```python
from backend.ml_data.api import create_router
# require_network_read must be implemented by the actual operations/RBAC owner
app.include_router(create_router(require_network_read))
```
No schema conflict by default: ML fixture has its own file, `GRID_SENSE_ML_DB`; import the mapping and fixture event records via a validated migration if needed. Do NOT drop or replace operational tables. The operations schema/auth roles are documented in `docs/agent-notes/backend-operations.md`; ML records remain synthetic observations and do not become authorized confirmation. For complaint rows, map `event_id`, `feeder_id`, `asset_id`, `village`, `text`, `language`, `observed_at`, `status`, `duplicate_of`; original report remains unverified. Field note FE-12 refers to T-09, related to T-04, not a confirmation.

**Frontend**: align network cards/charts with API table; type labels, metric units, forecast vs observed, source timestamps, uncertainty, evidence and staff-review buttons. Local demo backend preview port 8001; for merged demo same-origin host preferred. Do not substitute fixed 108% mock for API, or label forecasts live. F-12 24h peak is 1080 kVA/1000 kVA. The what-if output keeps decisions as drafts.

**AI/RAG**: use `RestrictedToolRegistry(data_service=MLDataAdapter(service()))` (adapter imported from `backend.ml_data.ai_adapter`, service from `backend.ml_data.api`). Tested on published `753a76c` using a temporary combined checkout; original AI files preserved. Existing AI fixture mapping has T-09 as Village B/F-08; canonical shared F-12 fixture maps Village B/T-03/F-12 and separates Village C/T-09/F-08. Update cited OPS-001 document and hard-coded weather/inspection fixtures to use canonical mapping/service; don't silently mix contradictory records. Legacy `verified_data` means recorded synthetic observations, not authorised field confirmation. The integrated host now mounts the adapter through `data_factory.py` and mounts the ML router behind server-side RBAC. No provider key required. Backend derives staff role from authenticated session, replacing body-supplied role as necessary.

**Shared integration:** REVIEW all owner PRs, select canonical schema/adapter and auth, merge using team-authorised workflow, execute full tests and frontend build, check F-12 through browser and update the shared matrix. Do not mark final integration or deployment as done before all branches are merged and verified.

## Evaluation

`OPENBLAS_NUM_THREADS=1 python -m pytest -q tests/ml_data` — 37 passed (2026-12-22; upstream AnyIO/Starlette deprecation warnings only). Temporary AI branch checkout with final ML snapshot: 75 passed (38 AI + 37 ML); separate adapter coordinator smoke test passed both specialist routes, 108% peak, disagreement and staff review. Re-run final suite after merging. Synthetic results, not utility accuracy.

F-12 chronological synthetic holdout: 8,088 train hours, 336 calibration hours, 336 test hours (Dec 8–21, 2026 IST). Model MAE 7.618 kVA, RMSE 9.665 kVA; baseline MAE 14.256, RMSE 18.155. Interval holdout coverage 86.6% (not a guarantee). Across all 34 assets, mean asset MAE 4.211 vs 7.636 kVA, model lower on 34/34. F-12 108% script is deliberately calibrated by scenario design and excluded from evaluation. See demo guide for rigorous interpretation and deployment limitations.

## Publication status

AI/RAG [PR #1](https://github.com/ALokesh2007/GridSense-Ai/pull/1) and the backend operations draft [PR #5](https://github.com/ALokesh2007/GridSense-Ai/pull/5) preserve the integrated work. The remaining limitation is policy-governance fixture coverage; live utility deployment remains out of scope.
