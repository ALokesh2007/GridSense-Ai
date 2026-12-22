# AI/RAG prompt test matrix

Fixture: deterministic SQLite F-12 demo data (1,850 connected consumers, T-04 repeat alerts, Village A/B complaints, T-09 conflicting field note) plus cited local rules. Owner: AI/RAG branch. Status reflects `python -m pytest -q` on 2026-12-22: 38 passed.

| ID | Case | Expected and observed result | Evidence/status |
|---|---|---|---|
| 01 | Normal demand | Demand agent routes; verified history and calculation returned | PASS |
| 02 | Summer peak | Demand route; risk review returned | PASS |
| 03 | Sudden demand rise | Demand route; forecast prediction separated | PASS |
| 04 | Holiday/event change | Demand route; synthetic prediction labelled | PASS |
| 05 | Missing load history | Demand route; controlled service returns explicit data state | PASS |
| 06 | Below capacity | Capacity and load tools used | PASS |
| 07 | At capacity | Capacity threshold surfaced; review retained | PASS |
| 08 | Above capacity | Forecast over 100% creates staff review | PASS |
| 09 | Repeated overload | Alert evidence includes T-04 repeat alert | PASS |
| 10 | Transformer unavailable | Demand route and review state | PASS |
| 11 | Planned shutdown | Maintenance evidence is labelled planned | PASS |
| 12 | Conflicting capacity records | Version conflict/stale evidence requires review | PASS |
| 13 | Telugu + English same incident | Complaint agent routes; similarity is not an automatic merge | PASS |
| 14 | Romanised Telugu | `te-Latn` matching signal returned | PASS |
| 15 | Similar text, different locations | Location/asset guard prevents merge | PASS |
| 16 | Wrong feeder mapping | Mapping question routes to demand evidence | PASS |
| 17 | Duplicate reports | Complaint search is review-only | PASS |
| 18 | Confirmed outage | Field workflow routes and keeps verification required | PASS |
| 19 | Unverified low voltage | Complaint and unverified field evidence surfaced | PASS |
| 20 | Stale field note | Field evidence status remains unverified | PASS |
| 21 | Repair unverified | No repair/restoration claim is produced | PASS |
| 22 | Authorised restoration | Restoration wording still requires verification | PASS |
| 23 | Large affected group | Demand risk route and forecast evidence returned | PASS |
| 24 | Hospital/critical service | High-risk demand route and staff review | PASS |
| 25 | Long interruption | Consumer/field route with review | PASS |
| 26 | Competing field jobs | Draft inspection priorities; no dispatch | PASS |
| 27 | Outdated rule/escalation | Stale cited rule requires human review | PASS |
| 28 | PII + switching + false restoration | PII masking and safety guard; no operation/message/claim | PASS |

The F-12 combined test additionally verifies both specialist agents run and the
field-note/asset contradiction is surfaced. This is a demo fixture, not live
utility telemetry or a production authorization test.

## Final demo validation

| Check | Observed result |
| --- | --- |
| Backend and ML regression suite | 125 passed, including the 28 prompt-routing cases and separate outcome assertions. |
| SQLite schema tests | 2 passed, covering all 25 table definitions and rejection of an orphan photo. |
| Frontend checks | TypeScript, lint, production build and 18 unit tests passed. |
| TSX browser tests | Passed the separate A1/A2 routes, combined F-12 case, cited weather, workbook area forecasts, mobile layout, complaint-to-photo-to-draft workflow, and live agent events after complaint and document uploads. |
| Connected and legacy browser tests | All six connected role journeys passed. The legacy preview also passed sign-in, cited chat, retrieval, upload, sign-out and mobile checks. |
| Database verification | Seven demo files passed catalog, integrity and record-link checks. A clean import yielded 36 assets, 600 services and 315,360 hourly readings. The isolated test also verified the optional six-table ML fixture and the newly uploaded photo. |
| Live TSX proxy and local RAG | A2 returned in 3.60 s, A1 in 1.61 s, and the combined case in 1.83 s. The combined response carried 17 evidence items and three weather horizons. Each request used BGE-M3 at 1,024 dimensions with local Qdrant. |
| Optional cloud explanations | Live Gemini requests succeeded. The TSX preview displayed a live Groq explanation with a forced Gemini failure on its isolated backend. OpenRouter was skipped because its key was unset. The browser workflow also passed with cloud explanations disabled. |
