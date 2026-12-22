# API contracts
Status: **implemented on main and covered by backend tests**.

The concrete operations contract is documented in `docs/agent-notes/backend-operations.md`.
Each endpoint uses server-side authorization, masked PII, timezone-aware ISO
timestamps and explicit verification state. The local implementation is a
synthetic local store with optional SQLite persistence and is not a production
identity solution. Cookie-authenticated mutations require the `X-CSRF-Token`
header matching the non-HttpOnly `gridsense_csrf` cookie.

Shared principles: ISO 8601 timestamps with timezone, explicit units, stable asset IDs, forecast vs observation labels, evidence references, and explicit unknown/unverified values. Enforce permissions server-side. Never place secrets in this repository.

## Assistant case response

Authorised manager/admin sessions can call `POST /api/chat` with `{"question":"F-12 forecast, low voltage complaints, field note and maintenance"}`. The server uses the session role; a role in the request body has no elevation effect. For a combined network and complaint question the response includes `case_brief`:

| Field | Meaning |
| --- | --- |
| `network` | Typical and predicted peak, uncertainty, risk class, model evaluation and forecast source. Predictions remain labelled synthetic. |
| `complaints` | Pandas-counted mapped village/asset groups, unverified and confirmed record counts, source IDs and separate other-feeder references. Similar text is never an automatic merge. |
| `field`, `maintenance` | Observation asset, verification state, cross-feeder conflict, planned notice sources and uncovered reporting villages. |
| `policy` | Required rule kinds, source IDs per kind and missing/stale/conflicting/untrusted issues. Full source title, version, effective date and page/row are in top-level `evidence`. |
| `recommended_actions`, `communication_drafts` | Ordered, cited staff-review drafts and unsent English/Telugu text. |
| `staff_review_required`, side-effect flags | Explicit review gate; `equipment_operated`, `crew_dispatched`, `public_message_sent`, `restoration_confirmed` stay false. |

Top-level `handoff_trace` shows coordinator → demand/network → consumer/field → demand/network → coordinator. `evidence_ledger` and `cross_agent_findings` expose the source-backed reconciliation. See `docs/agent-notes/core-caseflow.md` for the F-12 example and `docs/agent-notes/ai-rag-agents.md` for retrieval/upload contracts and no-key setup.
