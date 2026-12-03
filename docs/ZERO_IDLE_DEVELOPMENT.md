# Local-first development and idle resource use

Base release 20c3597 includes PR #47. Candidate branch infra/zero-idle-development preserves the worker scheduler, signed ingress, transactional claims and the existing data model.

## Local workflow

Install requirements and run `npm run dev` for local SQLite. Run `npm run dev -- --fixtures` for the temporary synthetic tenant/provider accounts and conversation used by Playwright. The fixture runner listens on loopback, discards inherited database credentials and removes its SQLite file when the process exits. Fixture-only routes are excluded from the packaged app. See scripts/browser_server.py for synthetic login details.

For local PostgreSQL, start `docker compose --profile postgres up -d dev-postgres` and wait for PostgreSQL to accept connections. Export the disposable local settings below. The shared database adapter rejects remote hosts and host/address overrides in local mode. The explicit migration command is mandatory for PostgreSQL.

```sh
export LABBILY_LOCAL_ONLY=1
export DATABASE_URL=postgresql://labbily_dev:local-development-only@127.0.0.1:55432/labbily_dev
python -m labbily.cli init
npm run dev
```

Use SQLite for compatibility and fixture testing. Use PostgreSQL for lock, concurrent claim, migration, restore and consistency evidence. CI configures localhost PG in a disposable service container. PostgreSQL-specific checks never depend on Neon.

## On-demand Vercel Preview

Vercel Git configuration permits automatic builds on main and disables them on other branches, including branches with slash-separated names. Manual preview deployment uses the authorized linked Labbily Vercel project and `vercel deploy` from a clean checked-out commit. Use the Preview target. Before deploying, confirm the project, protected access, HTTPS origin, dedicated Staging pooled endpoint, database and limited runtime role. Use branch-specific or deployment-specific settings managed as secrets. The existing application guard rejects other hosted Preview database targets. Preview worker is denied before any DB use by default. For integration QA only, enable `LABBILY_PREVIEW_WORKER=1` for that isolated authorized deployment, use its dedicated worker secret and test accounts, and invoke a bounded drain when needed. No additional database, scheduler or live provider credential is required. Check the exact deployment's readiness and role access before sharing. This procedure requires owner deployment approval and was not run for this branch. [Git deployment configuration](https://vercel.com/docs/project-configuration/git-configuration)

## Startup, health and connections

| Surface | Previous release | Candidate |
|---|---|---|
| PostgreSQL start | Lifespan opens a dedicated connection and reads the migration registry | Lifespan performs no PostgreSQL I/O. The first database-dependent transaction verifies versions 1–18 on its own connection before application SQL. A successful check is reused for five minutes per process/target. Failure remains uncached. |
| SQLite start | Lifespan initializes the local database | Same compatibility path. |
| Public health | GET /api/health reads database | Existing path and JSON success response remain. GET /api/health/ready aliases it and returns 503 on unavailable or incompatible data. GET /api/health/live performs no PostgreSQL operation. |
| Deep health | Multiple separate operations diagnostics | GET /api/health/deep is provider-only and on demand. Aggregates legacy and current dead-letter presence and database reachability without sending messages or exposing payloads. Use existing authorized per-account token and queue diagnostics for external integration checks. |

Production Actions smoke still reads /api/health, production queue monitor still uses PostgreSQL, and the disposable Playwright server still uses readiness. The Docker liveness probe uses /api/health/live. The Compose worker starts only after the web process has entered lifespan and initialized its SQLite data. Hosted transactions still connect via the Neon pooler with prepared statements disabled and close the client connection when the transaction exits. No persistent pool was added. The schema probe uses the same connection as the first transaction.

Local PostgreSQL 17 paired trial used 20 TestClient lifespans with one first and five subsequent probes each. Baseline readiness opened 140 DB connections and issued 140 application SQL statements. Candidate readiness opened 120 connections and issued 140 statements. Candidate liveness opened zero connections and issued zero statements. Median first readiness, including lifespan, was approximately 5.7 ms before and 4.1 ms after. Median warm readiness remained about 2.8 ms. Candidate liveness measured 1.55 ms first and 0.66 ms warm. This simulates cold schema state on a running local server and excludes module import, platform provisioning and network latency. Sixteen PostgreSQL integration cases passed locally. The PR carries full CI acceptance, browser and PostgreSQL results.

## Background work and GitHub Actions

The function contract already writes signed events durably before acknowledgement. Scheduled draining remains necessary for delayed jobs, lease recovery, retries, email and knowledge refresh. A follow-up event-driven candidate must use an authenticated wake signal only after commit, coalesce concurrent wake-ups and keep a recovery timer. Compare duplicate, crash/retry and delayed-delivery behavior before substituting it. Default preview suppression prevents idle preview drain work for newly deployed application code. Production-worker and preview-v1 Neon triggers remain untouched. The earlier audit could not establish the configured downstream host of the legacy preview-v1 trigger, so no change is proposed for that trigger.

Existing check names and PR cancellation continue. A fail-open change classifier skips the three expensive jobs only for changes consisting solely of Markdown files under docs. Workflow changes, OpenAPI, migrations, code and uncertain diffs run every job. Python and npm dependency caching remain in place. Hosted build frequency and CI minutes are pending usage measurement. For N ordinary feature pushes and M manually requested previews after rollout, expected feature preview builds change from up to N to M. Documentation-only changes can avoid three test jobs per eligible run. Neither estimate is an invoice forecast.

## Seven-day measurement and release decisions

Use seven comparable days before and after a separately approved rollout. Record revision, UTC release time, feature pushes, requested previews, message volume, scheduled-job counts and external QA windows. Check production health and queue age at baseline, within 30 minutes of rollout and daily. Export Neon compute-unit-seconds by branch, connect and query counts by synthetic scenario, Vercel invocations and Active CPU by environment/path, preview counts and Actions minutes by workflow. Track p50/p95 readiness and message processing, errors, retry/dead-letter counts, duplicate results and authorization regressions. Normalize by comparable traffic and mark gaps in telemetry. Claim billing savings only upon comparison of actual metering.

Owner decisions cover merge and Vercel rollout, protected Staging preview credentials, opt-in integration windows, and separate evaluation of event-driven worker recovery. Exact legacy preview target verification needs operator evidence of its configured host and path with credentials withheld. If readiness, job processing or tenant isolation regresses, return traffic to the previous compatible Vercel release, keep all schedulers active and revert the candidate on main through the existing rules. If previews fail, restore the previous Git build rules and matching staging settings by reviewed commit. No migration or data rollback is required for these changes.
