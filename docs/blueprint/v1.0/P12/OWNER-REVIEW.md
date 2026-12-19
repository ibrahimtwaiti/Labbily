# Final owner decision · P12_OWNER_APPROVED_AND_CLOSED

The owner accepted the protected Preview at `f572561b0e07f7aef72eb0cbd4c72c4116ed6469` including C01, C02 and C03. [Final closure](CLOSURE.md) resolves the earlier review requests. The historical walkthrough below records review guidance, not outstanding tasks or a claim that every manual step was independently repeated.

## Historical C03 review request

[Unified loading, Tajawal, browser evidence and limits](evidence/unified-loading.md) · Protected Preview on `f572561` includes C01 and C02. Review startup, the inbox, contacts, reports, calendar, settings and editors under slow network conditions. The earlier offline captures predate C03. This request has since been accepted.

## Original review · 13 December 2026


Review [0db1f4415061aa952ef42e2dc8d45c8e3c0f908f](https://github.com/ibrahimtwaiti/Labbily/commit/0db1f4415061aa952ef42e2dc8d45c8e3c0f908f) on [PR #51](https://github.com/ibrahimtwaiti/Labbily/pull/51), branch `docs/blueprint-v1.0`. The comparison point is [P11 approval](../P11/CLOSURE.md), 9c76f83. The owner subsequently approved P12 subject to P12-C01. See [final acceptance](CLOSURE.md). See [all gates and rollback instructions](evidence/README.md), [integrated results and exact CI](evidence/integrated.md) and [native records](progress.json).

## P12-C02 follow-up

The [C02 protected Preview and verification record](evidence/emoji-picker.md) cover the complete emoji picker and retain the accepted C01 removal. Review the reply and internal note controls in Conversations. The earlier offline captures predate this correction.

## Review locally

The private workspace contains `qa-reports/p12/P12-review.zip`. Extract it and open index.html offline. Choose a screen, language, theme and width. Click a capture for full resolution. Pilot, Core and Complex compare P11 and P12 on 384 pairs. Analytics shows 120 full-page P12 captures. These synthetic views illustrate layout. For interaction checks use the existing local browser fixture with local-only mode and synthetic roles. See the linked evidence for commands. No live provider or hosted session is required.

## What changed

| Measure | Before | After | Limits |
|---|---:|---:|---|
| Routing membership queries, 200 entries | 200 | 1 | Settings permission first. Revoked consent write now returns 404 |
| Responses / Conversations p95, 90k mixed, four readers | 592 / 588 ms | 450 / 438 ms | 100 requests per path. Short Responses runs reached 526 and 523 ms |
| Same workload, Messages p95 | 263 ms | 278 ms | Unchanged query, slower sample |
| Statements for 101 expired claims | 107 | 18 | Three bounded transactions took 5.33 ms versus 1.96 ms previously |
| Internal note visible on both pages, p95 | 3,327 ms | 215 ms | Same process. Other instances still reconcile periodically |
| Queue health p95, 10k events | 22.83 ms | 4.73 ms | Peak traced allocations 4.48 MB → 60 KB |
| Combined gzip across eight independent opens | 1,660,003 B | 1,610,462 B | E-Q11. Some first visits load one additional chunk |
| Pilot search minimum measured contrast | 14.49 | 17.18 | One 44px touch field in the workspace, 2px focus edge |
| Repeated chart input, DOM writes | 82 | 41 | Same point and metric. Period buttons now stay together on mobile |

The 500 ms heavy-query target remains sensitive to run length. Decide whether to accept this variability for review or require further capacity work before setting a service objective. Do not infer lower invoices or uniformly faster navigation. The first WebKit CI job timed out and its retry passed. A separate screenshot capture had one unreproduced tap timeout. Review real browser zoom and assistive technology manually.

## Historical review guidance

- Compare AR/EN, mixed labels, light/dark, 390/768/1440/1920, actual 100% and 200% zoom, keyboard, touch and reduced motion. Check consistent focus, density, hover, selection, loading, empty, error, retry and overlay dismissal.
- At /app and /app/inbox, try quick search, keyboard navigation and account switching. Preserve draft, scroll, attachments and details across resize and reconnect. Verify role and grant changes remove access.
- At /app/contacts check list, board, profile and assignment. Verify the three P11 corrections across Contacts and Inbox. Contact hover and selected normal text remain at least 4.5:1, Reply and Note have light visible keyboard focus without a black border, and mixed channel metadata wraps within its container.
- Check /app/tasks and calendar date filters, campaigns and channels, policy and permission errors. Keep all provider actions simulated.
- At /app/reports compare Lifecycle, Users, Messages, Conversations, Responses and Campaigns. Check date and channel filters, prior periods, tables, masks, drill-down and authorized exports.
- At /app/overview review Executive, Operations, CRM and Automation. Check saved widgets, period controls, keyboard chart readings, legends and partial-history messages.
- At /app/workflows and /app/agents check graph edges, zoom, keyboard toolbar, undo, dry run, publish/version rollback on disposable data, agent tabs and templates.
- Check /app/setup, /app/account and /app/settings including teams, member profiles, library and widget reorder. Verify focus restoration, quota errors and long mixed names.
- Check /app/tenants with provider access, /app/billing in the sandbox and /app/support. Verify unavailable limits, role isolation and rapidly switching tickets.
- [x] Owner decision recorded in [CLOSURE.md](CLOSURE.md).

## Release stays blocked

The protected review and subsequent P12-C01 Preview are documented in [the closure record](CLOSURE.md). Neither authorization can be reused.

Before any later release, obtain separate authorization for merge, deployment, infrastructure or database work. Confirm endpoint availability, scheduler and quota limits, backup integrity, restore objectives and rollback ownership. Verify readiness, tenant isolation, redaction and queue health. Hold uncertain sends for reconciliation. Independently verify provider policy, credentials, delivery and costs before enabling live operations. See [operations](evidence/operations.md). No P13 transition.
