# API contract — verified anchors, not a frozen implementation
Docs checked 2026-12-13. Base `https://zernio.com/api`; bearer API key. Confirm exact request/response types from current official API reference before implementing. Versioned path `/v1`. Use HTTP transport already in Labbily unless a pinned SDK demonstrably reduces complexity; no new dependency by default. Never send old 360dialog key. No external request in CI.

| Area | Documented route or contract | Notes |
|---|---|---|
| Sandbox | GET /v1/phone-numbers; POST /v1/whatsapp/sandbox/sessions | Discover sandbox account, verify via reply. Use docs exact payload. |
| Connect | GET /v1/connect/whatsapp; POST /v1/connect/whatsapp/embedded-signup | Hosted / credential alternatives differ; choose supported flow, avoid real WABA changes. |
| Scope | POST /v1/api-keys | Profile-scoped keys; resource-group denylist; never mint in live without permission. |
| Message | POST /v1/inbox/conversations/{conversationId}/messages | Verify create conversation/template-specific routes against reference. |
| Webhook | POST /v1/webhooks/test | Use provider settings reference to create endpoint, subscribe only handled events. |
| Usage | GET /v1/usage?range=cycle&groupBy=profile | Some spend unattributed; do not claim exact per-tenant invoice without reconciliation. |

HMAC-SHA256 lowercase hex of raw request bytes via `X-Zernio-Signature`, constant-time verify. Require secret, event type and validated event identity. Provider expects 2xx within 5 sec; Labbily target much lower locally. `X-Zernio-Event-Id` for dedupe with verified body fields. `message.received`, `message.sent`, `message.delivered`, `message.read`, `message.failed`, `conversation.control_changed`, `account.disconnected` are documented; verify exact event shapes and channel coverage. Other template/health events are feature-specific. `account.id` vs `account.accountId` varies by event: pin schema by event, never guess.

Errors: 401/403 authorization or permission, 402 payment gate (block, no purchase), 429 honor bounded Retry-After, 5xx and ambiguous timeout reconcile before retry of non-idempotent sends. Reject malformed JSON, missing identity, unknown status safely. Prefer bounded response parsing, TLS, no arbitrary redirects or untrusted media URL fetch. No invented status mapping or API route. Record fixtures as synthetic or redacted with source/version.

## Follow-up extension
Internal resource contracts in SMART-FOLLOWUPS.md; verify actual route conventions. No direct provider endpoint from UI, AI or scheduler; route all sends through existing policy and outbox. Preview is side-effect free.

## Revision 1.2
Contract references are pinned in COEXISTENCE.md, TIKTOK-BUSINESS.md, GOOGLE-REVIEWS.md, X-TWITTER.md; verify exact request schemas and event authentication before implementing. No invented endpoint or provider feature; no pass-through of arbitrary platform values. Map X to twitter and reject unsupported surface operations at server boundary. Version status/capability response without breaking current direct-provider API.
