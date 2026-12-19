'use strict';
// Graph workflow builder (Blueprint AU-02..AU-10). The server registry (/v2/workflow-nodes) defines
// node types, ports and typed fields; the server validates again on save and publish.
const graphRunStates={queued:sv('بالانتظار','Queued'),running:sv('قيد التنفيذ','Running'),waiting:sv('ينتظر','Waiting'),succeeded:sv('اكتمل','Succeeded'),failed:sv('فشل','Failed'),cancelled:sv('أُلغي','Cancelled'),
 ready:sv('جاهز','Ready'),retrying:sv('إعادة محاولة','Retrying'),dead:sv('متوقف نهائيًا','Dead letter')};
const graphTime=v=>v?new Date(v*1000).toLocaleString(LANG==='en'?'en-GB':'ar-SA-u-nu-latn',{dateStyle:'medium',timeStyle:'short',timeZone:orgZone()}):'—';
const graphCategories={trigger:sv('المحفزات','Triggers'),logic:sv('المنطق','Logic'),conversation:sv('المحادثة','Conversation'),crm:sv('العملاء','CRM'),timing:sv('التوقيت','Timing'),flow:sv('مسارات فرعية','Sub-workflows'),ai:sv('الذكاء الاصطناعي','AI')};
const graphNodeNames={
 new_conversation:sv('محادثة جديدة','New conversation'),incoming_message:sv('رسالة واردة','Incoming message'),new_customer:sv('جهة اتصال جديدة','New contact'),
 conversation_status_changed:sv('إغلاق محادثة','Conversation closed'),manual_trigger:sv('تشغيل يدوي','Manual start'),sub_workflow_trigger:sv('بداية مسار فرعي','Sub-workflow start'),
 if_else:sv('شرط','Condition'),switch:sv('توجيه حسب الحالة','Switch'),filter:sv('تصفية','Filter'),parallel_branch:sv('تفرع متوازٍ','Parallel branches'),join:sv('دمج الفروع','Join'),
 stop_execution:sv('إنهاء','End'),send_message:sv('إرسال رسالة','Send message'),send_whatsapp_template:sv('إرسال قالب واتساب','Send WhatsApp template'),wait_for_reply:sv('انتظار رد العميل','Wait for reply'),assign_conversation:sv('إسناد إلى موظف','Assign to a teammate'),
 close_conversation:sv('إغلاق المحادثة','Close conversation'),human_handoff:sv('تحويل لموظف','Hand over to a person'),create_note:sv('ملاحظة داخلية','Internal note'),
 add_tag:sv('إضافة وسم','Add tag'),remove_tag:sv('إزالة وسم','Remove tag'),update_customer_status:sv('تغيير المرحلة','Change stage'),delay:sv('انتظار','Wait'),
 execute_sub_workflow:sv('تشغيل مسار فرعي','Run sub-workflow'),return_result:sv('إرجاع نتيجة','Return result'),run_ai_agent:sv('تشغيل وكيل ذكاء اصطناعي','Run AI agent')};
// P9-R6: translated values for choice fields, condition fields and publish problems.
const graphChoiceNames={all:sv('بعد وصول كل الفروع','When every branch arrives'),any:sv('عند وصول أول فرع','When the first branch arrives')};
const graphFieldLabels={'contact.name':sv('اسم جهة الاتصال','Contact name'),'contact.first_name':sv('الاسم الأول','First name'),'contact.phone':sv('الهاتف','Phone'),'contact.email':sv('البريد الإلكتروني','Email'),
 'contact.tags':sv('الوسوم','Tags'),'contact.stage':sv('المرحلة','Stage'),'contact.marketing_consent':sv('موافقة التسويق','Marketing consent'),'conversation.channel':sv('القناة','Channel'),
 'conversation.status':sv('حالة المحادثة','Conversation status'),'conversation.team':sv('الفريق','Team'),'conversation.priority':sv('الأولوية','Priority'),'conversation.language':sv('اللغة','Language'),
 'conversation.assigned':sv('مسندة','Assigned'),'trigger.text':sv('نص الرسالة','Message text'),'trigger.source':sv('المصدر','Source')};
const graphProblemTexts={
 graph_requires_one_trigger:['أضف محفّزًا واحدًا يبدأ به المسار.','Add one trigger to start the workflow.'],
 graph_unreachable_nodes:['خطوات غير متصلة بالمسار. اربطها أو احذفها.','Some steps are not connected. Link them or delete them.'],
 graph_cycle_not_allowed:['المسار يعود إلى خطوة سابقة، والحلقات غير مسموحة.','The workflow loops back to an earlier step; loops are not allowed.'],
 graph_edge_dangling:['رابط يشير إلى خطوة محذوفة.','A link points to a step that no longer exists.'],graph_edge_invalid:['رابط غير صالح.','A link is not valid.'],
 graph_edge_duplicate:['رابط مكرر بين الخطوتين نفسيهما.','The same link appears twice.'],graph_edge_into_trigger:['لا يمكن الربط إلى محفّز.','Nothing can link into a trigger.'],
 graph_port_unknown:['مخرج لم يعد موجودًا في هذه الخطوة. احذف رابطه.','This step no longer has that output. Remove its link.'],
 join_needs_two_branches:['خطوة الدمج تحتاج فرعين يصلان إليها على الأقل.','A join needs at least two incoming branches.'],
 graph_node_config_invalid:['إعدادات هذه الخطوة غير صالحة.','This step has invalid settings.'],node_config_unknown_field:['في هذه الخطوة إعداد غير معروف.','This step has an unknown setting.'],
 switch_cases_invalid:['راجع حالات التوجيه.','Check the switch cases.'],switch_port_invalid:['اسم مخرج الحالة يقبل حروفًا لاتينية صغيرة وأرقامًا فقط.','Case output names use lowercase letters, digits and _ only.'],
 assignee_invalid:['اختر موظفًا أو فريقًا.','Choose a teammate or a team.'],assignee_not_in_workspace:['الموظف ليس في مساحة العمل.','That teammate is not in this workspace.'],team_not_in_workspace:['الفريق ليس في مساحة العمل.','That team is not in this workspace.'],
 tag_invalid:['اكتب اسم وسم صالحًا.','Enter a valid tag name.'],tag_name_invalid:['اكتب اسم وسم صالحًا.','Enter a valid tag name.'],stage_required:['اختر المرحلة.','Choose a stage.'],
 sub_workflow_required:['اختر مسارًا فرعيًا منشورًا.','Choose a published sub-workflow.'],sub_workflow_not_in_workspace:['المسار الفرعي ليس في مساحة العمل.','That sub-workflow is not in this workspace.'],
 graph_recursive_sub_workflow:['المسار الفرعي يستدعي نفسه.','The sub-workflow calls itself.'],agent_required:['اختر وكيلًا منشورًا.','Choose a published agent.'],
 published_agent_required:['اختر وكيلًا منشورًا.','Choose a published agent.'],published_workspace_agent_required:['اختر وكيلًا منشورًا من مساحة العمل.','Choose a published agent from this workspace.'],
 return_fields_invalid:['أسماء الحقول المرجعة غير صالحة.','The returned field names are not valid.'],wait_seconds_invalid:['مدة الانتظار غير صالحة.','The wait time is not valid.'],
 error_policy_invalid:['اختر ما يحدث عند الفشل.','Choose what happens on failure.'],condition_value_required:['أكمل قيمة الشرط.','Complete the condition value.'],
 graph_size_invalid:['المسار أكبر من الحد المسموح.','The workflow is larger than allowed.'],graph_too_large:['المسار أكبر من الحد المسموح.','The workflow is larger than allowed.'],
 template_not_approved:['القالب غير معتمد في هذه المؤسسة. زامن القوالب واختر قالبًا معتمدًا.','The template is not approved in this workspace. Sync templates and choose an approved one.'],template_invalid:['اختر قالبًا معتمدًا.','Choose an approved template.'],values_variable_invalid:['قيمة متغير تستخدم حقلًا غير متاح.','A variable value uses a field that is not available.'],
 graph_node_type_unsupported:['نوع خطوة غير مدعوم.','This step type is not supported.'],graph_node_id_invalid:['معرّف خطوة غير صالح.','A step id is not valid.']};
// A server code such as "text_required:send1" becomes a sentence and the steps it is about.
function graphProblem(code){
 const raw=String(code),at=raw.indexOf(':'),key=at<0?raw:raw.slice(0,at),rest=at<0?'':raw.slice(at+1);
 const nodes=key==='graph_port_unknown'?[rest.split('.')[0]]:key==='graph_unreachable_nodes'?rest.split(',').filter(Boolean):rest&&/^[a-z0-9_-]+$/i.test(rest)?[rest]:[];
 let text=graphProblemTexts[key];
 if(!text&&/_required$/.test(key)){const field=key.replace(/_required$/,''),label=graphFieldNames[field]||field;return {nodes,text:sv('أكمل الحقل «'+label+'».','Fill in “'+label+'”.')}}
 return {nodes,text:text?sv(...text):sv('راجع هذه الخطوة.','Review this step.')};
}
const graphPortNames={out:sv('التالي','Next'),true:sv('نعم','Yes'),false:sv('لا','No'),reply:sv('رد','Reply'),timeout:sv('انتهت المهلة','Timed out'),default:sv('غير ذلك','Otherwise'),error:sv('خطأ','Error'),answer:sv('إجابة','Answer'),review:sv('تحتاج مراجعة','Needs review'),handover:sv('تحويل لموظف','Hand over')};
const graphFieldNames={template:sv('القالب المعتمد','Approved template'),values:sv('قيم المتغيرات','Variable values'),condition:sv('الشرط','Condition'),cases:sv('الحالات','Cases'),mode:sv('طريقة الدمج','Join mode'),timeout_seconds:sv('المهلة بالثواني','Timeout in seconds'),reason:sv('السبب','Reason'),
 text:sv('النص','Text'),assignee:sv('المسؤول','Assignee'),resolution:sv('سبب الإغلاق','Resolution'),tag:sv('الوسم','Tag'),stage:sv('المرحلة','Stage'),seconds:sv('المدة بالثواني','Duration in seconds'),
 workflow_id:sv('المسار الفرعي','Sub-workflow'),fields:sv('الحقول المرجعة','Returned fields'),agent_id:sv('الوكيل المنشور','Published agent'),question:sv('السؤال المرسل للوكيل','Question for the agent')};
const graphOps=[['eq',sv('يساوي','equals')],['ne',sv('لا يساوي','not equal')],['contains',sv('يحتوي','contains')],['starts_with',sv('يبدأ بـ','starts with')],['ends_with',sv('ينتهي بـ','ends with')],
 ['in',sv('ضمن القائمة','in list')],['gt',sv('أكبر من','greater than')],['gte',sv('أكبر من أو يساوي','at least')],['lt',sv('أصغر من','less than')],['lte',sv('أصغر من أو يساوي','at most')],
 ['between',sv('بين','between')],['contains_any',sv('يحتوي أيًا من','contains any')],['contains_all',sv('يحتوي كل','contains all')],['exists',sv('موجود','exists')],['is_null',sv('فارغ','is empty')],
 ['is_true',sv('صحيح','is true')],['is_false',sv('خطأ','is false')]];
const graphFields=['contact.name','contact.first_name','contact.phone','contact.email','contact.tags','contact.stage','contact.marketing_consent','conversation.channel','conversation.status','conversation.team','conversation.priority','conversation.language','conversation.assigned','trigger.text','trigger.source'];
const graphVariables=['contact.first_name','contact.name','contact.phone','conversation.channel','trigger.text'];
const NODE_W=232,NODE_H=76;
// P8g: each category has its own icon and colour so a node's job reads before its name.
const graphCategoryIcons={trigger:'pulse',logic:'workflow',conversation:'chat',crm:'contacts',timing:'clock',flow:'automation',ai:'ai-assistant'};
const PORT_TOP=26,PORT_STEP=22;
const graphNodeHeight=count=>Math.max(NODE_H,PORT_TOP+count*PORT_STEP+4);

async function graphRunsPanel(box,ident){
 const runs=await api('/v2/workflows/'+ident+'/graph-runs');
 box.innerHTML='<h2>'+sv('سجل التشغيل','Run history')+'</h2>'+(runs.length?table([sv('الحالة','Status'),sv('المحفّز','Trigger'),sv('الإصدار','Version'),sv('الخطوات','Steps'),sv('الخطأ','Error'),sv('البداية','Started'),''],
  runs.map(r=>'<tr><td>'+(graphRunStates[r.state]||esc(r.state))+'</td><td><bdi dir="ltr">'+esc(r.trigger_type)+'</bdi></td><td>'+r.version+'</td><td>'+r.steps_used+'</td><td><bdi dir="ltr">'+esc(r.error)+'</bdi></td><td>'+graphTime(r.created_at)+'</td><td><button type="button" class="light" data-run="'+esc(r.id)+'">'+sv('التفاصيل','Details')+'</button></td></tr>'))
  :empty(sv('لا توجد عمليات تشغيل','No runs yet'),sv('تظهر هنا كل عملية تشغيل مع خطواتها.','Each run and its steps appear here.')))+'<div id="graph-run-detail"></div>';
 box.querySelectorAll('[data-run]').forEach(b=>b.onclick=studioActions(box,()=>graphRunDetail(box.querySelector('#graph-run-detail'),b.dataset.run,()=>graphRunsPanel(box,ident))));
}
async function graphRunDetail(box,runId,refresh){
 const run=await api('/v2/workflow-runs/'+runId);
 const active=['queued','running','waiting'].includes(run.state);
 box.innerHTML='<h3 tabindex="-1">'+sv('تفاصيل التشغيل','Run details')+' · '+(graphRunStates[run.state]||esc(run.state))+'</h3>'+(active?'<button type="button" class="light" id="cancel-run">'+sv('إلغاء التشغيل','Cancel run')+'</button>':'')+
  table([sv('العقدة','Node'),sv('الحالة','Status'),sv('المحاولات','Attempts'),sv('المخرج','Port'),sv('الخطأ','Error'),''],run.steps.map(s=>'<tr><td><bdi dir="ltr">'+esc(s.node_id)+'</bdi></td><td>'+(graphRunStates[s.state]||esc(s.state))+'</td><td>'+s.attempt+'</td><td><bdi dir="ltr">'+esc(s.port)+'</bdi></td><td><bdi dir="ltr">'+esc(s.error)+'</bdi></td><td>'+(s.state==='dead'?'<button type="button" class="light" data-replay="'+esc(s.id)+'">'+sv('إعادة التشغيل','Replay')+'</button>':'')+'</td></tr>'));
 box.querySelector('h3').focus();
 const cancel=box.querySelector('#cancel-run');
 if(cancel)cancel.onclick=studioActions(box,async()=>{if(!await askConfirm(sv('إلغاء هذا التشغيل؟','Cancel this run?')))return;await send('/v2/workflow-runs/'+runId+'/cancel','POST',{});toast(sv('أُلغي التشغيل','Run cancelled'));await refresh()});
 box.querySelectorAll('[data-replay]').forEach(b=>b.onclick=studioActions(box,async()=>{await send('/v2/workflow-steps/'+b.dataset.replay+'/replay','POST',{});toast(sv('ستُعاد الخطوة','Step queued again'));await refresh()}));
}

// ---------------------------------------------------------------- graph helpers (pure, unit-tested in Node)
const graphTools={
 ports(spec,node){return spec.dynamic_ports?[...(node.config.cases||[]).map(c=>c.port).filter(Boolean),'default']:spec.ports},
 reaches(graph,from,to){const seen=new Set,stack=[from];while(stack.length){const n=stack.pop();if(n===to)return true;if(seen.has(n))continue;seen.add(n);for(const e of graph.edges)if(e.source===n)stack.push(e.target)}return false},
 canConnect(graph,registry,source,port,target){
  if(source===target)return 'self';
  const t=graph.nodes.find(n=>n.id===target);if(!t||registry[t.type]?.trigger)return 'into_trigger';
  if(graph.edges.some(e=>e.source===source&&(e.port||'out')===port&&e.target===target))return 'duplicate';
  if(graphTools.reaches(graph,target,source))return 'cycle';
  return '';
 },
 newId(graph,type){let i=1;const base=type.split('_')[0];while(graph.nodes.some(n=>n.id===base+i))i++;return base+i},
 layout(graph,registry){
  // Layered layout from the trigger: column by longest path, rows by order of discovery.
  const root=graph.nodes.find(n=>registry[n.type]?.trigger),depth=new Map;
  if(!root)return graph;
  const visit=(id,d)=>{if((depth.get(id)??-1)>=d)return;depth.set(id,d);for(const e of graph.edges)if(e.source===id)visit(e.target,d+1)};
  visit(root.id,0);
  const rows=new Map;
  for(const n of graph.nodes){const d=depth.has(n.id)?depth.get(n.id):0;const r=rows.get(d)||0;rows.set(d,r+1);n.position={x:48+d*(NODE_W+96),y:48+r*(NODE_H+72)}}
  return graph;
 },
 free(graph,p){
  // Move down until the spot does not overlap another node.
  const pos={x:Math.max(0,Math.round(p.x)),y:Math.max(0,Math.round(p.y))};
  while(graph.nodes.some(n=>Math.abs(n.position.x-pos.x)<NODE_W+10&&Math.abs(n.position.y-pos.y)<NODE_H+10))pos.y+=NODE_H+30;
  return pos;
 },
 paste(graph,clip,offset=40){
  const map=new Map;
  for(const n of clip.nodes){const id=graphTools.newId({nodes:[...graph.nodes,...[...map.values()].map(x=>({id:x}))]},n.type);map.set(n.id,id);graph.nodes.push({...JSON.parse(JSON.stringify(n)),id,position:graphTools.free(graph,{x:(n.position?.x||0)+offset,y:(n.position?.y||0)+offset})})}
  for(const e of clip.edges)if(map.has(e.source)&&map.has(e.target))graph.edges.push({...e,source:map.get(e.source),target:map.get(e.target)});
  return [...map.values()];
 }
};
if(typeof module!=='undefined')module.exports={graphTools};

// One line under the node name: what this step will do, from its own settings.
function graphSummary(n){
 const c=n.config||{},count=x=>(x?.all||x?.any||[]).length;
 if(c.text) return String(c.text).replace(/\s+/g,' ').slice(0,60);
 if(c.tag) return '#'+c.tag;
 if(c.stage) return sv('المرحلة: ','Stage: ')+c.stage;
 if(c.seconds||c.timeout) return Math.round(Number(c.seconds||c.timeout)/60)+' '+sv('دقيقة','min');
 if(c.condition) return count(c.condition)+' '+sv('شرط','conditions');
 if(c.cases) return c.cases.length+' '+sv('حالات','cases');
 if(c.assignee) return sv('إسناد','Assign')+' · '+String(c.assignee).split(':')[0];
 return n.id;
}
function graphCondition(cond,depth=0){
 // A condition group: all/any with clause rows and nested groups (one level in the editor).
 cond=cond&&(cond.all||cond.any)?cond:{all:cond&&cond.field?[cond]:[]};
 const mode=cond.any?'any':'all',items=cond[mode];
 return '<fieldset class="graph-cond" data-depth="'+depth+'"><legend>'+select('mode',sv('المطابقة','Match'),[['all',sv('كل الشروط','All conditions')],['any',sv('أي شرط','Any condition')]],mode)+'</legend>'+
  items.map(c=>c.all||c.any?(depth<1?graphCondition(c,depth+1):''):'<div class="graph-clause"><input list="graph-field-list" dir="ltr" aria-label="'+sv('الحقل','Field')+'" data-k="field" value="'+esc(c.field||'')+'">'+
   '<select aria-label="'+sv('المقارنة','Comparison')+'" data-k="op">'+graphOps.map(([v,l])=>'<option value="'+v+'"'+(v===c.op?' selected':'')+'>'+l+'</option>').join('')+'</select>'+
   '<input aria-label="'+sv('القيمة','Value')+'" data-k="value" dir="auto" value="'+esc(Array.isArray(c.value)?c.value.join(', '):c.value??'')+'"><button type="button" class="light" data-remove-clause aria-label="'+sv('حذف الشرط','Remove condition')+'">'+icon('close')+'</button></div>').join('')+
  '<div class="actions"><button type="button" class="light" data-add-clause>'+sv('إضافة شرط','Add condition')+'</button>'+(depth<1?'<button type="button" class="light" data-add-group>'+sv('إضافة مجموعة','Add group')+'</button>':'')+'</div></fieldset>';
}
function readCondition(fs){
 const mode=fs.querySelector(':scope>legend [name=mode]').value,items=[];
 for(const child of fs.children){
  if(child.matches('fieldset.graph-cond'))items.push(readCondition(child));
  if(!child.matches('.graph-clause'))continue;
  const get=k=>child.querySelector('[data-k='+k+']').value.trim(),op=get('op'),raw=get('value'),field=get('field');
  if(!field)continue;
  const clause={field,op};
  if(!['exists','is_null','is_true','is_false'].includes(op)){
   const list=['in','between','contains_any','contains_all'].includes(op)?raw.split(',').map(s=>s.trim()).filter(Boolean):null;
   const num=v=>v!==''&&!isNaN(Number(v))&&['gt','gte','lt','lte','between'].includes(op)?Number(v):v;
   clause.value=list?list.map(num):num(raw);
  }
  items.push(clause);
 }
 return {[mode]:items};
}

async function graphWorkflowView(main,ident){
 const [loaded,reg,team,teams,crm,flows,tags,agentList,waTemplates]=await loadingLayer(main,'builder',()=>Promise.all([api('/v2/workflows/'+ident+'/graph'),api('/v2/workflow-nodes'),api('/team'),api('/v2/workspace/team-options'),api('/v2/crm/settings'),api('/v2/workflows'),api('/v2/workspace/tags'),api('/v2/agents').catch(()=>({agents:[]})),api('/v2/templates').catch(()=>[])]));
 const registry=Object.fromEntries(reg.nodes.map(n=>[n.type,n]));
 const recoveryKey='labbily.graph.'+ident;
 let graph=loaded.graph,revision=loaded.revision,name=loaded.name,selected=new Set,selectedEdge=null,clip=null,zoom=1,pan={x:0,y:0},dirty=false,saving=null,timer=null;
 const undo=[],redo=[];
 graph.edges=graph.edges||[];graph.nodes.forEach((n,i)=>{n.config=n.config||{};n.position=n.position||{x:40+i*(NODE_W+60),y:60}});
 // Drafts laid out for the narrower P4 cards would overlap the P8g cards: lay them out again on screen only (saved on the next edit).
 if(graph.nodes.some((a,i)=>graph.nodes.some((b,j)=>j>i&&Math.abs(a.position.x-b.position.x)<NODE_W+40&&Math.abs(a.position.y-b.position.y)<NODE_H+20)))graphTools.layout(graph,registry);
 const recovered=sessionStorage.getItem(recoveryKey);
 const ib=(id,label,glyph,extra='')=>'<button type="button" class="ws-icon-button" id="graph-'+id+'" aria-label="'+label+'" title="'+label+'"'+extra+'>'+icon(glyph)+'</button>';
 main.innerHTML='<section class="flow-editor graph-workflow" aria-label="'+sv('محرر سير العمل','Workflow builder')+'">'+
  '<header class="flow-bar graph-bar"><button type="button" class="ws-icon-button graph-back" id="flow-back" aria-label="'+sv('العودة إلى سير العمل','Back to workflows')+'" title="'+sv('سير العمل','Workflows')+'">'+icon('arrow')+'</button>'+
  '<label class="graph-title"><span class="visually-hidden">'+sv('اسم سير العمل','Workflow name')+'</span><input name="graph-name" maxlength="120" dir="auto" title="'+esc(name)+'" value="'+esc(name)+'"></label>'+
  '<span class="flow-state" id="graph-state" data-active="'+(loaded.active?'1':'0')+'">'+(loaded.active?sv('نشط','Active'):aw('draft'))+(loaded.published_version?' · v'+loaded.published_version:'')+'</span><span id="graph-save" class="graph-save" role="status" aria-live="polite"></span>'+
  '<div class="graph-actions"><button type="button" class="light" id="graph-test">'+icon('pulse')+sv('اختبار','Test')+'</button>'+
  '<button type="button" class="light" id="graph-show-versions" aria-controls="graph-drawer" aria-expanded="false">'+icon('history')+sv('الإصدارات','Versions')+'</button>'+
  ib('export',sv('تصدير','Export'),'file-text')+
  '<button type="button" id="graph-publish">'+sv('نشر','Publish')+'</button></div></header>'+
  (recovered&&recovered!==JSON.stringify(graph)?'<div class="callout" id="graph-recover" role="status"><p>'+sv('توجد تعديلات غير محفوظة من جلسة سابقة.','There are unsaved changes from an earlier session.')+'</p><button type="button" class="light" id="graph-restore">'+sv('استعادة','Restore')+'</button> <button type="button" class="light" id="graph-discard">'+sv('تجاهل','Discard')+'</button></div>':'')+
  '<div class="callout" id="graph-problems" role="alert" hidden></div>'+
  '<div class="graph-layout"><aside class="graph-palette" aria-label="'+sv('مكتبة العقد','Node library')+'"><div class="graph-palette-head"><h2>'+sv('إضافة خطوة','Add a step')+'</h2><label class="graph-search control-search">'+icon('search')+'<input type="search" id="graph-search" placeholder="'+sv('ابحث عن عقدة…','Search nodes…')+'" aria-label="'+sv('بحث في العقد','Search nodes')+'"></label></div><div id="graph-library"></div></aside>'+
  '<div class="graph-stage"><div class="graph-viewport" id="graph-viewport" dir="ltr" tabindex="0" aria-label="'+sv('لوحة الرسم. استخدم Tab للتنقل بين العقد والأسهم لتحريكها.','Canvas. Use Tab to move between nodes and arrow keys to move them.')+'"><div class="graph-plane" id="graph-plane" dir="ltr"><svg class="graph-edges" id="graph-edges" aria-hidden="true"></svg><div id="graph-nodes"></div></div></div>'+
  '<div class="graph-controls" role="toolbar" aria-label="'+sv('أدوات اللوحة','Canvas tools')+'">'+ib('undo',sv('تراجع','Undo'),'undo')+ib('redo',sv('إعادة','Redo'),'redo')+'<span class="graph-sep" aria-hidden="true"></span>'+ib('zoom-out',sv('تصغير','Zoom out'),'minus')+'<output id="graph-zoom" aria-live="polite">100%</output>'+ib('zoom-in',sv('تكبير','Zoom in'),'plus')+ib('fit',sv('ملاءمة','Fit'),'expand')+'<span class="graph-sep" aria-hidden="true"></span>'+ib('layout',sv('ترتيب تلقائي','Auto layout'),'center')+'</div>'+
  '<svg class="graph-minimap" id="graph-minimap" aria-label="'+sv('خريطة مصغرة','Minimap')+'"></svg></div>'+
  '<aside class="graph-inspector" id="graph-inspector" aria-label="'+sv('خصائص العقدة','Node settings')+'"></aside>'+
  '<aside class="graph-drawer" id="graph-drawer" aria-label="'+sv('الإصدارات والتشغيلات','Versions and runs')+'" hidden><header><h2>'+sv('الإصدارات والتشغيلات','Versions and runs')+'</h2><button type="button" class="ws-icon-button" id="graph-drawer-close" aria-label="'+sv('إغلاق','Close')+'">'+icon('close')+'</button></header><div class="graph-drawer-body"><div id="graph-test-result"></div><div id="graph-versions"></div><div id="graph-runs"></div></div></aside></div>'+
  '<datalist id="graph-field-list">'+graphFields.map(f=>'<option value="'+f+'" label="'+esc(graphFieldLabels[f]||f)+'">').join('')+'</datalist><datalist id="graph-tag-list">'+tags.items.map(t=>'<option value="'+esc(t.name)+'">').join('')+'</datalist></section>';
 setWideWorkspace(true);
 const $=s=>main.querySelector(s),viewport=$('#graph-viewport'),plane=$('#graph-plane'),edgesSvg=$('#graph-edges'),nodesBox=$('#graph-nodes'),inspector=$('#graph-inspector');
 const stages=[['new',sv('جديد','New')],['interested',sv('مهتم','Interested')],['payment',sv('بانتظار الدفع','Awaiting payment')],['customer',sv('عميل','Customer')],['uninterested',sv('غير مهتم','Not interested')],...crm.stages.map(s=>[s.id,s.name])];
 const assignees=[['',sv('اختر','Choose')],...team.filter(m=>m.active&&['admin','supervisor','sales'].includes(m.role)).map(m=>['user:'+m.id,m.name]),...(teams.teams||teams||[]).filter(t=>t&&t.id).map(t=>['team:'+t.id,sv('فريق ','Team ')+t.name])];
 const agentChoices=[['',sv('اختر','Choose')],...(agentList.agents||[]).filter(a=>a.published).map(a=>[a.id,a.name])];
 // P10.8: approved templates by "name|language" (one entry even when several numbers share a template), with the
 // variables of its body so the values list matches it.
 const approved=new Map(waTemplates.filter(t=>t.status==='APPROVED').map(t=>{const body=(JSON.parse(t.components||'[]').find(c=>c.type==='BODY')||{}).text||'';
  return [t.name+'|'+t.language,{body,vars:[...new Set([...body.matchAll(/\{\{([a-z_]+|\d+)\}\}/g)].map(m=>m[1]))]}]}));
 const templateChoices=[['',sv('اختر','Choose')],...[...approved.keys()].map(k=>[k,k.replace('|',' · ')])];
 const subflows=[['',sv('اختر','Choose')],...flows.filter(f=>f.id!==ident&&f.format==='graph').map(f=>[f.id,f.name])];

 function snapshot(){return JSON.stringify(graph)}
 function change(fn){undo.push(snapshot());if(undo.length>100)undo.shift();redo.length=0;fn();markDirty();draw()}
 function markDirty(){dirty=true;sessionStorage.setItem(recoveryKey,snapshot());$('#graph-save').textContent=sv('تعديلات غير محفوظة','Unsaved changes');clearTimeout(timer);timer=setTimeout(save,1500)}
 async function save(){
  if(!dirty)return;if(saving)return saving;
  const body={name:$('[name=graph-name]').value.trim()||name,graph,revision};
  saving=(async()=>{
   try{const r=await send('/v2/workflows/'+ident+'/graph','PUT',body);revision=r.revision;dirty=false;sessionStorage.removeItem(recoveryKey);$('#graph-save').textContent=sv('تم الحفظ','Saved');problems(r.warnings)}
   catch(e){
    if(e.status===409){$('#graph-save').textContent='';conflict()}
    else{$('#graph-save').textContent=sv('تعذر الحفظ','Could not save');toast(serviceError(e))}
   }finally{saving=null}
  })();
  return saving;
 }
 function conflict(){
  const box=$('#graph-problems');box.hidden=false;
  box.innerHTML='<p>'+sv('عدّل شخص آخر هذا المسار. تعديلاتك محفوظة في هذه الجلسة.','Someone else changed this workflow. Your edits are kept in this session.')+'</p><button type="button" class="light" id="graph-keep">'+sv('احفظ نسختي','Keep my version')+'</button> <button type="button" class="light" id="graph-reload">'+sv('افتح نسخة الخادم','Open the server version')+'</button>';
  box.querySelector('#graph-keep').onclick=studioActions(box,async()=>{revision=(await api('/v2/workflows/'+ident+'/graph')).revision;box.hidden=true;dirty=true;await save()});
  box.querySelector('#graph-reload').onclick=studioActions(box,async()=>{sessionStorage.removeItem(recoveryKey);dirty=false;await graphWorkflowView(main,ident)});
 }
 function problems(list){
  const box=$('#graph-problems');
  main.querySelectorAll('.graph-node.has-problem').forEach(n=>n.classList.remove('has-problem'));
  if(!list||!list.length){box.hidden=true;box.innerHTML='';return}
  const named=id=>{const n=graph.nodes.find(x=>x.id===id);return n?'<button type="button" class="graph-problem-go" data-go="'+esc(id)+'">'+esc(graphNodeNames[n.type]||n.type)+' <code dir="ltr">'+esc(id)+'</code></button>':''};
  box.hidden=false;box.innerHTML='<p>'+sv('يحتاج المسار إلى مراجعة قبل النشر:','Fix these before publishing:')+'</p><ul>'+list.map(p=>{const {nodes,text}=graphProblem(p);return '<li data-code="'+esc(p)+'">'+nodes.map(named).filter(Boolean).join(' ')+'<span>'+esc(text)+'</span></li>'}).join('')+'</ul>';
  box.onclick=e=>{const id=e.target.closest('[data-go]')?.dataset.go;if(id){selected=new Set([id]);selectedEdge=null;draw();focusNode(id)}};
  for(const p of list)for(const id of graphProblem(p).nodes)main.querySelector('.graph-node[data-id="'+CSS.escape(id)+'"]')?.classList.add('has-problem');
 }
 function library(){
  const q=$('#graph-search').value.trim().toLowerCase();
  const hasTrigger=graph.nodes.some(n=>registry[n.type]?.trigger);
  $('#graph-library').innerHTML=Object.entries(graphCategories).map(([cat,label])=>{
   const items=reg.nodes.filter(n=>n.category===cat&&(graphNodeNames[n.type]||n.type).toLowerCase().includes(q));
   return items.length?'<section class="graph-lib-group" data-cat="'+cat+'"><h3>'+label+'</h3>'+(cat==='trigger'&&hasTrigger?'<p class="graph-lib-note">'+sv('لهذا المسار محفّز. احذفه من اللوحة لاستبداله.','This workflow has a trigger. Delete it on the canvas to choose another.')+'</p>':'')+items.map(n=>'<button type="button" class="graph-lib-item" draggable="true" data-add="'+n.type+'"'+(n.trigger&&hasTrigger?' disabled title="'+sv('مسموح بمحفّز واحد','One trigger per workflow')+'"':'')+'><span class="graph-node-icon" aria-hidden="true">'+icon(graphCategoryIcons[cat]||'workflow')+'</span>'+esc(graphNodeNames[n.type]||n.type)+'</button>').join('')+'</section>':'';
  }).join('')||empty(sv('لا توجد عقد مطابقة','No matching nodes'),'','search');
  $('#graph-library').querySelectorAll('[data-add]').forEach(b=>{
   b.onclick=()=>addNode(b.dataset.add);
   b.ondragstart=e=>e.dataTransfer.setData('text/labbily-node',b.dataset.add);
  });
 }
 function addNode(type,at,afterEdge){
  change(()=>{
   const id=graphTools.newId(graph,type),anchor=graph.nodes.find(n=>selected.has(n.id));
   const position=graphTools.free(graph,at||(anchor?{x:anchor.position.x+NODE_W+70,y:anchor.position.y}:{x:40,y:Math.max(40,...graph.nodes.map(n=>n.position.y+NODE_H+50))}));
   graph.nodes.push({id,type,config:{},position});
   if(afterEdge){
    const spec=registry[type],firstPort=graphTools.ports(spec,{config:{}})[0];
    graph.edges=graph.edges.filter(e=>e!==afterEdge);
    graph.edges.push({source:afterEdge.source,port:afterEdge.port||'out',target:id});
    if(firstPort)graph.edges.push({source:id,port:firstPort,target:afterEdge.target});
   }
   selected=new Set([id]);selectedEdge=null;
  });
  main.querySelector('.graph-node[data-id="'+CSS.escape([...selected][0])+'"]')?.focus();
 }
 function removeSelected(){
  if(selectedEdge){const e=selectedEdge;change(()=>{graph.edges=graph.edges.filter(x=>x!==e);selectedEdge=null});return}
  if(!selected.size)return;
  change(()=>{graph.nodes=graph.nodes.filter(n=>!selected.has(n.id));graph.edges=graph.edges.filter(e=>!selected.has(e.source)&&!selected.has(e.target));selected=new Set});
 }
 function connect(source,port,target){
  const why=graphTools.canConnect(graph,registry,source,port,target);
  if(why){toast({self:sv('لا يمكن ربط العقدة بنفسها','A node cannot connect to itself'),into_trigger:sv('لا يمكن الربط إلى محفّز','Nothing can connect into a trigger'),duplicate:sv('الرابط موجود','That link already exists'),cycle:sv('هذا الربط يصنع حلقة','That link would create a loop')}[why]);return false}
  change(()=>graph.edges.push({source,port,target}));return true;
 }
 function draw(){
  // Re-rendering replaces the node elements; keep keyboard focus on the canvas.
  const active=document.activeElement,hadFocus=active&&(active===viewport||nodesBox.contains(active)),focusId=active?.dataset?.id;
  nodesBox.innerHTML=graph.nodes.map(n=>{
   const spec=registry[n.type]||{ports:[]},ports=[...graphTools.ports(spec,n),...(spec.trigger?[]:['error'])];
   const cat=spec.category||'logic',summary=graphSummary(n);
   return '<div class="graph-node'+(selected.has(n.id)?' is-selected':'')+(spec.trigger?' is-trigger':'')+'" data-cat="'+esc(cat)+'" tabindex="0" role="button" aria-pressed="'+selected.has(n.id)+'" data-id="'+esc(n.id)+'" aria-label="'+esc((graphNodeNames[n.type]||n.type)+' '+n.id)+'">'+
    (spec.trigger?'':'<span class="graph-in" data-in="'+esc(n.id)+'" aria-hidden="true"></span>')+
    '<span class="graph-node-icon" aria-hidden="true">'+icon(graphCategoryIcons[cat]||'workflow')+'</span><span class="graph-node-text">'+(spec.trigger?'<em>'+sv('محفّز','Trigger')+'</em>':'')+'<strong>'+esc(graphNodeNames[n.type]||n.type)+'</strong><small dir="auto">'+esc(summary)+'</small></span>'+
    '<span class="graph-outs">'+ports.map((p,k)=>'<span class="graph-out'+(p==='error'?' is-error':'')+(ports.length===1||(p==='out'&&ports.length===2&&ports[1]==='error')?' is-quiet':'')+'" data-port="'+esc(p)+'" data-node="'+esc(n.id)+'" data-k="'+k+'" title="'+esc(graphPortNames[p]||p)+'">'+esc(graphPortNames[p]||p)+'</span>').join('')+'</span></div>';
  }).join('');
  // Positions go through the CSSOM: the content security policy refuses inline style attributes.
  nodesBox.querySelectorAll('.graph-node').forEach(el=>{
   const n=graph.nodes.find(x=>x.id===el.dataset.id),p=n.position,count=el.querySelectorAll('.graph-out').length;
   el.style.transform='translate('+p.x+'px,'+p.y+'px)';el.style.height=graphNodeHeight(count)+'px';
   el.querySelectorAll('.graph-out').forEach(o=>{o.style.top=(PORT_TOP+Number(o.dataset.k)*PORT_STEP-9)+'px'});
  });
  const pos=new Map(graph.nodes.map(n=>[n.id,n.position]));
  const maxX=Math.max(800,...graph.nodes.map(n=>n.position.x+NODE_W+80)),maxY=Math.max(500,...graph.nodes.map(n=>n.position.y+NODE_H+120));
  plane.style.width=maxX+'px';plane.style.height=maxY+'px';edgesSvg.setAttribute('width',maxX);edgesSvg.setAttribute('height',maxY);
  edgesSvg.innerHTML=graph.edges.map((e,i)=>{
   const a=pos.get(e.source),b=pos.get(e.target);if(!a||!b)return'';
   const node=graph.nodes.find(n=>n.id===e.source),spec=registry[node.type]||{ports:[]},list=[...graphTools.ports(spec,node),'error'],k=Math.max(0,list.indexOf(e.port||'out'));
   const x1=a.x+NODE_W,y1=a.y+PORT_TOP+k*PORT_STEP,x2=b.x,y2=b.y+NODE_H/2,c=Math.max(48,Math.abs(x2-x1)/2);
   return '<path class="graph-edge'+(e===selectedEdge?' is-selected':'')+(e.port==='error'?' is-error':'')+'" data-edge="'+i+'" d="M'+x1+' '+y1+' C'+(x1+c)+' '+y1+' '+(x2-c)+' '+y2+' '+x2+' '+y2+'"></path>';
  }).join('');
  plane.style.transform='scale('+zoom+') translate('+pan.x+'px,'+pan.y+'px)';$('#graph-zoom').textContent=Math.round(zoom*100)+'%';
  minimap();bindNodes();inspect();library();
  $('#graph-undo').disabled=!undo.length;$('#graph-redo').disabled=!redo.length;
  if(hadFocus){const id=graph.nodes.some(n=>n.id===focusId)&&selected.has(focusId)?focusId:[...selected][0];(id&&nodesBox.querySelector('.graph-node[data-id="'+CSS.escape(id)+'"]')||viewport).focus({preventScroll:true})}
 }
 function minimap(){
  const svg=$('#graph-minimap'),w=Math.max(800,...graph.nodes.map(n=>n.position.x+NODE_W)),h=Math.max(500,...graph.nodes.map(n=>n.position.y+NODE_H));
  svg.setAttribute('viewBox','0 0 '+w+' '+h);
  svg.innerHTML=graph.nodes.map(n=>'<rect x="'+n.position.x+'" y="'+n.position.y+'" width="'+NODE_W+'" height="'+NODE_H+'" rx="8" class="'+(selected.has(n.id)?'is-selected':'')+'" data-id="'+esc(n.id)+'"></rect>').join('');
  svg.onclick=e=>{const id=e.target.dataset?.id;if(id)focusNode(id)};
 }
 function focusNode(id){const n=graph.nodes.find(x=>x.id===id);if(!n)return;viewport.scrollTo({left:(n.position.x+pan.x)*zoom-viewport.clientWidth/2,top:(n.position.y+pan.y)*zoom-viewport.clientHeight/2});main.querySelector('.graph-node[data-id="'+CSS.escape(id)+'"]')?.focus()}
 function bindNodes(){
  nodesBox.querySelectorAll('.graph-node').forEach(el=>{
   const id=el.dataset.id;
   el.onclick=e=>{if(e.target.closest('.graph-out'))return;if(!$('#graph-drawer').hidden)$('#graph-drawer-close').click();if(e.shiftKey||e.metaKey||e.ctrlKey){selected.has(id)?selected.delete(id):selected.add(id)}else selected=new Set([id]);selectedEdge=null;draw();main.querySelector('.graph-node[data-id="'+CSS.escape(id)+'"]').focus()};
   el.onpointerdown=e=>{
    if(e.target.closest('.graph-out')||e.button!==0)return;
    const n=graph.nodes.find(x=>x.id===id),start={x:e.clientX,y:e.clientY},from={...n.position};let moved=false,before=null;
    const move=ev=>{const dx=(ev.clientX-start.x)/zoom,dy=(ev.clientY-start.y)/zoom;if(!moved&&Math.hypot(dx,dy)<4)return;if(!moved){before=snapshot();moved=true}n.position={x:Math.max(0,Math.round(from.x+dx)),y:Math.max(0,Math.round(from.y+dy))};el.style.transform='translate('+n.position.x+'px,'+n.position.y+'px)'};
    const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);if(moved){undo.push(before);redo.length=0;markDirty();draw()}};
    addEventListener('pointermove',move);addEventListener('pointerup',up);
   };
  });
  nodesBox.querySelectorAll('.graph-out').forEach(out=>{
   out.onpointerdown=e=>{
    e.stopPropagation();e.preventDefault();
    const temp=document.createElementNS('http://www.w3.org/2000/svg','path');temp.setAttribute('class','graph-edge is-drawing');edgesSvg.append(temp);
    const r=plane.getBoundingClientRect(),o=out.getBoundingClientRect(),x1=(o.right-r.left)/zoom,y1=(o.top+o.height/2-r.top)/zoom;
    const move=ev=>temp.setAttribute('d','M'+x1+' '+y1+' L'+((ev.clientX-r.left)/zoom)+' '+((ev.clientY-r.top)/zoom));
    const up=ev=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);temp.remove();const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.graph-node');if(target)connect(out.dataset.node,out.dataset.port,target.dataset.id)};
    addEventListener('pointermove',move);addEventListener('pointerup',up);
   };
  });
  edgesSvg.querySelectorAll('[data-edge]').forEach(p=>p.onclick=()=>{selectedEdge=graph.edges[Number(p.dataset.edge)];selected=new Set;draw()});
 }
 function inspect(){
  if(selectedEdge){
   const e=selectedEdge;
   inspector.innerHTML='<header class="graph-insp-head" data-cat="link"><span class="graph-node-icon" aria-hidden="true">'+icon('arrow')+'</span><div><h2>'+sv('رابط','Link')+'</h2></div></header><p class="graph-link-path" dir="ltr">'+esc(e.source)+' · '+esc(graphPortNames[e.port||'out']||e.port)+' '+flowArrow()+' '+esc(e.target)+'</p>'+
    select('insert',sv('إدراج عقدة بينهما','Insert a node between'),[['',sv('اختر','Choose')],...reg.nodes.filter(n=>!n.trigger).map(n=>[n.type,graphNodeNames[n.type]||n.type])],'')+
    '<button type="button" class="light" id="graph-delete-edge">'+sv('حذف الرابط','Delete link')+'</button>';
   inspector.querySelector('[name=insert]').onchange=ev=>{if(ev.target.value){const s=graph.nodes.find(n=>n.id===e.source).position,t=graph.nodes.find(n=>n.id===e.target).position;addNode(ev.target.value,{x:Math.round((s.x+t.x)/2),y:Math.round((s.y+t.y)/2)+NODE_H},e)}};
   inspector.querySelector('#graph-delete-edge').onclick=removeSelected;return;
  }
  if(selected.size!==1){
   const triggers=graph.nodes.filter(n=>registry[n.type]?.trigger).length;
   inspector.innerHTML='<div class="graph-insp-empty"><h2>'+(selected.size?sv('عدة عقد محددة','Several nodes selected'):sv('نظرة عامة','Overview'))+'</h2>'+
    '<dl class="graph-stats"><div><dt>'+sv('الخطوات','Steps')+'</dt><dd>'+graph.nodes.length+'</dd></div><div><dt>'+sv('الروابط','Links')+'</dt><dd>'+graph.edges.length+'</dd></div><div><dt>'+sv('المحفزات','Triggers')+'</dt><dd>'+triggers+'</dd></div></dl>'+
    '<p>'+(selected.size?sv('استخدم Delete للحذف أو Ctrl+C للنسخ.','Press Delete to remove them or Ctrl+C to copy.'):sv('اختر عقدة لتعديل خصائصها، أو اسحب من مخرج عقدة إلى أخرى لربطهما.','Select a node to edit it, or drag from a node output to another node to link them.'))+'</p>'+
    '<ul class="graph-keys"><li><kbd>Tab</kbd>'+sv('التنقل بين العقد','Move between nodes')+'</li><li><kbd>←↑→↓</kbd>'+sv('تحريك العقدة','Move a node')+'</li><li><kbd>Ctrl Z</kbd>'+sv('تراجع','Undo')+'</li><li><kbd>Ctrl C / V</kbd>'+sv('نسخ ولصق','Copy and paste')+'</li><li><kbd>Delete</kbd>'+sv('حذف','Delete')+'</li></ul></div>';
   return;
  }
  const n=graph.nodes.find(x=>x.id===[...selected][0]);if(!n){inspector.innerHTML='';return}
  const spec=registry[n.type],cfg=n.config;
  const prior=graph.nodes.filter(o=>o.id!==n.id&&graphTools.reaches(graph,o.id,n.id));
  const vars=[...graphVariables,...prior.flatMap(o=>o.type==='wait_for_reply'?['nodes.'+o.id+'.output.text']:o.type==='execute_sub_workflow'?['nodes.'+o.id+'.output']:o.type==='run_ai_agent'?['nodes.'+o.id+'.output.answer']:[])];
  const control=f=>{
   const v=cfg[f.name],label=graphFieldNames[f.name]||f.name;
   if(f.kind==='template')return '<label class="field full">'+label+'<textarea dir="auto" data-f="'+f.name+'" maxlength="'+f.max+'">'+esc(v||'')+'</textarea></label><div class="graph-vars" aria-label="'+sv('المتغيرات','Variables')+'">'+vars.map(x=>'<button type="button" class="light small" data-var="'+esc(x)+'" data-for="'+f.name+'">{{'+esc(x)+'}}</button>').join('')+'</div>';
   if(f.kind==='text')return '<label class="field">'+label+'<input dir="auto" data-f="'+f.name+'" maxlength="'+f.max+'" value="'+esc(v||'')+'"></label>';
   if(f.kind==='int')return '<label class="field">'+label+'<input type="number" data-f="'+f.name+'" min="'+f.min+'" max="'+f.max+'" value="'+esc(v??'')+'"></label>';
   if(f.kind==='choice')return '<label class="field">'+label+'<select data-f="'+f.name+'">'+f.options.map(o=>'<option value="'+esc(o)+'"'+(o===v?' selected':'')+'>'+esc(graphChoiceNames[o]||o)+'</option>').join('')+'</select></label>';
   if(f.kind==='tag')return '<label class="field">'+label+'<input list="graph-tag-list" dir="auto" data-f="'+f.name+'" maxlength="40" value="'+esc(v||'')+'"></label>';
   const opts=f.kind==='stage'?[['',sv('اختر','Choose')],...stages]:f.kind==='assignee'?assignees:f.kind==='workflow'?subflows:f.kind==='agent'?agentChoices:null;
   if(opts)return '<label class="field">'+label+'<select data-f="'+f.name+'">'+opts.map(([k,l])=>'<option value="'+esc(k)+'"'+(k===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
   if(f.kind==='condition')return '<div class="graph-condition" data-cond="'+f.name+'"><h3>'+label+'</h3>'+graphCondition(v)+'</div>';
   if(f.kind==='cases')return '<div data-cases><h3>'+label+'</h3>'+(v||[]).map((c,i)=>'<div class="graph-case" data-case="'+i+'"><label class="field">'+sv('اسم المخرج','Output name')+'<input dir="ltr" data-port value="'+esc(c.port||'')+'" pattern="[a-z0-9_]{1,20}"></label>'+graphCondition(c.condition)+'<button type="button" class="light" data-remove-case="'+i+'">'+sv('حذف الحالة','Remove case')+'</button></div>').join('')+'<button type="button" class="light" data-add-case>'+sv('إضافة حالة','Add case')+'</button></div>';
   if(f.kind==='whatsapp_template')return '<label class="field full">'+label+'<select data-f="'+f.name+'">'+templateChoices.map(([k,l])=>'<option value="'+esc(k)+'"'+(k===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'
    +(approved.get(v)?'<p class="graph-template-body" dir="auto">'+esc(approved.get(v).body)+'</p>':'')
    +(templateChoices.length>1?'':'<p class="callout">'+sv('لا توجد قوالب معتمدة. زامنها من الإعدادات ← قوالب واتساب.','No approved templates. Sync them in Settings → WhatsApp templates.')+'</p>');
   if(f.kind==='fields')return '<div data-fields="'+f.name+'"><h3>'+label+'</h3>'+Object.entries(v||{}).map(([k,x])=>'<div class="graph-clause"><input dir="ltr" aria-label="'+sv('الاسم','Name')+'" data-fk value="'+esc(k)+'"><input dir="auto" aria-label="'+sv('القيمة','Value')+'" data-fv value="'+esc(x)+'"></div>').join('')+'<button type="button" class="light" data-add-field>'+sv('إضافة حقل','Add field')+'</button></div>';
   return '';
  };
  const cat=spec.category||'logic';
  inspector.innerHTML='<header class="graph-insp-head" data-cat="'+esc(cat)+'"><span class="graph-node-icon" aria-hidden="true">'+icon(graphCategoryIcons[cat]||'workflow')+'</span><div><h2>'+esc(graphNodeNames[n.type]||n.type)+'</h2><p><span>'+esc(graphCategories[cat]||cat)+'</span> · <code dir="ltr">'+esc(n.id)+'</code></p></div><button type="button" class="ws-icon-button" id="graph-insp-close" aria-label="'+sv('إلغاء التحديد','Deselect')+'">'+icon('close')+'</button></header><form id="graph-node-form">'+spec.fields.map(control).join('')+
   (spec.trigger?'':select('error_policy',sv('عند الفشل','On failure'),[['fail',sv('أوقف التشغيل أو اتبع مخرج الخطأ','Stop, or follow the error output')],['continue',sv('تابع إلى المخرج التالي','Continue to the next output')]],cfg.error_policy||'fail'))+
   '<h3 class="graph-section">'+sv('الروابط','Links')+'</h3>'+[...graphTools.ports(spec,n),...(spec.trigger?[]:['error'])].map(p=>{
    const linked=graph.edges.map((e,i)=>[e,i]).filter(([e])=>e.source===n.id&&(e.port||'out')===p);
    const portName=graphPortNames[p]||p;
    const chips=linked.map(([e,i])=>{const t=graph.nodes.find(o=>o.id===e.target),tcat=registry[t?.type]?.category||'logic',tname=t?(graphNodeNames[t.type]||t.type):e.target;
     return '<span class="graph-chip" data-edge="'+i+'" data-target="'+esc(e.target)+'"><button type="button" class="graph-chip-go" data-go="'+esc(e.target)+'" title="'+esc(sv('انتقل إلى ','Go to ')+tname)+'"><span class="graph-node-icon" data-cat="'+esc(tcat)+'" aria-hidden="true">'+icon(graphCategoryIcons[tcat]||'workflow')+'</span><span class="graph-chip-name">'+esc(tname)+'</span><code dir="ltr">'+esc(e.target)+'</code></button>'+
      '<button type="button" class="graph-chip-x" data-unlink="'+esc(p)+'|'+esc(e.target)+'" aria-label="'+esc(sv('حذف الرابط إلى ','Remove link to ')+tname)+'">'+icon('close')+'</button></span>'}).join('');
    const reasons={self:sv('العقدة نفسها','This node'),into_trigger:sv('محفّز','A trigger'),duplicate:sv('مرتبطة بهذا المخرج','Already linked here'),cycle:sv('ستُنشئ حلقة','Would create a loop')};
    const targets=graph.nodes.filter(o=>o.id!==n.id&&!registry[o.type]?.trigger&&!linked.some(([e])=>e.target===o.id));
    const options=targets.map(o=>{const why=graphTools.canConnect(graph,registry,n.id,p,o.id),ocat=registry[o.type]?.category||'logic';
     return '<option value="'+esc(o.id)+'" data-icon="'+esc(graphCategoryIcons[ocat]||'workflow')+'" data-description="'+esc(why?(reasons[why]||why)+' · '+o.id:o.id)+'"'+(why?' disabled':'')+'>'+esc(graphNodeNames[o.type]||o.type)+'</option>'}).join('');
    return '<div class="graph-link-row" data-port="'+esc(p)+'"><span class="graph-port-label"><span class="graph-port-dot" aria-hidden="true"></span>'+esc(portName)+'<span class="graph-port-dir" aria-hidden="true">'+flowArrow()+'</span></span><div class="graph-chips">'+chips+
     (targets.length?'<select data-link="'+esc(p)+'" data-search data-placeholder="'+esc(sv('ربط بعقدة…','Link to a node…'))+'" aria-label="'+esc(sv('ربط مخرج «','Link the “')+portName+sv('» بعقدة','” output to a node'))+'"><option value="" hidden>'+esc(sv('ربط بعقدة…','Link to a node…'))+'</option>'+options+'</select>':'')+'</div></div>'}).join('')+
   '<div class="graph-insp-foot"><button type="button" class="light danger-action" id="graph-delete-node">'+icon('close')+sv('حذف العقدة','Delete node')+'</button></div></form>';
  inspector.querySelector('#graph-insp-close').onclick=()=>{selected=new Set;draw();viewport.focus()};
  const form=inspector.querySelector('form');
  const commit=()=>change(()=>{
   const next={};
   form.querySelectorAll('[data-f]').forEach(el=>{const f=spec.fields.find(x=>x.name===el.dataset.f);let val=el.value;if(f.kind==='int')val=val===''?'':Number(val);if(val!=='')next[f.name]=val});
   form.querySelectorAll('[data-cond]').forEach(el=>{next[el.dataset.cond]=readCondition(el.querySelector('fieldset.graph-cond'))});
   const cases=form.querySelector('[data-cases]');if(cases)next.cases=[...cases.querySelectorAll('.graph-case')].map(c=>({port:c.querySelector('[data-port]').value.trim(),condition:readCondition(c.querySelector('fieldset.graph-cond'))}));
   const fl=form.querySelector('[data-fields]');if(fl){const name=fl.dataset.fields||'fields';next[name]={};fl.querySelectorAll('.graph-clause').forEach(r=>{const k=r.querySelector('[data-fk]').value.trim();if(k)next[name][k]=r.querySelector('[data-fv]').value})}
   const policy=form.querySelector('[name=error_policy]');if(policy&&policy.value==='continue')next.error_policy='continue';
   n.config=next;
  });
  form.onchange=e=>{if(e.target.matches('[data-link]')){if(e.target.value)connect(n.id,e.target.dataset.link,e.target.value);return}
   // Choosing a template lists exactly its variables; values already typed for the same names are kept.
   if(n.type==='send_whatsapp_template'&&e.target.dataset.f==='template'){const old=n.config.values||{},vars=approved.get(e.target.value)?.vars||[];
    change(()=>{n.config={...n.config,template:e.target.value};if(vars.length)n.config.values=Object.fromEntries(vars.map((k,i)=>[k,old[k]??(i===0?'{{contact.first_name}}':'')]));else delete n.config.values});return}
   commit()};
  form.onclick=e=>{
   const t=e.target.closest('button');if(!t)return;
   if(t.dataset.var!==undefined){const ta=form.querySelector('[data-f="'+t.dataset.for+'"]'),at=ta.selectionStart??ta.value.length;ta.value=ta.value.slice(0,at)+'{{'+t.dataset.var+'}}'+ta.value.slice(ta.selectionEnd??at);commit();return}
   if(t.dataset.go){const id=t.dataset.go;selected=new Set([id]);selectedEdge=null;draw();focusNode(id);return}
   if(t.dataset.unlink){const [p,target]=t.dataset.unlink.split('|');change(()=>{graph.edges=graph.edges.filter(x=>!(x.source===n.id&&(x.port||'out')===p&&x.target===target))});return}
   if(t.matches('[data-add-clause]')){t.closest('fieldset').querySelector('.actions').insertAdjacentHTML('beforebegin',graphCondition({all:[{field:'',op:'eq',value:''}]}).replace(/^[\s\S]*?<\/legend>/,'').replace(/<div class="actions">[\s\S]*$/,''));return}
   if(t.matches('[data-add-group]')){t.closest('fieldset').querySelector('.actions').insertAdjacentHTML('beforebegin',graphCondition({any:[{field:'',op:'eq',value:''}]},1));return}
   if(t.matches('[data-remove-clause]')){t.closest('.graph-clause').remove();commit();return}
   if(t.matches('[data-add-case]')){change(()=>{n.config.cases=[...(n.config.cases||[]),{port:'case'+((n.config.cases||[]).length+1),condition:{all:[]}}]});return}
   if(t.dataset.removeCase!==undefined){change(()=>{n.config.cases.splice(Number(t.dataset.removeCase),1);graph.edges=graph.edges.filter(x=>x.source!==n.id||graphTools.ports(spec,n).includes(x.port||'out')||x.port==='error')});return}
   if(t.matches('[data-add-field]')){t.insertAdjacentHTML('beforebegin','<div class="graph-clause"><input dir="ltr" aria-label="'+sv('الاسم','Name')+'" data-fk><input dir="auto" aria-label="'+sv('القيمة','Value')+'" data-fv></div>');return}
   if(t.id==='graph-delete-node')removeSelected();
  };
  form.onsubmit=e=>e.preventDefault();
  // Hovering or focusing a link chip lights up its edge and target on the canvas.
  const light=(chip,on)=>{if(!chip)return;edgesSvg.querySelector('[data-edge="'+chip.dataset.edge+'"]')?.classList.toggle('is-hl',on);main.querySelector('.graph-node[data-id="'+CSS.escape(chip.dataset.target)+'"]')?.classList.toggle('is-hl',on)};
  for(const ev of ['pointerover','focusin'])form.addEventListener(ev,e=>light(e.target.closest?.('.graph-chip'),true));
  for(const ev of ['pointerout','focusout'])form.addEventListener(ev,e=>light(e.target.closest?.('.graph-chip'),false));
 }
 bindButtonKeys($('.graph-controls'));
 // Keyboard: Delete, arrows, undo/redo, copy/paste, Escape. Text inputs keep their own keys.
 main.querySelector('.graph-workflow').addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.isComposing||e.target.closest('input,textarea,select'))return;
  const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(mod&&k==='z'&&!e.shiftKey){e.preventDefault();history(undo,redo);return}
  if(mod&&(k==='y'||(k==='z'&&e.shiftKey))){e.preventDefault();history(redo,undo);return}
  if(mod&&k==='c'&&selected.size){clip={nodes:graph.nodes.filter(n=>selected.has(n.id)&&!registry[n.type]?.trigger),edges:graph.edges.filter(x=>selected.has(x.source)&&selected.has(x.target))};toast(sv('نُسخت العقد','Nodes copied'));return}
  if(mod&&k==='v'&&clip?.nodes.length){e.preventDefault();change(()=>{selected=new Set(graphTools.paste(graph,clip))});return}
  if(mod&&k==='a'){e.preventDefault();selected=new Set(graph.nodes.map(n=>n.id));draw();return}
  // Toolbar and inspector keys must never move or remove a selected node.
  if(e.target.closest('.graph-controls,.graph-inspector,.graph-drawer,.graph-palette')&&e.key!=='Escape')return;
  if(e.key==='Delete'||e.key==='Backspace'){if(selected.size||selectedEdge){e.preventDefault();removeSelected()}return}
  if(e.key==='Escape'){selected=new Set;selectedEdge=null;draw();viewport.focus();return}
  const step={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];
  if(step&&selected.size){e.preventDefault();const focusId=document.activeElement?.dataset?.id;change(()=>{for(const n of graph.nodes)if(selected.has(n.id))n.position={x:Math.max(0,n.position.x+step[0]),y:Math.max(0,n.position.y+step[1])}});if(focusId)main.querySelector('.graph-node[data-id="'+CSS.escape(focusId)+'"]')?.focus();return}
  if(e.key==='Enter'&&document.activeElement?.classList.contains('graph-node')){selected=new Set([document.activeElement.dataset.id]);draw();inspector.querySelector('input,textarea,select')?.focus()}
 });
 function history(from,to){if(!from.length)return;to.push(snapshot());graph=JSON.parse(from.pop());selected=new Set([...selected].filter(id=>graph.nodes.some(n=>n.id===id)));selectedEdge=null;markDirty();draw()}
 function setZoom(z){zoom=Math.min(2,Math.max(0.3,Math.round(z*100)/100));draw()}
 viewport.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();setZoom(zoom*(e.deltaY<0?1.1:0.9))},{passive:false});
 viewport.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('text/labbily-node'))e.preventDefault()});
 viewport.addEventListener('drop',e=>{const type=e.dataTransfer.getData('text/labbily-node');if(!type)return;e.preventDefault();const r=plane.getBoundingClientRect();addNode(type,{x:Math.max(0,Math.round((e.clientX-r.left)/zoom-NODE_W/2)),y:Math.max(0,Math.round((e.clientY-r.top)/zoom-NODE_H/2))})});
 viewport.addEventListener('pointerdown',e=>{
  if(e.target!==viewport&&e.target!==plane&&e.target!==edgesSvg&&e.target!==nodesBox)return;
  const start={x:e.clientX,y:e.clientY,l:viewport.scrollLeft,t:viewport.scrollTop};
  const move=ev=>{viewport.scrollLeft=start.l-(ev.clientX-start.x);viewport.scrollTop=start.t-(ev.clientY-start.y)};
  const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up)};
  addEventListener('pointermove',move);addEventListener('pointerup',up);
  if(selected.size||selectedEdge){selected=new Set;selectedEdge=null;draw()}
 });
 $('#graph-search').oninput=library;
 $('[name=graph-name]').oninput=e=>{e.target.title=e.target.value;markDirty()};
 $('#graph-undo').onclick=()=>history(undo,redo);
 $('#graph-redo').onclick=()=>history(redo,undo);
 $('#graph-layout').onclick=()=>change(()=>graphTools.layout(graph,registry));
 $('#graph-zoom-in').onclick=()=>setZoom(zoom*1.2);
 $('#graph-zoom-out').onclick=()=>setZoom(zoom/1.2);
 $('#graph-fit').onclick=()=>{const w=Math.max(...graph.nodes.map(n=>n.position.x+NODE_W)),h=Math.max(...graph.nodes.map(n=>n.position.y+NODE_H));setZoom(Math.min(1,viewport.clientWidth/(w+40),viewport.clientHeight/(h+40)));viewport.scrollTo({left:0,top:0})};
 $('#flow-back').onclick=studioActions(main,async()=>{await save();if(dirty&&!await askConfirm(sv('تجاهل التعديلات غير المحفوظة؟','Discard unsaved changes?')))return;await workflowDirectory(main)});
 $('#graph-export').onclick=studioActions(main,async()=>{await save();const doc=await api('/v2/workflows/'+ident+'/graph/export');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));a.download=(doc.name||'workflow').replace(/[^\p{L}\p{N}_-]+/gu,'-')+'.labbily-workflow.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)});
 $('#graph-publish').onclick=studioActions(main,async()=>{
  await save();if(dirty)return;
  try{const r=await send('/v2/workflows/'+ident+'/graph/publish','POST',{revision});problems([]);$('#graph-state').textContent=sv('نشط','Active')+' · v'+r.version;toast(sv('نُشر الإصدار ','Published version ')+r.version);await versions()}
  catch(e){if(e.status===422){problems([e.code||e.message]);return}throw e}
 });
 $('#graph-test').onclick=()=>{
  const sample={contact:{first_name:'Sara',name:'Sara Ali',tags:['VIP'],stage:'new'},conversation:{channel:'whatsapp',status:'open',assigned:false},trigger:{text:'Hello'},replies:{}};
  openFormDialog(dialog,sv('اختبار تجريبي بدون إرسال','Dry run without sending'),'<label class="field full">'+sv('بيانات الاختبار (JSON)','Test data (JSON)')+'<textarea name="fixture" dir="ltr" rows="10">'+esc(JSON.stringify(sample,null,2))+'</textarea></label>',async d=>{
   let fixture;try{fixture=JSON.parse(d.fixture)}catch{throw new Error(sv('صيغة JSON غير صحيحة','Invalid JSON'))}
   await save();const r=await send('/v2/workflows/'+ident+'/graph/test','POST',{fixture});dialog.close();
   main.querySelectorAll('.graph-node').forEach(el=>el.classList.toggle('on-path',r.path.some(p=>p.node===el.dataset.id)));
   $('#graph-test-result').innerHTML='<h2 tabindex="-1">'+sv('نتيجة الاختبار','Test result')+' · '+(r.state==='succeeded'?sv('اكتمل','Succeeded'):sv('فشل','Failed'))+'</h2>'+table([sv('العقدة','Node'),sv('المخرج','Port'),sv('الناتج','Output')],r.path.map(p=>'<tr><td><bdi dir="ltr">'+esc(p.node)+'</bdi> '+esc(graphNodeNames[p.type]||p.type)+'</td><td>'+esc(graphPortNames[p.port]||p.port||'—')+'</td><td><code dir="ltr">'+esc(JSON.stringify(p.output))+'</code></td></tr>'));
   showDrawer(true);$('#graph-test-result h2').focus();
  });
 };
 async function versions(){
  const list=await api('/v2/workflows/'+ident+'/graph/versions'),box=$('#graph-versions');
  box.innerHTML='<h2>'+sv('الإصدارات المنشورة','Published versions')+'</h2>'+(list.length?table([sv('الإصدار','Version'),sv('بواسطة','By'),sv('التاريخ','Date'),''],list.map(v=>'<tr><td>v'+v.version+(v.current?' · '+sv('الحالي','current'):'')+'</td><td>'+esc(v.created_by)+'</td><td>'+graphTime(v.created_at)+'</td><td>'+(v.current?'':'<button type="button" class="light" data-rollback="'+v.version+'">'+sv('استرجاع','Roll back')+'</button>')+'</td></tr>')):empty(sv('لم يُنشر بعد','Not published yet'),''));
  box.querySelectorAll('[data-rollback]').forEach(b=>b.onclick=studioActions(box,async()=>{if(!await askConfirm(sv('نشر هذا الإصدار كإصدار جديد؟ العمليات الجارية تكمل على إصدارها.','Publish this version as a new one? Running runs finish on their own version.')))return;await save();const r=await send('/v2/workflows/'+ident+'/graph/rollback','POST',{version:Number(b.dataset.rollback),revision});revision=r.revision;await graphWorkflowView(main,ident);toast(sv('نُشر الإصدار ','Published version ')+r.version)}));
 }
 const drawer=$('#graph-drawer'),drawerButton=$('#graph-show-versions');
 const showDrawer=open=>{drawer.hidden=!open;drawerButton.setAttribute('aria-expanded',String(open));main.querySelector('.graph-layout').classList.toggle('drawer-open',open)};
 drawerButton.onclick=()=>{showDrawer(drawer.hidden);if(!drawer.hidden)$('#graph-drawer h2').focus()};
 $('#graph-drawer h2').tabIndex=-1;
 $('#graph-drawer-close').onclick=()=>{showDrawer(false);drawerButton.focus()};
 drawer.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();showDrawer(false);drawerButton.focus()}});
 main.querySelector('#graph-restore')?.addEventListener('click',()=>{undo.push(snapshot());graph=JSON.parse(recovered);$('#graph-recover').remove();markDirty();draw()});
 main.querySelector('#graph-discard')?.addEventListener('click',()=>{sessionStorage.removeItem(recoveryKey);$('#graph-recover').remove()});
 addEventListener('beforeunload',e=>{if(dirty&&document.contains(main.querySelector('.graph-workflow'))){e.preventDefault()}},{once:true});
 draw();problems(loaded.warnings);
 await Promise.all([versions(),graphRunsPanel($('#graph-runs'),ident)]);
}
