# الاستجابات / الردود

Source: V05; see reference/VIDEO-INVENTORY.md. Filters in observed visual order from right: date, channel_type, channel, user, source.


OBS — 00:00–00:55: right متوسط زمن أول رد (current/prior period, lower is better) paired with left توزيع زمن أول رد; second row right متوسط زمن الرد paired left توزيع متوسط زمن الرد. Two series legends with tooltip explanations, missing values dash. 00:56–01:21: قائمة المحادثات: جهة الاتصال | أول من رد | نوع القناة | القناة | تاريخ الفتح | زمن أول رد | متوسط زمن الرد | الواردة | الصادرة | معرّف المحادثة. Paginated empty table.
ENG — Persist reply episodes/turns matched from earliest pending inbound to next qualifying public response; no duplicate turns for multiple inbound messages before reply, no internal notes, bots separately classified. Default human-only response metric explicitly labeled, no pending turn counted as zero. Store first responder, response timestamps, channel/source/assignment attribution. Distribution bucket boundaries proposed and shared with tooltip; time units and sample counts visible. Separate response cohort (reply completed in range) vs first reply of episode and detail inclusion; no average-of-averages.


Acceptance: reproduce section order, relative widths, header and tooltips, controls and empty state; demonstrate populated synthetic data against hand-calculated metrics, filter propagation, keyboard/mobile, deep-link and scoped negative tests. Capture before/reference/after evidence using local private reference; no screenshot assets in app.

## Owner narration — Revision 3 (binding)
R48/R49: First reply measured from initial contact message, report exact eligibility and period semantics in tooltip. Show distribution of first reply and distribution of per-episode mean replies (not mislabeled raw reply durations); overall mean remains weighted by qualifying reply turns unless verified reference semantics require another explicitly labeled metric. Show conversation-level numbers with independent pagination. Test exact bucket boundaries and no reply. Match colors and interactive chart/table.
