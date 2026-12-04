'use strict';
flowTemplates.push(
 [sv('تنظيم جهة اتصال جديدة','Classify a new contact'),'contact_created',[{action:'condition',field:'source',value:'manual',otherwise:3},{action:'tag',value:'new-lead'}]],
 [sv('متابعة عميل مهتم','Follow up an interested customer'),'manual',[{action:'stage',value:'interested'},{action:'assign',value:'sales'}]],
 [sv('توجيه الطلب العاجل','Route urgent requests'),'opened',[{action:'condition',field:'priority',value:'urgent',otherwise:3},{action:'assign',value:'support'}]]
);
async function workflowDirectory(main){
 const flows=await api('/v2/workflows');
 main.innerHTML=heading(sv('سير العمل','Workflows'),sv('إدارة المسودات والإصدارات النشطة','Manage drafts and active versions'),'<div class="actions">'+studioButton('flow-templates',sv('قوالب جاهزة','Templates'))+studioButton('new-graph',sv('مسار متفرع جديد','New graph workflow'))+studioButton('import-graph',sv('استيراد','Import'))+studioButton('new-flow',sv('إنشاء سير عمل','New workflow'),false,'plus')+'</div>')+
 '<div class="studio-tools"><input type="search" class="search" id="flow-search" placeholder="'+sv('ابحث عن سير عمل…','Search workflows…')+'" aria-label="'+sv('بحث','Search')+'">'+select('active',sv('الحالة','Status'),[['',sv('الكل','All')],['active',sv('نشط','Active')],['draft',aw('draft')]])+'</div><section id="flow-list"></section>';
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
  list.innerHTML=table([sv('اسم سير العمل','Workflow name'),sv('المحفّز','Trigger'),sv('الإصدار','Revision'),sv('الحالة','Status'),sv('الإجراءات','Actions')],filtered.map(f=>'<tr><td><strong>'+esc(f.name)+'</strong></td><td>'+esc(flowTriggers[f.trigger_type])+'</td><td>'+f.revision+'</td><td>'+esc(f.active_trigger?sv('نشط','Active'):aw('draft'))+'</td><td><button class="light" data-flow="'+esc(f.id)+'">'+sv('فتح المحرر','Open editor')+'</button></td></tr>'));
  if(!filtered.length)list.insertAdjacentHTML('beforeend',empty(flows.length?sv('لا توجد نتائج مطابقة','No matching workflows'):sv('لم تنشئ أي سير عمل بعد','Create your first workflow'),sv('ابدأ بقالب أو أنشئ مسارًا مخصصًا.','Start from a template or build a custom workflow.')));
  list.querySelectorAll('[data-flow]').forEach(b=>b.onclick=studioActions(main,()=>open(b.dataset.flow)));
 }
 main.querySelector('#flow-search').oninput=draw;main.querySelector('[name=active]').onchange=draw;draw();
}
