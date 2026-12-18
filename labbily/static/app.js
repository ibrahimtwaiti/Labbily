'use strict';
const app=document.querySelector('#app'),dialog=document.querySelector('#dialog');
let me=null,catalog=null,currentView='';
let pageLeaving=false;
addEventListener('pagehide',()=>{pageLeaving=true});
addEventListener('pageshow',()=>{pageLeaving=false});
const labels={new:tr("جديد"),review:tr("قيد المراجعة"),information:tr("يحتاج معلومات"),quoted:tr("تم إعداد عرض"),accepted:tr("مقبول"),rejected:tr("مرفوض"),closed:tr("مغلق"),qualified:tr("مؤهلة"),meeting:tr("اجتماع"),proposal:tr("عرض"),negotiation:tr("تفاوض"),won:tr("رابحة"),lost:tr("خاسرة"),setup:tr("قيد التجهيز"),active:tr("نشط"),suspended:tr("معلق"),requirements:tr("المتطلبات"),testing:tr("قيد الاختبار"),ready:tr("جاهز"),blocked:tr("متعثر"),complete:tr("مكتمل"),pending:tr("بانتظار التنفيذ"),submitted:tr("تم التسليم"),approved:tr("معتمد"),revision:tr("مطلوب تعديل"),open:tr("مفتوح"),waiting:tr("انتظار العميل"),done:tr("مكتملة"),unverified:tr("بانتظار اختبار الربط"),disconnected:tr("غير متصل"),provider:tr("مدير مقدم الخدمة"),admin:tr("مدير الشركة"),supervisor:tr("مشرف الفريق"),sales:tr("موظف المبيعات"),marketing:tr("مسؤول التسويق"),services:tr("مسؤول الخدمات"),reader:tr("قارئ التقارير"),internal:tr("ملاحظة داخلية"),received:tr("واردة"),processed:tr("تمت المعالجة"),dead:tr("تحتاج مراجعة")};
const status=s=>uiBadge(labels[s]||s,s);
const date=s=>s?new Intl.DateTimeFormat(LANG==='en'?'en-GB':'ar-SA',{dateStyle:'medium',timeStyle:'short',timeZone:orgZone()}).format(new Date(s)):'—';
const logo=()=>brandLogo();
// Retired identifiers remain readable on existing provider requests.
const previousServiceNames = {
  "whatsapp-sales": [
    "إدارة مبيعات واتساب",
    "WhatsApp sales management"
  ],
  "sales-system": [
    "بناء نظام مبيعات",
    "Build a sales system"
  ],
  "platform": [
    "اشتراك منصة Labbily",
    "Labbily platform subscription"
  ],
  "stores": [
    "إدارة المتاجر",
    "Store management"
  ],
  "training": [
    "تدريب المبيعات",
    "Sales training"
  ],
  "consulting": [
    "استشارات المبيعات",
    "Sales consulting"
  ],
  "assessment": [
    "تقييم المبيعات",
    "Sales assessment"
  ],
  "recruitment": [
    "توظيف المبيعات",
    "Sales recruitment"
  ],
  "sales-plan": [
    "تصميم خطط المبيعات",
    "Sales planning"
  ],
  "whatsapp-api": [
    "ربط WhatsApp API",
    "WhatsApp API integration"
  ]
};
const serviceName = id => catalog.services.find(s => s.id === id)?.name || previousServiceNames[id]?.[LANG === 'en' ? 1 : 0] || id;
const select=(name,label,options,value='')=>uiSelect(name,label,options.map(option=>
  Array.isArray(option) ? option : [option,labels[option]||option]),value);
// Requests can overlap when a provider dashboard loads several panels together.
let pendingRequests=0, activityTimer, activityIndicator;
function placeActivity(){
 if(activityIndicator)(document.querySelector('dialog[open]')||document.body).append(activityIndicator);
}
document.addEventListener('toggle',event=>{if(event.target.tagName==='DIALOG')placeActivity()},true);
document.addEventListener('close',placeActivity,true);
async function withLoading(operation){
 if(++pendingRequests===1){
  activityTimer=setTimeout(()=>{
   activityIndicator=loadingStatus(sv('جارٍ المعالجة…','Working…'),'request-activity');
   placeActivity();
  },180);
 }
 try{return await operation()}
 finally{
  if(--pendingRequests===0){
   clearTimeout(activityTimer);
   activityIndicator?.remove();
   activityIndicator=null;
  }
 }
}
const workspaceCache = new WorkspaceQueryCache();
const streamMetrics = {streamConnections: 0, streamReconnects: 0, streamChanges: 0};
window.workspaceDataMetrics = () => ({...workspaceCache.metrics, ...streamMetrics});
let routeReads = new AbortController(), sessionCheck;
const tabEvents = typeof BroadcastChannel === 'function' ? new BroadcastChannel('labbily-session') : null;
function beginWorkspaceRoute() {
 routeReads.abort();
 routeReads = new AbortController();
 window.dispatchEvent(new Event('labbily:routeleave'));
}
function clearWorkspaceIdentity() {
 if (dialog.open) dialog.close();
 dialog.replaceChildren();
 workspaceCache.setScope(null);
 workspaceCache.clear();
 beginWorkspaceRoute();
 window.dispatchEvent(new Event('labbily:identitychange'));
}
function workspaceScope(identity) {
 return JSON.stringify([identity.tenant_id, identity.id, identity.role, LANG]);
}
function verifyWorkspaceSession() {
 if (sessionCheck) return sessionCheck;
 sessionCheck = requestJson('/me', {}).then(identity => {
   if (me && (workspaceScope(me) !== workspaceScope(identity) || me.csrf !== identity.csrf)) {
     clearWorkspaceIdentity();
     app.replaceChildren();
     location.reload();
     throw new DOMException('Workspace session changed', 'AbortError');
   }
   me = identity;
   workspaceCache.setScope(workspaceScope(identity));
   return identity;
 }).finally(() => {sessionCheck = null});
 return sessionCheck;
}
function checkVisibleSession() {
 if (me && !document.hidden && !pageLeaving) verifyWorkspaceSession().catch(() => {});
}
document.addEventListener('visibilitychange', checkVisibleSession);
addEventListener('pageshow', event => {if (event.persisted && me) location.reload()});
addEventListener('pagehide', () => {
 clearWorkspaceIdentity();
 if (me) app.replaceChildren();
});
// Another tab announces a session change before its request, because the server deletes the old session as it
// commits: this tab's requests already in flight then answer 401 although the browser now holds a valid session.
let sessionChange = null;
function settleSessionChange(changed) {
 if (!sessionChange) return;
 clearTimeout(sessionChange.timer);
 sessionChange.resolve(changed);
 sessionChange = null;
}
function endWorkspaceSession() {
 if (!sessionChange) { redirectToWorkspaceLogin(); return; }
 sessionChange.settled.then(changed => { if (changed) location.reload(); else redirectToWorkspaceLogin(); });
}
if (tabEvents) tabEvents.onmessage = event => {
 const kind = event.data?.kind;
 if (kind === 'identity-pending') {
   if (sessionChange) return;
   let resolve;
   const settled = new Promise(done => { resolve = done; });
   sessionChange = {settled, resolve, timer: setTimeout(() => settleSessionChange(false), 15000)};
 } else if (kind === 'identity-unchanged') settleSessionChange(false);
 else if (kind === 'identity') {
   settleSessionChange(true);
   // A workspace tab still loading its identity reloads as well: what it is fetching may belong to the old session.
   if (!me && !isWorkspacePath(location.pathname)) return;
   clearWorkspaceIdentity();
   app.replaceChildren();
   location.reload();
 } else if (kind === 'mutation' && me) workspaceCache.clear(event.data.tags);
};
function retryWorkspaceRead(operation, signal) {
 return operation().catch(async error => {
   if (!(error instanceof TypeError) && ![502,503,504].includes(error.status)) throw error;
   signal.throwIfAborted();
   await new Promise(resolve => setTimeout(resolve, 200));
   signal.throwIfAborted();
   return operation();
 });
}
function invalidateWorkspaceReadModels(tags, notify = true) {
 workspaceCache.clear(tags);
 if (notify) tabEvents?.postMessage({kind: 'mutation', tags});
}
async function api(path, options = {}) {
 const {onUpdate, ...request} = options;
 const method = (request.method || 'GET').toUpperCase();
 if (method === 'GET') {
   const signal = request.signal ? AbortSignal.any([routeReads.signal, request.signal]) : routeReads.signal;
   const model = workspaceReadModels.get(path.split('?')[0]);
   if (me && me.role !== 'sales' && me.role !== 'provider' && model && !request.headers) {
     workspaceCache.setScope(workspaceScope(me));
     return workspaceCache.read(path, model, sharedSignal =>
       retryWorkspaceRead(() => requestJson(path, {...request, signal: sharedSignal}), sharedSignal), {signal, onUpdate});
   }
   return requestJson(path, {...request, signal});
 }
 const changesIdentity = path.startsWith('/auth/') || path === '/v2/privacy/deletions';
 if (changesIdentity) tabEvents?.postMessage({kind: 'identity-pending'});
 let value;
 try { value = await withLoading(() => requestJson(path, request)); }
 catch (error) { if (changesIdentity) tabEvents?.postMessage({kind: 'identity-unchanged'}); throw error; }
 if (changesIdentity) {
   clearWorkspaceIdentity();
   tabEvents?.postMessage({kind: 'identity'});
 } else {
   invalidateWorkspaceReadModels(dirtyWorkspaceModels(path));
 }
 return value;
}
async function requestJson(path,options){
 const headers={'Content-Type':'application/json',...(me?{'X-CSRF-Token':me.csrf}:{}),...options.headers};
 // A stalled read must reach the screen's retry boundary. Never retry a write automatically.
 const read=!options.method || options.method==='GET' || /^\/v2\/(analytics|dashboard)\//.test(path);
 const deadline=AbortSignal.timeout(read?30000:120000);
 const signal=options.signal?AbortSignal.any([options.signal,deadline]):deadline;
 let response,data;
 try {
   response=await fetch('/api'+path,{...options,headers,signal,credentials:'same-origin'});
   data=await response.json().catch(()=>{signal.throwIfAborted();return {detail:tr("تعذر قراءة استجابة الخادم")}});
 } catch(error) {
   if(deadline.aborted && !options.signal?.aborted)throw new Error(read?
     sv('انتهت مهلة التحميل. أعد المحاولة.','Loading timed out. Try again.'):
     sv('تعذّر تأكيد النتيجة. تحقّق قبل إعادة المحاولة.','Result unknown. Check before retrying.'));
   throw error;
 }
 if(!response.ok){
   if(me && (response.status === 401 || (response.status === 403 && path === '/me'))) {
     clearWorkspaceIdentity();
     app.replaceChildren();
     endWorkspaceSession();
   } else if(me && response.status === 403) {
     workspaceCache.clear();
   }
   const code=typeof data.detail==='string'?data.detail:'';
   const e=new Error(code?readableError(response.status,code):tr("تحقق من البيانات المدخلة"));
   e.status=response.status;e.code=code;e.kind=errorKind(response.status,code);
   throw e;
 }
 return data;
}
const send=(path,method,data,headers={})=>api(path,{method,body:JSON.stringify(data),headers});
function modal(title,html,onSubmit){
  openFormDialog(dialog,title,html,async (data,form)=>{
    await onSubmit(data,form);
    dialog.close();
    toast(tr("تم الحفظ بنجاح"));
    await renderDashboard(currentView);
  });
}
function publicShell(body){app.innerHTML=`<div class="wrap"><header class="public-header">${logo()}<nav class="nav" aria-label="${tr("التنقل الرئيسي")}"><a href="/services">${tr("الحلول والخدمات")}</a><a href="/platform">${tr("المنصة")}</a><a href="/how-it-works">${tr("كيف نعمل")}</a><a href="/about">${tr("عن Labbily")}</a></nav><a class="button small" href="/request">${tr("ابدأ مع Labbily ")}<span>←</span></a></header><main id="main">${body}</main><footer class="footer"><div class="footer-main"><div>${logo()}<p class="small-text">${tr("نصل المحادثة بالفرصة، والفريق بالنتيجة.")}</p></div><div class="footer-links"><a href="/request">${tr("طلب عرض")}</a><a href="/faq">${tr("الأسئلة الشائعة")}</a><a href="/privacy">${tr("الخصوصية")}</a><a href="/terms">${tr("الشروط")}</a><a href="/login">${tr("تسجيل الدخول")}</a></div></div><div class="copyright">© ${new Date().getFullYear()} ${tr("Labbily ")}<span> — ${tr("حلول المبيعات والتواصل")}</span></div></footer></div>`}

let home;
function intro(tag,title,desc){return `<div class="page-intro"><p class="eyebrow">${tag}</p><h1>${title}</h1><p>${desc}</p></div>`}
function solutionStatus(s) {
  const labels = {
    ready: sv('متاح', 'Available'),
    limited: sv('متاح جزئيًا', 'Limited availability'),
    planned: sv('مخطط له', 'Planned')
  };
  return `<span class="solution-status" data-status="${s.status}">${labels[s.status]}</span>`;
}

function solutionDirectory() {
  const groups = [
    ['all', sv('كل الحلول', 'All solutions')],
    ['service', sv('المحادثات وخدمة العملاء', 'Conversations and service')],
    ['automation', sv('الأتمتة والذكاء الاصطناعي', 'Automation and AI')],
    ['marketing', sv('التسويق والتحليلات', 'Marketing and analytics')],
    ['integrations', sv('الربط والتكامل', 'Channels and integrations')],
    ['governance', sv('الأمان والحوكمة', 'Security and governance')]
  ];
  const total = catalog.services.length;
  const count = new Intl.NumberFormat(LANG).format(total);
  const buttons = groups.map(([key, name]) => `<button type="button" data-filter="${key}" ${key === 'all' ? `aria-label="${name} (${count})"` : ''} aria-controls="service-grid" aria-pressed="${key === 'all'}">${name}${key === 'all' ? ` <span class="solution-total" aria-hidden="true" data-motion-counter="${total}">${count}</span>` : ''}</button>`).join('');
  return `<div class="filters solution-filters" role="group" aria-label="${sv('تصنيف الحلول', 'Filter solutions')}">${buttons}</div>
    <div class="solution-grid" id="service-grid">${catalog.services.map(serviceTile).join('')}</div>`;
}

function bindSolutionFilters() {
  const filters = document.querySelector('.solution-filters');
  if (!filters) return;
  const buttons = [...filters.querySelectorAll('[data-filter]')];
  const cards = document.querySelectorAll('#service-grid [data-group]');
  function show(group) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.filter === group));
    for (const card of cards) card.hidden = group !== 'all' && card.dataset.group !== group;
  }
  const initial = new URLSearchParams(location.search).get('group');
  if (buttons.some(button => button.dataset.filter === initial)) show(initial);
  filters.addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (button) show(button.dataset.filter);
  });
}

function services() {
  publicShell(`<section class="marketing-masthead">${intro(esc(brandName()), sv(
    'حلول ذكية لتواصل أفضل مع عملائك','Better conversations with your customers'), sv(
    'أدر محادثاتك، وأتمت التواصل، ونظّم فريقك وعلاقاتك مع العملاء.',
    'Manage conversations, automate communication and organize your customer service team.'))}
    <div class="actions"><a class="button outline" href="/platform">${tr("استكشف المنصة")} ${icon('arrow')}</a></div>
    </section><section class="section" aria-label="${sv('دليل الحلول','Solution directory')}">${solutionDirectory()}</section>`);
  bindSolutionFilters();
}
function serviceDetail(id) {
  const s = catalog.services.find(item => item.id === id);
  if (!s) return notFound();
  const directory = sv('حلولنا', 'Our solutions');
  const planned = s.status === 'planned';
  const action = planned
    ? `<a class="button outline" href="/services">${sv('استكشف الحلول الأخرى', 'Explore other solutions')}</a>`
    : `<a class="button" href="/request?service=${encodeURIComponent(s.id)}">${tr("اطلب عرضًا توضيحيًا")}</a>`;
  const features = s.features.length
    ? `<section class="card"><h2>${sv('المزايا المتاحة', 'Available features')}</h2><ul class="clean">${s.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul></section>`
    : '';
  const related = s.related.map(key => catalog.services.find(item => item.id === key)).filter(Boolean);
  publicShell(`<nav class="solution-breadcrumb" aria-label="${sv('مسار التنقل', 'Breadcrumb')}"><a href="/services">${directory}</a> / <span aria-current="page">${esc(s.name)}</span></nav>
    <section class="marketing-masthead solution-masthead">
      ${intro(solutionStatus(s), esc(s.name), esc(s.summary))}
      <div class="actions">${action}</div>
    </section>
    <div class="two-col solution-overview"><div class="stack">${features}
      <section class="card"><h2>${planned ? sv('سيناريو مخطط', 'Planned scenario') : sv('كيف يعمل؟', 'How it works')}</h2><p>${esc(s.use_case)}</p></section></div>
      <aside class="card solution-scope reveal"><span class="tile-icon">${icon(s.icon)}</span><h2>${esc(s.subtitle)}</h2><p>${esc(s.scope)}</p>${action}</aside></div>
    <section class="section"><h2>${sv('حلول ذات صلة', 'Related solutions')}</h2><div class="solution-grid">${related.map(serviceTile).join('')}</div></section>
    `);
}
function requestPage(){if(!catalog.request_ready){publicShell(intro('Labbily',tr('استقبال الطلبات لم يُفعّل بعد؛ يرجى المحاولة لاحقًا'),'')+`<a class="button" href="/services">${tr('اكتشف الحلول')}</a>`);return}let key=sessionStorage.getItem('labbily.request.key')||crypto.randomUUID();sessionStorage.setItem('labbily.request.key',key);const selected=new URLSearchParams(location.search).get('service')||'unified-inbox';publicShell(intro(tr("ابدأ مع Labbily"),tr("لنتعرف على عملك."),tr("أرسل احتياجك لنراجع النطاق والخدمة المناسبة. ستحصل على رقم مرجعي بعد حفظ طلبك."))+`<div class="two-col"><form id="request-form" class="card">${errorBox}<div class="form-grid">${field('name',tr("الاسم"))}${field('company',tr("اسم الشركة"))}${field('phone',tr("رقم التواصل الدولي"),'tel')}${field('country',tr("الدولة"))}${field('activity',tr("نشاط الشركة"))}${field('email',tr("البريد الإلكتروني — اختياري"),'email','',false)}${select('service',tr("الخدمة المطلوبة"),catalog.services.filter(s=>s.status!=='planned').map(s=>[s.id,s.name]),selected)}${area('need',tr("صف احتياجك باختصار"))}</div><label class="check"><input type="checkbox" name="contact_consent" required><span>${esc(catalog.consent)} <a href="/privacy">${tr("تفاصيل الخصوصية")}</a></span></label><label class="check"><input type="checkbox" name="marketing_consent"><span>${tr("أرغب في استقبال أخبار وعروض تسويقية — اختياري، ويمكنني الانسحاب لاحقًا.")}</span></label><button type="submit">${tr("أرسل طلبك ←")}</button></form><aside class="card"><p class="eyebrow">${tr("ماذا يحدث بعد الإرسال؟")}</p><h3>${tr("طلب محفوظ. متابعة واضحة.")}</h3><p>${tr("١. نسجل طلبك برقم مرجعي.")}</p><p>${tr("٢. يراجع المسؤول الخدمة والاحتياج.")}</p><p>${tr("٣. نتواصل لاستكمال التفاصيل وإعداد العرض.")}</p><hr><p class="small-text">${tr("لا توجد أسعار أو رسوم تلقائية عند إرسال الطلب. تفاصيل الاتفاق تعتمد قبل التشغيل.")}</p></aside></div>`);const form=document.querySelector('#request-form');const saved=sessionStorage.getItem('labbily.request.draft');if(saved){try{const d=JSON.parse(saved);for(const [k,v] of Object.entries(d))if(form.elements[k]&&k!=='service')form.elements[k].value=v}catch{}}form.addEventListener('input',()=>{const d=formData(form);delete d.contact_consent;delete d.marketing_consent;sessionStorage.setItem('labbily.request.draft',JSON.stringify(d))});bindForm(form,async(d)=>{const result=await send('/requests','POST',{...d,contact_consent:!!d.contact_consent,marketing_consent:!!d.marketing_consent,source:new URLSearchParams(location.search).get('utm_source')||''},{'Idempotency-Key':key});sessionStorage.removeItem('labbily.request.draft');sessionStorage.removeItem('labbily.request.key');form.innerHTML=`<div class="success"><h2>${tr("تم حفظ طلبك بنجاح")}</h2><p>${tr("احتفظ برقم طلبك للمتابعة مع الفريق.")}</p><strong>${esc(result.reference)}</strong><div class="actions"><a class="button" href="/">${tr("العودة للرئيسية")}</a></div></div>`})}
function workspaceLoginPath() {
  return providerPortal() ? '/provider/login' : '/login';
}
function providerPortal() {
  return /^\/provider(?:\/|$)/.test(location.pathname);
}
function workspaceHref(view='') {
  return (providerPortal() ? '/provider' : '/app') + (view ? '/' + view : '');
}
// P9-R3: inside the workspace the logo is a home link, never the marketing site. It opens the unified inbox when the
// role has it, otherwise the first page the role may open (provider console: its overview). Same-origin /app and
// /provider links go through the soft navigation below, so the session, organization and permissions stay as they are.
function workspaceHomeView(menu) {
  if (me.role === 'provider') return '';
  return menu.some(([key]) => key === 'inbox') ? 'inbox' : menu[0][0];
}
function workspaceLogo(menu) {
  const brand = identity(), view = workspaceHomeView(menu);
  const label = view === 'inbox' ? sv('Labbily — صندوق المحادثات','Labbily — Inbox') : me.role === 'provider' ? sv('Labbily — نظرة عامة على المنصة','Labbily — Platform overview') : sv('Labbily — الصفحة الرئيسية لمساحة العمل','Labbily — Workspace home');
  return `<a class="logo brand-logo ws-home-link" href="${workspaceHref(view)}" aria-label="${esc(label)}">`
    + `<img class="wordmark on-light" src="${esc(brand.logo_light || '/static/labbily/logos/on-light.svg')}" alt="" width="152">`
    + `<img class="wordmark on-dark" src="${esc(brand.logo_dark || '/static/labbily/logos/on-dark.svg')}" alt="" width="152">`
    + `<img class="brand-symbol on-light" src="/static/labbily/logos/symbol.svg" alt="" width="42">`
    + `<img class="brand-symbol on-dark" src="/static/labbily/logos/symbol-on-dark.svg" alt="" width="42"></a>`;
}
function isWorkspacePath(path) {
  return /^\/(app|provider)(?:\/|$)/.test(path) && path !== '/provider/login';
}
function loginPage() {
  const provider = providerPortal();
  const body = `<section class="login-layout"><div class="login-art" aria-hidden="true">${conversationArtwork()}</div>
    <div class="card login">${brandLogo()}<p class="eyebrow">${provider ? sv('إدارة مزود الخدمة','Provider console') : tr("مساحة العمل")}</p>
    <h1>${tr("أهلًا بعودتك.")}</h1><p>${provider ? sv('سجّل الدخول بحساب إدارة المنصة.','Sign in with your platform administrator account.') : tr("سجّل الدخول لمتابعة عملائك وفريقك.")}</p>
    <form id="login-form">${errorBox}${field('email',tr("البريد الإلكتروني"),'email')}
    <label class="field">${tr("كلمة المرور")}<input type="password" name="password" required maxlength="128" autocomplete="current-password"></label>
    <button type="submit">${provider ? sv('دخول بوابة الإدارة','Sign in to provider console') : tr("الدخول إلى مساحة العمل")} ${icon('arrow')}</button></form>
    ${provider ? '' : `<p class="login-help"><a href="/reset-password?lang=${LANG}">${sv('نسيت كلمة المرور؟','Forgot your password?')}</a></p>`}<p class="micro">${tr("يُنشئ المدير حسابك. لاستعادة الوصول، تواصل مع مسؤول المساحة.")}</p></div></section>`;
  if (provider) {
    app.innerHTML = `<main id="main" class="wrap">${body}${languageLink()}</main>`;
  } else {
    publicShell(body);
  }
  bindForm(document.querySelector('#login-form'), async credentials => {
    await send('/auth/login','POST',credentials);
    const prefix = workspaceHref();
    const requested = provider ? new URLSearchParams(location.search).get('next') : sessionStorage.getItem('labbily.login.next');
    sessionStorage.removeItem('labbily.login.next');
    const next = new URL(prefix, location.origin);
    try {
      if (requested) next.href = new URL(requested, location.origin).href;
    } catch { /* An invalid return URL leads to the workspace home. */ }
    const valid = next.origin === location.origin && isWorkspacePath(next.pathname) && (next.pathname === prefix || next.pathname.startsWith(prefix+'/'));
    location.assign(valid ? next.pathname + next.search + next.hash : prefix);
  });
}
const faqs = [
  [tr("ما الحل المناسب لفريقي؟"), tr("ابدأ بالمحادثات إن كنت تحتاج إلى تنظيم الردود، أو استكشف الأتمتة إذا أردت توزيع الاستفسارات تلقائيًا.")],
  [tr("كيف أعرف ما هو متاح؟"), tr("توضح كل بطاقة حالة الحل. وتعرض صفحة التفاصيل المزايا المتاحة وشروط تشغيلها.")],
  [tr("هل الربط بواتساب فوري؟"), tr("الربط يحتاج حسابًا مخولًا ومتطلبات المزود واختبارات فعلية؛ لا يُعد إدخال الرقم دليل اتصال.")],
  [tr("هل يمكن طلب عرض لحل محدد؟"), tr("افتح تفاصيل الحل المتاح واختر طلب عرض توضيحي. سيظهر اسم الحل في نموذج الطلب.")],
  [tr("هل تُعرض بيانات شركة على شركة أخرى؟"), tr("تُفصل السجلات بحسب الشركة وتُفحص الصلاحيات في الخادم لكل عملية.")],
  [sv('كيف أعرف السعر؟','How do I get pricing?'), sv('يعتمد العرض على حجم الفريق والقنوات والإعداد المطلوب. تعرض صفحة الأسعار باقات التجربة المنشورة عند توفرها.','A quote depends on your team size, channels and setup. Published trial plans appear on the pricing page when available.')],
  [sv('هل يرسل العرض التفاعلي رسائل؟','Does the walkthrough send messages?'), sv('تعمل المعاينة ببيانات اصطناعية داخل متصفحك. يتطلب إرسال الرسائل من مساحة العمل قناة مفعلة ومصرحًا بها.','The walkthrough runs with sample data in your browser. Sending from the workspace requires an enabled, authorized channel.')]
];
function informational(path){let body='';
if(path==='/platform'){platformPage();return}
if(path==='/pricing'){pricingPage();return}
if(path==='/how-it-works')body=intro(tr("رحلة العمل"),tr("وضوح من الطلب إلى التسليم."),tr("كل مرحلة لها مسؤول ومخرج واعتماد، حتى تعرف ما تم وما الخطوة التالية."))+`<div class="grid">${[['01',tr("استكشاف الاحتياج"),tr("طلب خدمة محفوظ ثم مراجعة وجلسة لفهم الفريق والأهداف.")],['02',tr("عرض واتفاق"),tr("مخرجات ونطاق واستثناءات ورسوم ومتطلبات عميل واضحة.")],['03',tr("تجهيز وتنفيذ"),tr("مساحة شركة عند الحاجة، ومشروع بمراحل ومخرجات.")],['04',tr("اختبار واعتماد"),tr("مراجعة التسليم وطلب تعديل أو اعتماد النتيجة.")],['05',tr("تشغيل محدود"),tr("اختبار واقع العمل وحصر الملاحظات قبل التوسع.")],['06',tr("مراجعة وتحسين"),tr("متابعة مؤشرات متفق عليها وخطوات تطوير.")]].map(([n,t,p])=>`<article class="card"><span class="card-number">${n}</span><h3>${t}</h3><p>${p}</p></article>`).join('')}</div>`;
if(path==='/about')body=intro(tr("عن Labbily"),tr("نصل التواصل بالعمل المنظّم."),esc(catalog.content.about||tr("يجمع فريقك المحادثات وبيانات العملاء في مساحة واحدة، مع توزيع الاستفسارات ومتابعة الردود.")))+`<div class="card policy"><h2>${tr("فكرتنا")}</h2><p>${tr("أن يكون لكل طلب مسؤول، ولكل فرصة خطوة تالية، ولكل خدمة مخرج يمكن مراجعته. بيانات الفريق وقصص النجاح ستُنشر بعد اعتمادها.")}</p><h3>${tr("تواصل معنا")}</h3>${catalog.content.contact_email?`<p>${esc(catalog.content.contact_email)}</p>`:''}${catalog.content.contact_phone?`<p dir="ltr">${esc(catalog.content.contact_phone)}</p>`:''}${catalog.content.working_hours?`<p>${esc(catalog.content.working_hours)}</p>`:''}<a class="button" href="/request">${tr("أرسل طلبك")}</a></div>`;
if(path==='/faq')body=`<section class="marketing-masthead">${intro(tr("المعرفة والأسئلة"),tr("قبل أن تبدأ."),tr("إجابات عن الخدمات والربط وطريقة التعاقد."))}</section>
  <div class="section faq-page">
    <div class="faq">${faqs.map(([q,a])=>disclosure(q,`<p>${esc(a)}</p>`)).join('')}</div>
    <aside class="card faq-help">
      <h2>${sv('خطّط لتشغيل فريقك','Plan your setup')}</h2>
      <p>${sv('راجع الأسعار أو أرسل احتياجك لفريق Labbily.','Review pricing or tell the Labbily team what you need.')}</p>
      <div class="actions"><a class="button outline" href="/pricing">${sv('الأسعار','Pricing')}</a>
      <a class="button" href="/request">${tr("أرسل طلبك")}</a></div>
    </aside>
  </div>`;
if(path==='/privacy'||path==='/terms'){policyPage(path);return}
publicShell(body||empty(tr("الصفحة غير موجودة"),undefined,'search'))}
function notFound(){publicShell(intro('404',tr("لم نجد هذه الصفحة."),tr("يمكنك العودة للرئيسية أو استكشاف الخدمات."))+tMarkup("<a class=\"button\" href=\"/\">الرئيسية</a>"))}
const menus={provider:[['overview',tr("نظرة عامة")],['integrations',LANG==='en'?'Integrations center':'مركز الربط والمنصات'],['requests',tr("طلبات الخدمات")],['projects',tr("المشروعات")],['tenants',tr("الشركات")],['content',tr("محتوى الموقع")],['operations',tr("صحة التشغيل")],['audit',tr("سجل التدقيق")]],admin:[['overview',tr("نظرة عامة")],['inbox',tr("المحادثات")],['contacts',sv('جهات الاتصال','Contacts')],['tasks',tr("مهامي")],['projects',tr("مشروعات الخدمات")],['reports',tr("التقارير")],['team',tr("الفريق")],['channels',tr("القنوات")],['audit',tr("سجل التدقيق")]],supervisor:[['overview',tr("نظرة عامة")],['inbox',tr("المحادثات")],['contacts',sv('جهات الاتصال','Contacts')],['tasks',tr("مهامي")],['reports',tr("التقارير")]],sales:[['overview',tr("نظرة عامة")],['inbox',tr("محادثاتي")],['contacts',sv('جهات الاتصال','Contacts')],['tasks',tr("مهامي")]],marketing:[['contacts',sv('جهات الاتصال','Contacts')]],services:[['projects',tr("مشروعات الخدمات")]],reader:[['reports',tr("التقارير")]]};
// Desktop: the rail is labelled and can collapse to icons (remembered for the session; tablets start collapsed).
// Phones: the rail is an off-canvas drawer with a scrim; Escape, the scrim or a link closes it.
function bindSidebar(mobile,overlay) {
  const layout = document.querySelector('.app-layout'), toggle = document.querySelector('#sidebar-toggle');
  const rail = layout.querySelector('.ws-rail'), scrim = layout.querySelector('.ws-scrim'), railClose = rail.querySelector('.ws-rail-close');
  // The inbox and the workflow builder need their width, so the rail starts as icons there (not remembered).
  // UX reset pilot: the two pilot settings pages use the icon rail beside their own settings navigation.
  const wide = () => layout.dataset.view === 'inbox' || layout.dataset.wide === '1' || layout.hasAttribute('data-pilot');
  const preferred = () => !overlay.matches && !wide() && sessionStorage.getItem('labbily.sidebar.collapsed') !== '1';
  let expanded = preferred();
  // Pilot pages carry search, notifications and theme in the rail (the top bar is a phone-only bar there).
  const tools = rail.querySelector('.ws-rail-tools'), topbar = layout.querySelector('.ws-topbar');
  const placeTools = () => {
    const inRail = layout.hasAttribute('data-pilot') && !mobile.matches;
    const parts = [layout.querySelector('#command-open'), layout.querySelector('.notification-anchor'), layout.querySelector('[data-theme-toggle]')];
    if (parts.every(part => part && part.parentElement === (inRail ? tools : topbar))) return;
    parts.forEach(part => part && (inRail ? tools : topbar).append(part));
    // R12.1: in the rail the accessible tooltip names the control; a native title would show a second, slower one.
    if (inRail) tools.querySelectorAll('[title]').forEach(part => part.removeAttribute('title'));
    tools.hidden = !inRail;
  };
  function paint() {
    placeTools();
    const floating = overlay.matches && expanded;
    layout.classList.toggle('sidebar-collapsed', !expanded);
    layout.classList.toggle('drawer-open', floating);
    // R12 N: the page behind the open phone drawer does not scroll; the lock goes with the drawer (resize, route, close).
    document.documentElement.classList.toggle('ws-nav-locked', floating && mobile.matches);
    scrim.hidden = !floating;
    // A floating rail covers the topbar toggle, so it carries its own close button (touch has no Escape).
    railClose.hidden = !floating;
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', mobile.matches ? (expanded ? sv('إغلاق القائمة','Close menu') : sv('فتح القائمة','Open menu'))
      : (expanded ? sv('طي قائمة التنقل', 'Collapse navigation') : sv('فتح قائمة التنقل', 'Expand navigation')));
  }
  const close = () => { expanded = false; paint(); };
  toggle.onclick = () => {
    expanded = !expanded;
    if (!overlay.matches && !wide()) sessionStorage.setItem('labbily.sidebar.collapsed', expanded ? '0' : '1');
    paint();
    if (overlay.matches && expanded) rail.querySelector('[aria-current=page], a')?.focus();
  };
  scrim.onclick = railClose.onclick = () => { close(); toggle.focus(); };
  rail.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !overlay.matches || !expanded || event.target.closest('details[open] .profile-menu')) return;
    close(); toggle.focus();
  });
  let lastWide = wide();
  const rewide = () => {
    if (overlay.matches) { if (expanded) close(); }
    else if (wide() !== lastWide) { expanded = preferred(); paint(); }
    lastWide = wide();
  };
  layout.addEventListener('workspace:navigated', () => { delete layout.dataset.wide; rewide(); placeTools(); });
  layout.addEventListener('workspace:wide', rewide);
  overlay.addEventListener('change', () => { expanded = preferred(); paint(); });
  mobile.addEventListener('change', paint);
  paint();
  bindRailTips(layout, rail);
  // The first paint places the rail without animating it (a wide view such as the inbox starts as icons); later toggles animate.
  requestAnimationFrame(() => requestAnimationFrame(() => { layout.dataset.railReady = '1'; }));
}
// R12.1: icon-rail labels. One tooltip layer beside the rail, on hover and on keyboard focus (never a second native
// title). WCAG 1.4.13: it can be hovered, it stays while the pointer or focus is on the control, and Escape closes it.
function bindRailTips(layout, rail) {
  const tip = document.createElement('div');
  tip.className = 'ws-tip'; tip.id = 'ws-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
  layout.append(tip);
  const controls = '.ws-home-link, .ws-nav-link, .ws-nav-more > summary, .ws-rail-tools button, .profile-dock summary';
  let owner = null, timer = 0;
  const label = el => el.getAttribute('aria-label') || el.querySelector(':scope > span')?.textContent.trim() || '';
  const active = () => layout.classList.contains('sidebar-collapsed') && !layout.classList.contains('drawer-open');
  const hide = () => { clearTimeout(timer); owner = null; tip.hidden = true; };
  const show = el => {
    const text = label(el);
    // No tip over an open menu: the summary that opened it, or an item inside the profile menu.
    if (!active() || !text || el.matches('details[open] > summary') || el.closest('details[open] .profile-menu')) return hide();
    clearTimeout(timer); owner = el; tip.textContent = text; tip.hidden = false;
    const item = el.getBoundingClientRect(), edge = rail.getBoundingClientRect(), rtl = document.documentElement.dir === 'rtl';
    const x = rtl ? edge.left - 6 - tip.offsetWidth : edge.right + 6;
    tip.style.left = `${Math.round(Math.max(4, x))}px`;
    tip.style.top = `${Math.round(item.top + item.height / 2 - tip.offsetHeight / 2)}px`;
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(hide, 150); };
  rail.addEventListener('pointerover', event => { const el = event.target.closest(controls); if (el && event.pointerType !== 'touch') show(el); });
  rail.addEventListener('pointerout', event => { if (owner && !owner.contains(event.relatedTarget) && event.relatedTarget !== tip) later(); });
  tip.addEventListener('pointerenter', () => clearTimeout(timer));
  tip.addEventListener('pointerleave', later);
  rail.addEventListener('focusin', event => { const el = event.target.closest(controls); if (el && el.matches(':focus-visible')) show(el); else hide(); });
  rail.addEventListener('focusout', event => { if (!rail.contains(event.relatedTarget)) hide(); });
  rail.addEventListener('click', hide);
  rail.querySelector('#workspace-nav')?.addEventListener('scroll', hide, {passive: true});
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !tip.hidden) hide(); });
  layout.addEventListener('workspace:navigated', hide);
}
// Full-width tools (the workflow builder) ask for the icon rail while they are open.
function setWideWorkspace(on) {
  const layout = document.querySelector('.app-layout');
  if (!layout || (layout.dataset.wide === '1') === on) return;
  if (on) layout.dataset.wide = '1'; else delete layout.dataset.wide;
  layout.dispatchEvent(new Event('workspace:wide'));
}
// P8d-R shell. The rail groups modules by job; admin pages sit in "More" and in the command palette.
function navigationGroups(menu, view) {
  const sections = me.role === 'provider' ? [
    ['', ['overview']],
    [sv('الشركات','Companies'), ['tenants','requests','support','projects']],
    [sv('القنوات والتكاملات','Channels & integrations'), ['integrations','metadata','agentpolicy']],
    [sv('الفوترة','Billing'), ['commerce']],
    [sv('التشغيل والتدقيق','Operations & audit'), ['operations','privacyops','audit','content']]
  ] : [
    ['', ['overview','inbox','contacts','tasks']],
    [sv('النمو والأتمتة','Growth & automation'), ['campaigns','workflows','agents']],
    [sv('التحليلات','Insights'), ['reports']],
    [sv('المساحة','Workspace'), ['channels','settings']],
    ['more', ['setup','projects','lifecycle','billing','privacy','audit']],
    ['foot', ['support']]
  ];
  // Pages reached from Settings only (P10-R R4): routable for the role, not repeated in the rail.
  const settingsOnly = me.role === 'provider' ? [] : ['metadata'];
  const available = new Map(menu.filter(item=>item[0]!=='team'&&!settingsOnly.includes(item[0])).map(item => [item[0], item[1]]));
  const link = key => {
    const title = esc(available.get(key)), current = key === view;
    available.delete(key);
    return `<a href="${workspaceHref(key)}" class="ws-nav-link${current?' active':''}" data-nav="${esc(key)}" ${current?'aria-current="page"':''} aria-label="${title}">
      ${icon(workspaceIcons[key])}<span class="ws-nav-text">${title}</span></a>`;
  };
  const groups = sections.map(([label, keys]) => {
    const keep = label === 'more' ? [...new Set([...keys, ...[...available.keys()].filter(k => k !== 'support')])] : keys;
    const links = keep.filter(key => available.has(key)).map(link);
    if (!links.length) return '';
    if (label === 'more') {
      const open = links.some(item => item.includes('aria-current')) || sessionStorage.getItem('labbily.nav.more') === '1';
      return `<details class="ws-nav-more"${open?' open':''}><summary aria-label="${sv('المزيد','More')}">${icon('more')}<span class="ws-nav-text">${sv('المزيد','More')}</span></summary>${links.join('')}</details>`;
    }
    return `<div class="ws-nav-group${label==='foot'?' ws-nav-foot':''}">${label && label!=='foot' ? `<p class="ws-nav-label">${label}</p>` : ''}${links.join('')}</div>`;
  });
  return groups.join('');
}
function commandEntries() {
  const items = menus[me.role].filter(([key]) => key !== 'team').map(([key, title]) => ({key, title, href: workspaceHref(key), icon: workspaceIcons[key]}));
  items.push({key:'account', title: tr("إعدادات حسابي"), href: workspaceHref('account'), icon: 'user-profile'});
  return items;
}
// Ctrl/⌘ K opens a jump-to list of every page the role can open. Arrow keys move, Enter opens.
function bindCommandPalette() {
  const opener = app.querySelector('#command-open');
  let dialog;
  function render(list, query) {
    const q = query.trim().toLowerCase();
    const hits = commandEntries().filter(item => !q || item.title.toLowerCase().includes(q) || item.key.includes(q));
    list.innerHTML = hits.length ? hits.map((item, index) => `<li role="option" id="cmd-${esc(item.key)}" aria-selected="${index===0}"><a href="${item.href}" tabindex="-1">${icon(item.icon)}<span>${esc(item.title)}</span></a></li>`).join('')
      : `<li class="ws-cmd-empty" role="presentation">${sv('لا توجد نتائج','No matching pages')}</li>`;
    list.scrollTop = 0;
    dialog.querySelector('input').setAttribute('aria-activedescendant', hits.length ? 'cmd-' + hits[0].key : '');
  }
  function open() {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'ws-cmd';
      dialog.setAttribute('aria-label', sv('الانتقال إلى صفحة','Go to a page'));
      dialog.innerHTML = `<div class="ws-cmd-field">${icon('search')}<input type="search" role="combobox" aria-expanded="true" aria-controls="ws-cmd-list" aria-autocomplete="list" placeholder="${sv('ابحث عن صفحة…','Search pages…')}" aria-label="${sv('ابحث عن صفحة','Search pages')}"><kbd>Esc</kbd></div><ul id="ws-cmd-list" role="listbox"></ul>`;
      app.append(dialog);
      const input = dialog.querySelector('input'), list = dialog.querySelector('ul');
      input.addEventListener('input', () => render(list, input.value));
      input.addEventListener('keydown', event => {
        if (event.isComposing) return;
        const options = [...list.querySelectorAll('[role=option]')];
        const index = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (!options.length) return;
          const next = options[(index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length];
          options.forEach(option => option.setAttribute('aria-selected', String(option === next)));
          input.setAttribute('aria-activedescendant', next.id); next.scrollIntoView({block:'nearest'});
        } else if (event.key === 'Enter' && index >= 0) { event.preventDefault(); options[index].querySelector('a').click(); }
      });
      list.addEventListener('click', event => { if (event.target.closest('a')) dialog.close(); });
      dialog.addEventListener('close', () => opener.focus());
      dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    }
    const input = dialog.querySelector('input');
    input.value = ''; render(dialog.querySelector('ul'), '');
    dialog.showModal(); input.focus();
  }
  opener.onclick = open;
  if (!document.documentElement.dataset.commandKey) {
    document.documentElement.dataset.commandKey = '1';
    document.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && app.querySelector('#command-open')) { event.preventDefault(); app.querySelector('#command-open').click(); }
    });
  }
}
// The organization name comes from the memberships list the switcher already uses.
async function paintWorkspaceName() {
  const slot = app.querySelector('.ws-org-name');
  if (!slot || !me.tenant_id) return;
  try { const current = (await requestJson('/v2/workspace/memberships', {})).find(m => m.current); if (current) { slot.textContent = current.workspace; app.querySelectorAll('.pm-org-name').forEach(el => { el.textContent = current.workspace; }); } } catch {}
}
async function refreshNotificationCount() {
  const badge = app.querySelector('.notification-count');
  if (!badge) return;
  try {
    const data = await requestJson('/v2/notifications?limit=1', {});
    badge.hidden = !data.unread;
    badge.textContent = data.unread > 99 ? '99+' : String(data.unread);
    app.querySelector('#notification-bell').setAttribute('aria-label', sv('الإشعارات','Notifications') + (data.unread ? ' · ' + data.unread + ' ' + sv('غير مقروءة','unread') : ''));
  } catch {}
}
// P15.4 A: a broken channel shows a dismissable alert on Home and Inbox for admins. A dismissal covers the accounts broken
// at that time; another account breaking brings it back.
const channelAlertKey = () => 'labbily.channel-alert.' + me.id;
// Home asks for channel health twice in one render (Your day and the alert): share one request for two seconds.
let sharedHealth = null;
function channelHealthShared() {
  const at = Date.now();
  if (!sharedHealth || at - sharedHealth.at > 2000) sharedHealth = {at, request: requestJson('/v2/channel-health', {})};
  return sharedHealth.request;
}
async function channelAlert(main) {
  let data;
  try { data = await channelHealthShared(); } catch { return; }
  if (!data?.accounts || !main.isConnected) return;   // a read cut short by navigation resolves empty
  const broken = data.accounts.filter(a => a.status === 'broken');
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(channelAlertKey()) || '[]'); } catch {}
  if (!broken.length || broken.every(a => seen.includes(a.id)) || !main.isConnected || main.querySelector('.ch-alert')) return;
  const first = broken[0], bar = document.createElement('div');
  bar.className = 'ch-alert'; bar.setAttribute('role','status');
  bar.innerHTML = '<p>' + (broken.length === 1
    ? sv('القناة','The channel') + ' <b><bdi>' + esc(first.label || first.channel) + '</bdi></b> ' + sv('تحتاج إعادة ربط. لن تصل رسائلها الجديدة حتى تعيد ربطها.','needs reconnection. Its new messages will not arrive until you reconnect it.')
    : '<b>' + broken.length + '</b> ' + sv('قنوات تحتاج إعادة ربط. لن تصل رسائلها الجديدة حتى تعيد ربطها.','channels need reconnection. Their new messages will not arrive until you reconnect them.')) + '</p>'
    + '<a class="button small" href="' + workspaceHref('channels') + '?account=' + encodeURIComponent(first.id) + '&lang=' + LANG + '">' + sv('إعادة الربط','Reconnect') + '</a>'
    + '<button type="button" class="icon light ch-alert-close" aria-label="' + sv('إخفاء التنبيه','Dismiss alert') + '">' + icon('close') + '</button>';
  bar.querySelector('button').onclick = () => {
    try { localStorage.setItem(channelAlertKey(), JSON.stringify(broken.map(a => a.id))); } catch {}
    bar.remove();
  };
  const heading = main.querySelector(':scope > .page-heading');
  if (heading) heading.after(bar); else main.prepend(bar);
}
function bindNotifications() {
  const bell = app.querySelector('#notification-bell'), panel = app.querySelector('#notification-panel');
  const close = () => { window.labbilyFloat?.close(panel); panel.hidden = true; bell.setAttribute('aria-expanded','false'); };
  async function paint() {
    panel.replaceChildren(contentSkeleton('popup'));
    try {
      const data = await requestJson('/v2/notifications?limit=30', {});
      panel.innerHTML = `<header><b>${sv('الإشعارات','Notifications')}</b>${data.unread ? `<button type="button" class="light small" data-read-all>${sv('تحديد الكل كمقروء','Mark all read')}</button>` : ''}</header>`
        + (data.items.length ? `<ul>${data.items.map(n => `<li class="${n.read ? '' : 'unread'}"><button type="button" data-note="${esc(n.id)}" data-read="${n.read ? 1 : 0}"${n.kind === 'channel' && n.entity_id ? ` data-channel-account="${esc(n.entity_id)}"` : ''}><span>${esc(n.title)}</span><small>${date(n.created_at)}${n.silent ? ' · ' + sv('مكتوم','muted') : ''}</small></button></li>`).join('')}</ul>`
        : `<p class="micro">${sv('لا توجد إشعارات','No notifications')}</p>`);
    } catch (error) {
      panel.innerHTML = errorState(error, `<button type="button" class="light small" data-retry>${sv('إعادة المحاولة','Retry')}</button>`);
    }
  }
  bell.onclick = async () => {
    if (!panel.hidden) { close(); return; }
    panel.hidden = false; bell.setAttribute('aria-expanded','true');
    window.labbilyFloat?.open(panel, bell);
    await paint(); window.labbilyFloat?.place(panel); panel.querySelector('button')?.focus();
  };
  panel.onclick = async event => {
    const target = event.target.closest('button');
    if (!target) return;
    try {
      if (target.hasAttribute('data-retry')) return void await paint();
      // A channel notification opens the channels page at that account's card.
      if (target.dataset.channelAccount && menus[me.role].some(([key]) => key === 'channels')) {
        if (target.dataset.read === '0') await requestJson('/v2/notifications/' + target.dataset.note + '/read', {method:'POST', body:'{}'});
        close(); refreshNotificationCount();
        history.pushState(null,'',workspaceHref('channels') + '?account=' + encodeURIComponent(target.dataset.channelAccount) + '&lang=' + LANG);
        return void renderLocation({focus:true});
      }
      if (target.hasAttribute('data-read-all')) await requestJson('/v2/notifications/read-all', {method:'POST', body:'{}'});
      else if (target.dataset.read === '0') await requestJson('/v2/notifications/' + target.dataset.note + '/read', {method:'POST', body:'{}'});
      else return;
      await paint(); await refreshNotificationCount();
    } catch (error) { toast(error.message); }
  };
  bell.parentElement.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) { close(); bell.focus(); } });
  document.addEventListener('click', event => { if (!panel.hidden && !event.target.closest('.notification-anchor')) close(); });
  refreshNotificationCount();
}

// UX reset rollout (P10-R/UX-RESET/ROLLOUT.md U1): every workspace page uses the approved shell (data-pilot: icon rail,
// tokens, type). Settings pages, and the pages the settings tree links to, add the contextual settings navigation.
const SETTINGS_ROUTES = ['audit','billing','channels','metadata','privacy'];
function pilotRoute() { return true; }
const settingsRoute = view => SETTINGS_ROUTES.includes(view) && me.role !== 'provider' && menus[me.role].some(([key]) => key === 'settings');
// R11: the avatar menu. Identity and presence, your availability switch, the organization (switcher and its settings
// for admins), appearance, language, sign out, then the public site as a secondary link.
function profileMenu() {
  const inbox = ['admin','supervisor','sales'].includes(me.role);
  const choice = window.labbilyAppearance?.choice() || 'system';
  const themes = [['light',sv('فاتح','Light'),'sun'],['dark',sv('داكن','Dark'),'moon'],['system',sv('حسب الجهاز','System'),'sliders']];
  const other = LANG==='ar' ? 'English' : 'العربية';
  return `<div class="profile-menu" role="group" aria-label="${sv('قائمة الحساب','Account menu')}">
    <header class="pm-head"><span class="avatar" aria-hidden="true">${esc(me.name[0])}</span><div class="pm-who"><b>${esc(me.name)}</b><small><bdi dir="ltr">${esc(me.email||'')}</bdi></small>
      ${inbox?`<span class="pf-presence" data-presence="${me.accepting===false?'off':'on'}"><span class="pf-dot" aria-hidden="true"></span><span data-presence-text>${me.accepting===false?sv('متوقف عن الاستقبال','Not accepting'):sv('متاح للمحادثات','Available for conversations')}</span></span>`:''}</div></header>
    <a href="${workspaceHref('account')}?lang=${LANG}" class="pm-item">${icon('user-profile')}${sv('ملفي الشخصي والإعدادات','My profile and settings')}</a>
    ${inbox?`<label class="v3-switch pm-item pm-accept"><input type="checkbox" role="switch" id="pm-accepting"${me.accepting===false?'':' checked'}><span class="v3-switch-track" aria-hidden="true"></span><span>${sv('استقبال المحادثات','Accept conversations')}</span></label>`:''}
    ${me.tenant_id?`<section class="pm-org" aria-label="${sv('المؤسسة','Organization')}"><small>${sv('المؤسسة','Organization')}</small><div class="pm-org-row"><span class="pm-org-name">—</span>${me.role==='admin'?`<a class="ws-icon-button" href="/app/settings?section=organization&lang=${LANG}" aria-label="${sv('إعدادات المؤسسة','Organization settings')}" title="${sv('إعدادات المؤسسة','Organization settings')}">${icon('settings')}</a>`:''}</div><section class="workspace-switcher" aria-label="${sv('المؤسسات','Organizations')}" hidden></section></section>`:''}
    <fieldset class="pm-theme"><legend>${sv('المظهر','Appearance')}</legend><div class="pm-segments">${themes.map(([v,l,ic])=>`<label><input type="radio" name="pm-theme" value="${v}"${v===choice?' checked':''}><span>${icon(ic)}${l}</span></label>`).join('')}</div></fieldset>
    <div class="pm-lang"><span>${sv('اللغة','Language')}: <b>${LANG==='ar'?'العربية':'English'}</b></span>${languageLink()}</div>
    <button id="logout" type="button" class="light small">${icon('arrow')}${tr("خروج")}</button>
    <a href="/" class="pm-site">${tr("زيارة الموقع")}</a></div>`;
}
function paintPresence() {
  const off = me.accepting === false;
  app.querySelectorAll('.pf-presence').forEach(el => { if (el.closest('.profile-menu')) { el.dataset.presence = off ? 'off' : 'on'; el.querySelector('[data-presence-text]').textContent = off ? sv('متوقف عن الاستقبال','Not accepting') : sv('متاح للمحادثات','Available for conversations'); } });
  const toggle = app.querySelector('#pm-accepting');
  if (toggle) toggle.checked = !off;
}
function bindProfileMenu(profile) {
  const menu = profile.querySelector('.profile-menu');
  const summary = profile.querySelector('summary');
  // Flip and clamp come from the shared floating layer (ui-components.js, R12.3).
  document.addEventListener('click', event => { if (profile.open && !profile.contains(event.target)) profile.open = false; });
  // Escape closes the menu wherever focus is (a phone sheet may leave focus on the page behind it).
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && profile.open && profile.isConnected) { event.stopPropagation(); profile.open = false; summary.focus(); } }, true);
  menu.querySelectorAll('[name=pm-theme]').forEach(radio => radio.addEventListener('change', () => window.labbilyAppearance?.set(radio.value)));
  const accept = menu.querySelector('#pm-accepting');
  accept?.addEventListener('change', async () => {
    accept.disabled = true;
    try { const r = await send('/v2/me/availability', 'PUT', {accepting: accept.checked}); me.accepting = r.accepting; paintPresence(); }
    catch (error) { accept.checked = !accept.checked; toast(error.message, 'error'); }
    finally { accept.disabled = false; }
  });
}
function dashboardShell(view) {
  const menu = menus[me.role];
  const title = menu.find(item => item[0]===view)?.[1] || (view==='account' ? tr("الحساب") : tr("الصفحة غير موجودة"));
  const existing = app.querySelector('.app-layout');
  const pilot = pilotRoute(view);
  if (existing) {
    existing.dataset.view = view;
    existing.toggleAttribute('data-pilot', pilot);
    existing.querySelector('.ws-page-title').textContent = title;
    existing.querySelectorAll('#workspace-nav a').forEach(link => {
      const active = new URL(link.href).pathname === workspaceHref(view);
      link.classList.toggle('active', active);
      if (active) { link.setAttribute('aria-current','page'); const more = link.closest('details'); if (more) more.open = true; }
      else link.removeAttribute('aria-current');
    });
    const switchLanguage = existing.querySelector('.language-link');
    const translated = new URL(location.href);
    translated.searchParams.set('lang', LANG==='ar' ? 'en' : 'ar');
    switchLanguage.href = translated.pathname + translated.search + translated.hash;
    existing.querySelector('.profile-dock details').open = false;
    existing.dispatchEvent(new CustomEvent('workspace:navigated'));
    refreshNotificationCount();
    return;
  }
  // Read styles before inserting the workspace tree, avoiding a synchronous
  // layout of the entire shell immediately before switching rail state.
  const breakpoint=getComputedStyle(document.documentElement).getPropertyValue('--breakpoint-mobile').trim();
  const mobile=matchMedia(`(max-width:${breakpoint||'760px'})`);
  const overlay=matchMedia('(max-width:1199px)');
  const scope = me.role==='provider' ? sv('إدارة المنصة','Provider console') : tr("مساحة العمل");
  app.innerHTML = `<div class="app-layout" data-view="${esc(view)}"${pilot?' data-pilot':''}>
    <aside id="workspace-sidebar" class="ws-rail" aria-label="${tr("تنقل مساحة العمل")}">
      <div class="ws-rail-head">${workspaceLogo(menu)}<span class="ws-org-name">${esc(scope)}</span><button type="button" class="ws-icon-button ws-rail-close" aria-controls="workspace-sidebar" aria-label="${sv('إغلاق القائمة','Close menu')}" hidden>${icon('close')}</button></div>
      <nav id="workspace-nav" aria-label="${tr("تنقل مساحة العمل")}">${navigationGroups(menu, view)}</nav>
      <div class="ws-rail-tools" hidden></div>
      <div class="profile-dock"><details><summary aria-label="${sv('قائمة الحساب: ','Account menu: ')+esc(me.name)}">
        <span class="avatar">${esc(me.name[0])}</span><span class="ws-profile-name"><b>${esc(me.name)}</b><small>${esc(labels[me.role])}</small></span>${icon('arrow-up')}
      </summary>${profileMenu()}</details></div>
    </aside><div class="ws-scrim" hidden></div><div class="ws-body"><header class="app-top ws-topbar">
      <button id="sidebar-toggle" type="button" class="ws-icon-button" aria-controls="workspace-sidebar">${icon('sidebar')}</button>
      <div class="ws-title"><span>${esc(scope)}</span><b class="ws-page-title">${esc(title)}</b></div>
      <button id="command-open" type="button" class="ws-search" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K">${icon('search')}<span>${sv('انتقل إلى…','Jump to…')}</span><kbd aria-hidden="true">${/Mac|iPhone|iPad/.test(navigator.platform)?'⌘':'Ctrl'} K</kbd></button>
      <div class="notification-anchor"><button id="notification-bell" type="button" class="ws-icon-button" aria-haspopup="true" aria-expanded="false" aria-controls="notification-panel" aria-label="${sv('الإشعارات','Notifications')}">${icon('notifications')}<span class="notification-count" hidden></span></button><section id="notification-panel" class="notification-panel" hidden aria-label="${sv('الإشعارات','Notifications')}"></section></div>
      ${themeControl()}
    </header><main id="main" class="app-main"></main></div></div>`;
  bindSidebar(mobile,overlay);
  bindNotifications();
  bindCommandPalette();
  paintWorkspaceName();
  const more = app.querySelector('.ws-nav-more');
  if (more) more.addEventListener('toggle', () => sessionStorage.setItem('labbily.nav.more', more.open ? '1' : '0'));
  const profile = app.querySelector('.profile-dock details');
  bindWorkspaceSwitcher(profile);
  bindProfileMenu(profile);
  profile.addEventListener('keydown', event => {
    if (event.key === 'Escape') { profile.open = false; profile.querySelector('summary').focus(); }
  });
  document.querySelector('#logout').onclick = async () => {
    try { await send('/auth/logout','POST',{}); sessionStorage.removeItem('labbily.login.next'); location.replace(workspaceLoginPath()); } catch(e) { toast(e.message); }
  };
}
// WS-05 / ADR-001: organizations are listed when the profile menu opens; switching
// clears every cached read, closes streams and tells other tabs to reload.
function bindWorkspaceSwitcher(profile) {
  const box = profile.querySelector('.workspace-switcher');
  if (!box) return;
  let loaded = false;
  profile.addEventListener('toggle', async () => {
    if (!profile.open || loaded) return;
    loaded = true;
    try {
      const list = await requestJson('/v2/workspace/memberships', {});
      if (list.length < 2) return;
      box.innerHTML = `<small>${sv('المؤسسات','Organizations')}</small>` + list.map(m =>
        `<button type="button" class="light small" data-switch-workspace="${esc(m.tenant_id)}" ${m.current ? 'aria-current="true" disabled' : ''}><span>${esc(m.workspace)}</span><small>${esc(labels[m.role] || m.role)}</small></button>`).join('');
      box.hidden = false;
      box.querySelectorAll('[data-switch-workspace]').forEach(button => button.onclick = async () => {
        button.disabled = true;
        try {
          await send('/auth/switch-workspace', 'POST', {tenant_id: button.dataset.switchWorkspace});
          app.replaceChildren();
          location.replace('/app');
        } catch (error) { button.disabled = false; toast(error.message); }
      });
    } catch { loaded = false; }
  });
}
function wireRows(attr,callback){document.querySelectorAll(`[${attr}]`).forEach(el=>el.onclick=()=>{Promise.resolve(callback(el.getAttribute(attr))).catch(e=>toast(e.message))})}
async function overview(main){
  if(me.role==='provider')return providerOverview(main);
  if(pageLeaving || !main.isConnected)return;
  const menu=menus[me.role], canReport=menu.some(([key])=>key==='reports');
  const actions=menu.filter(([key])=>['inbox','setup',canReport?'reports':'tasks'].includes(key));
  main.innerHTML=`<header class="workspace-summary page-heading"><h1>${sv('نظرة عامة','Workspace overview')}</h1>
    <div class="actions">${actions.map(([key,label])=>`<a href="/app/${key}">${esc(label)}</a>`).join('')}</div></header>`;
  if(menu.some(([key])=>key==='inbox'))yourDay(main);
  if(canReport)return mountOperationalDashboard(main);
}

// P15.4 B: "Your day". The member's own waiting conversations, tasks and alerts, team availability and, for admins,
// channel health. Counts only (/api/v2/home/today, /api/v2/channel-health); the P11 dashboard below is unchanged.
function yourDay(main){
  const section=document.createElement('section');
  section.className='yd';section.setAttribute('aria-labelledby','yd-name');section.setAttribute('aria-busy','true');
  main.querySelector('.workspace-summary').after(section);
  const locale=LANG==='ar'?'ar-SA-u-ca-gregory-nu-latn':'en-GB',num=n=>Number(n).toLocaleString(locale);
  const ago=seconds=>{const diff=Math.round(seconds-Date.now()/1000),rtf=new Intl.RelativeTimeFormat(locale,{numeric:'auto'});
    for(const [unit,size] of [['day',86400],['hour',3600],['minute',60]])if(Math.abs(diff)>=size)return rtf.format(Math.round(diff/size),unit);return sv('الآن','just now')};
  const settings=me.role==='admin';
  Promise.all([requestJson('/v2/home/today',{}),settings?channelHealthShared().catch(()=>null):null]).then(([d,raw])=>{
    // A read cut short by navigation resolves empty: render nothing rather than fail.
    const health=raw?.accounts?raw:null;
    if(!section.isConnected||!d?.tasks)return;
    const zone=d.zone,day=new Date(d.date+'T12:00:00Z').toLocaleDateString(locale,{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
    const time=text=>new Date(text).toLocaleTimeString(locale,{hour:'numeric',minute:'2-digit',timeZone:zone});
    const tile=(tag,attrs,ic,label,value,sub)=>`<${tag} class="yd-tile" ${attrs}><span class="yd-label"><span class="yd-icon">${icon(ic)}</span>${label}</span>${value}<span class="yd-sub">${sub}</span></${tag}>`;
    const big=n=>`<b class="yd-value">${num(n)}</b>`;
    const tiles=[
      tile('a',`href="${workspaceHref('inbox')}?lang=${LANG}" data-yd="conversations"`,'messages',sv('محادثات بانتظار ردي','Conversations waiting for my reply'),big(d.conversations.waiting),
        d.conversations.waiting?sv('أقدمها','Oldest')+' '+ago(d.conversations.oldest_at):sv('لا شيء ينتظرك','Nothing waiting')),
      tile('a',`href="${workspaceHref('tasks')}?lang=${LANG}" data-yd="tasks"`,'calendar',sv('مهامي اليوم','My tasks today'),big(d.tasks.today),
        [d.tasks.overdue?`<span class="pc-pill pc-bad">${num(d.tasks.overdue)} ${sv('متأخرة','overdue')}</span>`:'',d.tasks.next_at?sv('التالية','Next')+' '+time(d.tasks.next_at):(d.tasks.today?'':sv('لا مهام مستحقة اليوم','Nothing due today'))].filter(Boolean).join(' · ')),
      tile('button','type="button" data-yd="notifications"','notifications',sv('تنبيهات غير مقروءة','Unread notifications'),big(d.notifications.unread),
        d.notifications.unread?sv('افتح لوحة التنبيهات','Open the notifications panel'):sv('قرأت كل شيء','All caught up'))];
    if(health){
      const n=health.summary,list=health.accounts.slice(0,5);
      // P15.4 C: a company without a channel is sent to the guided first connection.
      if(!list.length){tiles.push(tile('a',`href="${workspaceHref('channels')}?lang=${LANG}" data-yd="channels"`,'cable',sv('قنواتي','My channels'),
        `<span class="yd-cta">${sv('اربط قناتك الأولى','Connect your first channel')}</span>`,sv('لا قنوات متصلة بعد','No channels connected yet')));}
      else{
      const dots=list.length?`<span class="yd-logos">${list.map(a=>`<span class="yd-logo" data-status="${esc(a.status)}">${typeof channelLogo==='function'?channelLogo(a.channel):channelBadge(a.channel,{decorative:true})}</span>`).join('')}</span>`:big(0);
      const sub=list.length?[n.ok?`<span class="pc-pill pc-ok">${num(n.ok)} ${sv('تعمل','working')}</span>`:'',n.broken?`<span class="pc-pill pc-bad">${num(n.broken)} ${sv('تحتاج إعادة ربط','need reconnection')}</span>`:'',
        n.quiet?`<span class="pc-pill pc-warn">${num(n.quiet)} ${sv('هادئة','quiet')}</span>`:''].join(' '):sv('لا قنوات متصلة بعد','No channels connected yet');
      tiles.push(tile('a',`href="${workspaceHref('channels')}?lang=${LANG}" data-yd="channels"`,'cable',sv('قنواتي','My channels'),dots,sub));
    }}
    section.innerHTML=`<div class="yd-head"><div><h2 id="yd-name"><bdi>${esc(me.name)}</bdi></h2><p>${day}</p></div>
      <p class="yd-team">${icon('team')}${num(d.team.available)} ${sv('من','of')} ${num(d.team.total)} ${sv('أعضاء متاحون الآن','members available now')}</p></div>
      <div class="yd-tiles" data-count="${tiles.length}">${tiles.join('')}</div>`;
    section.removeAttribute('aria-busy');
    section.querySelector('[data-yd=notifications]').onclick=event=>{event.stopPropagation();app.querySelector('#notification-bell')?.click()};
  }).catch(()=>section.remove());
}

async function channelsView(main){const data=await api('/channels');main.innerHTML=heading(tr("قنوات واتساب"),tr("تسجيل القناة خطوة تجهيز، ولا يعني أنها متصلة."),button('add-channel',tr("+ تسجيل قناة")))+`${alertBox({tone:'warning',body:tr("يلزم إعداد أسرار المزود وWebhook والعامل الخلفي على الخادم. استقبال النصوص قابل للاختبار؛ الإرسال الخارجي معطل في V1. لن تظهر حالة «متصل» تلقائيًا.")})}`+(data.length?table([tr("معرف رقم واتساب"),tr("الحالة")],data.map(c=>`<tr><td>${esc(c.phone_id)}</td><td>${status(c.status)}</td></tr>`)):empty(tr("لا توجد قناة مسجلة"),tr("سجّل Phone Number ID من حساب Meta المخول.")));document.querySelector('#add-channel').onclick=()=>modal(tr("تسجيل قناة"),field('phone_id','Phone Number ID')+tMarkup("<p class=\"full micro\">لا تضع رموز الوصول أو App Secret في هذا النموذج. تحفظ الأسرار في بيئة الخادم فقط.</p>"),d=>send('/channels','POST',d))}
async function contentView(main){catalog=await api('/catalog?lang='+LANG);main.innerHTML=heading(tr("محتوى الموقع"),tr("أضف المعلومات المعتمدة فقط. الهوية البصرية ستضاف لاحقًا."))+`<div class="stack">${[['about',tr("عن Labbily")],['contact_email',tr("بريد التواصل")],['contact_phone',tr("رقم التواصل")],['working_hours',tr("ساعات العمل")],['about_en','About (English)'],['working_hours_en','Working hours (English)'],['legal_entity',LANG==='en'?'Legal operating entity':'الجهة المشغلة'],['privacy',LANG==='en'?'Privacy policy (Arabic)':'نص سياسة الخصوصية'],['privacy_en','Privacy policy (English)'],['terms',LANG==='en'?'Terms (Arabic)':'نص شروط الاستخدام'],['terms_en','Terms (English)']].map(([k,t])=>`<form class="card content-form" data-key="${k}">${errorBox}${area('value',t,(catalog.content_original||catalog.content)[k]||'',false)}<div class="actions"><button type="submit">${tr("حفظ")}</button></div></form>`).join('')}</div>`;document.querySelectorAll('.content-form').forEach(f=>bindForm(f,async d=>{await send('/admin/content','PUT',{key:f.dataset.key,value:d.value});toast(tr("تم تحديث المحتوى"))}))}
// Each renderer receives a route-owned main element. A superseded request cannot
// overwrite the current screen, even if its response arrives after navigation.
let routeVersion = 0;
const workspaceRenderers = {
  setup: main => workspaceSetup(main), settings: main => workspaceSettings(main),
  campaigns: main => campaignDirectory(main), lifecycle: main => lifecycleReport(main),
  workflows: main => workflowDirectory(main), agents: main => agentStudioView(main),
  agentpolicy: main => agentPolicyView(main), metadata: main => metaDataView(main),
  privacy: main => privacyView(main), privacyops: main => privacyOpsView(main), support: main => supportView(main),
  billing: main => billingView(main), commerce: main => commerceView(main),
  integrations: main => providerIntegrationsView(main), overview: main => overview(main),
  requests: main => requestsView(main), tenants: main => providerTenantsView(main),
  projects: main => projectsView(main), contacts: main => contactsView(main),
  tasks: main => tasksView(main), team: main => teamView(main), reports: main => analyticsUI.render(main),
  channels: main => channelsView(main), audit: main => auditView(main),
  content: main => contentView(main), operations: main => providerOperationsView(main),
  inbox: main => inboxView(main), account: main => accountPage(main)
};

function redirectToWorkspaceLogin() {
  if (!providerPortal()) sessionStorage.setItem('labbily.login.next', location.pathname + location.search + location.hash);
  const login = new URL(workspaceLoginPath(), location.origin);
  if (providerPortal()) login.searchParams.set('next',location.pathname + location.search);
  location.replace(login.href);
}

async function renderDashboard(view, {focus=false}={}) {
  const version = ++routeVersion;
  const initial = !currentView;
  currentView = view;
  beginWorkspaceRoute();
  if (dialog.open) dialog.close();
  dashboardShell(view);
  // A mounted settings layout owns a child outlet. Sibling sections keep its navigation.
  const root = app.querySelector('#main');
  const child = (view === 'settings' || settingsRoute(view)) && root.querySelector('#settings-panel');
  const previous = child || root;
  const main = previous.cloneNode(false);
  main.tabIndex = -1;
  main.setAttribute('aria-busy','true');
  // Draw the destination immediately without exposing data from the previous view.
  const loading=contentSkeleton(child || settingsRoute(view) ? 'settings' : view);
  loading.classList.add('route-pending','route-skeleton');
  if (!initial && !child && view!=='inbox') {
    main.insertAdjacentHTML('beforeend','<div class="page-heading route-heading"><div><h1></h1></div></div>');
    main.querySelector('h1').textContent=app.querySelector('.ws-page-title').textContent;
  }
  main.append(loading);
  previous.replaceWith(main);
  const activeRoot = child ? root : main;
  activeRoot.setAttribute('aria-busy','true');
  if (focus) main.focus({preventScroll:true});
  try {
    if (!initial) await verifyWorkspaceSession();
    if (version !== routeVersion) return;
    if ((providerPortal() && me.role !== 'provider') ||
        (view !== 'account' && !menus[me.role].some(([key]) => key === view)) ||
        !Object.hasOwn(workspaceRenderers, view)) {
      throw new Error(tr("هذه الصفحة غير متاحة لدورك"));
    }
    const assets=loadRouteAssets(view);
    if(initial&&['overview','reports'].includes(view)&&globalThis.scheduler?.yield){
      await Promise.all([assets,scheduler.yield()]);
    }else await assets;
    if (version !== routeVersion) return;
    if (settingsRoute(view)) await settingsPage(activeRoot, view, workspaceRenderers[view]);
    else await workspaceRenderers[view](activeRoot);
    if (version !== routeVersion || !main.isConnected) return;
    if (['overview','inbox'].includes(view) && me.role === 'admin' && !providerPortal()) channelAlert(main);
    if (providerPortal()) {
      main.querySelectorAll('a[href^="/app/"]').forEach(link => {
        const target = new URL(link.href);
        link.href = '/provider/' + target.pathname.slice(5) + target.search + target.hash;
      });
    }
    const pageHeading = activeRoot.querySelector('h1');
    // Counts shown beside a heading are not part of the page name.
    const pageName = pageHeading ? [...pageHeading.childNodes].filter(node => !node.classList?.contains('flows-count')).map(node => node.textContent).join('').trim() : '';
    document.title = (pageName || app.querySelector('.ws-page-title').textContent) + ' | ' + brandName();
  } catch (error) {
    if (version !== routeVersion || error.name === 'AbortError' || pageLeaving) return;
    if (error.status === 401) { endWorkspaceSession(); return; }
    const boundary = (view === 'settings' || settingsRoute(view)) && activeRoot.querySelector('#settings-panel') || main;
    boundary.innerHTML = errorState(error,button('retry',tr("إعادة المحاولة")));
    boundary.querySelector('#retry').onclick = () => renderDashboard(view,{focus:true});
  } finally {
    loading.remove();
    if (version === routeVersion) {
      main.removeAttribute('aria-busy');
      activeRoot.removeAttribute('aria-busy');
      activeRoot.querySelector('#settings-panel > .content-skeleton')?.remove();
    }
  }
}

function renderLocation(options={}) {
  let view = location.pathname.replace(/\/$/,'').split('/').slice(2).join('/') || menus[me.role][0][0];
  if (view === 'opportunities') {
    view = menus[me.role].some(([key]) => key === 'contacts') ? 'contacts' : menus[me.role][0][0];
    history.replaceState(history.state,'',workspaceHref(view) + location.search + location.hash);
  }
  return renderDashboard(view,options);
}

document.addEventListener('click',event => {
  if (!me || !currentView || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
  const next = new URL(link.href,location.href);
  if (next.origin !== location.origin || !isWorkspacePath(next.pathname) ||
      (next.searchParams.has('lang') && next.searchParams.get('lang') !== LANG)) return;
  if (next.pathname === location.pathname && next.search === location.search && next.hash) return;
  if (providerPortal() && next.pathname.startsWith('/app/')) next.pathname = '/provider/' + next.pathname.slice(5);
  // Changing authorization boundaries requires a fresh, server-checked document.
  if (providerPortal() !== next.pathname.startsWith('/provider')) return;
  event.preventDefault();
  if (next.href === location.href) return;
  history.pushState(null,'',next.href);
  // Reset before replacing a tall report with the route skeleton. WebKit can cancel an
  // animated scroll when that replacement shrinks the document. In-page navigation stays smooth.
  scrollTo({top:0,left:0,behavior:'instant'});
  renderLocation({focus:true});
});
addEventListener('popstate', () => {
  if (me && currentView && isWorkspacePath(location.pathname)) renderLocation({focus:true});
});

async function start() {
  window.dispatchEvent(new Event('labbily:started'));
  try {
    const path = location.pathname.replace(/\/$/,'') || '/';
    if (isWorkspacePath(path)) {
      [me,catalog] = await Promise.all([api('/me'), api('/catalog?lang='+LANG)]);
      await renderLocation();
      return;
    }
    catalog = await api('/catalog?lang='+LANG);
    await loadPublicAssets(path);
    if (path==='/verify-email') await verificationPage();
    else if (path==='/accept-invite') await invitationPage();
    else if (path==='/reset-password') await passwordResetPage();
    else if (path==='/deletion-status') await deletionStatusPage();
    else if (path==='/signup') await signupPage();
    else if (path==='/setup') setupPage();
    else if (path==='/') home();
    else if (path==='/services') services();
    else if (path.startsWith('/services/')) serviceDetail(path.slice('/services/'.length));
    else if (path==='/request') requestPage();
    else if (path==='/login' || path==='/provider/login') loginPage();
    else if (['/platform','/how-it-works','/about','/faq','/pricing','/privacy','/terms'].includes(path)) informational(path);
    else notFound();
  } catch (error) {
    if (pageLeaving || error.name==='AbortError') return;
    if (error.status===401 && isWorkspacePath(location.pathname)) { endWorkspaceSession(); return; }
    app.innerHTML = `<main id="main" class="wrap section"><h1>${tr("تعذر تحميل الصفحة")}</h1><p>${esc(error.message)}</p><button id="reload">${tr("إعادة المحاولة")}</button></main>`;
    app.querySelector('#reload').onclick = start;
  }
}
