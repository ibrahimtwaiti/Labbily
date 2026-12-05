'use strict';
const connectionStates={
 disconnected:['مفصول','Disconnected'],valid:['صالح','Valid'],invalid:['غير صالح','Invalid'],expired:['منتهي','Expired'],
 pending:['قيد الإعداد','Pending'],subscribed:['مشترك','Subscribed'],registered:['مسجل','Registered'],
 unregistered:['غير مسجل','Unregistered'],unsubscribed:['غير مشترك','Not subscribed'],unchecked:['بانتظار الفحص','Awaiting check']
};
const connectionLabel=value=>connectionStates[value]?sv(...connectionStates[value]):value||sv('غير متاح','Unavailable');
function accountStatus(account){
 const label=(name,value)=>`<dt>${name}</dt><dd><bdi>${esc(value)}</bdi></dd>`;
 let scopes=[];
 try{scopes=JSON.parse(account.scopes||'[]')}catch{}
 return `<dl class="operations-details">
  ${label(sv('بيانات الاعتماد','Credentials'),account.credentials_configured?sv('مهيأة','Configured'):sv('تحتاج إعدادًا','Setup required'))}
  ${label(sv('الصلاحيات المسجلة','Recorded permissions'),Array.isArray(scopes)&&scopes.length?scopes.join(', '):sv('غير مسجلة','Not recorded'))}
  ${label(sv('صلاحية التفويض','Authorization health'),connectionLabel(account.token_health))}
  ${label(sv('آخر فحص للتفويض','Authorization checked'),epoch(account.token_checked_at))}
  ${label(sv('انتهاء التفويض','Authorization expires'),epoch(account.expires_at))}
  ${label(sv('اشتراك الأحداث','Webhook subscription'),connectionLabel(account.webhook_state))}
  ${account.channel==='whatsapp'?label(sv('تسجيل الرقم','Number registration'),connectionLabel(account.registration_state)):''}
  ${label(sv('آخر فحص للحساب','Last asset check'),account.checked_at?date(account.checked_at):'—')}
  ${label(sv('آخر رسالة واردة','Last observed inbound'),account.last_inbound_at?date(account.last_inbound_at):'—')}
  ${label(sv('آخر رسالة قبلها المزود','Last provider-accepted outbound'),account.last_outbound_at?date(account.last_outbound_at):'—')}
 </dl>`;
}
function channelAccountRow(a){
 const check=a.capabilities.messaging&&a.credentials_configured&&a.state!=='disconnected'
  ?`<button type="button" class="light small" data-account="${esc(a.id)}">${sv('فحص الحساب','Check account')}</button>`:'';
 const authorization=['whatsapp','instagram','messenger'].includes(a.channel)
  ?`<a class="button light small" href="/app/channels?app=${esc(a.channel)}&lang=${esc(LANG)}">${sv('إدارة التفويض','Manage authorization')}</a>`:'';
 const details=disclosure(sv('التفاصيل والصلاحيات','Details and permissions'),accountStatus(a)+
  '<div class="actions">'+check+authorization+'</div><p role="status" class="channel-check-status"></p>','account-disclosure');
 return `<tr><td><span class="channel-label">${channelBadge(a.channel,{size:'md'})}<span><b>${esc(a.label)}</b><small>${esc(channelName(a.channel))} · ${esc(a.provider_id)}</small></span></span></td>
  <td>${connectionStates[a.state]?uiBadge(connectionLabel(a.state)):ss(a.state)}<small>${a.checked_at?date(a.checked_at):sv('بانتظار الفحص','Awaiting check')}</small></td>
  <td>${details}</td></tr>`;
}
channelsView=async function(main){
 const [result,ops]=await Promise.all([api('/v2/accounts'),api('/v2/operations')]);
 main.innerHTML=heading(sv('القنوات والتشغيل','Channels and operations'),sv('صلاحيات واضحة لكل حساب، وحالة فعلية لكل تكامل.','Explicit capabilities and evidence for every account.'),button('service-add',sv('إضافة حساب','Add account')))+`<div class="service-accounts">${result.capabilities.map(c=>`<article class="card"><span class="service-channel">${esc(c.channel)}</span><h2>${c.channel==='webchat'?sv('دردشة الموقع','Website chat'):c.messaging?sv('محادثات رسمية','Official messaging'):c.channel==='tiktok'?sv('بانتظار الأهلية','Eligibility required'):sv('مصدر إحالة','Referral source')}</h2><p>${c.channel==='webchat'?sv('تُدار النوافذ ونطاقاتها ورمز التثبيت من الإعدادات.','Widgets, allowed sites and the install snippet are managed in Settings.')+(me.role==='admin'?' <a href="/app/settings?section=webchat&lang='+esc(LANG)+'">'+sv('إدارة دردشة الموقع','Manage website chat')+'</a>':''):c.messaging?sv('إعداد الاعتمادات ثم التحقق والاختبار الحي.','Configure credentials, verify and test live.'):c.channel==='tiktok'?sv('لا يُفعّل دون موافقة Business Messaging وتوثيق الحساب.','Requires Business Messaging approval and account contract.'):sv('لا يدعم هذا الربط رسائل خدمة العملاء الخاصة.','This integration does not support customer-service DMs.')}</p></article>`).join('')}</div>`+
 '<section id="channel-account-list"><h2>'+sv('الحسابات المرتبطة','Connected accounts')+'</h2>'+
 (result.accounts.length?filterBar(sv('فلاتر الحسابات','Account filters'),searchField('account-search',sv('بحث في الحسابات','Search accounts')))+
 table([sv('الحساب','Account'),sv('الحالة','State'),sv('التشغيل','Operations')],result.accounts.map(channelAccountRow)):
 empty(sv('أضف أول حساب','Add your first account')))+ '</section>'+`<div class="service-toolbar">${button('service-hours',sv('ساعات العمل والتوزيع','Hours and routing'),'light')}${button('service-pause',sv('إيقاف / استئناف الإرسال','Pause / resume sending'),'light')}${button('service-retention',sv('الاحتفاظ بالمحتوى','Content retention'),'light')}${button('service-readiness',sv('جاهزية الربط','Connection readiness'),'light')}</div><h2>${sv('مراقبة الطوابير','Queue monitor')}</h2><div class="service-kpis">${ops.inbound.map(x=>`<div><strong>${x.count}</strong><span>${sv('وارد','Inbound')} · ${ss(x.state)}</span></div>`).join('')}${ops.outbound.map(x=>`<div><strong>${x.count}</strong><span>${sv('صادر','Outbound')} · ${ss(x.state)}</span></div>`).join('')}</div>`+(ops.review.length?table([sv('الحالة','State'),sv('السبب','Reason'),sv('المحاولات','Attempts'),''],ops.review.map(x=>`<tr><td>${ss(x.state)}</td><td>${esc(metaReason(x.error))}</td><td>${x.attempts}</td><td><button class="light small" data-reconcile="${x.id}">${sv('تسوية','Reconcile')}</button></td></tr>`)):'')+(ops.dead_events.length?table([sv('حدث متعثر','Dead event'),''],ops.dead_events.map(x=>`<tr><td>${esc(x.id.slice(0,12))}</td><td><button data-event-retry="${x.id}">${sv('إعادة المعالجة','Retry processing')}</button></td></tr>`)):'');
 if(ops.media_jobs?.length)main.insertAdjacentHTML('beforeend',`<h2>${sv('مرفقات تحتاج متابعة','Attachments needing attention')}</h2>`+table([sv('الحالة','State'),sv('السبب','Reason'),''],ops.media_jobs.map(j=>`<tr><td>${ss(j.state)}</td><td>${esc(j.error)}</td><td>${j.state==='dead'?`<button class="light small" data-media-retry="${j.id}">${sv('إعادة الفحص','Retry processing')}</button>`:''}</td></tr>`)));
 if(ops.overdue_followups?.length)main.insertAdjacentHTML('beforeend',`<h2>${sv('متابعات تجاوزت الموعد','Overdue follow-ups')}</h2>`+table([sv('الطلب','Ticket'),sv('الأولوية','Priority'),sv('الموعد','Due')],ops.overdue_followups.map(t=>`<tr><td>${esc(t.id.slice(0,12))}</td><td>${esc(t.priority)}</td><td>${epoch(t.followup_at)}</td></tr>`)));
 wireRows('data-media-retry',async id=>{await send('/v2/media-jobs/'+id+'/retry','POST',{});await channelsView(main)});
 document.querySelector('#service-add').onclick=()=>toast(sv('إضافة الحسابات وإدارة بيانات الربط من مركز الربط في مساحة مدير مقدم الخدمة.','Accounts and credentials are managed in the service provider Integrations center.'));
 for(const card of main.querySelectorAll('.service-accounts article')){
  const channel=card.querySelector('.service-channel').textContent;
  const accounts=result.accounts.filter(a=>a.channel===channel&&a.state!=='disconnected');
  if(card.querySelector('h2')&&accounts.length){
   const summary=document.createElement('p');summary.className='channel-account-summary';
   const action=document.createElement('button');action.type='button';action.className='light';
   action.textContent=sv('الحسابات المرتبطة','Linked accounts')+' · '+accounts.length;
   action.onclick=()=>{main.querySelector('#channel-accounts').click();const input=main.querySelector('#account-search');input.value=channel;input.dispatchEvent(new Event('input'));input.focus()};
   summary.append(action);card.append(summary);
  }
 }
 wireTableFilters(main.querySelector('#channel-account-list'),'account-search',sv('لا توجد حسابات مطابقة','No matching accounts'));
 main.querySelectorAll('[data-account]').forEach(control=>control.onclick=async()=>{
  const details=control.closest('details');
  const output=details.querySelector('.channel-check-status');
  control.disabled=true;output.classList.remove('error');
  output.textContent=sv('جارٍ فحص الحساب','Checking account');
  let failure;
  try{await send('/v2/accounts/'+encodeURIComponent(control.dataset.account)+'/check','POST',{})}
  catch(error){failure=error}
  try{
   const refreshed=await api('/v2/accounts');
   const account=refreshed.accounts.find(a=>a.id===control.dataset.account);
   if(account&&details.isConnected){
    details.querySelector('dl').outerHTML=accountStatus(account);
    details.closest('tr').cells[1].innerHTML=ss(account.state)+'<small>'+esc(account.checked_at?date(account.checked_at):'—')+'</small>';
   }
  }catch(error){failure??=error}
  output.classList.toggle('error',Boolean(failure));
  output.textContent=failure?serviceError(failure):sv('طابق المزود الحساب المرتبط','Provider confirmed the linked asset');
  control.disabled=false;
 });
 document.querySelector('#service-readiness').onclick=studioActions(main,async()=>{
  const r=await api('/v2/readiness');
  const yesNo=value=>value?sv('متوفر','Available'):sv('غير متوفر','Unavailable');
  const mediaLabels={
   LABBILY_MEDIA_ENDPOINT:sv('وجهة التخزين','Storage endpoint'),LABBILY_MEDIA_BUCKET:sv('حاوية التخزين','Storage bucket'),
   LABBILY_MEDIA_ACCESS_KEY_ID:sv('معرّف مفتاح التخزين','Storage key ID'),LABBILY_MEDIA_SECRET_ACCESS_KEY:sv('مفتاح التخزين السري','Storage secret key'),
   LABBILY_MEDIA_SCANNER_URL:sv('وجهة فحص الملفات','File scanner endpoint'),LABBILY_MEDIA_SCANNER_TOKEN:sv('اعتماد فحص الملفات','File scanner credential')
  };

  dialog.innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+sv('جاهزية الربط','Connection readiness')+'</h2>'+button('close-readiness',sv('إغلاق','Close'),'light')+'</div>'+
   '<p>'+sv('حالة اعتماد التشغيل في المنصة','Platform production approval')+' · '+yesNo(r.production_approved)+'</p>'+
   table([sv('الحساب','Account'),sv('توثيق الاعتماد','Approval record'),sv('دليل الوارد','Inbound observed'),sv('قبول الصادر','Outbound accepted')],
    r.accounts.map(a=>`<tr><td>${esc(result.accounts.find(x=>x.id===a.id)?.label||a.channel)}</td><td>${yesNo(a.approval_documented)}</td><td>${yesNo(a.inbound_observed)}</td><td>${yesNo(a.outbound_accepted)}</td></tr>`))+
   disclosure(sv('جاهزية المرفقات','Attachment readiness'),'<dl class="operations-details">'+Object.entries(mediaLabels).map(([key,label])=>
    '<dt>'+label+'</dt><dd>'+yesNo(r.media_configuration[key])+'</dd>').join('')+'</dl>');

  dialog.querySelector('#close-readiness').onclick=()=>dialog.close();dialog.showModal();
 });
 document.querySelector('#service-retention').onclick=async()=>{const r=await api('/v2/retention');modal(sv('سياسة احتفاظ المحتوى','Content retention policy'),`<p class="full">${sv('طلبات مؤهلة في المعاينة','Eligible tickets in preview')}: ${r.eligible_ticket_ids.length}. ${sv('تحفظ الهوية والموافقات والتدقيق، وتنتهي النسخ الاحتياطية وفق سياستها المنفصلة.','Identity, consent and audit are retained; backups follow their separate expiry policy.')}</p>`+field('days',sv('الأيام بعد إغلاق الطلب، الحد الأدنى 30','Days after closing, minimum 30'),'number',r.policy?.days||180)+area('evidence',sv('مرجع سياسة الاحتفاظ المعتمدة','Approved retention policy reference'),r.policy?.evidence||'')+select('enabled',sv('التفعيل','Enabled'),[['false',sv('معطل','Disabled')],['true',sv('مفعل','Enabled')]],String(Boolean(r.policy?.enabled)))+select('run',sv('تنفيذ','Run'),[['false',sv('حفظ السياسة فقط','Save policy only')],['true',sv('حفظ ثم تنقيح محتوى طلب مؤهل واحد','Save and redact one eligible ticket')]]),async d=>{await send('/v2/retention','PUT',{days:Number(d.days),evidence:d.evidence,enabled:d.enabled==='true'});if(d.run==='true')await send('/v2/retention/run','POST',{});await channelsView(main)})};
 document.querySelector('#service-pause').onclick=async()=>{const c=await api('/v2/settings');await send('/v2/settings','PUT',{...c,sending_paused:!c.sending_paused});toast(c.sending_paused?sv('استؤنف الإرسال','Sending resumed'):sv('أوقف الإرسال مع استمرار الاستقبال','Sending paused; receiving continues'));await channelsView(main)};
 document.querySelector('#service-hours').onclick=async()=>{const c=await api('/v2/settings');modal(sv('الدوام والتوزيع بتوقيت الرياض','Riyadh hours and routing'),field('start_hour',sv('بداية الدوام 0–23','Start hour 0–23'),'number',c.start_hour)+field('end_hour',sv('نهاية الدوام 1–24','End hour 1–24'),'number',c.end_hour)+field('sla_minutes',sv('هدف الاستجابة بالدقائق','Response target minutes'),'number',c.sla_minutes)+field('max_active',sv('حد الطلبات لكل موظف','Agent capacity'),'number',c.max_active)+field('workdays',sv('أيام الدوام 0 الاثنين حتى 6 الأحد مفصولة بفاصلة','Workdays 0 Monday to 6 Sunday, comma separated'),'text',c.workdays.join(','))+field('holidays',sv('الإجازات YYYY-MM-DD مفصولة بفاصلة','Holidays YYYY-MM-DD, comma separated'),'text',c.holidays.join(','),false)+field('available_agents',sv('معرفات الموظفين المتاحين مفصولة بفاصلة','Available agent IDs, comma separated'),'text',c.available_agents.join(','),false),d=>send('/v2/settings','PUT',{...c,...d,start_hour:Number(d.start_hour),end_hour:Number(d.end_hour),sla_minutes:Number(d.sla_minutes),max_active:Number(d.max_active),workdays:d.workdays.split(',').map(Number),holidays:d.holidays.split(',').map(x=>x.trim()).filter(Boolean),available_agents:d.available_agents.split(',').map(x=>x.trim()).filter(Boolean)}))};
 wireRows('data-event-retry',async id=>{await send('/v2/events/'+id+'/retry','POST',{});await channelsView(main)});
 wireRows('data-reconcile',id=>modal(sv('تسوية نتيجة الإرسال','Reconcile send result'),select('action',sv('نتيجة التحقق لدى المزود','Verified provider result'),[['cancel',sv('إلغاء دون إعادة إرسال','Cancel without resending')],['accepted',sv('قبول مثبت لدى المزود','Verified provider acceptance')]])+field('provider_id',sv('معرف رسالة المزود عند القبول','Provider message ID if accepted'),'text','',false)+area('evidence',sv('دليل التحقق','Verification evidence')),d=>send('/v2/outbox/'+id+'/reconcile','POST',d)));
};
