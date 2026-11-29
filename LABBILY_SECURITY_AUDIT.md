# Security review of the workspace transformation

29 November 2026. This review covers the changes on top of PR #41 at `d1a9ff8f`. It used disposable local identities, signed fixture events, SQLite and PostgreSQL 17.12. Cloud configuration, authenticated preview journeys and external release gates have separate records in [deployment readiness](LABBILY_DEPLOYMENT_READINESS.md).

## Trust boundaries and evidence

| Control | Implementation and observed result | Status |
|---|---|---|
| Tenant and provider entry | `provider_entry` resolves the live session and checks the provider role before serving protected provider documents. The anonymous request received a 303 to the dedicated login with the original destination, a tenant received 403 and the provider received a private 200. The underlying provider API checks roles independently. | Implemented & Verified |
| Sessions and writes | Authenticated operations look up the hashed cookie, active user, session activity and tenant in one joined query. Hosted cookies are HTTP-only, secure and same-site strict. API writes check origin and CSRF. Tests cover idle and absolute expiry, tenant suspension, password-change revocation and write denial. | Implemented & Verified |
| Private representations | Authenticated JSON, failed origin checks, workspace HTML and streamed responses carry `no-store`. Only successful public catalog and brand CSS representations support public revalidation. Weak matching ETags yielded an empty 304, changing published content through the provider API yielded a new 200 and validator, and language-specific catalogs had different validators. The private API ignored public validators. | Implemented & Verified |
| Public assets | The manifest fingerprints shipped public assets. Tests compare the served bytes with the manifest, verify conditional requests and reject mismatched fingerprints. Private attachments and campaign images use separate authorization and storage paths. | Implemented & Verified |
| Browser identity and cached data | Cache keys include tenant, user, role, language, resource and normalized query. Assignment-sensitive sales and provider reads bypass query reuse. Visible-session checks, navigation identity checks and login/logout invalidation separate principals. Unit regressions cover late requests after invalidation, copy isolation, retention bounds and deduplication. | Implemented & Verified |
| Ticket updates | Entry checks the ticket under the authenticated tenant and enforces sales assignment. Each sample rechecks session, role, tenant and ticket. The payload contains a version and digest. In the regression, a delivery-status edit changed the digest and logout terminated the open stream. A second tenant received 404 and an unassigned salesperson received 403. Private events carry no message body. | Implemented & Verified |
| Jobs, webhooks and quotas | Existing tests cover signatures, semantic duplicate delivery, acknowledgment after durable storage, idempotency, suspended dispatch, quota reservation and concurrent worker claims. The PostgreSQL suite exercised atomic rate limits, seat/API reservations, concurrent webhook processing and exclusive ownership. | Implemented & Verified |
| Files, agents and integration secrets | Existing isolated tests cover attachment upload/download scope, required scanning, private campaign images, encrypted OAuth tokens, replay/expiry, knowledge review scope and signed human approvals for agent actions. | Implemented & Verified |
| Actual delivery, real accounts, field monitoring, cloud object policies and production restore | Contract tests and local fixture jobs establish application behavior. Release evidence still needs authorized upstream accounts and operational verification on the intended environment. | Implemented — Pending External Verification |
| Legal approval and live billing | No decision on actual charging or compliance follows from this application review. Owner and external business acceptance remain separate. | Blocked |

## Query and HTTP verification

The disposable PostgreSQL registry returned 18 rows with minimum 1 and maximum 18. Startup now reads that registry once and validates every required version in memory. Schema gaps still cause startup to fail. The transformation adds no schema migrations.

A local PostgreSQL `EXPLAIN (COSTS OFF)` for the live-session join used primary-key lookups on sessions, session activity, users and tenants. For the bounded ticket-state query the planner selected a backward index scan on `service_message_scope` with both tenant ID and ticket ID in the index condition, incremental sort for tied timestamps and an outer limit of 1,000. These plans describe the disposable schema and statistics. Poll cost still scales with simultaneously open tickets and with each ticket's history window.

The recovery rehearsal initialized two fresh local PostgreSQL 17 databases, ran the 16 PostgreSQL cases on the source and restored its custom-format dump into the empty target. The verifier matched every row across all 97 public tables. Repeating the restore on the occupied target failed, and a second row comparison passed. Hosted backup scheduling and R2 delivery remain separate operating checks.

Every API response includes HTTP `Server-Timing` for application response preparation. The value is elapsed wall time. For streams it covers response setup. It does not measure total stream duration, database CPU, function billing or release-wide latency.

## Reproduce on disposable data

- Run `python -m unittest discover -s tests -p 'test_workspace_boundaries.py' -v`. Four targeted cases exercised provider deep links, scoped conditional responses, origin errors and live stream revocation.
- Run `python -m unittest discover -s tests -p 'test_postgres.py' -v` against the disposable database configured by the CI PostgreSQL job. All 16 cases passed, including repeated migrations, cross-tenant foreign keys and concurrent rate limits.
- Run `node --test tests/test_workspace_data.cjs` for browser-cache lifetimes, pending-identity invalidation and event-source recovery. Run the browser and API suites in [the testing report](LABBILY_TESTING_REPORT.md) for end-to-end evidence.
- Additional regression sources are [HTTP authorization](tests/test_acceptance.py), [OAuth, attachment and inbox boundaries](tests/test_service_v2.py), [agent policy and retrieval](tests/test_agent_studio.py), [provider controls](tests/test_provider_console.py) and [PostgreSQL concurrency](tests/test_postgres.py).

## Residual exposure and release gates

A previously rendered page is visible until the client learns of revocation. Active transitions and a return to the visible tab recheck identity, and ticket streams recheck on a three-second sampling interval. Server-side writes and reads still validate live credentials. When changing permissions, verify the denial path while a tab stays open. Browser memory must never be treated as the authority for a write.

Keep the content table dedicated to publishable marketing and legal records. The public catalog reads its non-brand content and returns those values to anonymous readers. Store tenant overrides and operational configuration in their private tables. Changing this data classification requires reviewing both the catalog response and its cache policy.

The runtime uses shared tables with server-side predicates and selected composite foreign keys. Full production RLS policy inventory, infrastructure access review, representative load and operational alert delivery require separate evidence. The signed synthetic upstream fixtures do not establish current permissions at Meta or a payment provider.
