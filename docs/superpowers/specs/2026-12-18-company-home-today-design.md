# Company home "Your day" strip (P15.4 B): design

Owner approved on 2026-12-18 with one change: no greeting ("بدون التحية"). The setup progress bar from the mockup is
dropped too, since the approval listed only the name, date, team availability and four tiles.

## What the member sees (top of Home, above the P11 dashboard, which stays unchanged)
- A line with the member's name, today's date in the organization's time zone, and "N of M members available".
- Four tiles, each a link, counting the signed-in member's own work (not the team's, so they do not repeat the P11 action center):
  1. Conversations waiting for my reply → Inbox. Same rule as the inbox "mine" + "not replied" filters; an internal note is not a reply.
     Shows how long the oldest has waited.
  2. My tasks today → Tasks. Open tasks due today (organization day), overdue count, next due time.
  3. Unread notifications → opens the notification panel.
  4. My channels → Channels: logos with a state dot and working/needs-reconnection counts. Only for members with the
     settings permission (admins); others see three tiles.
- Roles: admin, supervisor, sales (those with the inbox permission). Readers have no Home.

## Endpoint
`GET /api/v2/home/today` (permission `inbox`, own tenant and own user):
`{date, zone, conversations:{waiting, oldest_at}, tasks:{today, overdue, next_at}, notifications:{unread}, team:{available, total}}`.
Availability = active inbox-role members with `accepting=1`. No bodies, titles or names of others. Channels reuse
`GET /api/v2/channel-health`.

## Approaches
- Small personal strip above the P11 board (chosen): P11 MASTER keeps the overview on the shared metric registry; this adds
  no analytics, only live personal counts.
- Rebuild Home: conflicts with the accepted P11 overview and personalization.
- New widgets inside the P11 board: would need registry metrics for per-user snapshots; more cost for the same result.
