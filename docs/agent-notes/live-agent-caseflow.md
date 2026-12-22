# Live case workflow and event contracts

Starting commit: `db38c8f`. Branch: `feature/live-agent-caseflow`.

A case now persists its generations, tool results, source fingerprints, RAG citations and ordered agent messages in SQLite. FastAPI's lifespan starts one worker. The browser subscribes to an authenticated EventSource stream and updates the result when a generation completes. Actual work emits each event; the UI does not play a scripted timeline.

```mermaid
sequenceDiagram
    participant UI as Frontend
    participant API as Authorised API
    participant DB as Operations / Workspace DB
    participant W as Case worker
    participant R as Central RAG
    participant D as Demand agent
    participant F as Complaint and field agent
    participant C as Coordinator
    UI->>API: Register complaint / field observation / upload document
    API->>DB: Commit masked data
    API-->>W: Wake worker (periodic source scan recovers missed wakes)
    W->>DB: Read consistent inputs; fingerprint revision
    W->>C: Start durable case generation
    C->>R: Retrieve shared policy snapshot
    R-->>C: Citations, dates, versions, conflicts, trust state
    C->>D: Evidence + restricted numerical tools
    D-->>F: Forecast, capacity, alerts, maintenance handoff
    F->>DB: Restricted complaint, mapping and field reads
    F-->>D: Grouped reports and conflicting field evidence
    D-->>C: Reconciliation and review requirement
    C->>DB: Persist decision and full result
    W-->>UI: SSE: ordered actual events and generation completion
    UI->>API: Review generation N
    API->>DB: Check fingerprint and generation before recording review
```

## Backend principles

- **Server authority:** combined cases and streams require manager/admin sessions; tool permissions remain enforced by the existing registry before execution. No model-generated SQL or side-effect tools are added. Consumer and field endpoints retain their own role and ownership rules.
- **One controlled workflow:** coordinator, demand specialist and complaint/field specialist exchange structured handoffs. Central RAG supplies the same retrieval snapshot to both specialists in a generation. RAG is a read service, not an actor with operational permissions.
- **Durability and causality:** `live_cases`, `case_runs`, `case_events` persist status, generation, fingerprint, timestamps and actual messages. SQLite WAL and transactions persist writes. Each event has a globally increasing sequence and run ID. Source changes clear the previous review decision on the next run. Review API rejects changed fingerprints immediately, even before the worker scans.
- **Consistent reads:** one worker reads operations and workspace under their existing locks and RAG under a shared source lock. Uploaded documents acquire that source lock during ingestion. Source fingerprints include canonical complaints, field tasks, workspace record versions, RAG contents and the ML dataset origin. The one-second scan detects committed updates even if a process stopped after its write but before notifying the worker. The operations write and workflow event are not one distributed transaction; change detection is the recovery mechanism.
- **Replay and recovery:** SSE uses `id`, `Last-Event-ID`, and `after` to replay committed events. Browser deduplicates sequence IDs. Sessions are checked throughout streams. In-progress runs become interrupted on restart and queued cases are recomputed. Failed runs expose a safe error event and explicit retry; raw exceptions are not sent to subscribers.
- **Evidence protection:** uploaded documents remain untrusted, operational/workbook asset namespaces stay distinct, and field observations do not supersede authorised confirmation automatically. Field observation count and notes are carried into the case result and reopen staff reconciliation.
- **No-key operation:** workflow generation uses the existing deterministic tools and regression services with the optional provider disabled, so a provider outage cannot block the event flow. The regular chat API retains its optional Gemini source-highlighting configuration. The SQLite-only data service is wrapped with canonical operations reads as well.

## API

| Method/path | Behaviour |
|---|---|
| `POST /api/cases` | `{ "asset_id": "F-12" }` → 202 persisted queued case. Unknown canonical assets rejected. |
| `GET /api/cases` | Latest 100 cases; staff scope. |
| `GET /api/cases/{id}` | Current generation, status, fingerprint, review state, full result. |
| `GET /api/cases/{id}/events?after=0` | Up to 200 ordered events for catch-up / inspection. |
| `GET /api/cases/{id}/stream?after=0` | SSE `case_event`; resume from query or `Last-Event-ID`. Reconnection replays saved events. |
| `POST /api/cases/{id}/retry` | Queues recomputation after failure. |
| `POST /api/cases/{id}/review` | `{ "generation": 2, "decision": "request_evidence" }`; accepts `accept_recommendation` and `reject_recommendation` too. Changed inputs return 409. |

Cookie mutations require the existing `X-CSRF-Token`. Acceptance records staff review, not switching, dispatch, restoration confirmation or a public send. Full combined streams intentionally remain manager/admin only because a mixed tool trace contains network and consumer evidence.

Event kinds: `case.created`, `run.started`, `rag.requested`, `rag.retrieved`, `agent.requested`, `agent.completed`, `tool.requested`, `tool.completed`, `agent.reconciled`, `coordinator.decided`, `run.completed`, `run.failed`, `review.recorded`.

Example event envelope:

```json
{"sequence":37,"case_id":"CASE-...","run_id":"RUN-...","at":"2026-12-22T...+00:00","kind":"agent.reconciled","sender":"demand_network","recipient":"coordinator","payload":{"field_asset_conflict":true,"review_required":true}}
```

## Run and inspect

Run `./start-backend.ps1` and `npm run dev` in `frontend/`. Open `/`, sign into the evidence desk as manager, then click **Open live F-12 case**. The same panel is at `/connected.html` in the case center. Expand timeline items to inspect actual tool arguments/results and shared RAG citations. Add complaint evidence in Village A and watch the generation and mapped count change without reloading. Use Village C to demonstrate exclusion from F-12. Upload a TXT rule mentioning F-12 and inspect the new untrusted citation. Record an assigned field note from the technician workspace to see the field observation count and reconciliation reason update.

`GRID_SENSE_WORKFLOW_DB` controls the case database. By default it is `workflow.sqlite` beside `GRID_SENSE_OPERATIONS_DB`; without either path tests use memory. Source scans conservatively recompute all saved cases when any tracked source changes; source-based dependency indexing is a future scaling improvement.

## Verification and scope

Tests in `backend/tests/test_live_workflow.py` exercise the running worker, actual complaint/RAG/field updates, actual handoff and tool events, persistent replay, no duplicate generation for unchanged sources, stale review rejection, failed-run state and role denial. `frontend/tests/live_flow_smoke.py` opens the real frontend and saves a complaint through its form while listening to SSE; it asserts a new case generation without page reload and saves `runtime/live-agent-flow.png`.

This implementation is one application host with one worker and local SQLite. It is not a distributed job broker or an HA deployment. Canonical operational persistence is still the existing SQLite JSON state store. Multi-host deployment needs normalized operational writes plus a transactional outbox, broker/worker leases, retention policy, per-utility tenancy and a shared identity provider. ML history/weather are the existing synthetic dataset and regression service; no external utility feed, continuous training or equipment connection has been added. Input-source changes trigger fresh inference, not automatic retraining. Those boundaries must be addressed before claiming a live utility production deployment.

Research references: [SQLite isolation and transactions](https://www.sqlite.org/isolation.html), [FastAPI SSE and reconnection](https://fastapi.tiangolo.com/tutorial/server-sent-events/), [OWASP agent security](https://cheatsheetseries.owasp.org/cheatsheets/AI_Agent_Security_Cheat_Sheet.html). Streaming uses Starlette StreamingResponse already installed with FastAPI; no new package is needed.

Measured verification: full backend suite **74 passed** (`runtime/live-workflow-tests.log`); frontend unit suite **18 passed**; supplied TypeScript, ESLint and Vite build passed. The browser integration check passed real EventSource handoffs, complaint form submission and RAG file upload, with a new visible generation after each write and no reload. The screenshot is saved locally at `runtime/live-agent-flow.png`.
