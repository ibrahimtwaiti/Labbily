# Timeline and branch inventory

## 29 November workspace transformation

Opened a dedicated transformation branch from #41 and carried forward the independent knowledge base. Added persistent tenant and provider routing, a distinct provider entry, route assets, scoped read reuse, bounded SSE updates, semantic icons, workspace controls and a reproducible browser benchmark. The root reports separate local evidence from hosted and external gates. [Current release](../../LABBILY_TRANSFORMATION_FINAL_REPORT.md) · [Revision history](https://github.com/ibrahimtwaiti/Labbily/pull/43/commits)

## Earlier record

- 12 Nov: V1 blueprint, base implementation, Neon/Vercel migration, branding and initial deploy documented.
- 13 Nov: V1 governance, R2 restore/retention, alerts and operational exceptions documented.
- 14–24 Nov: V2 service/API, provider console, Meta readiness, staging journey and commercial gates; #27 historical readiness.
- 24–26 Nov: Labbily identity and focused solutions, Agent Studio/inbox #35 (production history fe8f732a), naming #38 merged 3390ab3df2c4b54c37e21b2093306fac969a2d5c.
- 27–28 Nov: focused workspace V1.3 #41 draft 87638defdcdc9b98385e66d2bc2a91351ed79c8d; CI acceptance/postgres/browser green at latest observed SHA; not production.
## Branch inventory (28 Nov, GitHub branches API)
main; brand/labbily-project-names; docs/v1-r2-restore-verified; docs/v1-technical-acceptance-20261113; docs/v1-technical-closure-and-exceptions; feat/conversation-agent-studio; feat/conversation-solutions; feat/labbily-brand; feat/meta-provider-readiness; feat/neon-vercel-v1; feat/production-ready; feat/v2-social-service; feat/wasla-brand-system; feature/focused-workspace-v13; fix/contacts-contrast-empty-art; fix/r2-auth-after-monitor-cleanup; fix/r2-auth-error-classification; fix/r2-backup-diagnostics-and-retry; fix/shared-labbily-loader; fix/v1-closeout; fix/v1-retention-atomic-eligibility; ops/activate-owner-email-alerts; ops/r2-auth-preflight-recheck; ops/r2-auth-preflight-v1-status; ops/remove-one-time-monitor-drill; ops/validate-v1-retention-live; release/v1-closeout-from-main; release/v1-owner-governance.
28 observed branches; only open PR returned was #41 at time of initial inspection. Branch names do not establish merged state; compare before cleanup. Releases list empty at read; tag enumeration unavailable. Do not delete old branches during handover.

- Technical closure, 28 Nov. Product commit [d1a9ff8f](https://github.com/ibrahimtwaiti/Labbily/commit/d1a9ff8fc2f53abffa5b73eac680b33364ea1eca) adds the synchronized API snapshot, protects repeated generation, and updates the release notes. The independent #42 adds the accepted intake, test matrix and closure evidence. No merge or production migration.
- Follow-up to the closure: the owner authorized a temporary preview health check; the exact candidate returned HTTP 200. See the readiness report for the separate runtime binding and journey evidence.

## 2 December 2026 production rollout

The owner approved the official merge, deployment and migrations 017–019. The [pre-release backup and isolated restore](https://github.com/ibrahimtwaiti/Labbily/actions/runs/46902117537) succeeded. A single transaction on the production wasla database advanced the registry from 15 to 18. The post-commit read confirmed all 18 registry entries, workspace_fields and campaign_images. PR #41 merged into main at c7d144a. The transformation release uses the application tree tested in PR #43.
