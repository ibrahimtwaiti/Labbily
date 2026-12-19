# الرسائل

Source: V03; see reference/VIDEO-INVENTORY.md. Filters in observed visual order from right: date, channel_type, channel, user.


OBS — 00:00–00:40: الرسائل الواردة count across channels, الرسائل الصادرة count, تفصيل الرسائل الصادرة segmented options حسب القناة / حسب المصدر / حسب النوع / حسب النوع الفرعي. 00:40–01:05: أداء القوالب (sent vs failed by template category); حالة تسليم الرسائل الصادرة cards: مرسلة، معدل التسليم، معدل القراءة، معدل الفشل; legend and time series. Reference explicitly describes tracking status up to 30 days after send and read receipts disabled affecting observed counts; this is reference behavior, not a provider guarantee.
OBS — 01:05–01:56: سجل الرسائل الفاشلة with columns التوقيت | المصدر | المستخدم | جهة الاتصال | القناة | النوع | المحتوى | الخطأ; empty icon/message, pagination and row count selector (10 default, more sizes visible). Hover explanatory tooltips and scroll.
ENG — Canonical message direction, origin (human/automation/AI/campaign/system/unknown), content type/subtype, template id/category at send, unique logical message vs attempts, provider status evidence and failure ledger. No internal notes counted. Status semantics and 30-day reporting horizon configurable only after existing policy/provider contract review; never promise provider completeness. Mask payload preview and error detail by grants; sanitize and link to authorized conversation. Filter user by actor, not current ticket assignee.


Acceptance: reproduce section order, relative widths, header and tooltips, controls and empty state; demonstrate populated synthetic data against hand-calculated metrics, filter propagation, keyboard/mobile, deep-link and scoped negative tests. Capture before/reference/after evidence using local private reference; no screenshot assets in app.

## Owner narration — Revision 3 (binding)
R45/R46: Incoming breakdown by channel type. Outbound groups channel/source/type/subtype, including recorded WhatsApp template subtype/category; template performance per actual template across matching sends (category rollup if shown). Include sent count and delivery/read/fail counts/rates with reference semantics/colors. Failure ledger each qualifying failed logical send; pagination page-size control. Test retries, late receipts, unsupported channel, failed-only filter and template changes.
