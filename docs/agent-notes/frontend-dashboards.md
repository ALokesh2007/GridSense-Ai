# Frontend dashboards · engineering handoff

- Branch: `feature/frontend-dashboards`
- Starting commit: `62f89c48a40bfe9a1be08754deac526ad1138d58` (main, fetched and fast-forward verified 2026-12-22).
- Owner: frontend / UX.
- Read all `docs/shared/`, `READ_FIRST.md` and root README. The main tree contained only documentation, not React/Vite or AGENTS.md. The supplied brief takes precedence over older branch names in shared docs. No original statement images were present; F-12 uses the written PS03 context.
- Fetched all remote heads: `main`, `feature/ai-rag-agents` (head `753a76c8ea31a6495c5f62f95b64228586c4f73d`). No operations or ML branch was returned at the time of the final fetch. No branches merged or reset.
- PR: **Pending publish**. GitHub integration reported push permission but create-branch returned HTTP 403 "Resource not accessible by integration". Local branch is based on the exact main commit. Direct `GIT_TERMINAL_PROMPT=0 git push -u origin feature/frontend-dashboards` failed with "could not read Username for https://github.com: terminal prompts disabled". Browser fallback opened the public repository but was signed out. No remote branch or PR was created. Implementation commit: `ecfa7313677e3ac8dcb773d19b3fc787ca7f3971`. The subsequent handoff commit records publishing status.

## Changed files

- `frontend/package.json`, lockfile, Vite, ESLint, HTML and local env template: standalone React/Vite scaffold (React, Lucide; no heavyweight chart library).
- `src/App.jsx`, `Overview.jsx`, `ui.jsx`, `styles.css`: six role-aware journeys, responsive sidebar, keyboard-visible focus, navigation, real collection states, shared UI.
- `src/Network.jsx`: searchable asset explorer, 24h/7d/30d forecasts, capacity/peak/uncertainty, evidence factors, historical samples, demand sensitivity, maintenance/conflicts.
- `src/Complaints.jsx`: masked staff queue, search/filter, candidate vs keep-separate evidence, draft escalation, consumer-only history/registration and ticket validation.
- `src/Operations.jsx`: proposed/assigned inspection queue, observation and status adapters, management review and admin audit/users.
- `src/Assistant.jsx`: actual AI backend chat, retrieval, document upload, cited results, agent evidence, calculations, predictions, recommendations, conflicts and limitations.
- `src/api.js`, `model.js`, `fixtures.js`: explicit API error handling, authorisation boundary, validation/grouping/freshness calculations, labelled synthetic scenario.
- `tests/`: Node unit/API tests and optional Chromium interaction smoke test. `frontend/README.md`: setup and integration.

## Dashboard status

| Role | Implemented UX | Integration status |
|---|---|---|
| Admin | Overview, authorised record counts, module links, user/role and audit read tables; settings unavailable state | Users, audit, privileged roles and settings contracts pending; no account mutations |
| Manager | Risk summary, impact distinction, review queue, proposed inspections, draft decision/evidence requests | Queue, crew availability, impact and approval backend pending; demo never dispatches |
| Engineer | Asset picker, capacity comparison, all three horizons, synthetic history, uncertainty, risk/fault factors and what-if | Demo and client sensitivity verified; ML asset/historic/forecast/anomaly/scenario contract pending; no physical simulation |
| Technician | Proposed inspection, location, asset, skills, evidence, note and task-status inputs, work history | Authenticated assigned tasks and mutation contracts pending; no actual assignment or confirmation |
| Support | Masked complaint search, filters, candidate grouping, non-merge, source/timestamp, draft and escalation | Search, complaint details, related records, backend escalation/approval pending; no automatic grouping |
| Consumer | Sign-in screen, own-account UI, four complaint types, location and description, server-reference validation, history | Auth and operations contract interactions tested with mocks only. No actual ticket issued by the demo |
| AI | Actual chat, retrieval and ingestion with citations, agent route/evidence, predictions, review requirements and conflicts | Verified against detached AI branch in no-key local deterministic mode; host RBAC must be integrated |

## F-12 validation and assumptions

The written scenario (1,850 connected consumers, four transformers, typical peak 82%, forecast 108%, 26 reports, T-04 alerts, two villages, market landmark, one-village maintenance, wrong transformer field note) is explicitly synthetic. Connected consumers are NOT affected consumer count. Three sample complaints reproduce the AI branch's multilingual/location-asset example; 26 is the scenario aggregate, not the number of retrieved tickets. Sample records have fictional masked service suffixes. Village A maps to F-12/T-04 and Village B example maps to F-08/T-09 per AI branch. One same-asset candidate needs review; one similar different-asset record remains separate. No merged complaints, confirmed outage, supply restoration, switching, dispatch or public message. Current measured load, rated kW/kVA, actual affected count, assignment/availability and verification timestamps are unknown.

7d/30d peaks 101%/96%, ±8 percentage-point uncertainty and 72–94% sample history are sourced from AI branch synthetic fixtures, not live observation. The displayed local indicative classification threshold is low <85%, medium 85–99.9%, high ≥100%; the F-12 overall scenario risk is high. Agree production thresholds and uncertainty semantics with ML. What-if is only forecast × (1 + selected demand change) and not a grid simulation. Never claim anomaly = theft. Staleness display uses a UI 24h freshness default; backend owners must provide observation-specific policies and timestamps.

## API contracts

### Implemented, inspected and exercised (AI branch)

| Method/path | Request | Response fields rendered |
|---|---|---|
| POST /api/chat | `{"question":"Compare F-12 forecast and low voltage complaints","role":"operator"}` | `answer, mode, route, evidence[], agent_results[], conflicts[], staff_review_required, safety_reasons[], limitations[], provider_error` |
| POST /api/retrieval/search | `{"query":"operating limit","top_k":5}` | `results[]` including `source_id,title,version,effective_date,page_or_row,citation,text,status`; `review_required,conflict,stale_sources` |
| POST /api/documents/upload | multipart `file` (.pdf/.docx/.txt/.csv/.xlsx, default ≤10 MB) | `source,chunks,citations[],trusted`; uploaded content untrusted |
| GET /health | none | backend health, local-deterministic mode |

Demo role mapping matches the current AI coordinator: admin → admin, manager → planner, engineer → operator, support → staff. No consumer/technician AI access. **These client-provided role strings do not prove identity**. AI retrieval/upload/chat must use the operations owner's authenticated session/permissions before non-demo use (otherwise direct endpoint access bypasses frontend visibility). The frontend does not redesign agents or underlying database.

### Proposed adapters — not present/verified in backend at time of development

All are isolated in `frontend/src/api.js`. Reconcile these paths, methods and fields with the other owners *before* enabling non-demo deployment. Collections accept a JSON array or `{"items":[...]}`. API calls include credentials; same-origin session suggested. Return 401 for missing/expired session, 403 for denied operation, 404 for unavailable route/record, 422 validation, 5xx failures. Malformed non-JSON and missing response data produce explicit errors. Backend must prevent privilege escalation, protect against CSRF, mask PII, apply identity ownership and write auditable operations. Frontend role visibility is not security.

| Owner | Method/path and allowed roles (server must enforce) | Suggested request / response |
|---|---|---|
| Operations | POST /api/auth/login; GET /api/auth/me; POST /api/auth/logout (all) | login `{username,password}`, session cookie; me `{id,role,display_name,service_last4?,village?,consumption_kwh?}`; role enum admin/manager/engineer/technician/support/consumer or documented aliases |
| ML | GET /api/network/assets (admin, manager, engineer) | `[{id,name,type,feeder?,consumers?,transformer_count?,capacity_pct,baseline_pct,current_pct,risk,forecasts:[{horizon,peak_pct,uncertainty_pct,method}],history:[{observed_at,load_pct}],factors:[],faults:[],recommendation,source,verified_at,verification,synthetic}]`. Physical rated kW/kVA, weather/events, anomaly, health and scenario APIs need agreement. |
| Operations | GET /api/complaints?q=... (admin, manager, support); GET /api/complaints/mine (consumer) | Server-side search by service number, masked name, village, street, landmark. `[{id,reference?,type,masked_name,service_last4,village,street,landmark,asset,feeder,description,status,priority,field_evidence,source,verified_at,verification,confirmation_source,synthetic}]`. Return masked descriptive text; mine is scoped to authenticated consumer, no client user ID. |
| Operations | POST /api/complaints (consumer) | `{type,location,description}` → `{reference,status}` only on actual persistence; return 422 for validation. |
| Operations | POST /api/complaints/{id}/escalations (admin, manager, support) | `{draft}` → persisted review request/accepted response. Public send and operational confirmation are separate authorised actions, not supplied. |
| Operations | GET /api/field/tasks (admin,manager), GET /api/field/tasks/mine (technician) | `[{id,title,asset,location,urgency,skills,status,assignee_masked,evidence,history:[{at,status,note}],source,verified_at,verification,synthetic}]`; crew availability/skills data needed. |
| Operations | POST /api/field/tasks/{id}/notes; POST /api/field/tasks/{id}/status (authorised assigned technician) | `{note,verification:"observation"}` / `{status}` → accepted persisted response. Observation is not confirmation. |
| Operations | GET /api/reviews; POST /api/reviews/{id}/decision (admin,manager) | `[{id,title,impact,status,evidence,source,verified_at,verification,synthetic}]`; decision `{decision:"approve_review" \| "request_evidence"}` → persisted review result. An approval alone must not automatically switch, dispatch or publish. |
| Operations | GET /api/admin/users; GET /api/admin/audit (admin only) | `[{id,masked_name,role,status}]` / `[{id,at,actor_id,action,outcome}]`; settings/user mutation contract pending. |

All timestamps ISO 8601 timezone-aware; explicit units; source + verification status on evidence. Confirmed supply status needs server-authorised evidence with `verification:"authorized_confirmed"`, nonempty `confirmation_source` and valid `verified_at`. The UI guards restoration/confirmed outage wording without this metadata; backend remains authoritative. No direct live control system connectivity.

## Actual validation (2026-12-22)

- `git clone ...`, `git fetch --all`, `git pull --ff-only origin main`, `git switch -c feature/frontend-dashboards`: passed. Trusted execution-environment CA bundle was configured per checkout; no TLS verification disabled.
- `cd frontend && npm install --no-audit --no-fund`: passed, lockfile created.
- `npm run lint`: passed, zero errors.
- `npm test`: **17 passed** (role gating, risk boundaries, sensitivity, scenario, grouping, search, timestamps, form validation, restoration guard, error states, role mapping, own-history and write adapters).
- `npm run build`: passed; Vite 6.4.6, approximately 298 kB JS / 20 kB CSS uncompressed.
- Detached AI worktree `python -m pytest -q`: **38 passed, 1 pytest deprecation warning**. No change made to AI branch.
- AI worktree `python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000`; frontend `npm run dev -- --host 127.0.0.1`; `CHROMIUM_PATH=/tmp/chromium python tests/smoke.py`: **passed** with actual no-key AI service. Standard system wrapper lacked chromium binary, so an external temporary Chromium binary was used (not committed). Browser exercised six roles, capacity/horizons/what-if, multilingual candidate and non-merge evidence, drafts, consumer isolation, actual chat/citations/retrieval/upload, missing auth 404, mobile menu/overflow, and zero page runtime errors.
- Same smoke suite used explicitly mocked operations API for login, consumer history, unsafe restoration wording, returned reference and logout. This is a UI/contract test, not verified operations integration.
- Visually inspected manager and engineer desktop, support detail, and corrected mobile screenshot at 390px. No formal WCAG audit, complete 28-case product validation, production deployment or ML/operations integration was performed.

## Integration checklist

1. Publish/review this branch without force-push. Keep main and teammate branches unchanged.
2. Operations owner: publish auth/RBAC, complaints, field tasks, review queue, users/audit API and response shapes. Confirm security and PII handling.
3. ML owner: publish network, forecast, risk/anomaly, what-if, units/timestamps and evidence contracts, including F-12 fixture values and mapping.
4. AI owner: add server-auth session/RBAC enforcement and confirm role mapping; resolve any backend router conflicts with operations owner.
5. Agree contract names; adapt only `src/api.js` plus documented response mappings. Run `npm ci`, lint, tests, build, and browser smoke against the integrated services, then review the shared 28-case test matrix with the team.
6. PR URL to be added after successful remote publication. Do not merge automatically.
