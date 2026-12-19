# P13_REVISION · channel scope
Allowlist — WhatsApp (Cloud and Coexistence), Instagram Direct, Facebook Messenger, Telegram bot, TikTok Business, Google Business Profile reviews and X (Twitter) via Zernio. Preserve historic records and direct Meta. No arbitrary platform passthrough. X-TWITTER.md specifies account binding, private DMs, human-approved public replies, recovery and cost controls.

## Capability semantics
- WhatsApp Coexistence: one eligible number retained on Business app and Cloud API; use documented Zernio Embedded Signup QR path, never emulate WhatsApp Web. Provider describes 20 msg/s ceiling and no groups/calling in this mode; verify per account. History/contact sync depends on consent, eligibility and actual available provider contract. Do not promise entire history.
- TikTok Business: documented DM eligibility is Business account connected through Business app, signup outside EEA/Switzerland/UK, DMs enabled; replies only, up to 10 in 48 hours after last user message. Enforce conservative limits and reject unknown eligibility. Comments public, not private message; no publishing/ads.
- Google Business: list/reply/delete reply as documented, `review.new` / `review.updated`; no private messaging, no follow-up sequence. Public AI draft must be reviewed before publication. Multi-location scoped access and review-specific metrics.
- Core direct providers remain; no automatic cross-provider sends or hidden migration. No extra provider costs without permission. Existing local tests/mock first; external eligibility and live pilot separate.

## Delivery order
P13.1–P13.10 include the X contract, connection, ingestion, messaging, UI and usage. P13.17 Coexistence, P13.18 TikTok, P13.19 Google Reviews, P13.20 integrated validation, P13.21 handover. Reconcile changes against active evidence without altering historical checkpoints.
