# Metric contract v1 · P11.1

Use METRICS.md with the following engineering choices. Counts represent observations. Mark windows predating schema 38 partial, even when an older canonical record exists. Do not invent actor, subtype, assignment or historical source. Local calendar boundaries are inclusive dates converted to half-open UTC seconds. Previous periods have equal local day count. Durations use elapsed seconds, not business hours.

| Stream | Identity and clock | Attribution and exclusions |
|---|---|---|
| Contact | created once per contact, stage changes use history ID, archive and restore alternate under the contact lock | Standard initial new, customer won, uninterested lost. Only a single linked conversation can establish assignee and account at transition. Source is independent of channel. Archive duration uses contact creation to the first observed archive per contact in the period. |
| Ticket | ticket and revision. First opening or reopen starts an episode, first transition into resolved or closed ends it | Actor on interactive change, system or workflow otherwise. Assignments preserve event time. Unknown pre-migration openings stay unknown. |
| Public message | message ID or campaign recipient and step. Dispatch time for outbound, provider occurrence for inbound | Snapshot origin and template category on first dispatch. Exclude notes. Only confirmed public human dispatch ends a pending inbound turn. Use dispatch time after confirmed acceptance, including the first inbound of consecutive messages. |
| Receipts | existing account, provider ID, status and instant, observed at query time | Count read as delivered only on WhatsApp and Messenger. Give send, receipt and failure denominators separately. No inferred reads. |
| Campaign | run state by campaign, revision and transition. Delivery by distinct recipient and step | Sender is launched_by. Only explicit provider reply context bound to the same identity, account and organization qualifies. A sequence stop alone does not imply attribution. |

Migration 039 creates additive tables and indexes with no historical replay. Deletion cascades from authoritative contacts, tickets, messages, campaigns and users. The ticket composite FK enforces tenant identity without a second tenant row lock during concurrent quota consumption. Rollback uses the previous code on the expanded schema, retaining all facts. A gap while old writers run requires marking coverage partial. No production migration is authorized.
