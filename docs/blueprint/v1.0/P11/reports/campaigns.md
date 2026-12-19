# الحملات

Source: V06; see reference/VIDEO-INVENTORY.md. Filters in observed visual order from right: date, channel_type, channel, campaign_name, sent_by.


OBS — 00:00–01:15: نظرة عامة على الرسائل: مرسلة، تم التسليم، تمت القراءة، تم الرد، فشلت; نظرة عامة على الحملات: مكتملة/فاشلة, المكتملة مقابل الفاشلة daily plot with hover date counts. الحملات المكتملة segmented حسب القناة / حسب المُرسل. Header campaign name search and أُرسلت بواسطة filter.
OBS — 01:15–01:50: رسائل الحملات grouped by channel, المستلمون count across campaigns; تسليم الرسائل: delivery/read/failure rates, five-series legend, خطي / تراكمي control.
OBS — 01:50–02:31: أداء الحملات table: الحملة | مُرسلة | تم التسليم | تمت القراءة | تم الرد | معدل الرد | مراحل التقدم. محادثات الحملات: الحملة | جهة الاتصال | الهاتف | الحالة | الإرسال | التسليم | القراءة | الرد. Separate pagination and no-data text.
ENG — Campaign runs/status transitions, recipient sends, stable message linkage, provider receipts, response attribution policy and unique recipient count (per campaign vs cross-campaign distinct contacts explicitly labeled). One logical send counted once despite retries. Campaign completion/failure derives from existing run state, not recipient failure alone. Define reply attribution (explicit message relation preferred; only approved deterministic window otherwise, no ambiguous matches), distinguish unsupported read receipts. Progress uses existing planned/eligible recipients if recorded, null otherwise. Phone masked if grants require. No live sends for tests.


Acceptance: reproduce section order, relative widths, header and tooltips, controls and empty state; demonstrate populated synthetic data against hand-calculated metrics, filter propagation, keyboard/mobile, deep-link and scoped negative tests. Capture before/reference/after evidence using local private reference; no screenshot assets in app.

## Owner narration — Revision 3 (binding)
R50–R52: date/type/account/name search/sent-by; real results. Message totals with status colors, completed vs failed chart showing date and actual counts/rates as applicable, grouping by channel/sender. Recipients and campaign messages by channel; daily vs cumulative delivery series, no summing percentages; tooltip changes with cursor. Separate performance and campaign conversations tables with independent row size, paging and state. Verify per-campaign response attribution and filtered totals.
