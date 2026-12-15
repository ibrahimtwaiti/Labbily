# Smart Follow-ups — UX contract (AR/EN)
Reuse P12 workspace components, tokens, route loader, request cache and role-aware navigation. Place one destination under Automation: المتابعات الذكية / Smart Follow-ups. No unrelated changes to P11/P12 design. All examples synthetic.

## Screens
- Overview: active sequences, active enrollments, next due, replied, goal achieved, paused/blocked and estimated usage. Filters channel, account, stage/status, period; server-side scoped pagination. Empty state offers create sequence and connect authorized account, no external side effects.
- List: title, channel/account, version, trigger, status, enrolled, last edit; actions edit draft, duplicate, preview, publish, pause, archive, open details. Status text + icon (not color alone); confirmations for state changes and impact on running enrollments.
- Builder: name/goal → trigger/cohort → channel/account → ordered step cards with delay anchor, condition, message/purpose/template/variables → stop rules → quiet hours/caps/expiry → preview/review. AI input is optional, returns editable draft and warnings. Manual entry works without AI. Preview shows local time, sample variable substitution, allowed/blocked reason and estimate; no send. Publish requires validated draft and explicit authorized action. Use immutable published version.
- Inbox: small follow-up panel in existing conversation details, next due and enrollment state; enroll, pause, stop, resume when eligible. Explain stop reason and in-flight limitation. No composer obstruction or duplicated control; respect existing channel grants.
- Analytics: sequence funnel, reply/conversion denominator, cost, policy-block reason, failure, period and channel filters, accessible table export.

## UI acceptance
Arabic RTL and English LTR, light/dark, mobile/tablet/desktop, keyboard/focus, 4.5:1 text contrast, reduced motion, accessible dates and validation, no horizontal overflow or tooltip clipping. Unsupported features disabled with reason; no fake connected state. Protect draft during refresh and conflict; error copy localized. Browser tests use synthetic fixtures and mock providers.

## AI generation contract
Typed schema only: title, goal enum, trigger enum, steps [{delay_seconds, anchor, purpose, body or template_ref, allowed_variables, condition}], stop rules and suggestions. Limit size, step count, delays and output; reject extra action/URL/tool fields, unsupported template IDs, disallowed placeholders or prompt injection. Server validates tenant-owned templates and data. Model receives strategy text and allowed public business context, not full private conversations or secrets. Existing AI quotas and approved model settings; no external AI spend by default. Mock test path + manual fallback. AI cannot publish, send, change policy or approve templates. Suggestions are hypotheses, not claims about conversion improvement.
