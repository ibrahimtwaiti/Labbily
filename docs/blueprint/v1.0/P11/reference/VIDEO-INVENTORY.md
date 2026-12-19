# Source review — supplied recordings, desktop RTL light
Review method: decoded visual frames sampled at ~7–10-second intervals across all six recordings, then inspected larger selected frames around transitions, tooltip and table details. Not frame-by-frame or audio transcription. Durations ~9m30s total. Reference data largely empty; populated charts, exact formula implementation, mobile, export output and server internals not evidenced. Do not claim pixel exactness from these notes.
- V01: `20261210-1941-13.2716733(1).mp4` — دورة حياة جهة الاتصال (المراحل) — 87.1 sec; `reports/lifecycle.md`.
- V02: `20261210-1943-20.5749401(1).mp4` — المستخدمون — 61.4 sec; `reports/users.md`.
- V03: `20261210-1944-55.8935266(1).mp4` — الرسائل — 116.2 sec; `reports/messages.md`.
- V04: `20261210-1947-26.5782396(1).mp4` — المحادثات — 73.1 sec; `reports/conversations.md`.
- V05: `20261210-1949-20.9904919(1).mp4` — الاستجابات / الردود — 81.1 sec; `reports/responses.md`.
- V06: `20261210-1951-19.3298563(1).mp4` — الحملات — 151.2 sec; `reports/campaigns.md`.

## Cross-video evidence
V02 00:07–00:20: date presets آخر 7 أيام، آخر 30 يوماً، آخر 90 يوماً، هذا الربع، مخصص; two calendars, arrows, تطبيق/إلغاء. V03 ~01:50 row-size dropdown; V04 00:32–00:40 chart hover with date and color-coded values; V06 ~01:20–01:50 segmented chart controls; V01 00:30 and V04 00:24 searchable source filters. All screens show fixed header and filters while report body scrolls, narrow right contextual report navigation + global icon rail, rounded neutral panels, section headings with info icons, subtle borders, empty state with contextual text, tables with shaded headers and pagination. Use own Labbily iconography and colors, not competitor logo/support bubble/setup meter. Keep app shell intact and integrate nested report menu.

Revision 3 supplement: owner narration supplied in `OWNER-NOTES-AR.md`; this is the source for added requirements. Exact tooltips and measured visuals remain pending `PARITY-EVIDENCE.md`. Reopen original clips at implementation; if undecodable ask for exact stills.
