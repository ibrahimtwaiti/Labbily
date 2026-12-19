# P12.1 | A04–A06 | local baseline

Measured at 4cff792848b76ca3dde8a0cd6325c5542f06066a with no application or fixture diff from 9c76f834fbb6a587fa79eb4f4bc7f0cc8b9fb745. Inventory tool added during measurement. See [decisions and targets](../decisions/ADR-001-boundaries.md). Linux x86_64 EPYC 9V45, CPUs 0–2 available, quota 2, memory limit 8 GiB. Python 3.12.14, Node 24.22.3, system Chromium 156.0.8078.79, Playwright 1.56.1, Lighthouse 13.7.0, PostgreSQL 17.12 local defaults. Local-only, synthetic data. Browser, inventory and load clients pinned with taskset -c 0,1, database on default affinity. No hosted measurements. P11 lab values and prior production scheduler failures remain historical.

## Reproduce

Use the CI dependencies, LABBILY_LOCAL_ONLY=1, PYTHONPATH=. and PW_CHROMIUM_PATH=/usr/bin/chromium. Run these sequentially. Keep raw JSON under ignored qa-reports.

- python tools/ai-engineering/arch_metrics.py and python -m scripts.qa.p12_inventory
- node tools/ai-engineering/request_profile_drive.cjs home inbox contacts tasks reports settings
- node tools/ai-engineering/route_latency.cjs --rounds 20
- node scripts/qa/lighthouse.mjs p12-base-1 home reports and repeat with label p12-base-2
- PostgreSQL only on 127.0.0.1 port 55436. Use a fresh case_ database, development environment, matching DATABASE_URL and LABBILY_TEST_DATABASE_URL, no unpooled override, LABBILY_DB_REUSE=1. Run python -m labbily.cli init then PYTHONPATH=.:tests python scripts/qa/p11_scale.py.

## Measurements and ownership

The AST map includes 70 modules, 469 distinct relative dependencies per importer summed across modules, 400 literal method/path keys, 361 with explicit Depends defaults, 59 dict-annotated inputs and 392 transaction calls in handlers. Static indicators include local imports and exclude indirect dependencies. They do not establish effective permissions. main.protect checks origin/content type, bounds bodies after reading them and supplies request IDs. Session identity and membership feed service_api.get and access_policy. Report API → Snapshot → report_metrics → safe_cell for exports. db.transaction owns per-thread reuse and rollback. No pool or framework replacement justified.

| Open | English API / SQLite connections / statements | Arabic warm click median ms |
|---|---|---|
| Overview | 6 / 10 / 55 | 155 |
| Inbox | 10 / 18 / 76 | 135 |
| Contacts | 7 / 12 / 52 | 82 |
| Tasks | 7 / 12 / 51 | 148 |
| Reports | 6 / 10 / 48 | 136 |
| Settings | 5 / 8 / 35 | 88 |

Single signed-in opens, independent Arabic 1440px navigation, 19 warm rounds after first, max layout shift zero. Campaigns and Channels warm medians 87 and 256 ms. Do not infer query latency or redundant work solely from totals. Lighthouse desktop medians for Overview LCP 1223.136/1220.638 ms, TBT 10/15 ms, Reports LCP 1069.977/1071.234 ms, TBT 0/0 ms. Both CLS zero, CSS 436.86 KiB decoded and JS 353.228/334.629 KiB respectively. Shell static gzip estimate 81,728 CSS and 86,333 JS bytes. The loader orders route scripts but index.html loads studio, marketing and workspace sheets together. Existing analytics CSS loads separately. Estimated 3,305 rules, 4,075 selectors, 57 native select occurrences. This is a structural audit. Visual judgments require the pilot matrix.

Four concurrent readers, 20 samples/path after warmup. Incoming-only p95 in ms for Messages, Operations, Responses at 30k/30 orgs was 46.56, 43.36, 20.24 and at 90k/100 was 66.95, 105.91, 25.86. Client peak 92,352 KiB. Exact inbound and heatmap totals, one opening and visible account, no reply samples. Conversations EXPLAIN ANALYZE at 30k took 29.038 ms with no spill, 90k took 142.722 ms and wrote 1,415 temporary blocks. These are plan times, not request p95. Mixed workloads remain a separate test.

## Ranked gaps

| Severity and owner | Evidence and impact | Change and proof |
|---|---|---|
| High · API, P12.2 | service_api settings and ticket handlers mix ad hoc body validation, SQL and policy, complicating grant checks | Extract cohesive validation and persistence, test malformed values, session/tenant switches, revoked grants, contract and exports |
| High · data, P12.3 | activity_messages sorts every inbound timestamp even for a single burst, 1,415-block spill, 20k fallback | Preserve pending history and limits, measure mixed plans, oracle, retry and CSV parity |
| High · jobs, P12.4 | jobs.tick rotates 17 families. Empty tick last sample 21 SQLite connections, 22 SELECT, 7 DELETE, 10 UPDATE, 1 INSERT. First 409.68 ms including imports, warm median 18.59/p95 32.75 ms. send_outbox loops over stale claims | Bound cleanup and recovery. Keep cursor, SKIP LOCKED and unknown outcome protection. Test overlap, fairness, crash and idle costs |
| High · adapters, P12.5 | service.py has finite timeouts, ambiguous-send protection, account-level recovery needs proof | Mock outages, retry boundaries and half-open probes with tenant separation |
| Medium · realtime, P12.6 | service.js owns EventSource, ticket_stream reauthorizes five samples at 3 s intervals, possible visibility delay | Time reconnect, snapshot and idle costs. Preserve revocation checks, drafts and ordering |
| Medium · UI, P12.7–10 | global CSS, 263 innerHTML sites, Channels slower than other navigation | Pilot component anatomy and conditional assets. Verify keyboard, AR/EN, themes, four widths and P11 corrections |
| High · operations, P12.11–13 | per-request Server-Timing exists, recovery and load limits unverified | Redacted metrics, isolated restore and integrated gates. Keep release approvals separate |
