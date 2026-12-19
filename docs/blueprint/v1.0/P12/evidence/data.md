# P12.3 | A10–A12 | PostgreSQL activity reports

Compare 43fc875905a3f6c15c42b510c2f53e8b0ff0160a with the P12.3 gate revision in progress.json. Same environment and protocol as [baseline](baseline.md). Run PYTHONPATH=.:tests taskset -c 0,1 python scripts/qa/p12_scale.py once per initialized, empty case_p12_* database. For the baseline use this same harness on the prior application. The 30/100 organizations include one idle control and one heavy tenant with 100 tickets. Every burst has nine inbound messages and one delivered outbound, every seventh responder is automated, 80% of turns on 20 tickets. 384k total messages at the higher volume. First request then EXPLAIN ANALYZE BUFFERS then 20 warm HTTP calls per path with four readers. Samples are local, descriptive and include client overhead.

| Heavy tenant | Warm median / p95 ms before | After | Plan ms before → after | Temporary blocks written before → after |
|---|---|---|---|---|
| 30k Messages | 69.81 / 129.29 | 51.26 / 80.30 | 28.01 → 28.68 | 0 → 0 |
| 30k Responses | 156.16 / 249.47 | 158.47 / 260.17 | 71.40 → 64.13 | 0 → 0 |
| 30k Conversations | 139.05 / 247.96 | 135.11 / 172.35 | 67.46 → 46.97 | 0 → 0 |
| 90k Messages | 152.98 / 264.12 | 152.14 / 247.82 | 92.36 → 92.44 | 0 → 0 |
| 90k Responses | 491.49 / 641.32 | 384.15 / 459.98 | 200.36 → 98.51 | 415 → 0 |
| 90k Conversations | 387.80 / 616.88 | 321.91 / 407.08 | 178.02 → 87.61 | 415 → 0 |

At 90k the new Responses sample ranged from 173.89 to 530.33 ms, Conversations 122.4 to 412.33 ms. Client peak RSS 140,676 → 141,712 KiB. No claim of memory savings. Small Responses p95 rose about 11 ms despite a faster plan. Messages is an unchanged control. Incoming-only P11 rerun at 90k reduced Conversations plan time from 142.72 to 52.47 ms, temporary writes from 1,415 to 641, hit blocks 2,014 → 2,131. Its remaining incremental sort spills. Messages/Operations/Responses p95 98.11/106.21/29.33 ms vs 66.95/105.91/25.86 baseline. No change in Messages or Operations code. The tiny zero-reply Responses plan was 0.22 ms. Retain variance for integrated comparison.

## Decision and failure record

The initial synthetic load lacked fresh join statistics. Messages took 3,272 ms at 30k, with 2.7M intermediate rows. Stopped the run, retained its plan and explicitly analyzed join tables on both revisions. The first optimization used one lateral time range per boundary. PostgreSQL selected report_message_time repeatedly. Mixed 90k Responses/Conversations p95 rose to 1,424.89/1,514.07 ms. Rejected. Raw plans remain under ignored qa-reports/p12.

Keep the authorized ticket set and narrow outgoing attempt projection. Sort open, close and accepted-human boundaries per ticket and aggregate inbound timestamps into half-open intervals with width_bucket. At integer second resolution open precedes inbound, then acceptance and close. Retain the pre-window clock, actor checks, episode oracle, visible account, retry preference, failure keyset, 20k safety cap and explicit range error. Many outbound messages can still exceed that cap. Existing tenant/time, reply and ticket indexes suffice for this workload. No new write amplification, pool settings, shared cache or schema. Session RLS would require transaction-scoped identity for every worker and an equivalent SQLite contract. Keep explicit predicates and grant checks. Roll back by reverting the report reader alone.

## Validation

Use an empty local case_p12_* database for python -m scripts.qa.p12_upgrade. Apply through schema 37, retain a synthetic tenant, inject a missing migration after 039, verify full DDL rollback, then upgrade twice through schema 38. Run test_postgres and test_pg_connection_reuse for rollback, disconnected and nested transactions, thread reuse, reuse off and tenant isolation. Local worker exit emitted psycopg connection finalization warnings, so lifecycle cleanup remains a resource follow-up. No pooler or hosted recovery claim.

Run test_p11_reports.Reports methods individually on fresh loopback databases for activity_equal_time_boundaries_and_csv, aggregate_oracle_bursts_keyset_and_masked_export, response_prior_and_pending_across_both_boundaries, scoped_options_grants_and_responses and campaign_scope_and_delivery. Compare the aggregate path with the Python oracle on identical facts, including charts, masked CSV, equal timestamps and reopened episodes. The same tests run on SQLite. Use existing DST, consent, erasure, campaign retry and grant tests separately from the throughput fixture.
