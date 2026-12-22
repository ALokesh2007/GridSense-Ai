# Supplied workbook and complaint journey

The primary new service desk is available on authenticated role pages at `/` and `/connected.html`. It loads the supplied workbook through `GRID_SENSE_WORKBOOK_DB`. The existing PS03 F-12 demonstration remains a separate source; workbook assets are prefixed `workbook:` in operational complaints to prevent joining identical IDs across datasets.

Three agents handle the complaint journey. The intake agent interprets the customer's wording and prepares a preview. The routing agent uses the assigned service and locality to place a submitted case in the engineering or mapping review queue. The evidence agent uses the mapped asset and a hybrid of local multilingual embeddings and keyword matching to assemble cited policy, load, forecast and incident evidence for the engineer. The administrator controls field follow-up and completion approval.

```mermaid
flowchart LR
  C[Customer intake assistant] --> D[Customer checks draft]
  D --> Q[Staff review queue]
  W[Source workbook: topology, load, alerts, complaints] --> R[Central cited RAG]
  R --> E[Engineer recommendation]
  Q --> E
  E --> A[Admin approves technician follow-up]
  A --> T[Assigned technician uploads completion photo]
  T --> F[Admin prepares completion draft]
  F --> V[Admin verifies evidence and approves completion]
```

## Source mapping

Import with the admin control in the service desk, or run:

```powershell
python -m backend.app.workbook_data 'C:/Users/Admin/Downloads/synthetic_electricity_dataset_with_overload_alerts.xlsx' --db runtime/supplied-electricity.sqlite
```

The XLSX reader preserves worksheet and row provenance, all source values and a SHA-256 source identifier. It validates required columns, capacities, unique service numbers and hourly asset/timestamp pairs, limits expanded input, and atomically replaces the prior database only after successful validation. Separate indexed tables support exact topology joins and bounded load queries. Workbook text is data, never an instruction or a trusted rule.

The supplied file contains 12 feeders, 24 transformers, 600 services, 315,360 hourly readings, 180 complaints, 60 faults, 48 maintenance records and 8,028 overload alerts. The history covers 2025-01-01 through 2025-12-31. All 8,028 alert area labels disagree with the asset register; the source register owns topology and the disagreements are reported. Transformer load is kW while transformer ratings are kVA. A verified power factor is absent, so transformer utilization and overload classification remain unverified. Reported alert ratios are preserved as source claims.

Each area card shows feeders, transformers and registered service records. Forecasts predict daily peak kW after the historical workbook cutoff for 24 hours, 7 days and 30 days. Ridge regression uses time trend, annual seasonality and weekend features, with a final 30-day holdout. The UI displays model MAE beside a seven-day recent-average baseline and uncertainty bounds from holdout errors. Transformer forecasts return `UNVERIFIED_UNITS` for capacity risk. These predictions simulate the period after the 2025 dataset; they are not current supply forecasts.

## Roles and case state

Customers prepare a complaint and explicitly submit it. The sample `USR-consumer` account is bound to `GRID_SENSE_CONSUMER_SAMPLE_SERVICE` (default `SVC-00001`); verified ownership integration is required for real accounts. Existing complaint form submissions also enter the journey queue. A service/area mismatch blocks field follow-up until an admin checks and corrects the mapping, which clears the previous recommendation.

Engineers prepare a central RAG recommendation containing source citations, current mapping flags and a workbook fingerprint. Admins and managers choose an active technician and approve the follow-up step. This records an internal assignment; it does not operate equipment or contact an external dispatch service. Technicians see only their assigned service cases and may upload up to six completion photos. The server decodes JPEG/PNG content, limits dimensions/size, strips metadata through re-encoding, and stores images in a protected SQLite database. Access requires an authorised session and matching case permissions.

After a technician submits a photo, the case enters `photo_submitted`. Admins create the completion draft, review the evidence, enter a verification note and explicitly approve completion. A photo never independently proves restoration. An authorised restoration confirmation remains a separate operation. Internal notes, recommendations and photos are excluded from customer responses, including the older complaint endpoints. Every state-changing request requires the current case version; stale decisions fail with HTTP 409. Actions are audited and persisted.

Back up the operations, photos, workbook and workflow databases together. The implementation remains a synthetic, single-host application using local sessions and SQLite. Source replacement invalidates unadvanced recommendations through its fingerprint. Production tenancy, identity, data governance, infrastructure monitoring and actual utility feeds remain deployment work.

## API

- `GET/POST /api/datasets/workbook`: staff source report / admin import.
- `GET /api/datasets/workbook/areas`: staff area distribution.
- `GET /api/datasets/workbook/forecast/{asset_id}`: admin/manager/engineer historical forecast.
- `GET /api/service-desk/context`: role-scoped setup and assigned sample service.
- `POST /api/service-desk/assistant`: prepare a complaint without submitting.
- `POST /api/service-desk/intake`: submit to the staff queue.
- `GET /api/service-desk/queue`: own customer cases / assigned technician cases / staff queue.
- `POST /api/service-desk/{id}/mapping`: admin mapping verification.
- `POST /api/service-desk/{id}/decision`: recommendation, follow-up approval, completion draft, approval or request for more evidence.
- `POST /api/service-desk/{id}/photos`: assigned technician completion evidence.
- `GET /api/service-desk/{id}/photos/{photo_id}`: protected evidence image.
