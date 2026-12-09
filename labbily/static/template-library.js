'use strict';
// Editorial starter templates. Provider approval and synchronized templates are tracked separately.
const industryCatalog=[
 ['education',sv('التعليم','Education'),[
  ['course_registration','تأكيد التسجيل','تم تسجيلك في دورة {{1}}. يبدأ اللقاء الأول بتاريخ {{2}} الساعة {{3}}.'],
  ['class_reminder','تذكير بالمحاضرة','نذكّرك بمحاضرة {{1}} يوم {{2}}. رابط القاعة موجود في ملف التسجيل.'],
  ['training_certificate','شهادة إتمام الدورة','أصبحت شهادة إتمام {{1}} متاحة في حسابك. رقم الشهادة {{2}}.'],
  ['exam_schedule','جدول الاختبار','تقرر اختبار {{1}} يوم {{2}} في القاعة {{3}}.'],
  ['class_rescheduled','تحديث موعد اللقاء','تم تغيير موعد لقاء {{1}} إلى {{2}} بناءً على تحديث الجدول.'],
  ['course_material','مواد المقرر','أضفنا مواد الوحدة {{1}} إلى ملف المقرر {{2}}.'],
  ['fee_receipt','تأكيد سداد الرسوم','استلمنا دفعة {{1}} للتسجيل رقم {{2}}.'],
  ['parent_meeting','تأكيد لقاء ولي الأمر','نؤكد موعد لقاء ولي الأمر مع {{1}} بتاريخ {{2}}.'],
  ['assignment_due','تذكير بتسليم التكليف','موعد تسليم {{1}} ضمن مقرر {{2}} هو {{3}}.'],
  ['waitlist_update','تحديث قائمة الانتظار','أصبح مقعدك في {{1}} متاحًا. راجع التسجيل رقم {{2}} لتأكيد حضورك.'],
  ['upcoming_courses','الدورات القادمة','تبدأ دورة {{1}} بتاريخ {{2}}. تواصل معنا للاطلاع على محاور الدورة.',true],
  ['open_day','الدعوة إلى اليوم المفتوح','ندعوك لحضور اليوم المفتوح في {{1}} يوم {{2}}. يسعدنا استقبال أسئلتك.',true]]],
 ['property',sv('العقارات','Real estate'),[
  ['viewing_confirmation','تأكيد المعاينة','تم حجز موعد معاينة العقار {{1}} يوم {{2}} الساعة {{3}}.'],
  ['property_followup','متابعة طلب عقاري','بخصوص طلبك رقم {{1}}، أصبحت تفاصيل الوحدة {{2}} متاحة للمراجعة.'],
  ['project_launch','إطلاق مشروع','بدأ استقبال الحجوزات لمشروع {{1}} في {{2}}. راسلنا لطلب المخططات.',true]]],
 ['travel',sv('السفر والضيافة','Travel & hospitality'),[
  ['hotel_booking','تأكيد حجز الإقامة','تم تأكيد إقامتك في {{1}} من {{2}} إلى {{3}}. رقم الحجز {{4}}.'],
  ['check_in','تعليمات الوصول','موعد تسجيل الوصول للحجز {{1}} يبدأ من الساعة {{2}}.'],
  ['departure_reminder','تذكير بالمغادرة','موعد رحلة {{1}} بتاريخ {{2}}. ننصح بمراجعة بيانات حجزك قبل التوجه للمطار.'],
  ['transfer_arrival','استقبال المسافر','تم ترتيب الاستقبال للحجز {{1}} عند {{2}} في الساعة {{3}}.'],
  ['booking_change','تعديل حجز','نؤكد التعديل المطلوب للحجز {{1}}. تاريخ الوصول الجديد {{2}}.'],
  ['season_trip','عروض الرحلات الموسمية','اكتشف برنامج {{1}} إلى {{2}} خلال موسم {{3}}. اطلب تفاصيل الباقة.',true]]],
 ['health',sv('الرعاية الصحية','Healthcare'),[
  ['appointment_confirmation','تأكيد الموعد','تم تأكيد موعدك في {{1}} يوم {{2}} الساعة {{3}}.'],
  ['visit_reminder','تذكير بالزيارة','نذكّرك بموعد زيارتك يوم {{1}}. للتعديل يرجى الرد على هذه الرسالة.'],
  ['appointment_change','تغيير الموعد','بناء على طلبك، أصبح موعدك الجديد في {{1}} بتاريخ {{2}}.'],
  ['results_ready','إشعار جاهزية النتائج','نتائج طلبك رقم {{1}} جاهزة للمراجعة عبر بوابة المراجعين.']]],
 ['store',sv('التجارة الإلكترونية','E-commerce'),[
  ['order_confirmed','تأكيد الطلب','تم تأكيد طلبك رقم {{1}}. الموعد المتوقع للتجهيز {{2}}.'],
  ['order_shipped','إشعار الشحن','شُحن طلبك رقم {{1}} مع {{2}}. رقم التتبع {{3}}.'],
  ['order_delivered','تأكيد التسليم','اكتمل تسليم طلبك رقم {{1}} بتاريخ {{2}}.'],
  ['return_received','استلام المرتجع','استلمنا المرتجع المرتبط بالطلب {{1}}. رقم المتابعة {{2}}.'],
  ['payment_receipt','إيصال الدفع','استلمنا مبلغ {{1}} للطلب رقم {{2}}. شكرًا لتسوقك معنا.'],
  ['cart_reminder','تذكير بالسلة','ما زالت منتجاتك في السلة لدى {{1}}. يمكنك العودة لإكمال الطلب.',true]]]
];

// P10.8: one library for the three sources a WhatsApp template can come from: synced from Meta (any status),
// the workspace's drafts, and the starters above. Cards filter by kind, status, category, language, account,
// number of values and stars; pointing at a card previews it, choosing it shows its actions. Nothing here talks to
// Meta except the explicit "Submit for review" and the sync form on the same page.
const libraryKinds=[['all',sv('الكل','All')],['synced',sv('من Meta','From Meta')],['draft',sv('المسودات','Drafts')],['starter',sv('نماذج جاهزة','Starters')]];
const libraryVariableCounts=[['',sv('أي عدد من القيم','Any number of values')],['0',sv('دون قيم','No values')],['1-2',sv('قيمة أو قيمتان','1–2 values')],['3+',sv('3 قيم أو أكثر','3 or more values')]];

async function templateWorkspace(panel,{kind='all',accounts=[],keep=null}={}){
 await loadChunk('template-engine');
 const [synced,drafts,stars,readiness]=await Promise.all([api('/v2/templates'),api('/v2/workspace/template-drafts'),api('/v2/template-favorites').catch(()=>[]),api('/v2/meta/readiness').catch(()=>({}))]);
 if(!panel.isConnected) return;
 const connections=readiness.connections||[], accountNames=new Map(accounts.map(a=>[a.id,a.label]));
 const starred=new Set(stars);
 const items=[
  ...synced.map(t=>({key:'tpl:'+t.id,source:'synced',account:t.account_id,model:normalizeTemplate(t),raw:t})),
  ...drafts.map(d=>({key:'draft:'+d.id,source:'draft',model:normalizeTemplate({...d,status:'DRAFT'}),raw:d})),
  ...industryCatalog.flatMap(([industry,label,list])=>list.map(([name,title,body,marketing])=>({key:'starter:'+name,source:'starter',industry,industryLabel:label,
   model:normalizeTemplate({id:name,name,title,body,category:marketing?'MARKETING':'UTILITY',language:'ar',status:'STARTER',industry}),raw:{name,title,body,category:marketing?'MARKETING':'UTILITY',language:'ar'}})))
 ];
 // A reload (after a save) keeps the filters as they are when its data arrives, not as they were when it started.
 // Industry narrows starters and account narrows synced templates; neither hides the other kinds.
 const s={kind,query:'',status:'',category:'',language:'',account:'',vars:'',industry:'',starred:false,...(keep?{kind:keep.kind,query:keep.query,status:keep.status,category:keep.category,language:keep.language,account:keep.account,vars:keep.vars,industry:keep.industry,starred:keep.starred}:{}),chosen:null,peek:null};
 const focused=panel.contains(document.activeElement)?document.activeElement:null;
 const refocus=focused?.dataset?.kind?'[data-kind="'+focused.dataset.kind+'"]':focused?.dataset?.f?'[data-f="'+focused.dataset.f+'"]':focused?.hasAttribute?.('data-starred')?'[data-starred]':null;
 const opts=(name,label,list)=>'<label class="tpl-filter"><span class="visually-hidden">'+label+'</span><select data-f="'+name+'" aria-label="'+label+'">'+list.map(([v,l])=>'<option value="'+esc(v)+'"'+(s[name]===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
 const statuses=[...new Set(items.map(i=>i.model.status))];
 const languages=[...new Set(items.map(i=>i.model.language).filter(Boolean))].sort();
 panel.innerHTML='<div class="tpl-workspace"><div class="tpl-toolbar"><div class="tpl-toolbar-row">'
  +'<input type="search" class="tpl-search" data-f="query" value="'+esc(s.query)+'" aria-label="'+sv('ابحث بالاسم أو النص','Search by name or text')+'" placeholder="'+sv('ابحث بالاسم أو النص','Search by name or text')+'">'
  +'<div class="tpl-kinds" role="group" aria-label="'+sv('المصدر','Source')+'">'+libraryKinds.map(([k,l])=>'<button type="button" class="tpl-chip" data-kind="'+k+'" aria-pressed="'+(s.kind===k)+'">'+esc(l)+' <small>'+(k==='all'?items.length:items.filter(i=>i.source===k).length)+'</small></button>').join('')
  +'<button type="button" class="tpl-chip" data-starred aria-pressed="'+s.starred+'">'+icon('star')+sv('المميزة بنجمة','Starred')+'</button></div></div>'
  +'<div class="tpl-filter-row">'+opts('status',sv('الحالة','Status'),[['',sv('كل الحالات','All statuses')],...statuses.map(x=>[x,templateStatusNames[x]||x])])
  +opts('category',sv('الفئة','Category'),[['',sv('كل الفئات','All categories')],['UTILITY',sv('خدمي','Utility')],['MARKETING',sv('تسويقي','Marketing')],['AUTHENTICATION',sv('تحقق','Authentication')]])
  +(languages.length>1?opts('language',sv('اللغة','Language'),[['',sv('كل اللغات','All languages')],...languages.map(l=>[l,l])]):'')
  +opts('vars',sv('عدد القيم','Values'),libraryVariableCounts)
  +(accountNames.size>1?opts('account',sv('الحساب','Account'),[['',sv('كل الحسابات','All accounts')],...accountNames]):'')
  +opts('industry',sv('النشاط','Industry'),[['',sv('كل الأنشطة','All industries')],...industryCatalog.map(([id,label])=>[id,label])])
  +'<button type="button" class="outline small tpl-clear" data-clear hidden>'+icon('close')+sv('مسح التصفية','Clear filters')+'</button>'
  +'</div></div><p class="tpl-count" role="status" aria-live="polite"></p>'
  +'<div class="tpl-lib-body"><ul class="tpl-cards" aria-label="'+sv('القوالب','Templates')+'"></ul>'
  +'<aside class="tpl-stage tpl-lib-stage" aria-labelledby="tpl-lib-stage-title"><h3 id="tpl-lib-stage-title" class="tpl-col-title">'+sv('المعاينة','Preview')+'</h3><div class="tpl-phone"></div><div class="tpl-actions"></div></aside></div></div>';
 const root=panel.querySelector('.tpl-workspace'), clearButton=root.querySelector('[data-clear]'), cards=root.querySelector('.tpl-cards'), phone=root.querySelector('.tpl-phone'), actions=root.querySelector('.tpl-actions'), count=root.querySelector('.tpl-count');
 const varsMatch=n=>!s.vars||(s.vars==='0'?n===0:s.vars==='1-2'?n>=1&&n<=2:n>=3);
 const visible=()=>{const q=s.query.trim().toLowerCase();return items.filter(i=>(s.kind==='all'||i.source===s.kind)&&(!s.starred||starred.has(i.key))&&(!s.status||i.model.status===s.status)
  &&(!s.category||i.model.category===s.category)&&(!s.language||i.model.language===s.language)&&(!s.account||i.source!=='synced'||i.account===s.account)&&varsMatch(i.model.variables.length)
  &&(!s.industry||i.source!=='starter'||i.industry===s.industry)&&(!q||[i.model.name,i.model.title,i.model.body,i.model.header?.text||'',i.model.footer].join(' ').toLowerCase().includes(q)))};
 const filtered=()=>Boolean(s.query.trim()||s.status||s.category||s.language||s.account||s.vars||s.industry||s.starred||s.kind!=='all');
 const categoryNames={UTILITY:sv('خدمي','Utility'),MARKETING:sv('تسويقي','Marketing'),AUTHENTICATION:sv('تحقق','Authentication')};
 // One action per source, the same one the preview panel offers first.
 const cardAction=i=>i.source==='starter'?['use',sv('استخدمه كمسودة','Use as a draft')]:i.source==='draft'?['edit',sv('تعديل المسودة','Edit draft')]:['copy',sv('نسخه إلى مسودة','Copy into a draft')];
 const glyphs=m=>[...new Set(m.buttons.map(b=>b.type))].map(t=>icon(t==='URL'?'link-out':t==='PHONE_NUMBER'?'phone':'undo')).join('');
 const paintCards=()=>{
  const list=visible();
  cards.innerHTML=list.map(i=>{const m=i.model,star=starred.has(i.key),title=m.title||m.name,act=cardAction(i);
   return '<li class="tpl-card" data-source="'+i.source+'"><button type="button" class="tpl-card-main" data-key="'+esc(i.key)+'" aria-pressed="'+(s.chosen===i)+'">'
    +'<span class="tpl-card-top">'+uiBadge(templateStatusNames[m.status]||m.status,m.status.toLowerCase())+(i.industryLabel?'<small>'+esc(i.industryLabel)+'</small>':i.account&&accountNames.size>1?'<small>'+esc(accountNames.get(i.account)||'')+'</small>':'')+'</span>'
    +'<b class="tpl-card-title" dir="auto">'+esc(title)+'</b><bdi class="tpl-card-name" dir="ltr">'+esc(m.name)+'</bdi></button>'
    +'<button type="button" class="tpl-star" data-star="'+esc(i.key)+'" aria-pressed="'+star+'" aria-label="'+esc((star?sv('إزالة النجمة عن ','Unstar '):sv('تمييز بنجمة ','Star '))+title)+'">'+icon('star')+'</button>'
    // The inline preview shows the message as the customer sees it, variables highlighted; the panel keeps the full view.
    +'<div class="tpl-card-preview" data-for="'+esc(i.key)+'">'+templatePreview(m,{})+'</div>'
    +'<div class="tpl-card-foot"><span class="tpl-meta"><bdi dir="ltr">'+esc(m.language.toUpperCase())+'</bdi>'+(m.category?' · '+esc(categoryNames[m.category]||m.category):'')
    +' · '+(m.variables.length?sv(`${m.variables.length} قيم`,`${m.variables.length} values`):sv('دون قيم','No values'))+(m.buttons.length?' · '+glyphs(m):'')+'</span>'
    +'<button type="button" class="outline small tpl-card-act" data-card-act="'+act[0]+'" data-for="'+esc(i.key)+'" aria-label="'+esc(act[1]+': '+title)+'">'+esc(act[1])+'</button></div></li>'}).join('')
   ||'<li class="tpl-none">'+sv('لا توجد قوالب مطابقة. غيّر البحث أو التصفية.','No matching templates. Change the search or filter.')+'</li>';
  clearButton.hidden=!filtered();
  count.textContent=sv(`${list.length} من ${items.length} قالبًا`,`${list.length} of ${items.length} templates`);
 };
 const paintStage=()=>{
  const i=s.peek||s.chosen;
  phone.dataset.peek=s.peek&&s.peek!==s.chosen?'true':'false';
  phone.innerHTML=i?templatePreview(i.model,sampleValues(i.model)):'<p class="tpl-none">'+sv('مرّر المؤشر على قالب أو اختره لترى شكله لدى العميل. القيم المعروضة أمثلة.','Point at or choose a template to see it as the customer will. The values shown are examples.')+'</p>';
  const c=s.chosen;
  // Peeking only changes the preview: rebuilding the actions while a button is being pressed would swallow its click.
  if(actions.dataset.for===(c?.key||''))return;
  actions.dataset.for=c?.key||'';
  actions.innerHTML=!c?'':(c.source==='starter'?'<button type="button" data-act="use">'+sv('استخدمه كمسودة','Use as a draft')+'</button>'
   :c.source==='draft'?'<button type="button" data-act="edit">'+sv('تعديل المسودة','Edit draft')+'</button>'+(connections.length?'<button type="button" class="outline" data-act="review">'+sv('إرسال لمراجعة Meta','Submit for Meta review')+'</button>':'<p class="tpl-hint">'+sv('اربط واتساب للأعمال لإرسال المسودة للمراجعة.','Connect WhatsApp Business to submit the draft for review.')+'</p>')
   :'<button type="button" class="outline" data-act="copy">'+sv('نسخه إلى مسودة','Copy into a draft')+'</button>')
   +'<p class="tpl-hint">'+(c.source==='synced'?sv('القوالب المتزامنة تُعدّل في Meta. النسخة مسودة جديدة باسم مختلف.','Synced templates are edited in Meta. A copy is a new draft with a different name.')+' '+sv('آخر مزامنة: ','Last sync: ')+epoch(c.raw.checked_at):sv('القيم في المعاينة أمثلة، لا بيانات عملاء.','Values in the preview are examples, not customer data.'))+'</p>';
 };
 const reload=()=>templateWorkspace(panel,{kind:s.kind,accounts,keep:s});
 root.querySelector('.tpl-toolbar').addEventListener('input',e=>{const f=e.target.dataset.f;if(!f)return;s[f]=e.target.value;paintCards()});
 root.querySelector('.tpl-toolbar').addEventListener('change',e=>{const f=e.target.dataset.f;if(!f)return;s[f]=e.target.value;paintCards()});
 root.querySelector('.tpl-kinds').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-starred')){s.starred=!s.starred;b.setAttribute('aria-pressed',String(s.starred))}
  else{s.kind=b.dataset.kind;root.querySelectorAll('[data-kind]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))}
  paintCards();
 });
 clearButton.addEventListener('click',()=>{
  Object.assign(s,{kind:'all',query:'',status:'',category:'',language:'',account:'',vars:'',industry:'',starred:false});
  root.querySelectorAll('.tpl-toolbar [data-f]').forEach(el=>{el.value=''});
  root.querySelectorAll('[data-kind]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.kind==='all')));
  root.querySelector('[data-starred]').setAttribute('aria-pressed','false');
  paintCards();root.querySelector('.tpl-search').focus();
 });
 cards.addEventListener('click',async e=>{
  const act=e.target.closest('[data-card-act]');
  if(act){const item=items.find(i=>i.key===act.dataset.for);if(item){s.chosen=item;s.peek=null;paintStage();run(act.dataset.cardAct,item)}return}
  const main=e.target.closest('.tpl-card-main')||e.target.closest('.tpl-card-preview')&&cards.querySelector('.tpl-card-main[data-key="'+CSS.escape(e.target.closest('.tpl-card-preview').dataset.for)+'"]'), star=e.target.closest('.tpl-star');
  if(main){s.chosen=items.find(i=>i.key===main.dataset.key);s.peek=null;paintCards();paintStage();cards.querySelector('[data-key="'+CSS.escape(s.chosen.key)+'"]')?.focus();
   if(matchMedia('(max-width:720px)').matches) root.querySelector('.tpl-lib-stage').scrollIntoView({block:'start',behavior:reducedMotion()?'auto':'smooth'});return}
  if(!star)return;
  const key=star.dataset.star,on=!starred.has(key);star.disabled=true;
  try{await send('/v2/template-favorites/'+encodeURIComponent(key),on?'PUT':'DELETE',{});on?starred.add(key):starred.delete(key)}
  catch(err){toast(serviceError(err))}
  finally{if(panel.isConnected){paintCards();cards.querySelector('[data-star="'+CSS.escape(key)+'"]')?.focus()}}
 });
 const peek=t=>{const b=t?.closest?.('.tpl-card-main');s.peek=b?items.find(i=>i.key===b.dataset.key):null;paintStage()};
 onPointedAt(cards,peek);
 cards.addEventListener('focusin',e=>peek(e.target));
 cards.addEventListener('pointerleave',()=>{if(!cards.contains(document.activeElement))peek(null)});
 cards.addEventListener('focusout',e=>{if(!cards.contains(e.relatedTarget))peek(null)});
 const run=(act,c)=>{
  if(act==='use') openDraftEditor({...c.raw,header:'',footer:'',buttons:[]},{onSaved:reload});
  if(act==='copy') openDraftEditor({name:(c.model.name+'_copy').slice(0,80),language:['ar','en'].includes(c.model.language)?c.model.language:'ar',category:['UTILITY','MARKETING'].includes(c.model.category)?c.model.category:'UTILITY',
   body:c.model.body,header:c.model.header?.format==='TEXT'?c.model.header.text:'',footer:c.model.footer,buttons:c.model.buttons},{onSaved:reload});
  if(act==='edit') openDraftEditor({...c.raw,header:c.model.header?.text||'',footer:c.model.footer,buttons:c.model.buttons},{existing:true,onSaved:reload});
  if(act==='review') openReview(c,connections);
 };
 actions.addEventListener('click',e=>{const act=e.target.closest('[data-act]')?.dataset.act;if(act&&s.chosen)run(act,s.chosen)});
 paintCards();paintStage();
 if(refocus) root.querySelector(refocus)?.focus();
}
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

// The draft editor: header text, body, footer and buttons with the live preview and Meta's rules as you type.
function openDraftEditor(t,{existing=false,onSaved}={}){
 const m={name:t.name||'',language:t.language||'ar',category:t.category||'UTILITY',header:t.header||'',body:t.body||'',footer:t.footer||'',buttons:(t.buttons||[]).map(b=>({type:b.type,text:b.text||'',url:b.url||'',phone:b.phone||''}))};
 const L=templateLimits;
 const model=()=>normalizeTemplate({name:m.name,language:m.language,category:m.category,status:'DRAFT',body:m.body,components:[...(m.header?[{type:'HEADER',format:'TEXT',text:m.header}]:[]),...(m.footer?[{type:'FOOTER',text:m.footer}]:[]),...(m.buttons.length?[{type:'BUTTONS',buttons:m.buttons.map(b=>({type:b.type,text:b.text,url:b.url,phone_number:b.phone}))}]:[])]});
 const fieldsMarkup=()=>(existing?'<p class="tpl-hint"><bdi dir="ltr">'+esc(m.name)+'</bdi> · '+esc(m.language)+' — '+sv('الاسم واللغة ثابتان بعد الإنشاء.','The name and language are fixed once created.')+'</p>'
  :'<div class="field"><label for="tpl-d-name">'+sv('المعرّف (حروف إنجليزية صغيرة وأرقام وشرطة سفلية)','Identifier (lowercase letters, digits, underscores)')+'</label><input id="tpl-d-name" data-d="name" dir="ltr" required pattern="[a-z][a-z0-9_]{0,79}" maxlength="80" value="'+esc(m.name)+'" autocomplete="off"></div>'
   +'<div class="field"><label for="tpl-d-language">'+sv('اللغة','Language')+'</label><select id="tpl-d-language" data-d="language"><option value="ar"'+(m.language==='ar'?' selected':'')+'>العربية</option><option value="en"'+(m.language==='en'?' selected':'')+'>English</option></select></div>')
  +'<div class="field"><label for="tpl-d-category">'+sv('الفئة','Category')+'</label><select id="tpl-d-category" data-d="category"><option value="UTILITY"'+(m.category==='UTILITY'?' selected':'')+'>'+sv('خدمي','Utility')+'</option><option value="MARKETING"'+(m.category==='MARKETING'?' selected':'')+'>'+sv('تسويقي','Marketing')+'</option></select></div>'
  +'<div class="field"><label for="tpl-d-header">'+sv('العنوان (اختياري، متغير واحد على الأكثر)','Header (optional, one variable at most)')+'</label><input id="tpl-d-header" data-d="header" dir="auto" maxlength="'+L.header_text+'" value="'+esc(m.header)+'" autocomplete="off"></div>'
  +'<div class="field"><label for="tpl-d-body">'+sv('نص الرسالة','Message')+'</label><textarea id="tpl-d-body" data-d="body" dir="auto" rows="6" required maxlength="'+L.body+'">'+esc(m.body)+'</textarea>'
  +'<span class="tpl-sources" role="group" aria-label="'+sv('إدراج متغير','Insert a variable')+'">'+contactFields.map(([key,label])=>'<button type="button" class="tpl-source" data-insert="'+key+'">'+esc(label)+'</button>').join('')
  +'<button type="button" class="tpl-source" data-insert="#">'+sv('متغير مرقّم','Numbered variable')+'</button></span>'
  +'<small class="tpl-hint">'+sv('استخدم {{1}} {{2}} أو أسماء مثل {{customer_name}}، لا الاثنين معًا. الحقول المسماة تُملأ تلقائيًا من المحادثة.','Use {{1}} {{2}} or names like {{customer_name}}, not both. Named fields fill in from the conversation.')+'</small></div>'
  +'<div class="field"><label for="tpl-d-footer">'+sv('التذييل (اختياري، دون متغيرات)','Footer (optional, no variables)')+'</label><input id="tpl-d-footer" data-d="footer" dir="auto" maxlength="'+L.footer+'" value="'+esc(m.footer)+'" autocomplete="off"></div>'
  +'<fieldset class="tpl-group"><legend>'+sv('الأزرار (حتى 10)','Buttons (up to 10)')+'</legend>'+m.buttons.map((b,i)=>'<div class="tpl-button-row">'
   +'<select data-b="'+i+'.type" aria-label="'+sv(`نوع الزر ${i+1}`,`Button ${i+1} type`)+'"><option value="QUICK_REPLY"'+(b.type==='QUICK_REPLY'?' selected':'')+'>'+sv('رد سريع','Quick reply')+'</option><option value="URL"'+(b.type==='URL'?' selected':'')+'>'+sv('رابط','Link')+'</option><option value="PHONE_NUMBER"'+(b.type==='PHONE_NUMBER'?' selected':'')+'>'+sv('اتصال','Call')+'</option></select>'
   +'<input data-b="'+i+'.text" dir="auto" maxlength="'+L.button_text+'" value="'+esc(b.text)+'" aria-label="'+sv(`نص الزر ${i+1}`,`Button ${i+1} text`)+'" placeholder="'+sv('نص الزر','Button text')+'">'
   +(b.type==='URL'?'<input data-b="'+i+'.url" dir="ltr" maxlength="'+L.url+'" value="'+esc(b.url)+'" aria-label="'+sv(`رابط الزر ${i+1}`,`Button ${i+1} link`)+'" placeholder="https://example.com/{{1}}">'
    :b.type==='PHONE_NUMBER'?'<input data-b="'+i+'.phone" dir="ltr" maxlength="'+L.phone+'" value="'+esc(b.phone)+'" aria-label="'+sv(`رقم الزر ${i+1}`,`Button ${i+1} number`)+'" placeholder="+9665…">':'<span></span>')
   +'<button type="button" class="ws-icon-button tpl-remove" data-drop="'+i+'" aria-label="'+sv(`حذف الزر ${i+1}`,`Remove button ${i+1}`)+'">'+icon('close')+'</button></div>').join('')
  +(m.buttons.length<L.buttons?'<button type="button" class="outline small" data-add-button>'+icon('plus')+sv('إضافة زر','Add button')+'</button>':'')+'</fieldset>';
 const drawer=openDrawer({title:existing?sv('تعديل مسودة القالب','Edit template draft'):sv('مسودة قالب جديدة','New template draft'),size:'full',submitLabel:sv('حفظ المسودة','Save draft'),
  body:'<div class="tpl-draft"><div class="tpl-draft-fields">'+fieldsMarkup()+'</div><section class="tpl-stage" aria-labelledby="tpl-d-stage"><h3 id="tpl-d-stage" class="tpl-col-title">'+sv('المعاينة','Preview')+'</h3><div class="tpl-phone"></div><ul class="tpl-problems" aria-label="'+sv('ما سترفضه Meta','What Meta would reject')+'"></ul></section></div>',
  onSubmit:async()=>{
   const errors=validateTemplate(model(),{},{structureOnly:true});
   if(errors.length) throw new Error(errors[0].text);
   const data={name:m.name,language:m.language,category:m.category,body:m.body,header:m.header,footer:m.footer,buttons:m.buttons.map(b=>({type:b.type,text:b.text,...(b.type==='URL'?{url:b.url}:{}),...(b.type==='PHONE_NUMBER'?{phone:b.phone}:{})}))};
   try{await send('/v2/workspace/template-drafts'+(existing?'/'+t.id:''),existing?'PUT':'POST',data)}catch(e){e.message=serviceError(e);throw e}
   toast(sv('حُفظت المسودة','Draft saved'));onSaved?.();
  }});
 const box=drawer.querySelector('.tpl-draft-fields'), phone=drawer.querySelector('.tpl-phone'), problems=drawer.querySelector('.tpl-problems');
 const paint=()=>{const x=model();phone.innerHTML=templatePreview(x,sampleValues(x));problems.innerHTML=validateTemplate(x,{},{structureOnly:true}).map(e=>'<li>'+esc(e.text)+'</li>').join('')};
 const repaint=focus=>{box.innerHTML=fieldsMarkup();enhanceWithin(box);paint();box.querySelector(focus)?.focus()};
 box.addEventListener('input',e=>{const d=e.target.dataset.d,b=e.target.dataset.b;if(d)m[d]=e.target.value;if(b){const [i,k]=b.split('.');m.buttons[+i][k]=e.target.value}paint()});
 box.addEventListener('change',e=>{const b=e.target.dataset.b;if(b?.endsWith('.type')){m.buttons[+b.split('.')[0]].type=e.target.value;repaint('[data-b="'+b+'"]')}else if(e.target.dataset.d){m[e.target.dataset.d]=e.target.value;paint()}});
 box.addEventListener('click',e=>{
  const ins=e.target.closest('[data-insert]'), drop=e.target.closest('[data-drop]');
  if(ins){const area=box.querySelector('[data-d=body]'), used=variablesIn(m.body);
   const token=ins.dataset.insert==='#'?'{{'+((used.format==='positional'?used.names.length:0)+1)+'}}':'{{'+ins.dataset.insert+'}}';
   const at=area.selectionStart??area.value.length;area.setRangeText(token,at,area.selectionEnd??at,'end');m.body=area.value;area.focus();paint();return}
  if(drop){m.buttons.splice(+drop.dataset.drop,1);repaint('[data-add-button]');return}
  if(e.target.closest('[data-add-button]')){m.buttons.push({type:'QUICK_REPLY',text:'',url:'',phone:''});repaint('[data-b="'+(m.buttons.length-1)+'.text"]')}
 });
 paint();
}

// Submitting a draft for Meta review needs one realistic example per variable (Meta's review reads them).
function openReview(item,connections){
 const m=item.model, named=variablesIn(m.body).format==='named';
 const vars=m.variables.filter(v=>v.section==='body'), header=m.variables.find(v=>v.section==='header'), url=m.variables.find(v=>v.section==='button');
 const input=(name,label)=>'<div class="field"><label for="tpl-r-'+name+'">'+label+'</label><input id="tpl-r-'+name+'" name="'+name+'" dir="auto" required maxlength="'+templateLimits.parameter+'" autocomplete="off"></div>';
 const drawer=openDrawer({title:sv('إرسال القالب لمراجعة Meta','Submit the template for Meta review'),subtitle:m.name,size:'lg',submitLabel:sv('إرسال للمراجعة','Submit for review'),
  body:'<div class="field"><label for="tpl-r-account">'+sv('حساب واتساب','WhatsApp account')+'</label><select id="tpl-r-account" name="account_id">'+connections.map(c=>'<option value="'+esc(c.account_id)+'">'+esc(c.label)+'</option>').join('')+'</select></div>'
   +'<p class="tpl-hint">'+sv('اكتب مثالًا واقعيًا لكل متغير. تقرأ Meta الأمثلة عند المراجعة، ولا تُرسل لأي عميل.','Write a realistic example for each variable. Meta reads the examples during review; no customer receives them.')+'</p>'
   +vars.map(v=>input('ex-'+v.index,variableLabel(v))).join('')+(header?input('header_example',variableLabel(header)):'')+(url?input('url_example',variableLabel(url)):'')
   +'<div class="tpl-phone"></div>',
  onSubmit:async d=>{
   const examples=named?Object.fromEntries(vars.map(v=>[v.index,d['ex-'+v.index]])):vars.map(v=>d['ex-'+v.index]);
   try{const out=await send('/v2/workspace/template-drafts/'+item.raw.id+'/submit','POST',{account_id:d.account_id,examples,header_example:d.header_example||'',url_example:d.url_example||''});
    toast(sv('أُرسل القالب للمراجعة · ','Submitted for review · ')+(templateStatusNames[out.status]||out.status))}
   catch(e){e.message=serviceError(e);throw e}
  }});
 const phone=drawer.querySelector('.tpl-phone');
 const paint=()=>{const f=new FormData(drawer.querySelector('form')),values={};
  vars.forEach(v=>values[v.key]=f.get('ex-'+v.index)||'');if(header)values[header.key]=f.get('header_example')||'';if(url)values[url.key]=f.get('url_example')||'';
  phone.innerHTML=templatePreview(m,values)};
 drawer.addEventListener('input',paint);paint();
}
