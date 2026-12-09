# Production workflow failures — for a future operational audit (recorded 2026-12-05)

Kept apart from the code-quality audit (`QUALITY-AUDIT.md`): these are scheduled workflows on `main` that act on
production. Not investigated and nothing was changed: reading their logs or rerunning them is a production action that
needs the owner. Only run metadata from the GitHub API is recorded here (no log content, no customer data).

| Workflow (schedule on `main`) | Runs since 2026-12-01 | Latest run | Failing job → step |
|---|---|---|---|
| Production health | 5 failed, 3 passed | 2026-12-05 13:11 UTC, failed (run 47523672770) | `smoke` → `python -m scripts.smoke_production https://www.labbily.com` |
| Production queue health | 5 failed, 2 passed | 2026-12-05 10:40 UTC, failed (run 47510560010) | `queue` → "Check pending age and dead events" |
| Production data retention | 4 failed | 2026-12-05 09:08 UTC, failed (run 47502659824) | `retention` → "Report due deletions without exposing customer data" |
| PostgreSQL database backup to R2 | 2 failed, 2 passed | 2026-12-05 07:53 UTC, failed (run 47496285174) | `backup_and_restore` → "Dump production, upload and verify R2 metadata" |
| Labbily operational alerts | 6 passed | 2026-12-05 08:01 UTC, passed | — |

All of these run against the deployed `main` (`4a2bf5f`), not against `docs/blueprint-v1.0`. The backup failure is
the most important to look at first (restore point), then health and queue checks. Owner action: authorize an
operational review (logs, secrets and endpoint reachability) — see `docs/BACKUP_RESTORE_AR.md` and `docs/OPERATIONS_AR.md`.

## 2026-12-09 — production database endpoint disabled (seen while verifying staging)
- **How it was seen:** Vercel's runtime-error summary for project `labbily`, which is read-only metadata. It came up
  while P10.14 checked the staging deployment.
- **The error:** one error group, "Exception in ASGI application", 45 occurrences for 38 users since 2026-11-16. The
  last was 2026-12-09 18:57 UTC.
- **Where:** it comes from the production deployment (`main` `4a2bf5f`), on the channel webhook route
  (`service_api.receive` → `runtime_configuration.value` → `db.transaction`).
- **The cause in the message:** Neon answers "The endpoint has been disabled. Enable it using the API and retry" for the
  production pooler endpoint `ep-dawn-mode-…`.
- **Likely link:** this probably also explains the failing production health, queue, retention and backup workflows
  above.
- **What was not done:** nothing was changed. Enabling the endpoint is a production action with a cost, and is the owner's.
- **Unaffected:** the staging deployment of `docs/blueprint-v1.0` uses the separate staging project and had no errors.
