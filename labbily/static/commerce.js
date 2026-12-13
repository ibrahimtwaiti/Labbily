'use strict';
const limitNames={seats:sv('المستخدمون','Seats'),channels:sv('القنوات','Channels'),meta_accounts:sv('حسابات Meta','Meta accounts'),api_requests:sv('طلبات API الشهرية','Monthly API requests')};
const agentPlanNames={max_agents:sv('عدد الوكلاء','Agent count'),monthly_runs:sv('عمليات الذكاء الشهرية','Monthly AI operations'),knowledge_documents:sv('مستندات المعرفة','Knowledge documents')};
function planFields(p={}){return Object.keys(agentPlanNames).map(k=>field(k,agentPlanNames[k],'number',p.limits?.[k]??({max_agents:3,monthly_runs:500,knowledge_documents:100}[k]))).join('')+field('name',sv('اسم الخطة','Plan name'),'text',p.name||'')+field('currency',sv('العملة مثل SAR','Currency e.g. SAR'),'text',p.currency||'SAR')+field('monthly_amount_minor',sv('المبلغ بأصغر وحدة: 100 = 1','Amount in minor units: 100 = 1'),'number',p.monthly_amount_minor??0)+field('message_limit',sv('حد الرسائل الشهري','Monthly message quota'),'number',p.message_limit??1000)+Object.keys(limitNames).map(k=>field(k,limitNames[k],'number',p.limits?.[k]??({seats:25,channels:10,meta_accounts:10,api_requests:10000}[k]))).join('')}
function planBody(d){const limits={};for(const key of [...Object.keys(limitNames),...Object.keys(agentPlanNames)]){limits[key]=Number(d[key]);delete d[key]}return {...d,monthly_amount_minor:Number(d.monthly_amount_minor),message_limit:Number(d.message_limit),limits}}
// BL-02/BL-05: resource usage and cost categories, each from its own source and never summed together.
const resourceNames={contacts:sv('جهات الاتصال','Contacts'),teams:sv('الفرق','Teams'),workflows:sv('مسارات الأتمتة','Workflows'),published_workflows:sv('مسارات منشورة','Published workflows'),
 agents:sv('المساعدون الأذكياء','AI agents'),knowledge_documents:sv('مستندات المعرفة','Knowledge documents'),ai_calls:sv('عمليات الذكاء هذا الشهر','AI calls this month'),ai_tokens:sv('رموز الذكاء هذا الشهر','AI tokens this month')};
// P8i: plan, limits and costs read as meters and lists; the same billing API.
const billingNumber=v=>Number(v||0).toLocaleString(LANG==='en'?'en-US':'ar-SA-u-nu-latn');
function billingMeter(label,used,limit){
 const share=limit?Math.min(100,Math.round(used/limit*100)):0,tone=share>=100?'over':share>=80?'near':'ok';
 return `<div class="billing-meter" data-tone="${tone}"><div><span>${label}</span><strong><bdi>${billingNumber(used)}</bdi> <small>/ <bdi>${limit==null?'—':billingNumber(limit)}</bdi></small></strong></div>${limit>0?`<span class="billing-bar" role="img" aria-label="${esc(label.replace(/<[^>]+>/g,''))} ${Math.round(used/limit*100)}%"><i data-share="${share}"></i></span>`:''}</div>`;
}
function billingUsage(r){
 if(!r.resources)return '';
 const number=billingNumber;
 const money=(v,c)=>v==null?'—':Number(v).toLocaleString(LANG==='en'?'en-US':'ar-SA-u-nu-latn',{minimumFractionDigits:2,maximumFractionDigits:2})+' '+esc(c||'');
 const cats={platform_subscription:[sv('اشتراك Labbily','Labbily subscription'),c=>c.amount_minor==null?sv('لم تُحدد خطة','No plan assigned'):money(c.amount_minor/100,c.currency)+' · '+sv('تجريبي، دون تحصيل','sandbox, not collected')],
  ai_provider:[sv('تكلفة مزود الذكاء الاصطناعي','AI provider cost'),c=>money(c.amount,c.currency)+' · '+(c.complete?sv('تقدير','estimate'):sv('تقدير جزئي: بعض العمليات بلا سعر','partial estimate: some calls have no price'))+' · <a href="/app/settings?section=ai-costs&lang='+esc(LANG)+'">'+sv('التفاصيل','Details')+'</a>'],
  meta_messaging:[sv('رسوم رسائل Meta','Meta messaging fees'),()=>sv('تُفوتر من Meta مباشرة ولا تُضاف هنا.','Billed by Meta directly and not added here.')+' <a href="/app/settings?section=costs&lang='+esc(LANG)+'">'+sv('عرض الاستهلاك','View usage')+'</a>'],
  automation_infrastructure:[sv('الأتمتة والبنية','Automation and infrastructure'),()=>sv('مشمولة في الخطة، دون رسوم منفصلة.','Included in the plan, no separate charge.')]};
 return '<section class="card billing-section"><header class="billing-head"><h2>'+sv('استخدام الموارد','Resource usage')+'</h2></header><dl class="billing-resources">'+Object.keys(resourceNames).map(k=>'<div><dt>'+resourceNames[k]+'</dt><dd><bdi>'+number(r.resources[k])+'</bdi></dd></div>').join('')+'</dl></section>'
  +'<section class="card billing-section"><header class="billing-head"><h2>'+sv('فئات التكلفة','Cost categories')+'</h2><div class="billing-links"><a href="/app/settings?section=costs">'+sv('تكلفة Meta','Meta costs')+'</a><a href="/app/settings?section=ai-costs">'+sv('تكلفة الذكاء الاصطناعي','AI costs')+'</a></div></header><p class="billing-note">'+sv('كل فئة من مصدرها ولا تُجمع في مبلغ واحد.','Each category comes from its own source; they are not added into one total.')+'</p>'
  +'<ul class="billing-costs">'+r.cost_categories.map(c=>'<li data-cost="'+esc(c.category)+'"><strong>'+(cats[c.category]?.[0]||esc(c.category))+'</strong><span>'+(cats[c.category]?cats[c.category][1](c):'—')+'</span></li>').join('')+'</ul></section>';
}
async function billingView(main){
 const [r,available]=await Promise.all([api('/v2/billing'),api('/public/plans')]);const used=metric=>r.usage.find(x=>x.metric===metric)?.used||0;
 const plan=r.subscription?.snapshot;
 main.innerHTML=`<div class="billing-page">${heading(sv('الخطة والاستهلاك','Plan and usage'),sv('بيئة تجريبية: لا تحصيل مالي، ولا فاتورة ضريبية، ولا تشمل تكاليف Meta.','Sandbox: no payment collection, no tax invoice, and no Meta charges included.'),'<div class="actions"><button id="draft-invoice" class="light" '+(r.subscription?'':'disabled')+'>'+sv('إنشاء مسودة تجريبية للشهر','Create monthly sandbox draft')+'</button><button id="change-plan">'+sv('اختيار أو ترقية الخطة التجريبية','Select or upgrade sandbox plan')+'</button></div>')}
 <section class="card billing-plan"><span class="billing-plan-icon">${icon('plans')}</span><div><small>${sv('اشتراك Labbily والاستهلاك','Labbily subscription and usage')}</small><h2>${esc(plan?.name||sv('لم تُحدد خطة','No plan assigned'))}</h2>${r.subscription?'<span class="flow-pill" data-active="1">'+esc(r.subscription.status)+'</span>':''}</div>${billingMeter(sv('رسائل صادرة','Outbound messages')+' · <bdi>'+esc(r.period)+'</bdi>',used('outbound_messages'),plan?.message_limit??null)}</section>
 <section class="card billing-section"><header class="billing-head"><h2>${sv('حدود الخطة','Plan limits')}</h2></header><div class="billing-meters">${Object.keys(limitNames).map(k=>billingMeter(limitNames[k],k==='api_requests'?used(k):r.counts[k],r.limits[k])).join('')}</div></section>
 ${billingUsage(r)}
 <section class="card billing-section"><header class="billing-head"><h2>${sv('المسودات التجريبية','Sandbox drafts')}</h2></header>${r.invoices.length?table([sv('المعرف','ID'),sv('الفترة','Period'),sv('القيمة التجريبية','Sandbox amount')],r.invoices.map(i=>`<tr><td><bdi>${esc(i.id)}</bdi></td><td>${esc(i.period)}</td><td>${i.snapshot.plan.monthly_amount_minor/100} ${esc(i.snapshot.plan.currency)}</td></tr>`)):'<p class="billing-note">'+sv('لا توجد مسودات بعد.','No drafts yet.')+'</p>'}</section></div>`;
 main.querySelectorAll('.billing-bar [data-share]').forEach(bar=>bar.style.inlineSize=bar.dataset.share+'%');
 main.querySelector('#draft-invoice').onclick=async()=>{try{await send('/v2/billing/invoice','POST',{});await billingView(main)}catch(e){toast(e.message)}};
 main.querySelector('#change-plan').onclick=()=>{if(!available.plans.length){toast(sv('لا توجد خطط متاحة حاليًا','No plans available'));return}modal(sv('اختيار خطة','Select plan'),select('plan_id',sv('الخطة','Plan'),available.plans.map(p=>[p.id,p.name]))+`<p>${sv('تطبق الحدود فور الاختيار في البيئة التجريبية، ولا يُحصّل أي مبلغ.','Limits apply immediately in the sandbox; no money is charged.')}</p>`,d=>send('/v2/billing/plan','POST',{...d,status:'trial'}))};
}
async function commerceView(main){
 const [r,tenants]=await Promise.all([api('/admin/commerce'),api('/admin/tenants')]);
 main.innerHTML=`<section class="card"><h1>${sv('إدارة الخطط التجريبية','Sandbox plans')}</h1><p>${sv('لا يتم تحصيل أي مبالغ. تحفظ الاشتراكات نسخة ثابتة من الخطة. تعديل الخطة لا يغير الاشتراكات السابقة حتى إعادة إسنادها.','No payments are collected. Subscriptions preserve a plan snapshot; editing a plan affects existing subscriptions only after reassignment.')}</p><button id="new-plan">${sv('إضافة خطة','Add plan')}</button> <button id="assign-plan">${sv('إسناد خطة لشركة','Assign plan')}</button>${table([sv('الخطة','Plan'),sv('الحدود','Limits'),sv('القيمة التجريبية','Sandbox amount'),''],r.plans.map(p=>`<tr><td>${esc(p.name)}</td><td>${Object.keys(limitNames).map(k=>`${limitNames[k]}: ${p.limits[k]}`).join('<br>')}<br>${sv('الرسائل','Messages')}: ${p.message_limit}</td><td>${p.monthly_amount_minor/100} ${esc(p.currency)}</td><td><button data-plan-edit="${esc(p.id)}">${sv('تعديل','Edit')}</button></td></tr>`))}<h2>${sv('طلبات التسجيل','Registrations')}</h2>${table([sv('الشركة','Company'),sv('الحالة','Status')],r.registrations.map(x=>`<tr><td>${esc(x.name)}<small>${esc(x.email)}</small></td><td>${esc(x.status)}</td></tr>`))}<p>${sv('يتحقق العميل من البريد قبل تفعيل حسابه التجريبي. تابع أخطاء الإرسال في شاشة البريد وطلبات الحذف.','Customers must verify email before trial access activates. Review delivery failures in Email and deletion jobs.')}</p></section>`;
 const details=document.createElement('section');details.className='card';
 details.innerHTML='<h2>'+sv('الاشتراك والفواتير التجريبية حسب الشركة','Workspace subscription and sandbox invoices')+'</h2>'+
  filterBar(sv('الفوترة حسب الشركة','Billing by workspace'),select('billing_workspace',sv('الشركة','Workspace'),[['',sv('اختر شركة','Select a workspace')],...tenants.map(t=>[t.id,t.name])]))+
  '<div id="provider-billing-snapshot"></div>';
 main.append(details);
 const workspace=details.querySelector('[name=billing_workspace]');
 const panel=details.querySelector('#provider-billing-snapshot');
 let billingRequest=0;
 async function showBilling(){
  const version=++billingRequest,tid=workspace.value;
  panel.replaceChildren();
  if(!tid)return;
  panel.append(loadingStatus(sv('جارٍ تحميل الفوترة','Loading billing'),'loading-inline'));
  try{
   const data=await api('/admin/workspaces/'+encodeURIComponent(tid)+'/billing');
   if(!panel.isConnected||version!==billingRequest)return;
   const subscription=data.subscription?.snapshot;
   const used=metric=>data.usage.find(row=>row.metric===metric)?.used||0;
   const counts={...data.counts,api_requests:used('api_requests')};
   panel.innerHTML='<p>'+esc(subscription?.name||sv('لم تُحدد خطة','No plan assigned'))+' · '+
    esc(data.subscription?.status||'')+(subscription?' · '+escapeAmount(subscription):'')+'</p>'+
    '<p>'+sv('فترة الاستهلاك','Usage period')+' · '+esc(data.period)+'</p>'+
    table([sv('المورد','Resource'),sv('الاستهلاك','Used'),sv('الحد','Limit')],
     [...Object.entries(limitNames).map(([key,label])=>[label,counts[key],data.limits[key]]),
      [sv('الرسائل الصادرة','Outbound messages'),used('outbound_messages'),subscription?.message_limit??'—']].map(([label,value,limit])=>
      `<tr><td>${label}</td><td>${esc(value)}</td><td>${esc(limit)}</td></tr>`))+
    '<h3>'+sv('مسودات فواتير Labbily','Labbily invoice drafts')+'</h3>'+
    (data.invoices.length?table([sv('الفترة','Period'),sv('القيمة التجريبية','Sandbox amount')],
     data.invoices.map(invoice=>`<tr><td>${esc(invoice.period)}</td><td>${escapeAmount(invoice.snapshot.plan)}</td></tr>`)):
     empty(sv('لا توجد مسودات فواتير','No invoice drafts')))+
    '<p>'+sv('تكاليف Meta لدى حساب الأعمال. تقديرات الذكاء الاصطناعي تظهر في سياسات الشركة.','Meta costs belong to the business account. AI estimates appear in workspace agent policies.')+'</p>'+
    `<a href="/provider/agentpolicy?workspace=${encodeURIComponent(tid)}&amp;lang=${esc(LANG)}">${sv('استهلاك الذكاء الاصطناعي','AI usage')}</a>`;
  }catch(error){
   if(version!==billingRequest||error.name==='AbortError')return;
   panel.innerHTML=errorState(error.message,button('',sv('إعادة المحاولة','Retry'),'light'));
   panel.querySelector('button').onclick=showBilling;
  }
 }
 function escapeAmount(plan){return esc(plan.monthly_amount_minor/100)+' <bdi>'+esc(plan.currency)+'</bdi>'}
 workspace.onchange=showBilling;
 const requested=new URLSearchParams(location.search).get('workspace');
 if(tenants.some(tenant=>tenant.id===requested)){workspace.value=requested;await showBilling()}
 main.querySelector('#new-plan').onclick=()=>modal(sv('خطة تجريبية','Sandbox plan'),planFields(),d=>send('/admin/commerce/plans','POST',planBody(d)));
 main.querySelectorAll('[data-plan-edit]').forEach(b=>b.onclick=()=>modal(sv('تعديل الخطة','Edit plan'),planFields(r.plans.find(p=>p.id===b.dataset.planEdit)),d=>send('/admin/commerce/plans/'+b.dataset.planEdit,'PATCH',planBody(d))));
 main.querySelector('#assign-plan').onclick=()=>{if(!r.plans.length||!tenants.length){toast(sv('أضف خطة وشركة أولًا','Add a plan and workspace first'));return}modal(sv('إسناد خطة','Assign plan'),select('tenant_id',sv('الشركة','Company'),tenants.map(t=>[t.id,t.name]),workspace.value)+select('plan_id',sv('الخطة','Plan'),r.plans.filter(p=>p.active).map(p=>[p.id,p.name]))+select('status',sv('الحالة','Status'),[['trial',sv('تجريبية','Trial')],['paused',sv('موقوفة','Paused')]]),d=>send('/admin/commerce/subscriptions/'+d.tenant_id,'PUT',{plan_id:d.plan_id,status:d.status}))};
}
async function signupPage(){
 const available=await api('/public/plans');
 publicShell(`<section class="section auth-entry"><div><h1>${sv('إنشاء مساحة عمل','Create a workspace')}</h1><p>${sv('اختر خطة، ثم تحقق من بريدك لتسجيل الدخول. الربط الإنتاجي والتحصيل المالي يحتاجان تفعيلًا منفصلًا.','Choose a plan, then verify your email to sign in. Production connections and payments require separate activation.')}</p>${conversationArtwork()}</div><div class="stack">${available.signup_enabled?'':`<p class="notice">${sv('التسجيل الذاتي مغلق حاليًا لدى مقدم الخدمة.','Self-service signup is currently closed by the provider.')}</p>`}<form class="card" id="signup-form">${errorBox}${field('company',sv('الشركة','Company'))}${field('name',sv('الاسم','Name'))}${field('email',sv('البريد الإلكتروني','Email'),'email')}${field('password',sv('كلمة المرور: 16 حرفًا على الأقل','Password: at least 16 characters'),'password')}${select('plan_id',sv('خطة الخدمة','Service plan'),available.plans.map(p=>[p.id,`${p.name} · ${p.limits.seats} ${sv('مستخدم','seats')} · ${p.limits.channels} ${sv('قنوات','channels')}`]))}<label><input type="checkbox" required name="terms">${sv('أوافق على شروط الاستخدام وسياسة الخصوصية','I accept the terms of use and privacy policy')+` (${esc(available.terms_version)})`} <a href="/privacy">${sv('الخصوصية','Privacy')}</a></label><button type="submit" ${available.signup_enabled&&available.plans.length?'':'disabled'}>${sv('إنشاء الحساب وإرسال التحقق','Create account and send verification')}</button><p role="status" id="signup-status"></p><a href="/verify-email">${sv('إعادة إرسال رسالة التحقق','Resend verification')}</a></form></div></section>`);
 document.querySelector('#signup-form [name=password]').minLength=16;
 bindForm(document.querySelector('#signup-form'),async d=>{await send('/auth/register','POST',{company:d.company,name:d.name,email:d.email,password:d.password,plan_id:d.plan_id,terms_version:available.terms_version});document.querySelector('#signup-form').reset();document.querySelector('#signup-status').textContent=sv('إذا كان البريد متاحًا، ستصلك رسالة تحقق. افتح الرابط لإكمال إنشاء شركتك.','If the email is available, a verification email will arrive. Open its link to finish creating your workspace.')});
}
