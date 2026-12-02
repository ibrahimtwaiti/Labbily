'use strict';
let serviceSelection=null, serviceStream=null;
function stopTicketUpdates() {
  serviceStream?.stop();
  serviceStream = null;
}
addEventListener('labbily:routeleave', stopTicketUpdates);
addEventListener('labbily:identitychange', () => {stopTicketUpdates(); serviceSelection = null});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) serviceStream?.stop();
  else serviceStream?.start();
});
const v1Inbox=inboxView;
inboxView=async function(main){
 stopTicketUpdates();
 const pageSize=40;
 const [data,team,replies,views]=await Promise.all([api('/v2/tickets?limit='+ (pageSize+1)),api('/team'),api('/v2/replies'),api('/v2/inbox-views')]);
 let hasMore=data.length>pageSize, request=0, ticketRequest=0, timer;
 const workspaceDrafts=new Map();
 if(hasMore)data.pop();
 main.innerHTML=heading(sv('صندوق المحادثات','Inbox'),sv('محادثات الفريق عبر القنوات المتصلة.','Team conversations across connected channels.'),button('legacy-inbox',sv('سجل V1','V1 archive'),'light'))+
 `<div class="service-kpis"><div><strong>${data.length}</strong><span>${sv('الطلبات المعروضة','Visible tickets')}</span></div><div><strong>${data.filter(t=>!t.assignee_id).length}</strong><span>${sv('تحتاج إسنادًا','Unassigned')}</span></div><div><strong>${data.filter(t=>t.priority==='urgent').length}</strong><span>${sv('عاجلة','Urgent')}</span></div></div><div class="service-toolbar"><input id="service-search" aria-label="${sv('بحث','Search')}" placeholder="${sv('ابحث عن عميل أو معرّف…','Search customer or ID…')}"><select id="service-state" aria-label="${sv('الحالة','Status')}"><option value="">${sv('كل الحالات','All statuses')}</option>${Object.keys(sl).slice(0,6).map(x=>`<option value="${x}">${ss(x)}</option>`).join('')}</select><button class="light" id="service-refresh">${sv('تحديث','Refresh')}</button></div>
 <div class="service-workspace"><aside class="service-list"><div id="service-list"></div><button class="light" id="more-tickets" data-cursor-more hidden>${sv('تحميل المزيد','Load more')}</button></aside><section class="service-thread" id="service-thread">${empty(sv('اختر طلبًا للمتابعة','Choose a ticket'),sv('تظهر المحادثات بعد استقبال أحداث قناة مُعدّة.','Conversations appear after a configured channel receives events.'))}</section><aside class="customer-context" id="customer-context" hidden></aside></div>`;
 document.querySelector('#legacy-inbox').onclick=()=>{stopTicketUpdates();serviceSelection=null;return v1Inbox(main)};
 document.querySelector('#service-refresh').onclick=async()=>{invalidateWorkspaceReadModels(['tickets'],false);const draft=main.querySelector('#service-composer textarea')?.value||'',mode=main.querySelector('#service-composer [name=direction]')?.value;await inboxView(main);const newForm=main.querySelector('#service-composer');if(draft&&newForm){newForm.elements.body.value=draft;if(mode)newForm.elements.direction.value=mode}};
 function list(){if(!main.isConnected||!main.querySelector('#service-list'))return;
  const counts=[data.length,data.filter(t=>!t.assignee_id).length,data.filter(t=>t.priority==='urgent').length];
  main.querySelectorAll('.service-kpis strong').forEach((el,i)=>{el.textContent=counts[i]});
  main.querySelector('#more-tickets').hidden=!hasMore;
  main.querySelector('#service-list').innerHTML=data.map(t=>`<button class="service-ticket ${serviceSelection===t.id?'active':''}" data-ticket="${t.id}" aria-pressed="${serviceSelection===t.id}"><span class="service-channel">${esc(t.channel)} · ${esc(t.account_label)}</span><strong><bdi>${esc(t.name)}</bdi>${t.unread_count>0?' <b class="unread-count">'+Number(t.unread_count)+'</b>':''}</strong><small>${esc((t.last_message||'').slice(0,90))}</small>${t.agent_name&&!t.automation_paused&&!t.assignee_id?'<small>✦ '+esc(t.agent_name)+'</small>':''}<span>${ss(t.status)} · ${esc(t.team)}</span><small><bdi>${epoch(t.updated_at)}</bdi></small></button>`).join('')||(empty(sv('لا توجد محادثات بعد','No conversations yet'))+(me.role==='admin'?'<a class="button light" href="/app/channels">'+sv('إضافة قناة','Add channel')+'</a>':''));wireRows('data-ticket',open)}
 let detailRead;
 async function open(id){
  const attempt=++ticketRequest;
  detailRead?.abort();
  detailRead=new AbortController();
  stopTicketUpdates();serviceSelection=id;list();
  let t;
  try {
   t=await api('/v2/tickets/'+id,{signal:detailRead.signal});
  } catch(error){
   if(error.name==='AbortError') return;
   throw error;
  }
  if(attempt!==ticketRequest || serviceSelection!==id || !main.isConnected)return;
  renderCustomerContext(main,t);
  inboxTicketActions(main,t);
  const row=data.find(item=>item.id===id);
  // A synchronized zero count already covers this version for the authenticated reader.
  if(!row || row.version!==t.version || row.unread_count!==0){
   const badge=main.querySelector('.service-ticket.active .unread-count');
   if(badge) badge.hidden=true;
   send('/v2/tickets/'+id+'/seen','POST',{version:t.version}).then(result=>{
    if(!result.recorded || attempt!==ticketRequest || !main.isConnected) return;
    if(row) row.unread_count=0;
    if(main.querySelector('[name=scope]')?.value==='unread') change();
    else list();
   }).catch(()=>{}).finally(()=>{if(badge?.isConnected) badge.hidden=false});
  }
 const workspace=main.querySelector('.service-workspace');
 workspace.classList.add('thread-open');
 document.querySelector('#service-thread').innerHTML=`<button type="button" id="back-to-tickets" class="light small">${sv('قائمة المحادثات','Conversation list')}</button><header class="service-thread-head"><div><h2><bdi>${esc(t.identity.name)}</bdi></h2><p>${esc(t.account.channel)} · ${ss(t.status)}</p></div>${button('ticket-manage',sv('إدارة الطلب','Manage ticket'),'light small')}</header><div class="thread-status"><span id="stream-status" role="status"></span>${t.automation_paused == null ? '' : `<span>${icon('automation')} ${t.automation_paused ? sv('الأتمتة متوقفة مؤقتًا','Automation paused') : sv('الأتمتة مفعّلة','Automation enabled')}</span>`}</div><div class="service-policy ${t.reply_window_open?'':'expired'}">${t.reply_window_open?sv('نافذة الرد مفتوحة؛ يُعاد فحصها عند الإرسال.','Reply window open; checked again before dispatch.'):sv('نافذة الرد مغلقة؛ الرد النصي غير متاح.','Reply window closed; free-form reply unavailable.')} · ${ss(t.account.state)}</div><div class="messages service-messages">${t.messages.map(m=>messageBubble({
 direction:m.direction,
 sender:m.agent_result ? agentResultLabel(m.agent_result) : m.direction==='in' ? esc(t.identity.name) : m.direction==='note' ? sv('ملاحظة الفريق','Team note') : sv('فريق الخدمة','Service team'),
 body:m.body,source:m.agent_source,metadata:`${ss(m.status)} · <bdi>${epoch(m.occurred_at)}</bdi>`
 })).join('')}</div><form id="service-composer" class="composer">${errorBox}<div class="service-toolbar">${select('direction',sv('نوع الرسالة','Message mode'),[['note',sv('ملاحظة داخلية','Internal note')],['out',sv('رد للعميل','Customer reply')]])}${select('saved',sv('رد محفوظ','Saved reply'),[['','—'],...replies.map(r=>[r.id,r.title])])}</div>${disclosure(sv('مرفقات الرسالة','Message attachments'),select('attachment_id',sv('مرفق اختياري لواتساب','Optional WhatsApp attachment'),[['','—'],...t.attachments.map(a=>[a.id,a.mime_type+' · '+Math.ceil(a.size_bytes/1024)+' KB'])]),'composer-options')}${area('body',sv('نص الرسالة','Message text'))}<div class="actions"><button type="submit">${sv('حفظ الملاحظة أو إدراج الرد للإرسال','Save note or queue reply')}</button><button type="button" class="light" id="template-reply">${sv('قالب واتساب','WhatsApp template')}</button></div><p class="micro">${sv('الملاحظات لا تصل للعميل. القبول لدى المزود لا يعني التسليم.','Notes stay internal. Provider acceptance is not delivery.')}</p></form><div class="service-toolbar"><label class="field">${sv('مرفق آمن حتى 2 MB','Secure attachment up to 2 MB')}<input id="attachment-file" type="file" accept="image/png,image/jpeg,application/pdf"></label><button class="light" id="attachment-upload">${sv('فحص ورفع','Scan and upload')}</button></div><div>${t.attachments.map(a=>`<button class="light small" data-download="${a.id}">${esc(a.mime_type)} · ${Math.ceil(a.size_bytes/1024)} KB</button>`).join('')}</div><div class="service-toolbar"><button class="light" id="ticket-consent">${sv('توثيق موافقة','Record consent')}</button><button class="light" id="ticket-rating">${sv('تسجيل تقييم','Record rating')}</button>${me.role!=='sales'?button('ticket-hold',sv('حظر الحذف / رفع الحظر','Hold / release deletion'),'light'):''}${me.role!=='sales'?button('ticket-crm',sv('ربط عميل CRM','Link CRM customer'),'light'):''}${button('ticket-suggest',sv('اقتراح رد','Suggest reply'),'light')}${me.role!=='sales'?button('reply-create',sv('إضافة رد محفوظ','Add saved reply'),'light'):''}</div>`;
 const editor=main.querySelector('#service-composer');
 main.querySelector('#back-to-tickets').onclick=()=>{
   workspaceDrafts.set(id,Object.fromEntries(new FormData(editor)));
   const url=new URL(location.href);
   if(url.searchParams.has('ticket')){url.searchParams.delete('ticket');history.replaceState(null,'',url)}
   main.querySelector('#customer-context').hidden=true;
   main.querySelector('#service-thread').innerHTML=empty(sv('اختر محادثة','Select a conversation'));
   stopTicketUpdates();serviceSelection=null;workspace.classList.remove('thread-open');list();
   main.querySelector(`[data-ticket="${CSS.escape(id)}"]`)?.focus();
 };
 document.querySelector('#ticket-manage').onclick=()=>modal(sv('إدارة الطلب','Manage ticket'),select('status',sv('الحالة','Status'),Object.keys(sl).slice(0,6).map(x=>[x,ss(x)]),t.status)+select('assignee_id',sv('المسؤول','Assignee'),[['',sv('غير مسند','Unassigned')],...team.filter(a=>a.active&&['admin','supervisor','sales'].includes(a.role)).map(a=>[a.id,a.name])],t.assignee_id||'')+select('priority',sv('الأولوية','Priority'),['low','normal','high','urgent'],t.priority)+field('category',sv('التصنيف','Category'),'text',t.category)+field('team',sv('الفريق','Team'),'text',t.team)+field('branch',sv('الفرع','Branch'),'text',t.branch,false)+select('language',sv('اللغة','Language'),['ar','en'],t.language)+field('resolution_code',sv('رمز الحل عند الإغلاق','Resolution code when closing'),'text',t.resolution_code,false)+field('followup',sv('موعد المتابعة بتوقيت الرياض','Follow-up in Riyadh time'),'datetime-local',t.followup_at?new Date(t.followup_at*1000+10800000).toISOString().slice(0,16):'',false)+field('next_action',sv('الإجراء التالي','Next action'),'text',t.next_action||'',false)+field('campaign',sv('مصدر الحملة','Campaign source'),'text',t.campaign||'',false)+area('summary',sv('ملخص التصعيد والمتابعة','Escalation and follow-up summary'),t.summary,false),async d=>{await send('/v2/tickets/'+id,'PATCH',{...d,followup_at:d.followup?Math.floor(new Date(d.followup+':00+03:00').getTime()/1000):null,version:t.version});await inboxView(main)});
 const form=document.querySelector('#service-composer');mountCopilot(form,t);const mention=document.createElement('div');mention.innerHTML=select('mention_id',sv('إشارة داخلية إلى','Mention in team note'),[['','—'],...team.filter(v=>v.active&&['admin','supervisor','sales'].includes(v.role)&&(v.role!=='sales'||v.id===t.assignee_id)).map(v=>[v.id,v.name])]);form.elements.saved.closest('label').after(mention);form.elements.direction.onchange=()=>{mention.hidden=form.elements.direction.value!=='note'};form.elements.saved.onchange=()=>{const r=replies.find(r=>r.id===form.elements.saved.value);if(r)form.elements.body.value=r.body};let key=crypto.randomUUID();
 const previous=workspaceDrafts.get(id);
 if(previous){
   for(const [name,value] of Object.entries(previous)){
     const input=form.elements.namedItem(name);
     if(input && input.type!=='file')input.value=value;
   }
   form.elements.direction.dispatchEvent(new Event('change'));
   workspaceDrafts.delete(id);
 }
 bindForm(form,async d=>{try{await send('/v2/tickets/'+id+'/messages','POST',{body:d.body,direction:d.direction,mention_id:d.direction==='note'?d.mention_id:'',version:t.version,attachment_id:d.attachment_id,kind:d.attachment_id?(t.attachments.find(a=>a.id===d.attachment_id).mime_type.startsWith('image/')?'image':'document'):'text'},{'Idempotency-Key':key});await open(id)}catch(e){e.message=serviceError(e);throw e}});
 document.querySelector('#template-reply').onclick=async()=>{const templates=(await api('/v2/templates')).filter(x=>x.account_id===t.account.id&&x.status==='APPROVED');if(!templates.length){toast(sv('لا توجد قوالب معتمدة متزامنة لهذا الحساب.','No synced approved templates for this account.'));return}modal(sv('إرسال قالب معتمد','Send approved template'),select('template_id',sv('القالب','Template'),templates.map(x=>[x.id,x.name+' · '+x.language]))+area('parameters',sv('معاملات النص بالترتيب، كل قيمة في سطر','Text parameters in order, one value per line'),'',false)+area('header_parameters',sv('معاملات العنوان النصي، كل قيمة في سطر','Header text parameters, one per line'),'',false)+select('header_attachment_id',sv('مرفق عنوان القالب','Template header attachment'),[['','—'],...t.attachments.map(a=>[a.id,a.mime_type])])+area('button_parameters',sv('معاملات الأزرار: رقم الزر=القيمة، كل زر بسطر','Button parameters: index=value, one per line'),'',false),async d=>{const p=templates.find(x=>x.id===d.template_id);await send('/v2/tickets/'+id+'/messages','POST',{body:p.name,direction:'out',kind:'template',template:p.name,language:p.language,parameters:d.parameters?d.parameters.split('\n'):[],header_parameters:d.header_parameters?d.header_parameters.split('\n'):[],header_attachment_id:d.header_attachment_id,button_parameters:Object.fromEntries((d.button_parameters||'').split('\n').filter(Boolean).map(v=>{const i=v.indexOf('=');if(i<1)throw Error(sv('صيغة الزر غير صحيحة','Invalid button format'));return [v.slice(0,i).trim(),v.slice(i+1)]})),version:t.version},{'Idempotency-Key':crypto.randomUUID()});await open(id)})};
 document.querySelector('#attachment-upload').onclick=async()=>{const f=document.querySelector('#attachment-file').files[0];if(!f)return;if(f.size>2*1024*1024){toast(sv('الحد الأقصى 2 MB','Maximum 2 MB'));return}try{const encoded=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f)});await send('/v2/tickets/'+id+'/attachments','POST',{mime_type:f.type,base64:encoded});await open(id)}catch(e){toast(serviceError(e))}};
 wireRows('data-download',async mid=>{try{const r=await api('/v2/attachments/'+mid+'/download');location.assign(r.url)}catch(e){toast(serviceError(e))}});
 document.querySelector('#ticket-consent').onclick=()=>modal(sv('توثيق موافقة العميل','Record customer consent'),select('purpose',sv('الغرض','Purpose'),['template_messages','marketing','identity_link'])+area('source',sv('مصدر الموافقة ودليلها','Consent source and evidence'))+select('action',sv('الإجراء','Action'),[['record',sv('تسجيل','Record')],['revoke',sv('سحب','Revoke')]]),async d=>{await send('/v2/identities/'+t.identity_id+'/consents','POST',{...d,revoke:d.action==='revoke'});await open(id)});
 document.querySelector('#ticket-rating').onclick=()=>modal(sv('تقييم العميل الموثق','Evidenced customer rating'),select('score',sv('الدرجة من 5','Score out of 5'),['1','2','3','4','5'])+area('source',sv('مصدر التقييم','Rating source')),d=>send('/v2/tickets/'+id+'/rating','POST',{...d,score:Number(d.score)}));
 if(document.querySelector('#ticket-hold'))document.querySelector('#ticket-hold').onclick=()=>modal(sv('حفظ محتوى الطلب','Retain ticket content'),select('release',sv('الإجراء','Action'),[['false',sv('حظر حذف المحتوى','Hold content deletion')],['true',sv('رفع حظر الحذف','Release deletion hold')]])+area('reason',sv('سبب موثق','Documented reason')),d=>send('/v2/tickets/'+id+'/hold','POST',{reason:d.reason,release:d.release==='true'}));
 document.querySelector('#ticket-suggest').onclick=async()=>{const r=await api('/v2/tickets/'+id+'/suggestions');if(!r.suggestions.length){toast(sv('لا يوجد رد معتمد مطابق؛ يرجى متابعة الموظف.','No matching approved reply. Human follow-up required.'));return}modal(sv('اقتراح يحتاج مراجعتك','Suggestion requires your review'),select('reply',sv('المصدر: الردود المحفوظة','Source: saved replies'),r.suggestions.map(x=>[x.id,x.title])),async d=>{form.elements.body.value=r.suggestions.find(x=>x.id===d.reply).body})};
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
   },
   onDenied:()=>{
     if (!main.isConnected || serviceStream!==controller) return;
     stopTicketUpdates();
     serviceSelection=null;
     workspaceCache.clear();
     workspaceDrafts.clear();
     if(dialog.open) dialog.close();
     main.replaceChildren();
     renderDashboard('inbox');
   },
   onChange:()=>{
     streamMetrics.streamChanges++;
     invalidateWorkspaceReadModels(['tickets'],false);
     if(!form.elements.body.value.trim() && !form.contains(document.activeElement) && !dialog.open){
       open(id).catch(e=>{if(e.name!=='AbortError')toast(serviceError(e))});
     }else{
       const refresh=main.querySelector('#service-refresh');
       refresh.textContent=sv('توجد تحديثات — اضغط للتحديث','Updates available — refresh');
       refresh.classList.remove('light');
     }
   }
 });
 serviceStream=controller;
 controller.start();
 if(document.querySelector('#reply-create'))document.querySelector('#reply-create').onclick=()=>modal(sv('رد محفوظ','Saved reply'),field('title',sv('العنوان','Title'))+area('body',sv('النص ويمكن استخدام {{حقول}} لإكمالها يدويًا','Text; {{fields}} require manual completion')),d=>send('/v2/replies','POST',d));
 }
 const more=main.querySelector('#more-tickets');
 async function loadPage(append=false){
  const current=++request, last=data.at(-1);
  const params=new URLSearchParams({limit:pageSize+1,q:main.querySelector('#service-search').value,
    status:main.querySelector('#service-state').value,scope:main.querySelector('[name=scope]').value,
    team:main.querySelector('[name=team_filter]').value.trim(),order:main.querySelector('[name=order]').value});
  if(append&&last)params.set('before',last.updated_at+'|'+last.id);
  more.disabled=true;
  try{
    const page=await api('/v2/tickets?'+params);
    if(current!==request||!more.isConnected)return;
    hasMore=page.length>pageSize;
    if(!append)data.length=0;
    const ids=new Set(data.map(t=>t.id));
    data.push(...page.slice(0,pageSize).filter(t=>!ids.has(t.id)));
    list();
  }finally{if(current===request)more.disabled=false}
 }
 function change(){++request;clearTimeout(timer);more.hidden=true;timer=setTimeout(()=>{if(more.isConnected)loadPage().catch(e=>toast(e.message))},150)}
 more.onclick=()=>loadPage(true).catch(e=>toast(e.message));
 addInboxControls(main,data,views,change,open);
 const pane=main.querySelector('.service-list');
 const title=main.querySelector('.page-heading');
 title.querySelector('h1').textContent=sv('المحادثات','Conversations');title.querySelector('p').remove();
 pane.prepend(title,main.querySelector('.service-toolbar'),main.querySelector('.service-kpis'));
 list();
 const linked=new URLSearchParams(location.search).get('ticket');
 if(linked && /^[a-zA-Z0-9-]{1,64}$/.test(linked))await open(linked);
 else if(serviceSelection&&data.some(t=>t.id===serviceSelection))await open(serviceSelection);
};
