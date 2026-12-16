# Provider contract freeze · 2026-12-16 UTC

## Provenance and scope

[Source register](../SOURCES.md) covers the provider claims reviewed Dec 13–16. On Dec 16 direct documentation retrieval returned 403. The [official SDK revision](https://github.com/zernio-dev/zernio-node/tree/2ea0b9405ac3f4917118362aee9f12864e0be3a1/src/generated) and npm @zernio/node 0.4.208 (published 2026-12-15 19:15 UTC) matched byte-for-byte for both generated V1 files. Reproduce with npm pack --ignore-scripts and compare archive members against that Git revision. No SDK installed. SHA-256:

- npm tarball 8c3bec243930224bc2e971da6a748a1e1a6684d01b53468aa9d2778a88ce764a
- sdk.gen.ts a381bb22a5cd5acd1f761f48a27bd9550dde0f2556a5d7d1bf612099cf88f98c
- types.gen.ts c5aa8a673759418d4141c81b5cef724c3791700b095a0d9f5b5ddbc673226c10

These are the OpenAPI-derived operations and types pinned for local use. Raw OpenAPI version, account behavior, region and prices remain unverified. Recompare the raw schema and provider terms before external use. The [fixture](twitter-v1.json) is synthetic. No observed provider traffic.

## Versioned operations

All routes below are relative to /v1. Bind a server-owned profile and immutable account to the tenant. Compare the account and profile on every result, also for aggregated list responses.

| Operation | Required local subset | Limits and decision |
|---|---|---|
| GET /connect/twitter | profileId, fixed redirect_url | Encoded callback ≤258 characters, OAuth state ≤500. Verify fresh single-use session, consent, ownership and GET /accounts/{accountId}/health. Rejection, expiry and replay cannot create bindings. |
| GET /inbox/conversations | platform twitter, accountId, cursor, limit | V1 updatedSince does not filter. Use bounded cursor scans. No render polling. |
| GET /inbox/conversations/{conversationId}/messages | accountId, cursor, limit | Maximum 100. Read-only. Require dm.read. Legacy DMs only, encrypted X Chat may be absent or one-sided. |
| POST same messages path | accountId, message | Require dm.write and eligible inbound recipient. Text only. No new thread. |
| GET /inbox/comments and /inbox/comments/{postId} | accountId, cursor, limit | Verify tweet.read and thread access. A reply ID may yield only its children. |
| POST /inbox/comments/{postId} | accountId, message, commentId for nested reply | Require tweet.write, verified author/mention and thread rules, exact human approval. Idempotency-Key bound to path, body and credential for 24h on success. Reconcile before any retry. |

The SDK does not establish X-specific weighted text limits, all required OAuth scopes, per-post exceptions or every event's eligibility. Deny unknown grants and unsupported attachments. Generic message.received, message.sent and comment.received schemas do not guarantee X events. X comment polling for provider automation is disabled in this SDK's automation notes. Require metered reconciliation, no automatic reply. Budget per page, user and post lookup, DM read/write, comment read/write and independent provider sync. Monthly 402 twitter_passthrough, prepaid insufficient_balance, usage_limit_reached and missing grants are separate decisions. A connected account can still lack funds. No payment or retries on refusal.

## Existing implementation and gaps

service.capabilities permits direct WhatsApp, Instagram, Messenger and webchat. Media, receipt and reply windows differ. TikTok is blocked. Preserve direct handling and old IDs. service_channels.readiness scopes settings by tenant, service_oauth consumes state, service.provider_request enforces local-only before secrets and circuit/quota controls. service_health projects tenant inbound, outbound, media and agent jobs. service.policy and send_outbox recheck consent, window and dispatch. Add profile ownership, grants, surface permissions, scoped event deduplication and cost reservations before extending those flows. No automatic migration.

Apply [matrix](../CAPABILITIES.md) conditionally. Meta replay may cover at most 500 conversations and 500 historical messages each, read without webhooks. Separate WhatsApp Cloud and QR coexistence from sandbox. Telegram bot only. TikTok Business eligibility, 48h and 10-reply ceiling require evidence. Google location reviews use GET /inbox/reviews and POST or DELETE /inbox/reviews/{reviewId}/reply, never private DMs.

## COMMERCIAL_BLOCKED · written confirmation outstanding

All [commercial decisions](../COMMERCIAL-READINESS.md) remain open. Provider must substantiate Meta status independently, entity/region, customer KYC and WABA verification, reseller and branding rights, ownership, exit portability, taxes, card requirements, spend ceilings, pricing and sync exposure. No inference of Labbily certification. Legal review must cover DPA, subprocessor and location list, transfers, data retention, deletion/export deadlines, incident notification, recovery and SLA. Owner must approve each pilot, spend and test identity separately. No customer data until cleared.
