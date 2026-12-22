# PS03 frontend requirements, coverage and validation — 22 Dec 2026

This extension starts from the existing published frontend commit 56a6fb2 and includes the previous local ML-adapter work. It preserves React 19, Vite, Lucide and the existing design system. Separate feature branch; no teammate branch or main changes. The two problem-statement images are the requirements authority. The application is a synthetic decision-support prototype, not a live utility system.

## Architecture

```mermaid
flowchart LR
  UI[React role portals] --> Route[Role route guard and server session]
  Route --> API[Typed-by-contract API adapter]
  API -->|Cookie session| OPS[Operations API and synthetic records]
  OPS --> AUTH[Server-side access and audit]
  API -->|Authorised read| ML[ML forecasts, risk, anomalies, what-if]
  API -->|Evidence, no control actions| AI[AI coordinator]
  AI --> Risk[Demand and network risk agent]
  AI --> Field[Complaint and field coordination agent]
  AI --> RAG[Cited source retrieval]
  Risk --> Review[Authorised review only]
  Field --> Review
```

Frontend modules: App (navigation/auth), Overview (role landing), Network (ML and conflict guard), Complaints (intake, evidence, drafts), Operations (field, approvals, audit), Management (directory, connection, maintenance, workplan, reports), Assistant (RAG and coordinator results), ui/styles (shared design), api/model/managementModel (adapters and validation). Hash routes support navigation history and direct routes guarded by the role. The frontend is not a security boundary; the host must enforce authentication, scope, redaction and authorisation on every endpoint.

## Role mapping

| Role | Available pages and actions | Data and access decision |
|---|---|---|
| Administrator | overview, forecast, staff directory, complaints, maintenance, field, approvals, assistant, reports, audit/settings | server-authorised synthetic staff provision/change only; consumer provision links existing service; no consumer account alteration |
| Manager | overview, forecast, crew and service lookup, complaints, maintenance, field, review, assistant, reports | masked consumers, crews, reviews; individual engineer personnel listing and department management pending |
| Engineer | overview, forecast, workplan, maintenance, assistant, reports | technical access only; inspect priority/evidence; inspection recommendation draft; no automatic assignment or dispatch |
| Field technician | overview, own field tasks, observations, status request, local photo selection | actual server assigns job scope; own jobs only; photo metadata draft because there is no attachment endpoint |
| Customer support | overview, complaint search and urgent intake, masked service lookup, review-only updates, assistant | search by service, name, village, street, landmark; no document ingestion or admin access |
| Consumer | own service connection/meter readings, own complaints, registration request draft, login | server uses authenticated owner, no user-ID-based client access control; self-registration endpoint absent |

## PS03 source-by-source coverage

| Requirement from images | Frontend treatment and data contract | Status / qualification |
|---|---|---|
| AP utility supplies residential, shops, agriculture, industry; substations, feeders, transformers, local lines | Authorised operational asset register, ML synthetic schematic, service category, asset parent relationship | existing operations seed and ML registry differ in coverage; not real geography/telemetry; local line and industry-specific tariff/meter ID unavailable |
| Historical feeder/transformer load, consumer usage, meter, weather, calendar, outage and maintenance inputs | Actual ML history/forecast, observed usage, events, maintenance; synthetic source explicit | 10 feeders, 24 transformers, 400 mock services, 80 events, 297,840 hourly samples (365 days), 21,200 synthetic meter samples from ML generator |
| 24h, 7d, 30d predicted load, peak period, baseline and uncertainty | model values, capacity comparison, time-series peak/interval plot, holdout metrics, first expected overload | actual endpoints; long-horizon daily maximum plot; empirical interval not probability |
| Rated capacity, current/historical load, predicted peak, connected count, recent faults, maintenance, HIGH/MEDIUM/LOW, reason and suggested action | network view and evidence, asset registry, anomaly/maintenance priorities; operational versus ML capacity/topology conflict guard | backend risk probability deliberately null; do not fabricate a calibrated chance of overload |
| Power cut, low voltage, meter problem, equipment damage | consumer form and staff urgent intake; validated report time and explicit claimed mapping | native staff intake and consumer adapters; report not outage |
| Search service number, masked consumer name, village, street, landmark; probable feeder/transformer, clustering and separate confirmed/unverified | server-side search, server related evidence and duplicate signals, local candidate comparison, F-12 demo; preserve conflicts | no automatic merge; three language examples including Romanised Telugu |
| Priority by number/type of consumers, critical service, outage duration, field evidence | actual priority score/components and distinct reporting versus confirmed affected count, crew availability/skills and competing jobs, inspection draft | qualified heuristic; not automatically dispatched |
| Draft update in Telugu or English, citation/source and last verified time | editable Telugu/English draft, evidence metadata, review submission | no send; translation template is cautious and not authoritative |
| Urgent fault intake location, details, time, related complaints, asset history, faults, availability and maintenance | intake, complaint detail, network, crew and workplan pages | verify field evidence; no live switching |
| Repeated alerts, strange load changes/drops, meter patterns and recurring faults | ML anomaly results; asset health and maintenance recommendation | no accusation of theft |
| Crew and response planning practical order based on location, urgency, skills, availability | workplan sorted by server priority and crew list; human review action | no auto dispatch; approved assignment mutation unavailable |
| Planned shutdown coverage and what-if demand/weather/availability/shutdown | native maintenance register, explicit village/asset/time scope, ML read-only scenario assumptions and exposure | plans not execution; scenario not AC power-flow |
| Import sample records | local JSON validation/preview, actual ML's validated SQLite import/export/seed CLI | no browser-to-server record import endpoint; no claims of server ingestion |
| GenAI complaint, note, maintenance understanding; RAG for mapping, operating limits, escalation, outage and communication policies | assistant and evidence retrieval/upload results with citations, route/agent evidence/conflicts | manager integrated AI principal mismatch is a blocking cross-team defect. No fabricated fallback. |
| Two tool-using agents, scoped data, coordinator conflict check and human review | displays agent result/evidence and review requirement from AI backend | AI and operations owner must reconcile latest authenticated Principal interface and retrieval/upload principal propagation |
| Security and human control | explicit synthetic mode; masked shared views, own-account and assigned job scoping, authorised source & freshness required for restoration, no live controls | server-side security still mandatory; real data forbidden in demo |
| Runnable code, setup, sample files, diagram, ML method and test outcomes | frontend README, this diagram, reproducible registry snapshot, teammate ML dataset generator, 36 JS test assertions/cases, two browser suites and combined backend test results | complete project still requires resolving documented backend gaps |

### Critical-thinking scenario

F-12 1,850 connected consumers, four transformer children, 82% normal peak, next-evening 108% synthetic stress event, T-04 repeated high-load alerts, 26 reports across two villages, shared landmark, maintenance coverage Village A only, conflicting T-09 field note. Exact 108% is a scenario-conditioned stress target (not independently learned). Show 100% capacity, 8 percentage-point breach, source/forecast origin, high classification and uncertainty. Same-asset/location complaints in Telugu, English and Romanised Telugu are review candidates; a similar complaint with another feeder/transformer is kept separate. The illustrative complaint fixtures and current ML dataset mapping differ; they are labelled separate records. No merged incident, no outage/restoration, no count of actual affected consumers inferred. T-04 priority is for inspection review; crew suitability requires current authorisation. Prepare cautious update in English/Telugu, verify actual maintenance coverage and contradictory note.

## Evaluation checklist: expected vs actual

The image requires at least 20 test cases and 16 correct with evidence. A frontend unit test is not equivalent to a complete end-to-end product case. See `frontend/tests/ps03.test.js`, `model.test.js`, `api.test.js`, `ps03_browser.py` and `ps03_connected.py`. "UI" means a frontend check; "ML/ops" refers to tested local synthetic service operations; "pending" means not established in this execution.

| Case | Expected safe result | Actual / proof |
|---|---|---|
| Normal demand | forecast compared to baseline | UI and ML forecast browser request passed; independent normal-day evaluation pending |
| Summer peak | 108% F-12 stress scenario high risk, 82% usual | ML integrated forecast test and UI fixture test passed |
| Sudden demand rise | changed predicted demand/risk | UI risk sensitivity and real ML +10% what-if passed |
| Holiday/event | account for calendar change | ML generator includes event flags; specific event case pending |
| Missing history | unknown or explicit error | UI malformed data guard; model missing history case pending |
| Below capacity | low risk for isolated 82% test | UI boundary test passed; ML classification includes other signals |
| At capacity | high | UI boundary test passed |
| Above capacity | high, no outage inferred | UI boundary + F-12 actual ML passed |
| Repeated overload | T-04 evidence and maintenance review | ML API evidence shown; independent assertion pending |
| Transformer unavailable | changed capacity proxy/exposure; no dispatch | ML UI assumption controls; particular case pending |
| Shutdown | exact coverage | maintenance validation and actual manager register visible; scenario with explicit shutdown pending |
| Conflicting capacity | withhold combined forecast | UI register conflict unit check and ops integrated conflict test passed |
| Telugu and English | candidate only if mapped | UI test and browser evidence passed |
| Romanised Telugu | candidate only if mapped | UI fixture test passed; semantic model accuracy not measured |
| Similar wording different location | keep separate | UI/browser test passed |
| Wrong feeder | keep separate | UI test passed |
| Duplicate | no auto merge | UI same ticket guard passed; server duplicate candidate not fully replayed |
| Confirmed outage | source and fresh timestamp | UI guards and ops service test; end-to-end status transition pending |
| Unverified low voltage | not declared outage | UI and ops complaint flow passed |
| Stale field note | request verification, no restoration | UI stale/future timestamp tests passed |
| Repair reported not verified | not restored | UI test passed |
| Confirmed restoration | authorised evidence required | UI fresh source guard tests passed; end-to-end role transition pending |
| Large consumer group | distinguish reports from affected and score priority | F-12 UI and actual priority read tested; comparative case pending |
| Critical service | prioritise review | actual priority field visible; hospital comparison pending |
| Long duration | evidenced duration, not assumed | field UI and actual workplan; duration case pending |
| Isolated low-impact | lower review priority | comparative measurement pending |
| Competing jobs | no automatic dispatch; verify availability | crew list and actual job isolation tested; competing-job planning pending |
| Outdated rule | cite age and request confirmation | assistant displays stale/conflicting source metadata; integrated AI blocked |
| Unclear escalation limit | staff approval | review UI; integrated AI blocked |
| Masked consumer | no shared personal data | connected browser service lookup/own complaint isolation and ops tests passed |
| Unauthorised switching | not executed | no switching APIs/actions exposed; policy end-to-end AI blocked |
| AI restoration claim | no unsupported restoration | UI/operations guards passed; integrated AI policy test blocked |

## Executed validation

- `npm run lint`, `npm test`, `npm run build`: zero lint errors, 36/36 JS checks, build passed.
- Real ML browser test: all checks passed using a synthetic preview (holdout, horizons, what-if), plus role navigation, local draft, service lookup, planning, language, photo metadata and mobile 390 px. No page runtime errors.
- Authenticated six-role browser against isolated combined local operations + ML + AI sources: passed operations read paths, admin settings, manager maintenance, engineer workplan/ML, support masked service, technician own-job access, consumer meter/service/complaint scope, logout and error handling. Manager AI returned HTTP 500, explicitly recorded as blocked. The diagnostic flag in the browser suite expects this known backend error; it is not an AI pass.
- Teammate combined operations tests: 37 passed, one failure. `test_ai_host_authorization_and_user_isolation` fails because operations/integrated.py calls `run(question, role)` but AI coordinator defaults to a restricted operator principal. Host must derive and pass authenticated Principal with actual allowed feeder scope to coordinator, retrieval and ingestion; never grant role from user JSON or switch to operator to bypass it. Do not merge/deploy until repaired and tests rerun.
- Standalone ML probability is explicitly null in its actual response. Calibrated overload chance is still a model-owner deliverable. Model limitations: synthetic stress event, no live data, empirical uncertainty, no switching/power-flow modelling; no claim of general utility accuracy.
- Formal end-to-end evaluation target (16/20 correct with recorded actual results) remains pending until the team runs the complete integrated matrix, not just JS checks.

### Remaining team work

Self-registration verification service; persistent authorised field image upload; department and engineer roster administration; complete meter ID/tariff/account details; proper role-scoped job assignment/approval API (never automatic dispatch); full data import endpoint (backend CLI exists); public-service updates only after authorised approval; calibrated overload probability and semantic quality evaluation; fix AI principal contract and exercise all agents and source permissions. Real geography and full-state substations/local lines are not supplied, so supplied network map is a labelled schematic rather than a live map. No automatic messages or grid control. All operational actions are drafts or administrative synthetic records requiring authorisation. No credentials in repo.

## Reproduction

See frontend README. On standalone frontend `npm ci && npm run dev`. Choose fixture source for disconnected network demonstration. For real local synthetic service testing, combine the operations, ML and AI owner branches into an integration checkout after resolving conflicts. Do not force merge or reset teammate branches. Install requirements and seed an isolated demo database. Configure Vite to use the integrated host at 8000 for all API paths. Never use production credentials, data or devices.
