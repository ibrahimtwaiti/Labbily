'use strict';
const flowTriggers={
  contact_created:sv('إنشاء جهة اتصال','Contact created'),manual:sv('تشغيل يدوي','Manual'),opened:sv('فتح المحادثة','Conversation opened'),closed:sv('إغلاق المحادثة','Conversation closed'),
  field_changed:sv('تغيير بيانات عميل مرتبط','Linked customer updated'),stage_changed:sv('انتقال مرحلة العميل','Customer stage changed')
};
const flowActions={
  agent:sv('تسليم إلى وكيل القناة','Invoke channel agent'),message:sv('إرسال رسالة','Send message'),question:sv('طرح سؤال وانتظار الرد','Ask and await reply'),
  condition:sv('شرط وتفرع','Condition'),assign:sv('تسليم إلى الفريق','Hand over to team'),tag:sv('إضافة وسم','Add tag'),
  stage:sv('تحديث المرحلة','Change stage'),wait:sv('انتظار بالدقائق','Wait in minutes'),close:sv('إغلاق المحادثة','Close conversation')
};
const flowFields={channel:sv('القناة','Channel'),team:sv('الفريق','Team'),priority:sv('الأولوية','Priority'),
  status:sv('الحالة','Status'),language:sv('اللغة','Language'),office_hours:sv('ضمن ساعات العمل (yes/no)','Within working hours (yes/no)')};
const branchFields={...flowFields,inbound_text:sv('نص الرد الوارد','Inbound reply text')};
const flowTemplates=[
  [sv('ترحيب','Welcome'),'opened',[{action:'message',value:sv('أهلًا بك! كيف نقدر نساعدك؟','Welcome! How can we help?')}]],
  [sv('خارج الدوام','Outside working hours'),'opened',[{action:'condition',field:'office_hours',value:'no',otherwise:3},{action:'message',value:sv('شكرًا لتواصلك. سيراجع الفريق رسالتك عند عودة الدوام.','Thanks for contacting us. Our team will review your message during business hours.')}]],
  [sv('توجيه للفريق','Route to team'),'manual',[{action:'assign',value:'support'}]],
  [sv('تأهيل وتسليم','Qualify and hand over'),'manual',[{action:'question',value:sv('ما الخدمة التي تهمك؟','Which service are you interested in?')},{action:'tag',value:'qualified'},{action:'assign',value:'sales'}]]
];
async function workflowsView(main, ident=null, preset=null) {
  // Graph workflows (schema_version 2) open in the graph builder.
  const loaded=ident?await loadingLayer(main,'builder',()=>api('/v2/workflows/'+ident)):null;
  if(loaded&&!Array.isArray(loaded.draft)){await graphWorkflowView(main,ident);return}
  const [flow,crm,team,groups,studio]=await loadingLayer(main,'builder',()=>Promise.all([loaded,api('/v2/crm/settings'),api('/team'),api('/v2/workspace/team-options'),api('/v2/agents')]));
  const stages=[['new',sv('جديد','New')],['interested',sv('مهتم','Interested')],['payment',sv('بانتظار الدفع','Awaiting payment')],['customer',sv('عميل','Customer')],['uninterested',sv('غير مهتم','Not interested')],...crm.stages.map(s=>[s.id,s.name])];
  const wrap=fn=>studioActions(main,fn);
  let dirty=false;
  main.innerHTML='<section id="flow-board" class="flow-editor"></section>';
  const board=main.querySelector('#flow-board');
  const blank=sv('مسار مخصص','Custom workflow');
  board.innerHTML='<form id="flow-form">'+errorBox+'<header class="flow-bar">'+studioButton('flow-back',sv('سير العمل','Workflows'))+
    field('name',sv('اسم سير العمل','Workflow name'),'text',flow?.name||'')+
    '<span class="flow-state">'+(flow?.active_trigger?sv('نشط','Active'):aw('draft'))+'</span>'+
    '<button type="submit">'+sv('حفظ كمسودة','Save draft')+'</button></header>'+
    '<div class="flow-paper"><div class="flow-controls">'+
    studioIconButton('zoom-in','plus',sv('تكبير','Zoom in'))+'<output id="flow-scale">100%</output>'+studioIconButton('zoom-out','minus',sv('تصغير','Zoom out'))+studioIconButton('zoom-reset','center',sv('إعادة ضبط التكبير','Reset zoom'))+
    studioIconButton('flow-undo','undo',sv('تراجع','Undo'))+studioIconButton('flow-redo','redo',sv('إعادة','Redo'))+'</div><div class="flow-scroll" tabindex="0"><div class="flow-world"><div class="flow-stack">'+
    '<details class="flow-trigger" open><summary><span class="node-icon">'+icon('automation')+'</span><span><small>'+sv('المحفّز','Trigger')+'</small><strong id="trigger-title"></strong></span></summary><div>'+
    select('trigger',sv('عند حدوث','When this happens'),Object.entries(flowTriggers),flow?.trigger_type||'contact_created')+
    (flow?'':select('template',sv('قالب البداية','Starting template'),[['',blank],...flowTemplates.map(([name],i)=>[String(i),name])]))+
    '<fieldset id="flow-gate"></fieldset></div></details><ol class="flow-steps"></ol><span id="flow-end" tabindex="-1">'+sv('نهاية المسار','End of workflow')+'</span>'+studioButton('add-step',sv('إضافة خطوة','Add step'),true,'plus')+
    '</div></div></div></div></form><section id="flow-run"></section>';
  const form=board.querySelector('form'),nodes=form.querySelector('ol'),run=board.querySelector('#flow-run');
  let steps=flow?.draft||[{action:'condition',field:'source',value:'manual',otherwise:2}];
  const crmTrigger=()=>form.elements.trigger.value==='contact_created';
  const sources=[['manual',sv('إدخال يدوي','Manual entry')],['import',sv('استيراد CSV','CSV import')],['channel',sv('قناة تواصل','Messaging channel')]];
  let gate=flow?.gate||{};
  const snapshot=()=>JSON.stringify({name:form.elements.name.value,trigger:form.elements.trigger.value,template:form.elements.template?.value,steps,gate});
  let past=[],future=[],last,scale=100;
  const undo=board.querySelector('#flow-undo'),redo=board.querySelector('#flow-redo');
  function historyControls(){undo.disabled=!past.length;redo.disabled=!future.length}
  function remember(){
    const next=snapshot();
    if(next===last)return;
    past.push(last);if(past.length>60)past.shift();future=[];last=next;dirty=true;historyControls();
  }
  function restore(from,to){
    if(!from.length)return;
    to.push(last);last=from.pop();const state=JSON.parse(last);
    form.elements.name.value=state.name;form.elements.trigger.value=state.trigger;
    if(form.elements.template)form.elements.template.value=state.template;
    gate=state.gate;steps=state.steps;dirty=true;draw();historyControls();
  }
  undo.onclick=()=>restore(past,future);redo.onclick=()=>restore(future,past);
  const viewport=board.querySelector('.flow-scroll'),world=viewport.firstElementChild;
  function center(){viewport.scrollLeft=(world.offsetWidth-viewport.clientWidth)/2;viewport.scrollTop=world.offsetTop+260}
  requestAnimationFrame(center);
  let gesture=null;
  viewport.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('input,select,button,summary,textarea,label,.node-fields'))return;
    gesture={x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    viewport.setPointerCapture(e.pointerId);viewport.classList.add('panning');e.preventDefault();
  };
  viewport.onpointermove=e=>{if(gesture){viewport.scrollLeft=gesture.left+gesture.x-e.clientX;viewport.scrollTop=gesture.top+gesture.y-e.clientY}};
  viewport.onlostpointercapture=()=>{gesture=null;viewport.classList.remove('panning')};
  const labels={'flow-undo':sv('تراجع','Undo'),'flow-redo':sv('إعادة','Redo'),'zoom-in':sv('تكبير','Zoom in'),'zoom-out':sv('تصغير','Zoom out'),'zoom-reset':sv('الحجم الأصلي','Reset zoom')};
  for(const [id,label] of Object.entries(labels)){
    const el=board.querySelector('#'+id);el.title=label;el.setAttribute('aria-label',label);
    if(id.startsWith('zoom'))el.onclick=()=>{scale=id==='zoom-reset'?100:Math.max(60,Math.min(150,scale+(id==='zoom-in'?10:-10)));board.querySelector('.flow-stack').style.zoom=scale+'%';board.querySelector('#flow-scale').textContent=scale+'%';if(id==='zoom-reset')center()};
  }
  board.querySelector('#flow-back').onclick=wrap(async()=>{if(!dirty||await askConfirm(sv('تجاهل تعديلات المسودة؟','Discard draft edits?')))await workflowDirectory(main)});
  form.addEventListener('invalid',e=>{const group=e.target.closest('details');if(group)group.open=true},true);
  function reorder(next,openIndex){
    const destination=new Map();
    for(const step of next.filter(s=>s.action==='condition')){
      const target=steps[step.otherwise-1];
      if(target&&!next.includes(target)){toast(sv('غيّر وجهة الشرط قبل حذف هذه الخطوة','Change the branch destination before removing this step'));return}
      const position=target?next.indexOf(target)+1:next.length+1;
      if(position<=next.indexOf(step)+1){toast(sv('وجهة الشرط يجب أن تلي الشرط','Branch destinations must follow the condition'));return}
      destination.set(step,position);
    }
    destination.forEach((pos,step)=>{step.otherwise=pos});steps=next;draw(openIndex);remember();
  }
  function move(from,to){
    if(to<0||to>=steps.length||from===to)return;
    const next=steps.slice();next.splice(to,0,next.splice(from,1)[0]);reorder(next,to);
    nodes.querySelectorAll('.flow-node summary')[steps.indexOf(next[to])]?.focus();
  }
  const finish=sv('إنهاء','Finish');
  const destination=n=>n>steps.length?finish:sv('الخطوة','Step')+' '+n;
  const variables=['customer.first_name','company.name','conversation.channel','customer.phone','assigned_agent.name','company.business_hours','current_datetime'];
  function editConditions(box,group,isGate){
    const fields=crmTrigger()?[['source',sv('مصدر العميل','Contact source')]]:Object.entries(isGate?flowFields:branchFields);
    const rules=group.conditions||[];
    box.innerHTML='<legend>'+ (isGate?sv('شروط المحفّز','Trigger conditions'):sv('شروط التفرّع','Branch rules'))+'</legend>'+
      (rules.length?select('logic',sv('المطابقة','Match'),[['all',sv('جميع الشروط (AND)','All conditions (AND)')],['any',sv('أي شرط (OR)','Any condition (OR)')]],group.match||'all'):'');
    const logic=box.querySelector('select');
    if(logic)logic.onchange=()=>{group.match=logic.value;remember()};
    rules.forEach((rule,index)=>{
      const row=document.createElement('div');
      row.className='flow-rule';
      row.innerHTML=select('rule-field',sv('الحقل','Field'),fields,rule.field)+field('rule-value',sv('القيمة المطابقة','Matching value'),'text',rule.value)+
        '<button type="button" class="light">'+sv('إزالة الشرط','Remove condition')+'</button>';
      row.querySelector('select').onchange=e=>{rule.field=e.target.value;remember()};
      row.querySelector('input').oninput=e=>{rule.value=e.target.value;remember()};
      row.querySelector('button').onclick=()=>{rules.splice(index,1);editConditions(box,group,isGate);remember()};
      box.append(row);
    });
    const add=document.createElement('button');add.type='button';add.className='light';
    add.textContent=sv('إضافة شرط','Add condition');add.disabled=rules.length>=5;
    add.onclick=()=>{group.conditions=[...rules,{field:fields[0][0],value:''}];editConditions(box,group,isGate);box.querySelector('.flow-rule:last-of-type input')?.focus();remember()};
    box.append(add);
  }
  function focusStep(number){
    const node=nodes.querySelector('[data-step="'+number+'"]');
    if(!node){board.querySelector('#flow-end').focus();return}
    node.querySelector('details').open=true;node.querySelector('summary').focus();
  }
  function drawEdges(){
    nodes.querySelectorAll('.flow-edge,.flow-links').forEach(el=>el.remove());
    for(const [i,step] of steps.entries()){
      if(step.action!=='condition')continue;
      const node=nodes.querySelector('[data-step="'+(i+1)+'"]');
      const links=document.createElement('div');links.className='flow-links';
      for(const [label,target] of [[sv('تطابق','Match'),i+2],[sv('عدم تطابق','No match'),step.otherwise]]){
        const link=document.createElement('button');link.type='button';link.className='light small';
        link.textContent=label+' '+flowArrow()+' '+destination(target);link.onclick=()=>focusStep(target);links.append(link);
      }
      node.append(links);
      if(step.otherwise>i+2 && step.otherwise<=steps.length+1){
        const edge=document.createElement('span');edge.className='flow-edge';edge.setAttribute('aria-hidden','true');
        edge.style.gridRow=(i+1)+' / '+step.otherwise;
        edge.style.setProperty('--edge-lane',(10+i*3)+'px');nodes.append(edge);
      }
    }
  }
  function draw(openIndex=-1){
    board.querySelector('#trigger-title').textContent=flowTriggers[form.elements.trigger.value];
    editConditions(board.querySelector('#flow-gate'),gate,true);
    nodes.replaceChildren();
    steps.forEach((step,i)=>{
      const node=document.createElement('li');node.className='flow-node';
      node.dataset.kind=step.action;node.dataset.sequential=i===0||!['close','agent','assign'].includes(steps[i-1].action);node.dataset.step=i+1;node.style.gridRow=String(i+1);
      node.innerHTML='<details '+(openIndex===i?'open':'')+'><summary><span class="node-icon">'+icon(step.action==='condition'?'workflow':'messages')+'</span><span><small>'+sv('الخطوة','Step')+' '+(i+1)+'</small><strong>'+esc(flowActions[step.action])+'</strong></span></summary><p class="node-description">'+esc(step.value||sv('انقر للإعداد','Click to configure'))+'</p><div class="node-fields">'+select('kind',sv('الخطوة','Step')+' '+(i+1),Object.entries(flowActions).filter(([k])=>!crmTrigger()||['tag','stage','condition'].includes(k)),step.action)+
        (step.action==='condition'?select('match',sv('الحقل','Field'),crmTrigger()?[['source',sv('مصدر جهة الاتصال','Contact source')]]:Object.entries(branchFields),step.field||'channel'):'')+
        (step.action==='condition'&&crmTrigger()?select('value',sv('المصدر','Source'),sources,step.value||'manual'):step.action==='agent'?select('value',sv('الوكيل المنشور المرتبط بالقناة','Published agent deployed to this channel'),[['',sv('اختر وكيلًا','Choose an agent')],...studio.agents.filter(a=>a.state==='published').map(a=>[a.id,a.name])],step.value):step.action==='stage'?select('value',sv('المرحلة','Stage'),stages,step.value||'new'):
        field('value',({wait:sv('عدد الدقائق','Minutes'),assign:sv('اختر موظفًا أو اكتب اسم الفريق','Choose a staff member or type a team name'),close:sv('سبب الإغلاق','Closure reason'),condition:sv('القيمة المطابقة','Matching value')})[step.action]||sv('القيمة أو النص','Value or text'),step.action==='wait'?'number':'text',step.value))+
        (step.action==='condition'?select('otherwise',sv('وجهة عدم التطابق','No-match destination'),Array.from({length:steps.length-i},(_,offset)=>[String(i+2+offset),destination(i+2+offset)]),String(step.otherwise||i+2)):'')+
        '<button type="button" class="light small">'+sv('حذف الخطوة','Remove step')+'</button></div></details>';
      if(step.action==='assign'){
        const entries=document.createElement('datalist');entries.id='flow-assignees-'+i;
        for(const person of team.filter(p=>p.active&&['admin','supervisor','sales'].includes(p.role))){
          const option=document.createElement('option');option.value='user:'+person.id;option.label=person.name;entries.append(option)
        }
        for(const g of groups){const opt=document.createElement('option');opt.value='team:'+g.id;opt.label=g.name;entries.append(opt)}
        node.append(entries);node.querySelector('[name=value]').setAttribute('list',entries.id);
      }
      const inputs=node.querySelectorAll('input,select');
      node.querySelector('[name=kind]').onchange=e=>{steps[i]={action:e.target.value,value:e.target.value==='stage'?'new':''};draw(i);remember()};
      for(const input of inputs){if(input.name==='kind')continue;
        const key=input.name==='match'?'field':input.name;const capture=()=>{step[key]=key==='otherwise'?Number(input.value):input.value};
        capture();input.oninput=()=>{capture();node.querySelector('.node-description').textContent=step.value;if(key==='otherwise')drawEdges();remember()};
      }
      node.querySelector('.node-fields > button').onclick=()=>{reorder(steps.filter((_,index)=>index!==i),-1)};
      const config=node.querySelector('.node-fields');
      if(step.action==='condition'){
        const rules=document.createElement('fieldset');config.prepend(rules);editConditions(rules,step,false);
      }
      if(['message','question'].includes(step.action)){
        const picker=document.createElement('div');
        picker.innerHTML=select('variable',sv('إدراج متغير','Insert variable'),[['',sv('اختر متغيرًا','Choose variable')],...variables.map(v=>[v,v])]);
        picker.querySelector('select').onchange=e=>{
          if(!e.target.value)return;
          const input=config.querySelector('[name=value]');
          input.setRangeText('{{'+e.target.value+'}}',input.selectionStart,input.selectionEnd,'end');
          input.dispatchEvent(new Event('input'));e.target.value='';input.focus();
        };
        config.append(picker);
      }
      const tools=document.createElement('div');tools.className='node-order';
      tools.innerHTML=studioIconButton('move-up-'+i,'arrow-up',sv('تحريك للأعلى','Move earlier'))+studioIconButton('drag-step-'+i,'grip',sv('اسحب لإعادة ترتيب الخطوة','Drag to reorder step'))+studioIconButton('move-down-'+i,'arrow-down',sv('تحريك للأسفل','Move later'));
      const [up,handle,down]=tools.children;up.disabled=i===0;down.disabled=i===steps.length-1;
      up.title=sv('تحريك للأعلى','Move earlier');down.title=sv('تحريك للأسفل','Move later');handle.title=sv('اسحب لإعادة ترتيب الخطوة','Drag to reorder step');
      for(const b of tools.children)b.setAttribute('aria-label',b.title);
      up.onclick=()=>move(i,i-1);down.onclick=()=>move(i,i+1);
      handle.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();handle.setPointerCapture(e.pointerId);node.classList.add('moving')};
      const target=e=>document.elementFromPoint(e.clientX,e.clientY)?.closest('.flow-node');
      handle.onpointermove=e=>{if(!handle.hasPointerCapture(e.pointerId))return;nodes.querySelector('.drop-target')?.classList.remove('drop-target');target(e)?.classList.add('drop-target');
        const bounds=viewport.getBoundingClientRect();if(e.clientY>bounds.bottom-45)viewport.scrollTop+=12;else if(e.clientY<bounds.top+45)viewport.scrollTop-=12};
      handle.onpointerup=e=>{const dest=target(e);if(dest&&nodes.contains(dest))move(i,Number(dest.dataset.step)-1)};
      handle.onlostpointercapture=()=>{node.classList.remove('moving');nodes.querySelector('.drop-target')?.classList.remove('drop-target')};
      node.append(tools);nodes.append(node);
    });
    drawEdges();
  }
  function useTemplate(key){
    const template=key===''?null:flowTemplates[key];
    if(!template)return;
    form.elements.template.value=String(key);gate={};form.elements.name.value=template[0];form.elements.trigger.value=template[1];steps=structuredClone(template[2]);draw();
  }
  if(preset!==null)useTemplate(preset);
  draw();last=snapshot();historyControls();
  form.elements.name.onchange=remember;
  form.elements.name.oninput=()=>{dirty=true};
  form.elements.trigger.onchange=async()=>{
    const previous=JSON.parse(last).trigger;
    if((previous==='contact_created')!==crmTrigger()&&steps.length){
      if(!await askConfirm(sv('تغيير نوع المحفّز يستلزم إعادة إعداد الخطوات. متابعة؟','Switch trigger type and reset the steps?'))){form.elements.trigger.value=previous;return}
      steps=[];gate={};
    }
    draw();remember();
  };
  if(form.elements.template)form.elements.template.onchange=e=>{useTemplate(e.target.value);remember()};
  const add=form.querySelector('#add-step');
  add.onclick=()=>{if(steps.length<12){reorder([...steps,{action:crmTrigger()?'tag':'message',value:''}],steps.length)}else toast(sv('الحد 12 خطوة','Maximum 12 steps'))};
  bindForm(form,async()=>{
    const reached=new Set([0]);
    for(const [index,step] of steps.entries()){
      if(!reached.has(index)){
        focusStep(index+1);throw new Error(destination(index+1)+' · '+sv('لا يصل أي فرع إلى هذه الخطوة','No branch reaches this step'));
      }
      if(step.action==='condition')reached.add(step.otherwise-1);
      if(!['close','agent','assign'].includes(step.action))reached.add(index+1);
    }
    const r=await send('/v2/workflows'+(ident?'/'+ident:''),ident?'PUT':'POST',{name:form.elements.name.value,trigger:form.elements.trigger.value,revision:flow?.revision||0,steps,gate});
    await workflowsView(main,r.id);
  });
  if(!flow)return;
  const base='/v2/workflows/'+ident;
  run.innerHTML='<h3>'+sv('اختبار المسودة','Test draft')+' · v'+flow.revision+'</h3><form class="agent-form" id="simulate-flow">'+errorBox+
    (flow.trigger_type==='contact_created'?select('source',sv('مصدر جهة الاتصال','Contact source'),sources):select('channel',sv('القناة','Channel'),['whatsapp','instagram','messenger'])+select('office_hours',sv('ضمن الدوام','Within working hours'),['yes','no'])+
    field('inbound_text',sv('رد تجريبي','Sample reply'),'text','',false)+field('team',sv('الفريق','Team'),'text','support')+select('priority',sv('الأولوية','Priority'),['normal','low','high','urgent'])+
    select('language',sv('اللغة','Language'),['ar','en'])+select('status',sv('الحالة','Status'),['new','in_progress','waiting_internal','waiting_customer','resolved','closed']))+
    '<button type="submit">'+sv('محاكاة الخطوات','Simulate steps')+'</button></form><div aria-live="polite" id="flow-trace"></div><div class="actions">'+
    button('publish-flow',sv('تفعيل الإصدار المختبَر','Activate tested version'))+(flow.active_trigger?button('pause-flow',sv('إيقاف','Pause'),'light'):'')+'</div>';
  const publish=run.querySelector('#publish-flow');publish.type='button';
  board.querySelector('.flow-bar').append(publish);
  publish.disabled=flow.tested_revision!==flow.revision;
  function saved(){if(dirty)throw new Error(sv('احفظ تعديلات المسودة أولًا','Save draft edits first'))}
  bindForm(run.querySelector('form'),async d=>{
    saved();const result=await send(base+'/simulate','POST',{...d,revision:flow.revision});
    const trace=run.querySelector('#flow-trace');
    trace.replaceChildren();
    const summary=document.createElement('p');
    summary.textContent=result.matched?sv('محاكاة محلية بالبيانات الاختبارية','Dry run with sample data'):sv('شروط المحفّز غير متطابقة','Trigger conditions did not match');
    trace.append(summary);
    const describe=checks=>checks.map(c=>c.field+' = '+c.expected+' ('+c.actual+')').join(' · ');
    if(result.checks.length)summary.append(' · '+describe(result.checks));
    for(const effect of result.effects){
      const row=document.createElement('p'),link=document.createElement('button');
      link.type='button';link.className='light small';link.textContent=effect.step+'. '+flowActions[effect.action];link.onclick=()=>focusStep(effect.step);
      const info=effect.checks?describe(effect.checks)+' · '+(effect.matched?sv('تطابق','Match'):sv('عدم تطابق','No match')):effect.action==='agent'?(studio.agents.find(a=>a.id===effect.value)?.name||effect.value):effect.value;
      row.append(link,' '+info+' '+flowArrow()+' '+(effect.blocked?runLabel(effect.blocked):effect.next?destination(effect.next):finish));trace.append(row);
    }
    if(result.completed)publish.disabled=false;
  });
  for(const action of ['publish','pause']){
    const b=board.querySelector('#'+action+'-flow');if(b)b.onclick=wrap(async()=>{saved();await send(base+'/'+action,'POST',{revision:flow.revision});await workflowsView(main,ident)});
  }
  if(flow.active_trigger==='manual'){
    const tickets=await api('/v2/tickets?limit=100');
    if(tickets.length){const box=document.createElement('div');box.className='service-toolbar';
      box.innerHTML=select('ticket',sv('المحادثة','Conversation'),tickets.map(t=>[t.id,t.name+' · '+t.account_label]))+button('run-manual',sv('تشغيل الإصدار النشط','Run active version'),'light');
      run.append(box);let key=crypto.randomUUID();box.querySelector('select').onchange=()=>{key=crypto.randomUUID()};
      box.querySelector('button').onclick=wrap(async()=>{saved();await send(base+'/tickets/'+box.querySelector('select').value,'POST',{}, {'Idempotency-Key':key});await workflowsView(main,ident)});
    }
  }
  const runLabels={
    pending:sv('بانتظار العامل','Pending'),queued:sv('مجدول','Scheduled'),answer:sv('بانتظار الرد','Awaiting reply'),
    dispatch:sv('بانتظار تأكيد الإرسال','Awaiting dispatch'),done:sv('مكتمل','Completed'),blocked:sv('متعذر','Blocked'),
    rolled_back:sv('أُلغي أثر الخطوة','Rolled back'),stopped:sv('متوقف','Stopped'),failed:sv('فشل','Failed'),manual_control:sv('المحادثة تحت تحكم الموظف','Under staff control'),
    agent_controls_channel:sv('الوكيل مسؤول عن ردود القناة','The agent owns this channel'),
    workflow_already_replied:sv('ردّ المسار على هذه الرسالة بالفعل','Workflow already replied to this message'),
    human_reply:sv('ردّ الموظف','Staff replied'),human_requested:sv('طلب العميل موظفًا','Requested a human'),
    human_control:sv('تولّى الموظف المحادثة','Staff took control'),agent_unavailable_on_channel:sv('الوكيل غير متاح على القناة','Agent unavailable on channel'),
    variable_unavailable:sv('قيمة المتغير غير متاحة','Variable unavailable'),dispatch_outcome_unknown:sv('نتيجة الإرسال غير مؤكدة','Dispatch outcome unknown')
  };
  const runLabel=code=>runLabels[code]||code;
  if(flow.runs.length){
    run.insertAdjacentHTML('beforeend','<h3>'+sv('سجل التنفيذ','Run history')+'</h3>');
    for(const item of flow.runs){
      const entry=document.createElement('details');
      const title=document.createElement('summary');title.textContent=epoch(item.created_at)+' · v'+item.revision+' · '+runLabel(item.state)+' '+runLabel(item.detail);
      entry.append(title);
      for(const event of item.trace||[]){
        const line=document.createElement('p');line.textContent=destination(event.step)+' · '+flowActions[event.action]+' · '+runLabel(event.state);
        if(typeof event.matched==='boolean')line.append(' · '+(event.matched?sv('تطابق','Match'):sv('عدم تطابق','No match')));
        if(event.next)line.append(' '+flowArrow()+' '+destination(event.next));
        if(event.agent_run)line.append(' · '+sv('تشغيل الوكيل','Agent run')+' '+event.agent_run+' · '+event.agent_result);
        if(event.detail)line.append(' · '+runLabel(event.detail));entry.append(line);
      }
      if(item.state==='queued' && item.due_at>Date.now()/1000)entry.append(sv('موعد الاستئناف','Resumes at')+' '+epoch(item.due_at));
      if(!item.trace?.length)entry.append(sv('الموضع المسجل','Recorded position')+' '+item.position);
      run.append(entry);
    }
  }
}
