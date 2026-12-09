'use strict';
// P10.8: one model for the three kinds of prepared message, kept distinct on purpose.
//   whatsapp_template  an approved (or draft) WhatsApp template: Meta components, {{1}} or {{first_name}} variables,
//                      the only kind that can open a conversation outside the 24-hour window.
//   interactive        an interactive session message (reply buttons or a list): only inside the 24-hour window,
//                      no approval, no variables.
//   saved_reply        an internal saved reply: plain text the team edits before sending; never reaches Meta as-is.
// The same normaliser, preview, variable editor and validation serve settings, the inbox composer and campaigns.
// Limits follow the WhatsApp Cloud API documentation (see docs/blueprint/v1.0/P10/META-CONTRACT.md); they live here so a
// contract change is one edit.
const templateLimits={
 header_text:60, body:1024, footer:60, buttons:10, url_buttons:2, phone_buttons:1, button_text:25, url:2000, phone:20,
 parameter:1000, quick_reply_payload:128,
 interactive:{body:1024, header:60, footer:60, reply_buttons:3, reply_title:20, reply_id:256,
  list_body:4096, list_button:20, sections:10, rows:10, row_title:24, row_description:72, section_title:24, row_id:200}
};
const templateKinds={
 whatsapp_template:[sv('قالب واتساب معتمد','Approved WhatsApp template'),'file-text'],
 interactive:[sv('رسالة تفاعلية','Interactive message'),'list'],
 saved_reply:[sv('رد محفوظ داخلي','Internal saved reply'),'chat']
};
const templateStatusNames={APPROVED:sv('معتمد','Approved'),PENDING:sv('قيد المراجعة','In review'),REJECTED:sv('مرفوض','Rejected'),
 PAUSED:sv('موقوف مؤقتًا','Paused'),DISABLED:sv('معطّل','Disabled'),STALE:sv('يحتاج مزامنة','Needs sync'),DRAFT:sv('مسودة','Draft'),STARTER:sv('نموذج جاهز','Starter')};
// Labbily's own fields, offered as one-tap sources for any variable and filled automatically when a named variable
// has the same name ({{customer_name}}). Read from the open conversation's contact (already tenant-checked by the
// ticket endpoint) or the signed-in member, never from anything the customer typed.
const contactFields=[
 ['customer_name',sv('اسم العميل','Customer name'),ctx=>ctx?.identity?.name||''],
 ['customer_phone',sv('رقم العميل','Customer phone'),ctx=>ctx?.identity?.phone||ctx?.identity?.provider_user_id||''],
 ['agent_name',sv('اسم الموظف','Agent name'),()=>(typeof me!=='undefined'&&me?.name)||''],
 ['organization',sv('اسم المؤسسة','Organization'),()=>(typeof me!=='undefined'&&(me?.tenant_name||me?.organization))||'']
];
// Meta's two parameter formats: positional {{1}} {{2}} or named {{first_name}} (lowercase letters and underscores).
// One template uses one format. Mirrors service_templates.parameter_format.
const VARIABLE=/\{\{([a-z_]+|\d+)\}\}/g;
// Pointing previews a template only when the pointer moves onto it. After a click repaints a list, engines also fire
// pointerover on the new node under the resting pointer (WebKit a frame or more later); that must not take the preview
// from keyboard focus. Moves inside the list are tracked so a repaint under a pointer that moved is told apart too.
function onPointedAt(list,peek){
 let at='';
 const here=e=>e.clientX+','+e.clientY;
 list.addEventListener('pointerover',e=>{const p=here(e);if(p===at)return;at=p;peek(e.target)});
 list.addEventListener('pointermove',e=>{at=here(e)});
}

function variablesIn(text){
 const raw=String(text||''), found=[...raw.matchAll(VARIABLE)].map(m=>m[1]);
 const named=[...new Set(found.filter(x=>!/^\d/.test(x)))], numbers=[...new Set(found.filter(x=>/^\d/.test(x)).map(Number))].sort((a,b)=>a-b);
 const malformed=(raw.match(/\{\{/g)||[]).length!==found.length;
 return {format:named.length&&numbers.length?'mixed':named.length?'named':numbers.length?'positional':'',names:named.length?named:numbers,malformed};
}

// Meta components (as synced) or a draft/starter body -> the shared model.
function normalizeTemplate(source,kind='whatsapp_template'){
 if(kind==='saved_reply') return {kind,id:source.id,name:source.title,title:source.title,body:source.body||'',language:'',status:'',buttons:[],variables:[]};
 if(kind==='interactive') return {kind,...source,variables:[]};
 const parts=typeof source.components==='string'?JSON.parse(source.components||'[]'):(source.components||[]);
 const find=type=>parts.find(c=>c.type===type)||{};
 const header=find('HEADER'), buttons=(find('BUTTONS').buttons||[]).map(b=>({type:b.type,text:b.text||'',url:b.url||'',phone:b.phone_number||''}));
 const model={kind,id:source.id,account_id:source.account_id,name:source.name,title:source.title||source.name,language:source.language||'',
  category:source.category||'',status:source.status||'',industry:source.industry||'',
  header:header.format?{format:header.format,text:header.text||''}:null,
  body:source.body??(find('BODY').text||''),footer:find('FOOTER').text||'',buttons};
 model.variables=templateVariables(model);
 return model;
}

// Every value the template needs, in the order Meta expects, grouped by component. index is the number or the name.
function templateVariables(model){
 const out=[];
 if(model.header?.format==='TEXT') variablesIn(model.header.text).names.forEach(n=>out.push({key:'header.'+n,section:'header',index:n}));
 variablesIn(model.body).names.forEach(n=>out.push({key:'body.'+n,section:'body',index:n}));
 (model.buttons||[]).forEach((b,i)=>{if(b.type==='URL'&&/\{\{\d+\}\}/.test(b.url))out.push({key:'button.'+i,section:'button',index:1,button:i})});
 if(model.header&&['IMAGE','DOCUMENT','VIDEO'].includes(model.header.format)) out.push({key:'header.media',section:'media',format:model.header.format});
 return out;
}

// Structural checks (what Meta would reject) and value checks (what a send would miss). Never trusts the server's
// absence of a check: the server repeats the parameter rules (service_templates.text_parameters).
// structureOnly checks a draft being written: what Meta would reject, without asking for send values.
function validateTemplate(model,values={},{structureOnly=false}={}){
 const L=templateLimits, errors=[];
 const add=(code,text)=>errors.push({code,text});
 if(model.kind==='whatsapp_template'){
  if(!model.body.trim()) add('body_required',sv('نص الرسالة مطلوب.','The message body is required.'));
  if(model.body.length>L.body) add('body_too_long',sv(`النص أطول من ${L.body} حرف.`,`The body is longer than ${L.body} characters.`));
  const body=variablesIn(model.body), head=model.header?.format==='TEXT'?variablesIn(model.header.text):{format:'',names:[]};
  if(body.malformed||head.malformed) add('variable_format',sv('اكتب المتغير بأحرف إنجليزية صغيرة وشرطة سفلية مثل {{first_name}} أو برقم مثل {{1}}.','Write a variable in lowercase letters and underscores, like {{first_name}}, or as a number, like {{1}}.'));
  const formats=new Set([body.format,head.format].filter(Boolean));
  if(body.format==='mixed'||formats.size>1) add('variables_mixed',sv('استخدم المتغيرات المرقمة أو المسماة في القالب كله، لا الاثنين.','Use numbered or named variables throughout the template, not both.'));
  if(body.format==='positional'&&body.names.some((n,i)=>n!==i+1)) add('variables_not_sequential',sv('رقّم المتغيرات بالتسلسل من {{1}}.','Number the variables in order from {{1}}.'));
  if(model.header?.format==='TEXT'){
   if(model.header.text.length>L.header_text) add('header_too_long',sv(`العنوان أطول من ${L.header_text} حرفًا.`,`The header is longer than ${L.header_text} characters.`));
   if(head.names.length>1) add('header_variables',sv('العنوان يقبل متغيرًا واحدًا.','The header takes one variable.'));
  }
  if(model.footer.length>L.footer) add('footer_too_long',sv(`التذييل أطول من ${L.footer} حرفًا.`,`The footer is longer than ${L.footer} characters.`));
  if(/\{\{/.test(model.footer)) add('footer_variables',sv('التذييل لا يقبل متغيرات.','The footer takes no variables.'));
  const count=t=>model.buttons.filter(b=>b.type===t).length;
  if(model.buttons.length>L.buttons) add('too_many_buttons',sv(`عشرة أزرار كحد أقصى.`,`Ten buttons at most.`));
  if(count('URL')>L.url_buttons) add('too_many_url_buttons',sv('زرّا رابط كحد أقصى.','Two link buttons at most.'));
  if(count('PHONE_NUMBER')>L.phone_buttons) add('too_many_phone_buttons',sv('زر اتصال واحد كحد أقصى.','One call button at most.'));
  const quick=model.buttons.map((b,i)=>b.type==='QUICK_REPLY'?i:-1).filter(i=>i>=0);
  if(quick.length&&quick.at(-1)-quick[0]+1!==quick.length) add('quick_replies_grouped',sv('ضع أزرار الرد السريع متجاورة قبل أزرار الرابط والاتصال أو بعدها.','Keep quick reply buttons together, before or after the link and call buttons.'));
  model.buttons.forEach((b,i)=>{
   if(!b.text||b.text.length>L.button_text) add('button_text',sv(`نص الزر ${i+1} من 1 إلى ${L.button_text} حرفًا.`,`Button ${i+1} text must be 1–${L.button_text} characters.`));
   if(b.type==='URL'&&!/^https:\/\/[^\s{}]+(\{\{1\}\})?$/.test(b.url)) add('button_url',sv(`رابط الزر ${i+1} يبدأ بـ https وقد ينتهي بـ {{1}}.`,`Button ${i+1} link must start with https and may end with {{1}}.`));
   if(!['QUICK_REPLY','URL','PHONE_NUMBER'].includes(b.type)) add('button_type',sv(`نوع الزر ${i+1} غير مدعوم هنا.`,`Button ${i+1} type is not supported here.`));
   if(b.type==='PHONE_NUMBER'&&!/^\+[1-9]\d{6,18}$/.test(b.phone)) add('button_phone',sv(`رقم الزر ${i+1} بصيغة دولية مثل ‎+9665…`,`Button ${i+1} number must be international, like +9665…`));
  });
  for(const v of structureOnly?[]:model.variables){
   const value=values[v.key];
   if(v.section==='media'){if(!value) add('media_required',sv('اختر مرفقًا نظيفًا لعنوان القالب.','Choose a scanned attachment for the template header.'));continue}
   if(!String(value??'').trim()) add('missing:'+v.key,sv(`أدخل قيمة ${variableLabel(v)}.`,`Enter a value for ${variableLabel(v)}.`));
   else if(String(value).length>L.parameter) add('long:'+v.key,sv(`قيمة ${variableLabel(v)} طويلة جدًا.`,`The value for ${variableLabel(v)} is too long.`));
   else if(/\n|\t| {5,}/.test(value)&&v.section!=='body') add('format:'+v.key,sv(`قيمة ${variableLabel(v)} سطر واحد.`,`${variableLabel(v)} must be one line.`));
  }
 } else if(model.kind==='interactive'){
  const I=L.interactive;
  if(!model.body?.trim()) add('body_required',sv('نص الرسالة مطلوب.','The message body is required.'));
  const most=model.type==='list'?I.list_body:I.body;
  if((model.body||'').length>most) add('body_too_long',sv(`النص أطول من ${most} حرف.`,`The body is longer than ${most} characters.`));
  if((model.header||'').length>I.header) add('header_too_long',sv(`العنوان أطول من ${I.header} حرفًا.`,`The header is longer than ${I.header} characters.`));
  if((model.footer||'').length>I.footer) add('footer_too_long',sv(`التذييل أطول من ${I.footer} حرفًا.`,`The footer is longer than ${I.footer} characters.`));
  if(/\{\{|\}\}/.test([model.header,model.body,model.footer].join(''))) add('variables_not_allowed',sv('الرسالة التفاعلية تُكتب كاملة دون متغيرات.','Write the interactive message in full, without variables.'));
  if(model.type==='button'){
   const b=model.buttons||[];
   if(!b.length||b.length>I.reply_buttons) add('reply_buttons',sv('من زر إلى ثلاثة أزرار رد.','One to three reply buttons.'));
   b.forEach((x,i)=>{if(!x.title?.trim()||x.title.length>I.reply_title) add('reply_title',sv(`نص الزر ${i+1} من 1 إلى ${I.reply_title} حرفًا.`,`Button ${i+1} must be 1–${I.reply_title} characters.`))});
   if(new Set(b.map(x=>x.title.trim())).size!==b.length) add('reply_duplicate',sv('اجعل نص كل زر مختلفًا.','Give each button a different title.'));
  } else if(model.type==='list'){
   const rows=(model.sections||[]).flatMap(s=>s.rows||[]);
   if(!model.button?.trim()||model.button.length>I.list_button) add('list_button',sv(`نص زر القائمة من 1 إلى ${I.list_button} حرفًا.`,`The list button must be 1–${I.list_button} characters.`));
   if(!rows.length||rows.length>I.rows) add('list_rows',sv('من خيار إلى عشرة خيارات في القائمة.','One to ten options in the list.'));
   if((model.sections||[]).length>I.sections) add('list_sections',sv('عشرة أقسام كحد أقصى.','Ten sections at most.'));
   if((model.sections||[]).some(s=>!s.title?.trim())) add('section_title',sv('سمِّ كل قسم في القائمة.','Name each section of the list.'));
   (model.sections||[]).forEach(s=>{if((s.title||'').length>I.section_title) add('section_title',sv(`اسم القسم حتى ${I.section_title} حرفًا.`,`Section names up to ${I.section_title} characters.`))});
   rows.forEach((r,i)=>{
    if(!r.title?.trim()||r.title.length>I.row_title) add('row_title',sv(`الخيار ${i+1} من 1 إلى ${I.row_title} حرفًا.`,`Option ${i+1} must be 1–${I.row_title} characters.`));
    if((r.description||'').length>I.row_description) add('row_description',sv(`وصف الخيار ${i+1} حتى ${I.row_description} حرفًا.`,`Option ${i+1} description up to ${I.row_description} characters.`));
   });
   if(new Set(rows.map(r=>r.title.trim())).size!==rows.length) add('row_duplicate',sv('اجعل كل خيار مختلفًا.','Make each option different.'));
  } else add('interactive_type',sv('اختر أزرار الرد أو القائمة.','Choose reply buttons or a list.'));
 } else if(model.kind==='saved_reply'){
  if(/\{\{|\}\}/.test(model.body)) add('complete_saved_reply_fields',sv('أكمل الحقول بين {{ }} قبل الإرسال.','Fill in the {{ }} fields before sending.'));
 }
 return errors;
}

function variableLabel(v){
 if(v.section==='header') return sv(`متغير العنوان {{${v.index}}}`,`header variable {{${v.index}}}`);
 if(v.section==='button') return sv(`متغير رابط الزر ${v.button+1}`,`button ${v.button+1} link variable`);
 const field=contactFields.find(([key])=>key===v.index);
 return field?field[1]+' {{'+v.index+'}}':`{{${v.index}}}`;
}

// The payload the existing send contract expects (service_api.enqueue / service_templates.components): a list of
// values for positional variables, an object keyed by name for named ones.
function templatePayload(model,values){
 const of=section=>{
  const vars=model.variables.filter(v=>v.section===section);
  return vars.some(v=>typeof v.index==='string')?Object.fromEntries(vars.map(v=>[v.index,String(values[v.key]??'')]))
   :vars.sort((a,b)=>a.index-b.index).map(v=>String(values[v.key]??''));
 };
 return {kind:'template',template:model.name,language:model.language,body:model.name,
  parameters:of('body'),header_parameters:of('header'),header_attachment_id:values['header.media']||'',
  button_parameters:Object.fromEntries(model.variables.filter(v=>v.section==='button').map(v=>[String(v.button),String(values[v.key]??'')]))};
}

// Safe text: every customer or team value is escaped before any markup is added. Variables stay visible.
function previewText(text,values,section){
 return esc(text||'').replace(VARIABLE,(m,n)=>{
  const value=values?.[section+'.'+n];
  return value?'<mark class="tpl-filled">'+esc(value)+'</mark>':'<mark class="tpl-var" data-missing>{{'+n+'}}</mark>';
 }).replace(/\n/g,'<br>');
}

// A phone-sized WhatsApp bubble. Nothing here sends: buttons are inert spans with the button's real behaviour named.
function templatePreview(model,values={}){
 const head=model.kind==='interactive'?(model.header?'<strong class="tpl-head" dir="auto">'+esc(model.header)+'</strong>':'')
  :model.header?model.header.format==='TEXT'?'<strong class="tpl-head" dir="auto">'+previewText(model.header.text,values,'header')+'</strong>'
  :'<span class="tpl-media" data-format="'+esc(model.header.format)+'">'+icon(model.header.format==='DOCUMENT'?'file-text':model.header.format==='VIDEO'?'play':'image')+'<span>'+esc({IMAGE:sv('صورة','Image'),DOCUMENT:sv('مستند','Document'),VIDEO:sv('فيديو','Video'),LOCATION:sv('موقع','Location')}[model.header.format]||model.header.format)+(values['header.media']?' · '+sv('مرفق مختار','attachment chosen'):'')+'</span></span>':'';
 const body='<p class="tpl-body" dir="auto">'+(model.kind==='whatsapp_template'?previewText(model.body,values,'body'):esc(model.body||'').replace(/\n/g,'<br>'))+'</p>';
 const foot=model.footer?'<small class="tpl-foot" dir="auto">'+esc(model.footer)+'</small>':'';
 let actions='';
 if(model.kind==='whatsapp_template'&&model.buttons.length){
  actions='<ul class="tpl-buttons">'+model.buttons.map((b,i)=>{
   const glyph=b.type==='URL'?'link-out':b.type==='PHONE_NUMBER'?'phone':'undo';
   const what=b.type==='URL'?sv('يفتح رابطًا','Opens a link'):b.type==='PHONE_NUMBER'?sv('يتصل بالرقم','Calls the number'):sv('رد سريع','Quick reply');
   const detail=b.type==='URL'?esc(b.url).replace('{{1}}',values['button.'+i]?esc(values['button.'+i]):'<mark class="tpl-var" data-missing>{{1}}</mark>'):b.type==='PHONE_NUMBER'?'<bdi dir="ltr">'+esc(b.phone)+'</bdi>':'';
   return '<li data-type="'+esc(b.type)+'" title="'+what+'">'+icon(glyph)+'<span dir="auto">'+esc(b.text)+'</span>'+(detail?'<small dir="ltr">'+detail+'</small>':'')+'</li>';
  }).join('')+'</ul>';
 }
 if(model.kind==='interactive'&&model.type==='button') actions='<ul class="tpl-buttons">'+(model.buttons||[]).map(b=>'<li data-type="REPLY">'+icon('undo')+'<span dir="auto">'+esc(b.title)+'</span></li>').join('')+'</ul>';
 if(model.kind==='interactive'&&model.type==='list') actions='<ul class="tpl-buttons"><li data-type="LIST">'+icon('list')+'<span dir="auto">'+esc(model.button||'')+'</span></li></ul>'
  +'<div class="tpl-list" aria-label="'+sv('خيارات القائمة','List options')+'">'+(model.sections||[]).map(s=>(s.title?'<b dir="auto">'+esc(s.title)+'</b>':'')+'<ul>'+(s.rows||[]).map(r=>'<li><span dir="auto">'+esc(r.title)+'</span>'+(r.description?'<small dir="auto">'+esc(r.description)+'</small>':'')+'</li>').join('')+'</ul>').join('')+'</div>';
 return '<div class="tpl-preview" data-kind="'+model.kind+'"><div class="tpl-bubble">'+head+body+foot+'<time aria-hidden="true">'+zoneWall(Date.now()).slice(11,16)+'</time></div>'+actions+'</div>';
}

// The variable editor: one labelled field per value, sample values on request, contact fields as one-tap sources.
// Values are plain strings; they are escaped in the preview and sent as Meta text parameters, never as markup.
function variableEditor(model,values,{context=null,attachments=[]}={}){
 if(!model.variables.length) return '<p class="tpl-novars">'+sv('هذا القالب لا يحتاج قيمًا.','This template needs no values.')+'</p>';
 const sources=contactFields.map(([key,label,read])=>[key,label,read(context)]).filter(x=>x[2]);
 return '<div class="tpl-vars">'+model.variables.map(v=>{
  const id='tpl-'+v.key.replace(/\W/g,'-');
  if(v.section==='media') return '<label class="field full" for="'+id+'"><span>'+sv('مرفق العنوان','Header attachment')+' · '+esc(v.format)+'</span><select id="'+id+'" data-var="'+v.key+'"><option value="">—</option>'
   +attachments.filter(a=>v.format==='IMAGE'?a.mime_type.startsWith('image/'):!a.mime_type.startsWith('image/')).map(a=>'<option value="'+esc(a.id)+'"'+(values[v.key]===a.id?' selected':'')+'>'+esc(a.name||a.mime_type)+'</option>').join('')+'</select></label>';
  return '<div class="field tpl-var-field"><label for="'+id+'">'+variableLabel(v)+'</label><input id="'+id+'" data-var="'+v.key+'" dir="auto" maxlength="'+templateLimits.parameter+'" value="'+esc(values[v.key]||'')+'" autocomplete="off">'
   +(sources.length?'<span class="tpl-sources" role="group" aria-label="'+sv('املأ من بيانات العميل','Fill from contact data')+'">'+sources.map(([key,label,value])=>'<button type="button" class="tpl-source" data-fill="'+v.key+'" data-value="'+esc(value)+'">'+esc(label)+'</button>').join('')+'</span>':'')+'</div>';
 }).join('')+'</div>';
}

// Named variables that match a Labbily field fill themselves from the open conversation; the team can still edit them.
function prefillValues(model,context){
 const values={};
 for(const v of model.variables){const field=contactFields.find(([key])=>key===v.index);const value=field?.[2](context);if(value)values[v.key]=value}
 return values;
}

// Sample values make the preview read like a real message without inventing customer data.
function sampleValues(model){
 const samples=[sv('سارة','Sarah'),'A-1042',zoneWall(Date.now()+864e5).slice(0,10),sv('الفرع الرئيسي','Main branch'),'10:30','https://example.com/track'];
 return Object.fromEntries(model.variables.filter(v=>v.section!=='media').map((v,i)=>[v.key,v.section==='button'?'A-1042':samples[i%samples.length]]));
}
