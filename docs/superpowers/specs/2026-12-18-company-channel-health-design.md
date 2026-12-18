# Company channel health (P15.4 A): design

Owner approved the mockup on 2026-12-18 ("نعم اوافق").

## Intent
A company admin learns that a channel stopped working before customers notice. Today a broken channel shows only as a small
"needs attention" pill deep in the app directory, and the existing reauthorization notification opens nothing.

## What the admin sees
1. **"قنواتي / My channels"** at the top of Channels & Apps, replacing the decorative fan when at least one account exists.
   The app directory below is unchanged.
   - Summary pills: N working, N quiet, N need reconnection (and N pending when present).
   - One card per connected account (Meta direct and Zernio): logo, label, channel name, source, status pill, one explanatory
     line, last inbound and last outbound time, a 7-day inbound+outbound sparkline, and actions:
     "إعادة الربط / Reconnect" for a broken account (opens that channel's connector), "إرسال رسالة اختبار / Send test
     message" (simulation only; never a live send) and "التفاصيل / Details" (the existing connector or simulation panel).
   - After a test message: a confirmation line inside the card (`role=status`).
2. **Alert bar** on Home and Inbox, admins only, when at least one account needs reconnection; button "Reconnect" opens the
   channels page at that card. Dismissable; the dismissal is keyed by the set of broken account ids, so it returns only for a
   new failure.
3. **Notification**: the existing `alert_channel_reauthorization` notification (kind `channel`, once per day per account)
   now opens the channels page at the broken card when clicked.

## Status rules (server)
- `broken`: `state='reauthorize'` (or the Meta grant health is `invalid`/`expired`).
- `pending`: `state='unverified'`.
- `quiet`: not broken or pending, the account had inbound messages on at least 12 of the 14 days before the last 48 hours,
  and no inbound in the last 48 hours. Warning only; it does not raise the alert bar or a notification.
- `ok`: everything else.
Disconnected accounts are not listed.

## Endpoint
`GET /api/v2/channel-health` (permission `settings`, own tenant only):
`{checked_at, summary:{ok,quiet,broken,pending}, accounts:[{id,channel,label,source:'meta'|'zernio'|'direct',status,
last_inbound_at,last_outbound_at,week:[7 ints, oldest first],week_total}], simulation:bool}`.
Times are epoch seconds from `service_messages.occurred_at`. No message bodies, tokens or provider ids.
`POST /api/v2/channel-health/{account_id}/test` (permission `settings`, own tenant, simulation only, else 409
`simulation_only`; unknown or other-tenant account 404): records nothing customer-facing, writes an audit row
`channel.test_message`, returns `{ok:true, simulated:true, at}`.

## Approaches
- **New tenant-scoped endpoint (chosen)**: one query set, includes Zernio, testable for isolation.
- Extend `/api/v2/accounts`: it deliberately excludes Zernio and feeds the operations view; widening it risks that view.
- Compute in the browser from existing endpoints: no per-day message counts are exposed; would need message bodies.

## Non-goals
No live sends, no new provider calls, no change to how accounts break or recover, no provider-side view.
