# P12.4 | A13–A15 | local queue review

At 7521b8b the first four claims under a 12:2 same-age backlog were all tenant A. An expired sender could overwrite manual acceptance. A recovery sweep processed 101 rows in one transaction. The revised worker rotates due tenants via a durable integer and retains per-tenant created-at/id priority. This is best effort during changing membership and overlapping workers, not strict global ordering. Claims use PostgreSQL skip-locked or SQLite immediate transactions. A state/time/attempt fence protects completion, including downstream workflow, account and message updates. Recheck grants before dispatch. Redrive is a single dead-state conditional write scoped to a settings admin. Never retry an ambiguous send.

| Family | Claim and recovery ownership |
|---|---|
| workflows | flow_runtime locks run, ticket and version before advancing, dispatch waits for confirmation |
| graphs | graph_runtime step lease and fence, retry and stable effect intent |
| agents | agent_jobs running timestamp, stale recovery and outcome review |
| knowledge | agent_retrieval locked document selection |
| inbound | service transactional event, unique semantic key, delayed failure and dead state |
| outbound | service outbox idempotency key, bounded claim recovery and reconciliation |
| media | service_media transactional pending job with due time |
| uploads | service_media sweep of at most 20 stale objects |
| legacy | worker webhook transaction, skip locked, retry/dead and provider ID deduplication |
| email | email_verification expiry, supersession, interrupted claim retry |
| deletions | privacy locked deletion and erasure ledger |
| leads | meta_data stale processing recovery and authorized retry |
| page_posts | page_posts stale sending becomes unknown |
| webhooks | developer pending/sending claim and bounded retries |
| campaigns | campaign_delivery locked due recipients and unique step attempts |
| tasks | task_engine batch of 50 reminders, overdue notices and recurrence |
| calendar | google_calendar locked job and idempotent export |

Only the audited gaps above and tick maintenance changed. Other families retain their own semantics. The rotating tick keeps the existing deployment cadence. An event-only wakeup would need a durable recovery trigger for lost wakeups, expired leases and delayed jobs. No new scheduler. Deadlines bound the start of work, not the duration of in-flight I/O.

## Experiments

Run test_queue_safety and the PostgreSQL worker, graph and campaign concurrency cases. Use the isolated P12.1 setup and a fresh database per fixed-ID case. Tests cover process exit after commit, forced expiry, duplicate, delayed, revoked and out-of-order results, stale manual resolution, poison redrive, interrupted maintenance and draining. PostgreSQL initially rescanned a locking IN subquery (nested loop semi join), changing all 101 expired claims despite LIMIT 50. Materializing the locked set once gave 50, 50, 1 on both engines. Recovery leaves unknown messages for explicit review.

Reused the inventory probe on two CPUs. Empty warm tick last sample fell from 21 to 20 SQLite connections and 39 to 32 non-control statements (including WITH). Median 18.59 → 18.66 ms, p95 32.75 → 22.81 ms, first 410 → 455 ms. Expiry checks still apply on access. Physical cleanup shares the cursor transaction at most once per minute, 500 per category. No optimization claim for infrequent ticks.

Three SQLite comparisons using QueueSafety.seed_jobs and sqlite3 trace callbacks on both versions. 101 stale jobs fell from 107 to 18 traced statements including transaction control, median total 1.96 → 5.33 ms due to three separate transactions. Then 50 mocked accepts gave median 266 → 320 per second, 48th dispatch age 179 → 147 ms from drain start. Earlier sample favored the old code, so throughput improvement is inconclusive. Fairness costs an extra cursor update per claim and ranking due tenants. No external delivery evidence. A discarded harness attempt patched a copied namespace instead of the candidate function's globals and could enter the HTTP path with synthetic inputs. No real credentials, recipient or delivery confirmed. Repeated with a fail-closed HTTP stub and nonlocal Python socket guard.

Rollback via revert after draining or reconciling in-flight work. Keep unknown outcomes, grants and the completion fence. Extra cursor names are ignored by earlier code. No data migration.
