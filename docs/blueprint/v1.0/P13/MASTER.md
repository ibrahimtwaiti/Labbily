# P13 master plan — Zernio + Coexistence + Smart Follow-ups P13_REVISION
**Goal:** add an optional external communications adapter for Labbily, not a replacement SaaS. P13 follows P12 engineering and design improvements. Keep the existing FastAPI/static SPA/Neon PostgreSQL architecture, existing local SQLite tests, existing queue and provider policies. Preserve P11 metrics and accepted P12 design.

## Scope
WhatsApp first (sandbox, templates, text, approved media, interactive replies, opt-in/24h, statuses, health, disabled production onboarding); Instagram DMs, Facebook Messenger and Telegram second; TikTok Business replies/comments and Google Business reviews as conditional separate surfaces; explicit Coexistence mode; X private inbox and authorized public thread replies via Zernio; normalize to current conversations, contacts, automations, AI handoff and reports. Provide scoped onboarding, provider console, usage limits, fair queueing, monitoring, reversible per-account cutover and export. Build mocked paths even if live eligibility unavailable.

## Non-goals
No replacing direct Meta; no automatic failover between send providers; no calls, SMS, social publishing, ads, new billing product, wholesale CRM redesign, new hosted infrastructure or public marketing changes. No partner badge or claim of independent Meta approval. No customer production connection, payment card, purchase or external send without separate authorization. Provider eligibility and real legal operation remain unresolved.

## Milestones
P13.0–.2: phase setup, research, adapter/data contract. P13.3–.4: scoped connection and verified webhooks. P13.5–.7: WhatsApp and other channels. P13.8–.10: UX, automation and cost/reporting. P13.11–.12: performance and migration safety. P13.13–.16: Smart Follow-ups domain, dispatch, UX/AI and analytics. P13.17–.19: Coexistence, TikTok Business and Google Reviews. P13.20–.21: full validation and handover of all scopes. See workpacks.json and REQUIREMENTS-MATRIX.json for exact requirements.

## Success definition
118 traceable requirements, 22 workpacks, 22 quality gates; all local requirements verified with candidate-bound evidence, and external-dependent claims marked blocked/unverified unless proven. No new security high/critical issues, no unexplained regressions, no unauthorized spending. A successful sandbox is not a commercial certification. No P12 regression, no unreviewed production change.

## Smart Follow-ups
See SMART-FOLLOWUPS.md. Provider-neutral automated sequences with human-reviewed AI drafting, explicit consent and channel policy, stop on reply/goal, durable scheduling, quotas and analytics. Existing automation and outbox remain authoritative. Feature default off. No claim of actual implementation.

## Revision 1.2 scope decision
See CHANNEL-EXPANSION.md for the exact allowlist, scope exclusions and history preservation. X-TWITTER.md governs X integration, authorization, usage and recovery. See MOTION-DESIGN.md, UX-CONTRACT.md and EXPERIENCE-TESTS.md for mandatory Enterprise SaaS experience acceptance in each pack. Coexistence is an explicit mode; no groups/calls; historical sync only if supported. TikTok and Google have distinct policy contracts.

## Traceability
P13.1, .3, .4, .7, .8, .10 and .20 own X-specific Z089–Z096. Each P13.N also owns one experience requirement Z(097+N), linking the original technical outcome to UI state, user action, motion and observable evidence. P13.8 builds shared surfaces and P13.20 checks integrated results. Neither substitutes for per-pack acceptance. The native phase key remains P13.
