# Connected investigation desk

Branch `feature/connected-investigation`, starting commit `a79fb8d6d579f7a0d7a0ec987361af01aaab5a05`. This builds on the database explorer changes from PR #15. No new runtime dependency was added. The application remains a synthetic, single-host demonstration.

## Desktop demo

1. Start the existing backend and frontend. Wait for local search warmup to finish. Open `http://127.0.0.1:5173/` (also `/#investigate`; old `/#live-case` links lead here).
2. Sign in with an existing manager/admin account. The server controls role access. If email verification is configured, enter the code using the existing email flow. There is no public registration or client-selected privilege.
3. Choose F-12 and click **Open investigation**. The saved case is reused when available. Its status, evidence version, source dates, load outlook, location groups, conflicts and next steps appear together. The scripted stress scenario peaks at 108%; that target is not independent proof of model accuracy.
4. Use **Check load risk**, **Find related complaints**, **Check operating rules** or **Check the whole case**. These call fixed backend actions, not client-written model prompts. Select a complaint before **Prepare a consumer update**; choose English or Telugu. The draft names that selected complaint and is never sent.
5. Record a review. Save a new complaint observation in Village 1 or upload a supporting document. Live events show both agents working on the new evidence version, and a fresh review is required. An attempted review of an old version returns HTTP 409.
6. With a complaint selected, **Field follow-up for C-…** opens that exact record in the service desk. Staff can use the existing engineer recommendation, manager/admin follow-up approval, assigned technician photo and completion review workflow. Real equipment dispatch and public messaging are not performed.

Village A/B/C are displayed as **Village 1/2/3** in the main investigation; Market road is displayed as **Lane 2** where that recorded label is rendered. The complaint box also gives a Village 1, Lane 2 example. These are presentation aliases: canonical mappings, stored records and citation IDs are preserved, preventing source changes or unintended regrouping. Raw source/database inspection can retain original labels.

## Authentication and roles

The new home screen uses the existing `/api/auth/login`, `/api/auth/verify-email`, `/api/auth/me` and `/api/auth/logout` contracts, session cookies and CSRF protection. Passwords and tokens are not stored in browser storage. Late anonymous session checks cannot override a newer successful sign-in; session expiry and logout clear the investigation screen and close its event stream.

| Role | Available actions |
| --- | --- |
| Admin / manager | Saved live investigations, reviews, all five checks, complaint/document evidence |
| Engineer | Load risk and rules; no complaint selection or combined case access |
| Support | Related reports, rules and selected-complaint update drafts; no numerical load tools |
| Consumer / technician | A link to their own workspace/service desk; no staff investigation APIs |

Engineering and support helper dialogs now use the same real case-action API. The consumer popup provides direct actions for their own complaints, shutdowns and connections. Technician task checks open assigned records and evidence work instead of an imitation conversation. Existing role dashboards remain available; illustrative generation pages are no longer the home screen. The existing admin forecast desk remains available for scoped workbook forecasting.

## API contract

`POST /api/investigations/actions`, JSON body:

```json
{"action":"draft_update","asset_id":"F-12","complaint_id":"C-101","language":"te"}
```

`action` is one of `full_review`, `risk`, `related_reports`, `rules`, `draft_update`. `asset_id` must be a known canonical F-xx/T-xx asset. `complaint_id` is optional except for a draft; it must be a known C-number record mapped to that asset or feeder. An incompatible mapping returns 409; unknown assets return 422; missing complaints return 404; unauthorised roles return 403. Extra fields such as `question`, `role` or SQL are rejected. The backend independently checks permissions; hidden buttons are not the enforcement mechanism.

Responses retain the existing RAG result shape (`route`, `evidence`, `agent_results`, `conflicts`, `staff_review_required`, `case_brief`) and add `context` with the action, resolved asset/complaint, checked time, source fingerprint and synthetic-data flag. Draft actions also return `draft_update` with source references and last verification time. Rules use central policy retrieval without unnecessarily invoking either specialist.

Source reads use the same lock order as live case processing. A direct action is a checked snapshot, not a saved staff approval; saved case review continues to use generation and source-fingerprint validation. Uploaded documents remain untrusted.

## Changed files

- `backend/app/investigation_actions.py`, `backend/app/main.py`: fixed action router and registration.
- `backend/tests/test_investigation_actions.py`: 11 permission, CSRF, routing, mapping, citation, draft and source-change tests.
- `frontend/src/supplied/InvestigationHome.tsx`, `InvestigationResult.tsx`, `CaseActions.tsx`, `investigationApi.ts`, `investigationTypes.ts`, `investigation.css`, `placeNames.ts`: authenticated main case workspace, action/result components, live activity, plain labels and display aliases.
- Supplied `App.tsx`, `main.tsx`: default routing/navigation. `EngineerCentre.tsx`, `CustomerSupport.tsx`, `FieldCentre.tsx`, `ConsumerPortal.tsx`: action-based role helpers. `ServiceDesk.tsx`: authorised complaint deep links and simple location labels.
- Browser tests: `investigation_smoke.py`, `investigation_auth_smoke.py`, `investigation_handoff_smoke.py`; updated role/settings/database checks and the live-flow compatibility entry point. README documents the new starting screen.

## Actual verification

- Full backend and ML suite: **151 passed in 240.48 seconds**, with cloud providers and embeddings disabled for deterministic regression checks. Includes all existing safety, multilingual, stale evidence, unauthorised switching and false restoration tests, plus 11 new action tests.
- Frontend unit tests: **37 passed**. TypeScript, ESLint and Vite build: **passed**.
- `investigation_smoke.py`: **passed on desktop with actual BGE-M3 (1,024 dimensions), local Qdrant and LangGraph**, cloud explanations disabled. Verified sign-in and wrong-password errors; both agents; shared policy citations; Village 1/2 labels; risk-only routing; selected C-101 Telugu draft; live complaint and injection-document updates; obsolete review rejection; logout clearing; engineer/support controls. Mobile review was dropped at the user's request.
- `investigation_auth_smoke.py`: **passed**, using mocked email delivery/auth contracts: code challenge, invalid code, no private reads before verification and a delayed anonymous response arriving after successful sign-in. No real email was sent.
- `investigation_handoff_smoke.py`: **passed**, actual saved complaint deep link into its authorised service-desk detail.
- `service_desk_smoke.py`: **passed**, actual consumer → engineer recommendation → admin follow-up → technician photo → admin completion draft/approval, workbook forecast and protected evidence. Its pre-existing layout assertion also passed; no further mobile review was performed.
- `supplied_smoke.py`: **passed**, all five role workspaces, real engineering/support action dialogs and assigned consumer/technician actions.
- Database explorer and account settings browser checks: **passed**, isolated/mocked data; no real account deleted.

Real browser mutations used separate SQLite files under `runtime/investigation-qa-*` and a SQLite backup of the workbook. Normal local user records were preserved. Local artifacts: `runtime/investigation-tests.xml`, `runtime/investigation-login.png`, `runtime/investigation-desktop.png`. Generated databases, screenshots and test reports remain ignored by Git.

The normal backend was restarted on port 8002, exposes the new action route, and reports BGE-M3 warmup `ready`. The normal frontend stays on port 5173. Cold model startup remains a limitation; wait for warmup rather than switching models just before presenting. Optional cloud-provider connectivity and a production deployment are outside this change.
