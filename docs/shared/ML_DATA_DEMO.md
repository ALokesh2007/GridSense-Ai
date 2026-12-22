# GridSense — synthetic ML/data demonstration

This guide covers the independently runnable ML service. It is not a claim of a merged platform or live utility integration. See the branch handoff for current integration blockers.

## Start locally (no key)

Prerequisites: Python 3.12 recommended; Git; optional Docker. From repository root on the ML branch:
```sh
python -m venv .venv
# Linux/macOS:
source .venv/bin/activate
# Windows PowerShell instead: .venv\Scripts\Activate.ps1
python -m pip install -r backend/ml_data/requirements.txt
python -m uvicorn backend.ml_data.api:app --host 127.0.0.1 --port 8001
```
Open http://127.0.0.1:8001/docs to use Swagger. This standalone mode generates the synthetic dataset in memory on the first request (allow a few seconds). No role/login is claimed for this localhost synthetic preview. Integrated app must authenticate and enforce the server-side network-read permission; both the consumer and staff demos belong to the operations owner.

To run all ML tests: `python -m pytest -q tests/ml_data`. Linux/macOS can set `OPENBLAS_NUM_THREADS=1` to reduce local CPU oversubscription.
To run the existing AI branch separately, follow its backend README (optional Gemini env vars; no-key local path). Do not put a key into the repository or expose the preview publicly.

## Database and provenance

All IDs, locations (including coordinates), loads, meter readings, weather, event flags, alerts, faults, complaints, crew records and field notes are fictional; no names/account addresses or real utility telemetry. Fixed seed 1204. Fixture origin 2026-12-21 23:00 IST; 365 days of hourly apparent load (kVA); weekly interval meter energy (kWh, not instantaneous load); daily maximum-temperature proxy (°C); IST ISO 8601 offsets; holiday/market-event proxy. Historical feeder loads are the sum of their child transformer readings. Forecasts apply a shared F-12 event multiplier to all child transformers, preserving approximate totals up to rounding. No reactive-power, phase imbalance, voltage or power-flow model is simulated.

| Group | Count |
|---|---:|
| Feeder assets | 10 |
| Transformer assets | 24 |
| Sample consumer/service IDs | 400 |
| Load observations (34 × 8,760 hours) | 297,840 |
| Meter energy observations (400 × 53 weeks) | 21,200 |
| Fictional event/scenario records | 80 |

The 80 records meet the separate 50–100 fictional-event target using 27 complaints (26 F-12 + one non-merge), 4 alerts, 11 maintenance records, 18 faults, 5 field notes, 10 crew records, and 5 calendar records. They're not the infrastructure or meter counts. F-12's 1,850 connected consumers across T-01–T-04 are aggregate fictional network inventory; only 40 sample service IDs depict that population. The 26 complaints are reports, including one declared duplicate; 25 estimated unique reports, not proof of affected consumers. Two villages have shared market wording but distinct asset/location clusters. The T-09 report is a separate feeder and village.

Optional persistent isolated fixture:
```sh
python -m backend.ml_data.storage seed backend/ml_data/demo.sqlite
# export and import:
python -m backend.ml_data.storage export backend/ml_data/fixture.json.gz
python -m backend.ml_data.storage import backend/ml_data/fixture.json.gz backend/ml_data/copied.sqlite
# explicit reset only after backing up and stopping the preview:
python -m backend.ml_data.storage seed backend/ml_data/demo.sqlite --reset
```
Set `GRID_SENSE_ML_DB=backend/ml_data/demo.sqlite` (PowerShell: `$env:GRID_SENSE_ML_DB="backend/ml_data/demo.sqlite"`) prior to starting the server. Import validates fixture version, simulated marker, unique IDs, feeder mapping, capacities, aggregate child counts, observation time offsets/ranges, finite values and duplicate references. Reset rejects unrelated SQLite databases and requires explicit flag on existing files. Use only generated/authorised synthetic fixture content. Six isolated tables: ml_fixture (metadata), ml_assets, ml_services, ml_history, ml_meters, ml_events. Do not reset the operations database. Back up SQLite while the app is stopped or with the SQLite backup API.

## Architecture and evidence flow

```mermaid
flowchart LR
  A[Deterministic synthetic fixture] --> B[Validated dedicated SQLite or memory]
  B --> C[Ridge forecast and historical baseline]
  B --> D[Anomalies and maintenance priority]
  C --> E[Risk and what-if review]
  D --> E
  E --> F[Read-only ML router]
  F --> G[Frontend charts and staff review]
  B --> H[Named AI read adapter]
  H --> I[Restricted AI tools and coordinator]
  I --> G
  J[Operations authentication] -. required for merged host .-> F
  J -. required for merged host .-> I
```
Every result identifies fixture/source, units, observed versus predicted load, timestamp, uncertainty and staff review. The host must enforce auth and authoritative field verification, not supplied role strings. Repository owners must unify canonical mapping, retrieval docs, and operations schema before a final demo.

## ML evaluation and limits

Ridge regression fits each asset's hourly demand using evening/morning shape, cyclical features, synthetic temperature, weekday and calendar flag. A same-hour mean of the 7 days preceding the holdout is the fixed-origin baseline. Training uses only earlier points; calibration is a disjoint 14-day interval; final 14 days are frozen synthetic holdout; deployment refits past observations only up to the forecast origin. Empirical 90th-percentile absolute calibration residuals form approximate intervals widened for longer horizons and what-if stress. The actual F-12 holdout coverage was 86.6%; no guaranteed 90% coverage.

| Asset | ML MAE (kVA) | Baseline MAE (kVA) | ML RMSE (kVA) | Baseline RMSE (kVA) |
|---|---:|---:|---:|---:|
| F-12 | 7.618 | 14.256 | 9.665 | 18.155 |
| T-04 | 2.098 | 3.926 | 2.662 | 4.999 |
| F-09 | 10.342 | 18.127 | 39.336 | 42.142 |
| F-01 | 5.566 | 9.745 | 6.919 | 12.491 |

Across all 34 assets the mean per-asset MAE was 4.211 kVA vs 7.636 kVA baseline (34/34 improved); synthetic generator aligns with model features, so these are not real-world utility metrics. The F-12 historical median daily peak is 823.661 kVA (~82% of 1000 kVA). Its forecast is deliberately stressed to the specified next-evening 1080 kVA (108%, Dec 22 at 19:00 IST), not independently predicted or included in holdout evaluation. T-04 has repeated historical high-load alerts and ranks first in maintenance review. Uncertainty is imperfect, missing data require review, and no calibrated overload probability is claimed. What-if is a capacity-headroom proxy, not a switching or power-flow simulator. No confirmed number of outages can be inferred.

## 3–5 minute judge demo (standalone preview)

1. **0:00–0:45.** Open Swagger GET /api/ml/assets, then GET /api/ml/forecast/F-12 (24h). Point out 1,000 kVA rated, ~82% typical historical peak, 1,080 kVA stress forecast, 19:00 IST, recent average and interval. Show /evaluation/F-12: actual synthetic holdout metric, not the 108% scripted input. Try horizon 7d or 30d.
2. **0:45–1:45.** GET /api/ml/scenario/f12. Show 26 reports, multilingual groups Village A/T-04 and Village B/T-03; Village C/T-09/F-08 C-127 reads similarly but is separate. Duplicate stays a report; maintenance M-12 covers Village A only. FE-12 mentions a different transformer; do not infer outage or restoration. Request field confirmation and review communication draft.
3. **1:45–2:30.** GET /api/ml/maintenance-priority; T-04 ranks first. GET /api/ml/anomalies/F-09: sudden load drop and unusual meter usage are inquiry signals, not proof of theft.
4. **2:30–3:30.** POST /api/ml/what-if with `{"asset_id":"F-09","demand_pct":40}`. Observed baseline MEDIUM 1037.078 kVA -> scenario HIGH 1451.909 kVA. F-12 with `{"asset_id":"F-12","unavailable_assets":["T-04"]}` has capacity proxy 862.5 kVA, 462 connected consumers exposed, not confirmed interrupted. Show evidence, assumptions, missing data and approval.
5. **3:30–4:00.** Show tests and decision boundaries. For merged judge demo replace Swagger with authenticated dashboard/AI route; full integration is blocked until team PRs are reviewed and merged.

## Deployment and troubleshooting

Optional local Docker preview, from repo root:
```sh
docker build -f backend/ml_data/Dockerfile -t gridsense-ml:demo .
docker run --rm -p 127.0.0.1:8001:8001 gridsense-ml:demo
```
Container config provided but not verified by a live deployment. SQLite needs persistent storage: mount an access-controlled directory (e.g. `-v /absolute/demo-data:/data:ro -e GRID_SENSE_ML_DB=/data/demo.sqlite` for read-only imported fixture); never leave operational data on an ephemeral container filesystem. For production: authenticated reverse proxy and HTTPS, secure role-based permissions and audit, request/rate limits, validation of imports, storage/backups/restore drills and secrets from environment, dependency/security scans, monitoring, safe frontend integration, migration plan and independently evaluated model. No deployment or production readiness is claimed.

If module imports fail, start from repo root and install the module requirements in the active Python environment. If port 8001 is busy use another localhost port and adjust frontend configuration. If DB import/reset fails, verify path and marker; never point reset at operational DB. If 422 insufficient history, regenerate fixture/investigate missing observations instead of inventing an estimate. If frontend cannot access, merge route into same-origin authenticated app; don't disable auth/CORS as a workaround.
