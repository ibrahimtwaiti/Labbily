'use strict';
flowTemplates.push(
 [sv('تنظيم جهة اتصال جديدة','Classify a new contact'),'contact_created',[{action:'condition',field:'source',value:'manual',otherwise:3},{action:'tag',value:'new-lead'}]],
 [sv('متابعة عميل مهتم','Follow up an interested customer'),'manual',[{action:'stage',value:'interested'},{action:'assign',value:'sales'}]],
 [sv('توجيه الطلب العاجل','Route urgent requests'),'opened',[{action:'condition',field:'priority',value:'urgent',otherwise:3},{action:'assign',value:'support'}]]
);
async function workflowDirectory(main){
 const flows=await api('/v2/workflows');
 setWideWorkspace(false);
 // P8g: a header with the count and one primary action, a toolbar, then one card per workflow.
 main.innerHTML='<div class="flows-page"><header class="page-heading flows-head"><div><h1>'+sv('سير العمل','Workflows')+' <span class="flows-count">'+flows.length+'</span></h1><p>'+sv('أتمت الردود والتوزيع والمتابعة، وانشر كل إصدار بعد اختباره.','Automate replies, routing and follow-ups, and publish each version after a test run.')+'</p></div><div class="actions">'+
  '<button type="button" class="light" id="import-graph">'+icon('file-text')+sv('استيراد','Import')+'</button><button type="button" class="light" id="flow-templates">'+icon('book-open')+sv('قوالب جاهزة','Templates')+'</button><button type="button" class="light" id="new-flow">'+icon('queue')+sv('مسار خطي','Linear workflow')+'</button><button type="button" id="new-graph">'+icon('plus')+sv('سير عمل جديد','New workflow')+'</button></div></header>'+
  '<div class="flows-toolbar"><label class="flows-search control-search">'+icon('search')+'<input type="search" id="flow-search" placeholder="'+sv('ابحث عن سير عمل…','Search workflows…')+'" aria-label="'+sv('بحث','Search')+'"></label>'+
  '<div class="flows-filter" role="group" aria-label="'+sv('الحالة','Status')+'">'+[['',sv('الكل','All')],['active',sv('نشط','Active')],['draft',aw('draft')]].map(([k,l])=>'<button type="button" data-state="'+k+'" aria-pressed="'+(k==='')+'">'+l+'</button>').join('')+'</div>'+
  '<select name="active" hidden aria-hidden="true" tabindex="-1"><option value="">'+sv('الكل','All')+'</option><option value="active">'+sv('نشط','Active')+'</option><option value="draft">'+aw('draft')+'</option></select></div><section id="flow-list" class="flows-grid"></section></div>';
 if(me.role==="admin"&&["localhost","127.0.0.1","[::1]"].includes(location.hostname)){
   const review=document.createElement("button");
   review.type="button";review.className="outline";review.id="smart-followups";
   review.textContent=sv("المتابعات الذكية","Smart follow-ups");
   review.onclick=studioActions(main,()=>followupView(main));
   main.querySelector(".flows-toolbar").before(review);
 }
 const open=(id=null,preset=null)=>workflowsView(main,id,preset);
 main.querySelector('#new-flow').onclick=studioActions(main,()=>open());
 // Graph workflows start from a Labbily template or an exported file; both create a new draft only.
 const graphTemplates={blank:sv('فارغ (تشغيل يدوي)','Blank (manual start)'),welcome:sv('ترحيب','Welcome'),round_robin:sv('توزيع على الفريق','Round robin to a team'),follow_up:sv('متابعة بانتظار الرد','Follow-up with reply wait'),lead_routing:sv('توجيه العملاء الجدد','Lead routing'),booking_handoff:sv('حجز ثم تحويل لموظف','Booking then handoff')};
 const createGraph=async body=>{const r=await send('/v2/workflow-imports','POST',body);await graphWorkflowView(main,r.id)};
 main.querySelector('#new-graph').onclick=()=>openFormDialog(dialog,sv('مسار متفرع جديد','New graph workflow'),field('name',sv('اسم سير العمل','Workflow name'))+select('template',sv('ابدأ من','Start from'),Object.entries(graphTemplates)),async d=>{
  dialog.close();
  if(d.template==='blank'){const r=await send('/v2/workflows/graph','POST',{name:d.name,graph:{schema_version:2,nodes:[{id:'start',type:'manual_trigger',config:{},position:{x:40,y:80}}],edges:[]}});await graphWorkflowView(main,r.id);return}
  await createGraph({name:d.name,template:d.template});
 });
 main.querySelector('#import-graph').onclick=()=>openFormDialog(dialog,sv('استيراد سير عمل','Import a workflow'),field('name',sv('اسم سير العمل','Workflow name'))+'<label class="field full">'+sv('ملف Labbily بصيغة JSON','Labbily JSON file')+'<input type="file" name="file" accept="application/json,.json" required></label>',async(d,f)=>{
  const file=f.elements.file.files[0];if(!file||file.size>200000)throw new Error(sv('اختر ملفًا أصغر من 200 كيلوبايت','Choose a file under 200 KB'));
  let document;try{document=JSON.parse(await file.text())}catch{throw new Error(sv('الملف ليس JSON صالحًا','The file is not valid JSON'))}
  dialog.close();await createGraph({name:d.name,document});
 });
 main.querySelector('#flow-templates').onclick=()=>{
  dialog.innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+sv('قوالب الأتمتة','Automation templates')+'</h2>'+studioButton('templates-close',sv('إغلاق','Close'))+'</div><div class="catalog-grid">'+flowTemplates.map(([name,trigger,steps],i)=>'<article class="catalog-card"><span class="tile-icon '+['blue','violet','mint'][i%3]+'">'+icon('workflow')+'</span><h3>'+name+'</h3><small>'+flowTriggers[trigger]+'</small><p>'+steps.map(s=>flowActions[s.action]).join(' · ')+'</p><button class="light" data-template="'+i+'">'+sv('استخدام القالب','Use template')+'</button></article>').join('')+'</div>';
  dialog.classList.add('template-dialog');
  dialog.addEventListener('close',()=>dialog.classList.remove('template-dialog'),{once:true});
  dialog.querySelector('#templates-close').onclick=()=>dialog.close();
  dialog.querySelectorAll('[data-template]').forEach(b=>b.onclick=studioActions(main,async()=>{dialog.close();await open(null,Number(b.dataset.template))}));
  dialog.showModal();
 };
 function draw(){
  const q=main.querySelector('#flow-search').value.trim().toLowerCase(),state=main.querySelector('[name=active]').value;
  const filtered=flows.filter(f=>f.name.toLowerCase().includes(q)&&(!state||state===(f.active_trigger?'active':'draft')));
  const list=main.querySelector('#flow-list');
  list.innerHTML=filtered.map(f=>{
   const active=Boolean(f.active_trigger),graph=f.format==='graph';
   return '<article class="flow-card"><span class="flow-card-icon" data-graph="'+(graph?'1':'0')+'" aria-hidden="true">'+icon(graph?'workflow':'queue')+'</span><div class="flow-card-text"><h2 title="'+esc(f.name)+'"><bdi>'+esc(f.name)+'</bdi></h2><p>'+esc(graph?sv('مسار متفرع','Graph workflow'):(flowTriggers[f.trigger_type]||sv('مسار خطي','Linear workflow')))+'</p></div>'+
    '<span class="flow-pill" data-active="'+(active?'1':'0')+'">'+(active?sv('نشط','Active'):aw('draft'))+'</span><footer class="flow-card-foot"><dl><div><dt>'+sv('المراجعة','Revision')+'</dt><dd>'+f.revision+'</dd></div></dl>'+
    '<div class="flow-card-actions"><button type="button" class="light" data-copy="'+esc(f.id)+'" aria-label="'+esc(sv('إنشاء نسخة من ','Duplicate ')+f.name)+'">'+sv('إنشاء نسخة','Duplicate')+'</button>'+
    '<button type="button" data-flow="'+esc(f.id)+'">'+sv('فتح المحرر','Open editor')+'</button></div></footer></article>';
  }).join('');
  if(!filtered.length)list.innerHTML=empty(flows.length?sv('لا توجد نتائج مطابقة','No matching workflows'):sv('لم تنشئ أي سير عمل بعد','Create your first workflow'),sv('ابدأ بقالب أو أنشئ مسارًا مخصصًا.','Start from a template or build a custom workflow.'),flows.length?'search':'flow');
  list.querySelectorAll('[data-flow]').forEach(b=>b.onclick=studioActions(main,()=>open(b.dataset.flow)));
  list.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{const f=flows.find(x=>x.id===b.dataset.copy);
   duplicateDialog(dialog,f.name,async name=>{const r=await send('/v2/workflows/'+f.id+'/duplicate','POST',{name});await (r.format==='graph'?graphWorkflowView(main,r.id):open(r.id))})});
 }
 main.querySelector('#flow-search').oninput=draw;main.querySelector('[name=active]').onchange=draw;
 main.querySelectorAll('[data-state]').forEach(b=>b.onclick=()=>{main.querySelector('[name=active]').value=b.dataset.state;main.querySelectorAll('[data-state]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw()});
 draw();
}

function followupReason(code){
 const t=sv;
 return ({
   ELIGIBLE:t('مؤهلة في المحاكاة فقط','Eligible in simulation only'),
   DISABLED:t('المتابعات متوقفة لهذه المساحة.','Follow-ups are disabled for this workspace.'),
   X_MANUAL_ONLY:t('على X يمكن الرد يدويًا فقط.','X supports manual replies only.'),
   CAPABILITY_UNKNOWN:t('تحقق من صلاحية القناة والمستلم.','Verify channel and recipient access.'),
   CONSENT_REQUIRED:t('وثّق موافقة العميل لهذا الغرض أولًا.','Record consent for this purpose first.'),
   OPT_OUT:t('ألغى العميل الاشتراك. تلزم موافقة جديدة موثقة.','Opted out. Document renewed consent first.'),
   QUIET_HOURS:t('ساعات الهدوء. أقرب موعد مسموح','Quiet hours. Earliest permitted time'),
   INVALID_ZONE:t('تحقق من المنطقة الزمنية للمؤسسة.','Check the organization time zone.'),
   EXPIRED:t('لا يوجد وقت متاح قبل انتهاء المدة.','No eligible time before expiry.'),
   TEMPLATE_REQUIRED:t('انتهت نافذة الرد. يلزم قالب معتمد.','Reply window closed. An approved template is required.'),
   TEMPLATE_UNAPPROVED:t('تحقق من اعتماد القالب وفئته ولغته.','Check template approval, category and language.'),
   WINDOW_CLOSED:t('انتهت نافذة الرد. انتظر رسالة جديدة من العميل.','Reply window closed. Wait for a new customer message.'),
   HUMAN_CONTROL:t('المحادثة تحت إدارة موظف. يلزم استئناف صريح.','Human control. Explicit resume required.'),
   BUDGET_EXCEEDED:t('بلغت الحد المتاح. راجع الميزانية.','Limit reached. Review the budget.'),
   FREQUENCY_CAP:t('بلغ هذا العميل حد المتابعة خلال ٢٤ ساعة.','The contact reached the 24-hour limit.'),
   ACCOUNT_DISCONNECTED:t('تحقق من اتصال الحساب.','Verify the account connection.'),
   SUPPRESSED:t('التواصل محظور لهذا العميل.','Contact is suppressed.'),
   CAMPAIGN_ACTIVE:t('توجد حملة نشطة لهذا العميل.','An active campaign includes this contact.')
 })[code]||t('تعذر تأكيد الأهلية. راجع المحادثة والسياسة.','Eligibility unconfirmed. Review the conversation and policy.');
}

async function followupView(main){
 const t=sv,scope=workspaceScope(me),base='/v2/followups';
 const data=await api(base);
 if(!main.isConnected||!me||workspaceScope(me)!==scope||!main.querySelector('.flows-page'))return;
 const accounts=new Map(data.accounts.map(a=>[a.id,a]));
 const options=data.conversations.map(c=>[c.id,(accounts.get(c.account_id)?.label||'')+' · '+c.name]);
 const dialog=openDrawer({title:t('المتابعات الذكية','Smart follow-ups'),
   subtitle:t('محاكاة محلية · المعاينة لا ترسل أي رسالة','Local simulation · Preview sends nothing'),
   body:'<section data-followup-policy><h3>'+t('فحص الأهلية','Check eligibility')+'</h3>'+
    (options.length?select('conversation',t('المحادثة','Conversation'),options,options[0][0])+
    select('purpose',t('الغرض','Purpose'),[['service',t('خدمة','Service')],['marketing',t('تسويق','Marketing')]])+
    field('delay',t('بعد كم دقيقة؟','Delay in minutes'),'number','60')+
    field('template',t('اسم القالب إن لزم','Template name if needed'),'text','',false)+
    select('language',t('اللغة','Language'),[['ar','العربية'],['en','English']],LANG)+
    '<button class="outline" type="button" data-check-policy>'+t('فحص السياسة','Check policy')+'</button>':
    '<p>'+t('ابدأ بمحادثة واردة.','Start with an inbound conversation.')+'</p>')+
    '<p role="status" aria-atomic="true" data-decision></p></section>'+
    '<section data-run-list hidden><h3>'+t('سجل المتابعات','Follow-up timeline')+'</h3><button type="button" class="link-button">'+t('تحديث الحالة','Refresh status')+'</button><p role="status"></p><ol></ol></section>'});
 followupRuns(dialog);
 const form=dialog.querySelector('form'),output=form.querySelector('[data-decision]');
 dialog.addEventListener('close',()=>main.querySelector('#smart-followups')?.focus(),{once:true});
 const button=form.querySelector('[data-check-policy]');
 if(!button)return;
 let generation=0;
 const invalidate=()=>{generation++;output.textContent='';output.removeAttribute('aria-busy');dialog.markClean()};
 form.addEventListener('input',invalidate);
 form.addEventListener('change',invalidate);
 button.onclick=async()=>{
   const run=++generation,fields=form.elements;
   const active=()=>run===generation&&dialog.open&&main.isConnected&&me&&workspaceScope(me)===scope;
   const current=data.conversations.find(c=>c.id===fields.conversation.value);
   const template=fields.template.value.trim(),delay=Number(fields.delay.value)*60;
   if(!Number.isInteger(delay)||delay<60||delay>=259200){
     output.textContent=t('اختر مدة بين دقيقة و٤٣١٩ دقيقة.','Choose 1 to 4319 minutes.');return;
   }
   output.setAttribute('aria-busy','true');
   output.textContent='';
   try{
     const result=await send(base+'/preview','POST',{account:current.account_id,ticket:current.id,
       step:{delay,purpose:fields.purpose.value,text:template?'':'Preview',template,language:fields.language.value}});
     if(!active())return;
     const time=result.next_at?new Date(result.next_at*1000).toLocaleString(LANG,{timeZone:result.zone}):'';
     output.textContent=followupReason(result.reason)+(time?' · '+time+' · '+result.zone:'');
   }catch{if(active())output.textContent=followupReason('unverified')}
   finally{if(active())output.removeAttribute('aria-busy')}
 };
}

async function followupRuns(dialog){
 const host=dialog.querySelector('[data-run-list]'),t=sv,scope=workspaceScope(me);
 const live=()=>dialog.open&&host.isConnected&&me&&scope===workspaceScope(me);
 const list=host.querySelector('ol'),notice=host.querySelector('[role=status]');
 const refresh=host.querySelector('button');
 const labels={pause:t('إيقاف مؤقت','Pause'),stop:t('إيقاف','Stop'),resume:t('استئناف بعد التحقق','Recheck and resume'),
  recover:t('إعادة جدولة الرفض المؤكد','Reschedule confirmed rejection')};
 let active=false,previous='';
 async function load(id,action,fence){
   if(!live()||active)return;
   active=true;
   host.setAttribute('aria-busy','true');
   try{
     if(id)await send('/v2/followups/runs/'+encodeURIComponent(id)+'/'+action,'POST',{revision:fence});
     const items=await api('/v2/followups/runs');
     if(!live())return;
     const signature=JSON.stringify(items.map(r=>[r.id,r.fence,r.outcome,r.reason]));
     if(previous===signature)return;
     previous=signature;
     list.replaceChildren();
     if(!items.length){host.hidden=true;return}
     host.hidden=false;
     for(const row of items){
       const li=document.createElement('li');
       const uncertain=row.outcome==='unknown',inflight=row.outcome==='dispatching',dead=row.outcome==='dead';
       const final=['completed','expired','stopped'].includes(row.state);
       const outcome=uncertain?t('النتيجة غير محسومة. طابق السجل قبل أي إجراء.','Uncertain. Reconcile before taking action.'):
         inflight?t('قيد الإرسال. لا يمكن ضمان استرجاع الرسالة.','In flight. Recall is not guaranteed.'):
         dead?t('توقفت المحاولات. راجع سبب الرفض.','Retry limit reached. Review the rejection.'):
         row.outcome==='accepted'?t('مقبولة، لم يتأكد التسليم','Accepted, delivery unconfirmed'):
         row.outcome==='read'?t('مقروءة','Read'):row.outcome==='delivered'?t('تم التسليم','Delivered'):
         row.outcome==='failed'?t('تعذر التسليم','Delivery failed'):
         row.outcome==='blocked'?t('مُنعت قبل الإرسال','Blocked before dispatch'):'';
       const state={active:t('موعد المتابعة','Due'),paused:t('معلّقة','Held'),completed:t('اكتملت الخطوات','Steps completed'),
         expired:t('انتهت المدة','Expired'),stopped:t('متوقفة','Stopped')}[row.state];
       const actionText=row.reason==='REPLIED'?t('رد العميل. لا توجد خطوات لاحقة.','Customer replied. No further steps.'):
         final?t('لا توجد خطوات لاحقة.','No further steps.'):row.state==='active'?date(row.due_at*1000):
         !row.outcome?followupReason(row.reason):'';
       li.innerHTML='<h4>'+icon(uncertain||dead?'history':row.state==='completed'?'check':'clock')+' <bdi>'+esc(row.name)+'</bdi></h4>'+
         '<p>'+esc([state,outcome,actionText].filter(Boolean).join(' · '))+'</p><div class="v3-actions"></div>';
       const actions=row.state==='active'?['pause','stop']:final?[]:
         dead?['recover','stop']:row.outcome?['stop']:['resume','stop'];
       for(const key of actions){
         const button=document.createElement('button');
         button.type='button';button.className='outline';button.textContent=labels[key];
         button.dataset.runAction=key;
         button.onclick=()=>load(row.id,key,row.fence);
         li.lastElementChild.append(button);
       }
       list.append(li);
     }
     if(id){
       notice.textContent=action==='stop'?t('توقفت الخطوات اللاحقة. لا يمكن سحب رسالة قُبلت بالفعل.',
         'Future steps stopped. An accepted message cannot be recalled.'):t('حُدّثت المتابعة.','Follow-up updated.');
       refresh.focus();
     }
   }catch{
     if(live()){previous='';host.hidden=false;notice.textContent=t('حدّث الحالة وراجع الأهلية قبل المتابعة.','Refresh and review eligibility before continuing.')}
   }finally{active=false;host.removeAttribute('aria-busy')}
 }
 refresh.onclick=()=>load();
 await load();
}
