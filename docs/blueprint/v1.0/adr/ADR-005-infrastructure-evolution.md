# ADR-005 — Infrastructure: keep Vercel + Neon; make connections and idle time cheap

- **Status:** Accepted for development (2026-12-06); decisions 1 and 2 implemented in P10.10 (2026-12-09, results in [INFRA-EVALUATION](../P10/INFRA-EVALUATION.md#implementation-result-p1010)). Any production or billing change is an owner decision.
- **Evidence:** [infrastructure evaluation](../P10/INFRA-EVALUATION.md), [P10.1 audit](../P10/ARCHITECTURE-AUDIT.md), ADR-004.

## Context
The platform's measured costs are not in compute-heavy code but in plumbing: every authenticated API call opens two PostgreSQL connections (7–26 per screen open), each a TLS + SCRAM handshake (9.7 ms floor vs 0.24 ms reused), and a one-minute worker trigger keeps the production database compute awake around the clock (~145 active hours so far this period). Throughput is not the constraint (235 events/s in the lab).

## Options
1. **Move hosting** (containers or Cloudflare): solves pooling by running a long-lived process, but adds a service, cost and an operations surface for a problem that has a local fix. Rejected now.
2. **Add Redis/managed queue**: no measured need. Rejected now.
3. **Keep the platform; fix the plumbing (chosen).**

## Decision
1. **Connection reuse in `db.py`.** Each worker thread keeps one PostgreSQL connection across transactions, each `transaction()` remaining its own `BEGIN … COMMIT`. A nested `transaction()` on a thread that is already inside one still opens a separate connection, so commit independence is unchanged. A broken or stale connection is detected before the first statement and replaced (safe to retry because nothing ran). Pooler-safe settings stay (`prepare_threshold=None`). Configurable off by an environment variable for instant rollback.
2. **Server-Timing.** API responses carry the total time and `db;desc="N transactions, M new connections"`, so lab, preview and (later) production runs show the effect. No new service. (Database time per request is not split out: the reuse result is visible in the connection count and total time.)
3. **Idle-cost decision for the owner.** Present the measured options for the every-minute trigger: keep (precise reminders, always-on compute), or process inline after webhooks plus a slower sweep (compute can sleep; reminder precision needs a store outside PostgreSQL). No change to the production trigger in P10.
4. **Revisit hosting** if, after reuse, p95 API latency on preview stays above 300 ms, or realtime needs exceed bounded SSE, or a dedicated worker becomes necessary for long jobs.

## Consequences
- Fewer handshakes: on a warm instance each threadpool thread reuses its connection, so the auth dependency and the handler (which FastAPI may run on different threads) each pay ~0.24 ms instead of a full handshake; only a thread's first transaction connects.
- More open client connections per warm instance (≤ threadpool size); the Neon pooler is designed for this, and the count is visible through Server-Timing and Neon metrics.
- Tests must cover reuse, nesting, reconnect after a server restart, and two-tenant behaviour on PostgreSQL.

## Isolation, migration and rollback
- Develop and prove on the disposable local PostgreSQL with the PostgreSQL suite and the request profiler (before/after counts and timings on the same machine).
- Preview validation only with owner-authorised staging access; production enablement only after merge and with the owner's release decision.
- Rollback: environment flag to the current connect-per-transaction behaviour; reverting the commit restores it entirely. No schema or data change.
