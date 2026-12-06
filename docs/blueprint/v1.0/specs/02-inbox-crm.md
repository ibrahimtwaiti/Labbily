# 02 | Unified Inbox, CRM & Tasks
R: S1 ص17–34 و43–78؛ S2؛ S7؛ S8. P: عقود الواجهة والتزامن التالية. لكل صف اختبار قبول؛ تحقق capability في 03.

| ID | الوظيفة | سلوك التشغيل | قبول قابل للتحقق |
|---|---|---|---|
| IN-01 | Inbox ثلاثي | قائمة المحادثات، نافذة الرسائل، تفاصيل جهة الاتصال؛ tabs Chats/Groups | تغيير المحادثة يحفظ المسودة ولا يعيد تحميل shell |
| IN-02 | List/filter | آخر رسالة تنازليًا مع channel/icon/time/unread؛ All/My/Unassigned؛ بحث اسم/هاتف؛ quick filters unread/not replied/AI/human/missed | cursor مستقر، تغير المسؤول يزيل/يضيف item، احترام القناة والدور |
| IN-03 | Advanced filters | tags/stage/segment/assignee/channel/country/source/date/custom field/campaign/ad attribution | AND/OR typed حسب المعتمد؛ نفس النتائج بين count/list/export؛ لا تسريب |
| IN-04 | Timeline | رسائل زمنية، scroll older مع anchor؛ نص/صورة/فيديو/وثيقة/صوت/قالب/unsupported placeholder | pagination لا تكرر أو تقفز الرسائل عند arrival جديد |
| IN-05 | Compose | Enter/Shift+Enter، drafts per tenant/user/conversation، drag/drop، preview متعدد/إلغاء رفع، captions حسب القناة | draft isolation، إلغاء لا يرسل، verify file size/type |
| IN-06 | Audio | record/pause/resume/playback/preview/confirm؛ mic permission | لا auto-send، فشل الميكروفون يعطي بديل مرفق |
| IN-07 | Message states | queued/sending/sent/delivered/read/failed/unknown؛ retry آمن؛ status event monotonic | duplicate receipt لا يرجع read إلى sent؛ timeout ambiguous يطلب reconcile قبل retry |
| IN-08 | Message actions | reply/quote jump+highlight، copy، reaction replace/remove، edit/delete own if provider supports | لا edit/delete محلي يدعي remote success؛ حد 15m مرجع فقط حسب القدرة الحالية |
| IN-09 | Conversation lifecycle | active/archived، blocked مستقل؛ archive contact affects linked chats، incoming reopens archived unless blocked؛ outbound لا يعيد فتح تلقائيًا | unblock restores archive flag؛ inbound blocked لا يرسل notification/AI/campaign |
| IN-10 | Assignment | contact-level assignee، assign me/member/team/agent/unassigned؛ team routing eligibility؛ AI takeover | concurrent claim يمنح واحدًا؛ revoke access فورًا؛ فصل assignee من controller |
| IN-11 | Bulk actions | tags add/remove/stage/assignee/read؛ selection capped (100 مرجع)، destructive delete confirmation+permission | dedupe contact IDs؛ per-item report؛ no silent deletion |
| IN-12 | New conversation | ابحث/أنشئ contact، اختر قناة connected، افتح موجودة دون تكرار، check template window | uniqueness tenant/channel/identity؛ disconnected disabled |
| IN-13 | CRM sidebar | تعديل اسم/هاتف/بريد/مسؤول/مرحلة/tags/custom fields؛ linked channel identities؛ open related chats | التعديل ينعكس في CRM والفلاتر دون reload |
| IN-14 | Real-time | message/contact/assignment/read state events، reconnect/replay or targeted refetch | حدث خارج tenant مرفوض؛ بعد disconnect state صحيح دون duplicates |
| IN-15 | WhatsApp groups | أهلية مسبقة، invite consent، pending/joined، team members منفصلون عن participants، group messaging and recipient costing | غير مؤهل/Coexistence لا ينشئ؛ قيود العدد والقوالب من Meta الحالي؛ لا edit/delete إذا غير مدعوم |
| IN-16 | Human AI handoff | اقتراح مسودة أو رد تلقائي حسب التعيين؛ Take over؛ notification/summary | human ownership stops outgoing AI by fencing check؛ لا إرسال draft دون confirmation |
| IN-17 | Media | conversation gallery، authorized short-lived download، attachment quarantine | non-member URL denied؛ storage tenant prefix and access validation |
| CRM-01 | Contacts | table/Kanban، create/edit/search/filter/export؛ dedup by channel identity/verified normalized phone | no merge on unverified cross-channel identity؛ drag stage safe rollback |
| CRM-02 | Custom fields | typed fields، create/edit/archive/restore، select options، usage validation | archive preserves value؛ type change requires migration/validation |
| CRM-03 | Stages | ordered pipeline، default stage، add/edit/reorder/delete with reassignment | no dangling contacts، shared ordering persisted |
| CRM-04 | Tags/segments | tenant tags، filters as saved segment، dynamic reevaluation | preview matches run; distinguish live segment from campaign snapshot |
| CRM-05 | Import | XLSX/CSV upload; map columns+values, Name/Phone required in reference; preview add/update/skip; first duplicate wins; default stage/unassigned if absent | per-row validation, first duplicate, resumable job, counts sum; no uncontrolled overwrite |
| CRM-06 | Export | scoped CSV/XLSX job, current filters, chosen fields, expiring download | CSV injection escape، audit export، permission checks |
| CRM-07 | Notes | internal notes/comments، optional one-level replies (S2)، author/time | never delivered to external customer؛ tenant isolation |
| CRM-08 | Tasks | list/by contact؛ due date/assignee/status، completion/cancel/delete distinguish، reminders؛ Google Calendar optional | no double sync؛ cancel preserves audit، due timezone handled |
| CRM-09 | Ad attribution | source/campaign/ad metadata when delivered by Meta، no inferred identity | missing attribution shown unknown؛ not fabricated |

## Rules and transactions
Contact may have multiple external identities and conversations; do not equate same name across channels. Unique `(tenant_id, channel_id, external_identity_id)` and provider message ID uniqueness as feasible. Store direction, actor, reply reference, timestamps, delivery statuses, idempotency key; record policy decisions. Mark-as-read per member versus shared state: inspect current model and choose explicitly; don't change existing semantics silently. Preserve user intent on archive and assignment. Customer messages stored as untrusted content. Provider outages: enqueue only if accepted policy, expose pending, honor retry and opt-out immediately before delivery.

## User journeys
New inbound → validate webhook → upsert contact/channel identity → open/get conversation → save message+outbox → evaluate routing → push permitted client event → employee/AI response through one owner → provider status → list update. On failure persist status, allow safe retry. Contact import → stage mapping → validation preview → explicit confirm → job → per-row outcomes → audit. Source reference template columns Name, Phone, Stage, tags, assignee, username, email (S7). Do not copy contact examples.
