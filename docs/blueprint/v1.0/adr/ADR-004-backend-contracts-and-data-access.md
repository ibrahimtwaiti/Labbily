# ADR-004 — Backend: keep the FastAPI modular monolith; typed contracts, measured data access, defence in depth

- **Status:** Accepted for development under the P10 engineering authority (2026-12-05). Measurements in P10.10; contracts in P10.9.
- **Evidence:** [P10.1 audit](../P10/ARCHITECTURE-AUDIT.md) B1–B6; ADR-001; `LABBILY_TARGET_ARCHITECTURE.md` ADR 2, 5, 6.

## Context
60 modules (12.7k lines), 357 routes, explicit SQL through `db.transaction()` on SQLite locally and Neon PostgreSQL hosted, a durable tick-driven worker, central ticket access policy (D4), audit on 168 call sites, 33 additive migrations, 397 Python tests with two-tenant negative cases and a PostgreSQL CI job. Gaps: 53 handlers accept untyped `dict` bodies; each transaction opens a new connection (cost unmeasured); tenant isolation has a single layer (application SQL); release hygiene item in `db.pg_url()`.

## Options
- **Split into services** (API, worker, realtime): no measured scaling need; adds network hops, auth translation and deploy surface. Rejected for now.
- **Adopt an ORM** (SQLAlchemy/SQLModel): large rewrite of 673 statements for no measured defect; raw SQL is reviewed and tested. Rejected.
- **Keep the monolith and close the gaps (chosen).**

## Decision
1. **Typed request models.** New and touched endpoints declare Pydantic request models (bounded strings, enums, ids), so validation and OpenAPI agree; `test_openapi_contract` guards the published shape. Untyped handlers migrate when a workpack touches them, not in a big bang.
2. **Measure data access before changing it.** P10.10 measures per-request connection setup and transaction counts on a disposable PostgreSQL (local and, only with owner-approved staging access, the staging pooler). Options then compared: per-invocation connection reuse, a small pool, or Neon's serverless driver. No change without numbers.
3. **Defence in depth for tenancy.** Evaluate PostgreSQL row-level security on tenant-owned tables in a disposable database (policy per `tenant_id`, session setting from the authenticated membership), with the two-tenant negative suite as the oracle. Adopt only if the cost and migration risk are acceptable; production enablement is an owner decision (D3 boundary).
4. **Keep:** domain routers, central access policy, append-only audit by convention, `Idempotency-Key` handling on API writes and outbound jobs, additive migrations with the schema gate.

## Consequences
- Contracts become explicit and testable; errors become uniform 422s instead of hand-written messages (bilingual messages preserved through the existing error mapping).
- RLS, if adopted, needs care with the worker (system context) and migrations; it is evaluated, not assumed.

## Migration and rollback
- Contracts: per endpoint, behind identical response shapes; rollback by reverting the commit.
- Data access: a measured change in `db.py` only, toggled by configuration in development; rollback by configuration.
- RLS: additive migration in a disposable database first; production requires an owner-approved migration with rehearsed restore.
