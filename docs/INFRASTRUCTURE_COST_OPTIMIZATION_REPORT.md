# Labbily infrastructure cost and background jobs

Audit dated 3 December 2026. Product baseline af88ab9. All proposed application and workflow changes are on infra/development-cost-control for review.

## Measured compute

The supplied invoice for 24–30 November was USD 13.77 and 127.904167 CU-hours, with database compute above 98% of cost. Neon’s branch consumption API for the UTC interval [24 November, 1 December) reported 126.867778 CU-hours for the two Labbily projects. The difference is 1.036389 CU-hours. The invoice’s attribution and time zone were unavailable, so these figures are presented with their separate sources.

| Project and branch | CU-hours | Scheduled-function invocations reported | Current compute | Idle timeout |
|---|---:|---:|---|---:|
| Labbily production | 39.4275 | 0 | Active, 0.25–1 CU | 300 s |
| Labbily production-worker | 0 in returned compute rows | 14,500 | Idle, 0.25–1 CU | 300 s |
| Labbily preview-v1 | 41.8017 | 9,797 | Active, 0.25–1 CU | 300 s |
| Historical preview branch, br-withered-shape-baczelfk | 43.3594 | 9,799 | Absent from current branch and endpoint list | unavailable |
| Separate Labbily staging | 2.2792 | 0 | Idle, 0.25–1 CU | 300 s |

The requested preview-v2-pr26 branch name is absent from current inventory. The historical branch ID above has metered activity. Its former name and endpoint mapping could not be verified. Each visible branch had exactly one observed compute. Historical endpoint-level metering was unavailable. No computes were classified as permanently unused from a single idle snapshot.

## Recurring work and changes

| Source | Before | Candidate effect |
|---|---|---|
| Neon production-worker and preview-v1 | Enabled cron every minute. The checked-in Neon function makes a bounded authenticated POST to the Vercel drain. | Same triggers and job claim semantics. An empty drain uses one cursor transaction instead of eleven. It still checks each queue, repairs applicable expired leases and performs bounded security cleanup. |
| GitHub production health and queue health | Separate 15-minute schedules offset by three minutes. Health smoke reads the database; queue health opens a read-only PG transaction. | Same 15-minute cadence and alert workflow, aligned to the same target minute to share wake windows when Actions scheduling permits. Queue aggregation restricts input to pending and dead events using the existing status-leading index. |
| Retention | Daily workflow failed at the hardcoded database check before processing. Run 46703200084 reported “Refusing retention outside the approved Labbily production source”. The script expected labbily while both production and the working backup use wasla. | Shared exact production source validator. Daily read-only report is retained. Skip the apply pass when no rows qualify. Applying deletes additionally requires explicit owner activation through the repository/environment variable. |
| Backup and recovery | Daily R2 backup with an isolated PostgreSQL restore check. | Same schedule and restore verification. Uses the shared exact-source validator. |
| Operational alerts | On scheduled-workflow failures and every six hours. | Same checks and ownership. |
| GitHub CI | Copies of the same suite on feature push and PR, including long browser jobs. | Full suite on PR and main pushes. Superseded runs for the same PR cancel automatically. PostgreSQL integration and restores stay in local service containers. |
| Vercel previews | Hosted configuration could pass an arbitrary DATABASE_URL into runtime. | Preview rejects startup/connection unless the database and role match dedicated staging. Tests cover a valid staging pooler and refusal of foreign destinations, privileged roles and host overrides. The FinOps branch has automatic Vercel preview disabled. |

The repository Vercel configuration declares no Vercel Cron. The observed recurring drain is hosted by Neon. Open ticket SSE polls only while a connected browser watches the ticket. The optional standalone worker uses a two-second idle loop where deployed. Durable due work includes delivery retries, emails, knowledge refresh, posts, deletions and workflow timers. Switching signed webhook ingestion alone to event-driven dispatch would leave delayed jobs unserved. The application continues to acknowledge signed webhooks after durable persistence. Schedule changes require evidence for every producer, due timer, recovery path and delivery SLO.

## Savings and operating decisions

The eleven-to-one empty-drain cursor change avoids ten DB transactions and writes per empty tick, about 90.9% of cursor transactions. It preserves Vercel invocation frequency. A continuously active 0.25 CU compute consumes 42 CU-hours per week, close to the measured 41.80 for preview-v1. Aligning two 15-minute jobs can bring their independent idle wake windows together. Actual effect depends on GitHub start delay and the background drain.

The delivered code has no attributable billed saving until deployed and measured. A separate scenario, if preview-v1 is confirmed unused and its minute trigger paused, would remove up to 41.80 of the supplied 127.90 CU-hours, or 32.7%. At the invoice's effective unit cost and a constant 98–100% compute share, that would lower the seven-day invoice from USD 13.77 to roughly USD 9.27–9.36. Any residual preview use, scale changes or pricing tiers reduce the accuracy of that estimate. Excluding already-absent historical branches would double-count savings.

Scale to zero with a five-minute idle timeout was already configured on the four visible computes. No cap change was made. Production already has the requested 1 CU maximum. A 0.5 CU development cap needs representative tests of cold-start delay, pool waits, inbox and SSE load, and queue backlog. Current pooled Vercel runtime remains in place with request-scoped transactions and prepared statement caching disabled. Direct endpoints remain for operator migrations and backups.

The preview-v1 trigger was left enabled because active use and downstream target ownership were not established. No production or staging infrastructure parameters changed. First measure comparable seven-day branch CU-hours, drain counts, queue lag and Vercel Active CPU after review. Cost-alert configuration requires confirmed account access and a supported notification target. No budget was installed during the audit.

## Test evidence

Local Python discovery found 253 tests. 237 passed, with 16 PostgreSQL-only cases delegated to the CI service job. Node worker, cache and SSE passed 6 of 6. The approved V1.3 main already contains a fix for the historical WebKit failure observed in runs 45739611093 and 46904500373. Those logs show a provider branding test waiting for a transient toast. The revised test uses the actual branding write and confirms persistence after refresh. The current candidate retains all browser and security test cases. See the pull request checks for the new full browser/PG runs. No synthetic provider delivery or cleanup ran on production.

A paired SQLite bench on the same host ran 60 empty ticks per version using the real queue processors. Worker-level transactions, including security cleanup but excluding per-queue checks, fell from 720 to 120. Elapsed time fell from 2,548.8 to 1,353.6 ms for this sample. The elapsed comparison includes initialization of Python imports and local SQLite activity. This measures local execution, while billable Vercel Active CPU and Neon sleep intervals require deployed telemetry.

For future protected previews, bind the branch to the existing pooled staging runtime credential, set its HTTPS origin and keep deployment protection enabled. Retention source validation must first report the due counts on main. Under this task's no-customer-deletion constraint, keep the apply variable unset. Reverting the code and workflow commits restores the previous execution paths without changing data or schema.
