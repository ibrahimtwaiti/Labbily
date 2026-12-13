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
