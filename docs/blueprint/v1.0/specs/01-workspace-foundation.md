# 01 | Workspace foundation, authentication & administration
R: S1 ص3–16، 245–270؛ S9 §§2,21–23. P: قواعد التنفيذ أدناه؛ أسماء المسارات منطقية لا تعيد كتابة router بلا حاجة.

| ID | الوظيفة | السلوك المطلوب | القبول |
|---|---|---|---|
| WS-01 | App shell | شريط تنقل بحسب الدور، workspace switcher، profile menu، اللغة والمظهر وتسجيل الخروج؛ state محفوظ عند التنقل | لا full reload داخلي غير لازم؛ منع deep link غير مصرح |
| WS-02 | Sign-up/login | بريد/كلمة مرور؛ تحقق 6 أرقام كمرجع؛ OAuth Google إن معتمد؛ reset قصير العمر ومرة واحدة؛ secure session | منع enumeration؛ token expiry/replay، linking آمن بعد تحقق البريد؛ لا اشتراط Workspace من دون سبب |
| WS-03 | Onboarding | اسم المؤسسة، النوع، الحجم، القنوات المرغوبة، أهداف الاستخدام، profile؛ resume progress؛ invite bypass إنشاء مؤسسة | لا duplicate org عند retry؛ الدعوة لمؤسسة صحيحة فقط |
| WS-04 | Checklist | ربط أول قناة، دعوة عضو، تخصيص مراحل، أول رسالة، أول وكيل؛ مؤشر مشتق من أحداث فعلية | تحديث عند تحقق الفعل لا مجرد ضغط الزر |
| WS-05 | Organizations | إعدادات الاسم/المنطقة الزمنية/التفضيلات/اللغة؛ تبديل المؤسسة؛ تحقق membership عند كل طلب | clear cache/realtime عند switch؛ منع تسرب بيانات المؤسسة السابقة |
| WS-06 | Members | دعوة، إعادة إرسال/إلغاء، قبول، تغيير دور، تعطيل، نقل المسؤولية، إزالة | last owner protected؛ revoke sessions/grants عند الإزالة؛ لا orphaned assignment |
| WS-07 | Teams | إنشاء/تعديل فريق، مدير وأعضاء، accept chats availability، توزيع بالتناوب/الأقل حملًا | المدير يرى فريقه لا فرق أخرى، eligibility atomic، fallback unassigned |
| WS-08 | Channel grants | اختيار قنوات لكل عضو/فريق بحسب السياسة | لا الوصول من API/WS/البحث لقناة ممنوعة |
| WS-09 | Activity log | actor/action/resource/time/outcome/correlation، بحث وفلترة، بيانات حساسة منقحة | محاولات غير مصرح بها لا تغير السجل التجاري؛ audit append-only |
| WS-10 | Quick replies & tags | إدارة الردود السريعة/تصنيفها، إدراجها في composer؛ tags per tenant، ترتيب/بحث وإدارة | حذف الوسم لا يمحو بيانات أخرى؛ key collisions handled |
| WS-11 | Notifications | إشعارات وصول رسالة وإسناد وتنبيه/مهمة/حالة قناة؛ read/unread، mute، schedule quiet hours | dedupe، respects role/channel، mute لا يلغي عداد الرسائل |
| WS-12 | Support | فتح مركز مساعدة Labbily، تذكرة مشكلة/تحسين/ميزة، مرفق آمن، تتبع الحالة؛ عرض التحديثات | لا توجيه المستخدم إلى حساب منافس؛ لا بيانات حقيقية في fixture |
| WS-13 | Provider admin | إعداد باقات وحدود ومزودي خدمة وصلاحيات تشغيل؛ فصل عن client scope؛ لا مفاتيح في browser | جميع الإعدادات الممكنة من اللوحة، change audit، ليس admin عالمي متاح للعميل |

## صلاحيات أساسية
Owner: إدارة المؤسسة/اشتراك/أعضاء بحسب سياسة؛ Admin: عمليات المؤسسة ما عدا نقل الملكية/صلاحيات مالك مقيدة؛ Manager: فرق وإسناد ومحادثات فريقه ومحادثاته؛ Agent: المسند إليه + إجراءات مسموحة. لا يرث مدير المزود وصولًا لمحتوى العملاء افتراضيًا. سياسة الدعم الاستثنائي تستلزم تفويضًا وسجلًا ومدة انتهاء. أدوار مرجع S1 وليست تعريفًا حصريًا؛ قارن مع RBAC الحالي، لا توسع الصلاحيات تلقائيًا.

## حالات الواجهة
loading/skeleton موحد، empty مع CTA مصرح، error + retry، permission denied، disconnected، stale cached state، responsive RTL/LTR، keyboard navigation. لا تعيد بناء shell إذا كان قائمًا صالحًا. تسجيل الدخول داخل النطاق فقط؛ صفحة التسويق خارجه.
