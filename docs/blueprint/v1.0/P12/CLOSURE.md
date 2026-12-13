# P12_OWNER_APPROVED_AND_CLOSED · 2026-12-13

The owner visually reviewed P12 and accepted its interfaces and functions subject to one correction, P12-C01. The owner explicitly authorized closure once that correction passed, without a second approval. That condition is fulfilled at [96ed9105b9de30bf75d502944153ac9751201ec9](https://github.com/ibrahimtwaiti/Labbily/commit/96ed9105b9de30bf75d502944153ac9751201ec9) on [PR #51](https://github.com/ibrahimtwaiti/Labbily/pull/51), branch `docs/blueprint-v1.0`. This record supersedes earlier pending-review notes. It preserves the [14 native checkpoints](progress.json) through 3955072 and [prior evidence](evidence/README.md). A41 is complete by owner decision.

## P12-C01

Removed the V1 archive from the list actions and filter sheet, its click handler, v1Inbox renderer, selectedConversation state, nine exclusive dictionary entries and obsolete chat and conversation-list/item selectors. The current inbox, message and composer classes and shared labels remain. No server, storage, API, migration or conversation data changes. The shared styles.css edit removes only eight V1 rules. Reverting 96ed910 would restore the retired UI and needs a new owner decision. No database rollback applies.

## Verification

- LTEES status and select identified browser, syntax, token and accessibility coverage. No new phase or checkpoint reset. The new inbox-layout.spec.cjs regression observed two obsolete controls before the fix. Chromium passed both languages after removal, including mark-as-read and both bulk entry points.
- Local synthetic fixture, system Chromium and LABBILY_LOCAL_ONLY=1. Four node --check calls, node scripts/i18n/check.cjs and all three design-token tests passed. Playwright QA with visual.spec.cjs, a11y.spec.cjs and polish.spec.cjs filtered to inbox and Contact contrast passed 36 cases with --update-snapshots=none. No baseline changes.
- [Checks 49109432585](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49109432585) and [Visual evidence 49109432577](https://github.com/ibrahimtwaiti/Labbily/actions/runs/49109432577) passed on the exact application SHA. Acceptance, PostgreSQL, accessibility, Chromium desktop, Firefox tablet and WebKit mobile all succeeded.
- [Single-use authorization](staging-authorization.json) committed at 5114e2c. The protected Preview dpl_33yodtzV6aVoAL6Nf3aFTDrtqYM1 returned READY on the exact application SHA. Readiness and inbox returned 200. The document referenced the four new script hashes. Both served menu scripts lacked the archive control and retained current actions. Tickets returned 401 without an application session. Hosted login was not submitted because it writes session and audit data. The Preview URL remains in chat only.

## Limits carried forward

The 90k mixed Responses p95 was 450 ms over 100 warm requests but 523 and 526 ms in shorter runs. A four-reader diagnostic on two local CPU cores reached 502 ms p95 with throttling. A consistent 500 ms ceiling and hosted capacity remain unverified. See [integrated measurements](evidence/integrated.md). No new performance claim follows from removing this menu.

Live channel authorization, provider webhooks, inbound and outbound delivery, receipts, media and real-world recovery remain unverified. Synthetic tests cannot certify them. Unknown sends require reconciliation before replay. No live provider action, hosted data modification, production deployment, merge, paid resource or P13 work was authorized by this closure.
