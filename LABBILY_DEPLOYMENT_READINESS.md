# Staging deployment and recovery

PR #43 targets the product branch of PR #41. PR #42 remains the independent historical knowledge review. The new branch uses the existing Vercel project and the isolated staging Neon database. Before its first product deployment, automatic deployment for this branch was held while its settings were created. Three preview-only, branch-specific settings were verified by name and type. DATABASE_URL is sensitive and resolves to the existing staging pooler. LABBILY_ENV and LABBILY_ORIGIN are limited to the candidate branch.

The staging role labbily_preview_runtime is a login role with no database ownership, superuser, role creation or bypass-RLS privilege. The limited-role metadata query returned database wasla_staging and schema 18. The V1.3 release record identifies production as a separate Neon project and endpoint. GET /api/health on the protected preview of 2ca3225 returned 200, status ok and application version 2.0.0-rc.4. Health alone does not identify a database. No additional paid service or commercial subscription was enabled.

## Release order for owner review

1. Review the product contract and V1.3 rollout record on #41 and the independent evidence on #42. Approve the additive schema-18 rollout and a tested backup if production remains at schema 15.
2. In an approved window, take a verified backup to the established private destination. Restore it into an empty isolated database and compare all rows. Confirm available recovery time, target endpoint and an owner for rollback.
3. Apply V1.3 migrations 017–019 through the trusted direct operator connection in order. Confirm recorded versions 16, 17 and 18. Use the runtime pooler for the application. Record the target and checks without recording credentials.
4. Merge #41 and #42 when approved. Retarget the stacked transformation PR to main and reconcile overlapping knowledge files with the newer decision record. Re-run tests on the resulting tree.
5. Review this branch’s protected preview, run the two role journeys and inspect functional, performance and integration gates. A production release needs a separate owner command. Monitor errors, queue age, authorization failures, SSE reconnects and function/database utilization over a representative interval.

## Recovery

For an application-only regression, return traffic to the preceding compatible deployed revision, retain all event and idempotency rows, and verify authenticated tenant and provider entry. For a schema or data fault, pause affected writes and workers, preserve the failing database, restore into a fresh isolated database, compare counts and rows, and test old/new application compatibility before an explicitly approved switch. Destructive down-migrations risk losing customer records created after V1.3. The transformation introduces no new migration beyond schema 18.

The local PostgreSQL 17 rehearsal restored and compared 97 tables. Production backup age, real recovery time and change-window approval are operational gates. [Original readiness and rollback record](docs/project-knowledge/V13_TECHNICAL_READINESS_AR.md) · [Operational instructions](docs/BACKUP_RESTORE_AR.md) · [Testing report](LABBILY_TESTING_REPORT.md)

## Pull request disposition

| PR | Base and reviewed evidence | Decision |
|---|---|---|
| #41 | main, product head d1a9ff8f, checks successful | Technically reviewable. Owner approval of schema rollout, operating gates and release window precedes merge. |
| #42 | main, knowledge head f4e074c9, checks successful | Technically reviewable independently. Preserve the dated handover and closure documents. |
| #43 | feature/focused-workspace-v13, draft | Staging review candidate. Reconcile and retest the actual merge result after #41 and #42. The final validation record below governs release readiness. |

## Authenticated staging evidence

On 2 December 2026 an HTTPS client used Vercel’s authorized share on immutable candidate 1412771. Each synthetic account signed in, received its expected user ID, tenant and role from /api/me, and signed out successfully. The tenant administrator received the Arabic contacts page and its own CRM directory with 200. The same session received 403 on the provider entry. The synthetic provider received the English account page with 200. This ties the deployment to records created specifically on the isolated schema-18 staging database. The harness used the reserved staging provider identity subject to the existing single-provider constraint. After the exercise, the fixture users were inactive and the fixture tenant was suspended. No credential or share URL is included in this evidence.

On 061c718, Chromium executed the deployed JavaScript using the authorized same-origin HTTPS transport. A synthetic administrator signed in on the Arabic phone viewport, opened Contacts, selected Calendar and saw populated calendar cells. The original sidebar stayed connected and there were zero document requests during the transition. The provider browser attempt stopped at entry before submitting its login form. Its live HTTP session and the provider UI on disposable browser fixtures are independently verified. On bf0ad7b the canonical provider sign-in entry returned 200. Hosted Chromium submitted the English sign-in form, verified the expected provider identity and rendered its account page in LTR. The reserved provider fixture was disabled again and its inactive state confirmed. Both test accounts were inactive and the staging fixture tenant was suspended after the run.
