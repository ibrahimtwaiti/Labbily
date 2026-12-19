# E-Q11 · A31–A33

Use the P12.1 fixed protocol, local fixture and two-CPU affinity. Run taskset -c 0,1 python scripts/qa/p12_budget.py with a new label, LABBILY_LOCAL_ONLY=1 and the same PW_CHROMIUM_PATH. For matched extra probes run current scripts/qa/p12_resources.cjs with cwd at each source tree (read-only git archive of 4cff792 with labbily, migrations, scripts/browser_server.py for the control). The same Chromium, quota, CPU model and versions survived the session interruption, but background scheduling can vary. The initial control archive without migrations failed before measurement and was corrected.

## Cold resource ledger

Eight signed-in English opens in isolated contexts. Provider records, project screens and activity moved from the eager shell to authorized route chunks. Member and legacy conversation renderers moved to their existing chunks. Up to one additional hashed request on first use of projects, activity and provider records. This trades one request on those less common screens for smaller first opens elsewhere. No new framework, monitoring or cache of private data. The i18n scan follows all moved functions.

| Screen | JS bytes removed | CSS bytes removed | gzip bytes removed |
|---|---:|---:|---:|
| Overview | 15221 | 9760 | 6570 |
| Inbox | 11064 | 9865 | 5409 |
| Contacts | 15375 | 9865 | 6634 |
| Tasks | 15469 | 9865 | 6667 |
| Campaigns | 15451 | 9865 | 6637 |
| Reports | 15221 | 9760 | 6570 |
| Channels | 14137 | 9865 | 6224 |
| Settings | 10181 | 9865 | 4830 |

Summed independent level-9 gzip streams 1,660,003 → 1,610,462 bytes. At 1,000 uncached starts evenly distributed this implies 6.19 MB less compressed content, excluding headers, redirects and caching. No hosted savings claim. The six P12.1 HTTP profiles had unchanged API counts, connections and SQL totals. Chromium Performance medians across eight pages in ms, task 293.5 → 282.4, layout 22.9 → 18.1, style 41.2 → 39.1. No long-task entries observed in that sample. Uncollected heap median rose 3,001,102 → 3,190,102 bytes. A separate forced-GC check after timing showed less than 7 KB absolute change on every route. Single opens cannot rule out long-session leaks.

Initial warm medians in baseline order (Overview, Inbox, Contacts, Tasks, Campaigns, Reports, Channels, Settings) 155/135/82/148/87/136/256/88 → 157/138/83/162/98/148/268/92 ms. Matched repeat after reconnection, control 155/136/81/153/92/136/264/82 → 158/136/78/156/98/149/272/89. Click readiness includes automation and frames. Zero measured layout shift in initial rounds. No claim of faster navigation.

Lighthouse medians, two batches of three. Overview LCP 1223/1221 → 1303/1229 ms and TBT 10/15 → 44/0 ms. Reports LCP 1070/1071 → 1058/1068 ms and TBT 0 in all four batches. CLS zero, total requests 44 → 43 and 42 → 41 respectively. See frozen report for independent confirmation.

## Server and test infrastructure

Empty SQLite tick last sample 21 → 20 connections and 39 → 32 non-control statements. Three matched runs of 20 warm observations had median-of-medians CPU 20.001 → 19.691 ms, wall 20.455 → 20.235 ms. At 1,000 consecutive empty ticks inside cleanup windows the statement delta implies 7,000 fewer statements and 1,000 fewer opens. No extrapolation to infrequent cleanup or production. Tail variance and the stale recovery wall-time tradeoff remain in queues.md. realtime.md records eliminated duplicate snapshot reads. No new idle polling. Uvicorn's replayed SIGTERM was bypassing TemporaryDirectory cleanup. Verified 2,018,721,792 bytes of completed synthetic DB files removed locally. The shutdown test now checks that an isolated fixture leaves no database.

Follow-up using LTEES_ROUTE_TRACE=1 and node tools/ai-engineering/route_latency.cjs --rounds 41 overview reports on both revisions. Forty warm alternating observations per route. Overview and Reports click-to-ready medians were unchanged at 154 and 147 ms. Reports click event through two post-ready frames 137.6 → 137.8 ms median, 150.1 → 140.7 ms p95, three API requests with summed durations 82.4 → 83.6 ms median. Main task 60.8 → 59.2, style 26.3 → 24.3, layout 5.2 → 5.0 ms. Overview event through frames p95 141.2 → 149.9 ms. Timings overlap and include browser scheduling. The additional instrumented route pair did not reproduce the earlier Reports difference or identify additional server work. Treat ±one 60Hz frame in the small whole-loop sample as uncertainty, without changing acceptance thresholds. This is an interaction proxy only.
