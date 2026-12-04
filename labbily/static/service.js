'use strict';
let serviceSelection=null, serviceStream=null, inboxFilters;
const inboxDrafts=new Map();
let inboxPeople=[];
const TICKET_WINDOW=1000;
const renderedMessages=new WeakMap();

function reconcileThreadMessages(container,ticket) {
 const atEnd=container.scrollHeight-container.clientHeight-container.scrollTop<40;
 const top=container.getBoundingClientRect().top;
 const anchor=[...container.children].find(node=>node.getBoundingClientRect().bottom>top);
 const offset=anchor?.getBoundingClientRect().top;
 const previous=new Map([...container.children].map(node=>[node.dataset.message,node]));
 const template=document.createElement('template');
 let cursor=container.firstElementChild;
 for(const message of ticket.messages){
  const markup=messageBubble({
   direction:message.agent_result ? message.direction+' ai' : message.direction,
   sender:message.agent_result ? agentResultLabel(message.agent_result) : message.direction==='in' ?
    esc(ticket.identity.name) : message.direction==='note' ? sv('ملاحظة الفريق','Team note') : sv('فريق الخدمة','Service team'),
   body:message.body,source:message.agent_source,
   metadata:'<span class="message-state">'+ss(message.status)+'</span> · <bdi>'+epoch(message.occurred_at)+'</bdi>'+
    (message.direction!=='note'?` <button type="button" class="link-button" data-reply="${esc(message.id)}">${sv('رد','Reply')}</button>`:'')
  }).replace(/^(<article[^>]*>)/,'$1'+quoteMarkup(ticket,message));
  let row=previous.get(message.id);
  previous.delete(message.id);
  if(!row || renderedMessages.get(row)!==markup){
   template.innerHTML=markup;
   const next=template.content.firstElementChild;
   next.dataset.message=message.id;
   if(row){
    // Status changes should keep the bubble and any text selection inside it.
    row.querySelector('small:last-child').replaceWith(next.querySelector('small:last-child').cloneNode(true));
    if(!row.isEqualNode(next)){
     if(cursor===row) cursor=row.nextElementSibling;
     row.replaceWith(next);
     row=next;
    }
   }else row=next;
   renderedMessages.set(row,markup);
  }
  if(row!==cursor) container.insertBefore(row,cursor);
  cursor=row.nextElementSibling;
 }
 for(const stale of previous.values()) stale.remove();
 if(atEnd) container.scrollTop=container.scrollHeight;
 else if(anchor?.isConnected) container.scrollTop+=anchor.getBoundingClientRect().top-offset;
}

// IN-08: a quoted message links back to the original in the same timeline.
function quoteMarkup(ticket,message){
 if(!message.reply_to_id) return '';
 const quoted=ticket.messages.find(item=>item.id===message.reply_to_id);
 const text=quoted?quoted.body.slice(0,120):sv('رسالة أقدم','Earlier message');
 return `<button type="button" class="message-quote" data-jump="${esc(message.reply_to_id)}"><span dir="auto">${esc(text)}</span></button>`;
}
// Form values and operation keys live only in the active identity's tab.
function sameReply(left,right){
 return ['body','direction','mention_id','attachment_id','reply_to_id'].every(field=>(left[field]||'')===(right[field]||''));
}
function stopTicketUpdates() {
  serviceStream?.stop();
  serviceStream = null;
}
addEventListener('labbily:routeleave', stopTicketUpdates);
addEventListener('labbily:identitychange', () => {stopTicketUpdates(); serviceSelection = null; inboxDrafts.clear(); inboxFilters=null});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) serviceStream?.stop();
  else serviceStream?.start();
});
const v1Inbox=inboxView;
inboxView=async function(main){
 stopTicketUpdates();
 const pageSize=40;
 const params=new URLSearchParams(inboxFilters);
 params.set('limit',pageSize+1);
 const [data,team,replies,views]=await Promise.all([api('/v2/tickets?'+params),api('/team'),api('/v2/replies'),api('/v2/inbox-views')]);
 let hasMore=data.length>pageSize, request=0, ticketRequest=0, timer;
 inboxPeople=team.filter(a=>a.active&&['admin','supervisor','sales'].includes(a.role));
 const routeSignal=routeReads.signal;
 let saveDraft=()=>{};
 routeSignal.addEventListener('abort',()=>{saveDraft();clearTimeout(timer)},{once:true});
 if(hasMore)data.pop();
 main.innerHTML=heading(sv('صندوق المحادثات','Inbox'),sv('محادثات الفريق عبر القنوات المتصلة.','Team conversations across connected channels.'),'<div class="actions">'+button('new-conversation',icon('plus')+' '+esc(sv('محادثة جديدة','New conversation')))+button('legacy-inbox',sv('سجل V1','V1 archive'),'light')+'</div>')+
 `<div class="service-kpis"><div><strong>${data.length}</strong><span>${sv('الطلبات المعروضة','Visible tickets')}</span></div><div><strong>${data.filter(t=>!t.assignee_id).length}</strong><span>${sv('تحتاج إسنادًا','Unassigned')}</span></div><div><strong>${data.filter(t=>t.priority==='urgent').length}</strong><span>${sv('عاجلة','Urgent')}</span></div></div><div class="service-toolbar"><input id="service-search" type="search" aria-label="${sv('بحث المحادثات','Search conversations')}" placeholder="${sv('ابحث عن عميل أو معرّف…','Search customer or ID…')}"><select id="service-state" aria-label="${sv('الحالة','Status')}"><option value="">${sv('كل الحالات','All statuses')}</option>${Object.keys(sl).slice(0,6).map(x=>`<option value="${x}">${ss(x)}</option>`).join('')}</select><button class="light" id="service-refresh">${sv('تحديث','Refresh')}</button></div>
 <div class="service-workspace"><aside class="service-list"><div id="inbox-list-feedback"></div><div id="service-list"></div><button class="light" id="more-tickets" data-cursor-more hidden>${sv('تحميل المزيد','Load more')}</button></aside><section class="service-thread" id="service-thread">${empty(sv('اختر طلبًا للمتابعة','Choose a ticket'),sv('تظهر المحادثات بعد استقبال أحداث قناة مُعدّة.','Conversations appear after a configured channel receives events.'))}</section><aside class="customer-context" id="customer-context" hidden></aside></div>`;
 document.querySelector('#legacy-inbox').onclick=()=>{stopTicketUpdates();serviceSelection=null;return v1Inbox(main)};
 document.querySelector('#new-conversation').onclick=studioActions(main,()=>startConversation());
 function list(){if(!main.isConnected||!main.querySelector('#service-list'))return;
  const filtered=Object.entries(inboxFilters||{}).some(([key,value])=>key==='scope'?value!=='all':key==='order'?false:!!value);
  const focus=main.querySelector("#service-list :focus")?.dataset.ticket;
  const counts=[data.length,data.filter(t=>!t.assignee_id).length,data.filter(t=>t.priority==='urgent').length];
  main.querySelectorAll('.service-kpis strong').forEach((el,i)=>{el.textContent=counts[i]});
  main.querySelector('#more-tickets').hidden=!hasMore;
  main.querySelector('#service-list').innerHTML=data.map(t=>`<button class="service-ticket ${serviceSelection===t.id?'active':''}" data-ticket="${t.id}" aria-pressed="${serviceSelection===t.id}"><span class="service-channel">${esc(t.channel)} · ${esc(t.account_label)}</span><strong><bdi>${esc(t.name)}</bdi>${t.unread_count>0?' <b class="unread-count">'+Number(t.unread_count)+'</b>':''}${t.has_draft?' <span class="draft-flag">'+sv('مسودة','Draft')+'</span>':''}${t.archived_at?' <span class="draft-flag">'+sv('مؤرشفة','Archived')+'</span>':''}</strong><small>${esc((t.last_message||'').slice(0,90))}</small>${t.agent_name&&!t.automation_paused&&!t.assignee_id?'<small>'+icon('ai-assistant')+' '+esc(t.agent_name)+'</small>':''}<span>${ss(t.status)} · ${esc(t.team)}</span><small><bdi>${epoch(t.updated_at)}</bdi></small></button>`).join('')||(empty(filtered?sv('لا توجد محادثات مطابقة','No matching conversations'):sv('لا توجد محادثات بعد','No conversations yet'))+(!filtered&&me.role==='admin'?'<a class="button light" href="/app/channels">'+sv('إضافة قناة','Add channel')+'</a>':''));main.querySelectorAll('[data-ticket]').forEach(item=>item.onclick=async event=>{
   await open(item.dataset.ticket);
   if(event.detail===0 && serviceSelection===item.dataset.ticket) main.querySelector('.service-messages')?.focus();
  });
  if(focus) main.querySelector(`[data-ticket="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
 }
 let detailRead, refreshSelected, listRead;
 async function open(id){
  const attempt=++ticketRequest;
  detailRead?.abort();
  detailRead=new AbortController();
  saveDraft();
  const thread=main.querySelector('#service-thread');
  const context=main.querySelector('#customer-context');
  refreshSelected=null;
  stopTicketUpdates();serviceSelection=id;list();
  main.querySelector('.service-workspace').classList.add('thread-open');
  context.hidden=true;
  context.replaceChildren();
  thread.replaceChildren(loadingStatus(sv('جارٍ تحميل المحادثة…','Loading conversation…')));
  let t;
  try {
   t=await api('/v2/tickets/'+id,{signal:detailRead.signal});
  } catch(error){
   if(error.name==='AbortError' || attempt!==ticketRequest || !thread.isConnected) return;
   if([403,404].includes(error.status)) inboxDrafts.delete(id);
   thread.innerHTML=errorState(serviceError(error),button('retry-ticket',tr("إعادة المحاولة")));
   thread.querySelector('#retry-ticket').onclick=()=>open(id);
   thread.prepend(backButton(id));
   return;
  }
  if(attempt!==ticketRequest || serviceSelection!==id || !main.isConnected)return;
  let current=t, reading=false, refreshPending=false;
  renderCustomerContext(main,t);
  inboxTicketActions(main,t,()=>current);
  let seenVersion=null;
  function markSeen(snapshot){
   const row=data.find(item=>item.id===id);
   if(seenVersion===snapshot.version || (row?.version===snapshot.version && row.unread_count===0)) return;
   seenVersion=snapshot.version;
   const badge=main.querySelector('.service-ticket.active .unread-count');
   if(badge) badge.hidden=true;
   send('/v2/tickets/'+id+'/seen','POST',{version:snapshot.version}).then(result=>{
    if(attempt!==ticketRequest || !main.isConnected) return;
    if(!result.recorded){if(seenVersion===snapshot.version) seenVersion=null;return}
    if(row && row.version<=snapshot.version) {row.unread_count=0;row.version=snapshot.version}
    if(main.querySelector('[name=scope]')?.value==='unread') change();
    else list();
   }).catch(()=>{if(seenVersion===snapshot.version) seenVersion=null})
     .finally(()=>{if(badge?.isConnected) badge.hidden=false});
  }
  markSeen(t);
 document.querySelector('#service-thread').innerHTML=`<button type="button" id="back-to-tickets" class="light small">${sv('قائمة المحادثات','Conversation list')}</button><header class="service-thread-head"><div><h2><bdi>${esc(t.identity.name)}</bdi></h2><p id="ticket-overview"></p></div>${button('ticket-manage',sv('إدارة الطلب','Manage ticket'),'light small')}</header><div class="thread-status"><span id="stream-status" role="status"></span><span id="ticket-automation"></span></div><div class="service-policy"></div><div id="thread-feedback"></div><button type="button" class="light small" id="older-messages" hidden>${sv('عرض رسائل أقدم','Show earlier messages')}</button><div class="messages service-messages" role="region" tabindex="0" aria-label="${sv('الرسائل','Messages')}"></div><form id="service-composer" class="composer">${errorBox}<div class="service-toolbar">${select('direction',sv('نوع الرسالة','Message mode'),[['note',sv('ملاحظة داخلية','Internal note')],['out',sv('رد للعميل','Customer reply')]])}${select('saved',sv('رد محفوظ','Saved reply'),[['','—'],...replies.map(r=>[r.id,r.title])])}</div>${disclosure(sv('مرفقات الرسالة','Message attachments'),select('attachment_id',sv('مرفق اختياري لواتساب','Optional WhatsApp attachment'),[['','—'],...t.attachments.map(a=>[a.id,a.mime_type+' · '+Math.ceil(a.size_bytes/1024)+' KB'])]),'composer-options')}<div class="reply-target" id="reply-target" hidden><span dir="auto"></span><button type="button" class="link-button" id="reply-cancel">${sv('إلغاء الاقتباس','Cancel quote')}</button></div><input type="hidden" name="reply_to_id" value="">${area('body',sv('نص الرسالة','Message text'))}<div class="actions"><button type="submit">${sv('حفظ الملاحظة أو إدراج الرد للإرسال','Save note or queue reply')}</button><button type="button" class="light" id="template-reply">${sv('قالب واتساب','WhatsApp template')}</button></div><p class="micro">${sv('الملاحظات لا تصل للعميل. القبول لدى المزود لا يعني التسليم.','Notes stay internal. Provider acceptance is not delivery.')}</p></form><details class="thread-tools"><summary>${sv('المرفقات وإجراءات المحادثة','Attachments and conversation actions')}</summary><div class="service-toolbar"><label class="field">${sv('مرفق آمن حتى 2 MB','Secure attachment up to 2 MB')}<input id="attachment-file" type="file" accept="image/png,image/jpeg,application/pdf"></label><button class="light" id="attachment-upload">${sv('فحص ورفع','Scan and upload')}</button></div><div>${t.attachments.map(a=>`<button class="light small" data-download="${a.id}">${esc(a.mime_type)} · ${Math.ceil(a.size_bytes/1024)} KB</button>`).join('')}</div><div class="service-toolbar"><button class="light" id="ticket-consent">${sv('توثيق موافقة','Record consent')}</button><button class="light" id="ticket-rating">${sv('تسجيل تقييم','Record rating')}</button>${me.role!=='sales'?button('ticket-hold',sv('حظر الحذف / رفع الحظر','Hold / release deletion'),'light'):''}${me.role==='admin'?button('ticket-crm',sv('ربط عميل CRM','Link CRM customer'),'light'):''}${button('ticket-suggest',sv('اقتراح رد','Suggest reply'),'light')}${me.role!=='sales'?button('reply-create',sv('إضافة رد محفوظ','Add saved reply'),'light'):''}</div></details>`;
 const messages=thread.querySelector('.service-messages');
 // IN-04: earlier pages stay above the live window and are never re-fetched as new arrivals.
 let older=[];
 const timeline=snapshot=>older.length?{...snapshot,messages:[...older.filter(o=>!snapshot.messages.some(m=>m.id===o.id)),...snapshot.messages]}:snapshot;
 const earlier=thread.querySelector('#older-messages');
 earlier.hidden=t.messages.length<TICKET_WINDOW;
 earlier.onclick=async()=>{
  const first=timeline(current).messages[0];
  if(!first) return;
  earlier.disabled=true;
  try{
   const page=await api('/v2/tickets/'+encodeURIComponent(id)+'/messages?before='+encodeURIComponent(first.created_at+'|'+first.id));
   if(!messages.isConnected) return;
   older=[...page.messages,...older];
   earlier.hidden=!page.more;
   reconcileThreadMessages(messages,timeline(current));
  }catch(error){toast(serviceError(error))}finally{earlier.disabled=false}
 };
 messages.addEventListener('click',event=>{
  const reply=event.target.closest('[data-reply]');
  if(reply){setReply(reply.dataset.reply);return}
  const jump=event.target.closest('[data-jump]');
  const target=jump&&messages.querySelector(`[data-message="${CSS.escape(jump.dataset.jump)}"]`);
  if(target){target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});target.classList.add('message-highlight');setTimeout(()=>target.classList.remove('message-highlight'),1600)}
 });
 paintThreadHeader(t);
 reconcileThreadMessages(messages,t);
 const editor=thread.querySelector('#service-composer');
 let operation=inboxDrafts.get(id)?.operation;
 const back=thread.querySelector('#back-to-tickets');
 back.replaceWith(backButton(id));
 saveDraft=()=>{
  if(!editor.isConnected) return;
  const draft=formData(editor);
  inboxDrafts.delete(id);
  if(draft.body || draft.attachment_id){
   inboxDrafts.set(id,{fields:draft,operation});
   if(inboxDrafts.size>20) inboxDrafts.delete(inboxDrafts.keys().next().value);
  }
  persistDraft(draft);
 };
 // IN-05: the server keeps one draft per member and conversation, so it survives devices and reloads.
 let storedDraft=null, draftTimer;
 function persistDraft(draft=formData(editor)){
  clearTimeout(draftTimer);
  const body=(draft.body||'').slice(0,4000);
  const value={body,direction:draft.direction==='note'?'note':'out',reply_to_id:draft.reply_to_id||''};
  if(storedDraft && sameReply(storedDraft,value) && storedDraft.direction===value.direction) return;
  if(!storedDraft && !body) return;
  storedDraft=value;
  send('/v2/tickets/'+encodeURIComponent(id)+'/draft','PUT',value).catch(()=>{storedDraft=null});
 }
 editor.addEventListener('input',()=>{clearTimeout(draftTimer);draftTimer=setTimeout(()=>{if(editor.isConnected&&serviceSelection===id)persistDraft()},1500)});
 const replyBox=thread.querySelector('#reply-target');
 function setReply(messageId){
  const quoted=timeline(current).messages.find(m=>m.id===messageId);
  editor.elements.reply_to_id.value=quoted?messageId:'';
  replyBox.hidden=!quoted;
  replyBox.querySelector('span').textContent=quoted?sv('رد على: ','Replying to: ')+quoted.body.slice(0,120):'';
  if(quoted) editor.elements.body.focus();
 }
 thread.querySelector('#reply-cancel').onclick=()=>{setReply('');editor.elements.body.focus()};
 thread.querySelector('#ticket-manage').onclick=()=>{
  const t=current;
  const assignment=me.role==='sales'?'':select('assignee_id',sv('إسناد إلى موظف','Assign to teammate'),
   [['',sv('غير مسند','Unassigned')],...team.filter(a=>a.active&&['admin','supervisor','sales'].includes(a.role))
    .map(a=>[a.id,a.name])],t.assignee_id||'');
  modal(sv('إدارة الطلب','Manage ticket'),
   select('status',sv('الحالة','Status'),Object.keys(sl).slice(0,6).map(x=>[x,ss(x)]),t.status)+assignment+
   select('priority',sv('الأولوية','Priority'),['low','normal','high','urgent'],t.priority)+
   field('category',sv('التصنيف','Category'),'text',t.category)+field('team',sv('الفريق','Team'),'text',t.team)+
   field('branch',sv('الفرع','Branch'),'text',t.branch,false)+select('language',sv('اللغة','Language'),['ar','en'],t.language)+
   field('resolution_code',sv('رمز الحل عند الإغلاق','Resolution code when closing'),'text',t.resolution_code,false)+
   field('followup',sv('موعد المتابعة بتوقيت الرياض','Follow-up in Riyadh time'),'datetime-local',
    t.followup_at?new Date(t.followup_at*1000+10800000).toISOString().slice(0,16):'',false)+
   field('next_action',sv('الإجراء التالي','Next action'),'text',t.next_action||'',false)+
   field('campaign',sv('مصدر الحملة','Campaign source'),'text',t.campaign||'',false)+
   area('summary',sv('ملخص التصعيد والمتابعة','Escalation and follow-up summary'),t.summary,false),
   d=>send('/v2/tickets/'+id,'PATCH',{...d,assignee_id:d.assignee_id??t.assignee_id,
    followup_at:d.followup?Math.floor(new Date(d.followup+':00+03:00').getTime()/1000):null,version:t.version}));
 };
 const form=document.querySelector('#service-composer');mountCopilot(form,t);const mention=document.createElement('div');mention.innerHTML=select('mention_id',sv('إشارة داخلية إلى','Mention in team note'),[['','—'],...team.filter(v=>v.active&&['admin','supervisor','sales'].includes(v.role)&&(v.role!=='sales'||v.id===t.assignee_id)).map(v=>[v.id,v.name])]);form.elements.saved.closest('label').after(mention);form.elements.direction.onchange=()=>{mention.hidden=form.elements.direction.value!=='note'};form.elements.saved.onchange=()=>{const r=replies.find(r=>r.id===form.elements.saved.value);if(r)form.elements.body.value=r.body};
 const previous=inboxDrafts.get(id);
 if(previous){
   for(const [name,value] of Object.entries(previous.fields)){
     const input=form.elements.namedItem(name);
     if(input && input.type!=='file')input.value=value;
   }
   form.elements.direction.dispatchEvent(new Event('change'));
   setReply(previous.fields.reply_to_id||'');
   inboxDrafts.delete(id);
 }else{
  api('/v2/tickets/'+encodeURIComponent(id)+'/draft',{signal:detailRead.signal}).then(saved=>{
   storedDraft={body:saved.body,direction:saved.direction,reply_to_id:saved.reply_to_id||''};
   // Never overwrite what the member started typing while the draft loaded.
   if(!saved.body || !form.isConnected || form.elements.body.value) return;
   form.elements.body.value=saved.body;
   form.elements.direction.value=saved.direction;
   form.elements.direction.dispatchEvent(new Event('change'));
   setReply(saved.reply_to_id||'');
  }).catch(()=>{});
 }
 bindForm(form,async d=>{
  try{
   if(!operation || !sameReply(operation.fields,d)) operation={key:crypto.randomUUID(),fields:d};
   const submitted=operation;
   const attachment=t.attachments.find(a=>a.id===d.attachment_id);
   await send('/v2/tickets/'+id+'/messages','POST',{
    body:d.body,direction:d.direction,mention_id:d.direction==='note'?d.mention_id:'',
    version:current.version,attachment_id:d.attachment_id,reply_to_id:d.reply_to_id||'',
    kind:attachment?(attachment.mime_type.startsWith('image/')?'image':'document'):'text'
   },{'Idempotency-Key':submitted.key});
   const saved=inboxDrafts.get(id);
   if(saved?.operation===submitted && sameReply(saved.fields,d)) inboxDrafts.delete(id);
   if(!form.isConnected) return;
   operation=null;
   if(sameReply(formData(form),d)){
    form.elements.body.value='';
    form.elements.attachment_id.value='';
    setReply('');
    clearTimeout(draftTimer);
    storedDraft={body:'',direction:d.direction,reply_to_id:''};
   }
   await refreshThread();
  }catch(e){
   if(e.status===409) refreshThread();
   e.message=serviceError(e);throw e;
  }
 });
 document.querySelector('#template-reply').onclick=async()=>{const templates=(await api('/v2/templates')).filter(x=>x.account_id===t.account.id&&x.status==='APPROVED');if(!form.isConnected)return;const expected=current.version;if(!templates.length){toast(sv('لا توجد قوالب معتمدة متزامنة لهذا الحساب.','No synced approved templates for this account.'));return}modal(sv('إرسال قالب معتمد','Send approved template'),select('template_id',sv('القالب','Template'),templates.map(x=>[x.id,x.name+' · '+x.language]))+area('parameters',sv('معاملات النص بالترتيب، كل قيمة في سطر','Text parameters in order, one value per line'),'',false)+area('header_parameters',sv('معاملات العنوان النصي، كل قيمة في سطر','Header text parameters, one per line'),'',false)+select('header_attachment_id',sv('مرفق عنوان القالب','Template header attachment'),[['','—'],...t.attachments.map(a=>[a.id,a.mime_type])])+area('button_parameters',sv('معاملات الأزرار: رقم الزر=القيمة، كل زر بسطر','Button parameters: index=value, one per line'),'',false),async d=>{const p=templates.find(x=>x.id===d.template_id);await send('/v2/tickets/'+id+'/messages','POST',{body:p.name,direction:'out',kind:'template',template:p.name,language:p.language,parameters:d.parameters?d.parameters.split('\n'):[],header_parameters:d.header_parameters?d.header_parameters.split('\n'):[],header_attachment_id:d.header_attachment_id,button_parameters:Object.fromEntries((d.button_parameters||'').split('\n').filter(Boolean).map(v=>{const i=v.indexOf('=');if(i<1)throw Error(sv('صيغة الزر غير صحيحة','Invalid button format'));return [v.slice(0,i).trim(),v.slice(i+1)]})),version:expected},{'Idempotency-Key':crypto.randomUUID()})})};
 document.querySelector('#attachment-upload').onclick=async()=>{const f=document.querySelector('#attachment-file').files[0];if(!f)return;if(f.size>2*1024*1024){toast(sv('الحد الأقصى 2 MB','Maximum 2 MB'));return}try{const encoded=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f)});if(!form.isConnected)return;await send('/v2/tickets/'+id+'/attachments','POST',{mime_type:f.type,base64:encoded});if(form.isConnected) await open(id)}catch(e){toast(serviceError(e))}};
 wireRows('data-download',async mid=>{try{const r=await api('/v2/attachments/'+mid+'/download');location.assign(r.url)}catch(e){toast(serviceError(e))}});
 document.querySelector('#ticket-consent').onclick=()=>modal(sv('توثيق موافقة العميل','Record customer consent'),select('purpose',sv('الغرض','Purpose'),['template_messages','marketing','identity_link'])+area('source',sv('مصدر الموافقة ودليلها','Consent source and evidence'))+select('action',sv('الإجراء','Action'),[['record',sv('تسجيل','Record')],['revoke',sv('سحب','Revoke')]]),async d=>{await send('/v2/identities/'+t.identity_id+'/consents','POST',{...d,revoke:d.action==='revoke'});await open(id)});
 document.querySelector('#ticket-rating').onclick=()=>modal(sv('تقييم العميل الموثق','Evidenced customer rating'),select('score',sv('الدرجة من 5','Score out of 5'),['1','2','3','4','5'])+area('source',sv('مصدر التقييم','Rating source')),d=>send('/v2/tickets/'+id+'/rating','POST',{...d,score:Number(d.score)}));
 if(document.querySelector('#ticket-hold'))document.querySelector('#ticket-hold').onclick=()=>modal(sv('حفظ محتوى الطلب','Retain ticket content'),select('release',sv('الإجراء','Action'),[['false',sv('حظر حذف المحتوى','Hold content deletion')],['true',sv('رفع حظر الحذف','Release deletion hold')]])+area('reason',sv('سبب موثق','Documented reason')),d=>send('/v2/tickets/'+id+'/hold','POST',{reason:d.reason,release:d.release==='true'}));
 document.querySelector('#ticket-suggest').onclick=async()=>{const r=await api('/v2/tickets/'+id+'/suggestions');if(!form.isConnected)return;if(!r.suggestions.length){toast(sv('لا يوجد رد معتمد مطابق؛ يرجى متابعة الموظف.','No matching approved reply. Human follow-up required.'));return}modal(sv('اقتراح يحتاج مراجعتك','Suggestion requires your review'),select('reply',sv('المصدر: الردود المحفوظة','Source: saved replies'),r.suggestions.map(x=>[x.id,x.title])),async d=>{form.elements.body.value=r.suggestions.find(x=>x.id===d.reply).body})};
 if(document.querySelector('#ticket-crm'))document.querySelector('#ticket-crm').onclick=()=>modal(sv('ربط هوية مؤكدة بعميل','Link verified customer identity'),field('customer_id',sv('معرف العميل الحالي، أو اتركه لإنشاء عميل','Existing customer ID, or leave empty to create'),'text',t.identity.customer_id||'',false)+field('name',sv('اسم العميل الجديد','New customer name'),'text','',false)+field('phone',sv('رقم العميل المؤكد','Verified phone'),'text','',false)+area('evidence',sv('دليل تحقق الهوية','Identity verification evidence')),d=>send('/v2/identities/'+t.identity_id+'/crm','POST',d));
 const streamStatus=main.querySelector('#stream-status');
 let connections=0;
 const controller=new TicketUpdates({
   snapshot:t.stream_state,
   verifyAccess:()=>api('/v2/tickets/'+encodeURIComponent(id)),
   active:()=>form.isConnected && currentView==='inbox' && serviceSelection===id && !document.hidden,
   connect:()=>{
     streamMetrics.streamConnections++;
     if(connections++) streamMetrics.streamReconnects++;
     return new EventSource('/api/v2/tickets/'+encodeURIComponent(id)+'/stream');
   },
   onState:online=>{
     streamStatus.dataset.online=String(online);
     streamStatus.textContent=online ? sv('متصل بالتحديثات المباشرة','Live updates connected') :
       sv('التحديثات المباشرة غير متصلة','Live updates disconnected');
     if(online && thread.querySelector('#retry-thread')) refreshThread();
   },
   onDenied:denyTicket,
   onChange:()=>{
    streamMetrics.streamChanges++;
    invalidateWorkspaceReadModels(['tickets'],false);
    refreshThread();
   }
 });
 function denyTicket(){
  if(!form.isConnected || serviceStream!==controller) return;
  stopTicketUpdates();
  saveDraft=()=>{};
  serviceSelection=null;
  workspaceCache.clear();
  inboxDrafts.delete(id);
  if(dialog.open) dialog.close();
  const url=new URL(location.href);
  url.searchParams.delete('ticket');
  history.replaceState(history.state,'',url);
  renderDashboard('inbox');
 }
 function paintThreadHeader(ticket){
  const assignee=team.find(member=>member.id===ticket.assignee_id);
  const heading=thread.querySelector('#ticket-overview');
  heading.innerHTML=esc(ticket.account.label||ticket.account.channel)+' · '+ss(ticket.status)+' · <bdi>'+
   esc(assignee?.name || (ticket.assignee_id ? sv('مسند','Assigned') : sv('غير مسند','Unassigned')))+'</bdi>';
  const policy=thread.querySelector('.service-policy');
  policy.classList.toggle('expired',!ticket.reply_window_open);
  policy.innerHTML=(ticket.reply_window_open ?
   sv('نافذة الرد مفتوحة؛ يُعاد فحصها عند الإرسال.','Reply window open; checked again before dispatch.') :
   sv('نافذة الرد مغلقة؛ الرد النصي غير متاح.','Reply window closed; free-form reply unavailable.'))+' · '+ss(ticket.account.state);
  const automation=thread.querySelector('#ticket-automation');
  automation.textContent=ticket.automation_paused ? sv('الأتمتة متوقفة مؤقتًا','Automation paused') : sv('الأتمتة مفعّلة','Automation enabled');
  automation.hidden=ticket.automation_paused==null;
 }
 async function refreshThread(){
  refreshPending=true;
  if(reading || !form.isConnected) return;
  reading=true;
  const feedback=thread.querySelector('#thread-feedback');
  try{
   while(refreshPending && form.isConnected && serviceSelection===id){
    refreshPending=false;
    const snapshot=await api('/v2/tickets/'+encodeURIComponent(id),{signal:detailRead.signal});
    if(!form.isConnected || serviceSelection!==id) return;
    if(snapshot.version<current.version) continue;
    current=snapshot;
    paintThreadHeader(snapshot);
    reconcileThreadMessages(messages,timeline(snapshot));
    markSeen(snapshot);
    feedback.replaceChildren();
   }
  }catch(error){
   if(error.name==='AbortError' || !form.isConnected) return;
   if([401,403,404].includes(error.status)){denyTicket();return}
   feedback.innerHTML=errorState(serviceError(error),button('retry-thread',tr("إعادة المحاولة"),'light'));
   feedback.querySelector('button').onclick=refreshThread;
  }finally{reading=false}
 }
 refreshSelected=refreshThread;
 serviceStream=controller;
 controller.start();
 if(document.querySelector('#reply-create'))document.querySelector('#reply-create').onclick=()=>modal(sv('رد محفوظ','Saved reply'),field('title',sv('العنوان','Title'))+area('body',sv('النص ويمكن استخدام {{حقول}} لإكمالها يدويًا','Text; {{fields}} require manual completion')),d=>send('/v2/replies','POST',d));
 }
 function backButton(id){
  const back=document.createElement('button');
  back.type='button';back.id='back-to-tickets';back.className='light small';
  back.textContent=sv('قائمة المحادثات','Conversation list');
  back.onclick=()=>{
   saveDraft();
   detailRead?.abort();
   ++ticketRequest;
   const url=new URL(location.href);
   url.searchParams.delete('ticket');
   history.replaceState(history.state,'',url);
   const context=main.querySelector('#customer-context');
   context.hidden=true;context.replaceChildren();
   main.querySelector('#service-thread').innerHTML=empty(sv('اختر محادثة','Select a conversation'));
   stopTicketUpdates();serviceSelection=null;
   main.querySelector('.service-workspace').classList.remove('thread-open');list();
   main.querySelector(`[data-ticket="${CSS.escape(id)}"]`)?.focus();
  };
  return back;
 }
 const more=main.querySelector('#more-tickets');
 function criteria(){
  return {q:main.querySelector('#service-search').value.trim(),status:main.querySelector('#service-state').value,
   scope:main.querySelector('[name=scope]').value,channel:main.querySelector('[name=channel]').value,
   team:main.querySelector('[name=team_filter]').value.trim(),order:main.querySelector('[name=order]').value,
   assignee:main.querySelector('[name=assignee]').value,tag:main.querySelector('[name=tag]').value.trim()};
 }
 const feedback=main.querySelector('#inbox-list-feedback');
 async function loadPage(append=false){
  listRead?.abort();
  listRead=new AbortController();
  const current=++request,last=data.at(-1);
  const params=new URLSearchParams({...criteria(),limit:pageSize+1});
  if(append&&last)params.set('before',last.updated_at+'|'+last.id);
  more.disabled=true;
  feedback.replaceChildren(loadingStatus(tr("جارٍ تحميل البيانات…"),'loading-inline'));
  try{
   const page=await api('/v2/tickets?'+params,{signal:listRead.signal});
   if(current!==request||!more.isConnected)return;
   hasMore=page.length>pageSize;
   if(!append)data.length=0;
   const ids=new Set(data.map(t=>t.id));
   data.push(...page.slice(0,pageSize).filter(t=>!ids.has(t.id)));
   list();
   feedback.replaceChildren();
  }catch(error){
   if(current!==request || !more.isConnected || error.name==='AbortError')return;
   feedback.innerHTML=errorState(serviceError(error),button('retry-inbox-list',tr("إعادة المحاولة"),'light'));
   feedback.querySelector('button').onclick=()=>loadPage(append);
  }finally{if(current===request)more.disabled=false}
 }
 function change(){
  inboxFilters=criteria();
  listRead?.abort();++request;clearTimeout(timer);more.hidden=true;
  timer=setTimeout(()=>{if(more.isConnected)loadPage()},150);
 }
 const refresh=main.querySelector('#service-refresh');
 refresh.onclick=async()=>{
  refresh.disabled=true;
  invalidateWorkspaceReadModels(['tickets'],false);
  try{await Promise.all([loadPage(),serviceSelection && refreshSelected?.()])}
  catch(error){if(error.name!=='AbortError') toast(serviceError(error))}
  finally{refresh.disabled=false}
 };
 more.onclick=()=>loadPage(true).catch(e=>toast(e.message));
 addInboxControls(main,data,views,change);
 if(inboxFilters){
  main.querySelector('#service-search').value=inboxFilters.q;
  main.querySelector('#service-state').value=inboxFilters.status;
  for(const [name,value] of Object.entries({scope:inboxFilters.scope,channel:inboxFilters.channel,
    team_filter:inboxFilters.team,order:inboxFilters.order,assignee:inboxFilters.assignee||'',tag:inboxFilters.tag||''})){
   const input=main.querySelector(`[name="${name}"]`);
   if(input) input.value=value;
  }
 }
 const pane=main.querySelector('.service-list');
 const title=main.querySelector('.page-heading');
 title.querySelector('h1').textContent=sv('المحادثات','Conversations');title.querySelector('p').remove();
 pane.prepend(title,main.querySelector('.service-toolbar'),main.querySelector('.service-kpis'));
 list();
 const linked=new URLSearchParams(location.search).get('ticket');
 if(linked && /^[a-zA-Z0-9-]{1,64}$/.test(linked))await open(linked);
 else if(serviceSelection)await open(serviceSelection);
};

// IN-12: open the existing conversation or start one with a contact on a connected WhatsApp number.
async function startConversation(){
 const numbers=await api('/v2/conversation-channels');
 if(!numbers.length){toast(sv('لا يوجد رقم واتساب متصل مسموح لك.','No connected WhatsApp number is available to you.'));return}
 openFormDialog(dialog,sv('محادثة جديدة','New conversation'),
  '<label class="field full">'+sv('ابحث عن جهة اتصال','Find a contact')+'<input type="search" id="conversation-contact-search" dir="auto" autocomplete="off" maxlength="100"></label>'+
  '<fieldset class="full check-options" id="conversation-contacts"><legend>'+sv('جهة الاتصال','Contact')+'</legend><p class="small-text">'+sv('اكتب اسمًا أو رقمًا.','Type a name or number.')+'</p></fieldset>'+
  select('account_id',sv('رقم واتساب','WhatsApp number'),numbers.map(a=>[a.id,a.label||a.id]))+
  '<p class="full small-text">'+sv('إذا كانت هناك محادثة مفتوحة مع جهة الاتصال على هذا الرقم فستُفتح هي نفسها. خارج نافذة 24 ساعة تكون أول رسالة قالبًا معتمدًا.','If the contact already has an open conversation on this number, it opens instead. Outside the 24-hour window the first message must be an approved template.')+'</p>',
  async d=>{
   if(!d.contact_id)throw Error(sv('اختر جهة اتصال','Choose a contact'));
   const r=await send('/v2/conversations','POST',{contact_id:d.contact_id,account_id:d.account_id}).catch(e=>{throw Error(serviceError(e))});
   dialog.close();
   toast(r.existing?sv('فُتحت المحادثة الحالية','Opened the existing conversation'):r.template_required?sv('بدأت المحادثة. أرسل قالبًا معتمدًا أولًا.','Conversation started. Send an approved template first.'):sv('بدأت المحادثة','Conversation started'));
   serviceSelection=r.id;history.pushState(null,'','/app/inbox?ticket='+encodeURIComponent(r.id)+(LANG==='en'?'&lang=en':''));await renderDashboard('inbox');
  });
 const input=dialog.querySelector('#conversation-contact-search'),box=dialog.querySelector('#conversation-contacts');let timer,turn=0;
 input.oninput=()=>{clearTimeout(timer);timer=setTimeout(async()=>{
  const q=input.value.trim(),mine=++turn;if(q.length<2)return;
  try{
   const found=(await api('/v2/crm/contacts?'+new URLSearchParams({q,limit:'8'}))).items;
   if(mine!==turn||!dialog.open)return;
   box.innerHTML='<legend>'+sv('جهة الاتصال','Contact')+'</legend>'+(found.length?found.map(c=>'<label><input type="radio" name="contact_id" value="'+esc(c.id)+'"><bdi>'+esc(c.name)+'</bdi> · <bdi dir="ltr">'+esc(c.phone||'')+'</bdi></label>').join(''):'<p>'+sv('لا توجد نتائج','No matching contacts')+'</p>');
  }catch(e){toast(serviceError(e))}
 },250)};
 input.focus();
}
