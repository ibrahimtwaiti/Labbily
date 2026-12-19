'use strict';
// P10.8: the inbox's template sender. One drawer, three columns: the library (search, filters, stars), the values
// the message needs, and a live WhatsApp preview. Two modes share it:
//   - an approved WhatsApp template (any time; the only way to reopen a closed 24-hour window)
//   - an interactive message with reply buttons or a list (only while the window is open)
// Rules come from template-engine.js; the server repeats every check (service_templates.py).
// Pointing at a template (hover or keyboard focus) previews it without choosing it; a click or Enter chooses it.

const senderCategories=[['UTILITY',sv('خدمي','Utility')],['MARKETING',sv('تسويقي','Marketing')],['AUTHENTICATION',sv('تحقق','Authentication')]];

async function openTemplateSender({ticket,version,onSent}){ // version: () => the thread's current version
 await loadChunk('template-engine');
 const [all,stars]=await loadingLayer(document.querySelector('#main'),'drawer',()=>Promise.all([
  api('/v2/templates'),api('/v2/template-favorites').catch(()=>[])
 ]));
 const templates=all.filter(t=>t.account_id===ticket.account.id&&t.status==='APPROVED').map(t=>normalizeTemplate(t));
 const starred=new Set(stars), windowOpen=!!ticket.reply_window_open;
 const languages=[...new Set(templates.map(t=>t.language).filter(Boolean))].sort();
 const s={mode:'template',chosen:templates[0]||null,peek:null,values:{},filter:'all',query:'',language:'',
  interactive:{type:'button',header:'',body:'',footer:'',buttons:[{title:''},{title:''}],button:'',sections:[{title:'',rows:[{title:'',description:''}]}]}};
 const fill=()=>{s.values=s.chosen?{...prefillValues(s.chosen,ticket)}:{}};
 fill();

 const modes='<div class="tpl-modes" role="radiogroup" aria-label="'+sv('نوع الرسالة','Message type')+'">'
  +'<label><input type="radio" name="tpl-mode" value="template" checked>'+icon('file-text')+'<span>'+sv('قالب معتمد','Approved template')+'</span></label>'
  +'<label'+(windowOpen?'':' aria-disabled="true"')+'><input type="radio" name="tpl-mode" value="interactive"'+(windowOpen?'':' disabled aria-describedby="tpl-window-hint"')+'>'+icon('list')+'<span>'+sv('أزرار أو قائمة','Buttons or list')+'</span></label>'
  +(windowOpen?'':'<p id="tpl-window-hint" class="tpl-hint">'+sv('الأزرار والقوائم متاحة خلال 24 ساعة من آخر رسالة للعميل. القالب المعتمد يعيد فتح المحادثة.','Buttons and lists are available within 24 hours of the customer\'s last message. An approved template reopens the conversation.')+'</p>')
  +'</div>';
 const library='<section class="tpl-library" aria-labelledby="tpl-library-title"><h3 id="tpl-library-title" class="tpl-col-title">'+sv('القوالب','Templates')+'</h3>'
  +'<input type="search" class="tpl-search" aria-label="'+sv('ابحث بالاسم أو النص','Search by name or text')+'" placeholder="'+sv('ابحث بالاسم أو النص','Search by name or text')+'">'
  +'<div class="tpl-filters" role="group" aria-label="'+sv('تصفية القوالب','Filter templates')+'">'
  +[['all',sv('الكل','All')],['starred',sv('المميزة بنجمة','Starred')],...senderCategories.filter(([c])=>templates.some(t=>t.category===c))].map(([k,l])=>'<button type="button" class="tpl-chip" data-filter="'+k+'" aria-pressed="'+(k==='all')+'">'+(k==='starred'?icon('star'):'')+esc(l)+'</button>').join('')
  +(languages.length>1?'<select class="tpl-language" aria-label="'+sv('اللغة','Language')+'"><option value="">'+sv('كل اللغات','All languages')+'</option>'+languages.map(l=>'<option value="'+esc(l)+'">'+esc(l)+'</option>').join('')+'</select>':'')
  +'</div><ul class="tpl-results" aria-label="'+sv('القوالب المعتمدة لهذا الحساب','Approved templates for this account')+'"></ul>'
  +'<p class="tpl-count" role="status" aria-live="polite"></p></section>';
 const body='<div class="tpl-sender" data-mode="template">'+modes+library
  +'<section class="tpl-editor" aria-labelledby="tpl-editor-title"><h3 id="tpl-editor-title" class="tpl-col-title"></h3><div class="tpl-fields"></div>'
  +'<ul class="tpl-problems" aria-label="'+sv('ما يمنع الإرسال','What stops sending')+'"></ul></section>'
  +'<section class="tpl-stage" aria-labelledby="tpl-stage-title"><h3 id="tpl-stage-title" class="tpl-col-title">'+sv('كما يراها العميل','As the customer sees it')+'</h3><div class="tpl-phone"></div></section></div>';

 const drawer=openDrawer({title:sv('إرسال قالب أو رسالة تفاعلية','Send a template or interactive message'),subtitle:ticket.identity?.name||'',size:'full',body,submitLabel:sv('إرسال','Send'),onSubmit:submit});
 const root=drawer.querySelector('.tpl-sender'), results=root.querySelector('.tpl-results'), fields=root.querySelector('.tpl-fields'),
  problems=root.querySelector('.tpl-problems'), phone=root.querySelector('.tpl-phone'), count=root.querySelector('.tpl-count');

 const model=()=>s.mode==='interactive'?normalizeTemplate(cleanInteractive(),'interactive'):s.chosen;
 const visible=()=>{
  const q=s.query.trim().toLowerCase();
  return templates.filter(t=>(s.filter==='all'||(s.filter==='starred'?starred.has('tpl:'+t.id):t.category===s.filter))
   &&(!s.language||t.language===s.language)&&(!q||(t.name+' '+t.body+' '+(t.header?.text||'')).toLowerCase().includes(q)));
 };
 const paintList=()=>{
  const list=visible();
  results.innerHTML=list.map(t=>{
   const on=s.chosen?.id===t.id, star=starred.has('tpl:'+t.id);
   return '<li><button type="button" class="tpl-pick" data-id="'+esc(t.id)+'" aria-pressed="'+on+'"><b dir="auto">'+esc(t.name)+'</b>'
    +'<small dir="auto">'+esc(t.body.slice(0,110))+'</small><span class="tpl-meta"><bdi dir="ltr">'+esc(t.language)+'</bdi>'
    +(t.category?' · '+esc((senderCategories.find(([c])=>c===t.category)||[,t.category])[1]):'')+(t.variables.length?' · '+sv(`${t.variables.length} قيم`,`${t.variables.length} values`):'')+'</span></button>'
    +'<button type="button" class="tpl-star" data-star="'+esc(t.id)+'" aria-pressed="'+star+'" aria-label="'+esc((star?sv('إزالة النجمة عن ','Unstar '):sv('تمييز بنجمة ','Star '))+t.name)+'">'+icon('star')+'</button></li>';
  }).join('')||'<li class="tpl-none">'+(templates.length?sv('لا توجد قوالب مطابقة. غيّر البحث أو التصفية.','No matching templates. Change the search or filter.')
   :sv('لا توجد قوالب معتمدة لهذا الحساب. زامن القوالب من الإعدادات ← قوالب واتساب.','No approved templates for this account. Sync them in Settings → WhatsApp templates.'))+'</li>';
  count.textContent=templates.length?sv(`${list.length} من ${templates.length}`,`${list.length} of ${templates.length}`):'';
 };
 const paintPreview=()=>{
  const m=s.peek||model();
  phone.innerHTML=m?templatePreview(m,s.peek?sampleValues(m):s.values):'<p class="tpl-none">'+sv('اختر قالبًا لترى المعاينة.','Choose a template to see the preview.')+'</p>';
  phone.dataset.peek=s.peek?'true':'false';
 };
 const paintProblems=()=>{
  const m=model();
  const list=m?validateTemplate(m,s.values):[{code:'none',text:sv('اختر قالبًا.','Choose a template.')}];
  problems.innerHTML=list.map(e=>'<li>'+esc(e.text)+'</li>').join('');
  return list;
 };
 const paintFields=()=>{
  const title=root.querySelector('#tpl-editor-title');
  if(s.mode==='interactive'){title.textContent=sv('محتوى الرسالة','Message content');fields.innerHTML=interactiveFields(s.interactive);}
  else{title.textContent=sv('القيم','Values');fields.innerHTML=s.chosen?variableEditor(s.chosen,s.values,{context:ticket,attachments:ticket.attachments||[]}):'';}
  enhanceWithin(fields);
 };
 const paint=()=>{paintList();paintFields();paintPreview();paintProblems()};

 // Library: search, filters, choose, peek, star.
 root.querySelector('.tpl-search').addEventListener('input',e=>{s.query=e.target.value;paintList()});
 root.querySelector('.tpl-language')?.addEventListener('change',e=>{s.language=e.target.value;paintList()});
 root.querySelector('.tpl-filters').addEventListener('click',e=>{
  const chip=e.target.closest('[data-filter]');if(!chip)return;
  s.filter=chip.dataset.filter;root.querySelectorAll('[data-filter]').forEach(c=>c.setAttribute('aria-pressed',String(c===chip)));paintList();
 });
 results.addEventListener('click',async e=>{
  const pick=e.target.closest('.tpl-pick'), star=e.target.closest('.tpl-star');
  if(pick){s.chosen=templates.find(t=>t.id===pick.dataset.id);s.peek=null;fill();paint();root.querySelector('.tpl-pick[aria-pressed=true]')?.focus();return}
  if(!star)return;
  const key='tpl:'+star.dataset.star, on=!starred.has(key);
  star.disabled=true;
  try{await send('/v2/template-favorites/'+encodeURIComponent(key),on?'PUT':'DELETE',{});on?starred.add(key):starred.delete(key)}
  catch(err){toast(serviceError(err))}
  finally{if(drawer.open){paintList();results.querySelector('[data-star="'+CSS.escape(star.dataset.star)+'"]')?.focus()}}
 });
 const peek=target=>{const pick=target?.closest?.('.tpl-pick');const t=pick&&templates.find(x=>x.id===pick.dataset.id);s.peek=t&&t!==s.chosen?t:null;paintPreview()};
 onPointedAt(results,peek);
 results.addEventListener('focusin',e=>peek(e.target));
 results.addEventListener('pointerleave',()=>{if(!results.contains(document.activeElement))peek(null)});
 results.addEventListener('focusout',e=>{if(!results.contains(e.relatedTarget))peek(null)});

 // Values and the interactive builder.
 fields.addEventListener('input',e=>{
  const v=e.target.closest('[data-var]');
  if(v){s.values[v.dataset.var]=v.value;paintPreview();paintProblems();return}
  const f=e.target.closest('[data-i]');if(!f)return;
  setInteractive(s.interactive,f.dataset.i,f.value);paintPreview();paintProblems();
 });
 fields.addEventListener('change',e=>{
  const v=e.target.closest('select[data-var]');if(v){s.values[v.dataset.var]=v.value;paintPreview();paintProblems();return}
  const type=e.target.closest('[name=tpl-itype]');if(type){s.interactive.type=type.value;paintFields();paintPreview();paintProblems();fields.querySelector('[name=tpl-itype]:checked')?.focus()}
 });
 fields.addEventListener('click',e=>{
  const source=e.target.closest('.tpl-source');
  if(source){const input=fields.querySelector('[data-var="'+CSS.escape(source.dataset.fill)+'"]');s.values[source.dataset.fill]=source.dataset.value;if(input)input.value=source.dataset.value;paintPreview();paintProblems();input?.focus();return}
  const act=e.target.closest('[data-act]');if(!act)return;
  const m=s.interactive, [verb,a,b]=act.dataset.act.split(':');
  const rows=m.sections.reduce((n,x)=>n+x.rows.length,0);
  if(verb==='add-button'&&m.buttons.length<3)m.buttons.push({title:''});
  if(verb==='drop-button'&&m.buttons.length>1)m.buttons.splice(+a,1);
  if(verb==='add-row'&&rows<10)m.sections[+a].rows.push({title:'',description:''});
  if(verb==='drop-row'&&rows>1){m.sections[+a].rows.splice(+b,1);if(!m.sections[+a].rows.length)m.sections.splice(+a,1)}
  if(verb==='add-section'&&m.sections.length<10&&rows<10)m.sections.push({title:'',rows:[{title:'',description:''}]});
  paintFields();paintPreview();paintProblems();
  (fields.querySelector('[data-focus-after]')||fields.querySelector('[data-act="'+act.dataset.act+'"]'))?.focus();
 });
 root.querySelector('.tpl-modes').addEventListener('change',e=>{
  if(e.target.name!=='tpl-mode')return;
  s.mode=e.target.value;s.peek=null;root.dataset.mode=s.mode;paint();
 });

 // A retry of the same message after a network failure reuses its idempotency key, so it cannot be sent twice.
 let operation=null;
 async function submit(){
  const m=model(), errors=paintProblems();
  if(errors.length){problems.querySelector('li')?.scrollIntoView({block:'nearest'});throw new Error(errors[0].text)}
  const key=operation&&operation.sig===JSON.stringify([s.mode,s.chosen?.id,s.values,s.interactive])?operation.key:crypto.randomUUID();
  operation={key,sig:JSON.stringify([s.mode,s.chosen?.id,s.values,s.interactive])};
  const payload=s.mode==='interactive'?{kind:'interactive',body:m.body,interactive:cleanInteractive()}:templatePayload(m,s.values);
  // The thread may change while the drawer is open; send against the version the inbox holds now.
  try{await send('/v2/tickets/'+ticket.id+'/messages','POST',{...payload,direction:'out',version:version()},{'Idempotency-Key':key})}
  catch(e){e.message=serviceError(e);throw e}
  onSent?.();
 }
 function cleanInteractive(){
  const m=s.interactive, base={type:m.type,header:m.header.trim(),body:m.body,footer:m.footer.trim()};
  return m.type==='button'?{...base,buttons:m.buttons.filter(b=>b.title.trim()).map(b=>({title:b.title.trim()}))}
   :{...base,button:m.button.trim(),sections:m.sections.map(x=>({title:x.title.trim(),rows:x.rows.filter(r=>r.title.trim()).map(r=>({title:r.title.trim(),description:r.description.trim()}))})).filter(x=>x.rows.length)};
 }
 paint();
 return drawer;
}

// Field paths: "header", "buttons.0.title", "sections.1.rows.2.description".
function setInteractive(m,path,value){
 const keys=path.split('.');let at=m;
 for(const k of keys.slice(0,-1))at=at[k];
 at[keys.at(-1)]=value;
}

function interactiveFields(m){
 const L=templateLimits.interactive, rows=m.sections.reduce((n,x)=>n+x.rows.length,0);
 const input=(path,label,value,max,{area=false,required=false}={})=>{
  const id='tpl-i-'+path.replace(/\./g,'-');
  return '<div class="field tpl-ifield"><label for="'+id+'">'+label+'</label>'
   +(area?'<textarea id="'+id+'" data-i="'+path+'" dir="auto" rows="3" maxlength="'+max+'"'+(required?' required':'')+'>'+esc(value)+'</textarea>'
    :'<input id="'+id+'" data-i="'+path+'" dir="auto" maxlength="'+max+'" value="'+esc(value)+'"'+(required?' required':'')+' autocomplete="off">')
   +'<small class="tpl-limit" aria-hidden="true">'+value.length+' / '+max+'</small></div>';
 };
 const remove=(act,label)=>'<button type="button" class="ws-icon-button tpl-remove" data-act="'+act+'" aria-label="'+esc(label)+'">'+icon('close')+'</button>';
 let out='<fieldset class="tpl-itype"><legend>'+sv('الشكل','Format')+'</legend>'
  +'<label><input type="radio" name="tpl-itype" value="button"'+(m.type==='button'?' checked':'')+'>'+sv('أزرار رد (حتى 3)','Reply buttons (up to 3)')+'</label>'
  +'<label><input type="radio" name="tpl-itype" value="list"'+(m.type==='list'?' checked':'')+'>'+sv('قائمة خيارات (حتى 10)','List of options (up to 10)')+'</label></fieldset>'
  +input('header',sv('العنوان (اختياري)','Header (optional)'),m.header,L.header)
  +input('body',sv('نص الرسالة','Message'),m.body,m.type==='list'?L.list_body:L.body,{area:true,required:true})
  +input('footer',sv('التذييل (اختياري)','Footer (optional)'),m.footer,L.footer);
 if(m.type==='button'){
  out+='<fieldset class="tpl-group"><legend>'+sv('أزرار الرد','Reply buttons')+'</legend>'+m.buttons.map((b,i)=>'<div class="tpl-row">'+input('buttons.'+i+'.title',sv(`الزر ${i+1}`,`Button ${i+1}`),b.title,L.reply_title,{required:true})
   +(m.buttons.length>1?remove('drop-button:'+i,sv(`حذف الزر ${i+1}`,`Remove button ${i+1}`)):'')+'</div>').join('')
   +(m.buttons.length<L.reply_buttons?'<button type="button" class="outline small" data-act="add-button">'+icon('plus')+sv('إضافة زر','Add button')+'</button>':'')+'</fieldset>';
 } else {
  out+=input('button',sv('نص زر فتح القائمة','Button that opens the list'),m.button,L.list_button,{required:true});
  out+=m.sections.map((x,si)=>'<fieldset class="tpl-group"><legend>'+sv(`القسم ${si+1}`,`Section ${si+1}`)+'</legend>'+input('sections.'+si+'.title',sv('اسم القسم','Section name'),x.title,L.section_title,{required:true})
   +x.rows.map((r,ri)=>'<div class="tpl-row tpl-option">'+input('sections.'+si+'.rows.'+ri+'.title',sv(`الخيار ${ri+1}`,`Option ${ri+1}`),r.title,L.row_title,{required:true})
    +input('sections.'+si+'.rows.'+ri+'.description',sv('وصف (اختياري)','Description (optional)'),r.description,L.row_description)
    +(rows>1?remove('drop-row:'+si+':'+ri,sv(`حذف الخيار ${ri+1}`,`Remove option ${ri+1}`)):'')+'</div>').join('')
   +(rows<L.rows?'<button type="button" class="outline small" data-act="add-row:'+si+'">'+icon('plus')+sv('إضافة خيار','Add option')+'</button>':'')+'</fieldset>').join('')
   +(rows<L.rows&&m.sections.length<L.sections?'<button type="button" class="outline small" data-act="add-section">'+icon('plus')+sv('إضافة قسم','Add section')+'</button>':'')
   +'<p class="tpl-hint">'+sv(`${rows} من ${L.rows} خيارات في القائمة كلها.`,`${rows} of ${L.rows} options across the list.`)+'</p>';
 }
 return out;
}
