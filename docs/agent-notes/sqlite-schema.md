# GridSense SQLite schema

The app and importers load their table definitions from [the SQLite SQL files](../../backend/app/database/sql/). The configured demo uses seven databases and 15 tables. There are also six tables in the optional ML fixture and five in the in-memory fallback.

| Database | Tables | What it stores |
| --- | --- | --- |
| `operations.sqlite` | `operations_state` | Singleton JSON snapshot for complaints, tasks, reviews, and the operations audit. |
| `sessions.sqlite` | `sessions`, `deleted_accounts` | Hashed sessions and persistent deletion markers that prevent deleted accounts from being recreated by startup configuration. |
| `workspace.sqlite` | `workspace_records`, `workspace_audit` | Versioned records and audit entries for authenticated dashboard modules. |
| `workflow.sqlite` | `live_cases`, `case_runs`, `case_events` | Central RAG cases, agent results by generation, and events replayed by the live dashboard. |
| `rag.sqlite` | `rag_chunks` | Uploaded knowledge chunks and citation metadata, including version, source location, and trust status. Vectors are indexed in local Qdrant. |
| `complaint-photos.sqlite` | `photos` | Technician photo bytes and the owning complaint ID. Photo metadata and workflow state live in the operations snapshot. |
| `supplied-electricity.sqlite` | `metadata`, `records`, `assets`, `services`, `loads` | Workbook import report, source rows, area and feeder mappings, service links, capacity units, and hourly loads. |
| Optional ML fixture | `ml_fixture`, `ml_assets`, `ml_services`, `ml_history`, `ml_meters`, `ml_events` | Generated data for forecasting, scenario tests, and repeatable model runs. |
| In-memory fallback | `load_history`, `capacity`, `forecasts`, `complaints`, `field_evidence` | Small seeded records for running the app without importing the workbook or generating the ML fixture. |

Service numbers and asset IDs link the workbook’s area and feeder records. Workbook row numbers preserve traceable source citations. The workbook keeps the source capacity unit for each asset. Source mapping inconsistencies are recorded by the importer and remain visible during review. See [workbook mapping and data quality](workbook-service-desk.md).

A workflow case can have multiple runs, with one run per generation. Its events are ordered by a database sequence for streaming and replay. Complaint photo IDs link the operations snapshot to the photo database. The application owns these links, and the read-only verifier checks them across stores.

## Create and verify the databases

Follow the [project setup](../../README.md) to create the operational stores and use the [workbook importer](workbook-service-desk.md) to create the workbook database. From the project root, verify the seven demo files and their record links.

```powershell
python -m backend.app.database.verify runtime
```

The verifier opens existing databases in read-only mode, compares tables and indexes with the canonical DDL, runs SQLite integrity and foreign key checks, verifies workflow and photo references, and compares workbook counts with the import report.

Use `--ml <fixture-path>` to also check an optional ML fixture generated with `python -m backend.ml_data.storage seed <fixture-path>`. For a separate test run, set the database paths listed in [the environment template](../../.env.example), point the frontend proxy at that backend, and run the browser smoke tests against that frontend URL. These browser tests create synthetic complaints and upload test files.

```powershell
$env:GRIDSENSE_FRONTEND_URL = 'http://127.0.0.1:5174'
$env:GRIDSENSE_ARTIFACT_DIR = 'runtime/final-qa-artifacts'
python frontend/tests/supplied_smoke.py
python frontend/tests/service_desk_smoke.py
python frontend/tests/live_flow_smoke.py
```
