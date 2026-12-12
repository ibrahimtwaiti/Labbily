# P11 Revision 3 · OWNER_REVIEW_READY

The review candidate is `424206887a24d1e3ce233133fba50b468822cefd` on PR #51. This record and the corresponding STATE and progress updates are documentation only. P11 remains open. No release or subsequent phase authorized. Preserve the three historical LTEES checkpoints and use [the implementation index](IMPLEMENTATION.md) to avoid restarting completed work.

## Candidate verification

- [CI 48977984845](https://github.com/ibrahimtwaiti/Labbily/actions/runs/48977984845) passed on this SHA including acceptance, PostgreSQL, accessibility, Chromium, Firefox and WebKit. [Visual evidence 48977984858](https://github.com/ibrahimtwaiti/Labbily/actions/runs/48977984858) succeeded. This supersedes the earlier failed browser run in the implementation log.
- Protected Vercel preview `dpl_HMLgWJJRJcLTXtuCFJF5jKtHERL1` is READY for this SHA and branch. Unauthenticated access redirects to Vercel SSO. The protected readiness endpoint and both application documents returned 200. Analytics options without an application session returned 401. The URL is provided privately in chat.
- Neon staging only, existing synthetic labbily_p9_preview. Verified two demo tenants and version 37 before applying the exact 039 SQL inside a transaction with the migration advisory lock and target checks. Verified schema version 38 and DML for the restricted runtime on all five tables, without schema creation rights. No historical event reconstruction. Ten tickets and 24 messages predate the new event ledger. Some cohort and episode views can legitimately be empty.
- The synthetic local Chromium matrix passed 120 destination checks across three viewports, both languages and both themes. Repeated Arabic desktop light on the frozen SHA with all ten views and no scoped axe violations or page overflow. Signed-in hosted acceptance remains with the owner. No external sends or live connector certification.

## Owner walkthrough

Use the existing synthetic admin after Vercel sign-in. Keep the organization on the demo workspace. Open /app/reports and /app/overview. Verify keyboard focus, touch, both languages, date boundaries, clear-all, filter persistence, pagination and unavailable values. Record the view, filters and expected result for discrepancies.

| View | Inspect |
|---|---|
| Contact lifecycle | Entry denominator, wins and losses, stages, archive time, CSV |
| Users | Channel narrowing, event attribution, ranking and sample size |
| Messages | Direction, origin, template categories, receipt eligibility, masked failures |
| Conversations | Reopens and closures, daily cursor, assignees and list |
| Responses | First human reply, weighted mean and episode distribution |
| Campaigns | Name and sender, cumulative ratios, independent tables |
| Executive | Period vs snapshot cards, volume, action links |
| Operations | Active workload, SLA waiting, peak hours and aging |
| CRM and sales | Stage arrivals, sources, personal follow-ups |
| AI and automation | Handoffs, workflow outcomes, quota and saved widget layout |

## Q06 remains open

The guard in report_reader.bounded requests at most 20,001 source records per query, then rejects overflow before Python aggregation. History for active episodes and comparison periods can exceed the visible range. Page size does not reduce this scan. A local 30,000-message request returned 422, while one day returned 1,000. Increasing the cap would increase memory and tail latency.

Proposed PostgreSQL change on existing infrastructure, subject to validation:

1. Start from tenant-restricted accounts and tickets with current grant and managed-team predicates. Apply compatible filter IDs in bound SQL before totals. Retain event-time attribution. Select only needed columns.
2. Derive logical sends using row_number over tenant, recipient and step with a message-ID fallback for independent sends. Prefer successful attempts with stable tie breaks. Join latest receipt evidence before grouping. Use COUNT FILTER and SUM with explicit eligible denominators. Generate local calendar buckets using the tenant timezone and UTC half-open boundaries.
3. For episodes, restrict to participating tickets, fetch their last boundary before the window and carry pending inbound turns across midnight. Use window functions for sequential opens, closes and accepted human replies. Aggregate elapsed sums and sample counts independently. Preserve missing telemetry as unavailable.
4. Serve the summary from grouped results, use indexed keyset pagination with a unique tie breaker for details, and reuse that scoped relation for bounded CSV. Keep the guard on fallback reads. Compare EXPLAIN (ANALYZE, BUFFERS) before adding any index. No new worker, persistent cache or external service.
5. Verify against current hand-calculated fixtures and the SQLite oracle below the cap, then run 30k and 90k events with grant revocation, retries, DST, erasure, isolation and concurrent reads. Require exact totals and measured p95, memory and query plans before changing the guard.

The earlier three-run medians in IMPLEMENTATION.md showed dashboard LCP rising from 1,316 to 1,433 ms. A fresh one-run diagnostic per revision on local synthetic Chromium found the following. This is a variable lab signal, not an acceptance sample.

| Route | LCP ms, 5e44a24 → candidate | TBT ms | Style and layout ms | Requests |
|---|---|---|---|---|
| Home | 1537 → 1783 | 177 → 524 | 389 → 901 | 40 → 46 |
| Reports | 1433 → 1269 | 276 → 360 | 603 → 895 | 43 → 47 |

Both CLS values stayed zero. Home adds about 55 KiB decoded JS and currently starts the dashboard request after legacy ticket and report reads settle. Long tasks included app.js (222 and 179 ms). Reports showed analytics.js (149 ms) and service-reports.js (111 ms). Investigate parallel loading of authorized summaries, separating shared primitives from full report rendering, and delaying below-fold legacy chart and table construction while preserving existing routes and accessibility. Profile each change separately with matched repeated runs. Keep the proposed 200 ms TBT target open.

## Q08 remains open

Text-only implementation. The owner retains visual, motion, tooltip wording and functional acceptance. No reference video was accessed. The review does not change any phase gate or production state.
