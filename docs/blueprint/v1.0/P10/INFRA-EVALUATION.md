# P10.10 (evaluation) — Infrastructure assessment, 2026-12-06

Read-only for hosted resources: Vercel and Neon were read through their MCP connectors (project settings, region, compute counters); nothing was created, changed, deployed or queried with SQL. Measurements ran in this container on disposable data. Decision: [ADR-005](../adr/ADR-005-infrastructure-evolution.md).

## Current topology (verified)
| Concern | Today |
|---|---|
| Runtime | One FastAPI app as a Vercel Python function (`framework: fastapi`); Git deployments only from `main`; previews SSO-protected |
| Database | Neon PostgreSQL 17, `aws-eu-central-1`, separate projects for staging and production, autoscaling 0.25–8 CU, default scale-to-zero, PgBouncer pooler endpoint |
| Connections | `db.transaction()` opens a new psycopg connection per transaction; `prepare_threshold=None` (pooler-safe); schema check cached per window |
| Background work | Durable PostgreSQL queues/outbox; a **Neon Functions trigger every minute** POSTs `/api/internal/drain-webhooks` (bearer secret, automation bypass for previews) |
| Scheduled ops | GitHub Actions on `main`: production health and queue monitors every 15 min, alerts every 6 h, backup and retention daily |
| Realtime | Bounded same-origin SSE with access recheck |
| Static/CDN | Content-addressed immutable assets served by the app; Vercel edge caches |
| Storage | Support screenshots re-encoded and stored with the ticket (D6); task attachments await an owner storage decision (R5.6) |
| Observability | Vercel logs, `X-Request-ID` correlation into audit (`correlation_id`), monitors above; no tracing or per-request timing |

## Measurements
### Connections per request (browser fixture, `request_profile_drive.cjs`, cold screen open in a signed-in session)
| Screen | API calls | DB connections | SQL statements | Max per call |
|---|---|---|---|---|
| home | 7 | 12 | 60 | 2 |
| inbox | 10 | 18 | 76 | 2 |
| contacts | 7 | 12 | 52 | 2 |
| tasks | 7 | 12 | 51 | 2 |
| campaigns | 6 | 10 | 45 | 2 |
| workflows | 6 | 10 | 43 | 2 |
| agents | 6 | 10 | 47 | 2 |
| **channels** | 11 | **26** | 92 | **5** (`/api/v2/meta/pages`) |
| reports | 7 | 12 | 60 | 2 |
| settings | 5 | 8 | 35 | 2 |
| billing | 7 | 12 | 62 | 2 |
| support | 6 | 10 | 44 | 2 |
| provider-tenants | 5 | 7 | 31 | 2 |

Cause: the `user` dependency (`main.py:148`) opens one transaction for the session check, and the handler opens another. Public calls on every page (`/api/brand.css`, `/api/catalog`) open one each.

### Cost of a connection (disposable local PostgreSQL 16, loopback, 200 samples)
| Mode | p50 ms | p95 ms |
|---|---|---|
| New connection per transaction, TLS + SCRAM (as with Neon) | 9.69 | 12.17 |
| New connection per transaction, no TLS | 6.16 | 8.18 |
| Reused connection, one transaction | 0.24 | 0.31 |

This is the floor (handshake CPU, zero network distance). Against Neon the network round trips add to it; that part was not measured because no staging query was authorised in this workpack. Floor impact: ≥ 19 ms per authenticated call, ≥ 175 ms of server time per inbox open, ≥ 250 ms per Channels open, all billed function time.

### Idle cost driver
The one-minute trigger means 43 200 function invocations and database wake-ups a month with an empty queue. With a 5-minute scale-to-zero the production compute cannot suspend: Neon reports ~520 000 active compute-seconds (~145 h) for production this billing period, essentially always on. At the 0.25 CU floor that is ~182 CU-hours a month of idle compute (units, not prices: the plan's rates decide the money).

### Synthetic throughput (CI benchmark, SQLite, 4 workers)
1 000 messages + 1 000 duplicate deliveries: webhook p50 35 ms / p95 45 ms, 235 events/s processed, 0 failed, 0 cross-workspace tickets, integrity passed. SQLite only; a PostgreSQL run is part of the infrastructure workpack.

## Implementation result (P10.10)
`db.transaction()` now keeps one connection per worker thread (ADR-005); `LABBILY_DB_REUSE=0` restores the old
behaviour. Every API response carries `Server-Timing: app;dur=…, db;desc="N transactions, M new connections"`.
Measured with `tools/ai-engineering/pg_reuse_bench.py` (disposable local PostgreSQL 16, loopback without TLS, one
administrator, the 10 reads an inbox screen opens, 20 rounds after a warm-up, same process, three runs):

| | New connections per screen | Transactions per screen | Median per request | p95 per request |
|---|---|---|---|---|
| Connect per transaction (`LABBILY_DB_REUSE=0`) | 20 | 20 | 9.6–9.8 ms | 13.2–15.3 ms |
| Reuse (default) | 0 | 20 | 3.1–4.2 ms | 6.3–7.8 ms |

Load (same script, 8 parallel callers × 5 screens = 400 requests, peak backends sampled every 10 ms from
`pg_stat_activity`; the machine was also running a test gate, so absolute numbers are noisy):

| | Requests per second | Peak server backends |
|---|---|---|
| Connect per transaction | 171–197 | 9 |
| Reuse | 240–316 | 9 |

Reuse does not raise the number of server connections: it stays bounded by concurrency (worker threads).

Without TLS a handshake costs ~6 ms here against ~9.7 ms with TLS + SCRAM, so the saving on the hosted pooler is
larger than this table shows. A warm instance holds at most one connection per worker thread (tested with 4
threads × 40 transactions). Correctness on PostgreSQL: `tests/test_pg_connection_reuse.py` (reuse, separate
transactions, rollback, nested commit independence, a connection terminated by the server replaced before the
first statement, idle replacement after 60 s, flag off, two organizations on one connection) and the 28-test
PostgreSQL suite with reuse on and off.

## Alternatives
| Need | Option | Verdict |
|---|---|---|
| Runtime | Stay on Vercel Python functions | **Keep.** Fits request/response and bounded SSE; previews and SSO exist |
| | Cloudflare Workers (Python) | Reject: no psycopg/C extensions; DB layer and FastAPI hosting would need a rewrite; the Bindings MCP is deprecated |
| | Long-lived container (Cloud Run, Fly, Render) | Not now: gives a real pool, WebSockets and an in-process worker, but adds a service, cost and operations. Revisit on the triggers in ADR-005 |
| Database | Neon (current) | **Keep.** Branching suits isolated previews; region matches |
| | Other PostgreSQL providers | No measured need |
| Connections | Reuse a connection per worker thread across transactions | **Adopt (infrastructure workpack).** 40× cheaper per transaction in the lab; pooler-safe settings already used |
| | Neon serverless driver (HTTP/WebSocket) | Not for Python psycopg code; no gain over reuse |
| Cache | Redis-compatible store | No measured need: reads are cheap once connections are reused; client cache is scoped per membership |
| Queue | Managed queue | No measured need at 235 events/s lab throughput; PostgreSQL outbox keeps transactional writes |
| Scheduling | Every-minute tick (current) | Precise for reminders, keeps compute awake |
| | Inline processing after the webhook response + slower sweep | Lets compute sleep; reminders lose minute precision unless the next due time lives outside PostgreSQL (needs a new store = owner decision) |
| Realtime | SSE (current) vs WebSockets | Keep SSE: functions cannot hold sockets; measured need absent |
| Object storage | Vercel Blob or Cloudflare R2 for attachments | Owner decision (R5.6), with malware scanning |
| Observability | `Server-Timing` header (db count, db ms, total) + structured logs | **Adopt**, free, makes these measurements visible in production-like runs |

## Multi-tenancy and scalability review
- Tenant isolation: application SQL plus central access policy and two-tenant negative tests; RLS evaluated under ADR-004.
- Rate limiting: database-backed (`rate_limits`); fine at this scale, one more reason to make connections cheap.
- Cache isolation: browser read cache keyed by membership and purged on switch (D1); no shared server cache.
- Storage isolation: signed media URLs; screenshots inside tenant rows.
- Concurrency: queue claims and single-use tokens have PostgreSQL concurrency tests in CI.
- Indexes and query efficiency: the profile shows 31–92 statements per screen; per-endpoint query plans are reviewed in the infrastructure workpack on the disposable PostgreSQL with synthetic volume.

## Development isolation
- P10 runs on SQLite and a disposable local PostgreSQL; no staging or production connection string exists in this container.
- Staging and production are separate Neon projects. `db.pg_url()` still names the staging pooler host for the P9 preview pair; removing it before merge is already a release item.
- The P10 policy guard denies Neon/Vercel writes and secret-revealing reads; `run_sql` asks first.
