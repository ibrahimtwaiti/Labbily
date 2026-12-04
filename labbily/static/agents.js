'use strict';
const studioLabel=sv('وكلاء الذكاء الاصطناعي','AI agents');
// P8e-R (reference layout): the details column is a stack of collapsible cards: contact fields, tags,
// notes, attachments and related conversations, then a button that starts a new conversation.
function renderCustomerContext(main,t,latest=()=>t){
 const panel=main.querySelector('#customer-context');if(!panel)return;
 const contact=t.contact, identity=t.identity;
 const name=contact?.name||identity.name;
 let tags=(contact?.tags||'').split(',').map(x=>x.trim()).filter(Boolean);
 const card=(key,title,body,{count='',action='',open=true}={})=>`<details class="context-card" data-card="${key}"${open?' open':''}><summary><span>${title}${count!==''?` <b class="card-count">${count}</b>`:''}</span>${icon('chevron-down')}</summary>${action}<div class="card-body">${body}</div></details>`;
 const row=(label,value,ltr=false)=>`<div class="field-row"><dt>${label}</dt><dd${ltr?' dir="ltr"':''}>${value}</dd></div>`;
 const fields=`<dl class="field-list">${row(sv('الهاتف','Phone'),contact?.phone?`<bdi>${esc(contact.phone)}</bdi>`:'<span class="muted">—</span>')}${row(sv('البريد','Email'),contact?.email?`<bdi>${esc(contact.email)}</bdi>`:`<span class="muted">${sv('غير مضاف','Not added')}</span>`)}${row(sv('القناة','Channel'),esc(t.account.label||t.account.channel))}${row(sv('المعرّف','ID'),`<bdi>${esc(identity.provider_user_id)}</bdi>`)}${contact?row(sv('المرحلة','Stage'),stagePill(contact.stage_id||'new')):''}${t.summary?row(sv('الملخص','Summary'),`<span dir="auto">${esc(t.summary)}</span>`):''}</dl>${contact?`<a class="card-link" href="/app/contacts?q=${encodeURIComponent(contact.phone||name)}&profile=${encodeURIComponent(contact.id)}">${sv('عرض كل الحقول','View all fields')}${icon('arrow')}</a>`:`<p class="muted">${sv('لم تُربط المحادثة بجهة اتصال بعد.','This conversation is not linked to a contact yet.')}</p>`}`;
 const tasks=(t.linked_tasks||[]).map(x=>`<p class="context-task">${icon('check')}<span dir="auto">${esc(x.title)}</span><small>${esc(x.status)}</small></p>`).join('');
 const files=t.attachments.map(a=>`<button type="button" class="file-chip" data-download="${a.id}">${icon('file-text')}<span>${esc(a.mime_type)}</span><small>${Math.ceil(a.size_bytes/1024)} KB</small></button>`).join('');
 const addFile=`<button type="button" class="card-action" data-add-file>${icon('plus')}${sv('إضافة','Add')}</button>`;
 panel.innerHTML=`<header class="context-tabs"><h2>${sv('التفاصيل','Details')}</h2></header><div class="context-scroll">
 ${card('contact',sv('حقول جهة الاتصال','Contact fields'),`<div class="context-head">${avatarMarkup(name,t.account.channel)}<div><h3 dir="auto">${esc(name)}</h3>${contact?.phone?`<p><bdi>${esc(contact.phone)}</bdi></p>`:''}</div></div>`+fields)}
 ${contact?card('tags',sv('الوسوم','Tags'),`<div class="context-tags" data-tag-list></div><form class="tag-add" data-tag-form><input name="tag" maxlength="60" aria-label="${sv('وسم جديد','New tag')}" placeholder="${sv('أضف وسمًا','Add a tag')}"><button type="submit" class="ws-icon-button" aria-label="${sv('إضافة الوسم','Add tag')}">${icon('plus')}</button></form>`):''}
 ${contact&&typeof contactNotes==='function'?card('notes',sv('الملاحظات','Notes'),'<div data-notes></div>',{open:false}):''}
 ${tasks?card('tasks',sv('المهام','Tasks'),tasks,{count:t.linked_tasks.length}):''}
 ${card('files',sv('المرفقات','Attachments'),files||`<p class="muted">${sv('لا توجد مرفقات.','No attachments yet.')}</p>`,{count:t.attachments.length,action:addFile,open:t.attachments.length>0})}
 <details id="contact-history" class="context-card" data-card="history"><summary><span>${sv('المحادثات المرتبطة','Related conversations')}</span>${icon('chevron-down')}</summary><div class="card-body" role="status"></div></details>
 </div><footer class="context-foot"><button type="button" class="light" id="context-new-conversation">${icon('plus')}${sv('محادثة جديدة','Create new conversation')}</button></footer>`;
 const tagList=panel.querySelector('[data-tag-list]');
 const paintTags=()=>{if(!tagList)return;tagList.innerHTML=tags.map(x=>`<span class="tag-chip"><bdi>${esc(x)}</bdi><button type="button" data-tag-remove="${esc(x)}" aria-label="${sv('إزالة الوسم','Remove tag')} ${esc(x)}">×</button></span>`).join('')||`<p class="muted">${sv('لا توجد وسوم.','No tags yet.')}</p>`};
 paintTags();
 const changeTag=async(action,tag)=>{
  try{await send('/v2/inbox-actions','POST',{action,tag,tickets:[{id:t.id,version:latest().version}]});
   tags=tags.filter(x=>x.toLowerCase()!==tag.toLowerCase());if(action==='tag_add')tags.push(tag);paintTags();
  }catch(e){toast(serviceError(e))}
 };
 tagList?.addEventListener('click',event=>{const b=event.target.closest('[data-tag-remove]');if(b)changeTag('tag_remove',b.dataset.tagRemove)});
 const tagForm=panel.querySelector('[data-tag-form]');
 if(tagForm) tagForm.onsubmit=event=>{event.preventDefault();const tag=tagForm.elements.tag.value.trim();if(!tag)return;tagForm.elements.tag.value='';changeTag('tag_add',tag)};
 const notes=panel.querySelector('[data-notes]');
 if(notes) contactNotes(notes,'/v2/crm/contacts/'+encodeURIComponent(contact.id));
 panel.querySelector('[data-add-file]').onclick=()=>{const attach=document.querySelector('#service-composer .composer-attach');if(attach){attach.open=true;attach.querySelector('input[type=file]')?.focus()}};
 panel.querySelector('#context-new-conversation').onclick=()=>startConversation().catch(e=>toast(e.message));
 const history=panel.querySelector('#contact-history');
 let pending=false,loaded=false;
 history.addEventListener('toggle',async()=>{
  if(!history.open||pending||loaded)return;
  const region=history.querySelector('[role=status]');
  pending=true;region.classList.add('loading-inline');region.textContent=sv('جارٍ تحميل السجل…','Loading history…');
  try{
   const events=await api('/v2/tickets/'+t.id+'/customer-timeline');
   region.innerHTML=events.map(e=>`<article><strong>${esc(e.channel)} · ${e.direction==='note'?sv('ملاحظة داخلية','Internal note'):e.direction==='in'?sv('من العميل','From customer'):sv('من الفريق','From team')}</strong><p dir="auto">${esc(e.excerpt)}</p><small><bdi>${epoch(e.occurred_at)}</bdi></small></article>`).join('')||`<p class="muted">${sv('لا توجد محادثات أخرى.','No other conversations.')}</p>`;
   loaded=true;
  }catch(err){region.textContent=err.message;}finally{pending=false;region.classList.remove('loading-inline');}
 });
}
function mountCopilot(form,t){
 const panel=document.createElement('details');panel.className='copilot';
 const assistLabel=sv('مساعد الصياغة','Writing assistant');panel.innerHTML=`<summary class="ws-icon-button" aria-label="${assistLabel}" title="${assistLabel}">${icon('ai-assistant')}</summary><div class="composer-pop"></div>`;(form.querySelector('.composer-tools #template-reply')||form.elements.body.closest('label')).after(panel);
 const root=panel.querySelector('div');
 panel.ontoggle=async()=>{
  if(!panel.open||root.dataset.ready)return;
  try{
   const agents=await api('/v2/tickets/'+t.id+'/copilot');
   if(!agents.length){root.textContent=sv('لا يوجد وكيل منشور لهذه الشركة.','This workspace has no published agents.');return}
   const ops=[['draft',sv('اقتراح من المعرفة','Suggest from knowledge')],['summarize',sv('تلخيص رسائل العميل','Summarize customer messages')],['translate',sv('ترجمة إلى لغة الطلب','Translate to ticket language')],['rewrite',sv('إعادة صياغة','Rewrite')],['shorten',sv('اختصار','Shorten')],['expand',sv('توسيع','Expand')],['correct',sv('تصحيح','Proofread')],['friendly',sv('أسلوب ودي','Friendly tone')],['formal',sv('أسلوب رسمي','Formal tone')],['intent',sv('تحديد الطلب','Identify intent')],['next_step',sv('اقتراح الخطوة التالية','Suggest next step')]];
   root.innerHTML=select('copilot_agent',studioLabel,agents.map(a=>[a.id,a.name]))+select('copilot_op',sv('المهمة','Action'),ops)+studioButton('generate-copy',sv('معاينة الاقتراح','Preview suggestion'))+'<output aria-live="polite"></output>';root.dataset.ready='1';
   root.querySelector('button').onclick=studioActions(root,async()=>{
    const r=await send('/v2/tickets/'+t.id+'/copilot','POST',{agent_id:form.elements.copilot_agent.value,operation:form.elements.copilot_op.value,text:form.elements.body.value});
    const out=root.querySelector('output');out.textContent=r.answer||aw(r.kind);
    if(r.answer){const use=document.createElement('button');use.type='button';use.className='light';use.textContent=sv('استخدام في المسودة','Use in draft');use.onclick=()=>{form.elements.body.value=r.answer;form.elements.body.focus()};out.append(document.createElement('br'),use)}
   });
  }catch(e){root.textContent=serviceError(e)}
 };
}
async function agentPolicyView(main){
 const companies=await api('/admin/tenants');
 main.innerHTML=heading(sv('إتاحة الوكلاء','Agent access'),sv('حدود التشغيل لكل شركة.','Operating limits by workspace.'),
  '<a class="button outline" href="/provider/integrations">'+sv('إعداد نماذج المنصة','Platform model settings')+'</a>')+`<div class="card">${select('workspace',sv('الشركة','Workspace'),[['','—'],...companies.map(c=>[c.id,c.name])])}<div id="agent-limits"></div></div>`;
 const workspace=main.querySelector('[name=workspace]');
 const root=main.querySelector('#agent-limits');
 let request=0;
 async function loadPolicy(){
  const tid=workspace.value,version=++request;
  root.replaceChildren();
  if(!tid)return;
  root.append(loadingStatus(tr("جارٍ تحميل البيانات…"),'loading-inline'));
  const current=()=>version===request && root.isConnected;
  try{
   const base='/admin/workspaces/'+encodeURIComponent(tid);
   const effective=await api(base+'/agent-policy');
   if(!current())return;
   const p=effective.configured_limits;
   const flags=(k,label)=>select(k,label,[['0',sv('معطل','Off')],['1',sv('متاح','On')]],String(p[k]));
   root.innerHTML='<p class="agent-simulation-note">'+sv('العمليات هذا الشهر مقابل الحد الفعلي','Runs this month against the effective limit')+
    ' <bdi>'+effective.usage.runs+' / '+effective.monthly_runs+'</bdi> · '+sv('حد الوكلاء الفعلي','Effective agent limit')+
    ' <bdi>'+effective.max_agents+'</bdi></p>'+studioForm('policy-form',
    field('max_agents',sv('عدد الوكلاء','Agent limit'),'number',p.max_agents)+
    field('monthly_runs',sv('عمليات شهرية','Monthly operations'),'number',p.monthly_runs)+
    flags('live_enabled',sv('تشغيل على القنوات','Live channel operation'))+
    flags('external_enabled',sv('السماح بمعالجة النص عبر OpenAI','Allow text processing by OpenAI')),tr('حفظ التغييرات'));
   const usage=document.createElement('section');usage.className='card';
   root.append(usage);
   async function loadCosts(){
    usage.replaceChildren(loadingStatus(sv('جارٍ تحميل الاستهلاك المقاس','Loading metered usage'),'loading-inline'));
    try{
     const costs=await api(base+'/agent-costs');
     if(current())usage.innerHTML='<h2>'+sv('استهلاك الذكاء الاصطناعي لهذا الشهر (UTC)','AI usage this month (UTC)')+'</h2><p>'+
      sv('تقديرات الاستخدام بالدولار وفق أسعار المنصة المسجلة وقت القياس.','USD estimates use the configured platform rates at metering time.')+'</p>'+agentCostTable(costs);
    }catch(error){
     if(!current()||error.name==='AbortError')return;
     usage.innerHTML=errorState(serviceError(error),button('',sv('إعادة المحاولة','Retry'),'light'));
     usage.querySelector('button').onclick=loadCosts;
    }
   }
   loadCosts();
   const form=root.querySelector('form');
   form.elements.max_agents.min=form.elements.monthly_runs.min=0;
   form.elements.max_agents.max=100;
   form.elements.monthly_runs.max=100000;
   bindForm(form,async d=>{
    await send('/admin/workspaces/'+encodeURIComponent(tid)+'/agent-policy','PUT',{
     max_agents:Number(d.max_agents),monthly_runs:Number(d.monthly_runs),
     live_enabled:d.live_enabled==='1',external_enabled:d.external_enabled==='1'
    });
    if(current()){toast(tr('تم الحفظ بنجاح'));await loadPolicy()}
   });
  }catch(error){
   if(!current() || error.name==='AbortError')return;
   root.innerHTML=errorState(serviceError(error),button('',tr("إعادة المحاولة"),'light'));
   root.querySelector('button').onclick=loadPolicy;
  }
 }
 workspace.onchange=loadPolicy;
 const requested=new URLSearchParams(location.search).get('workspace');
 if(companies.some(company=>company.id===requested)){workspace.value=requested;await loadPolicy()}
}
const agentPresets={
   reception:{name:sv('وكيل الاستقبال','Reception agent'),tone:'friendly',
    instructions:sv('رحّب بالعميل واسأله عن سبب تواصله، ثم وجّهه إلى الفريق المناسب.','Welcome the customer, ask what they need and route them to the appropriate team.'),terms:['موظف استقبال','receptionist']},
   sales:{name:sv('وكيل المبيعات','Sales agent'),tone:'professional',
    instructions:sv('استوضح احتياج العميل وأجب من المعرفة المعتمدة. حوّل طلب عرض السعر إلى موظف المبيعات.','Clarify the customer’s needs and use approved knowledge. Hand quotation requests to sales.'),terms:['عرض سعر','quotation']},
   support:{name:sv('وكيل الدعم','Support agent'),tone:'concise',
    instructions:sv('اسأل عن المشكلة وخطوات حدوثها. استخدم الحلول المعتمدة وحوّل الشكاوى إلى موظف.','Ask what happened and how to reproduce the issue. Use approved solutions and hand complaints to a person.'),terms:['شكوى','complaint']},
   booking:{name:sv('منسّق المواعيد','Appointment coordinator'),tone:'professional',instructions:sv('اسأل عن الموعد المفضل والمنطقة الزمنية. اعرض المواعيد الموثقة فقط، وحوّل تأكيد الحجز أو تغييره إلى الفريق.','Ask for the preferred time and timezone. Offer only verified availability and hand booking confirmations or changes to the team.'),terms:['تأكيد حجز','confirm booking']},
   orders:{name:sv('متابع الطلبات','Order follow-up'),tone:'concise',instructions:sv('اطلب مرجع الطلب وتحقق من سياسة الخصوصية. استخدم الحالة الموثقة وحوّل طلبات الاسترجاع إلى الموظف المختص.','Request the order reference and follow the privacy policy. Use the verified order status and route return requests to staff.'),terms:['استرجاع','refund']},
   faq:{name:sv('دليل الخدمات','Service guide'),tone:'friendly',instructions:sv('أجب عن أسئلة الخدمات من قاعدة المعرفة المعتمدة. اطلب توضيحًا للسؤال المبهم وحوّل الأسئلة غير الموثقة إلى الفريق.','Answer service questions from approved knowledge. Clarify ambiguous questions and refer undocumented answers to staff.'),terms:['تواصل مع الفريق','contact the team']}
  };
function agentReleaseStatus(status){
 const labels={
  ready:sv('المسودة جاهزة للنشر','Draft ready to publish'),
  test_current_draft_first:sv('اختبر المسودة واحفظ حالة ناجحة قبل النشر','Save a passing test case for this draft before publishing'),
  approved_document_required:sv('راجع اعتماد مصادر المعرفة المرتبطة','Review approval of the attached knowledge sources'),
  knowledge_changed_retest_required:sv('تغيّرت المعرفة. أعد اختبار المسودة','Knowledge changed. Test the draft again'),
  agent_archived:sv('الوكيل مؤرشف','Agent archived')
 };
 return labels[status]||labels.test_current_draft_first;
}

function renderAgentPlayground(root,a,base){
 root.innerHTML=`<p class="agent-simulation-note">${sv(
  'استخدم رسالة اصطناعية. تختبر المحاكاة قرار المسودة ومعرفتها من دون تشغيل القناة أو الأدوات.',
  'Use a synthetic message. The simulation tests draft decisions and knowledge without running channels or tools.')}</p>`+
  '<div class="agent-playground">'+studioForm('agent-play',
   area('question',sv('رسالة المحاكاة','Simulated customer message'))+
   select('channel',sv('قناة المحاكاة','Simulated channel'),['whatsapp','instagram','messenger'])+
   select('language',sv('لغة المحاكاة','Test language'),['ar','en'],LANG)+
   select('priority',sv('أولوية المحاكاة','Test priority'),['normal','low','high','urgent'])+
   select('expected',sv('حفظ كحالة اختبار','Save as a test case'),[['',sv('تجربة فقط','Run once')],
    ...agentOpts(['answer','review','handover','followup','availability','order','webhook','workflow'])]),
   sv('اختبر المسودة','Test draft'))+
   '<div class="agent-preview" role="status" aria-live="polite"></div></div>'+
   '<section class="agent-scenarios"><h3>'+sv('حالات الاختبار المحفوظة','Saved test cases')+'</h3><div></div></section>';
 const form=root.querySelector('form');
 const result=root.querySelector('.agent-preview');
 const cases=root.querySelector('.agent-scenarios > div');
 form.elements.question.maxLength=3000;
 result.innerHTML=empty(sv('أرسل رسالة اختبار لمراجعة القرار','Run a test message to review the decision'));
 function drawCases(items){
  cases.innerHTML=items.length ? table([sv('رسالة الاختبار','Test message'),sv('النتيجة المتوقعة','Expected outcome'),''],
   items.map(c=>`<tr><td dir="auto">${esc(c.question)}</td><td>${esc(aw(c.expected))}</td>
    <td><button type="button" class="light small" data-case="${esc(c.id)}">${sv('إزالة','Remove')}</button></td></tr>`)) :
   '<p>'+sv('لم تُحفظ حالات اختبار بعد.','There are no saved test cases.')+'</p>';
  for(const el of cases.querySelectorAll('[data-case]')){
   el.onclick=studioActions(cases,async()=>{
    await send(base+'/scenarios/'+encodeURIComponent(el.dataset.case),'DELETE',{});
    if(!cases.isConnected) return;
    const current=await api(base);
    if(cases.isConnected){
     drawCases(current.scenarios);
     result.innerHTML='<p>'+sv('أعد الاختبار بعد تعديل الحالات المحفوظة.','Run the draft again after changing the saved cases.')+'</p>';
    }
   });
  }
 }
 drawCases(a.scenarios);
 bindForm(form,async d=>{
  result.replaceChildren(loadingStatus(sv('جارٍ اختبار المسودة…','Testing draft…'),'loading-inline'));
  try{
   const r=await send(base+'/playground','POST',{...d,revision:a.revision,save:!!d.expected,expected:d.expected||null});
   if(!form.isConnected) return;
   const handoff=r.kind==='handover' ? sv('سيحوّل المحادثة إلى موظف','Would hand off to a teammate') : aw(r.kind);
   result.innerHTML='<h3>'+esc(handoff)+'</h3>'+
    messageBubble({direction:'in',sender:sv('رسالة الاختبار','Test message'),body:d.question})+
    (r.answer ? messageBubble({direction:'out',sender:sv('الرد المقترح','Proposed reply'),body:r.answer,source:r.source}) : '')+
    '<p>'+sv('حالات الاختبار الناجحة','Passing test cases')+' <bdi>'+r.passed_count+' / '+r.scenarios+'</bdi> · <bdi>'+
    r.elapsed_ms+' ms · '+r.tokens+' '+sv('رمزًا','tokens')+'</bdi></p>'+
    (d.expected && r.kind!==d.expected ? '<p>'+sv('النتيجة الفعلية تختلف عن الحالة المتوقعة.','This result differs from the expected outcome.')+'</p>' : '');
   if(d.expected){
    const current=await api(base);
    if(form.isConnected) drawCases(current.scenarios);
   }
   if(!form.isConnected) return;
   const status=root.closest('.agent-board').querySelector('[data-agent-release]');
   status.textContent=agentReleaseStatus(r.scenarios_passed?'ready':'test_current_draft_first');
  }catch(error){
   if(form.isConnected) result.replaceChildren();
   error.message=agentStudioError(error);
   throw error;
  }
 });
}

function agentStudioError(error){
 const messages={
  agent_revision_changed:sv('تغيّرت نسخة المسودة. افتح الوكيل مجددًا لتحميل أحدث إصدار.','The draft changed. Reopen the agent to load the current revision.'),
  agent_capacity_reached:sv('بلغت الشركة حد الوكلاء في خطتها.','This workspace reached its agent limit.'),
  live_deployment_disabled:sv('يلزم نشر الوكيل وإتاحة التشغيل من مدير المنصة.','Publish the agent and enable live operation in the provider console.'),
  channel_ai_paused:sv('تشغيل الذكاء متوقف لهذه القناة.','AI operation is paused for this channel.'),
  agent_workflow_not_published:sv('اختر سير عمل منشورًا يبدأ كمسار فرعي.','Choose a published workflow that starts as a sub-workflow.'),
  document_in_use:sv('المصدر مستخدم في مسودة أو إصدار منشور. افصله أولًا.','A draft or published agent still uses this source. Detach it first.')
 };
 return messages[error.message] || (['test_current_draft_first','approved_document_required','knowledge_changed_retest_required','agent_archived'].includes(error.message)
  ? agentReleaseStatus(error.message) : serviceError(error));
}

async function agentStudioView(main,selected=null,tab='build'){
 const list=await api('/v2/agents');
 const a=selected?await api('/v2/agents/'+selected):null;
 main.innerHTML=heading(studioLabel,sv('أنشئ دليل العمل، اختبر الإجابات، ثم اختر قناة التشغيل.','Build a playbook, test its answers, then select a channel.'),studioButton('agent-new',sv('إنشاء وكيل','Create agent'),false))+
 `<div class="agent-shell"><aside class="agent-list"><p>${sv('عمليات هذا الشهر','Runs this month')} <bdi>${list.usage.runs} / ${list.policy.monthly_runs}</bdi></p>${list.agents.map(x=>`<button type="button" class="agent-item ${x.id===selected?'selected':''}" data-agent="${esc(x.id)}"><strong>${esc(x.name)}</strong><small>${aw(x.state)}${x.published?' · v'+x.published:''}</small></button>`).join('')}</aside>
 <section class="agent-board"><div id="agent-body"></div></section></div>`;
 let flushBuild=null;
 const refresh=async(id=selected,key=tab)=>{if(flushBuild)await flushBuild();await agentStudioView(main,id,key)};
 const click=(id,fn)=>{main.querySelector('#'+id).onclick=studioActions(main,fn)};
 async function createAgent(preset=''){
  const root=main.querySelector('#agent-body');
  if(flushBuild){await flushBuild();flushBuild=null}
  root.innerHTML='<h2>'+sv('وكيل جديد','New agent')+'</h2>'+studioForm('create-agent',
   select('preset',sv('قالب البداية','Starting template'),[['',sv('مسودة فارغة','Blank draft')],...Object.entries(agentPresets).map(([key,p])=>[key,p.name])])+
   field('name',sv('اسم الوكيل','Agent name'))+area('instructions',sv('تعليمات الصياغة','Editorial instructions'),'',false),sv('إنشاء المسودة','Create draft'));
  const form=root.querySelector('form');
  form.elements.preset.onchange=()=>{const p=agentPresets[form.elements.preset.value];form.elements.name.value=p?.name||'';form.elements.instructions.value=p?.instructions||''};
  form.elements.preset.value=preset;form.elements.preset.onchange();root.scrollIntoView({block:'start'});
  bindForm(form,async ({preset,name,instructions})=>{
   const p=agentPresets[preset],draft={name,instructions,tone:p?.tone||'professional',handover_terms:p?.terms||[]};
   try{
    const r=await send('/v2/agents','POST',draft);
    if(main.isConnected) await refresh(r.id,'build');
   }catch(error){error.message=agentStudioError(error);throw error}
  });
 }
 click('agent-new',()=>createAgent());
 for(const el of main.querySelectorAll('[data-agent]'))el.onclick=studioActions(main,()=>refresh(el.dataset.agent,'build'));
 const root=main.querySelector('#agent-body');
 if(!a){
  const shell=main.querySelector('.agent-shell');
  shell.classList.add('directory-shell');
  const side=shell.querySelector('.agent-list');
  side.innerHTML='<div class="studio-tools"><input type="search" class="search" id="agent-search" placeholder="'+sv('ابحث عن وكيل…','Search agents…')+'" aria-label="'+sv('بحث الوكلاء','Search agents')+'"><small>'+sv('عمليات هذا الشهر','Runs this month')+' <bdi>'+list.usage.runs+' / '+list.policy.monthly_runs+'</bdi></small></div><div class="catalog-grid" id="agent-index"></div>';
  const index=side.querySelector('#agent-index');
  function draw(){
    const q=side.querySelector('input').value.toLowerCase().trim(),items=list.agents.filter(x=>x.name.toLowerCase().includes(q));
    index.innerHTML=items.map(x=>uiCard(`<div class="card-line"><span class="tile-icon violet">${icon('ai-assistant')}</span>${uiBadge(aw(x.state),x.state)}</div>
      <h2>${esc(x.name)}</h2><p>${sv('إصدار المسودة','Draft revision')} ${x.revision}</p>
      <button type="button" class="light" data-agent="${esc(x.id)}">${sv('فتح الوكيل','Open agent')}</button>`,'catalog-card')).join('')||'<p class="directory-empty">'+(q?sv('لا توجد نتائج','No results'):sv('ابدأ بأحد النماذج أدناه لإنشاء وكيلك الأول.','Choose a template below to create your first agent.'))+'</p>';
    index.querySelectorAll('[data-agent]').forEach(b=>b.onclick=studioActions(main,()=>refresh(b.dataset.agent)));
  }
  side.querySelector('input').oninput=draw;draw();
  root.innerHTML='<h2>'+sv('نماذج الوكلاء الجاهزة','Agent templates')+'</h2><div class="catalog-grid">'+Object.entries(agentPresets).map(([key,p],i)=>'<article class="catalog-card"><span class="tile-icon '+['violet','blue','mint'][i%3]+'">'+icon(['customer-support','analytics','messages','calendar','workflow','bot'][i])+'</span><h3>'+p.name+'</h3><p>'+p.instructions+'</p><button class="light" data-preset="'+key+'">'+sv('استخدام النموذج','Use template')+'</button></article>').join('')+'</div>';
  root.querySelectorAll('[data-preset]').forEach(b=>b.onclick=studioActions(main,()=>createAgent(b.dataset.preset)));
  return;
 }
 root.before(Object.assign(document.createElement('h2'),{textContent:a.name}));
 const release=document.createElement('div');
 release.className='agent-release';
 release.innerHTML=uiBadge(aw(a.state),a.state)+
  '<span>'+sv('مراجعة المسودة','Draft revision')+' <bdi data-draft-revision>'+a.revision+'</bdi></span>'+
  (a.published ? '<span>'+sv('النسخة المنشورة','Published version')+' <bdi>v'+a.published+'</bdi></span>' : '')+
  '<span data-agent-release>'+esc(agentReleaseStatus(a.publish_status))+'</span>';
 root.before(release);
 const tabs=['build','knowledge','actions','rules','playground','deploy','analytics'];
 root.before(viewSwitch(studioLabel,tabs.map(key=>({
  text:aw(key),selected:key===tab,choose:studioActions(main,async ()=>{
   await refresh(selected,key);
   if (document.activeElement===document.body) main.querySelector('.agent-tabs [aria-pressed=true]')?.focus({preventScroll:true});
  })
 })),'agent-tabs'));
 const base='/v2/agents/'+a.id,cfg=a.draft;
 const save=async value=>{await send(base,'PUT',{revision:a.revision,config:value});await refresh()};
 if(tab==='build'){
  root.innerHTML=studioForm('agent-build',field('name',sv('اسم الوكيل','Agent name'),'text',cfg.name)+area('instructions',sv('تعليمات الصياغة للمساعد','Copilot editorial playbook'),cfg.instructions,false)+select('language',sv('اللغة','Language'),[['auto',sv('لغة العميل','Customer language')],['ar','العربية'],['en','English']],cfg.language)+select('tone',sv('النبرة','Tone'),[['professional',sv('مهنية','Professional')],['friendly',sv('ودية','Friendly')],['concise',sv('مختصرة','Concise')]],cfg.tone)+area('terms',sv('عبارات التحويل للموظف، كل عبارة في سطر','Handover phrases, one per line'),cfg.handover_terms.join('\n'),false)+select('follow',sv('إنشاء مهمة عند طلب المتابعة','Create a task when follow-up is requested'),[['0',sv('معطل','Off')],['1',sv('مسموح','Allowed')]],String(Number(cfg.tools.includes('followup')))),sv('حفظ المسودة','Save draft'));
  flushBuild=wirePlaybook(root.querySelector('form'),cfg,a.revision,base);
 }else if(tab==='knowledge'){
  root.innerHTML=cfg.sources.map((s,i)=>`<details class="source-row"><summary>${esc(s.title)}</summary><p>${esc(s.answer)}</p><button type="button" class="light" data-remove="${i}">${sv('إزالة من المسودة','Remove from draft')}</button></details>`).join('')+studioForm('agent-source',field('title',sv('سؤال معتمد','Approved question'))+area('answer',sv('الإجابة المعتمدة','Approved answer'))+area('aliases',sv('صيغ أخرى للسؤال، كل صيغة في سطر','Alternative questions, one per line'),'',false),sv('إضافة إلى المعرفة','Add to knowledge'));
  root.querySelectorAll('[data-remove]').forEach(el=>el.onclick=studioActions(root,()=>save({...cfg,sources:cfg.sources.filter((_,i)=>i!==Number(el.dataset.remove))})));
  bindForm(root.querySelector('form'),d=>save({...cfg,sources:[...cfg.sources,{title:d.title,answer:d.answer,aliases:d.aliases.split('\n').map(x=>x.trim()).filter(Boolean)}]}));
  await mountKnowledge(root,cfg,save,refresh);
 }else if(tab==='actions'){
  await agentToolsView(root,cfg,save,refresh,list.policy);
 }else if(tab==='rules'){
  await renderRules(root,cfg,save);
 }else if(tab==='playground'){
  renderAgentPlayground(root,a,base);
 }else if(tab==='deploy'){
  root.innerHTML=`<p>${sv('النسخة المنشورة','Published version')} <bdi>${a.published||'—'}</bdi> · ${aw(a.state)}</p>`+studioButton('agent-publish',sv('نشر المسودة المختبرة','Publish tested draft'),false)+studioButton('agent-pause',sv('إيقاف التشغيل','Pause agent'))+studioButton('agent-archive',sv('أرشفة','Archive'))+
   (a.versions.length?studioForm('agent-restore',select('version',sv('الإصدارات','Versions'),a.versions.map(v=>[v.version,'v'+v.version+' · '+date(v.created_at)])),sv('استعادة كمسودة','Restore as draft')):'')+
   (list.accounts.length&&list.policy.live_enabled&&a.state==='published'?studioForm('agent-route',select('account_id',sv('حساب القناة','Channel account'),list.accounts.map(c=>[c.id,c.label+' · '+c.channel]))+select('mode',sv('وضع التشغيل','Operating mode'),agentOpts(['suggest','internal','auto','hybrid'])),sv('ربط الحساب','Connect account')):`<p>${sv('يتطلب الربط إصدارًا منشورًا وحساب قناة متحققًا وإتاحة التشغيل من مدير المنصة.','Live routing requires a published version, a verified channel and workspace authorization.')}</p>`)+a.deployments.map(d=>`<p>${esc(d.label)} · ${aw(d.mode)} <button class="light small" data-unbind="${esc(d.account_id)}">${sv('فصل','Disconnect')}</button></p>`).join('');
  main.querySelector('#agent-publish').disabled=a.publish_status!=='ready';
  click('agent-publish',async()=>{
   try{await send(base+'/publish','POST',{revision:a.revision});await refresh()}
   catch(error){error.message=agentStudioError(error);throw error}
  });
  for(const action of ['pause','archive'])click('agent-'+action,async()=>{await send(base+'/state','POST',{action,revision:a.revision});await refresh()});
  if(root.querySelector('#agent-restore')){const preview=document.createElement('details');preview.innerHTML='<summary>'+sv('مقارنة بالمسودة','Compare with draft')+'</summary><pre class="document-preview"></pre>';root.querySelector('#agent-restore').after(preview);preview.ontoggle=async()=>{if(!preview.open)return;try{const v=root.querySelector('#agent-restore select').value;const diff=await api(base+'/versions/'+v);preview.querySelector('pre').textContent=Object.keys(diff).length?JSON.stringify(diff,null,2):sv('لا توجد اختلافات','No differences')}catch(e){preview.querySelector('pre').textContent=serviceError(e)}}}
  if(root.querySelector('#agent-restore'))bindForm(root.querySelector('#agent-restore'),async d=>{await send(base+'/state','POST',{action:'restore',version:Number(d.version),revision:a.revision});await refresh(selected,'build')});
  if(root.querySelector('#agent-route'))bindForm(root.querySelector('#agent-route'),async d=>{await send(base+'/deployment','PUT',d);await refresh()});
  root.querySelectorAll('[data-unbind]').forEach(el=>el.onclick=studioActions(root,async()=>{await send(base+'/deployment/'+el.dataset.unbind,'DELETE',{});await refresh()}));
 }else{
  root.innerHTML='<dl class="agent-usage">'+[
   [sv('عمليات الشركة هذا الشهر','Workspace runs this month'),list.usage.runs+' / '+list.policy.monthly_runs],
   [sv('الرموز الواردة / الصادرة للشركة','Workspace input / output tokens'),list.usage.input_tokens+' / '+list.usage.output_tokens],
   [sv('مرات تحويل هذا الوكيل','Agent handoffs'),a.metrics.find(row=>row.result==='handover')?.count||0]
  ].map(([label,count])=>'<div><dt>'+label+'</dt><dd><bdi>'+count+'</bdi></dd></div>').join('')+'</dl>';
  root.innerHTML+=a.metrics.length?table([sv('النتيجة','Result'),sv('العدد','Count'),sv('متوسط المعالجة','Mean processing time')],a.metrics.map(m=>`<tr><td>${aw(m.result)}</td><td>${m.count}</td><td>${Math.round(m.mean_ms)} ms</td></tr>`)):empty(sv('لم يسجل الوكيل عمليات على القنوات بعد','No channel runs yet'));
  const costs=await api('/v2/agent-costs');if(costs.length)root.innerHTML+=`<h3>${sv('استهلاك الشركة هذا الشهر','Workspace usage this month')}</h3>`+table([sv('النموذج','Model'),sv('المهمة','Operation'),sv('رموز الإدخال / الإخراج','Input / output tokens'),sv('التقدير بالدولار','Estimated USD')],costs.map(c=>`<tr><td>${esc(c.model)}</td><td>${esc(c.operation)}</td><td>${esc(c.inputs)} / ${esc(c.outputs)}</td><td>${Number(c.priced)===Number(c.calls)?Number(c.cost).toFixed(6):'—'}</td></tr>`));
  root.innerHTML+=a.activity.length ? '<h3>'+sv('آخر عمليات القنوات','Recent channel runs')+'</h3>'+
   table([sv('الوقت','Time'),sv('الإصدار','Version'),sv('النتيجة','Result'),sv('المصدر','Source'),sv('زمن التنفيذ','Duration'),sv('المحادثة','Conversation')],
    a.activity.map(r=>`<tr><td><bdi>${esc(date(r.created_at))}</bdi></td><td><bdi>v${r.version}</bdi></td>
     <td>${esc(aw(r.result))}</td><td dir="auto">${esc(r.source_title||'—')}</td><td><bdi>${r.elapsed_ms} ms</bdi></td>
     <td>${r.ticket_id ? `<a href="/app/inbox?ticket=${encodeURIComponent(r.ticket_id)}">${sv('فتح المحادثة','Open conversation')}</a>` : '—'}</td></tr>`)) : '';
 }
}

function addInboxControls(main,data,views,list){
 const toolbar=main.querySelector('.inbox-search');
 const advanced=document.createElement('details');
 advanced.className='inbox-options';
 const filterLabel=sv('فلاتر المحادثات','Conversation filters');
 advanced.innerHTML=`<summary class="ws-icon-button" aria-label="${filterLabel}" title="${filterLabel}">${icon('filter')}</summary>`;
 toolbar.append(advanced);
 const controls=document.createElement('div');controls.className='inbox-filters';advanced.append(controls);
 const widths=document.createElement('details');widths.className='inbox-widths';widths.innerHTML='<summary>'+sv('عرض الأعمدة','Column widths')+'</summary><label>'+sv('القائمة','List')+'<input type="range" min="280" max="420" value="320" name="list"></label><label>'+sv('ملف العميل','Customer profile')+'<input type="range" min="280" max="420" value="340" name="profile"></label>';advanced.append(widths);
 for(const range of widths.querySelectorAll('input')){const key='labbily-inbox-'+range.name;try{range.value=localStorage.getItem(key)||range.value}catch{}const resize=()=>main.querySelector('.service-workspace').style.setProperty('--inbox-'+range.name,Number(range.value)+'px');resize();range.oninput=()=>{resize();try{localStorage.setItem(key,range.value)}catch{}}}
 const channels=[['',sv('كل القنوات','All channels')],['whatsapp','WhatsApp'],['messenger','Messenger'],
  ['instagram','Instagram'],['snapchat','Snapchat'],['tiktok','TikTok'],['webchat',sv('دردشة الموقع','Website chat')]];
 const scopeOptions=[['all',sv('الكل','All')],['mine',sv('محادثاتي','Mine')],['unread',sv('غير مقروء','Unread')],['unassigned',sv('غير مسند','Unassigned')],['human',sv('للموظفين','Human-owned')],['snoozed',sv('مؤجل','Snoozed')],['not_replied',sv('بانتظار ردنا','Not replied')],['ai',sv('مع الذكاء الاصطناعي','With AI')],['archived',sv('المؤرشفة','Archived')]];
 const people=[['',sv('أي مسؤول','Any assignee')],['none',sv('غير مسند','Unassigned')],...(inboxPeople||[]).map(p=>[p.id,p.name])];
 controls.innerHTML=select('scope',sv('العرض','View'),scopeOptions)+select('channel',sv('القناة','Channel'),channels)+field('team_filter',sv('اسم الفريق','Team name'),'text','',false)+select('assignee',sv('المسؤول','Assignee'),people)+field('tag',sv('وسم العميل','Customer tag'),'text','',false)+select('order',sv('الترتيب','Sort'),[['recent',sv('الأحدث','Newest first')],['oldest',sv('الأقدم','Oldest first')]])+select('saved_view',sv('فلاتري','My filters'),[['','—'],...views.map(v=>[v.id,v.name])])+studioButton('save-inbox-view',sv('حفظ الفلتر','Save filter'))+(me.role!=='sales'?studioButton('inbox-bulk',sv('إجراء جماعي','Bulk action')):'')+button('legacy-inbox',sv('سجل V1','V1 archive'),'light small');
 // The filter sheet covers the list; its header closes it, as does Escape.
 const sheetHead=document.createElement('header');sheetHead.className='sheet-head';
 sheetHead.innerHTML=`<h3>${filterLabel}</h3><button type="button" class="ws-icon-button" data-sheet-close aria-label="${sv('إغلاق','Close')}">${icon('close')}</button>`;
 sheetHead.querySelector('button').onclick=()=>{advanced.open=false;advanced.querySelector('summary').focus()};
 advanced.addEventListener('keydown',event=>{if(event.key==='Escape'&&advanced.open){event.stopPropagation();advanced.open=false;advanced.querySelector('summary').focus()}});
 const stateLabel=document.createElement('label');stateLabel.className='field';stateLabel.append(sv('الحالة','Status'),main.querySelector('#service-state'));controls.prepend(stateLabel);
 advanced.append(widths);controls.before(sheetHead);
 main.querySelector('#service-search').oninput=list;main.querySelector('#service-state').onchange=list;
 const scope=controls.querySelector('[name=scope]'),saved=controls.querySelector('[name=saved_view]');
 const channel=controls.querySelector('[name=channel]');
 const team=controls.querySelector('[name=team_filter]'),order=controls.querySelector('[name=order]');
 const owner=controls.querySelector('[name=assignee]'),tag=controls.querySelector('[name=tag]');tag.maxLength=80;
 const search=main.querySelector('#service-search'),status=main.querySelector('#service-state');
 function edited(){saved.value='';list()}
 search.maxLength=100;team.maxLength=120;
 search.oninput=team.oninput=tag.oninput=edited;
 status.onchange=scope.onchange=channel.onchange=order.onchange=owner.onchange=edited;
 saved.onchange=()=>{
  const v=views.find(v=>v.id===saved.value);
  if(!v) return;
  search.value=v.criteria.query;status.value=v.criteria.status;scope.value=v.criteria.scope;
  team.value=v.criteria.team||'';order.value=v.criteria.order||'recent';channel.value=v.criteria.channel||'';
  owner.value=v.criteria.assignee||'';tag.value=v.criteria.tag||'';
  list();
 };
 controls.querySelector('#save-inbox-view').onclick=()=>modal(sv('حفظ فلتر','Save filter'),field('name',sv('اسم الفلتر','Filter name')),
  d=>send('/v2/inbox-views','POST',{name:d.name,criteria:{scope:scope.value,channel:channel.value,team:team.value.trim(),
   order:order.value,status:status.value,query:search.value.trim(),assignee:owner.value,tag:tag.value.trim()}}));
 if(controls.querySelector('#inbox-bulk'))controls.querySelector('#inbox-bulk').onclick=()=>{
  // IN-11: up to 100 visible conversations; the server reports each item.
  const visible=[...main.querySelectorAll('.service-ticket')].map(x=>data.find(t=>t.id===x.dataset.ticket)).filter(Boolean).slice(0,100);
  if(!visible.length)return;
  const actions=[['take',sv('تولّي المحادثات','Take ownership')],['assign',sv('إسناد إلى','Assign to')],['read',sv('تعليم كمقروءة','Mark as read')],
   ['tag_add',sv('إضافة وسم للعميل','Add customer tag')],['tag_remove',sv('إزالة وسم','Remove customer tag')],['archive',sv('أرشفة','Archive')],
   ['unarchive',sv('إلغاء الأرشفة','Unarchive')],['wake',sv('إنهاء التأجيل','Clear snooze')],['close',sv('إغلاق','Close')]];
  const fields='<fieldset><legend>'+sv('اختر المحادثات','Select conversations')+'</legend><label class="bulk-choice"><input type="checkbox" data-bulk-all>'+sv('تحديد الكل','Select all')+'</label>'+visible.map((t,i)=>`<label class="bulk-choice"><input type="checkbox" name="ticket_${i}"><bdi>${esc(t.name)}</bdi></label>`).join('')+'</fieldset>'+
   select('action',sv('الإجراء','Action'),actions)+select('assignee_id',sv('المسؤول عند الإسناد','Assignee when assigning'),[['',sv('بدون مسؤول','Nobody')],...(inboxPeople||[]).map(p=>[p.id,p.name])])+
   field('tag',sv('الوسم','Tag'),'text','',false)+field('resolution',sv('سبب الإغلاق','Closure reason'),'text','',false);
  modal(sv('إجراء جماعي','Bulk action'),fields,async d=>{
   const tickets=visible.flatMap((t,i)=>d['ticket_'+i]?[{id:t.id,version:t.version}]:[]);
   if(!tickets.length)throw new Error(sv('اختر محادثة واحدة على الأقل.','Select at least one conversation.'));
   const result=await send('/v2/inbox-actions','POST',{tickets,action:d.action,resolution:d.resolution,assignee_id:d.assignee_id,tag:d.tag,partial:true});
   const refused=(result.items||[]).filter(item=>item.result!=='updated').length;
   toast(sv(`تم تحديث ${result.updated}`,`Updated ${result.updated}`)+(refused?sv(` · تعذّر ${refused} (تغيرت أو لا يمكن الوصول إليها)`,` · ${refused} skipped (changed or unavailable)`):''));
  });
  const all=document.querySelector('dialog [data-bulk-all]');
  if(all)all.onchange=()=>document.querySelectorAll('dialog .bulk-choice input[name^=ticket_]').forEach(box=>{box.checked=all.checked});
 };
}
function inboxTicketActions(main,t,latest){
 // P8e-R: ownership, archive and snooze live in the conversation's overflow menu.
 const slot=main.querySelector('#thread-actions');
 if(!slot)return;
 const add=(label,glyph,run)=>{const b=document.createElement('button');b.type='button';b.innerHTML=icon(glyph)+esc(label);slot.append(b);b.onclick=run;return b};
 const change=(label,glyph,action,extra={})=>add(label,glyph,studioActions(slot,async()=>{await send('/v2/inbox-actions','POST',{action,tickets:[{id:t.id,version:latest().version}],...extra});if(main.isConnected) await renderDashboard('inbox')}));
 if(!t.automation_paused||!t.assignee_id)change(sv('تولّي المحادثة','Take ownership'),'user-profile','take');
 if(t.automation_paused&&me.role!=='sales')change(sv('إعادة المحادثة إلى الأتمتة','Release to automation'),'automation','resume');
 if(me.role!=='sales')change(t.archived_at?sv('إلغاء الأرشفة','Unarchive'):sv('أرشفة المحادثة','Archive conversation'),'history',t.archived_at?'unarchive':'archive');
 if(t.snoozed_until>Date.now()/1000)change(sv('إنهاء التأجيل','Clear snooze'),'clock','wake');
 else add(sv('تأجيل المحادثة','Snooze conversation'),'clock',()=>modal(sv('تأجيل المحادثة','Snooze conversation'),field('until',sv('حتى','Until'),'datetime-local'),d=>send('/v2/inbox-actions','POST',{action:'snooze',tickets:[{id:t.id,version:latest().version}],until:Math.floor(new Date(d.until).getTime()/1000)})));
}
async function renderRules(root,cfg,save){
 const rules=cfg.rules||[];
 const fields=[['text',sv('نص الرسالة','Message contains')],['channel',sv('القناة','Channel')],['language',sv('اللغة','Language')],['priority',sv('الأولوية','Priority')]];
 const actions=[['knowledge',aw('knowledge')],...agentOpts(['handover','followup','availability','order','webhook','workflow'])];
 root.innerHTML=`<p>${sv('تُقيَّم القواعد بالترتيب عند وصول الرسالة. اسحب لتغيير الترتيب أو استخدم الأسهم.','Rules run in order on incoming messages. Drag or use the arrows to reorder.')}</p>`+rules.map((r,i)=>`<div draggable="true" data-rule="${i}" class="rule-block"><strong>${esc(fields.find(f=>f[0]===r.field)?.[1])} · ${esc(r.value)}</strong><span>↳ ${aw(r.action)} · ${sv('وإلا','Else')} ${r.otherwise==='continue'?sv('القاعدة التالية','Next rule'):aw(r.otherwise)}</span><div><button class="light small" data-move="-1" aria-label="${sv('أعلى','Move up')}" ${i===0?'disabled':''}>↑</button><button class="light small" data-move="1" aria-label="${sv('أسفل','Move down')}" ${i===rules.length-1?'disabled':''}>↓</button><button class="light small" data-remove-rule>${sv('إزالة','Remove')}</button></div></div>`).join('')+
 studioForm('rule-form',select('field',sv('إذا كان','If'),fields)+field('value',sv('القيمة','Value'))+select('action',sv('نفّذ','Then'),actions)+select('otherwise',sv('وإلا','Else'),[['continue',sv('القاعدة التالية','Next rule')],...agentOpts(['knowledge','handover'])]),sv('إضافة قاعدة للمسودة','Add draft rule'));
 const move=(i,j)=>{if(i===j||j<0||j>=rules.length)return;const next=[...rules];next.splice(j,0,...next.splice(i,1));return save({...cfg,rules:next})};
 let from=null;
 root.querySelectorAll('[data-rule]').forEach(el=>{
  const i=Number(el.dataset.rule);el.ondragstart=()=>{from=i};el.ondragover=e=>e.preventDefault();el.ondrop=async e=>{e.preventDefault();if(from!==null)try{await move(from,i)}catch(err){toast(err.message)}from=null};
  el.querySelectorAll('[data-move]').forEach(b=>b.onclick=studioActions(root,()=>move(i,i+Number(b.dataset.move))));
  el.querySelector('[data-remove-rule]').onclick=studioActions(root,()=>save({...cfg,rules:rules.filter((_,n)=>i!==n)}));
 });
 bindForm(root.querySelector('form'),r=>save({...cfg,rules:[...rules,r]}));
}
async function agentToolsView(root,cfg,save,refresh,policy){
 const [connections,approvals,flows]=await Promise.all([api('/v2/agent-connections'),api('/v2/agent-approvals'),api('/v2/workflows')]);
 const subflows=[['',sv('اختر','Choose')],...flows.filter(f=>f.format==='graph'&&f.active_trigger==='subflow:'+f.id).map(f=>[f.id,f.name])];
 const yesno=[['0',sv('معطل','Off')],['1',sv('مسموح','Allowed')]];
 root.innerHTML=(policy.external_enabled ? '' : '<p class="agent-simulation-note">'+sv(
  'مطابقة النموذج الخارجي تتطلب إتاحة المعالجة من مدير المنصة.',
  'External model matching requires approval from the platform administrator.')+'</p>')+studioForm('allowed-tools',select('model_routing',sv('استخدام النموذج المعتمد لمطابقة الأسئلة غير المعروفة','Use the approved model to match unfamiliar questions'),yesno,String(Number(!!cfg.model_routing)))+['followup','availability','order','webhook','workflow'].map(k=>select(k,aw(k),yesno,String(Number(cfg.tools.includes(k))))).join('')+select('workflow_id',sv('سير العمل المسموح (مسار فرعي منشور)','Allowed workflow (published sub-workflow)'),subflows,cfg.workflow_id||'')+select('workflow_approval',sv('موافقة موظف قبل التشغيل','Staff approval before it starts'),[['1',sv('مطلوبة','Required')],['0',sv('غير مطلوبة','Not required')]],String(Number(cfg.workflow_approval!==false))),sv('حفظ صلاحيات المسودة','Save draft permissions'))+
 `<h3>${sv('الأنظمة المرتبطة بالشركة','Workspace connections')}</h3>`+connections.map(c=>`<p><strong>${aw(c.kind)}</strong> · <bdi>${esc(c.endpoint)}</bdi> ${me.role==='admin'?`<button type="button" class="light" data-disconnect="${esc(c.kind)}">${sv('فصل','Disconnect')}</button>`:''}</p>`).join('')+
 (me.role==='admin'?studioForm('connect-tool',select('kind',sv('نوع الاستعلام','Lookup type'),agentOpts(['availability','order','webhook']))+field('endpoint',sv('رابط واجهة القراءة HTTPS','Read-only HTTPS endpoint'),'url')+`<label class="field">${sv('رمز القراءة أو مفتاح توقيع Webhook','Read token or webhook signing secret')}<input type="password" autocomplete="off" name="token"></label>`,sv('حفظ الاتصال','Save connection')):'');
 const queue=document.createElement('div');root.append(queue);
 if(approvals.length)queue.innerHTML='<h3>'+sv('موافقات الإجراءات','Action approvals')+'</h3>'+approvals.map(j=>`<div class="source-row"><b>${esc(j.name)}</b> · ${aw(j.job_type||'webhook')} · <bdi>${esc(j.ticket_id)}</bdi><p>${j.job_type==='workflow'?esc(flows.find(f=>f.id===cfg.workflow_id)?.name||'—'):esc(connections.find(c=>c.kind==='webhook')?.endpoint||'—')}</p>${j.state==='approval'?'<button class="light" data-yes="'+esc(j.id)+'">'+sv('موافقة على الإرسال','Approve dispatch')+'</button><button class="light" data-no="'+esc(j.id)+'">'+sv('رفض','Decline')+'</button>':sv('الحصيلة غير مؤكدة؛ راجع النظام المستلم','Outcome unknown. Reconcile with the receiver.')}</div>`).join('');
 queue.querySelectorAll('button').forEach(b=>b.onclick=studioActions(queue,async()=>{await send('/v2/agent-approvals/'+(b.dataset.yes||b.dataset.no),'POST',{approve:!!b.dataset.yes});await refresh()}));
 bindForm(root.querySelector('#allowed-tools'),d=>save({...cfg,model_routing:d.model_routing==='1',tools:['followup','availability','order','webhook','workflow'].filter(k=>d[k]==='1'),workflow_id:d.workflow_id||'',workflow_approval:d.workflow_approval!=='0'}));
 if(root.querySelector('#connect-tool'))bindForm(root.querySelector('#connect-tool'),async d=>{await send('/v2/agent-connections/'+d.kind,'PUT',{endpoint:d.endpoint,token:d.token});await refresh()});
 root.querySelectorAll('[data-disconnect]').forEach(b=>b.onclick=studioActions(root,async()=>{await send('/v2/agent-connections/'+b.dataset.disconnect,'DELETE',{});await refresh()}));
}
function wirePlaybook(form,initial,revision,base){
 const out=document.createElement('small');out.setAttribute('role','status');form.append(out);
 let timer,saving=Promise.resolve(),signature=null;
 const routeSignal=routeReads.signal;
 routeSignal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
 const release=form.closest('.agent-board').querySelector('[data-agent-release]');
 form.elements.name.maxLength=180;
 form.elements.instructions.maxLength=3000;
 const collect=()=>{const d=formData(form);return {...initial,name:d.name,instructions:d.instructions,language:d.language,tone:d.tone,handover_terms:d.terms.split('\n').map(x=>x.trim()).filter(Boolean),tools:[...initial.tools.filter(k=>k!=='followup'),...(d.follow==='1'?['followup']:[])]}};
 signature=JSON.stringify(collect());
 const flush=()=>{
  clearTimeout(timer);
  saving=saving.catch(()=>{}).then(async()=>{
   const config=collect(),next=JSON.stringify(config);
   if(signature===next || routeSignal.aborted || !form.isConnected)return;
   if(!form.reportValidity())throw Error(sv('أكمل الحقول المطلوبة','Complete required fields'));
   out.classList.add('loading-inline');out.textContent=sv('جارٍ حفظ المسودة…','Saving draft…');
   try{const r=await send(base,'PUT',{revision,config});revision=r.revision;signature=next;out.textContent=sv('حُفظت المسودة','Draft saved');release.textContent=agentReleaseStatus('test_current_draft_first');form.closest('.agent-board')?.querySelector('[data-draft-revision]').replaceChildren(String(revision))}
   catch(e){e.message=agentStudioError(e);out.textContent=e.message;throw e}
   finally{out.classList.remove('loading-inline')}
  });return saving;
 };
 form.addEventListener('input',()=>{clearTimeout(timer);out.textContent=sv('تغييرات في المسودة','Draft changes');timer=setTimeout(()=>flush().catch(()=>{}),900)});
 bindForm(form,flush);return flush;
}
async function mountKnowledge(root,cfg,save,refresh){
 const docs=await api('/v2/agent-knowledge');
 const block=document.createElement('section');block.className='agent-library';root.append(block);
 block.innerHTML=`<h3>${sv('مكتبة الشركة','Workspace library')}</h3>`+docs.map(d=>`<details class="source-row" data-doc="${esc(d.id)}"><summary>${esc(d.title)} · ${d.status==='approved'?sv('معتمد','Approved'):sv('قيد المراجعة','Needs review')}</summary><div></div></details>`).join('')+
 studioForm('import-source',field('title',sv('عنوان المصدر','Source title'))+area('text',sv('نص المقالة','Article text'),'',false)+field('url',sv('أو رابط صفحة عامة','Or a public page URL'),'url','',false)+`<label class="field">${sv('أو ملف PDF أو Word أو نص حتى 1 MB','Or a PDF, Word or text file up to 1 MB')}<input type="file" name="attachment" accept=".pdf,.docx,.txt"></label>`,sv('استيراد للمراجعة','Import for review'));
 block.querySelector('textarea').maxLength=18000;
 for(const element of block.querySelectorAll('[data-doc]')){
  element.ontoggle=async()=>{
   const pane=element.querySelector('div');if(!element.open||pane.children.length)return;
   try{
    const doc=await api('/v2/agent-knowledge/'+element.dataset.doc);pane.innerHTML=`<p>${sv('الفهرس الدلالي','Semantic index')}: ${esc(doc.index_state||'none')}${doc.sync_error?' · '+esc(doc.sync_error):''}</p><pre class="document-preview">${esc(doc.content)}</pre>`;
    const action=(txt,fn)=>{const b=document.createElement('button');b.type='button';b.className='light small';b.textContent=txt;b.onclick=studioActions(pane,fn);pane.append(b)};
    if(doc.status!=='approved')action(sv('اعتماد النص المعروض','Approve this text'),async()=>{await send('/v2/agent-knowledge/'+doc.id+'/approve','POST',{checksum:doc.checksum});await refresh()});
    const ids=cfg.document_ids||[];
    if(doc.status==='approved'||ids.includes(doc.id))action(ids.includes(doc.id)?sv('فصل عن المسودة','Detach from draft'):sv('استخدام في المسودة','Use in draft'),()=>save({...cfg,document_ids:ids.includes(doc.id)?ids.filter(id=>id!==doc.id):[...ids,doc.id]}));
    action(sv('فهرسة دلالية','Build semantic index'),async()=>{await send('/v2/agent-knowledge/'+doc.id+'/index','POST',{});await refresh()});
    if(doc.source_url){const selectBox=document.createElement('div');selectBox.innerHTML=select('sync',sv('تكرار المزامنة','Refresh schedule'),[['0',sv('يدوي','Manual')],['24',sv('يومي','Daily')],['168',sv('أسبوعي','Weekly')]],String(doc.sync_hours||0));pane.append(selectBox);selectBox.querySelector('select').onchange=async e=>{try{await send('/v2/agent-knowledge/'+doc.id+'/schedule','PUT',{hours:Number(e.target.value)});toast(tr('تم الحفظ بنجاح'))}catch(err){toast(err.message)}}}
    if(doc.source_url)action(sv('مزامنة الصفحة','Refresh page'),async()=>{await send('/v2/agent-knowledge/'+doc.id+'/refresh','POST',{});await refresh()});
    action(sv('حذف المصدر','Delete source'),async()=>{if(!confirm(sv('حذف هذا المصدر نهائيًا؟','Delete this source permanently?')))return;try{await send('/v2/agent-knowledge/'+doc.id,'DELETE',{})}catch(e){toast(agentStudioError(e));return}await refresh()});
   }catch(e){pane.textContent=serviceError(e)}
  };
 }
 const form=block.querySelector('#import-source');bindForm(form,async d=>{
  const file=form.elements.attachment.files[0];
  if(file&&file.size>1048576)throw Error(sv('حد الملف 1 MB','File limit is 1 MB'));
  const encoded=file?await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.slice(r.result.indexOf(',')+1));r.onerror=no;r.readAsDataURL(file)}):'';
  await send('/v2/agent-knowledge/import','POST',{title:d.title,text:d.text,url:d.url,filename:file?.name||'',encoded});await refresh();
 });
}
