# P11 correction verification

The correction phase is active under PR #51, with C00–C04 checkpointed on the same branch. Their exact commits, runner suite counts and evidence digests are in progress.json. The original 53 requirements and 13 workpacks retain their original identifiers. The owner amendment supersedes the P11.3 approval pause. It does not waive performance, security, quality or final review.

## OWNER_REVIEW_READY · ff2ee1ad453350e38421292ee9ae6b7dfc899441

The tested application and preview share the same commit. Subsequent commits only record evidence or move the phase pointer. [Checks 49001951907](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49001951907) and [Visual evidence 49001951931](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49001951931) succeeded. Acceptance, PostgreSQL, JS/i18n, accessibility, Chromium desktop, Firefox tablet and WebKit mobile passed. The legacy visual workflow supplements the P11-specific matrix.

Local `playwright test -c playwright.qa.config.cjs p11.spec.cjs` passed 12 cases, 120 synthetic full-page checks, zero horizontal overflow and zero scoped axe violations. All ten views × desktop/tablet/mobile × AR/EN × light/dark, reduced motion, default zoom. Private screenshots and checks under qa-reports/p11, ordered capture digest from the local audit be0b3920c77d925d769fd7172b32a998219529206840332a4707d7b2eba79ba7. No baseline refresh. LTEES `20261212T174201.688066Z-P11-C06-gate` additionally verified the evidence and 43 runner tests. Each original .3–.11 report validates the exact candidate history, CI job conclusions, relevant view evidence and checkpoint continuity, reusing the integrated runs. See progress.json for the task-specific labels and digests.

Protected preview `dpl_8REX6FM6VRC5VJHSbGRYwKvAhNhP` is READY for docs/blueprint-v1.0. Anonymous requests redirect to Vercel SSO. Protected /api/health/ready and the two app documents returned 200. /api/v2/analytics/options required application sign-in (401). Read-only staging verification found two synthetic tenants, schema 38 and all five migration 039 tables with runtime DML and no public schema CREATE for that role. No reapplication. Hosted signed-in verification remains with the owner. The fixture may lack post-migration history. No live-channel or exact visual certification.

The [written register](../../PARITY-REGISTER.md) remains pending for final Q08. All reference-only gaps for its rows, including exact tooltip wording, timing and visual correspondence, are DEFERRED_FINAL_REVIEW. The technical amendment applies through .11. The checklist below covers all ten views. No P11.12 checkpoint or phase closure.

## C05 resumption · `ff2ee1ad453350e38421292ee9ae6b7dfc899441`

The current correction evidence supersedes the historical blocker below. The original checkpoints, failed measurements and private suite logs are retained. PR #51, docs/blueprint-v1.0. Changes from e30af339 are limited to dashboard.py, report_reader.py, report_metrics.py, static/analytics.js, static/dashboard.js and test_p11_reports.py.

**PostgreSQL 16** · scripts/qa/p11_scale.py, disposable loopback, connection reuse on, 20 requests per path with four concurrent clients. Exact incoming totals and local heatmap sums, one opening, one authorized account, zero reply samples. Peak client RSS 96,464 KiB.

| Events / tenants | Messages p95 ms | Operations p95 ms | Responses p95 ms |
| --- | ---: | ---: | ---: |
| 30,000 / 30 | 173.75 | 199.78 | 109.75 |
| 90,000 / 100 | 197.99 | 289.26 | 58.50 |

At 90k, warm Operations improved from 579 and Responses from 685 ms. EXPLAIN ANALYZE BUFFERS showed 117.706 ms / 2,000 blocks and 0.404 ms / 16 blocks respectively, both zero temporary writes. Operations groups local hours before weekday totals. Responses restricts tickets after logical deduplication to accepted human replies in either comparison period, retaining earlier pending clocks and intervening responders. The fixture stresses inbound bursts. It does not measure a mixed 90k reply workload. Conversations still wrote 1,416 temporary blocks. The fallback cap remains for unaggregated workloads. No new index, grant, cache, infrastructure or migration.

23 targeted Python tests and six disposable PostgreSQL cases passed, including revocation, masked export, burst parity and first versus subsequent reply clocks across both boundaries (89,880 and 240 seconds). Chromium covered six journeys, with navigation coverage during iteration and a final dashboard rerun. Exact candidate integrated evidence follows separately.

**Matched Lighthouse** · LTEES `20261212T170546.047023Z-P11-C05-gate`. Authenticated synthetic fixture, system Chromium, same simulated throttling, three runs per median, identical `taskset -c 0,1 node scripts/qa/lighthouse.mjs LABEL home reports` for archived e30af339 and two independent candidate batches. The container exposes three CPUs with a two-CPU quota. Affinity limits simultaneous threads to that quota. Container throttling still advanced 2/4/3 periods respectively. This does not establish causality or field performance.

| View | Baseline TBT / LCP ms | Candidate A | Candidate B | Requests / decoded JS KiB |
| --- | ---: | ---: | ---: | ---: |
| Overview | 263 / 1528 | 140 / 1390 | 188.702 / 1357 | 44 / 353.23 |
| Reports | 79 / 1337 | 158 / 1369 | 124.973 / 1340 | 42 / 334.63 |

All CLS zero. CSS 436.05 KiB. Reports TBT rose versus the pinned baseline but stayed below 200 in both batches. The historical 270.5 is a separate unpinned measurement. On this candidate the unpinned gate `20261212T170307.900101Z` failed with Overview 111.504/214.014 and Reports 311.569/126. Earlier iterations e0385b9, 91c3b63 and 728a211 also missed repeated limits. The Q06 pass is confined to the matched quota-controlled protocol. No Lighthouse thresholds or QA scripts changed.

At 4× CPU, long animation frame traces around Response.json completion included 64 ms script and 63 ms rendering. Reports now yield after controls and recheck route validity before body insertion. Dashboard yields once for control enhancement, keeps the stack inert and yields for input between widget groups. Tick formatting is reused. The early route loading experiment was withdrawn. No change to app.js remains.

## C05 history before resumption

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

## Historical independent C06 checks and C07 handover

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
| .11 | R32–R33 | Security checks and performance investigation above. Matched lab Q06 passed with the qualifications above. |
| .12 | R34–R35, R53 | Integrated verification evidence only. Final Q08 OPEN. |

For all ten views check keyboard focus, Escape, touch, clipped edges, date range, RTL/LTR and empty data. Reconcile with the original written parity register. Every unavailable reference-only measurement, animation timing and exact source tooltip wording is **DEFERRED_FINAL_REVIEW**. No reference footage was requested or inspected. No live provider operation or paid resource. Provider capabilities remain limited to the original written contracts and synthetic adapters.

1. Executive — compare two complete local periods, inspect samples and drill into conversations.
2. Operations — filter a team and member, inspect backlog, first response target, aging and local-hour heatmap.
3. CRM and sales — compare entry cohorts and stage reach, archive duration, sources and current tasks.
4. AI and automation — separate distinct handoffs from runs, inspect terminal outcomes, cancellations, failures and quota. Change widget order/size/visibility and restore defaults. Switch organization and verify isolation.

The older preview in P11/OWNER-REVIEW.md belongs only to 4242068. See the integrated review above for the corrected preview. No data or infrastructure change is required to roll back this code. If needed, prepare reviewed revert commits in reverse dependency order on the authorized branch, retaining migration 039, telemetry, historical progress and the correction runner. Do not restore superseded layouts by deleting facts or rewriting history.
