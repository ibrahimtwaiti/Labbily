# Follow-up policy and dispatch safety
Policy is computed by existing shared provider policy service. Treat external contracts as versioned and verify current provider/account/region eligibility at P13.1 and again at execution. A user reply may open a service window but does not automatically prove marketing consent. Account-level payment, KYC, provider and platform restrictions still apply.

| Channel | Default allowed path | Outside default window |
|---|---|---|
| WhatsApp | Free-form inside 24h from last qualifying customer message, if purpose/consent and account policy permit | Approved active template for account/language/category with required consent and budget; otherwise block. Never misclassify marketing as utility. |
| Instagram/Messenger | Standard 24h window from qualifying customer action | Block automated follow-ups by default. Special advertising-origin windows or official marketing-message programs are disabled until verified per channel, account, opt-in and provider; no HUMAN_AGENT automation. |
| Telegram | Existing accessible bot chat, user initiated/authorized contact and platform limits | No Meta window; verify recipient capability, suppression and provider policy. Never initiate unauthorized contact. |

Meta's Sep 28 2026 changelog describes an up-to-seven-day window for certain ad-origin conversations. Do not infer eligibility from generic timestamps or enable this exception automatically. Zernio documents limited eligible-WABA utility text variants; keep them off until proven. Safe default remains approved templates outside WhatsApp window. Free-form inside a window may still count toward provider usage; not all templates are free.

## Eligibility decision (fail closed)
At schedule and immediately before transport, evaluate tenant enabled and permitted actor/automation; enrollment and immutable version/fence current; verified account/recipient/channel and health; stop/cancel/reply/goal/human state; opt-out and consent evidence by purpose; platform messaging window based on trusted qualifying events; template approval/language/parameters/category if needed; quiet hours and expiry; contact/account/tenant/global quota and budget. Missing capability/consent/window proof, clock anomaly or stale template => block, never silently downgrade. Use UTC and IANA timezone; DST nonexistent time shifts to next valid instant, ambiguous time choose earlier occurrence once; no duplicate run. Deterministic reason code (e.g. REPLIED, OPT_OUT, GOAL_REACHED, WINDOW_CLOSED, TEMPLATE_REQUIRED, TEMPLATE_UNAPPROVED, QUIET_HOURS, BUDGET_EXCEEDED, ACCOUNT_DISCONNECTED, CAPABILITY_UNKNOWN).

## Atomicity and races
Reuse existing DB/outbox: claim transactionally, compare-and-set enrollment revision/fence and step idempotency key; serialize stop/eligibility transitions against dispatch decision using existing locking convention. Recheck immediately before bounded transport. Do not hold a DB transaction over network I/O unless existing architecture explicitly requires a safe design; document unavoidable race between final check and provider acceptance. Cancellation committed before dispatch decision prevents call; already dispatching/accepted is honest in-flight/accepted, no recall guarantee. Late receipt cannot schedule next step for cancelled/expired enrollment. Duplicate delivery events must not double count or trigger. Timeout after possible acceptance or missing provider ID => unknown/reconciliation, no blind resend. Known safe 429/transient rejection => existing bounded backoff plus Retry-After; recheck all policies. Never switch providers automatically. Audit stop reason and time without content.

## Sources verified 2026-12-13
- https://developers.facebook.com/docs/messenger-platform/send-messages/ — standard messaging window and human interaction.
- https://developers.facebook.com/documentation/business-messaging/instagram-messaging/changelog/ — ad-origin exception.
- https://developers.facebook.com/docs/messenger-platform/marketing-messages — separately eligible opt-in program.
- https://docs.zernio.com/platforms/whatsapp — WhatsApp template/window baseline.
- https://docs.zernio.com/platforms/whatsapp/inbox — error and inbox semantics.
- https://docs.zernio.com/changelog — possible eligible utility variants; not enabled.
- https://docs.zernio.com/pricing/whatsapp — fees vary by category/recipient and delivery.
No real account eligibility checked. Do not infer commercial approval from documentation.

## Revision 1.2
Coexistence phone-origin human reply and external thread takeover pause automatic dispatch by default; see COEXISTENCE.md. TikTok: eligible existing incoming DM only, 48h and at most 10 replies from latest user message, durable account/conversation cap with final policy checks; no proactive messages. Google Reviews and X are ineligible for automatic Smart Follow-ups in this plan. X manual replies follow X-TWITTER.md. Public review is not consent to private messaging. Unknown capabilities fail closed.
