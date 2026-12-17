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
   main.querySelector(".flows-head .actions").append(review);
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
   PREVIOUS_BLOCKED:t('الخطوة السابقة محظورة.','Previous step blocked.'),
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
   size:'lg',body:'<section data-library></section><section data-followup-policy><h3>'+t('فحص الأهلية','Check eligibility')+'</h3>'+
    (options.length?select('conversation',t('المحادثة','Conversation'),options,options[0][0])+
    select('purpose',t('الغرض','Purpose'),[['service',t('خدمة','Service')],['marketing',t('تسويق','Marketing')]])+
    field('delay',t('بعد كم دقيقة؟','Delay in minutes'),'number','60')+
    field('template',t('اسم القالب إن لزم','Template name if needed'),'text','',false)+
    select('language',t('اللغة','Language'),[['ar','العربية'],['en','English']],LANG)+
    '<button class="outline" type="button" data-check-policy>'+t('فحص السياسة','Check policy')+'</button>':
    '<p>'+t('ابدأ بمحادثة واردة.','Start with an inbound conversation.')+'</p>')+
    '<p role="status" aria-atomic="true" data-decision></p></section>'+
    '<section data-run-list hidden><h3>'+t('سجل المتابعات','Follow-up timeline')+'</h3><button type="button" class="link-button">'+t('تحديث الحالة','Refresh status')+'</button><p role="status"></p><ol></ol></section>'});
 followupLibrary(dialog,data);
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

function sequenceButton(key,label,primary=false){
 return '<button type="button" class="'+(primary?'':'outline')+'" data-sequence="'+key+'">'+esc(label)+'</button>';
}

function followupLibrary(dialog,data){
 const t=sv,b=sequenceButton,root=dialog.querySelector('[data-library]'),base='/v2/followups';
 const all=['all',t('الكل','All')],states={draft:t('مسودة','Draft'),active:t('نشطة','Active'),
   paused:t('متوقفة','Paused'),archived:t('مؤرشفة','Archived')};
 const eligible=data.accounts.filter(a=>a.state==='verified'&&['whatsapp','messenger','instagram','telegram','tiktok'].includes(a.channel));
 const labels=data.accounts.map(a=>[a.id,a.channel+' · '+a.label]);
 const channels=[...new Set(data.accounts.map(a=>a.channel))].map(c=>[c,c]);
 root.innerHTML='<div class="actions">'+b('new',t('متابعة جديدة','New sequence'),true)+b('insights',t('نتائج المتابعات','Insights'))+
   b('toggle',data.enabled?t('إيقاف المحاكاة','Disable simulation'):t('تفعيل المحاكاة','Enable simulation'))+'</div>'+
   '<p data-counts></p><details><summary>'+t('تصفية حسب آخر تعديل','Filter by last edit')+'</summary>'+
   uiSelect('channel',t('القناة','Channel'),[all,...channels])+uiSelect('account',t('الحساب','Account'),[all,...labels])+
   uiSelect('status',t('الحالة','Status'),[all,...Object.entries(states)])+
   uiSelect('days',t('الفترة','Period'),[all,['7',t('أسبوع','Week')],['30',t('٣٠ يومًا','30 days')]])+'</details>'+
   '<p role="status"></p><div data-results></div><div class="actions">'+
   b('previous',t('السابق','Previous'))+b('next',t('التالي','Next'))+'</div>';
 const button=k=>root.querySelector('[data-sequence="'+k+'"]'),status=root.querySelector('[role=status]');
 const list=root.querySelector('[data-results]');
 let page=0,turn=0;
 const open=(item,copy=false)=>sequenceEditor(data,eligible,item,copy,refresh);
 button('new').onclick=()=>open();
 button('insights').onclick=()=>sequenceInsights(channels,labels);
 button('toggle').onclick=async()=>{
   if(!await confirmDialog({title:button('toggle').textContent,body:data.enabled?
     t('ستتوقف كل الخطوات المستقبلية. لا يمكن استرجاع ما أُرسل.','All future steps stop. Sent messages cannot be recalled.'):
     t('محاكاة محلية فقط. راجع الموافقات قبل التسجيل.','Local only. Verify consent before enrollment.')}))return;
   try{
     const flags=await send(base+'/settings','PUT',{enabled:!data.enabled,daily_limit:data.daily_limit});
     data.enabled=flags.enabled;
     button('toggle').textContent=data.enabled?t('إيقاف المحاكاة','Disable simulation'):t('تفعيل المحاكاة','Enable simulation');
     dialog.querySelector('[data-run-list] button')?.click();
     await refresh();
   }catch{status.textContent=t('تعذر تحديث الإعداد.','Could not update the setting.')}
 };
 button('previous').onclick=()=>{page--;refresh()};
 button('next').onclick=()=>{page++;refresh()};
 root.onchange=()=>{dialog.markClean();page=0;refresh()};
 async function refresh(){
   const request=++turn,params=new URLSearchParams({page});
   root.querySelectorAll('select').forEach(el=>{if(el.value!=='all')params.set(el.name,el.value)});
   status.textContent=t('تحميل المتابعات…','Loading sequences…');
   list.replaceChildren();
   button('new').disabled=!data.enabled||!eligible.length;
   button('previous').disabled=button('next').disabled=true;
   try{
     const {items,totals:v,more}=await api(base+'/library?'+params);
     if(!dialog.open||turn!==request)return;
     button('previous').disabled=!page;button('next').disabled=!more;
     button('previous').parentElement.hidden=!more&&!page;
     root.querySelector('[data-counts]').textContent=[
       t('نشطة','Active')+' '+v.active+'/'+v.sequences,t('قيد التنفيذ','Running')+' '+v.running,
       t('معلّقة','Held')+' '+v.paused,t('ردود','Replies')+' '+v.replies,t('أهداف','Goals')+' '+v.goals,
       v.upcoming?t('التالي','Next')+' '+date(v.upcoming*1000):'',t('محاكاة مجانية','Simulation · $0')
     ].filter(Boolean).join(' · ');
     status.textContent=!data.enabled?followupReason('DISABLED'):!eligible.length?
       t('اربط حسابًا مدعومًا وموثّقًا من القنوات.','Connect a verified, supported account in Channels.'):
       items.length?'':t('لا توجد نتائج. أنشئ متابعة أو غيّر عوامل التصفية.','No results. Create a sequence or adjust filters.');
     if(!eligible.length){
       const link=document.createElement('a');link.href='/app/channels';link.textContent=t('القنوات','Channels');list.append(link);
     }
     for(const item of items){
       const spec=JSON.parse(item.draft),row=document.createElement('article');
       const state=item.archived?'archived':item.active_trigger?'active':item.published?'paused':'draft';
       row.className='card';
       row.innerHTML='<h3>'+icon(state==='active'?'check':'file-text')+' <bdi>'+esc(spec.name)+'</bdi> · '+states[state]+'</h3>'+
         '<p>'+esc([item.channel,item.label,sequenceTriggers()[spec.trigger],t('مسودة','Draft')+' v'+item.revision,
         item.published?t('منشور','Published')+' v'+item.published:'',t('مسجلون','Enrolled')+' '+item.enrolled,
         date(item.updated_at*1000)].filter(Boolean).join(' · '))+'</p><div class="actions">'+
         (item.archived?'':b('edit',t('تحرير ومعاينة','Edit & preview')))+b('copy',t('نسخ','Duplicate'))+
         (item.active_trigger?b('pause',t('تعليق','Pause')):'')+(item.archived?'':b('archive',t('أرشفة','Archive')))+'</div>';
       row.onclick=async e=>{
         const action=e.target.closest('button')?.dataset.sequence;
         if(!action)return;
         if(['edit','copy'].includes(action))return open(item,action==='copy');
         if(!await confirmDialog({title:e.target.textContent+' · '+spec.name,
           body:t('تتوقف الخطوات المستقبلية والتسجيلات الحالية. قد تصل رسائل قيد الإرسال.',
             'Current enrollments and future steps stop. In-flight messages may arrive.'),danger:true}))return;
         try{
           await send(base+'/'+encodeURIComponent(item.id)+'/state/'+action,'POST',{revision:item.revision});
           dialog.querySelector('[data-run-list] button')?.click();
           await refresh();
         }catch{status.textContent=t('راجع أحدث إصدار قبل التغيير.','Check the latest version before changing it.')}
       };
       list.append(row);
     }
   }catch{if(request===turn)status.textContent=t('تعذر التحميل. غيّر عامل التصفية لإعادة المحاولة.','Load failed. Change a filter to retry.')}
 }
 refresh();
}

function sequenceTriggers(){
 return {manual:sv('تسجيل يدوي','Manual enrollment'),inbound:sv('رسالة واردة','Inbound message'),
   no_response:sv('عدم الرد','No response'),stage_changed:sv('تغيّر المرحلة','Stage changed'),
   workflow:sv('سير العمل','Workflow'),booking:sv('قبل الاجتماع','Before meeting')};
}

function sequenceEditor(data,eligible,item,copy,refresh){
 const t=sv,b=sequenceButton,base='/v2/followups',scope=workspaceScope(me);
 const blank=()=>({delay:3600,anchor:'previous',purpose:'service',text:'',template:'',language:LANG});
 const spec=item?JSON.parse(item.draft):{name:'',expiry:259200,trigger:'manual',goal:'reply',steps:[{...blank(),anchor:'trigger'}]};
 const fixed=item&&!copy,accounts=eligible.map(a=>[a.id,a.channel+' · '+a.label]);
 if(fixed&&!accounts.some(([id])=>id===item.account_id))accounts.push([item.account_id,item.label]);
 let id=fixed?item.id:'',revision=fixed?item.revision:0,saved=fixed?JSON.stringify(spec):'',serial=0;
 const goals={reply:t('رد العميل','Reply'),customer:t('تحول إلى عميل','Customer'),booked:t('حجز موعد','Booked')};
 const drawer=openDrawer({title:t('تصميم المتابعة','Sequence builder'),size:'full',
   subtitle:t('محاكاة · لا ترسل المعاينة رسائل','Simulation · Preview sends nothing'),
   footer:b('save',t('حفظ المسودة','Save draft'))+b('publish',t('مراجعة ونشر','Review & publish'),true),
   body:'<section data-builder><div class="actions">'+b('switch',t('معاينة','Preview'))+
     '<span role="status" aria-atomic="true"></span></div><div data-layout><section data-editor>'+
     '<details data-assist><summary>'+t('اقتراح ذكي اختياري · محاكاة','Optional AI suggestion · Simulation')+'</summary>'+
     '<p>'+t('يستهلك محاولة من حصة المساعد. لا نرسل بيانات العميل.','Uses one assistant run. No customer data is shared.')+'</p>'+
     uiSelect('intent',t('الفكرة','Strategy'),[['check_in',t('متابعة','Check in')],['clarify',t('توضيح','Clarify')],['reminder',t('تذكير','Reminder')]])+
     b('suggest',t('إنشاء اقتراح','Generate suggestion'))+'<p data-tip role="status"></p></details>'+
     field('title',t('اسم المتابعة','Sequence name'),'text',spec.name)+
     uiSelect('account',t('حساب الإرسال','Sending account'),accounts,item?.account_id||accounts[0]?.[0])+
     uiSelect('goal',t('الهدف','Goal'),Object.entries(goals),spec.goal)+
     uiSelect('trigger',t('بداية المتابعة','Trigger'),Object.entries(sequenceTriggers()),spec.trigger)+
     field('expiry',t('الصلاحية بالدقائق','Expiry in minutes'),'number',spec.expiry/60)+
     '<div data-steps></div>'+b('add',t('إضافة خطوة','Add step'))+
     '</section><section data-preview tabindex="-1" class="card"><h3>'+t('الجدول المتوقع','Estimated timeline')+'</h3>'+
     '<p>'+t('عند عدم الرد فقط. يتوقف عند الرد أو تحقيق الهدف أو إلغاء الاشتراك.','Only if unanswered. Stops on reply, goal or opt-out.')+'</p>'+
     '<p>'+t('تقدير قبل ساعات الهدوء · يوم بين الرسائل','Before quiet-hour adjustment · one day between messages')+'</p>'+
     '<p><bdi>09:00 – 20:00 · '+esc(data.zone)+'</bdi> · '+t('حد يومي ','Daily cap ')+data.daily_limit+
     t(' · محاكاة مجانية. قد تُطبّق رسوم القناة الفعلية.',' · $0 simulation. Real channel fees may apply.')+'</p>'+
     '<ol></ol><div data-sample></div>'+b('check',t('اختبار الأهلية','Test eligibility'))+
     '<p role="status" data-policy-result></p></section></div></section>'});
 const q=s=>drawer.querySelector(s),button=k=>q('[data-sequence="'+k+'"]'),form=q('form'),f=form.elements;
 const editor=q('[data-editor]'),preview=q('[data-preview]'),steps=q('[data-steps]'),status=q('[role=status]');
 const layout=q('[data-layout]'),compact=matchMedia('(max-width: 800px)');
 let showing=false,last=f.title,busy=false;
 const valid=()=>drawer.open&&me&&workspaceScope(me)===scope;
 const guard=e=>{if(valid()&&!savedMatch()){e.preventDefault();e.returnValue=true}};
 window.addEventListener('beforeunload',guard);
 function arrange(){
   layout.style.display='grid';layout.style.gap='var(--space-4,16px)';
   layout.style.gridTemplateColumns=compact.matches?'minmax(0,1fr)':'repeat(2,minmax(0,1fr))';
   layout.style.alignItems='start';
   preview.style.position=compact.matches?'static':'sticky';preview.style.top='0';
   preview.style.overflowWrap='anywhere';
   editor.hidden=compact.matches&&showing;preview.hidden=compact.matches&&!showing;
   editor.style.display=editor.hidden?'none':'grid';editor.style.gap='var(--space-3,12px)';
   editor.style.gridTemplateColumns='minmax(0,1fr)';
   button('switch').hidden=!compact.matches;
   button('switch').textContent=showing?t('العودة للتحرير','Back to editing'):t('معاينة','Preview');
 }
 compact.addEventListener('change',arrange);
 drawer.addEventListener('close',()=>{
   compact.removeEventListener('change',arrange);
   window.removeEventListener('beforeunload',guard);
 },{once:true});
 editor.addEventListener('focusin',e=>{if(e.target.matches('input,textarea,.v3-trigger'))last=e.target});
 button('switch').onclick=()=>{
   showing=!showing;arrange();
   (showing?preview:last.isConnected?last:f.title).focus();
 };
 function card(step){
   const node=document.createElement('section');
   node.className='card';
   node.style.display='grid';node.style.gap='var(--space-3,12px)';
   node.style.gridTemplateColumns='minmax(0,1fr)';node.style.marginBlockEnd='var(--space-3,12px)';
   node.innerHTML='<h3></h3><div class="actions">'+b('up',t('تحريك لأعلى','Move up'))+
    b('down',t('تحريك لأسفل','Move down'))+b('remove',t('حذف','Remove'))+'</div>'+
    field('minutes',t('الانتظار بالدقائق','Wait in minutes'),'number',step.delay/60)+
    uiSelect('anchor',t('من','From'),[['trigger',t('البداية','Trigger')],['previous',t('الخطوة السابقة','Previous step')]],step.anchor)+
    uiSelect('purpose',t('الغرض','Purpose'),[['service',t('خدمة','Service')],['marketing',t('تسويق','Marketing')]],step.purpose)+
    area('message',t('نص الرسالة','Message'),step.text,false)+
    '<div class="actions">'+['customer.first_name','company.name','conversation.channel'].map((key,i)=>
     '<button type="button" class="link-button" data-token="'+key+'">'+
       [t('اسم العميل','First name'),t('المؤسسة','Organization'),t('القناة','Channel')][i]+'</button>').join('')+'</div>'+
    '<details data-template '+(step.template?'open':'')+'><summary>'+t('قالب واتساب بدل النص','WhatsApp template instead of text')+'</summary>'+
    field('reference',t('القالب المعتمد','Approved template'),'text',step.template,false)+
    uiSelect('language',t('اللغة','Language'),[['ar','العربية'],['en','English'],['en_US','English (US)']],step.language)+'</details>';
   steps.append(node);
   node.onclick=e=>{
     const el=e.target.closest('button');
     if(!el)return;
     const body=node.querySelector('textarea');
     if(el.dataset.token){
       body.setRangeText('{{'+el.dataset.token+'}}',body.selectionStart,body.selectionEnd,'end');
       body.focus();body.dispatchEvent(new Event('input',{bubbles:true}));return;
     }
     const action=el.dataset.sequence;
     if(!action)return;
     const neighbor=action==='up'?node.previousElementSibling:node.nextElementSibling;
     if(action==='remove')node.remove();
     else if(neighbor){
       // Anchors belong to positions. Reordering keeps the leading step relative to the trigger.
       const a=node.querySelector('[name=anchor]'),z=neighbor.querySelector('[name=anchor]');
       [a.value,z.value]=[z.value,a.value];
       for(const field of [a,z])field.dispatchEvent(new Event('change',{bubbles:true}));
       if(action==='up')neighbor.before(node);else neighbor.after(node);
     }
     changed();
     if(node.isConnected){
       body.focus();status.textContent=node.querySelector('h3').textContent;
     }else button('add').focus();
   };
 }
 function payload(){
   return {name:f.title.value.trim(),trigger:f.trigger.value,goal:f.goal.value,expiry:Number(f.expiry.value)*60,
     steps:Array.from(steps.children,node=>{
       const value=k=>node.querySelector('[name="'+k+'"]').value.trim();
       return {delay:Number(value('minutes'))*60,anchor:value('anchor'),purpose:value('purpose'),
         text:value('message'),template:value('reference'),language:value('language')};
     })};
 }
 const savedMatch=()=>saved===JSON.stringify(payload());
 function sample(){
   const options=data.conversations.filter(c=>c.account_id===f.account.value).map(c=>[c.id,c.name]);
   q('[data-sample]').innerHTML=options.length?uiSelect('sample',t('محادثة تجريبية','Sample conversation'),options,options[0][0]):
     '<p>'+t('لا توجد محادثة واردة لهذا الحساب.','No inbound conversation on this account.')+'</p>';
   button('check').disabled=!options.length;
 }
 function paint(){
   serial++;
   q('[data-policy-result]').textContent='';
   const draft=payload(),account=eligible.find(a=>a.id===f.account.value);
   let elapsed=0;
   preview.querySelector('ol').replaceChildren();
   draft.steps.forEach((step,i)=>{
     const node=steps.children[i],control=k=>node.querySelector('[data-sequence="'+k+'"]');
     node.querySelector('h3').textContent=t('الخطوة ','Step ')+(i+1)+' / '+steps.children.length;
     control('up').disabled=!i;control('down').disabled=i===steps.children.length-1;
     control('remove').disabled=steps.children.length===1;
     node.querySelector('[data-template]').hidden=account?.channel!=='whatsapp'&&!step.template;
     elapsed=Math.max(i?elapsed+86400:0,step.delay+(step.anchor==='previous'?elapsed:0));
     const li=document.createElement('li'),message=document.createElement('p');
     li.textContent=(draft.trigger==='booking'?t('اجتماع بعد ٢٤ ساعة · قبله بالدقائق ','Meeting in 24h · minutes before ')+elapsed/60:date(Date.now()+elapsed*1000));
     message.dir='auto';message.textContent=step.template||step.text.replaceAll('{{customer.first_name}}',t('ريم','Sam'))
       .replaceAll('{{company.name}}',t('المثال','Example')).replaceAll('{{conversation.channel}}',account?.channel||'—')||'—';
     li.append(message);preview.querySelector('ol').append(li);
   });
   button('add').disabled=steps.children.length>=3||draft.trigger==='booking';
   button('publish').disabled=busy||!id||!savedMatch()||!account||!data.enabled;
   button('save').disabled=busy||!account||!data.enabled;
   if(!account)status.textContent=followupReason('ACCOUNT_DISCONNECTED');
 }
 function changed(){
   editor.dispatchEvent(new Event('input',{bubbles:true}));
 }
 function edit(e){
   if(e.target===f.account)sample();
   status.textContent='';
   paint();
 }
 form.addEventListener('input',edit);form.addEventListener('change',edit);
 function invalid(){
   const draft=payload();
   let total=0;
   if(!draft.name||draft.name.length>100)return [f.title,t('اكتب اسمًا حتى ١٠٠ حرف.','Enter a name up to 100 characters.')];
   if(!Number.isInteger(draft.expiry)||draft.expiry>259200||draft.expiry<61)return [f.expiry,t('الصلاحية حتى ٣ أيام.','Expiry must be within three days.')];
   if(draft.trigger==='booking'&&(draft.steps.length!==1||draft.goal==='booked'))
     return [f.trigger,t('للاجتماع تذكير واحد وهدف آخر.','Use one reminder and a non-booking goal.')];
   for(const [i,step] of draft.steps.entries()){
     const node=steps.children[i],next=step.delay+(step.anchor==='previous'?total:0);
     if(!Number.isInteger(step.delay)||step.delay<60||next<=total||next>=draft.expiry||(!i&&step.anchor==='previous'))
       return [node.querySelector('input'),t('راجع نقطة البداية والترتيب والصلاحية.','Check anchor, order and expiry.')];
     if(!!step.text===!!step.template||step.text.length>900||
         /[{}]/.test(step.text.replace(/\{\{(customer\.first_name|company\.name|conversation\.channel)\}\}/g,'')))
       return [node.querySelector('textarea'),t('اختر نصًا بمتغيّرات معتمدة أو قالبًا فقط.','Use approved variables or a template alone.')];
     total=next;
   }
 }
 function validate(){
   const issue=invalid();
   if(!issue)return true;
   showing=false;arrange();issue[0].focus();issue[0].setAttribute('aria-invalid','true');
   issue[0].addEventListener('input',()=>issue[0].removeAttribute('aria-invalid'),{once:true});
   status.textContent=issue[1];issue[0].setCustomValidity(issue[1]);issue[0].reportValidity();issue[0].setCustomValidity('');
   return false;
 }
 button('add').onclick=()=>{card(blank());changed();steps.lastChild.querySelector('textarea').focus()};
 button('check').onclick=async()=>{
   if(!validate())return;
   const run=++serial,out=q('[data-policy-result]'),draft=payload();
   out.textContent=t('فحص…','Checking…');
   try{
     const decisions=await send(base+'/timeline/preview','POST',{account:f.account.value,ticket:f.sample.value,spec:draft});
     if(run===serial&&valid())out.textContent=decisions.map((d,i)=>(i+1)+' · '+followupReason(d.reason)+(d.next_at?' · '+date(d.next_at*1000):'')).join(' / ');
   }catch{if(run===serial&&valid())out.textContent=followupReason('unknown')}
 };
 button('suggest').onclick=async()=>{
   const tip=q('[data-tip]'),run=++serial;
   if((f.title.value||[...steps.querySelectorAll('textarea,[name=reference]')].some(el=>el.value))&&!await confirmDialog({
     title:t('استبدال المحتوى؟','Replace content?'),body:t('ستتغير المسودة في المحرر فقط.','Only the editor content will change.')}))return;
   button('suggest').disabled=true;
   try{
     const response=await send(base+'/suggest','POST',{intent:f.intent.value,locale:LANG});
     if(!valid()||run!==serial)return;
     const draft=response.spec;
     if(!draft?.name||!Array.isArray(draft.steps)||draft.steps.length!==1||!draft.steps[0].text||!Array.isArray(response.suggestions))throw Error();
     f.title.value=draft.name;f.expiry.value=draft.expiry/60;
     for(const key of ['trigger','goal']){
       f[key].value=draft[key];f[key].dispatchEvent(new Event('change',{bubbles:true}));
     }
     steps.replaceChildren();draft.steps.forEach(card);changed();
     tip.textContent=response.suggestions.join(' · ');steps.querySelector('textarea').focus();
   }catch{tip.textContent=t('تعذر إنشاء اقتراح. تابع التحرير يدويًا.','Suggestion unavailable. Continue editing manually.')}
   finally{button('suggest').disabled=false}
 };
 async function persist(publish){
   if(busy||!validate())return;
   const draft=payload(),account=f.account.value;
   if(publish&&(!id||!savedMatch()||!await confirmDialog({title:t('راجعت الإصدار ','I reviewed version ')+revision+' · '+draft.name,
     body:[eligible.find(a=>a.id===account)?.label,sequenceTriggers()[draft.trigger],goals[draft.goal],
       ...draft.steps.map(s=>s.delay/60+' · '+(s.text||s.template)),
       t('التسجيلات الحالية تحتفظ بإصدارها. المحاكاة فقط.','Existing enrollments keep their version. Simulation only.')].join(' / '),
     confirm:t('أوافق وأنشر','Approve & publish')})))return;
   if(!valid())return;
   busy=true;paint();
   try{
     if(publish){
       await send(base+'/'+encodeURIComponent(id)+'/publish','POST',{revision,reviewed:true});
       if(valid()){drawer.markClean();drawer.close();await refresh()}
     }else{
       const result=await send(base+'/draft','POST',{id,revision,account,spec:draft});
       if(!valid())return;
       id=result.id;revision=result.revision;saved=JSON.stringify(draft);
       f.account.value=account;f.account.disabled=true;
       f.account.dispatchEvent(new Event('change',{bubbles:true}));
       if(savedMatch())drawer.markClean();
       status.textContent=(savedMatch()?t('حُفظ الإصدار ','Saved version '):t('توجد تغييرات بعد الإصدار ','New changes after version '))+revision;
       await refresh();
     }
   }catch(e){
     status.textContent=({STALE_DRAFT:t('تغير الإصدار. احتفظ بنسخة من تعديلاتك قبل إعادة الفتح.','Version conflict. Copy your edits before reopening.'),
       DUPLICATE_TRIGGER:t('توجد متابعة بهذه البداية للحساب.','This account already uses this trigger.')})[e.code]||followupReason(e.code);
     status.scrollIntoView({block:'nearest'});
   }finally{busy=false;if(valid())paint()}
 }
 button('save').onclick=()=>persist(false);
 button('publish').onclick=()=>persist(true);
 f.account.disabled=!!fixed;
 spec.steps.forEach(card);sample();arrange();paint();f.title.focus();
}

function sequenceInsights(channels,accounts){
 const t=sv,base='/v2/followups/insights',all=['all',t('الكل','All')],scope=workspaceScope(me);
 const dialog=openDrawer({size:'lg',title:t('نتائج المتابعات','Follow-up insights'),
   subtitle:t('حسب تاريخ التسجيل المحلي · محاكاة','By local enrollment date · Simulation'),
   body:'<section data-insights>'+uiSelect('channel',t('القناة','Channel'),[all,...channels])+
     uiSelect('account',t('الحساب','Account'),[all,...accounts])+
     field('start',t('من','From'),'date',orgWall(Date.now()-29*86400000).slice(0,10))+
     field('end',t('إلى','Through'),'date',orgWall(Date.now()).slice(0,10))+
     '<div class="actions">'+sequenceButton('reload',t('تحديث','Refresh'))+
     sequenceButton('export',t('تنزيل الجدول','Export table'))+'</div>'+
     '<p role="status" aria-live="polite"></p><div data-funnel></div></section>'});
 const root=dialog.querySelector('[data-insights]'),f=dialog.querySelector('form').elements;
 const status=root.querySelector('[role=status]'),result=root.querySelector('[data-funnel]');
 const download=root.querySelector('[data-sequence=export]');
 const labels={enrolled:t('التسجيلات','Enrollments'),eligible:t('المؤهلة عند التسجيل','Eligible at enrollment'),
   mature:t('انتهت فترة الإسناد','Mature'),pending:t('قيد المتابعة','Pending attribution'),
   reached:t('تسجيلات ناضجة برسالة مقبولة','Mature with acceptance'),
   replied:t('ردّ العميل','Replied'),goals:t('تحقق الهدف','Goal reached'),cancelled:t('ملغاة','Cancelled'),
   scheduled:t('خطوات مجدولة','Scheduled steps'),reserved:t('محاولات محجوزة','Reserved attempts'),
   queued:t('في الانتظار','Queued'),accepted:t('مقبولة','Accepted'),delivered:t('تم تسليمها','Delivered'),
   failed:t('إخفاقات','Failures'),blocked:t('محظورة بالسياسة','Policy blocks'),
   uncertain:t('نتيجة مجهولة','Unknown outcome'),overdue:t('متأخرة','Overdue')};
 const columns=[t('المؤشر','Metric'),t('العدد','Total')];
 let serial=0;
 const filters=()=>({channel:f.channel.value==='all'?'':f.channel.value,account:f.account.value==='all'?'':f.account.value,
   start:f.start.value,end:f.end.value});
 const active=n=>n===serial&&dialog.open&&me&&workspaceScope(me)===scope;
 function invalidate(){
   serial++;download.disabled=true;result.inert=true;dialog.markClean();
   status.textContent=t('حدّث لعرض التصفية.','Refresh to apply filters.');
 }
 function rowsFor(data){
   const values=Object.entries(labels).map(([k,label])=>[label,data.totals[k]]);
   for(const [name,key] of [[t('معدل الرد','Reply rate'),'reply_rate'],[t('معدل الهدف','Goal rate'),'goal_rate']]){
     const r=data[key],percent=r.value===null?t('غير متاح','N/A'):r.value.toFixed(1)+'%';
     values.push([name,percent+' · '+r.numerator+' / '+r.denominator]);
   }
   for(const row of data.reasons)values.push([followupReason(row.reason)+' · '+row.reason,row.total]);
   values.push([t('تقدير المزوّد المحلي','Local provider estimate'),'$0'],[t('تقدير Meta المحلي','Local Meta estimate'),'$0'],
     [t('فاتورة المزوّد','Provider invoice'),t('غير متاحة','Unavailable')],[t('فاتورة Meta','Meta invoice'),t('غير متاحة','Unavailable')]);
   return values;
 }
 function render(data){
   const v=data.totals,max=Math.max(1,...Object.values(v));
   const period=data.start+' – '+data.end+' · '+data.zone;
   result.innerHTML='<h3><bdi>'+esc(period)+'</bdi></h3><p>'+
     t('حتى انتهاء المتابعة بحد أقصى ٧٢ ساعة. معدل الرد من التسجيلات الناضجة ذات القبول، ومعدل الهدف من كل التسجيلات الناضجة. الارتباط لا يثبت السببية.',
       'Until expiry, up to 72 hours. Reply rate uses mature enrollments with acceptance. Goal rate uses all mature enrollments. Association does not prove causation.')+
     '</p><p>'+t('المحاكاة بلا رسوم. الفواتير الفعلية غير متاحة.','No simulation charges. Actual invoices unavailable.')+'</p>'+
     (v.uncertain||v.overdue?'<p role="alert">'+t('راجع النتائج المجهولة والتأخر قبل الاستئناف.','Review unknown outcomes and overdue work before resuming.')+'</p>':'')+
     '<table><caption>'+t('تسجيلات وخطوات · كل صف وحدة مستقلة','Enrollments and steps · per-row units')+'</caption>'+
     '<thead><tr>'+columns.map(c=>'<th scope="col">'+c+'</th>').join('')+'</tr></thead><tbody>'+
     rowsFor(data).map(([label,value],i)=>{
       const key=Object.keys(labels)[i];
       const bar=key?'<button type="button" class="link-button" data-point="'+key+'" aria-label="'+esc(label+' · '+value)+'">'+
         '<meter aria-hidden="true" min="0" max="'+max+'" value="'+value+'"></meter><bdi>'+value+'</bdi></button><p role="tooltip" hidden></p>':
         '<bdi>'+esc(String(value))+'</bdi>';
       return '<tr><th scope="row">'+esc(label)+'</th><td>'+bar+'</td></tr>';
     }).join('')+'</tbody></table>';
   const table=result.querySelector('table');
   table.style.width='100%';table.style.tableLayout='fixed';table.style.overflowWrap='anywhere';
   for(const point of table.querySelectorAll('[data-point]')){
     const key=point.dataset.point,tip=point.nextElementSibling;
     point.querySelector('meter').style.width='min(12vw,90px)';
     tip.id='sf-tip-'+key;point.setAttribute('aria-describedby',tip.id);
     tip.textContent=key==='blocked'&&data.reasons.length?
       data.reasons.map(r=>followupReason(r.reason)+' · '+r.total).join(' / '):
       labels[key]+' · '+v[key]+' · '+data.zone;
     tip.style.overflowWrap='anywhere';
     point.onclick=point.onfocus=point.onmouseenter=()=>{
       tip.hidden=false;
       if(document.activeElement===point)tip.scrollIntoView({block:'nearest'});
     };
     point.onblur=point.onmouseleave=()=>{tip.hidden=true};
     point.onkeydown=e=>{if(e.key==='Escape'&&!tip.hidden){e.preventDefault();e.stopPropagation();tip.hidden=true}};
   }
 }
 async function load(){
   invalidate();
   const n=serial,input=filters();
   status.textContent=t('جارٍ الحساب…','Calculating…');
   try{
     const data=await send(base,'POST',input);
     if(!active(n))return;
     render(data);result.inert=false;
     status.textContent=data.totals.enrolled?t('نتائج الفترة المحددة','Selected period'):t('لا توجد تسجيلات لهذه الفترة.','No enrollments for this period.');
     download.disabled=false;
     download.onclick=async()=>{
       if(!active(n)||download.disabled)return;
       download.disabled=true;
       try{
         const verified=await send(base+'/export','POST',{...input,snapshot:data.snapshot});
         if(!active(n)||verified.snapshot!==data.snapshot)return;
         const csv=[['start','end','zone','channel','account',...columns],
           ...rowsFor(verified).map(r=>[verified.start,verified.end,verified.zone,input.channel||'all',input.account||'all',...r])]
           .map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');
         const link=document.createElement('a');
         link.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
         link.download='followups-'+data.end+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
       }catch{if(active(n)){invalidate();status.textContent=t('تغيّرت البيانات أو الصلاحيات. حدّث قبل التنزيل.','Data or access changed. Refresh before exporting.')}}
       finally{if(active(n))download.disabled=false}
     };
   }catch{if(active(n)){result.replaceChildren();status.textContent=t('تعذر الحساب. راجع الفترة والصلاحيات.','Check dates and access, then retry.')}}
 }
 root.addEventListener('input',invalidate);
 root.addEventListener('change',load);
 root.querySelector('[data-sequence=reload]').onclick=load;
 load();
}
