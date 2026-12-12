# المحادثات

Source: V04; see reference/VIDEO-INVENTORY.md. Filters in observed visual order from right: date, channel_type, channel, user, source.


OBS — 00:00–00:47: نظرة عامة with مفتوحة/مغلقة counts, المحادثات المفتوحة مقابل المغلقة daily plot with blue/green legend, date hover tooltip shows both counts (including 0, e.g. 27 November); المحادثات المفتوحة grouped by channel. 00:48–01:13: المحادثات المغلقة grouped by user; قائمة المحادثات: جهة الاتصال | القناة | الحالة | تاريخ الفتح | تاريخ الإغلاق | أُغلقت بواسطة | أول مُسند إليه | آخر مُسند إليه | زمن أول رد | زمن الحل | الواردة | الصادرة | معرّف المحادثة. Pagination, empty state. Searchable source filter at ~00:24.
ENG — Track each open/reopen episode and close event with first/last assignment and closer at event, distinguish period event counts from current backlog and list cohort. Count messages by episode with exact boundary; links require access policy. No reconstructing previous episodes from current state alone. Contract identifies list as episodes opened or closed in window (union, distinct episode), and charts event counts independently; disclose semantics if existing product has a verified different definition.


Acceptance: reproduce section order, relative widths, header and tooltips, controls and empty state; demonstrate populated synthetic data against hand-calculated metrics, filter propagation, keyboard/mobile, deep-link and scoped negative tests. Capture before/reference/after evidence using local private reference; no screenshot assets in app.

## Owner narration — Revision 3 (binding)
R47: Openings by channel, closures by user, time/type/account/user/source scope. Capture cursor transition, marker/legend/date values and text color from V04; assert hover, keyboard and touch equivalents, reduced motion. Row count control, no missing list columns. Test reopen and historical assignment.
