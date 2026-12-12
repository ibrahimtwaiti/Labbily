# Revision 3 candidate and dependency record

Only the written scope from the approved archive is used. Per the owner's later directive, final visual verification that needs video belongs to the owner. Keep P11.3 as the first unclosed checkpoint while Q08 remains open. The following maps all 53 requirements without changing the original matrix or marking unverified gates green. Source paths are relative to the repository, and suite names below use the tests directory.

| Workpack | Requirements | Code and checks | State |
|---|---|---|---|
| P11.0 | R01 R02 R36 | INTAKE.md, PARITY-REGISTER.md, tools/ai-engineering/ltees.py | Intake only, 2a6e318 |
| P11.1 | R03 R04 R05 R06 R07 | migrations/039_report_facts.sql, labbily/report_facts.py and transactional writers, test_p11_facts, test_report_channels | Initial checkpoint 6080d98, accepted-turn correction c3e7de5 |
| P11.2 | R08 R09 R10 R37 | labbily/report_reader.py, report_metrics.py, report_api.py, test_p11_reports, READS.md | Initial checkpoint b5ea99e, additional checks below |
| P11.3 | R11 R12 R13 R38 R39 R40 R41 | labbily/static/analytics.js, analytics.css, route-loader.js, browser/analytics.spec.cjs | 5971865, Q08 open |
| P11.4 | R14 R15 R16 R42 R43 | Report.lifecycle, archive and restore in customers.js, filtered stage CSV, analytics UI | Q08 open |
| P11.5 | R17 R18 R44 | Report.activity, conversions, responder means, samples and member details | Q08 open |
| P11.6 | R19 R20 R21 R45 R46 | Report.messages, category and template snapshots, delivery_series, failure log, adapter tests | Q08 open |
| P11.7 | R22 R23 R47 | episodes, Report.activity, opening and closing buckets, conversation details | Q08 open |
| P11.8 | R24 R25 R48 R49 | report_facts.turns, first and weighted means, per-episode distribution and list | Q08 open |
| P11.9 | R26 R27 R28 R50 R51 R52 | Report.campaigns, runs, planned recipient progress, cumulative counts, independent tables | Q08 open |
| P11.10 | R29 R30 R31 | labbily/dashboard.py, static/dashboard.js, browser/dashboard.spec.cjs, test_p11_dashboard | f5b304d, verification ongoing |
| P11.11 | R32 R33 | Q03 and Q06 read checks, isolation and privacy tests, browser and performance evidence | Pending final comparison |
| P11.12 | R34 R35 R53 | qa/p11.spec.cjs, existing acceptance, browser and accessibility suites, owner review | Pending Q07 and Q08 |

## Metric reconciliation

Metric version 1 uses observation time and event ownership. See FACTS.md and READS.md. The bilingual help entries in analytics.js explain the adopted definitions. They are independent copy based on text, with no claimed verbatim transcription. Counts shown during partial history cover observed records only. Unsupported receipt rates and missing duration samples have no numeric value. No provider-completeness promise or fixed receipt cutoff is inferred. Historical account labels can change. Context linking a response to a campaign requires an explicit same-ticket reference. An unlinked general reply is excluded. The progress fraction uses processed recipients including skips over the whole planned audience and is withheld for limited teams. Body and phone previews remain masked. Dashboards and report endpoints do not reuse private results across server requests. Member grants lack an independently verifiable invalidation revision.

| Overview IDs | Source and interpretation |
|---|---|
| M01 M03 M07 M08 | Distinct service_tickets created, first observed closure per ticket in range, daily local counts, channel label. The conversation report separately counts reopen episodes. |
| M02 M09 M10 M11 M12 | Current actionable tickets, unassigned, business-hour overdue first response, current assignment, incoming hour by weekday. Age runs from ticket creation. No inferred presence. |
| M04 M05 | Creation cohort median first human response, ratings 4 or 5 out of recorded scores. Separate sample counts. The Responses report measures means of completed replies. |
| M06 M16 M17 M18 M19 | agent_runs by distinct ticket and explicit handover, published ai_agents, active workspace_flows, terminal workflow_runs by finish time, monthly agent usage and limit. Containment unavailable without a proven resolution cohort. Legacy executions without finish time stay in the existing service report. |
| M13 M14 M15 | Contacts observed at stages, same-window entry conversion, sources and current open tasks of this member. No fixed-window maturity inference. |
| M20 | Only complete adjacent periods with at least 20 tickets each, nonzero baseline, absolute volume change at least 20 percent. No inference calls. |

Keep old service, CRM and Messenger panels and their independent filters available below the default report. Existing overview service tiles retain their labeled rolling period. Dashboard membership preferences are allowlisted, versioned and scoped per tenant and user. Calendar filters apply to flows, with queue, personal tasks and plan usage explicitly presented separately. Source and sender query values never select tenant scope. Campaign free text stays out of links. CSV and table requests reauthorize on each call. Date and account filters are carried to compatible drilldowns. A current team or assignee filter is not interchangeable with historical actor attribution.

## Review and rollback

No new runtime dependency, cron, provider access, paid service or deployment. Use disposable data only. Roll back code with a reviewed forward corrective commit on the authorized branch. Retain additive schema and telemetry. Never drop observations or rewrite git history. Production migration, release, main merge, P12 and final parity acceptance remain outside this change.

## Local candidate evidence

On 12 December 2026, the verified-link and layout candidate 458a237 passed 37 tests across test_service_completion, test_p11_reports, test_report_channels, test_p11_dashboard, test_p11_facts and test_openapi_contract. Seven report cases also passed on individual fresh PostgreSQL 16 databases. Four Chromium journeys passed across tests/browser/analytics.spec.cjs and dashboard.spec.cjs. Earlier isolation checks covered 8 existing service and route lifecycle journeys and 12 existing report accessibility combinations. Run the checks on the merge candidate again if code changes. Full-page synthetic captures and axe output are private under qa-reports/p11 with tests/qa/p11.spec.cjs. Do not refresh approved baselines.

Lighthouse on equivalent local synthetic sign-ins, three runs per screen using scripts/qa/lighthouse.mjs and system Chromium. Compare the archived 5e44a24 application and the linked-account correction candidate. An intermediate run found home CLS 0.343. The resulting change reserves initial dashboard space. A separate intermediate run overlapping another test job was excluded. Below are isolated medians from p11-before and p11-verified.

| Screen | LCP ms before → after | CLS | TBT ms before → after | Requests | Performance score |
|---|---|---|---|---|---|
| Home | 1316 → 1433 | 0 → 0 | 316 → 207 | 40 → 46 | 81 → 87 |
| Reports | 1371 → 1230 | 0 → 0 | 218 → 217 | 43 → 47 | 87 → 89 |

New scripts total about 20 KB gzip and the stylesheet about 3 KB gzip. The lab TBT values remain above the proposed 200 ms target. One new filtered summary per view coexists with existing shell and legacy data requests. The idle test counts analytics calls only. The 20,000-observation guard rejects oversized reads and is a scale limitation, especially for dense long windows. No claim of production throughput, cost savings, provider certification, population-scale validation or complete visual parity follows from these checks. Keep Q06 scale validation and owner review open.

## Validation follow-up at 1ba0aac

The LTEES run P11-integrated-core passed 46 checks. Fifteen isolated PostgreSQL cases passed (7 reports, 3 dashboards, 5 facts). The expanded local Chromium matrix passed 12 combinations covering all ten destinations with 120 axe scans and 132 synthetic captures including calendars. No page overflow or axe violations in scoped components. A separate 3,000 inbound sample over 30 local dates on loopback PostgreSQL measured 50 repeated requests per view, with p95 between 20.49 and 248.25 ms. Fresh connections with 30 then 100 synthetic tenants retained identical scoped message and peak counts. A 30,000-message request hit the range guard, and a one-day query returned the expected 1,000. The guard remains a limitation.

PR #51 run 48974711780 passed acceptance, PostgreSQL and accessibility. The browser jobs detected tinted navigation links in both themes and a WebKit scroll failure leaving a tall report. An independent Chromium reproduction showed the general navigation link using the chart blue. Restore central action and focus tokens on controls, retaining semantic chart colors. Reset the scroll position synchronously on route change before the new skeleton shrinks the page, preserving the workspace's smooth in-page behavior. The unchanged monochrome and scroll checks passed locally with the route lifecycle suite (7 tests). Recheck the final browser jobs before acceptance. Visual evidence run 48974711770 only concerns the earlier SHA.
