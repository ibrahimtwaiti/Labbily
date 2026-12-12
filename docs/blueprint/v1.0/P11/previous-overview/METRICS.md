# Metric dictionary and data contract
Validate names and data source mapping at P11.0. All metrics scoped to authenticated access, filter semantics, timezone and as_of. Use UTC instants and half-open [from,to) from local calendar boundaries; compare preceding equal number of local calendar days, respecting DST. Today as-of comparisons must use equivalent elapsed time or clearly label partial. Snapshot metrics use now/as_of and only applicable filters, never presented as historical unless reconstructible. De-duplicate by stable entity/event ID. Percentage delta = (current-prior)/abs(prior)*100 only when prior nonzero; otherwise show no comparable baseline. Percent rates compare percentage points. Lower response times favorable; show direction explicitly; volume increase not inherently favorable. Null means unknown/unavailable, distinct from measured zero. Return denominators, units, sample count, freshness, and reason codes. Do not invent historical events.

| ID | Metric | Definition / limitations |
|---|---|---|
| M01 | New conversations | Distinct tickets created within window; do not count messages or reopens as new. |
| M02 | Active / pending | Current distinct tickets by canonical actionable status; inventory exact state mapping; pending and active may be subsets, not additive. |
| M03 | Resolutions | Distinct tickets with valid closure event in window (once per window); reopen treatment explicit. If only latest closure recorded label limitation. |
| M04 | First human response | Median (p50) elapsed from first eligible inbound to first actual human public reply; exclude notes, bots, drafts, unreplied; disclose sample and separately show backlog; p90 optional. Do not silently label mean as median. |
| M05 | CSAT | Positive valid responses / valid scored responses within window according to existing rating scale; document threshold/dedup; show count; if no rating feature, unavailable. |
| M06 | AI containment | Eligible AI-handled conversation cohorts resolved without human handoff or subsequent human response within defined observation window / eligible AI-handled closed cohorts. Document window, attribution and maturity; otherwise unavailable. |
| M07 | Conversation trend | M01 and M03 per bucket in selected timezone, independent measures; fill missing bucket zero only when completeness confirmed. |
| M08 | Channel mix | M01 grouped by canonical channel including unknown; sums to M01; historical attribution only where recorded. |
| M09 | Unassigned / awaiting | Current permitted actionable tickets with null assignee / canonical waiting-for-agent state. Do not infer from unread alone. |
| M10 | SLA breach / aging | Current eligible tickets past configured first response or resolution deadline; each category separate, no invented target; respect business hours if supported. Show aging buckets from defined queue timestamp. |
| M11 | Team | Resolutions and response attribution to responsible actual agent/event if available; active assignment snapshot, presence only from actual source, no inferred online status. Same M04/M05 semantics; disclose attribution limitations. |
| M12 | Peak heatmap | Inbound message counts by local weekday/hour, normalize per observed occurrence if comparing intensity; clearly state counts or rate, handle DST/missing hours. |
| M13 | Leads / stages | Newly created eligible lead/contact count and current distinct contacts per configured stage; label snapshots separately. |
| M14 | Cohort conversion | Cohort created in period that reaches configured conversion stage within fixed follow-up window / eligible mature cohort; only valid transition history, do not treat current stock as a funnel. Show maturity/denominator. If unavailable show stage distribution instead. |
| M15 | Follow-ups | Current scoped tasks due/overdue from canonical task states and due timestamps; exclude closed/canceled. |
| M16 | AI handoff | Distinct eligible AI-handled cohorts with recorded human handoff / eligible handled cohorts; not inferred from staff assignment alone. |
| M17 | Active agents / workflows | Current enabled/published entities from canonical statuses and entitlement, not executions. |
| M18 | Workflow success | Successful terminal logical runs / eligible terminal logical runs (success+failure, cancellation separate); dedupe retries, exclude in-progress; period by terminal time. |
| M19 | Usage / quota | Existing authoritative usage counters and plan limits, billing period distinct from analytics window; unlimited/unknown explicitly represented. |
| M20 | Insight rules | Derived from comparable M-series, minimum samples and configured thresholds; sample default >=20 eligible events each comparison period, threshold >=20% relative change as proposed calibration, require nonzero baseline, suppress weak or unavailable evidence. Priority, measured value, comparator, timeframe, action link, no unsupported causal inference. |

## Inventory output
For every M ID record source table/service/field/event, current availability, exact definition adopted, permission, attribution limitations, filters supported, index/plan evidence, tests and owner-approved deferral if needed. Reuse report calculations, or reconcile intentional definition differences and version them. Use synthetic hand-calculated fixtures including duplicates, late events, deleted contacts, reopens, timezones, missing values, zero-denominator, two tenants and restricted channel grants.
