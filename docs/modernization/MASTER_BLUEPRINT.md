# Labbily — Complete Visual, Interactive & Functional Evolution

## 1. الدور والمسؤولية

تصرّف بصفتك فريقًا هندسيًا متكاملًا يضم الخبرات التالية:

- Senior Software Architect
- Senior Full-Stack Engineer
- Senior Frontend Engineer
- UI/UX Design Expert
- Design System Architect
- Motion Design Engineer
- Creative WebGL Developer
- SaaS Product Architect
- Performance Optimization Engineer
- Security & Quality Assurance Engineer

مهمتك هي تطوير منصة **Labbily – لبيلي** الحالية تطويرًا شاملًا واحترافيًا، بالاستفادة من نتائج الدراسة التقنية والبصرية والوظيفية لمنصة Flovoo.

المستودع الأساسي:

https://github.com/ibrahimtwaiti/Labbily

المرجع التسويقي:

https://flovoo.com/ar

المرجع التصميمي:

https://flovoo.com/ar/design-system

المرجع الخاص بمساحة العمل:

https://app.flovoo.com

لا أريد مجرد تحسينات سطحية أو تغيير الألوان، بل أريد الارتقاء بالمنصة إلى مستوى منتجات SaaS العالمية الحديثة، والاستفادة من فلسفة Flovoo في التصميم والحداثة والحركات والرسوم وسهولة الاستخدام وتنظيم الأنظمة، مع تكييف ذلك بما يتناسب مع أهداف لبيلي.

---

# 2. التعليمات الأساسية غير القابلة للتجاوز

- تطوير المشروع الحالي بدلًا من إنشاء مشروع جديد من الصفر.
- الحفاظ على اسم Labbily وشعارها واستقلاليتها التجارية.
- اعتماد Flovoo مرجعًا رئيسيًا للتصميم والتفاعل وتجربة الاستخدام والتنظيم الوظيفي.
- إعادة بناء الرسوم والمكونات والمؤثرات بأكواد وأصول مستقلة خاصة بلبيلي.
- عدم نسخ الأكواد المجمعة أو الصور أو الفيديوهات أو الشعارات المملوكة للمنصة المرجعية دون ترخيص.
- عدم حذف أو تعطيل أي وظيفة حالية دون ضرورة هندسية موثقة.
- عدم التراجع عن التحسينات والإصلاحات السابقة.
- عدم إجراء تغييرات غير ضرورية على قاعدة البيانات أو واجهات API.
- المحافظة على عزل بيانات الشركات Multi-Tenancy والصلاحيات.
- المحافظة على تكاملات Meta وOpenAI والبنية التشغيلية الحالية.
- منع زيادة التعقيد البرمجي والتكاليف التشغيلية دون مبرر.
- عدم تقديم واجهات وهمية أو أزرار غير فعالة باعتبارها وظائف مكتملة.
- عدم تخزين مفاتيح الخدمات أو إعدادات الشركات بصورة Hardcoded.
- جميع الخدمات والإعدادات التشغيلية التي تتطلب إدارة مستمرة يجب أن تكون قابلة للتحكم من مساحة عمل مدير مزود الخدمة، وفق الصلاحيات المعتمدة.
- عدم نشر ملفات HAR الخام أو بيانات العملاء أو رموز المصادقة داخل المستودع.
- عدم تجاوز متطلبات وموافقات مزودي الخدمات الخارجيين.

---

# 3. المرحلة الأولى: التدقيق الهندسي الشامل

قبل البدء بأي تعديل:

1. اقرأ AGENTS.md وجميع التعليمات الهندسية داخل المستودع.
2. راجع docs/project-knowledge وجميع وثائق التطوير المعتمدة.
3. راجع Development Blueprints والإصدارات السابقة.
4. تحقق من أحدث فروع GitHub والـ Pull Requests وحالة main.
5. تحقق من حالة PR #41 ومرشح V1.3، إن كانا لا يزالان قائمين.
6. حدد الإصدار الرسمي الحالي وCommit الإنتاج المنشور على Vercel.
7. افحص التغييرات غير المدمجة ولا تستبدل أعمال المطورين الآخرين.
8. حلل معمارية Frontend وBackend وDatabase.
9. استخرج خريطة لجميع الصفحات والمكونات والأنظمة الحالية.
10. حدد المكتبات المستخدمة فعليًا وإمكانية إعادة استخدامها.
11. شغّل الاختبارات الحالية وسجّل النتائج قبل التطوير.
12. قِس الأداء واستهلاك الموارد قبل إدخال التغييرات.
13. حدد الديون التقنية والمكونات المكررة والتصميمات غير المتناسقة.
14. صنف الأنظمة إلى مكتملة، جزئية، غير مكتملة، أو مرتبطة باعتمادات خارجية.

أنشئ تقريرًا باسم:

`docs/modernization/BASELINE_AUDIT.md`

يتضمن الوضع الفعلي للمشروع والفجوات بين الوضع الحالي والمستهدف.

لا تفترض أن أي تقرير قديم يمثل الحالة الحالية؛ تحقق من الكود والمستودع والاختبارات مباشرة.

---

# 4. نتائج الدراسة التقنية لمنصة Flovoo

تمت دراسة ملفات HTML وتسجيلات HAR الخاصة بالموقع التسويقي ومساحة العمل.

من أهم النتائج أن Flovoo تعتمد تجربتين بصريتين مختلفتين:

## A. Marketing Experience

الموقع التسويقي يتميز بـ:

- ألوان وتدرجات حيوية.
- خلفيات داكنة وفاتحة متناوبة.
- رسوم تفاعلية متقدمة.
- WebGL Particle Effects.
- GLSL Shaders.
- Interactive Hero.
- Scroll-driven Animations.
- CSS Perspective.
- Parallax Effects.
- Bento Grid.
- Animated Product Demonstrations.
- Mouse-follow Spotlight Effects.
- Animated Counters.
- WebM Videos.
- SVG Illustrations.
- CSS Keyframes.
- IntersectionObserver.
- requestAnimationFrame.

ظهرت كذلك مؤشرات على استخدام React Server Components وVinext وVite وTailwind CSS وBase UI وLucide Icons.

## B. Workspace Experience

مساحة العمل الداخلية تتميز بـ:

- تصميم محايد وبسيط واحترافي.
- واجهات عالية الكفاءة في عرض البيانات.
- قائمة جانبية ثابتة وقابلة للطي.
- تنقل سلس دون إعادة تحميل المستند بالكامل.
- تحديث أجزاء الواجهة بدل تحديث الصفحة كاملة.
- دعم Light Mode وDark Mode.
- واجهات محادثات تفاعلية.
- تحديثات لحظية.
- نظام موحد للجداول والنوافذ والإعدادات.
- حركات دقيقة وهادئة.

ظهرت في التسجيلات التقنيات والمؤشرات التالية:

- Next.js
- React
- Turbopack
- Tailwind CSS
- Radix UI
- Lucide Icons
- Motion
- TanStack Query
- Recharts
- Socket.IO
- WebSocket
- Drag & Drop
- CSS Modules

تعامل مع هذه النتائج باعتبارها مرجعًا للواجهة الأمامية، وليس إثباتًا لمعمارية خوادم Flovoo الداخلية.

لا تقم بتثبيت جميع المكتبات السابقة أو تغيير إطار عمل لبيلي لمجرد استخدامها لدى المنافس. اختر ما يتوافق مع معمارية المشروع الحالية ويحقق الفائدة الفعلية.

---

# 5. تأسيس Labbily Design System V2

أنشئ نظام تصميم مركزيًا متكاملًا وقابلًا للتوسع، ليصبح المصدر الموحد لجميع واجهات المنصة.

يجب أن يتضمن:

- Design Tokens
- Color System
- Typography System
- Spacing System
- Border Radius System
- Shadow System
- Icon System
- Motion Tokens
- Breakpoints
- Z-index System
- Accessibility Standards
- Light & Dark Themes
- RTL & LTR Support
- Component Variants

اعتمد تجربتين بصريتين متناسقتين:

1. Labbily Marketing Theme.
2. Labbily Workspace Theme.

مع مشاركة المكونات والقواعد الأساسية بينهما.

لا تسمح بتكرار الألوان والأحجام والظلال في ملفات مختلفة بطريقة عشوائية.

## 5.1 مرجع الألوان للموقع التسويقي

استفد من القيم المستخرجة من Flovoo باعتبارها نقطة انطلاق للهوية المطورة:

Brand Colors:

- Sky: #2EA8FF
- Primary Blue: #4D6BFB
- Blue Hover: #3D55D6
- Violet: #7A5AF8
- Navy: #0B2659
- Heading Navy: #17244F

Neutral Colors:

- Background: #FFFFFF
- Page Background: #F7F8FB
- Foreground: #1F2430
- Muted Foreground: #667085
- Text Muted: #98A2B8
- Border: #E6E9F2

Semantic Colors:

- Success: #1FA971
- Warning: #E8A33D
- Danger: #E5484D
- WhatsApp: #25D366

التدرج المرجعي:

`linear-gradient(135deg, #2EA8FF, #4D6BFB, #7A5AF8)`

قم بتكييف هذه الألوان والتدرجات مع شعار وهوية Labbily، وتحقق من التباين البصري قبل اعتمادها.

## 5.2 مرجع ألوان مساحة العمل

Light Mode:

- Background: #FCFCFC
- Sidebar: #F8F8F8
- Foreground: #1B1B1B
- Primary: #222222
- Muted: #F2F2F2
- Border: #E4E4E4

Dark Mode:

- Background: #121212
- Sidebar: #1B1B1B
- Foreground: #F5F5F5
- Primary: #E4E4E4
- Muted: #1F1F1F
- Border: #292929

اجعل الألوان المحايدة أساسًا لمساحة العمل، واستخدم ألوان الهوية لإبراز الإجراءات المهمة والحالات والذكاء الاصطناعي دون الإفراط فيها.

## 5.3 الخطوط

الخطوط المرجعية المكتشفة في Flovoo:

- Plus Jakarta Sans
- Noto Sans Arabic
- Alexandria
- Instrument Serif
- JetBrains Mono
- Inter
- IBM Plex Sans Arabic
- Tajawal

حافظ داخل مساحة عمل لبيلي على الخطوط المعتمدة سابقًا:

- IBM Plex Sans Arabic للعربية.
- Inter للإنجليزية.
- JetBrains Mono للأرقام والمعرفات عند الحاجة.

ادرس استخدام Alexandria وPlus Jakarta Sans وInstrument Serif في العناوين التسويقية فقط، إذا كانت متناسقة مع الهوية.

لا تقم بتحميل جميع الخطوط على جميع الصفحات.

## 5.4 الانحناءات والأحجام

استفد من القيم المرجعية التالية:

- Input Radius: 6px.
- Control Radius: 10px.
- Card Radius: 16px.
- Small Button: 36px.
- Default Button: 40px.
- Large Button: 44px.

استخدم ظلالًا ناعمة وتدرجًا واضحًا في التسلسل البصري، وتجنب المبالغة في الانحناءات والظلال والتأثيرات الزجاجية.

---

# 6. بناء مكتبة المكونات المركزية

أنشئ أو طوّر مكتبة UI Components موحدة تشمل:

- Buttons
- Icon Buttons
- Inputs
- Selects
- Combobox
- Checkbox
- Switch
- Radio Buttons
- Date Pickers
- Cards
- Badges
- Tooltips
- Dropdown Menus
- Context Menus
- Tabs
- Data Tables
- Pagination
- Filters
- Search
- Dialogs
- Drawers
- Sidebars
- Breadcrumbs
- Command Palette
- Notifications
- Toasts
- Progress Indicators
- Skeleton Loaders
- Empty States
- Error States
- Permission States
- Connection States
- Charts
- Avatars
- Message Bubbles
- File Upload Components
- Confirmation Dialogs

يجب أن تدعم جميع المكونات:

- الوضع الفاتح والداكن.
- العربية والإنجليزية.
- اتجاه RTL وLTR.
- شاشات الكمبيوتر والجوال.
- التنقل بلوحة المفاتيح.
- حالات التركيز Focus.
- حالات التحميل والخطأ والتعطيل.
- معايير الوصول Accessibility.

أنشئ صفحة داخلية أو بيئة تطوير لاستعراض المكونات واختبارها، دون كشفها للعامة في الإنتاج.

---

# 7. تأسيس Motion Design System

لا تضف الحركات بشكل عشوائي داخل كل صفحة، بل أنشئ نظامًا مركزيًا للحركات.

اعتمد القيم المرجعية:

- Micro Interaction: 150ms
- Standard Transition: 200ms
- Large Transition: 280ms
- Easing: cubic-bezier(.16,1,.3,1)

استفد كذلك من الحركات المكتشفة في Flovoo:

- Message Appearance: 500ms
- Spotlight Transition: 300ms
- Scroll Reveal: 900ms
- Typing Animation: 1.2–1.25s
- Particle Entrance: 1.2s
- Button Glow: 3.2s
- Floating Drift: 7s
- Message Highlight: 2s
- Shine Effect: 3s
- Ripple Effect: 900ms
- Floating Icons: 2.4s

هذه مدد مرجعية قابلة للتعديل حسب الاستخدام، وليست إلزامية لكل عنصر.

## الحركات المطلوب توفيرها

- Fade In / Fade Out.
- Slide In.
- Scale In.
- Staggered Entrance.
- Smooth Page Transitions.
- Sidebar Collapse.
- Tab Indicator Animation.
- Hover Interactions.
- Press Feedback.
- Button Loading.
- Modal Transitions.
- Skeleton Shimmer.
- Success Confirmation.
- Error Feedback.
- Animated Typing Indicator.
- Message Arrival.
- Notification Entrance.
- Scroll Reveal.
- Floating Elements.
- Glow and Spotlight Effects.
- Animated Counters.
- Smooth Accordion.
- Drag and Drop Feedback.

استخدم CSS للحركات البسيطة، ومكتبة Motion عند الحاجة للحركات المركبة، وWebGL عند الحاجة إلى المؤثرات الرسومية المتقدمة.

لا تجعل حركات التنقل تؤخر الاستجابة الفعلية للواجهة.

احترم إعدادات prefers-reduced-motion.

---

# 8. إعادة بناء الموقع التسويقي بالكامل

أريد موقعًا تسويقيًا حديثًا للغاية، بمستوى جودة Flovoo أو أفضل، وبأسلوب مستقل خاص بلبيلي.

يجب أن يجمع بين:

- Modern SaaS Design.
- Premium Typography.
- Interactive Illustrations.
- Cinematic Visual Effects.
- 3D Perspective.
- Smooth Motion.
- Minimal Layout.
- Clear Product Storytelling.
- High-performance Animations.

## 8.1 Hero Section

قم ببناء Hero احترافي ومتقدم يتضمن:

- عنوانًا تسويقيًا واضحًا.
- وصفًا مختصرًا لقيمة المنصة.
- أزرار بدء الاستخدام واستعراض المنتج.
- خلفية تفاعلية متقدمة.
- رسوم جسيمات ضوئية.
- تدرجات لونية.
- محاكاة حقيقية لواجهة Labbily.
- بطاقات متحركة تمثل قنوات التواصل.
- ظهور الرسائل تدريجيًا.
- محاكاة استجابة وكيل الذكاء الاصطناعي.
- تأثير منظور ثلاثي الأبعاد مرتبط بالتمرير.
- تأثيرات إضاءة وتفاعل مع مؤشر الفأرة.

لا تستخدم صور Dashboard عشوائية أو قوالب جاهزة منخفضة الجودة.

أنشئ محاكاة للمنتج تتوافق مع وظائف Labbily الحقيقية، باستخدام بيانات اصطناعية مخصصة للعرض.

## 8.2 Flow Field Animation

استفد من فكرة Flow Field المكتشفة في Flovoo.

أنشئ نظامًا أصليًا يعتمد عند الحاجة على:

- Native WebGL.
- GLSL Vertex and Fragment Shaders.
- Particle Systems.
- Mouse Interaction.
- Dynamic Gradients.
- Smooth Particle Movement.
- Responsive Canvas.

يجب أن يمثل هذا التأثير تدفق محادثات العملاء من قنوات متعددة وصولًا إلى نظام Labbily الموحد.

أوقف الحركة عند عدم ظهور القسم أو إخفاء تبويب المتصفح.

وفّر بديلًا ثابتًا خفيفًا للأجهزة التي لا تدعم WebGL أو التي تعاني من ضعف الأداء.

## 8.3 Bento Grid

أنشئ شبكة بطاقات تفاعلية متفاوتة الأحجام، تعرض الأنظمة الفعلية للبيلي:

- Unified Inbox.
- AI Agents.
- Customer Management.
- Automation.
- Communication Channels.
- Team Collaboration.
- Analytics.
- Campaign Management، بحسب نطاق الوظائف المعتمدة.

يجب أن تحتوي البطاقات على نماذج مصغرة حية أو رسوم توضيحية متحركة للمنتج، وليس مجرد أيقونات وعناوين.

أضف Spotlight Hover Effect بشكل مدروس.

## 8.4 Product Demonstrations

أنشئ عروضًا تفاعلية توضيحية تمثل:

- استقبال رسالة واتساب.
- انتقال المحادثة إلى وكيل الذكاء الاصطناعي.
- البحث داخل قاعدة المعرفة.
- توليد الرد.
- تحويل المحادثة إلى موظف.
- تحديث مرحلة العميل.
- تشغيل مسار أتمتة.
- ظهور النتائج داخل لوحة التقارير.

يجب ألا تتطلب هذه العروض استدعاء OpenAI أو Meta أو قاعدة بيانات فعلية.

## 8.5 نظام الرسوم والوسائط

قم بإنشاء Illustration System مستقل يشمل:

- Original SVG Illustrations.
- 3D-style Product Graphics.
- Floating UI Elements.
- Animated Communication Icons.
- AI Agent Illustrations.
- Workflow Illustrations.
- Customer Journey Graphics.
- Empty State Illustrations.
- Onboarding Illustrations.

استخدم WebP وAVIF وWebM عند الحاجة، وراعِ أحجام الملفات وجودة العرض.

لا تعتمد على صور المنافس أو روابط وسائطه الخارجية.

## 8.6 الصفحات التسويقية

طوّر جميع الصفحات الحالية، بما فيها:

- الصفحة الرئيسية.
- الحلول.
- المنتجات.
- إدارة المحادثات.
- وكلاء الذكاء الاصطناعي.
- الأتمتة.
- إدارة العملاء.
- قنوات التواصل.
- الأسعار والباقات.
- الأسئلة الشائعة.
- من نحن.
- التواصل.
- السياسات القانونية.
- مركز المساعدة، إذا كان ضمن نطاق المشروع.

احرص على توحيد Header وFooter والقوائم والانتقالات والهوية البصرية بين جميع الصفحات.

لا تنشر أرقام أداء أو شهادات عملاء أو ادعاءات تسويقية غير مثبتة.

---

# 9. تطوير معمارية الواجهات الأمامية

أريد تجربة تنقل حديثة تشبه تطبيقات SaaS الاحترافية، دون إعادة تحميل الصفحة بالكامل عند الانتقال بين التبويبات والأنظمة الداخلية.

افحص البنية الحالية وحدد أفضل طريقة لتحقيق:

- Client-side Navigation.
- Persistent Application Shell.
- Persistent Sidebar.
- Nested Layouts.
- Route-level Code Splitting.
- Lazy Loading.
- Route Prefetching بشكل انتقائي.
- Component-level Data Fetching.
- Query Caching.
- Background Revalidation.
- Optimistic Updates مع التراجع عند الفشل.
- Request Deduplication.
- Request Cancellation.
- State Preservation.
- Error Boundaries.
- Route-level Loading States.

يجب أن تبقى القائمة الجانبية والهيكل العام ثابتين أثناء التنقل، ويتم تحديث المحتوى المطلوب فقط.

حافظ على دعم:

- الروابط المباشرة Deep Linking.
- زر الرجوع والتقدم في المتصفح.
- إعادة تحميل الصفحة.
- صلاحيات المسارات.
- الجلسات.
- حالة اللغة والثيم.
- عزل بيانات الشركات.

لا تقم بترحيل المشروع بالكامل إلى Next.js أو أي إطار آخر لمجرد أن Flovoo تستخدمه.

إذا كان المشروع الحالي قادرًا على تحقيق النتائج المطلوبة بتعديلات أقل، فاعتمد المسار الأقل مخاطرة.

---

# 10. تطوير التسجيل وتهيئة الشركات

استفد من رحلة Onboarding المكونة من ست مراحل التي تمت دراستها في Flovoo.

المراحل المقترحة للبيلي:

1. بيانات الشركة.
2. طبيعة النشاط التجاري.
3. حجم الفريق.
4. قنوات التواصل المستخدمة.
5. الأهداف والأولويات.
6. استكمال الملف الشخصي.

قم بتصميم تجربة حديثة تشمل:

- Progress Indicator.
- Interactive Selection Cards.
- Smooth Step Transitions.
- Form Validation.
- Save and Resume.
- Personalized Recommendations.
- Getting Started Checklist.

بعد الدخول إلى مساحة العمل، تظهر قائمة مهام مخصصة حسب احتياجات الشركة:

- ربط أول قناة.
- إنشاء أول وكيل.
- إضافة مصدر معرفة.
- دعوة أول موظف.
- إعداد مراحل العملاء.
- تجربة أول محادثة.
- إنشاء أول مسار أتمتة.

اجعل التوصيات مرتبطة بنشاط الشركة وأهدافها.

حافظ على سياسات التسجيل والتحقق والاشتراك والموافقة الإدارية الحالية، ولا تتجاوزها.

لا تفعّل خدمات مدفوعة تلقائيًا بسبب اختيارات العميل في Onboarding.

---

# 11. إعادة تصميم مساحة عمل الشركات

أريد Workspace احترافية وعملية، مستوحاة من بساطة Flovoo وحداثة تجربة الاستخدام.

يجب أن تكون سريعة وواضحة وسهلة الاستخدام لساعات طويلة، دون تأثيرات بصرية مرهقة.

## 11.1 Application Shell

طوّر:

- Collapsible Sidebar.
- Workspace Switcher.
- Navigation Groups.
- Active Navigation States.
- User Menu.
- Notifications Center.
- Global Search عند توفر البنية اللازمة.
- Contextual Help.
- Subscription Usage Indicator.
- Responsive Mobile Navigation.

يجب أن يعتمد ظهور الأقسام على صلاحيات المستخدم والباقات والخدمات المتاحة.

## 11.2 Unified Inbox

طوّر واجهة المحادثات لتشمل، وفق الوظائف الحالية:

- قائمة المحادثات.
- الفلاتر والبحث.
- المحادثات غير المقروءة.
- المحادثات المعينة للموظف.
- المحادثات غير المسندة.
- المحادثات المفتوحة والمغلقة.
- التصفية بحسب القناة والفريق.
- منطقة الرسائل.
- بيانات العميل.
- الملاحظات الداخلية.
- حالة وكيل الذكاء الاصطناعي.
- التحويل إلى موظف.
- الردود السريعة.
- المرفقات.
- حالة الإرسال والتسليم والقراءة، حسب القناة.
- مؤشر الكتابة عند توفره.
- حالات الاتصال والانقطاع.

حافظ على التمرير واستقرار الرسائل وعدم إعادة تحميل المحادثة بالكامل عند وصول رسالة جديدة.

لا تعرض حالة إرسال أو قراءة غير مؤكدة من النظام.

## 11.3 Customer Management — CRM

طوّر واجهات إدارة العملاء لتشمل:

- Contact Profiles.
- Data Tables.
- Advanced Filters.
- Search.
- Custom Fields.
- Tags.
- Customer Lifecycle.
- Customer Segments.
- Conversation History.
- Assigned Employees.
- Kanban View عند توافقه مع البنية الحالية.
- Customer Activity Timeline.
- CSV Import/Export وفق الصلاحيات.

عالج بشكل كامل مشاكل تباين النصوص والخلفيات في الوضع الداكن والفاتح.

## 11.4 AI Agent Management

طوّر تجربة إدارة الوكلاء بحيث تشمل:

- Agent List.
- Agent Creation.
- Agent Templates.
- Reception Agent.
- Sales Agent.
- Support Agent.
- Custom Agent.
- Instructions Editor.
- Personality & Tone.
- Language Settings.
- Knowledge Sources.
- Agent Skills.
- Allowed Actions.
- Channel Assignment.
- Human Handoff.
- Testing Playground.
- Draft and Publish.
- Version History عند الحاجة.
- Usage Analytics.
- Execution Logs.

اجعل إعداد الوكيل بسيطًا للمستخدم العادي، مع توفير إعدادات متقدمة للمستخدمين الذين يحتاجون إليها.

حافظ على الفصل بين اختبار الوكيل ونشره وتشغيله مع العملاء الحقيقيين.

## 11.5 Workflow Builder

طوّر نظام الأتمتة المرئي بالاستفادة من Flovoo والمراجع الوظيفية السابقة.

الخصائص المستهدفة:

- Visual Workflow Canvas.
- Drag & Drop.
- Nodes and Connections.
- Zoom & Pan.
- Mini Map عند الحاجة.
- Node Configuration.
- Conditional Branches.
- Workflow Templates.
- Draft and Publish.
- Validation.
- Test Execution.
- Execution History.
- Failure Details.

ركز على الإجراءات الأساسية:

- إرسال رسالة.
- طرح سؤال.
- تشغيل وكيل AI.
- التفرع الشرطي.
- تعيين موظف.
- تحديث بيانات العميل.
- الانتظار.
- إغلاق المحادثة.

لا تضف عشرات العقد لمجرد وجودها لدى المنافس.

اربط المحرر بمحرك التنفيذ الحقيقي المعتمد داخل المشروع.

## 11.6 Channel Management

طوّر مركزًا واضحًا لإدارة القنوات يشمل:

- WhatsApp Business Platform.
- Instagram.
- Facebook Messenger.
- TikTok ضمن النطاق المستقبلي المعتمد.
- Snapchat فقط إذا توفر تكامل رسمي مناسب.

لكل قناة اعرض:

- حالة الاتصال.
- الحساب المرتبط.
- الصلاحيات.
- حالة المزامنة.
- تاريخ آخر تحديث.
- الأخطاء.
- إعادة الربط.
- الفصل.
- سجل العمليات.
- تعيين فريق أو وكيل حسب النظام الحالي.

حافظ على التكاملات الرسمية.

لا تستخدم طرق ربط غير معتمدة لتجاوز مراجعات Meta أو القيود الرسمية.

## 11.7 التقارير والتحليلات

طوّر لوحة تقارير حديثة تتضمن:

- Conversation Analytics.
- Customer Analytics.
- Team Performance.
- First Response Time.
- Resolution Time.
- AI Agent Performance.
- Channel Performance.
- Automation Success and Failure.
- Usage Analytics.
- Subscription Limits.

افصل بين:

- تكلفة Meta.
- تكلفة الذكاء الاصطناعي.
- تكلفة اشتراك Labbily.

جميع المؤشرات يجب أن تعتمد على بيانات حقيقية، مع توضيح أي تقديرات.

## 11.8 الأنظمة التشغيلية الإضافية

راجع إمكانية تحسين الأنظمة التالية وفق خارطة الطريق المعتمدة:

- WhatsApp Templates.
- Quick Replies.
- Business Hours.
- Tasks.
- Team Management.
- Notifications.
- Support Tickets.
- Customer Fields.
- Customer Lifecycle Settings.
- Subscription Management.
- Usage Monitoring.
- Campaign Management.

لا توسّع النطاق تلقائيًا إلى أنظمة الإعلانات أو الشركاء أو التكاملات الخارجية غير الضرورية.

---

# 12. تطوير مساحة عمل مدير مزود الخدمة

أريد لوحة مدير مزود الخدمة أكثر احترافية وتنظيمًا، مع إمكانية التحكم في المنصة دون الرجوع إلى الأكواد لإجراء الإعدادات التشغيلية المعتادة.

طوّر واجهات إدارة:

- الشركات.
- المستخدمين.
- الأدوار والصلاحيات.
- الباقات والاشتراكات.
- الخدمات والمزايا المتاحة.
- حدود الاستخدام.
- مزودي الخدمات.
- قنوات Meta.
- اتصالات OpenAI.
- النماذج المسموح بها.
- سياسات الذكاء الاصطناعي.
- تكاليف الاستخدام.
- الفواتير وفق النظام المعتمد.
- سجلات النشاط.
- الأخطاء.
- Webhook Monitoring.
- Queue Monitoring.
- System Health.
- Feature Flags.
- إعدادات المنصة.
- القوالب العامة.
- المحتوى التسويقي القابل للإدارة عند الحاجة.

يجب الحفاظ على فصل بوابة إدارة مزود الخدمة عن الموقع التسويقي العام.

لا يكفي إخفاء رابط الإدارة؛ يجب حماية جميع مساراتها وواجهات API الخاصة بها بصلاحيات خادمية مناسبة.

---

# 13. نظام إدارة الذكاء الاصطناعي وتكاليفه

لا أريد ربط كل وكيل بمفتاح مستقل بطريقة عشوائية.

استفد من البنية الحالية أو طوّر طبقة مركزية لإدارة الذكاء الاصطناعي تتولى:

- إدارة اتصالات OpenAI.
- إدارة النماذج المتاحة.
- اختيار النموذج الافتراضي.
- تحديد الميزانيات والحصص.
- تسجيل Input وOutput Tokens.
- حساب تكلفة الاستخدام.
- مراقبة الأخطاء.
- مراقبة زمن الاستجابة.
- التحكم في النماذج حسب الباقة.
- إيقاف الاستخدام عند تجاوز الحدود المعتمدة.
- فصل استخدام الشركات عن بعضها.

اعتمد نماذج اقتصادية وفعالة لخدمة العملاء بدل استخدام النماذج الأعلى تكلفة لجميع الرسائل.

استخدم القواعد التقليدية والردود الجاهزة عندما لا تكون هناك ضرورة لاستدعاء نموذج ذكاء اصطناعي.

لا تضف مزودين أو نماذج جديدة دون حاجة مثبتة.

لا تعرض مفاتيح API للمستخدم بعد الحفظ، ولا تضعها في أكواد المتصفح أو السجلات.

---

# 14. نظام Loading وEmpty States

أريد معالجة جميع حالات التحميل وعدم وجود البيانات على مستوى المنصة بالكامل.

يجب أن يشمل:

- الموقع التسويقي.
- تسجيل الدخول.
- التسجيل.
- مساحة عمل الشركات.
- مساحة عمل مدير مزود الخدمة.
- المحادثات.
- العملاء.
- الوكلاء.
- الأتمتة.
- التقارير.
- الإعدادات.

حافظ على Loading Indicator المعتمد سابقًا للبيلي، وطوّره عند الحاجة دون استبداله عشوائيًا.

طوّر نظامًا موحدًا يشمل:

- Branded Loader.
- Route Loading.
- Skeleton Components.
- Inline Loading.
- Button Loading.
- Background Refresh Indicators.
- Empty States.
- Error States.
- Offline States.

قم بتحسين حالة Your inbox is clear والحالات المشابهة باستخدام رسوم أصلية حديثة ومتناسقة مع الهوية.

تجنب إظهار شاشة تحميل كاملة عند تحديث عنصر بسيط.

لا تستخدم Skeleton بصورة تؤدي إلى اهتزاز التخطيط أو ظهور المحتوى القديم بصورة مزعجة.

---

# 15. الأداء وتقليل استهلاك الموارد

هذا شرط أساسي في المشروع.

أريد الوصول إلى مستوى عالٍ من الحداثة والحركات دون زيادة غير مبررة في استهلاك Vercel أو Neon أو الخدمات الخارجية.

قم بتطبيق:

- Lazy Loading.
- Dynamic Imports.
- Tree Shaking.
- Code Splitting.
- Bundle Optimization.
- Image Optimization.
- Font Subsetting.
- Asset Caching.
- Responsive Images.
- Request Deduplication.
- Debounce and Throttle.
- Virtualized Lists عند الحاجة.
- Efficient Pagination.
- Database Query Optimization عند ثبوت الحاجة.
- Browser-side Animations.
- IntersectionObserver.
- Page Visibility API.

بالنسبة إلى WebGL:

- لا تشغّل حلقات الحركة طوال الوقت.
- أوقفها خارج نطاق رؤية المستخدم.
- أوقفها عند إخفاء تبويب المتصفح.
- اضبط كثافة الجسيمات بحسب قدرة الجهاز.
- قلل دقة العرض على الأجهزة الضعيفة.
- نظّف الموارد عند إزالة المكون.
- استخدم بديلًا ثابتًا عند الحاجة.

بالنسبة إلى التحديثات اللحظية:

- استفد من آلية الاتصال الحالية.
- لا تستخدم Polling مستمرًا لجميع الصفحات.
- لا تفترض أن Vercel Functions مناسبة لاستضافة خادم WebSocket دائم.
- لا تنشئ خدمة خارجية مدفوعة إلا بعد تقييم الحاجة والتكلفة.
- راعِ إعادة الاتصال ومنع التكرار واستعادة الأحداث المفقودة.

يجب ألا تؤدي الحركات أو العروض التسويقية إلى استدعاءات متكررة للخادم أو قاعدة البيانات أو OpenAI.

---

# 16. قابلية التوسع والمعمارية التشغيلية

حافظ على معمارية Multi-Tenant SaaS الحالية وطوّرها عند الحاجة المثبتة.

يجب أن تستهدف المنصة مبدئيًا:

- 30–100 شركة.
- 100–1,000 رسالة يوميًا لكل شركة.

هذه أرقام تخطيطية لا تمثل حملًا إنتاجيًا مثبتًا.

حافظ على بنية تحتية مشتركة للشركات مع عزل صارم للبيانات، بدل إنشاء خادم مستقل لكل شركة دون حاجة.

راجع:

- Tenant Isolation.
- RBAC.
- Authentication.
- Authorization.
- Audit Logs.
- Rate Limiting.
- Webhook Verification.
- Idempotency.
- Message Queues.
- Retry Mechanisms.
- Backup and Restore.
- Usage Limits.

لا تقم بإعادة بناء الأنظمة الخلفية لمجرد تغيير الواجهة الأمامية.

أي تعديل معماري أو ترحيل قاعدة بيانات يجب أن يكون مبررًا وموثقًا ومختبرًا وقابلًا للتراجع.

---

# 17. الأمان وحماية البيانات

تأكد من أن التطوير الجديد لا يتسبب في:

- Cross-Tenant Data Leakage.
- Broken Access Control.
- IDOR.
- XSS.
- CSRF.
- SQL Injection.
- Exposure of API Keys.
- Unauthorized Admin Access.
- Client-side Permission Bypass.
- Sensitive Data Logging.

استخدم بيانات اصطناعية في اختبارات ومعاينات التصميم.

إذا احتجت ملفات HAR المرجعية، استخدم نسخًا منقحة محليًا لأغراض التحليل فقط.

لا تعِد تشغيل طلبات المنافس باستخدام بيانات جلساته أو رموز المصادقة الموجودة في التسجيلات.

لا تعتمد على API خاص بمنصة Flovoo أو أي خدمة غير مصرح باستخدامها.

---

# 18. استراتيجية التنفيذ

نفّذ العمل على مراحل واضحة ومتتابعة.

## Phase 0 — Baseline Audit

فحص المشروع والإصدارات والفروع الحالية والاختبارات والأداء.

## Phase 1 — Design Foundation

تأسيس Design Tokens والثيمات والخطوط والألوان.

## Phase 2 — Component Library

توحيد وبناء المكونات المركزية.

## Phase 3 — Motion & Illustration System

تأسيس الحركات والرسوم والمؤثرات المتقدمة.

## Phase 4 — Marketing Website

إعادة تطوير الموقع التسويقي بالكامل.

## Phase 5 — Authentication & Onboarding

تطوير التسجيل والدخول وتهيئة الشركات.

## Phase 6 — Workspace Architecture

تطوير الهيكل العام والتنقل والتحديثات الجزئية.

## Phase 7 — Customer Workspace

تطوير المحادثات والعملاء والوكلاء والأتمتة والقنوات والتقارير والإعدادات.

## Phase 8 — Provider Workspace

تطوير لوحة مدير مزود الخدمة والأنظمة التشغيلية.

## Phase 9 — Functional Integration

التأكد من ارتباط جميع الواجهات بالوظائف الفعلية، واستكمال الفجوات الأساسية التي تقع ضمن نطاق التطوير المعتمد.

## Phase 10 — Performance & Security

تحسين الأداء ومراجعة الأمان وعزل البيانات.

## Phase 11 — Testing & Quality Assurance

إجراء الاختبارات الوظيفية والبصرية والتقنية.

## Phase 12 — Preview & Release Readiness

نشر نسخة Preview مستقلة، وإعداد تقرير الاعتماد النهائي.

لا تكتفِ بكتابة الخطة أو إنشاء وثائق التوصيات؛ المطلوب تنفيذ التطوير فعليًا.

نفّذ المراحل على دفعات مترابطة، واختبر كل دفعة قبل الانتقال إلى المرحلة التالية.

---

# 19. الاختبارات ومعايير القبول

قم بإجراء:

- Unit Tests.
- Integration Tests.
- End-to-End Tests.
- API Contract Tests.
- Authentication Tests.
- Authorization Tests.
- Multi-Tenant Isolation Tests.
- Visual Regression Tests.
- Responsive Tests.
- RTL/LTR Tests.
- Dark/Light Mode Tests.
- Accessibility Tests.
- Performance Tests.
- Cross-browser Tests.

اختبر جميع رحلات الاستخدام الأساسية.

استخدم Playwright أو الأدوات المتوافقة مع بيئة الاختبارات الحالية.

اختبر الواجهات على أحجام متعددة، منها:

- 360px.
- 390px.
- 768px.
- 1024px.
- 1440px.
- 1920px.

استهدف للموقع التسويقي، تحت ظروف اختبار مناسبة:

- LCP: لا يتجاوز 2.5 ثانية.
- INP: لا يتجاوز 200ms.
- CLS: لا يتجاوز 0.1.
- Lighthouse Performance: 90+ قدر الإمكان.
- Accessibility: 95+ قدر الإمكان.

ميّز بين القياسات المختبرية والقياسات الميدانية الفعلية.

يجب مقارنة نتائج الأداء قبل وبعد التطوير.

لا تخفّض جودة الوظائف أو الأمان من أجل الحصول على نتيجة Lighthouse أعلى.

---

# 20. معايير الجودة البصرية

لا أريد واجهات تقليدية أو تصميمًا يبدو كقالب Dashboard جاهز.

أريد:

- Premium SaaS Quality.
- Modern Visual Hierarchy.
- Professional Typography.
- Balanced White Space.
- Consistent Components.
- Smooth Animations.
- Original Illustrations.
- High-quality Product Storytelling.
- Clean Dashboard Layouts.
- Instant User Feedback.
- Cohesive Visual Identity.

تجنب:

- الإفراط في البطاقات.
- التدرجات العشوائية.
- الظلال الثقيلة.
- الألوان غير المتناسقة.
- الفراغات غير المبررة.
- النصوص ضعيفة التباين.
- الحركات المزعجة.
- الأيقونات غير الموحدة.
- الانتقالات البطيئة.
- الصفحات الفارغة غير المصممة.
- المكونات المكررة.
- الواجهات الوهمية.

التصميم النهائي يجب أن يبدو وكأنه منتج واحد متكامل، وليس مجموعة صفحات صممها مطورون مختلفون.

---

# 21. التوثيق المطلوب

أنشئ أو حدّث الوثائق التالية بما يتوافق مع هيكل المشروع:

- `docs/modernization/BASELINE_AUDIT.md`
- `docs/modernization/FLOVOO_REFERENCE_ANALYSIS.md`
- `docs/modernization/GAP_ANALYSIS.md`
- `docs/modernization/DESIGN_SYSTEM_V2.md`
- `docs/modernization/MOTION_SYSTEM.md`
- `docs/modernization/FRONTEND_ARCHITECTURE.md`
- `docs/modernization/COMPONENT_INVENTORY.md`
- `docs/modernization/PERFORMANCE_REPORT.md`
- `docs/modernization/SECURITY_REVIEW.md`
- `docs/modernization/TESTING_REPORT.md`
- `docs/modernization/IMPLEMENTATION_PROGRESS.md`
- `docs/modernization/RELEASE_READINESS.md`

حدّث ملفات المعرفة الحالية في `docs/project-knowledge` عند اعتماد التغييرات.

يجب أن تتضمن مصفوفة التطوير:

- الوظيفة المرجعية.
- فائدتها للبيلي.
- الوضع الحالي.
- التغيير المطلوب.
- الأولوية.
- الاعتماديات.
- التكلفة المتوقعة.
- الاختبار المطلوب.
- حالة التنفيذ.
- دليل الإنجاز.

ميّز بين ما تمت ملاحظته في Flovoo وما تم استنتاجه وما تم اقتراحه للبيلي.

---

# 22. إدارة GitHub والنشر على Vercel

اعمل بطريقة احترافية وآمنة:

- افحص الفرع الحالي والتغييرات غير المحفوظة.
- حدد نقطة الانطلاق المناسبة دون إلغاء أعمال سابقة.
- أنشئ فرع تطوير مستقلًا وفق قواعد المستودع.
- استخدم Commits صغيرة وواضحة.
- حدّث سجل التقدم بعد كل مرحلة.
- حافظ على إمكانية Rollback.
- لا ترفع ملفات HAR أو الأسرار أو البيانات الخاصة.
- أنشئ Pull Request واضحًا يتضمن التغييرات والأدلة.
- شغّل CI والاختبارات المطلوبة.
- جهّز Vercel Preview معزولة عن بيانات الإنتاج.

يمكن استخدام اسم فرع مثل:

`feat/labbily-visual-interactive-evolution`

إذا كان مناسبًا لوضع المستودع الحالي.

لا تقم بالدمج في main أو النشر الرسمي إلى Production دون اجتياز الاختبارات والحصول على اعتماد صريح للنشر الرسمي.

---

# 23. آلية العمل المطلوبة من Codex

تعامل مع المهمة كمشروع هندسي متكامل، وليس كمجموعة تعديلات منفصلة.

- اتخذ القرارات الهندسية المعتادة بشكل مستقل وفق متطلبات المشروع.
- لا تتوقف لطلب الموافقة على كل تعديل صغير.
- عند وجود عائق، افحصه وابحث عن حل آمن ومناسب.
- إذا تعذر تنفيذ بند بسبب اعتماد خارجي، وثّقه واستكمل البنود الأخرى.
- لا تعتبر الواجهة مكتملة إن كانت وظيفتها الأساسية غير مرتبطة بالنظام.
- لا تخفِ الأخطاء أو تتجاوز الاختبارات الفاشلة.
- لا تضع بيانات وهمية في واجهات الإنتاج لإظهار أن النظام يعمل.
- لا توسّع نطاق التطوير إلى خدمات غير مطلوبة.
- لا تستبدل الأنظمة المستقرة دون إثبات فائدة التغيير.
- حافظ على سجل واضح للقرارات التقنية والأعمال المتبقية.

إذا تعذر إكمال جميع المراحل ضمن جلسة واحدة، احفظ نقطة استئناف دقيقة تتضمن آخر Commit والاختبارات المنفذة والبنود المتبقية، بحيث يمكن متابعة العمل من الحالة نفسها دون إعادة التحليل من البداية.

---

# 24. التقرير النهائي المطلوب

بعد التنفيذ، قدّم تقريرًا شاملًا باللغة العربية يحتوي على:

1. ملخص التطوير.
2. الوضع السابق والحالي للمنصة.
3. التحسينات البصرية.
4. التحسينات التفاعلية.
5. التحسينات المعمارية.
6. الأنظمة التي تم تطويرها.
7. المكونات التي تم توحيدها.
8. الحركات والمؤثرات المضافة.
9. نتائج مقارنة الأداء قبل وبعد.
10. نتائج اختبارات الأمان.
11. نتائج الاختبارات الوظيفية.
12. صور الواجهات بعد التطوير.
13. قائمة الملفات المعدلة.
14. القرارات الهندسية ومبرراتها.
15. المشكلات التي تم حلها.
16. المتطلبات الخارجية المتبقية.
17. حالة كل مرحلة.
18. رابط Pull Request.
19. رابط Vercel Preview.
20. آخر Commit.
21. تقييم الجاهزية للنشر الرسمي.

لا تعلن اكتمال أي مرحلة دون دليل قابل للتحقق.

---

# الهدف النهائي

أريد أن تصبح Labbily منصة SaaS حديثة ومتطورة تجمع بين:

- الحداثة البصرية الموجودة في Flovoo.
- جودة الرسوم والأنميشن والمؤثرات التفاعلية.
- سلاسة التنقل بين الصفحات.
- بساطة تجربة المستخدم.
- احترافية إدارة محادثات العملاء.
- سهولة إعداد وكلاء الذكاء الاصطناعي.
- قوة الأتمتة.
- تكامل القنوات.
- مركزية الإدارة.
- انخفاض التكاليف التشغيلية.
- قابلية التوسع.
- الأمان والاستقرار.

أريد الوصول إلى مستوى Flovoo من حيث النضج البصري والتفاعلي والوظيفي، أو تجاوزه، مع المحافظة على استقلالية Labbily وهويتها ومعماريتها واحتياجات السوق المستهدف.

ابدأ الآن بالتدقيق الهندسي الشامل، ثم انتقل إلى التنفيذ الفعلي وفق المراحل المحددة، ولا تكتفِ بتقديم الاقتراحات أو كتابة الخطة فقط.