# Smart Follow-ups — product and engineering contract
Status: authored scope, not implemented. Inspired by owner screenshot: connect messaging channels, describe a follow-up strategy, convert it to scheduled messages. The screenshot also describes the standard 24h window; it is a product reference, not the authority for channel policy.

## Product boundaries
One destination in Automation, a simple sequence editor rather than a second graph engine. Existing CRM, inbox, workflows, AI agents, campaign policy, provider gateway and jobs are reused. No provider SDK in UI, no new queue service, no independent customer store. Zernio first, direct Meta parity through shared contracts, Telegram only when capability verified. No implicit cross-channel fallback, bulk unsolicited messages, or external sends by default. Feature off per tenant, operator kill switch and per-account limits.

## Journeys
1. Admin selects channel/account, trigger, goal and eligible contact cohort; writes manually or asks AI for draft. Review each step, delay, template, variables, cost and policy preview. Explicit publish creates immutable version. Preview never sends.
2. Event (inbound, no response to last business message, stage change, booking reminder, manual enrollment or workflow action) enrolls eligible contact. Define anchor per trigger: last qualifying inbound/business event or booking instant, never reset service window on business sends. Only published versions can enroll. Suppress duplicates, respect consent and existing active campaigns. No mass enrollment by default.
3. Scheduler computes due dates from versioned delay rules (relative to trigger or previous accepted step, explicitly chosen), IANA timezone and quiet hours. Deferral cannot exceed sequence expiry, service window, consent or cost limits; choose blocked/skipped/expired state when appropriate. Resume never flushes overdue steps as a burst.
4. At actual dispatch verify current tenant grant/account/recipient binding, latest inbound, opt-out, goal, human takeover, quotas, template state, health and capability. If eligible, reserve quota and use existing outbox. Stop future steps on qualifying reply/goal/opt-out/cancel. A message already accepted by provider cannot be recalled; show honest in-flight state.
5. Inbox shows next due time, sequence, reason and pause/stop; authorized user may resume only after fresh eligibility. Reports distinguish accepted from delivered and estimates from actual. Human handoff pauses automation by default; opt-out is sticky until explicit documented renewed consent.

## Conceptual domain (names proposed, map to actual schema first)
- Sequence: tenant, id, state draft/published/archived, channel/account binding, title, trigger, goal, expiry, caps, timezone policy. Version: immutable content/revision; Step: ordered delay anchor, purpose, text or approved template reference, language, variables and condition. Enrollments reference exact version and account/contact/recipient/conversation.
- Enrollment: active/paused/stopped/completed/expired, current step, policy version, source event ID, next due UTC, revision/fence counter, stop reason. Unique active enrollment per tenant/account/contact/sequence; explicit new run ID for allowed re-enrollment with cooldown. Event dedupe by scoped trusted provider/internal ID. No implicit re-enrollment after reply.
- Step occurrence: pending/claimed/dispatching/accepted/delivered/failed/blocked/skipped/cancelled/unknown; unique scoped enrollment + version + step + occurrence ID; attempt and lease/fence, scheduled and accepted timestamps, provider message ID if available. Separate receipt facts for late/out-of-order status; do not regress delivered state. No blind retries of unknown outcomes.
- Consent/suppression: reuse authoritative contact preferences, channel/purpose, proof reference and revocation time. No message text or phone in operational logs. Deletion uses existing erasure semantics, cancels queued work and removes or anonymizes report facts as required.
- Audit: scoped actor/event/reason, version, request/correlation ID and timestamp, no secrets or raw customer content. All object reads/writes/exports/job effects checked by tenant, account and RBAC, never trust browser tenant parameter.

## Proposed internal API surfaces
Use actual service API conventions, not promised paths: list/read/create/update draft (optimistic version), preview, publish/archive, list enrollments, enroll/pause/resume/stop, metrics/export. Mutations require existing CSRF/auth/grants and idempotency where needed. Return stable reason codes, not provider internals. No direct external send from UI or AI. No mutable edit to running versions; stop and re-enroll explicitly if needed. Migration additive and reversible via flag; do not delete customer data to roll back.

## Initial conservative defaults (product proposals)
Maximum 3 steps per sequence, 1 automated follow-up per contact/account per rolling 24h across sequences by default, 72h maximum sequence duration, 09:00–20:00 tenant local quiet-hour policy (editable only within approved rules), no paid template sends until authorized, stop on first customer reply, human takeover pause, no re-enroll without explicit trigger and cooldown. Existing stricter caps win. Tests use injected clock, not sleeps. See FOLLOWUP-POLICY.md, FOLLOWUP-UX.md and FOLLOWUP-ANALYTICS.md.

## Implementation order
P13.13 domain/policy → P13.14 scheduler/dispatch → P13.15 UI/AI → P13.16 reports/load → P13.17–P13.19 channel expansion → P13.20 integrated gate → P13.21 handover. If P13 already active, reconcile via native LTEES, preserve historical progress. No new service, dependency or cost without authorization.

## Revision 1.2
P13.17–P13.19 extend channel policy and integration before P13.20/P13.21. Reuse same scheduling/dispatch state and reports; phone-origin human handoff pauses future sends; TikTok reply-only constraints enforced; reviews and X are manual-reply surfaces outside automatic sequences in this revision. No new scheduler.
