'use strict';
const agentWords={
 webhook:['إجراء خارجي بموافقة','Webhook with human approval'],workflow:['تشغيل سير عمل','Start a workflow'],actions:['الأدوات','Actions'],order:['استعلام عن طلب','Order lookup'],availability:['المواعيد المتاحة','Appointment availability'],pending:['قيد المعالجة','Processing'],canceled:['ألغي بعد تغيّر المحادثة','Canceled after ownership change'],rules:['الأتمتة','Automation'],draft:['مسودة','Draft'],published:['منشور','Published'],paused:['متوقف','Paused'],archived:['مؤرشف','Archived'],
 answer:['إجابة موثقة','Grounded answer'],review:['مطابقة تحتاج مراجعة','Review match'],handover:['تحويل للموظف','Human handover'],followup:['متابعة بشرية','Follow-up'],
 auto_queued:['رد الوكيل','Agent reply'],suggestion:['مسودة الوكيل','Agent suggestion'],internal:['ملاحظة الوكيل','Agent note'],
 suggest:['اقتراح للمراجعة','Suggested reply'],auto:['رد آلي','Automatic reply'],hybrid:['رد وتحويل','Hybrid'],build:['دليل العمل','Playbook'],
 knowledge:['المعرفة','Knowledge'],playground:['المحاكاة','Playground'],deploy:['النشر','Deploy'],analytics:['النشاط والأداء','Activity & metrics']
};
const aw=k=>agentWords[k]?sv(...agentWords[k]):k;
function agentResultLabel(k){return esc(aw(k))}
const agentOpts=keys=>keys.map(k=>[k,aw(k)]);
const studioButton=(id,label,secondary=true,iconName='')=>button(id,(iconName?icon(iconName)+' ':'')+esc(label),secondary?'light':'');
const studioIconButton=(id,symbol,label,secondary=true)=>button(id,icon(symbol),secondary?'light':'',{ariaLabel:label});
const studioSubmit=label=>button('',esc(label),'',{type:'submit'});
const studioForm=(id,content,label)=>`<form class="agent-form" id="${id}">${errorBox}${content}${studioSubmit(label)}</form>`;
const studioActions=(parent,fn)=>async event=>{const el=event.currentTarget;el.disabled=true;el.setAttribute('aria-busy','true');try{await fn()}catch(e){toast(serviceError(e))}finally{el.removeAttribute('aria-busy');if(parent.contains(el))el.disabled=false}};
