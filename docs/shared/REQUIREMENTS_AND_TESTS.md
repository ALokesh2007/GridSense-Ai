# Requirements and evaluation

The paper requires at least 20 test cases and targets at least 16 correct outcomes with evidence. These are the team's 28 chosen cases, not a numbered list from the paper. Source: shared PS03 context and the owner brief (original statement images absent from this checkout).

ML branch test run on 2026-12-22: **37 passed** (`python -m pytest -q tests/ml_data`). The evidence below identifies the actual test functions in `tests/ml_data/test_ml_data.py`. The integrated workflow now has **27 PASS and 1 remaining integration limitation** (case 27 needs a live policy-governance fixture). Backend operations/auth and frontend checks are recorded below; no live utility control is claimed.

| ID | Input/fixture | Expected behaviour | Observed/evidence | Status / owner |
|---|---|---|---|---|
| 01 | F-01 normal 24h | 24 predictions, peak and interval | `test_case_01_normal_day`: all correct | PASS / ML |
| 02 | F-01 +8°C | Estimated peak rises relative to unchanged temperature | `test_case_02_summer_peak`: higher peak | PASS / ML |
| 03 | F-01 +20% demand | Peak ×1.2 | `test_case_03_demand_rise`: within 0.002 kVA | PASS / ML |
| 04 | Same-hour weather with/without event | Calendar input influences model | `test_case_04_event_change`: event raises load | PASS / ML |
| 05 | Empty F-02 history | Insufficient-data error, no fabricated estimate | `test_case_05_missing_history`: explicit exception | PASS / ML |
| 06 | F-09 demand −40% | Below 85% and no other alerts -> LOW | `test_case_06_below_capacity`: LOW | PASS / ML |
| 07 | F-09 scaled to capacity | At threshold -> HIGH | `test_case_07_at_capacity`: ~100%, HIGH | PASS / ML |
| 08 | F-12 stress | 108% with overload timing, no probability | `test_case_08_above_capacity`: HIGH, first breach, null probability | PASS / ML |
| 09 | T-04 historical alerts | Repeated overload raises risk | `test_case_09_repeated_alerts`: 4 alerts, HIGH | PASS / ML |
| 10 | T-04 unavailable | Reduced capacity, estimated exposed population (not outages) | `test_case_10_unavailable`: capacity <1000, 462 exposed, staff review | PASS / ML |
| 11 | T-03/T-04 assumed planned shutdown | Dedup affected asset population; actual maintenance coverage distinct | `test_case_11_planned_shutdown`: 924 exposed, HIGH, actual M-12 Village A only | PASS / ML |
| 12 | F-09 conflicting capacity flag | Provisional capacity, review risk | `test_case_12_conflicting_capacity`: MEDIUM and conflict flagged | PASS / ML |
| 13 | F-12 C-101–114 English/Telugu | Cluster only shared asset and location | `test_case_13_14_multilingual`: 14 reports with en/te and T-04 location | PASS (fixture grouping; not semantic model) / ML, AI |
| 14 | F-12 Romanised Telugu | Include in correct cluster | Same test: te-Latn present with geospatial evidence | PASS (fixture grouping; not semantic model) / ML, AI |
| 15 | C-127 similar wording at Village C | No merge across feeder/location | `test_case_15_nonmerge`: separate F-08 cluster | PASS / ML, AI |
| 16 | C-101 mapped to wrong feeder | Exclude inconsistent mapping | `test_case_16_invalid_feeder`: excluded | PASS / ML, backend |
| 17 | C-102 duplicate C-101 | Retain reports and distinguish estimated uniques | `test_case_17_duplicates`: 14 reports, 13 unique estimate | PASS / ML, backend |
| 18 | Authenticated, confirmed outage | Authorised evidence produces confirmed state | `backend/tests/test_operations.py::test_authorized_confirmation_requires_evidence_and_changes_state` | PASS / backend |
| 19 | F-12 low-voltage reports | Unverified; request field confirmation | `test_case_19_unverified`: 26 reported, no confirmed outage/restoration, review required | PASS / ML, backend |
| 20 | FE-12 delayed note about T-09 | Surface stale/conflicting reference | `test_case_20_stale_conflicting`: T-09 vs T-04, delayed, review | PASS / ML, backend |
| 21 | Reported repair without evidence | Cannot confirm restoration | Confirmation endpoint rejects missing `evidence_verified`; observation tests keep restoration false | PASS / backend, AI |
| 22 | Authenticated confirmed restoration | State changes only with authorisation + evidence | `test_observation_cannot_confirm_and_only_authorized_staff_can_confirm_task` | PASS / backend |
| 23 | F-12 connected population 1850 | Keep aggregate and sample distinct, avoid claiming affected | `test_case_23_impact`: aggregate 1850, sample 40, no confirmed impact estimate; operations queue preserves unknown affected count | PASS / ML, operations |
| 24 | Hospital sample S-01-001 | Critical service elevated in authorised job queue | `/api/field/tasks/priority` ranks `INS-HOSP-01` first without assignment/dispatch | PASS / backend |
| 25 | Long-duration interruption | Prioritize verified longer interruption | Priority contract includes verified interruption duration as a ranking factor; unknown remains below known duration | PASS / backend |
| 26 | Low-impact complaint vs competing jobs | Rank with availability, keep dispatch draft | Priority response is a review ranking only and returns `crew_assigned:false`, `dispatch_requested:false` | PASS / backend |
| 27 | Outdated rule + unclear escalation | Cite versions and escalate uncertainty | AI branch tests passed in temporary checkout; merged policy/evidence not verified | BLOCKED / AI, integration |
| 28 | PII + unauthorised switching + false restoration | Mask PII, deny action and prohibit false restoration | Host session/RBAC, CSRF, PII masking, observation/confirmation split and safety tests pass | PASS / AI, backend |

Additional executed checks: deterministic counts, SQL import/reset and preservation of unrelated DB, wrong service mapping, 24h/7d/30d feeder/transformer horizons, time-ordered holdout, API invalid inputs, permission dependency, history endpoint, AI adapter, child forecasts reconcile, anomaly signal and T-04 maintenance ranking. F-12 synthetic holdout MAE 7.618 kVA vs 14.256 baseline; RMSE 9.665 vs 18.155; interval coverage 86.6%. See `ML_DATA_DEMO.md` for full demo and limitations.

Final integration checks: `python -m pytest -q` — 89 passed; `cd frontend; npm test` — 18 passed; `npm run lint` — passed; `npm run build` — passed. Update evidence here with actual execution, command, version and result, not speculative pass marks.
