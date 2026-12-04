'use strict';
// Graph workflows (schema_version 2): run history and step inspection. The builder canvas joins this view in P4b.
const graphRunStates={queued:sv('بالانتظار','Queued'),running:sv('قيد التنفيذ','Running'),waiting:sv('ينتظر','Waiting'),succeeded:sv('اكتمل','Succeeded'),failed:sv('فشل','Failed'),cancelled:sv('أُلغي','Cancelled'),
 ready:sv('جاهز','Ready'),retrying:sv('إعادة محاولة','Retrying'),dead:sv('متوقف نهائيًا','Dead letter')};
const graphTime=v=>v?new Date(v*1000).toLocaleString(LANG==='en'?'en-GB':'ar-SA-u-nu-latn',{dateStyle:'medium',timeStyle:'short'}):'—';
async function graphRunsPanel(box,ident){
 const runs=await api('/v2/workflows/'+ident+'/graph-runs');
 box.innerHTML='<h2>'+sv('سجل التشغيل','Run history')+'</h2>'+(runs.length?table([sv('الحالة','Status'),sv('المحفّز','Trigger'),sv('الإصدار','Version'),sv('الخطوات','Steps'),sv('الخطأ','Error'),sv('البداية','Started'),''],
  runs.map(r=>'<tr><td>'+(graphRunStates[r.state]||esc(r.state))+'</td><td><bdi dir="ltr">'+esc(r.trigger_type)+'</bdi></td><td>'+r.version+'</td><td>'+r.steps_used+'</td><td><bdi dir="ltr">'+esc(r.error)+'</bdi></td><td>'+graphTime(r.created_at)+'</td><td><button class="light" data-run="'+esc(r.id)+'">'+sv('التفاصيل','Details')+'</button></td></tr>'))
  :empty(sv('لا توجد عمليات تشغيل','No runs yet'),sv('تظهر هنا كل عملية تشغيل مع خطواتها.','Each run and its steps appear here.')))+'<div id="graph-run-detail"></div>';
 box.querySelectorAll('[data-run]').forEach(b=>b.onclick=studioActions(box,()=>graphRunDetail(box.querySelector('#graph-run-detail'),b.dataset.run,()=>graphRunsPanel(box,ident))));
}
async function graphRunDetail(box,runId,refresh){
 const run=await api('/v2/workflow-runs/'+runId);
 const active=['queued','running','waiting'].includes(run.state);
 box.innerHTML='<h3 tabindex="-1">'+sv('تفاصيل التشغيل','Run details')+' · '+(graphRunStates[run.state]||esc(run.state))+'</h3>'+(active?'<button class="light" id="cancel-run">'+sv('إلغاء التشغيل','Cancel run')+'</button>':'')+
  table([sv('العقدة','Node'),sv('الحالة','Status'),sv('المحاولات','Attempts'),sv('المخرج','Port'),sv('الخطأ','Error'),''],run.steps.map(s=>'<tr><td><bdi dir="ltr">'+esc(s.node_id)+'</bdi></td><td>'+(graphRunStates[s.state]||esc(s.state))+'</td><td>'+s.attempt+'</td><td><bdi dir="ltr">'+esc(s.port)+'</bdi></td><td><bdi dir="ltr">'+esc(s.error)+'</bdi></td><td>'+(s.state==='dead'?'<button class="light" data-replay="'+esc(s.id)+'">'+sv('إعادة التشغيل','Replay')+'</button>':'')+'</td></tr>'));
 box.querySelector('h3').focus();
 const cancel=box.querySelector('#cancel-run');
 if(cancel)cancel.onclick=studioActions(box,async()=>{if(!confirm(sv('إلغاء هذا التشغيل؟','Cancel this run?')))return;await send('/v2/workflow-runs/'+runId+'/cancel','POST',{});toast(sv('أُلغي التشغيل','Run cancelled'));await refresh()});
 box.querySelectorAll('[data-replay]').forEach(b=>b.onclick=studioActions(box,async()=>{await send('/v2/workflow-steps/'+b.dataset.replay+'/replay','POST',{});toast(sv('ستُعاد الخطوة','Step queued again'));await refresh()}));
}
async function graphWorkflowView(main,ident){
 const flow=await api('/v2/workflows/'+ident+'/graph');
 main.innerHTML='<section class="flow-editor graph-workflow"><header class="flow-bar">'+studioButton('flow-back',sv('سير العمل','Workflows'))+'<h1>'+esc(flow.name)+'</h1><span class="flow-state">'+(flow.active?sv('نشط','Active'):aw('draft'))+(flow.published_version?' · v'+flow.published_version:'')+'</span></header>'+
  (flow.warnings.length?'<div class="callout" role="status">'+flow.warnings.map(w=>'<p><bdi dir="ltr">'+esc(w)+'</bdi></p>').join('')+'</div>':'')+
  '<section id="graph-runs" class="card"></section></section>';
 main.querySelector('#flow-back').onclick=studioActions(main,()=>workflowDirectory(main));
 await graphRunsPanel(main.querySelector('#graph-runs'),ident);
}
