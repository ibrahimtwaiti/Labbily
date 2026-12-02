# Implementation and release sequence

| Order | Unit of work | Exit evidence | Recovery |
|---|---|---|---|
| 1 | Reconcile main, #41, #42 and staging schema. Preserve owner decisions. | Immutable refs, code inventory, existing readiness and traceability records. | Return to the original review branches. |
| 2 | Capture a controlled V1.3 baseline on disposable fixtures. | Same roles, routes, browser and fixture policy used in both runs. | Rerun the instrumented fixture without external service calls. |
| 3 | Refactor navigation, dependency loading, localized pending states and provider entry together. | Tests prove a single document, persistent chrome, direct links, back/forward and authorized routes. | Deploy the prior reviewed application at the same schema version. |
| 4 | Bound server state, invalidate successful writes, revalidate identities and refine stream lifecycle. | Cache and session tests, stale-result cancellation, cross-tenant and role denial, duplicate/recovery scenarios. | Disable reuse or revert the related code in a corrective commit. |
| 5 | Consolidate navigation semantics, design primitives, icons and mobile/keyboard behavior. | Bilingual browser journeys, mobile checks and semantic icon audit. | Review UI changes independently of data migrations. |
| 6 | Run Python, PostgreSQL 17, browser and measurement suites on the assembled tree. | Reproducible commands, measured regressions, passing CI and an explicit list of gaps. | Correct the candidate and rerun affected suites. |
| 7 | Verify branch-scoped preview target, deploy to staging, smoke test and review. | Known revision, isolated DB role, health and authenticated fixture evidence where available. | Restore the previous staging application. Preserve data and event history. |
| 8 | Owner reviews #41, independent knowledge #42 and the stacked candidate. | Reconcile base after approved merges, rerun checks and rehearse backup/restore before any production release. | Restore last compatible code first. Data recovery requires a separate reviewed operation. |

## After the preview

Collect cold/warm Vercel active CPU, invocations, memory, Neon utilization and field Web Vitals under a representative authorized pilot. Set budgets using a defined sample, tenant distribution and window. Live Meta permissions, actual deliveries, model cost and payment settlement remain separate operational acceptance decisions. A local benchmark cannot answer these questions.
