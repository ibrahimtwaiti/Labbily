# خط أساس Labbily | 2 ديسمبر 2026

## النسخة التي فُحصت

- استنسخنا المستودع الكامل وقارنّا HEAD مع GitHub. رأس `main` هو `af88ab99bd86bad1a2cbea6240ca527c1c2f3f85`. نسخة التطبيق المعلنة في FastAPI هي `2.0.0-rc.4`، ولا توجد وسوم Git في النسخة المستنسخة. [المصدر الثابت](https://github.com/ibrahimtwaiti/Labbily/tree/af88ab99bd86bad1a2cbea6240ca527c1c2f3f85)
- تحققنا من 31 فرعًا بعيدًا. دُمج #41 عند `c7d144a` ثم #42 عند `a523e9f` ثم #43 عند `af88ab9`. رؤوسها بالترتيب `d1a9ff8` و`decc0d7` و`c120343`. شجرة الأخير مطابقة لشجرة الدمج. لم تظهر PRs مفتوحة وقت الفحص. بقيت 16 مرجعية خارج سلسلة أسلاف main، منها `ibrahimtwaiti-patch-1@248cae7` الذي يغيّر سير مراقبة الطابور فقط. عدد الفروع المتباعدة لا يقيس اختلاف الوظائف بعد الدمج بالضغط. [سجل Git](https://github.com/ibrahimtwaiti/Labbily/commits/af88ab99bd86bad1a2cbea6240ca527c1c2f3f85/)
- أعادت بيانات Vercel للعنوان الإنتاجي `labbily.vercel.app` الهدف `production` والحالة `READY` والمعرّف `dpl_CC2YcjSLvRaanmzQQchJ3LkoiTba`، وهو مرتبط بنفس SHA وبالنطاق `labbily.com`. هذا تحقق من هوية النشر. لم تُستخدم جلسات عملاء أو قاعدة الإنتاج لتقييم الأداء أو التشغيل التجاري.
- تمت مراجعة تعليمات المستودع وتقارير V1.3 والتحول وقرارات المنتج. أوصاف «مرشح مفتوح» في تقارير نوفمبر تخص وقت كتابتها. خرائطها الوظيفية وأدلة اختبارات النسخ المحددة تبقى صالحة كمصادر تاريخية. [فهرس المعرفة](../project-knowledge/README.md) · [مصفوفة التحول](../project-knowledge/TRANSFORMATION_ACCEPTANCE.md)

## خريطة النظام والصفحات

| السطح | المسارات أو تدفق البيانات | نقطة التعديل في المستودع |
|---|---|---|
| الموقع العام | الرئيسية، `/services` وتفاصيل كل حل، `/platform`، `/how-it-works`، `/about`، `/faq`، `/pricing`، `/request`، `/privacy` و`/terms`. صفحة المنتج المتخصصة قد تكون حلًا في الكتالوج. | `labbily/main.py` يتحقق من المسار ويولّد HTML وبياناته، ثم `static/app.js` و`brand.js` و`policies.js` و`solutions.json` |
| الدخول ودورة الحساب | `/login`، `/setup` للتهيئة الإدارية الأولية، `/signup`، `/verify-email`، `/deletion-status`. قائمة بدء الشركة في `/app/setup` مستقلة عن تهيئة المنصة. | `saas.py`، `launch.py`، `email_verification.py`، `static/commerce.js` و`workspace-operations.js` |
| شركة | تحت `/app/` تظهر حسب الدور الوجهات overview، inbox، contacts، tasks، projects، team، channels، agents، workflows، campaigns، lifecycle، reports، audit، billing، metadata، settings، privacy، setup وaccount. الدليل يتضمن الجدول واللوحة ومرشح العملاء. | قوائم `static/app.js` وإضافات `route-loader.js` ثم وحدات الميزات. يتحقق الخادم من صلاحية القراءة والكتابة. |
| مزود الخدمة | `/provider/login` ثم وجهات `/provider/` للحساب والشركات والطلبات والمشروعات والمحتوى والتكاملات والعمليات والتدقيق والتجارة وعمليات الخصوصية وبيانات Meta وسياسة الوكلاء والنظرة العامة. | `main.py` و`provider_console.py` و`static/provider-console.js` و`static/commerce.js` |
| API والبيانات | `index.py → labbily.main:app`، REST على الأصل نفسه، 214 مسارًا و247 عملية في العقد المحفوظ. جلسة وصلاحيات ثم معاملة مقيّدة بالشركة. PostgreSQL/Neon للاستضافة وSQLite محليًا. المخطط المتوقع 18؛ الملفات 017–019 تسجّل 16–18. | `security.py`، `db.py`، `service_api.py` وحزم المجالات، `migrations/`، [عقد API](../openapi.json) |
| الأحداث والعمل الخلفي | حدث Meta ← مُعرّف منع التكرار ← طابور أحداث ← عامل ← رسالة/تذكرة. الإرسال والصلاحيات والحصص تمر بمسارات منفصلة. التذكرة المرئية تملك اتصال SSE محدودًا وتعيد جلب لقطة عند الاتصال. | `service.py`، `jobs.py`، `worker.py`، `neon/functions/drain/`، `static/workspace-data.js` |
| خدمات التشغيل | إدارة إعدادات المشغّل، SMTP، تخزين/فحص الوسائط، حذف واحتفاظ، نسخ واستعادة وتنبيهات. تعتمد الاختبارات الدائمة على CI وقواعد قابلة للإتلاف. | `runtime_configuration.py`، `service_media.py`، `privacy.py`، `scripts/`، `.github/workflows/` |

مسارات الوحدات المختصرة في الجدول تبدأ من `labbily/` ما عدا `index.py` و`migrations/` و`neon/` و`scripts/`. تطبيق الواجهة HTML/JS/CSS، مع تحميل classic scripts حسب الوجهة. لا توجد مكتبات npm لازمة لتشغيل واجهة العميل. Playwright وAcorn وesbuild وحزمة Neon أدوات تطوير/تشغيل منفصلة. في الخادم FastAPI وPydantic وpsycopg وhttpx وcryptography وboto3 وPillow وpypdf. [اعتماديات Python](../../requirements.txt) · [اعتماديات التطوير](../../package.json)

## مكونات تُستعمل مجددًا

| الحاجة | الموجود وموضعه | ضمان عند إعادة الاستخدام |
|---|---|---|
| تنقل مستمر وأصول مجزأة | `renderDashboard` وقوائم الدور في `static/app.js`، `loadRouteAssets` في `static/route-loader.js`، `static_assets.py` | الاحتفاظ بالعناصر الخارجية والروابط المباشرة وتسجيل اعتمادات كل مسار بالترتيب |
| طلبات خاصة وتحديث فوري | `WorkspaceQueryCache` و`TicketUpdates` في `static/workspace-data.js` | مفاتيح الهوية والدور واللغة، إبطال الكتابة، إلغاء المستهلك، إنهاء البث عند الخروج |
| الهوية والتحكم | `static/labbily/brand-colors.css`، `brand-typography.css`، `appearance.js`، دالة `icon` في `brand.js`، `loading.css` و`labbily/loading.svg` | IBM Plex Sans Arabic وInter محليان؛ يسبق تطبيق الثيم الرسم الأول |
| عناصر الواجهات | `modal` ومساعدات النماذج والجداول والحالات في `app.js`، أدوات الاستوديو في `studio-tools.js`، معاينة `inboxShowcase` في `brand.js` | إبقاء التركيز، القيم المرفوضة، الإجراءات الفعلية، وإتاحة لوحة المفاتيح |
| وظائف المجال | `customer_workspace.py` للدليل والمراحل، `flow_runtime.py` للتنفيذ، `agent_knowledge.py` و`agent_retrieval.py` للمعرفة، `entitlements.py` للحصص | إعادة استعمال قيد الشركة والتحقق من الصلاحية والإصدار عند الكتابة |
| أدلة قابلة للتكرار | `tests/browser/fixture.cjs`، `scripts/browser_server.py`، برنامجا قياس التنقل والخدمة | حسابات اصطناعية وقاعدة مؤقتة، مع الاحتفاظ بفصل التشغيل المستضاف عن المحلي |

## الفحوص المنفذة على SHA أعلاه

Linux، Python 3.12.14، Node 24.22.3، npm 11.19.1، Playwright 1.56.1. CI يختبر Node 22. ثُبّتت متطلبات Python بما فيها `scripts/requirements-restore.txt` ونجح `npm ci`.

| الفحص | الأمر | النتيجة |
|---|---|---|
| Python وSQLite | `python -m unittest discover -s tests -v` | 250 مكتشفة في 23.369 ثانية، نجحت 234 وتخطت 16 تحتاج PostgreSQL |
| PostgreSQL 17 | `python -m labbily.cli init` ثم `python -m unittest discover -s tests -p test_postgres.py -v` على قاعدة محلية مؤقتة | 16/16 في 1.832 ثانية |
| الصياغة واللغتان | `python -m compileall -q labbily scripts`، `npm run check`، `node --check` لكل JS أعلى static، `node scripts/i18n/check.cjs` | نجحت |
| سلوك Node | `node --test tests/test_*.cjs` | 6/6 |
| المتصفح المحلي | `npx playwright test --project=chromium-desktop` | 43/43 في دقيقتين |
| CI على SHA نفسه | مهام acceptance وpostgres وbrowser | الثلاث ناجحة. يتضمن المسار المستضاف Firefox وWebKit وتجربة الاستعادة والاستيراد؛ الإعادة المحلية اقتصرت على Chromium ومجموعة PostgreSQL. [تشغيل GitHub](https://github.com/ibrahimtwaiti/Labbily/actions/runs/46906699126) |

## قياسات الأداء

- **واجهة مساحة العمل.** ثلاث جولات Chromium على loopback، 12 جلسة اصطناعية (شركة/مزود × هاتف عربي 390 أو مكتب إنجليزي 1440)، و48 نقرة. زمن ظهور بيانات الوجهة p75 **32.5 ms** وp95 **51.7 ms**. إعادة زيارة p75 **31.2 ms**. صفر مستندات HTML إضافية، احتُفظ بالرأس والقائمة 48/48. متوسط JS البارد بعد فك الضغط **144,978 بايت**، وLCP البارد p75 **124 ms** وCLS p75 **0**.
- **الخادم أثناء التنقل نفسه.** 96 طلب API و156 عبارة SQLite، وزمن قراءة API ‏p75 **6.66 ms** وCPU للعملية **337.4 ms** وذروة RSS **216.4 MiB**. من إقرار الملاحظة إلى حدث SSE ‏p75 **2,998 ms**، متسق مع انتظار 3 ثوانٍ في الخادم. بصمة ملفات المنتج تطابق القياس المحفوظ في #43؛ اختلاف التوقيت على مضيف آخر لا يمثل تحسنًا في الكود. [المقارنة التاريخية](../../LABBILY_PERFORMANCE_COMPARISON.md)
- **حمل الخلفية.** 1,000 رسالة فريدة مع 1,000 إعادة تسليم وأربعة عمال على SQLite. عولجت **641.04 رسالة فريدة/ث**، وبلغ p95 لاستلام دفعة webhook **16.93 ms**، وزمن التقرير **15.42 ms**. حُفظت 1,000 رسالة و1,000 تذكرة. صفر فشل أو عبور بين الشركات أو إرسال خارجي.
- **الرئيسية التسويقية.** عينة باردة مستقلة لكل حجم، Chromium على loopback، انتظار ظهور Hero والخطوط ثم ثانية واحدة. هاتف عربي 390×844 سجّل LCP **524 ms**، ومجموع انزياحات **0.00165** وJS مفكوك **109,822 بايت**. مكتب إنجليزي 1440×1000 سجّل **304 ms** و**0.00013** و**166,780 بايت**. لم يظهر تمرير أفقي في العينتين. على الهاتف ظهر العنوان وزرّا العرض والحلول ومعاينة محادثة قابلة للتبديل. العينتان تأسيسيتان؛ قياسات Lighthouse وINP الميداني وتكلفة Vercel/Neon وحمل الشركات المتزامن مفتوحة.

لإعادة قياس مساحة العمل والخدمة، فعّل البيئة المعزولة واجعل Chromium الموافق لملف القفل متاحًا، ثم نفّذ من جذر المستودع:

```sh
node scripts/benchmark_navigation.cjs --repo . --providerPortal --port 21943 --rounds 3 --output /tmp/labbily-navigation.json
python scripts/summarize_navigation.py /tmp/labbily-navigation.json
python -m scripts.benchmark_service --messages 1000 --workers 4 --output /tmp/labbily-service.json
```
