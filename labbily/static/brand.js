'use strict';
const brandName=()=>LANG==='en'?(identity().name_en||'Labbily'):(identity().name||'Labbily');
const identity=()=>catalog?.brand||{};
const workspaceIcons = Object.freeze({
  overview: 'dashboard',
  setup: 'setup-checklist',
  inbox: 'messages',
  contacts: 'contacts',
  lifecycle: 'lifecycle',
  tasks: 'calendar',
  requests: 'customer-support',
  projects: 'project-folder',
  tenants: 'organization',
  channels: 'cable',
  integrations: 'integrations',
  agents: 'ai-assistant',
  workflows: 'workflow',
  campaigns: 'campaigns',
  agentpolicy: 'agent-access',
  metadata: 'catalog',
  reports: 'analytics',
  audit: 'history',
  team: 'team',
  settings: 'settings',
  account: 'user-profile',
  privacy: 'privacy-lock',
  privacyops: 'mail-jobs',
  content: 'site-editor',
  billing: 'credit-card',
  commerce: 'plans',
  operations: 'pulse',
});
const settingIcons = Object.freeze({
  organization: 'organization',
  members: 'user-profile',
  teams: 'team',
  hours: 'clock',
  stages: 'lifecycle',
  fields: 'custom-fields',
  replies: 'quick-reply',
  notifications: 'notifications',
  templates: 'file-text',
  library: 'book-open',
  costs: 'receipt',
});
// Compatibility names used by the public marketing pages.
const iconAliases = Object.freeze({grid:'dashboard', trend:'analytics', people:'team', layers:'workflow', link:'integrations'});
function icon(name) {
  const symbol = Object.hasOwn(iconAliases, name) ? iconAliases[name] : name;
  if (!symbol || !/^[a-z][a-z0-9-]*$/.test(symbol)) return '';
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-icon="${symbol}"><use href="/static/labbily/icons/sprite.svg#${symbol}"></use></svg>`;
}
function brandLogo(dark=false, compact=false) {
  const brand = identity();
  const src = (dark ? brand.logo_dark : brand.logo_light) || `/static/labbily/logos/on-${dark ? 'dark' : 'light'}.svg`;
  return `<a class="logo brand-logo" href="/" aria-label="${esc(brandName())} — ${tr("الرئيسية")}">
    <img class="wordmark" src="${esc(src)}" alt="${esc(brandName())}" width="152">
    ${compact ? '<img class="brand-symbol" src="/static/labbily/logos/symbol.svg" alt="" width="42">' : ''}
  </a>`;
}
function conversationArtwork(customImage='') {
  if (customImage) return `<div class="scene-custom"><img src="${esc(customImage)}" alt=""></div>`;
  return `<div class="conversation-art" aria-hidden="true">
    <div class="conversation-pair">
      <img class="bubble cobalt" src="/static/labbily/chat-cobalt.svg" alt="" width="260" height="205">
      <img class="bubble pearl" src="/static/labbily/chat-pearl.svg" alt="" width="260" height="205">
    </div></div>`;
}
function inboxShowcase() {
  const examples = [
    [sv('ليان','Layan'),sv('الطلبات','Orders'),sv('هل يمكنني تعديل موعد التوصيل؟','Can I change my delivery date?'),sv('أكيد، أي يوم يناسبك؟','Of course. Which day works for you?')],
    [sv('سالم','Salem'),sv('الحجوزات','Bookings'),sv('هل يتوفر موعد مساء الخميس؟','Is Thursday evening available?'),sv('يتوفر موعد الساعة السادسة. هل أحجزه لك؟','Six o’clock is available. Shall I book it for you?')]
  ];
  return `<figure class="inbox-showcase"><figcaption>${icon('messages')} ${sv('صندوق المحادثات','Team inbox')}<small>${sv('معاينة تفاعلية','Interactive preview')}</small></figcaption>
    <div class="showcase-choices">${examples.map(([name,topic],i)=>`<button type="button" class="showcase-tab" data-example="${i}" aria-pressed="${i===0}"><b>${name}</b><small>${topic}</small></button>`).join('')}</div>
    ${examples.map(([name,topic,incoming,reply],i)=>`<div class="example-thread" data-thread="${i}" ${i?'hidden':''}><p><small>${name}</small>${incoming}</p><p><small>${sv('فريق الخدمة','Service team')}</small>${reply}</p></div>`).join('')}
    </figure>`;
}

function mountBrand(){document.documentElement.dataset.icons=identity().icon_style||'outline';document.documentElement.dataset.logoPosition=identity().logo_position||'start';document.title=(document.querySelector('h1')?.textContent||tr("حلول المبيعات والتواصل"))+' | '+brandName();document.querySelector('meta[name="theme-color"]').content=identity().primary||'#2F5BFF';const toggler=document.querySelector('#menu-toggle'),nav=document.querySelector('#public-nav');if(toggler){const close=()=>{nav.classList.remove('is-open');toggler.setAttribute('aria-expanded','false')};toggler.onclick=()=>{const open=nav.classList.toggle('is-open');toggler.setAttribute('aria-expanded',String(open))};nav.addEventListener('click',e=>{if(e.target.closest('a'))close()});document.onkeydown=e=>{if(e.key==='Escape'){close();toggler.focus()}}}if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&'IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('revealed');observer.unobserve(e.target)}}),{threshold:.08});document.querySelectorAll('.reveal').forEach(e=>{e.classList.add('reveal-ready');observer.observe(e)})}}
publicShell=function(body){const b=identity(),c=catalog.content;app.innerHTML=`<div class="public-site"><header class="public-header"><div class="header-inner wrap">${brandLogo(true)}<button id="menu-toggle" class="menu-toggle outline" type="button" aria-expanded="false" aria-controls="public-nav" aria-label="${tr("فتح قائمة التنقل")}">☰</button><nav id="public-nav" class="nav" aria-label="${tr("التنقل الرئيسي")}"><a href="/services">${tr("حلولنا")}</a><a href="/platform">${tr("المنصة")}</a><a href="/pricing">${sv("الأسعار","Pricing")}</a><a href="${b.sections.includes('about')?'/#about':'/about'}">${tr("عن ")}${esc(brandName())}</a><a href="${b.sections.includes('process')?'/#process':'/how-it-works'}">${tr("كيف نعمل")}</a><a href="${b.sections.includes('contact')?'/#contact':'/request'}">${tr("تواصل معنا")}</a></nav><div class="header-actions">${themeControl()}${languageLink()}<a class="login-link" href="/login">${tr("تسجيل الدخول")}</a><a class="button small" href="/request">${tr("ابدأ الآن ")}${icon('arrow')}</a></div></div></header><main id="main" class="wrap">${body}</main><footer class="footer wrap"><div class="footer-main"><div>${brandLogo(true)}<p>${tr("محادثات أقرب. علاقات أقوى. فرص أوضح.")}</p></div><div><h3>${tr("اكتشف ")}${esc(brandName())}</h3><div class="footer-links"><a href="/services">${tr("الحلول والخدمات")}</a><a href="/platform">${tr("مساحة العمل")}</a><a href="/how-it-works">${tr("طريقة العمل")}</a><a href="/faq">${tr("الأسئلة الشائعة")}</a></div></div><div><h3>${tr("لنبدأ التواصل")}</h3><div class="footer-links"><a href="/request">${tr("اطلب عرضًا")}</a>${c.contact_email?`<a href="mailto:${esc(c.contact_email)}"><bdi dir="ltr">${esc(c.contact_email)}</bdi></a>`:''}${c.contact_phone?`<a href="tel:${esc(c.contact_phone)}" dir="ltr">${esc(c.contact_phone)}</a>`:''}${[['social_instagram','Instagram'],['social_linkedin','LinkedIn'],['social_x','X']].filter(([k])=>b[k]).map(([k,n])=>`<a href="${esc(b[k])}" target="_blank" rel="noopener noreferrer">${n} ↗</a>`).join('')}</div></div></div><div class="copyright"><span>© ${new Date().getFullYear()} ${esc(brandName())}. ${tr("جميع الحقوق محفوظة.")}</span><div><a href="/privacy">${tr("سياسة الخصوصية")}</a><a href="/terms">${tr("الشروط والأحكام")}</a></div></div></footer></div>`;mountBrand()};
function serviceTile(s) {
  return `<article class="solution-card" data-group="${s.group}">
    <div class="solution-card-top"><span class="tile-icon">${icon(s.icon)}</span>${solutionStatus(s)}</div>
    <h3>${esc(s.name)}</h3><p>${esc(s.summary)}</p>
    <a class="card-link" href="/services/${s.id}" aria-label="${esc(s.name)} — ${sv('تفاصيل الحل', 'Solution details')}">${sv('تفاصيل الحل', 'Solution details')} ${icon('arrow')}</a></article>`;
}
function sectionTitle(kicker,title,body){return `<div class="section-heading"><p class="eyebrow">${kicker}</p><h2>${title}</h2>${body?`<p>${body}</p>`:''}</div>`}

home=function(){const b=identity(),c=catalog.content;const sections={
services:`<section class="section" id="services">${sectionTitle(tr("حلولنا"),sv("حلول ذكية لتواصل أفضل مع عملائك","Better conversations with your customers"),sv("استكشف الحلول بحسب ما يحتاجه فريقك اليوم.","Explore solutions by what your team needs today."))}${solutionDirectory()}</section>`,
about:`<section class="about-section section" id="about"><div class="about-art reveal" aria-hidden="true"><img class="about-symbol" src="/static/labbily/logos/symbol.svg" alt=""><div class="connection-node node-one">${icon('people')} ${tr("فريقك")}</div><div class="connection-node node-two">${icon('chat')} ${tr("عملاؤك")}</div><div class="connection-node node-three">${icon('trend')} ${tr("فرصك")}</div><p>${tr("كل اتصال، بداية جديدة.")}</p></div><div class="reveal"><p class="eyebrow">${tr("عن ")}${esc(brandName())}</p><h2>${tr("نصل الأشخاص.")}<br>${tr("ونقرّب ")}<span>${tr("الفرص.")}</span></h2><p class="lead">${esc(c.about||tr("يجمع فريقك المحادثات وبيانات العملاء في مساحة واحدة، مع توزيع الاستفسارات ومتابعة الردود."))}</p><a class="card-link" href="/about">${tr("تعرّف علينا أكثر ")}${icon('arrow')}</a><div class="about-values"><span>${icon('check')} ${tr("نطاق واضح")}</span><span>${icon('check')} ${tr("تنفيذ على مراحل")}</span><span>${icon('check')} ${tr("متابعة مستمرة")}</span></div></div></section>`,
benefits:`<section class="platform-section section" id="benefits"><div class="reveal"><p class="eyebrow">${tr("مساحة عمل ")}${esc(brandName())}</p><h2>${tr("فريق واحد.")}<br>${tr("صورة ")}<span>${tr("أوضح.")}</span></h2><p>${tr("حين تكون بيانات العميل ومهام الفريق وفرص البيع مترابطة، تصبح الخطوة التالية أسهل.")}</p><a class="button accent" href="/platform">${tr("استكشف المنصة ")}${icon('arrow')}</a></div><div class="benefit-grid">${[['people',tr("اعرف عميلك"),tr("بيانات ووسوم وسجل يساعدك على فهم العلاقة.")],['trend',tr("تابع كل فرصة"),tr("مراحل واضحة ومسؤول محدد وموعد متابعة.")],['chat',tr("اجمع السياق"),tr("استقبال محادثات وملاحظات داخلية بعد تفعيل القناة.")],['layers',tr("نظّم عمل الفريق"),tr("مساحات شركات مستقلة وصلاحيات حسب الدور.")]].map(([i,t,d])=>`<article class="benefit reveal">${icon(i)}<h3>${t}</h3><p>${d}</p></article>`).join('')}</div></section>`,
process:`<section class="section" id="process">${sectionTitle(tr("خطوات بسيطة. وجهة واضحة."),tr("من الفكرة، إلى منظومة تعمل."),tr("نتفق على التفاصيل أولًا، ثم نبني خطوة بخطوة."))}<div class="process-grid">${[['01',tr("نستمع ونفهم"),tr("نتعرّف على نشاطك وفريقك وتحدياتك الحالية.")],['02',tr("نصمّم ونجهّز"),tr("نحدد الحل والمخرجات والمسؤوليات ضمن عرض واضح.")],['03',tr("نشغّل ونتابع"),tr("نختبر ونسلّم، ثم نراجع فرص التحسين وفق الاتفاق.")]].map(([n,t,d])=>`<article class="process-card reveal"><span>${n}</span><h3>${t}</h3><p>${d}</p></article>`).join('')}</div></section>`,
faq:`<section class="faq-section section" id="faq"><div><p class="eyebrow">${tr("قبل أن نبدأ")}</p><h2>${tr("أسئلة في بالك؟")}<br><span>${tr("خلّنا نوضح.")}</span></h2><a href="/faq" class="card-link">${tr("جميع الأسئلة ")}${icon('arrow')}</a></div><div class="faq">${faqs.slice(0,4).map(([q,a])=>`<details><summary>${q}<span aria-hidden="true">+</span></summary><p>${a}</p></details>`).join('')}</div></section>`,
contact:`<section class="contact-banner reveal" id="contact"><span class="contact-orbit" aria-hidden="true"></span><div><p class="eyebrow">${tr("خطوتك القادمة تبدأ هنا")}</p><h2>${tr("خلّنا نوصل أعمالك")}<br>${tr("بفرصها القادمة.")}</h2><p>${tr("أخبرنا عن احتياجك، ونرتب معك نقطة البداية.")}</p><a class="button accent" href="/request">${tr("ابدأ رحلتك مع ")}${esc(brandName())} ${icon('arrow')}</a>${c.working_hours?`<p class="micro">${esc(c.working_hours)}</p>`:''}</div><span class="contact-mark" aria-hidden="true">↗</span></section>`};
publicShell(`<section class="brand-hero conversation-hero"><div class="hero-copy">
  <h1>${sv('أتمت محادثات عملائك<br><em>مع Labbily.</em>', 'Automate customer<br>conversations <em>with Labbily.</em>')}</h1>
  <p class="lead">${sv('اجمع قنواتك في صندوق واحد، ووجّه الرسائل إلى فريقك، وتابع جودة الرد من أول محادثة.', 'Bring your channels into one inbox, route messages to your team and track the quality of every reply.')}</p>
  <div class="actions"><a class="button" href="/request">${tr("اطلب عرضًا توضيحيًا")} ${icon('arrow')}</a><a class="hero-secondary" href="/services">${tr("اكتشف الحلول")}</a></div></div>
  ${b.hero_image?conversationArtwork(b.hero_image):inboxShowcase()}</section>
  ${(b.sections||Object.keys(sections)).map(k=>sections[k]||'').join('')}`);bindSolutionFilters();
 const example=app.querySelector('.inbox-showcase');
 if(example) example.onclick=event=>{
   const choice=event.target.closest('[data-example]');
   if(!choice)return;
   for(const tab of example.querySelectorAll('[data-example]'))tab.setAttribute('aria-pressed',String(tab===choice));
   for(const thread of example.querySelectorAll('[data-thread]'))thread.hidden=thread.dataset.thread!==choice.dataset.example;
 };
};
const baseContentView=contentView;
contentView=async function(main){await baseContentView(main);main.querySelector('.page-heading p').textContent=tr("إدارة المحتوى والهوية البصرية من مكان واحد. التغييرات تنطبق على الموقع ومساحات العمل.");const b=identity();main.insertAdjacentHTML('beforeend',`<form id="brand-form" class="card brand-editor">${errorBox}<h2>${tr("الهوية البصرية")}</h2><p>${tr("تُحفظ على الخادم لجميع الزوار. ارفع PNG أو SVG آمنًا بحد 500 كيلوبايت لكل ملف.")}</p><div class="form-grid">${field('name',tr("الاسم العربي"),'text',b.name)}${field('name_en',tr("الاسم الإنجليزي"),'text',b.name_en)}${[['primary',tr("اللون الأساسي")],['secondary',tr("اللون الثانوي")],['ink',tr("لون النص")],['background',tr("خلفية الصفحة")],['surface',tr("خلفية البطاقات")],['muted',tr("النص الثانوي")]].map(([k,t])=>field(k,t,'color',b[k])).join('')}${select('font_ar',tr("الخط العربي"),['IBM Plex Sans Arabic','Tahoma','Arial'],b.font_ar)}${select('font_en',tr("الخط الإنجليزي"),['Inter','Arial','Tahoma'],b.font_en)}${select('icon_style',tr("الأيقونات"),[['outline',tr("خطية")],['soft',tr("خلفية ناعمة")]],b.icon_style)}${select('shadow',tr("الظلال"),[['soft',tr("ناعمة")],['none',tr("بدون")]],b.shadow)}${select('logo_position',tr("موقع الشعار"),[['start',tr("بداية الشريط")],['center',tr("وسط الشريط")]],b.logo_position)}${field('logo_width',tr("عرض الشعار (100–230 بكسل)"),'number',b.logo_width)}${field('logo_padding',tr("مساحة الشعار (0–20 بكسل)"),'number',b.logo_padding)}${field('radius',tr("حواف البطاقات (0–40 بكسل)"),'number',b.radius)}${[['logo_light',tr("شعار الخلفية الفاتحة")],['logo_dark',tr("شعار الخلفية الداكنة")],['hero_image',tr("صورة القسم الرئيسي")]].map(([k,t])=>`<label class="field">${t}<input type="file" name="${k}" accept="image/png,image/svg+xml"><span class="micro">${b[k]?tr("يوجد ملف محفوظ"):tr("استخدام التصميم الافتراضي")}</span><span class="check"><input type="checkbox" name="clear_${k}">${tr("إعادة إلى الافتراضي")}</span></label>`).join('')}${[['social_instagram','Instagram'],['social_linkedin','LinkedIn'],['social_x','X']].map(([k,t])=>field(k,t,'url',b[k],false)).join('')}<label class="field full">${tr("ترتيب أقسام الرئيسية (احذف الاسم لإخفاء القسم)")}<input name="sections" dir="ltr" value="${esc(b.sections.join(','))}" aria-describedby="sections-help"><small id="sections-help">services, about, benefits, process, faq, contact</small></label></div><div class="actions"><button type="submit">${tr("حفظ الهوية وتطبيقها")}</button><a class="button outline" href="/" target="_blank" rel="noopener">${tr("معاينة الموقع ↗")}</a></div><p class="micro">${tr("للشعار المرفوع يُحفظ التناسب الأصلي. راجع تباين النصوص بعد تعديل الألوان.")}</p></form>`);const form=document.querySelector('#brand-form');bindForm(form,async(d,f)=>{const next={...b};for(const k of Object.keys(b)){if(['logo_light','logo_dark','hero_image'].includes(k)){if(f.elements['clear_'+k].checked)next[k]='';else{const file=f.elements[k].files[0];if(file){if(file.size>500000)throw new Error(tr("الحد الأقصى للصورة 500 كيلوبايت"));next[k]=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)})}}}else if(k==='sections')next[k]=d[k].split(',').map(x=>x.trim()).filter(Boolean);else if(['radius','logo_width','logo_padding'].includes(k))next[k]=Number(d[k]);else next[k]=d[k]}const result=await send('/admin/brand','PUT',next);catalog.brand=result.brand;document.querySelector('#brand-tokens').href='/api/brand.css?v='+Date.now();document.querySelectorAll('.brand-logo').forEach(el=>{const box=document.createElement('div');box.innerHTML=brandLogo(!!el.closest('.sidebar,.public-header,.footer'),!!el.closest('.sidebar'));el.replaceWith(box.firstElementChild)});toast(tr("تم حفظ الهوية وتطبيقها على جميع الصفحات"));await contentView(main)})};
function setupPage(){
 const token=location.hash.slice(1);history.replaceState(null,'',location.pathname+location.search);
 const copy=LANG==='en'?['Activate your Labbily administrator','This private link works once. Choose your own account details.','Name','Email','Password (at least 16 characters)','Confirm password','Activate administrator','Passwords do not match','Administrator activated. Sign in to continue.']:['تفعيل مدير Labbily','رابط خاص يعمل مرة واحدة. اختر بيانات حسابك بنفسك.','الاسم','البريد الإلكتروني','كلمة المرور (16 حرفًا على الأقل)','تأكيد كلمة المرور','تفعيل حساب الإدارة','كلمتا المرور غير متطابقتين','تم تفعيل الإدارة. سجّل الدخول للمتابعة.'];
 publicShell(intro('Labbily',copy[0],copy[1])+`<form id="setup-form" class="card login-card">${errorBox}${field('name',copy[2])}${field('email',copy[3],'email')}${field('password',copy[4],'password')}${field('confirm',copy[5],'password')}${field('legal_entity',LANG==='en'?'Legal operating entity (shown publicly)':'اسم الجهة المشغلة (يظهر للزوار)')}${field('contact_email',LANG==='en'?'Public contact email':'بريد التواصل العام','email')}<button type="submit">${copy[6]}</button></form>`);
 bindForm(document.querySelector('#setup-form'),async d=>{if(d.password!==d.confirm)throw new Error(copy[7]);await send('/auth/setup','POST',{token,name:d.name,email:d.email,password:d.password,legal_entity:d.legal_entity,contact_email:d.contact_email});publicShell(intro('Labbily',copy[8],'')+`<a class="button" href="/login">${tr('تسجيل الدخول')}</a>`)});
}
start();
