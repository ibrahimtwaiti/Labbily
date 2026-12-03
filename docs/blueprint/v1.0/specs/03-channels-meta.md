# 03 | Channels, Meta, WhatsApp & integrations
R: S1 ص101–120 و125–244؛ S2 public channel/template/webhooks. P: adapters and provider controls. Current provider requirements/prices/eligibility are G and must be verified against official provider docs at implementation time; this package does not claim current Meta approval.

| ID | Scope | Functional behavior | Acceptance |
|---|---|---|---|
| CH-01 | Channel directory | list connected/disconnected/limited/pending; connect/manage, health/quality/last sync/diagnostics; role-filtered | disconnect revokes tokens/grants/jobs safely, preserves history unless explicit purge |
| CH-02 | Meta Embedded Signup | auth state nonce/expiry, exact redirect, exchange server-side, capture business/WABA/phone IDs and permissions; subscribe webhooks; verify connectivity | tampered state denied; retry idempotent; no token in frontend/log; test sandbox and review gates |
| CH-03 | WhatsApp API/Coexistence | eligible phone setup vs existing app; separate capability flags; history/contacts sync only approved, progress/errors; contact sync controls | no assumption groups supported on coexistence; initial/imported duplicates handled; opt-in for data sync |
| CH-04 | Account health | WABA verification, display name/quality, messaging limits, payment state, restriction notices | display provider state+timestamp, unknown not green; no fake verified badge |
| CH-05 | Templates | list/library/create/edit/submit/preview, language/category/components/variables, approval/quality/status sync; only usable approved version sent | wrong parameter count/locale/template state rejected before send; Meta decides approval |
| CH-06 | Policy engine | free-form window 24h from last inbound where applicable; outside uses valid template; consent, business/marketing limits, group capability, attachment types | server enforcement for human, AI, workflow, campaign, API; test expiry boundary; template alone does not open freeform window |
| CH-07 | Messenger/Instagram | OAuth account/page/professional eligibility, channel grants, webhooks, messages/attachments/comments if eligible | provider-specific identities/time windows/permissions; no WhatsApp rules blindly imposed |
| CH-08 | Website widget | create/configure style/greeting/domain/launcher and install snippet; visitor sessions, chat inbox, offline notice; WhatsApp link/button settings | domain allowlist, public endpoint anti-abuse, no provider admin token in snippet; do not alter Labbily marketing site |
| CH-09 | Social comments | eligible Meta post comments, reply rules/private reply only permitted, attribution | suppress duplicate callbacks, validate ownership+permissions |
| CH-10 | API keys | name, scopes, create/reveal once, revoke/rotate, last-used audit | org derived from auth not body; least privilege; key hash or secure vault, never reveal again |
| CH-11 | Webhooks | subscriptions/event list/HTTPS target, secret once, signature timestamp, replay check, delivery log, bounded retries/deactivation policy | egress allowlist/SSRF check + DNS revalidation; secret rotation and duplicate test |
| CH-12 | Integrations | n8n via public API/webhooks; Google Calendar tasks OAuth; external registry | no need n8n SaaS dependency for core; credentials scoped; revoke removes access; loop prevention |
| CH-13 | Ads | CTWA attribution and connected ad accounts as approved | store raw provider identifiers safely, no scraping or unapproved data |
| CH-14 | Meta errors | map codes 131051/131060/131026/131031/131042/131049/130472 from S1 to user-friendly categories; transient vs permanent/policy | permanent errors not retried blindly; unknown status reconcile; show actionable hint and request ID |

## Adapter contract (P)
`capabilities(channel, actor, target) -> flags + reason + checked_at`; `send(intent, idempotency_key) -> provider_message_id/status`; `parseWebhook(raw, headers) -> normalized events`; `verify`, `connect`, `disconnect`, `syncHealth`, `syncTemplates`. Policy is server authority. Feature flags prevent showing unsupported edit, group, call, reaction, read receipt, media caption. Payment processing for Meta remains distinct from platform billing. No direct request to Flovoo services or dependence on its API keys.

## External release gates
Meta app business verification and applicable app review/advanced access/permissions, webhook challenge/signature, provider account eligibility, test real inbound/outbound with consent, template and delivery status, disconnect/reconnect. Any unavailable gate = blocked live feature, not mock success. Separate sandbox credentials from production; no unsolicited campaign tests.
