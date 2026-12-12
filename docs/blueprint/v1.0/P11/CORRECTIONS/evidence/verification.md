# P11 correction verification

The correction phase is active under PR #51, with C00–C04 checkpointed on the same branch. Their exact commits, runner suite counts and evidence digests are in progress.json. The original 53 requirements and 13 workpacks retain their original identifiers. The owner amendment supersedes the P11.3 approval pause. It does not waive performance, security, quality or final review.

## C05

Tested application tree at `53abb907bc39ddab8fca60c960193114c5bd747d`. LTEES reports `20261212T145848.073361Z-P11-C05-targeted` and `20261212T150031.221390Z-P11-C05-measurements` are private. Successful execution of the measurement commands is distinct from budget acceptance.

- No schema changes. PostgreSQL filters by tenant, authorized account and ticket scope before grouping. Explicit user and source constraints are bound. Eligible delivery denominators include supported finished attempts only. A window chooses the logical winner by recipient and step, preferring success then attempt, retaining the earlier event on ties. Receipt qualification and weighted sums use the same Python definitions as SQLite.
- Activity uses the full pertinent history, including pre-window episode and pending clocks. Openings precede incoming messages at the same instant. Acceptances and closures follow those incoming messages. Each uninterrupted inbound run contributes its first clock and full count. All outbound rows remain for qualification of overtaken sends. A separate local-time aggregate returns at most 168 heatmap buckets.
- Default failure details seek on descending event time and ID, resolving numbered jumps inside the authorized relation. Other sorts use allowlisted display keys with stable tie breakers. CSV export requires the existing grant, masking, injection defenses, audit, and at most 5,000 rows. No SQL client identifier or unscoped cache. SQLite and unconverted paths still fail closed at 20,001 rows. High cardinality of campaigns, distinct activity bursts/outbounds, tickets, CRM events or grouping keys can still require a shorter range. No truncation or cap increase.
- Local isolated development checks used 29 Python tests including membership switching, revoked grants, scope, erasure, DST, retries and masked CSV, 27 Node tests, i18n, 6 Chromium journeys. Disposable loopback PostgreSQL with separate cases passed all 8 report, 5 fact and 3 dashboard cases. The burst test compares metrics, groups, series, tables, coverage and sorted pages against the unaggregated implementation. Broader mixed traffic and long histories remain scale risks.

### Measurement

`PYTHONPATH=.:tests python scripts/qa/p11_scale.py` on a fresh initialized loopback PostgreSQL fixture. Development, local-only, no connection reuse. The disposable URL and test URL match, with no unpooled override. Synthetic tenant A has one conversation with incoming traffic and no replies. Background tenants are isolated. Four concurrent readers, 20 requests per endpoint, nearest-rank p95 in ms. RSS is the client/test process high water, excluding the DB server.

| Organizations | Target / days | Messages | Operations | Responses | Peak KiB |
|---|---|---:|---:|---:|---:|
| 30 | 30,000 / 30 | 151.20 | 211.63 | 340.45 | 110548 |
| 100 | 90,000 / 90 | 232.65 | 494.25 | 780.55 | 111700 |

Both message totals and heatmap sums matched exactly. The fixture asserted one opening, no reply samples and a single visible account. Concurrent response p95 at 90k exceeds the proposed warm target of 500 ms. This is a connection-reuse-off measurement. Do not extrapolate to hosted throughput. EXPLAIN ANALYZE BUFFERS plans are private in qa-reports/pg-scale. At 90k, messages/operations/responses SQL measured 65/193/224 ms with 2022/2003/2024 shared block hits and 0/200/1416 temporary blocks written. The first design ranked all incoming observations and performed several extra sorts. Its response query took 1,235 ms on a 90k/30-day fixture. The revised plan ranks outgoing attempts only and uses one ordered pass over inbound boundaries. No index, paid service or background worker was added.

### Lighthouse

Authenticated synthetic desktop Chromium, Lighthouse simulated throttling, 1440×1000, three-run medians on the same machine. Baseline b4fd601 and candidate 53abb90. No visual snapshot update.

| View | LCP ms | TBT ms | CLS | Requests | Decoded JS KiB |
|---|---|---|---|---|---|
| Overview | 1531 → 1487 | 224.5 → 307.4 | 0 → 0 | 46 → 44 | 346.65 → 352.50 |
| Reports | 1285 → 1304 | 233.5 → 335 | 0 → 0 | 47 → 41 | 345.54 → 333.89 |

The TBT budget is 200 ms. Earlier diagnostics varied materially between runs. Fewer requests and lazy chart tables do not prove budget compliance.

### Exact review tree

`45d8e39df09764013de2df446452d38c584aea9d` has byte-identical application, schema, QA matrix and performance scripts to 53abb90. Only two browser tests changed. The earlier [run](https://github.com/ibrahimtwaiti/Labbily/actions/runs/48988748270) expected a removed Messenger panel, attempted a mouse wheel on mobile WebKit and had one unrelated synthetic server startup timeout. The fresh workspace now checks the retained authorized API, empty account scope and absence of the old panel. The edge test asserts actual scroll displacement. The public test and its timeouts are unchanged. Three local Chromium regressions passed (`20261212T153305.219458Z-P11-C06-regression`).

LTEES `20261212T153431.790354Z-P11-C05-gate` on 45d8e39 **failed** its performance assertion. The same three-run Lighthouse commands were applied in reverse order to check variance, with no concurrent local benchmark. Overview LCP 1328 → 1349 ms, TBT 265.5 → 179.5 ms. Reports LCP 1249 → 1242 ms, TBT 218.5 → 270.5 ms. Both CLS values remained zero. Reports exceeded the target on both measured pairs. The variation on Overview does not establish a repeatable pass. A discarded local experiment replacing the workspace-wide public selector did not reliably reduce blocking. Separate Chromium long-animation-frame diagnostics under 4× CPU throttling associated the longest frames with JSON completion and rendering, without measurable forced layout in those scripts. Next isolate report body paint, shared shell mutations and style recalculation before any wider stylesheet refactor.

With DB connection reuse enabled on a new isolated database, p95 at 30k for messages/operations/responses was 190/171/260 ms. At 90k it was 192/579/685 ms. Peak test process RSS was 95,312 KiB. Further work should focus on the two slow queries, including window sort spills and reducing pre-window scans while preserving pending-turn and grant checks. No acceptance target was changed.

[Labbily checks 48992168030](https://github.com/ibrahimtwaiti/Labbily/actions/runs/48992168030) and [Visual evidence 48992168024](https://github.com/ibrahimtwaiti/Labbily/actions/runs/48992168024) both succeeded on 45d8e39. This includes full Python discovery, PostgreSQL, JS and i18n, accessibility, Chromium desktop, Firefox tablet and WebKit mobile. The local runner suite passed 43 tests and independently validated 3 original and 5 correction checkpoints. CI success does not override the separate failed C-Q06 report.

## Independent C06 checks and C07 handover

Decision under the owner amendment — the performance failure blocks C05 acceptance and all dependent completion events. Independent integration testing, evidence mapping and handover are safe on the frozen tree. No pointer change, label substitution or premature C06/C07 checkpoint. Reuse unchanged test evidence where LTEES permits. The successful local measurements command checks suite execution only.

On 53abb90, Playwright QA ran 12 Chromium projects/cases, generating 120 view checks. All ten destinations × Arabic and English × light and dark × desktop, tablet and mobile at default zoom. Zero horizontal overflow and zero axe violations in the scoped analytics roots. Synthetic full pages, calendar and check JSON stay private under `qa-reports/p11/`. These are automated checks and sample inspections. The owner evaluates visual fidelity. No snapshot baseline replacement.

### Review matrix

| P11 | Requirements | Evidence and remaining decision |
|---|---|---|
| .0–.2 | R01–R10, R36–R37 | Preserve historical SHA and gate records in P11/progress.json. Earlier guard measurements are historical. |
| .3 | R11–R13, R38–R41 | C01–C03 and analytics.spec cover shell, dates, filters, table settings, chart controls and help. |
| .4 | R14–R16, R42–R43 | Lifecycle tests cover entry cohort, archive, CSV and scope. Check one won and one lost out of four. |
| .5 | R17–R18, R44 | Check assignee and human reply samples and ordering against users and response detail. |
| .6 | R19–R21, R45–R46 | Delivery and retries, channel eligibility, templates, failure pagination and masked CSV. |
| .7 | R22–R23, R47 | Match open/reopen and close counts to scoped episodes, check deep links. |
| .8 | R24–R25, R48–R49 | Check first versus mean, consecutive inbound clocks and distributions, unavailable samples. |
| .9 | R26–R28, R50–R52 | Check campaign name and sender, daily/cumulative receipts, both recipient and campaign pagers. |
| .10 | R29–R31 | C04. Verify all four dashboards and preference persistence below. |
| .11 | R32–R33 | Security checks and performance investigation above. Q06 OPEN. |
| .12 | R34–R35, R53 | Integrated verification evidence only. Final Q08 OPEN. |

For all ten views check keyboard focus, Escape, touch, clipped edges, date range, RTL/LTR and empty data. Reconcile with the original written parity register. Every unavailable reference-only measurement, animation timing and exact source tooltip wording is **DEFERRED_FINAL_REVIEW**. No reference footage was requested or inspected. No live provider operation or paid resource. Provider capabilities remain limited to the original written contracts and synthetic adapters.

1. Executive — compare two complete local periods, inspect samples and drill into conversations.
2. Operations — filter a team and member, inspect backlog, first response target, aging and local-hour heatmap.
3. CRM and sales — compare entry cohorts and stage reach, archive duration, sources and current tasks.
4. AI and automation — separate distinct handoffs from runs, inspect terminal outcomes, cancellations, failures and quota. Change widget order/size/visibility and restore defaults. Switch organization and verify isolation.

The protected deployment recorded in P11/OWNER-REVIEW.md belongs only to 4242068. There is no corrected review preview. C-Q06 still blocks delivery. No data or infrastructure change is required to roll back this code. If needed, prepare reviewed revert commits in reverse dependency order on the authorized branch, retaining migration 039, telemetry, historical progress and the correction runner. Do not restore superseded layouts by deleting facts or rewriting history.
