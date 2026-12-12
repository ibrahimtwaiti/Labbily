# 00 | المخطط الهندسي الرئيسي — V1.0

## 1. عقد النطاق
**داخل النطاق:** مساحة العميل بعد الدخول، الحسابات والتهيئة، تبديل المؤسسات، إدارة الفرق، Inbox/CRM/Tasks، Channels/Meta، AI Studio/Knowledge، Automation Studio/Engine، Campaigns، Reports، Integrations، Settings/Notifications، Subscription/Usage، دعم العملاء والإحالات، وإدارة مقدم الخدمة المتعلقة بالباقات والقنوات والأسرار والمراقبة. تطبيق الهاتف ليس التزامًا بهذه النسخة؛ دعم الويب المتجاوب مطلوب. لا ميزات تسويقية أو تغيير مسارات صفحات عامة. الحفاظ على تصميم وتسميات الهوية المعتمدة وخطوط IBM Plex Sans Arabic وInter. لا تغيير غير مقصود للموقع التسويقي حتى عند تعديل layout أو CSS مشترك؛ اختبره ضد baseline.

## 2. القرارات المعمارية المقترحة (P)
- Modular monolith منطقي فوق البنية القائمة قبل استخراج خدمات مستقلة. لا خادم لكل عميل/وكيل، ولا قاعدة لكل مؤسسة؛ tenant-scoped data، حدود وحدات واضحة، adapters للجهات الخارجية. احتفظ بـNeon PostgreSQL وVercel وR2 وOpenAI وMeta حيث ثبتت ملاءمتها في التدقيق. لا تفرض Next.js أو FastAPI أو مكتبة جديدة إن كانت البنية الحالية تحقق العقد.
- Application shell ثابت، soft navigation، query cache مقيّد بالمؤسسة والصلاحية، invalidate by event، optimistic updates مع rollback، pagination/virtualization. استخدام BFF منطقي أو same-origin API عند الحاجة لا إنشاء نطاق جديد لمجرد التشابه.
- Inbound webhook -> verified event inbox -> transactional state + outbox -> durable jobs -> worker finite execution -> provider adapter -> events -> realtime client. لا تعتبر Vercel Function عاملًا دائمًا أو WebSocket server؛ افحص آلية المشروع، وإن لم توجد وسيلة إيقاظ موثوقة فهذه G قبل التفعيل الإنتاجي. لا polling نشط دائم أو cron لكل عميل. تدقيق موثوقية wakeup/retry حتى عند انقطاع webhook.
- مركز السياسات: tenant membership/RBAC، channel grants، entitlements، quotas، message eligibility، consent/opt-out، secrets؛ تُفحص لكل إجراء، بما فيه job وtool وrealtime.
- محرك AI مشترك، محرك Graph واحد، Tool/Node registries، contracts typed، Conversation Orchestrator حاكم ملكية الرد، usage ledger، event correlation، لا مفاتيح OpenAI لكل وكيل. استخدام AI فقط عندما لا تكفي قواعد ثابتة.

```mermaid
flowchart TD
  U[Workspace Shell] --> A[Auth + Tenant + RBAC + Entitlements]
  A --> B[Workspace API]
  B --> C[Inbox / CRM / Tasks]
  B --> D[AI Studio / Runtime]
  B --> E[Automation Studio / Graph Engine]
  B --> F[Campaigns / Channels / Reports / Settings]
  C --> O[Conversation Orchestrator]
  D <--> E
  D --> O
  E --> O
  F --> O
  O --> Q[Event Inbox / Outbox / Durable Jobs]
  Q --> P[Meta / OpenAI / Authorized Integrations]
  Q --> R[Realtime / Audit / Usage]
  C --> DB[(PostgreSQL tenant-scoped)]
  Q --> DB
  D --> DB
  E --> DB
  P --> S[Private R2 media if applicable]
  R --> U
```

## 3. اختلافات يجب حسمها، لا نسخها بلا تفكير
| القرار | مرجع | التصميم الأولي للابيلي | حالة |
|---|---|---|---|
| أتمتة خطية مقابل Graph | S1 ص97–100: 3 محفزات، 4 إجراءات، أول تطابق، شروط AND/OR؛ S9: 61 عقدة | محرك واحد، simple workflow = graph؛ priority first-match للمسارات المالكة للمحادثة؛ non-reply side effects مصرح بها ويمكن أن تتعدد | P |
| الحظر/الأرشفة | S1 ص24–32؛ S2 block independent of status | lifecycle active/archived مستقل عن blocked flag، يحتفظ بحالة الأرشفة؛ لا وصول/إرسال أثناء الحظر؛ إسقاط محتوى الرسائل وفق سياسة قانونية | P/G retention |
| الإسناد | S1 مستوى contact؛ S2 public send requires human member; S9 ownership | contact-level assignee: member/team/agent أو unassigned؛ conversation controller مستقل وله fencing token؛ سياسة الإرسال عبر قنوات Labbily لا تُشتق آليًا من قيد API المنافس | P |
| حذف السجلات | S1/S2 حذف دائم | soft delete افتراضي مع طلب purge مستقل حسب سياسة المالك؛ لا حذف إنتاجي أثناء التطوير | P/G |
| الدفع والأسعار | S1 ص270–274 باقات وعمولات | لا اعتماد أسعار/خصومات/عمولات المنافس؛ entitlements من إدارة المزود، payment adapter عند اعتماد مزود | G |
| الرسائل المتقدمة | S1 خصائص التعديل والحذف والمجموعات وCoexistence | capability matrix حسب مزود وقناة وحساب وإصدار؛ لا UI زر يعمل وهميًا | G Meta live |
| AI knowledge limits | S1 ص37–40 أرقام 20MB/6 مرات/1.9MB و5 قواعد | مرجع فقط؛ limits قابلة للتهيئة من المزود، لا نسخ رقم بلا تقييم | P/G |
| البنية | S4/S5 مؤشرات client cache/RSC/realtime | استفد من الأنماط، لا تهاجر framework أو تستورد الكود المملوك بلا مبرر | P |

## 4. أولويات الإطلاق (كل النطاق مستهدف، التنفيذ مرحلي)
P0 تدقيق وbaseline؛ P1 نواة مساحة العمل/tenant/RBAC والتصميم المشترك؛ P2 Inbox+CRM+Tasks+Realtime؛ P3 Channels/Meta/Webhooks؛ P4 execution core وAutomation؛ P5 AI+Knowledge+bidirectional؛ P6 Campaigns+Analytics+Billing+Integrations+Support؛ P7 hardening+staging+release readiness؛ P8-SETUP أدوات التطوير بالذكاء الاصطناعي والتحقق منها؛ P8 التحول البصري الشامل لمساحة العمل (المواصفة 10، الموقع التسويقي خارج النطاق)، ثم إعادة بوابات P7؛ P9 وP10 على فرع التطوير، ثم P10-R/UX reset (معتمدة من المالك ومغلقة 2026-12-12: `OWNER_APPROVED_AND_CLOSED`)؛ وفق توجيه المالك في 2026-12-12: المرحلة التالية P11 — لوحة القيادة والتقارير ضمن مرحلة واحدة متكاملة، ثم P12 — تحسين البنية البرمجية والهندسية بعد قبول وإغلاق P11. المرحلتان مسجلتان ولم تبدأ أي منهما؛ يلزم توجيه تنفيذ مستقل لكل مرحلة. هذا الترتيب يحل محل أي ترقيم سابق مخالف. خطة P11 المعتمدة من المالك: `Labbily-P11-Revision-3.zip` (Revision 3 — Reference-driven Reports & Operational Intelligence)، 53 متطلباً و13 حزمة عمل وستة تقارير وأربع لوحات نظرة عامة ضمن مرحلة متكاملة؛ تتقدم على النسخ السابقة. اعتماد الخطة لا يعني بدء التنفيذ أو قبول المنتج؛ راجع سجل الاعتماد وبصمة الحزمة في STATE.md. لا يبدأ live إرسال قبل جاهزية policy/consent والربط؛ يمكن تطوير inbox باستخدام fixtures مصرح بها لا كبديل للتنفيذ.

## 5. قرارات المالك غير المحسومة (G)
مزود الدفع، قواعد الاحتفاظ والحذف وتصدير البيانات، أسعار وخطط Labbily، سقوف AI والـexecution، مكان تشغيل durable jobs/realtime إذا لم توجد خدمة مناسبة، ميزات Meta الفعلية بعد الأهلية والمراجعة، نطاق الإحالات والشروط التجارية، أهداف الحمل المقاسة. استخدم إعدادات حالية آمنة إن وجدت؛ لا تصرف مالًا أو تعطل وظيفة أو تنقل بيانات دون تفويض. المقاييس المقترحة في 08 لا تمثل SLA معتمدًا.

## 6. مبدأ الإنجاز
كل حزمة عمل تُسلم كـPR/commit صغير متماسك مع اختبارات، دليل feature IDs، migrations آمنة، خطة rollback، حالة فعلية (Implemented & Verified/Implemented but Not Verified/Partial/Blocked/Not Implemented). لا نسبة تقديرية. المشروع التسويقي untouched. لا نشر أو دمج production من هذه الوثيقة. تتبع العمل عبر `codex/STATE-TEMPLATE.md` و`codex/WORKPACKS.md`.
