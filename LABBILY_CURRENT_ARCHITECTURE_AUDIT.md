# Workspace architecture audit

Reviewed 29 November 2026. The product baseline is PR #41 at `d1a9ff8f`. The official branch is `3390ab3d`. PR #42 at `f4e074c9` supplies the owner-accepted knowledge record. The new branch descends from #41 and imports the knowledge files. The two existing review branches retain their own history.

## What a click cost at baseline

The server sent one shared, no-store HTML bootstrap for public and workspace URLs. Links inside the authenticated sidebar pointed to ordinary `/app` documents. Following one started the public catalog and session bootstrap again. Inside one document, feature code also called `renderDashboard` after writes. Its shell renderer replaced the contents of the application root, including the navigation and header. Browser back navigation could restore a document from memory, which made visual timing alone an unreliable measure of reloads.

The HTML loaded 20 script tags including tenant and provider tools on first entry. The 21 top-level JS sources totaled 381,004 uncompressed bytes on disk, including a separately loaded OAuth asset. The largest were the English catalog (56,958 bytes), shared app (56,321), agents (40,450) and service workspace (35,969). Disk bytes exclude compression, styles, imagery and network headers. Baseline timings and transfer counters are measured separately.

## System inventory

| Surface | Executable evidence | Engineering implication |
|---|---|---|
| Marketing, solutions, registration and sign-in | static/index.html, app.js, brand.js, saas.py, email_verification.py | Public entry must survive direct links. Catalog, installation readiness and brand preferences can change. HTML includes per-request language metadata. |
| Tenant workspace and provider console | main.py user/provider checks, static/app.js and provider-console.js, provider_console.py | Provider-wide operations need an explicit role boundary. Both surfaces share a cookie and same-origin policy. Hiding a tab is insufficient authorization. |
| Inbox and CRM | service_api.py, inbox_workspace.py, customer_workspace.py, customers.js | Tickets, communication identities and CRM profiles have different ownership. Scope lookups before joining contact history. Stream connections belong to an active ticket. |
| Agents and automation | agent_api.py, agent_jobs.py, agent_retrieval.py, flows.py, flow_runtime.py | Published knowledge, quotas, action approvals and workflow trigger history must survive UI changes. Real model calls require separate evidence. |
| Campaigns, calendar and controls | workspace_operations.py, workspace_controls.py, workspace-settings.js, workflows.js | Planning records, schedule rules and template drafts do not prove upstream approval or delivery. Schema 18 contains their storage. |
| Channels and subscriptions | service_channels.py, meta_* modules, saas.py, entitlements.py | Preserve signed callbacks, OAuth state, tenant grants, metering and sandbox billing. Integration tests use isolated fixtures. |
| DB and jobs | db.py, migrations/, jobs.py, worker.py, neon/ | Request-scoped transactions use the runtime URL. Hosted concurrency relies on the Neon pooler. Webhook persistence precedes asynchronous processing. |
| Media, backups and monitoring | service_media.py, scripts/backup_postgres.py, scripts/restore_postgres.py, .github/workflows/ | Private object access and backup/restore use separate authorities. Health, queue and retention jobs have different schedules and permissions. |

## Bottlenecks and technical debt

All API reads passed through a no-store response policy. The frontend had page-leave cancellation but no common scoped read model. Re-entering a tab frequently repeated reads across related screens. Tenant reports and provider operations have different fan-out. Query counting needs actual fixture traffic, including auth and session activity, before inferring savings. Vercel function count, active CPU and billing are provider-side measurements. Browser requests and local process CPU are supporting evidence only.

Feature scripts used classic globals and document-wide selectors. This allowed incremental releases but made route splitting sensitive to load order and stale handlers. Shared primitives and late renderer lookup are necessary for a persistent document. Icon names and shapes were repeated across feature groups. Existing coverage included cross-browser workflows and local DB regression, but a passing destination page did not prove stable DOM node identity, one document per session or a bounded query cache.

The npm manifest contains development tooling. Playwright supplies the E2E runner, Acorn powers translation checking, the Neon package supports worker tooling and esbuild supports build tooling. No runtime framework dependency was identified that could simply be removed to solve navigation. Historical Work-only materials and the raw Flovoo trace were unavailable. The archived intake records which claims were independently reproduced.
