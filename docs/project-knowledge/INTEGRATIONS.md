# External integrations

## 29 November workspace transformation

Provider settings and account integrations remain protected by the existing server-side roles. Their screens now load on demand inside the provider workspace. A successful UI test, signed fixture callback or generated ticket is evidence about the application path. Official upstream permissions, delivery and token renewal, real model behavior and actual payment settlement each require their own authorization and evidence. [Testing](../../LABBILY_TESTING_REPORT.md) · [Operational gates](../../LABBILY_DEPLOYMENT_READINESS.md)

## Earlier record

## Meta
WhatsApp Business Platform Embedded Signup / Cloud API; WABA and phone IDs, onboarding, lifecycle, templates, media, statuses, signature validation, retry and dedup. Messenger, Instagram, Pages, catalogs, Lead Ads and Marketing Insights documented with separate eligibility/scopes/permissions; ad insights read-only. Real permissions, app review, Tech Provider status, verification and business/account eligibility must be established from authorized Meta account. A local OAuth or signed fixture is not proof of actual grant. Never call unofficial message APIs or store user access tokens in browser/Git. Revoke/disconnect and test reauthorization; do not retry uncertain external sends blindly.
## OpenAI
Prefer cost-effective models for standard customer responses with human escalation. Select via provider control, verified model IDs/prices, tenant-specific policy/budget, token ceilings, caching where supported, appropriate reasoning level, published knowledge retrieval, structured tools/validation. Test Arabic customer-service quality and safety on synthetic/consented samples; track per-company tokens/cost and Meta charges separately. Proposed benchmark 500–1000 scenarios, not executed or a binding model choice. No paid test or live customer content without authorization. Current implementation model/provider support must be read in agent_engine/runtime_configuration, not inferred from desired feature list.
## Storage / email / workers
R2 private media and backups documented; validate server-side file validation (no malware scanner, owner decision 2026-12-12), signed private reads, retention, restricted credentials and restore separately. SMTP test previously reported; durable sender configuration and notifications need current verification. Worker/Neon scheduled drain documented; verify queue age and retries. External appointment/order actions must use approved endpoint, data minimization, signed calls, action approval, idempotency and timeout handling.
Refs: [provider integrations](../PROVIDER_INTEGRATIONS_AR.md), [Meta readiness](../meta/META_READINESS_AR.md), [API ops](../meta/API_OPERATIONS_AR.md), [completion ops](../meta/COMPLETION_OPERATIONS_AR.md), [agent studio](../AGENT_STUDIO_AR.md).

V1.3 includes local WhatsApp drafts, provider submission/sync controls and a bound-WABA cost query. Mock transport verifies cost currency and missing values. Bulk campaign dispatch, official account approval, delivery and live invoices remain outside the recorded tests.
