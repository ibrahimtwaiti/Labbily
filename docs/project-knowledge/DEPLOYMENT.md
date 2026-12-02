# Development, validation and deployment

## 29 November workspace transformation

The transformation branch is stacked on #41. Its Vercel preview uses explicit preview-only overrides for the existing staging runtime database, environment and origin. The runtime role was confirmed to lack database ownership, role creation, superuser and RLS-bypass privileges. Record the revision with every protected preview check and keep temporary access URLs outside logs and Git. Distinguish application readiness from operational and commercial sign-off. [Release evidence and recovery](../../LABBILY_DEPLOYMENT_READINESS.md)

## Earlier record

Observed Vercel project labbily, FastAPI framework; production metadata READY for 3390ab3df2c4b54c37e21b2093306fac969a2d5c. Preview SSO protection reported by project metadata. The automatic preview for #41 at d1a9ff8f is READY. The public health probe redirected to Vercel (302). An owner-authorized check of the exact preview returned 200, status ok and app version 2.0.0-rc.4; the handler queries the database. The dedicated staging database reports schema 18. Production metadata still points to the main SHA. Do not infer actual domain health, secret values or worker status from metadata.
## Safe local setup
Use Python 3.12+, venv, pip install -r requirements.txt, npm ci for dev tools, read .env.example and scripts/browser_server.py, then set isolated local/temporary DB explicitly. `python -m labbily.cli init` and bootstrap only after confirming local target, interactive credentials. `npm run dev` or `python -m uvicorn labbily.main:app --host 127.0.0.1 --port 8000`. Worker only with isolated environment/no live keys. See README and CI for exact commands and PostgreSQL configuration.
## Tests
`python -m unittest discover -s tests -v`; `python -m compileall -q labbily scripts`; `npm run check`; Playwright via CI (Chromium, Firefox, WebKit), PostgreSQL with disposable DB. Verify migration from prior schema, tenant isolation, browser RTL/LTR, failure cases, synthetic load, no real provider requests. Existing scripts smoke_production/backup/restore/retention must not run against production without authorization; use isolated equivalent.
## Release gate
Branch -> PR -> review diff and CI for exact SHA -> isolated staging with separate DB/secrets -> functional/security/performance evidence -> owner approval -> approved merge and deployment -> smoke/health + rollback readiness. Production release and commercial/provider activation are distinct approvals. Monitor queue, failed jobs, webhook dedup, backup freshness, cost; test restore in isolation. Rollback requires compatible schema, no replay of unknown delivery, preserve database and audit history.
## This handover
Documentation-only PR based on main; one branch-scoped vercel.json setting to prevent automatic deployment of this branch (no change to dashboard or other branches). See [Vercel git configuration](https://vercel.com/docs/project-configuration/git-configuration). No direct deployment/merge/DB modifications. Review the guard separately before merging; it is scoped only to the handover branch. GitHub checks may run from PR automatically.

The [technical readiness report](V13_TECHNICAL_READINESS_AR.md) records the order #42 then #41, the separate production deployment decision, the isolated upgrade/restore rehearsal, and how to handle pending sends during rollback.

See the [infrastructure cost audit](../INFRASTRUCTURE_COST_OPTIMIZATION_REPORT.md) for current Neon compute settings, worker and monitoring inventory, preview database restrictions, and billing evidence. Maintain dedicated staging credentials and name the target explicitly in any maintenance job.

The [local-first and on-demand preview runbook](../ZERO_IDLE_DEVELOPMENT.md) documents the development launcher, PostgreSQL gate, read-only health probes, and approval required for preview and scheduler changes.
