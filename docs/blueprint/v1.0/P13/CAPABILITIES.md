# Capability matrix (planning baseline)
D = documented by provider, not live tested; S = sandbox limited; C = conditional on account/permissions/verification; — = not a P13 promise. Gate each action in server and UI. Source ledger in SOURCES.md.

| Capability | WhatsApp sandbox | WhatsApp own number | Instagram | Messenger | Telegram |
|---|---|---|---|---|---|
| Text receive/reply | S | D/C | D/C | D/C | D/C |
| Templates | locked sandbox_start | D/C | — | — | — |
| Media | verify sandbox subset | D/C | D/C | D/C | D/C (bot limits) |
| Interactive | S | D/C | verify type | verify type | verify type |
| Sent/delivered/read/failed | verify events | D/C | subset, verify | subset, verify | subset, verify |
| Existing history | — | verify coexistence/import | bounded async import D/C | bounded async import D/C | verify; no personal account |
| Hosted connection | sandbox session | D/C Embedded Signup | OAuth C | Page OAuth C | bot C |
| Coexistence | — | D/C; limits differ | — | — | — |
| Bulk campaign | — | C (consent/templates/cost) | not assumed | not assumed | not assumed |
| Comments/engagement | — | — | limited beta, out of scope | out of scope | out of scope |

Documented WhatsApp coexistence has lower throughput (20 msg/s) and no Groups API/calling; verify current caps. Sandbox: one active phone, 50 outgoing messages/day cap per user as documented (verify exact meter), 7-day activated session, only locked start template; free-form inside customer service window. No campaign or load test. Instagram/Facebook history can be replayed asynchronously without webhook; import separately, suppress automation and unread increments. No channel promised equivalent support until contract and test evidence.

## Follow-up capabilities
Default channel matrix and conservative exceptions in FOLLOWUP-POLICY.md. Unsupported or undocumented features fail closed, not fake parity. No automated HUMAN_AGENT use.

## Revision 1.2 channel additions
| Surface | Supported plan | Not promised |
|---|---|---|
| WA Coexistence | eligible QR signup, source-aware echoes, bounded consented history where exposed, health | complete history, groups/calls, simultaneous competing providers |
| TikTok Business | eligible inbound DM/reply (48h, max 10), supported public comments | proactive DM, all regions, publishing/ads |
| Google Business | per-location reviews and public reply management | DMs, automated sequences |
| X / Twitter | D/C hosted connect, eligible private DMs and public thread replies, sync health and metering | complete encrypted history, autonomous outreach, generic publishing, guaranteed delivery receipts |
See CHANNEL-EXPANSION.md and specific contracts. All documented capability claims require account verification before live enablement.
