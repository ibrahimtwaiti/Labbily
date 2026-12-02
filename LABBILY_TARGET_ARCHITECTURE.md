# Target architecture for tenant and provider workspaces

A direct URL arrives at the existing FastAPI application. Public pages use the public shell. The authenticated entry resolves identity and renders persistent navigation and a replaceable content outlet. Each route selects its own renderer and asset dependencies. Feature code reads data from the same-origin API and writes through server-side validation, authorization and domain operations. The runtime uses the Neon pooled connection. Signed provider webhooks are persisted and drained through existing jobs. Private media and backups retain their independent access paths.

| Decision | Rationale | Reconsider when |
|---|---|---|
| ADR 1. Incrementally adopt the History API and persistent layouts | Preserves direct links, established public site, tests, cookie and 214-path API as one reversible change. A rewrite would require two live auth and navigation stacks. | Additional nested views cannot be consistently isolated or meaningful accessibility regressions persist. |
| ADR 2. Keep FastAPI as the browser-facing API | Same-origin reads avoid a new preflight and session translation layer. Existing domain modules remain authoritative on roles, limits and audits. | Independent clients require bounded aggregation or separate scaling supported by profiling. |
| ADR 3. Load static route modules on demand | Conditional asset loading reduces cold workspace transfers without a runtime framework migration. Immutable caching applies only to content-addressed public bytes. | Repeated shared chunks or dependency order become a measured maintenance cost. |
| ADR 4. Keep private view data in memory within the security context | Reuse for short revisits reduces redundant work. Logout, permission failures and scope changes terminate reuse. Sensitive changes require server validation. | Additional screens need offline handling with an approved data retention model. |
| ADR 5. Keep ticket events on bounded same-origin SSE | The existing read-heavy interface needs server-to-browser notifications. Finite requests suit the current function host and reuse the app session. | Measured concurrent streams, reconnect rate or database load justify a broker. |
| ADR 6. Preserve schema 18 and the worker model for the UI rollout | Additive V1.3 migrations belong to #41. This preserves the release boundary and makes application rollback independent of a schema downgrade. | Profiling identifies an index or data migration with measurable value and a rehearsed restore. |
| ADR 7. Separate the provider entry and keep the design bilingual | Administrative work needs distinct authorization, navigation and discovery. Existing sessions, old workspace links, keyboard control, both writing directions and system themes remain supported. | Owner feedback or measured usability identifies a specific task needing a different layout. |

## Failure model

A failed feature load exposes a retry in the outlet. In-flight reads can be abandoned when the active route changes. A security-context failure clears visible private content and cached state. Browser back/forward must select the destination without resubmitting writes. API failures cannot imply successful external delivery. Tests and the release ledger record where the implementation meets these goals.

## Operating boundary

Production remains on its approved branch. The candidate uses a branch-scoped preview, the existing staging Neon project and its limited runtime role. Deployments, CI and local benchmarks are distinct measurements. Billing changes, new hosted services, real outbound sends and destructive migrations require explicit owner decisions. The existing Git history is the recovery path for frontend and backend changes.
