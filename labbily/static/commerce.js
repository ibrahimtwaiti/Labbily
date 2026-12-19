'use strict';
const limitNames={seats:sv('المستخدمون','Seats'),channels:sv('القنوات','Channels'),meta_accounts:sv('حسابات Meta','Meta accounts'),api_requests:sv('طلبات API الشهرية','Monthly API requests')};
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
// P15.3 B: plans catalogue (21st.dev Pricing Plan Toggle structure, Labbily tokens). Sandbox only: nothing is collected.
const plNumber=v=>Number(v||0).toLocaleString(LANG==='en'?'en-US':'ar-SA-u-nu-latn');
const plMoney=minor=>(minor/100).toLocaleString(LANG==='en'?'en-US':'ar-SA-u-nu-latn',{maximumFractionDigits:2});
const plCurrency=c=>({SAR:sv('ر.س','SAR'),AED:sv('د.إ','AED'),USD:'$'}[c]||c);
// Owner request 2026-12-19: currency is a choice between Saudi riyal and US dollar (an older plan keeps its own code in the list).
function plCurrencies(current){const list=[['SAR',sv('ريال سعودي (SAR)','Saudi riyal (SAR)')],['USD',sv('دولار أمريكي (USD)','US dollar (USD)')]];return current&&!list.some(([c])=>c===current)?[...list,[current,current]]:list}
function plSaving(p){return p.yearly_monthly_minor!=null&&p.monthly_amount_minor>0&&p.yearly_monthly_minor<p.monthly_amount_minor?Math.round((1-p.yearly_monthly_minor/p.monthly_amount_minor)*100):0}
function plCard(p,yearly,preview=false){
 const year=yearly&&plSaving(p)>0,price=year?p.yearly_monthly_minor:p.monthly_amount_minor,cur=esc(plCurrency(p.currency));
 const box=(label,value)=>'<div><dt>'+label+'</dt><dd>'+plNumber(value)+'</dd></div>';
 const subs=p.subscribers==null?'':'<span class="pl-subs">'+sv(plNumber(p.subscribers)+' شركة',plNumber(p.subscribers)+(p.subscribers===1?' company':' companies'))+'</span>';
 return '<article class="pl-card'+(p.featured?' pl-pop':'')+'"'+(preview?'':' data-plan="'+esc(p.id)+'"')+' aria-label="'+esc(p.name)+'">'+
  (p.featured?'<span class="pl-badge">'+sv('الأكثر طلباً','Most popular')+'</span>':'')+
  '<header class="pl-top"><div><h3>'+esc(p.name||sv('خطة بلا اسم','Untitled plan'))+'</h3>'+(p.description?'<p>'+esc(p.description)+'</p>':'')+'</div>'+subs+'</header>'+
  '<p class="pl-price"><b>'+(price>0?plMoney(price):sv('مجانية','Free'))+'</b>'+(price>0?'<small>'+cur+' / '+sv('شهرياً','month')+'</small>':'')+(year?'<s aria-label="'+sv('بدلاً من','instead of')+' '+plMoney(p.monthly_amount_minor)+'">'+plMoney(p.monthly_amount_minor)+'</s>':'')+'</p>'+
  '<p class="pl-billed">'+(year?sv(plMoney(price*12)+' '+plCurrency(p.currency)+' تُدفع سنوياً',plMoney(price*12)+' '+p.currency+' billed yearly'):price>0?sv('تُدفع شهرياً','Billed monthly'):sv('بلا رسوم','No charge'))+'</p>'+
  '<dl class="pl-limits">'+box(sv('رسائل شهرياً','Messages / month'),p.message_limit)+box(sv('مقاعد','Seats'),p.limits.seats)+box(sv('قنوات','Channels'),p.limits.channels)+box(sv('وكلاء ذكاء','AI agents'),p.limits.max_agents)+'</dl>'+
  (p.features.length?'<p class="pl-fl">'+sv('الميزات المشمولة','Included features')+'</p><ul class="pl-features">'+p.features.map(f=>'<li>'+esc(f)+'</li>').join('')+'</ul>':'')+
  (preview?'':'<div class="pl-acts"><button type="button" class="'+(p.featured?'':'light')+'" data-plan-edit="'+esc(p.id)+'">'+sv('تعديل','Edit')+'</button><button type="button" class="light" data-plan-archive="'+esc(p.id)+'">'+sv('أرشفة','Archive')+'</button></div>')+
 '</article>';
}
const plLimitFields=[['message_limit',sv('رسائل شهرياً','Messages / month'),1000],['seats',sv('مقاعد','Seats'),25],['channels',sv('قنوات','Channels'),10],['max_agents',sv('وكلاء ذكاء','AI agents'),3],['monthly_runs',sv('تشغيلات ذكاء شهرياً','AI runs / month'),500],['api_requests',sv('طلبات API شهرياً','API requests / month'),10000],['meta_accounts',sv('حسابات Meta','Meta accounts'),10],['knowledge_documents',sv('مستندات المعرفة','Knowledge documents'),100]];
function plEditor(p){
 const v=k=>k==='message_limit'?p?.message_limit:p?.limits?.[k];
 const num=(name,label,value,step='1',required=true)=>'<label class="field">'+esc(label)+'<input name="'+name+'" type="number" min="0" step="'+step+'" inputmode="decimal" dir="ltr" value="'+esc(value??'')+'"'+(required?' required':'')+'></label>';
 return '<div class="pl-editor"><div class="pl-edit-fields">'+
  (p?'<p class="pl-sub">'+sv('على النسخة الحالية: '+plNumber(p.subscribers)+' شركة.','On the current version: '+plNumber(p.subscribers)+' companies.')+'</p>':'')+
  '<div class="pl-row">'+field('name',sv('اسم الخطة','Plan name'),'text',p?.name||'')+'<label class="field">'+sv('الوصف القصير','Short description')+'<input name="description" maxlength="160" dir="auto" value="'+esc(p?.description||'')+'"></label></div>'+
  '<div class="pl-row pl-row3">'+select('currency',sv('العملة','Currency'),plCurrencies(p?.currency),p?.currency||'SAR')+
   num('monthly',sv('السعر الشهري','Monthly price'),p?p.monthly_amount_minor/100:'','0.01')+
   num('yearly',sv('السعر السنوي للشهر (اختياري)','Yearly price per month (optional)'),p?.yearly_monthly_minor!=null?p.yearly_monthly_minor/100:'','0.01',false)+'</div>'+
  '<p class="pl-hint" id="pl-saving" aria-live="polite"></p>'+
  '<fieldset class="pl-set"><legend>'+sv('الحدود','Limits')+'</legend><div class="pl-row pl-row3">'+plLimitFields.map(([k,label,d])=>num(k,label,v(k)??d)).join('')+'</div></fieldset>'+
  '<fieldset class="pl-set"><legend>'+sv('الميزات المعروضة','Listed features')+'</legend><ul class="pl-chips" id="pl-chips"></ul><div class="pl-chip-add"><input id="pl-feature" maxlength="80" dir="auto" aria-label="'+sv('ميزة جديدة','New feature')+'" placeholder="'+sv('مثل: حملات واتساب','e.g. WhatsApp campaigns')+'"><button type="button" class="light" id="pl-feature-add">'+sv('إضافة','Add')+'</button></div><input type="hidden" name="features"></fieldset>'+
  '<label class="pl-switch"><span>'+sv('تمييزها كـ«الأكثر طلباً»','Mark as “Most popular”')+'</span><input type="checkbox" role="switch" name="featured"'+(p?.featured?' checked':'')+'></label>'+
  (p?.subscribers?'<p class="pl-warn" role="note">'+sv('الحفظ يُنشئ نسخة جديدة. الشركات الحالية تبقى على نسختها إلى أن تنقلها.','Saving creates a new version. Current companies keep theirs until you move them.')+'</p><label class="pl-switch"><span>'+sv('نقل الشركات الحالية إلى النسخة الجديدة','Move current companies to the new version')+'<small>'+sv('من يتجاوز استهلاكه الحدود الجديدة يبقى على نسخته.','Any company over the new limits keeps its version.')+'</small></span><input type="checkbox" role="switch" name="migrate_subscribers"></label>':'')+
 '</div><aside class="pl-preview" aria-label="'+sv('معاينة كما تراها الشركة','Preview as a company sees it')+'"><p class="pl-fl">'+sv('معاينة كما تراها الشركة','Preview as a company sees it')+'</p><div id="pl-preview"></div></aside></div>';
}
function plRead(form,features){
 const d=Object.fromEntries(new FormData(form)),n=k=>Math.max(0,Math.round(Number(d[k])||0));
 const limits={};for(const [k] of plLimitFields)if(k!=='message_limit')limits[k]=n(k);
 const minor=k=>d[k]===''||d[k]==null?null:Math.max(0,Math.round(Number(d[k])*100));
 return {name:(d.name||'').trim(),description:(d.description||'').trim(),currency:(d.currency||'').trim().toUpperCase(),monthly_amount_minor:minor('monthly')??0,yearly_monthly_minor:minor('yearly'),
  message_limit:n('message_limit'),limits,features:[...features],featured:d.featured==='on',...(d.migrate_subscribers==='on'?{migrate_subscribers:true}:{})};
}
function plOpenEditor(plan){
 modal(plan?sv('تعديل خطة «'+plan.name+'»','Edit plan “'+plan.name+'”'):sv('خطة جديدة','New plan'),plEditor(plan),async(_d,form)=>{
  const body=plRead(form,features);
  if(body.yearly_monthly_minor!=null&&body.yearly_monthly_minor>body.monthly_amount_minor)throw new Error(sv('السعر السنوي للشهر يجب ألا يتجاوز السعر الشهري.','The yearly price per month must not exceed the monthly price.'));
  const r=await send(plan?'/admin/commerce/plans/'+encodeURIComponent(plan.id):'/admin/commerce/plans',plan?'PATCH':'POST',body);
  if(r?.existing_subscriptions==='moved')toast(sv('نُقلت '+plNumber(r.moved)+' شركة'+(r.kept?'، وبقيت '+plNumber(r.kept)+' على نسختها':''),'Moved '+r.moved+(r.kept?', '+r.kept+' kept their version':'')));
 });
 const dialog=document.querySelector('dialog[open]'),form=dialog.querySelector('form');dialog.classList.add('pl-dialog');dialog.addEventListener('close',()=>dialog.classList.remove('pl-dialog'),{once:true});
 const features=[...(plan?.features||[])],chips=form.querySelector('#pl-chips'),input=form.querySelector('#pl-feature');
 const draw=()=>{
  chips.innerHTML=features.map((f,i)=>'<li><span>'+esc(f)+'</span><button type="button" class="icon" data-chip="'+i+'" aria-label="'+esc(sv('حذف '+f,'Remove '+f))+'">'+icon('close')+'</button></li>').join('');
  form.querySelector('[name=features]').value=JSON.stringify(features);
  const preview=plRead(form,features),save=plSaving(preview);
  form.querySelector('#pl-saving').textContent=preview.yearly_monthly_minor==null?'':save>0?sv('خصم سنوي '+plNumber(save)+'%','Yearly saving '+save+'%'):preview.yearly_monthly_minor>preview.monthly_amount_minor?sv('السعر السنوي للشهر أعلى من الشهري.','The yearly price per month is above the monthly price.'):'';
  form.querySelector('#pl-preview').innerHTML=plCard({...preview,limits:{...preview.limits},subscribers:null},save>0,true);
 };
 const add=()=>{const f=input.value.trim();if(!f)return;if(features.length>=12){toast(sv('12 ميزة كحد أقصى','12 features at most'));return}if(!features.includes(f))features.push(f);input.value='';draw();input.focus()};
 form.querySelector('#pl-feature-add').onclick=add;
 input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add()}});
 chips.addEventListener('click',e=>{const b=e.target.closest('[data-chip]');if(!b)return;features.splice(Number(b.dataset.chip),1);draw();input.focus()});
 form.addEventListener('input',draw);form.addEventListener('change',draw);draw();
}
async function commerceView(main){
 const [r,tenants]=await Promise.all([api('/admin/commerce'),api('/admin/tenants')]);
 const active=r.plans.filter(p=>p.active),archived=r.plans.filter(p=>!p.active),best=Math.max(0,...active.map(plSaving));
 const requested=new URLSearchParams(location.search).get('workspace');
 const state={tab:requested?'subs':'plans',yearly:best>0};
 const waiting=r.registrations.filter(x=>x.status!=='approved').length;
 const tabs=[['plans',sv('الخطط','Plans'),active.length],['subs',sv('الاشتراكات','Subscriptions'),r.subscriptions.length],['regs',sv('طلبات التسجيل','Registrations'),waiting]];
 main.innerHTML=heading(sv('الخطط والاشتراكات','Plans and subscriptions'),sv('أنشئ خطط لابيلي، وحدّد حدودها وأسعارها، وتابع من يستخدمها.','Create Labbily plans, set their limits and prices, and see who uses them.'),button('new-plan',sv('+ خطة جديدة','+ New plan')))+
  '<div class="pc-page pl-page"><div class="pc-tabs pl-tabs" role="group" aria-label="'+sv('أقسام الفوترة','Billing sections')+'">'+tabs.map(([k,label,count])=>'<button type="button" data-pl-tab="'+k+'" aria-pressed="'+(k===state.tab)+'"'+(k==='regs'&&count?' class="pc-tab-alert"':'')+'>'+label+' <span class="pc-count">'+plNumber(count)+'</span></button>').join('')+'</div>'+
  '<p class="pl-sandbox" role="note"><span class="pc-pill pc-warn">'+sv('بيئة تجريبية','Sandbox')+'</span>'+sv('الأسعار للعرض والتخطيط فقط؛ لا يتم تحصيل أي مبلغ ولا تصدر فواتير ضريبية.','Prices are for display and planning only; nothing is charged and no tax invoices are issued.')+'</p>'+
  '<section id="pl-plans" data-pl-panel="plans" aria-labelledby="pl-cat-title"><div class="pl-head"><div><h2 id="pl-cat-title">'+sv('كتالوج الخطط','Plan catalogue')+'</h2><p>'+sv('تعديل خطة يُطبَّق على الاشتراكات الجديدة فقط؛ الاشتراكات الحالية تحتفظ بنسختها.','Editing a plan applies to new subscriptions only; current ones keep their version.')+'</p></div>'+
   (best>0?'<div class="pl-period" role="group" aria-label="'+sv('فترة العرض','Billing period')+'"><button type="button" data-period="month" aria-pressed="'+!state.yearly+'">'+sv('شهري','Monthly')+'</button><button type="button" data-period="year" aria-pressed="'+state.yearly+'">'+sv('سنوي','Yearly')+' <span>'+sv('وفّر حتى '+plNumber(best)+'%','Save up to '+best+'%')+'</span></button></div>':'')+'</div>'+
   '<div class="pl-grid" id="pl-grid"></div>'+
   (archived.length?'<div class="pl-archived"><h3>'+sv('خطط مؤرشفة','Archived plans')+' <span class="pc-chip">'+plNumber(archived.length)+'</span></h3><ul>'+archived.map(p=>'<li><div><b>'+esc(p.name)+'</b><span>'+sv('لا تظهر للشركات الجديدة','Hidden from new companies')+(p.subscribers?' · '+sv(plNumber(p.subscribers)+' شركة ما زالت عليها',p.subscribers+' still on it'):'')+'</span></div><button type="button" class="light" data-plan-restore="'+esc(p.id)+'">'+sv('إعادة التفعيل','Restore')+'</button></li>').join('')+'</ul></div>':'')+
  '</section>'+
  '<section id="pl-subs" data-pl-panel="subs" aria-label="'+sv('الاشتراكات','Subscriptions')+'"><div class="pl-head"><div><h2>'+sv('الاشتراكات','Subscriptions')+'</h2><p>'+sv('تحفظ كل شركة نسخة ثابتة من خطتها.','Each company keeps a fixed copy of its plan.')+'</p></div><button type="button" id="assign-plan">'+sv('إسناد خطة لشركة','Assign plan')+'</button></div></section>'+
  '<section id="pl-regs" data-pl-panel="regs" class="pc-card pl-regs" aria-label="'+sv('طلبات التسجيل','Registrations')+'">'+table([sv('الشركة','Company'),sv('الحالة','Status')],r.registrations.map(x=>`<tr><td>${esc(x.name)}<small>${esc(x.email)}</small></td><td>${esc(x.status)}</td></tr>`))+'<p class="pl-hint">'+sv('يتحقق العميل من البريد قبل تفعيل حسابه التجريبي. تابع أخطاء الإرسال في شاشة البريد وطلبات الحذف.','Customers must verify email before trial access activates. Review delivery failures in Email and deletion jobs.')+'</p></section></div>';
 const grid=main.querySelector('#pl-grid');
 const draw=()=>{grid.innerHTML=active.length?active.map(p=>plCard(p,state.yearly)).join(''):'<div class="pc-card pl-empty">'+sv('لا توجد خطط فعّالة. أنشئ أول خطة لتظهر للشركات.','No active plans. Create the first one so companies can choose it.')+'</div>'};
 const show=()=>main.querySelectorAll('[data-pl-panel]').forEach(s=>s.hidden=s.dataset.plPanel!==state.tab);
 draw();show();
 main.querySelectorAll('[data-pl-tab]').forEach(b=>b.onclick=()=>{state.tab=b.dataset.plTab;main.querySelectorAll('[data-pl-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));show()});
 main.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{state.yearly=b.dataset.period==='year';main.querySelectorAll('[data-period]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw()});
 main.querySelector('#new-plan').onclick=()=>plOpenEditor(null);
 grid.addEventListener('click',async e=>{
  const edit=e.target.closest('[data-plan-edit]'),arch=e.target.closest('[data-plan-archive]');
  if(edit)plOpenEditor(active.find(p=>p.id===edit.dataset.planEdit));
  if(arch){const p=active.find(x=>x.id===arch.dataset.planArchive);
   if(!(await confirmDialog({title:sv('أرشفة «'+p.name+'»؟','Archive “'+p.name+'”?'),body:sv('تختفي الخطة عن الشركات الجديدة. '+(p.subscribers?plNumber(p.subscribers)+' شركة تبقى عليها كما هي.':''),'The plan is hidden from new companies. '+(p.subscribers?p.subscribers+' current companies stay on it.':'')),confirm:sv('أرشفة','Archive'),cancel:sv('إلغاء','Cancel')})))return;
   try{await send('/admin/commerce/plans/'+encodeURIComponent(p.id)+'/active','POST',{active:false});toast(sv('أُرشفت الخطة','Plan archived'));await commerceView(main)}catch(err){toast(err.message)}}
 });
 main.querySelectorAll('[data-plan-restore]').forEach(b=>b.onclick=async()=>{try{await send('/admin/commerce/plans/'+encodeURIComponent(b.dataset.planRestore)+'/active','POST',{active:true});toast(sv('أُعيد تفعيل الخطة','Plan restored'));await commerceView(main)}catch(err){toast(err.message)}});
 const details=document.createElement('section');details.className='card';
 details.innerHTML='<h2>'+sv('الاشتراك والفواتير التجريبية حسب الشركة','Workspace subscription and sandbox invoices')+'</h2>'+
  filterBar(sv('الفوترة حسب الشركة','Billing by workspace'),select('billing_workspace',sv('الشركة','Workspace'),[['',sv('اختر شركة','Select a workspace')],...tenants.map(t=>[t.id,t.name])]))+
  '<div id="provider-billing-snapshot"></div>';
 main.querySelector('#pl-subs').append(details);
 const workspace=details.querySelector('[name=billing_workspace]');
 const panel=details.querySelector('#provider-billing-snapshot');
 let billingRequest=0;
 async function showBilling(){
  const version=++billingRequest,tid=workspace.value;
  panel.replaceChildren();
  if(!tid)return;
  panel.append(contentSkeleton('table',sv('جارٍ تحميل الفوترة','Loading billing')));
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

 if(tenants.some(tenant=>tenant.id===requested)){workspace.value=requested;await showBilling()}
 main.querySelector('#assign-plan').onclick=()=>{if(!active.length||!tenants.length){toast(sv('أضف خطة وشركة أولًا','Add a plan and workspace first'));return}modal(sv('إسناد خطة','Assign plan'),select('tenant_id',sv('الشركة','Company'),tenants.map(t=>[t.id,t.name]),workspace.value)+select('plan_id',sv('الخطة','Plan'),active.map(p=>[p.id,p.name]))+select('status',sv('الحالة','Status'),[['trial',sv('تجريبية','Trial')],['paused',sv('موقوفة','Paused')]]),d=>send('/admin/commerce/subscriptions/'+d.tenant_id,'PUT',{plan_id:d.plan_id,status:d.status}))};
}
async function signupPage(){
 const available=await api('/public/plans');
 publicShell(`<section class="section auth-entry"><div><h1>${sv('إنشاء مساحة عمل','Create a workspace')}</h1><p>${sv('اختر خطة، ثم تحقق من بريدك لتسجيل الدخول. الربط الإنتاجي والتحصيل المالي يحتاجان تفعيلًا منفصلًا.','Choose a plan, then verify your email to sign in. Production connections and payments require separate activation.')}</p>${conversationArtwork()}</div><div class="stack">${available.signup_enabled?'':`<p class="notice">${sv('التسجيل الذاتي مغلق حاليًا لدى مقدم الخدمة.','Self-service signup is currently closed by the provider.')}</p>`}<form class="card" id="signup-form">${errorBox}${field('company',sv('الشركة','Company'))}${field('name',sv('الاسم','Name'))}${field('email',sv('البريد الإلكتروني','Email'),'email')}${field('password',sv('كلمة المرور: 16 حرفًا على الأقل','Password: at least 16 characters'),'password')}${select('plan_id',sv('خطة الخدمة','Service plan'),available.plans.map(p=>[p.id,`${p.name} · ${p.limits.seats} ${sv('مستخدم','seats')} · ${p.limits.channels} ${sv('قنوات','channels')}`]))}<label><input type="checkbox" required name="terms">${sv('أوافق على شروط الاستخدام وسياسة الخصوصية','I accept the terms of use and privacy policy')+` (${esc(available.terms_version)})`} <a href="/privacy">${sv('الخصوصية','Privacy')}</a></label><button type="submit" ${available.signup_enabled&&available.plans.length?'':'disabled'}>${sv('إنشاء الحساب وإرسال التحقق','Create account and send verification')}</button><p role="status" id="signup-status"></p><a href="/verify-email">${sv('إعادة إرسال رسالة التحقق','Resend verification')}</a></form></div></section>`);
 document.querySelector('#signup-form [name=password]').minLength=16;
 bindForm(document.querySelector('#signup-form'),async d=>{await send('/auth/register','POST',{company:d.company,name:d.name,email:d.email,password:d.password,plan_id:d.plan_id,terms_version:available.terms_version});document.querySelector('#signup-form').reset();document.querySelector('#signup-status').textContent=sv('إذا كان البريد متاحًا، ستصلك رسالة تحقق. افتح الرابط لإكمال إنشاء شركتك.','If the email is available, a verification email will arrive. Open its link to finish creating your workspace.')});
}
