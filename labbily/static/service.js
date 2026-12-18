'use strict';
let serviceSelection=null, serviceStream=null, inboxFilters, inboxScroll=0;
const inboxDrafts=new Map(), modeDrafts=new Map();
let inboxPeople=[];
const TICKET_WINDOW=1000;
const renderedMessages=new WeakMap();
// A teammate as the people picker shows them: name, avatar initial and role.
const teamPerson=a=>({id:a.id,name:a.name,description:labels[a.role]||a.role});

function reconcileThreadMessages(container,ticket) {
 const atEnd=container.scrollHeight-container.clientHeight-container.scrollTop<40;
 const top=container.getBoundingClientRect().top;
 const anchor=[...container.children].find(node=>node.getBoundingClientRect().bottom>top);
 const offset=anchor?.getBoundingClientRect().top;
 const previous=new Map([...container.children].map(node=>[node.dataset.message,node]));
 const template=document.createElement('template');
 let cursor=container.firstElementChild;
 // Messages are grouped by day with a separator row; separators reconcile like messages, keyed by date.
 // A late webhook can repeat an earlier day further down (the thread is in arrival order): each repeat is its own row.
 const items=[],daySeen=new Map();let lastDay='';
 let previousMessage=null;
 for(const message of ticket.messages){
  const day=orgDay(message.occurred_at);
  if(day!==lastDay){const n=daySeen.get(day)||0;daySeen.set(day,n+1);items.push({key:'day:'+day+(n?':'+n:''),markup:`<p class="day-sep"><span>${esc(dayLabel(message.occurred_at))}</span></p>`});lastDay=day;previousMessage=null}
  const incoming=message.direction==='in'&&!message.agent_result;
  const author=message.direction!=='in'&&!message.agent_result?inboxPeople.find(p=>p.id===message.author_id)?.name:'';
  // Consecutive messages from the same side and author within five minutes read as one group.
  const continued=previousMessage&&previousMessage.direction===message.direction&&!previousMessage.agent_result===!message.agent_result&&
   (previousMessage.author_id||'')===(message.author_id||'')&&(message.occurred_at-previousMessage.occurred_at)<300&&!message.reply_to_id;
  previousMessage=message;
  const bubble=messageBubble({
   direction:message.agent_result ? message.direction+' ai' : message.direction,
   sender:message.agent_result ? agentResultLabel(message.agent_result) : message.direction==='in' ?
    (ticket.social?'<bdi>'+esc(ticket.identity.name)+'</bdi>':esc(ticket.identity.name)) : message.direction==='note' ? (author?esc(author)+' · ':'')+sv('ملاحظة داخلية','Internal note') : author?esc(author):sv('فريق الخدمة','Service team'),
   body:message.body,source:message.agent_source,
   metadata:messageMeta(message)
  }).replace(/^(<article[^>]*>(?:<strong class="message-sender">.*?<\/strong>)?)/,(_,head)=>head+quoteMarkup(ticket,message)+messageMedia(message))
   .replace(/^<article class="message ([^"]*)">/,(_,c)=>`<article class="message ${c}${continued?' continued':''}"${incoming?` data-hue="${nameHue(ticket.identity.name)}" data-initial="${esc(initials(ticket.identity.name))}"`:''}>`);
  items.push({key:message.id,markup:bubble});
 }
 const shown=new Set(previous.keys());let afterShown=false,newer=false;
 for(const {key,markup} of items){
  if(shown.has(key)) afterShown=true; else if(afterShown&&!key.startsWith('day:')) newer=true;
  let row=previous.get(key);
  previous.delete(key);
  if(!row || renderedMessages.get(row)!==markup){
   template.innerHTML=markup;
   const next=template.content.firstElementChild;
   next.dataset.message=key;
   if(row){
    // Status changes should keep the bubble and any text selection inside it.
    const stamp=row.querySelector('small:last-child');if(stamp)stamp.replaceWith(next.querySelector('small:last-child').cloneNode(true));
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
 // A message arriving while the reader is scrolled up does not move them; the thread offers a way down instead.
 // New messages placed after ones already shown are arrivals; earlier pages are prepended before them.
 if(!atEnd&&newer) container.dispatchEvent(new CustomEvent('newer-messages'));
}

// Composer helpers (P8e-R): an emoji picker that inserts at the caret, and a voice recorder.
function mountEmoji(form,signal){
 const menu=form.querySelector('.composer-emoji');if(!menu)return;
 const pop=menu.querySelector('.emoji-pop');
 let picker,loading=false;
 menu.addEventListener('toggle',async()=>{
  if(!menu.open)return;
  form.closest('#service-thread').querySelectorAll('details[open]').forEach(other=>{if(other!==menu&&!other.contains(menu))other.open=false});
  if(loading)return;
  if(!picker){
   loading=true;
   pop.replaceChildren(contentSkeleton('popup'));
   try{
    await Promise.all([loadChunk('emoji-data'),loadChunk('emoji-picker')]);
    if(!menu.isConnected||signal.aborted||!menu.open)return;
    picker=createEmojiPicker(menu,form.elements.body,me);
   }catch(error){
    pop.textContent=sv('تعذّر تحميل الرموز. أعد فتح القائمة للمحاولة.','Could not load emoji. Reopen to retry.');
    return;
   }finally{loading=false}
  }
  picker();
  window.labbilyFloat?.place(pop);
 });
 const dismiss=event=>{if(menu.open&&!menu.contains(event.target))menu.open=false};
 document.addEventListener('pointerdown',dismiss,{signal,capture:true});
 document.addEventListener('focusin',dismiss,{signal});
 menu.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&menu.open&&!event.isComposing){
   event.preventDefault();event.stopPropagation();menu.open=false;menu.querySelector('summary').focus();
  }
 });
}
const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
// WhatsApp plays Ogg/Opus, MP4 and MPEG; WebM is the last resort and only for channels that do not need it.
function voiceFormat(){
 if(typeof MediaRecorder==='undefined'||!navigator.mediaDevices?.getUserMedia) return null;
 return ['audio/ogg;codecs=opus','audio/mp4','audio/mpeg'].find(type=>MediaRecorder.isTypeSupported(type))||null;
}
let voiceBusy=false;
async function recordVoice(form,deliver){
 if(voiceBusy)return;voiceBusy=true;
 try{await recordVoiceOnce(form,deliver)}finally{if(!form.classList.contains('recording'))voiceBusy=false}
}
async function recordVoiceOnce(form,deliver){
 // Voice notes go to the customer; a team note cannot carry one.
 if(form.elements.direction?.value==='note'){toast(sv('الرسائل الصوتية تُرسل إلى العميل؛ بدّل إلى «رد».','Voice notes go to the customer. Switch to Reply first.'));return}
 const type=voiceFormat();
 if(!type){toast(sv('هذا المتصفح لا يسجّل صيغة صوتية يدعمها واتساب. جرّب Firefox أو Safari.','This browser cannot record audio in a format WhatsApp plays. Try Firefox or Safari.'));return}
 let stream;
 try{stream=await navigator.mediaDevices.getUserMedia({audio:true})}
 catch{toast(sv('لم يُسمح باستخدام الميكروفون.','Microphone access was not allowed.'));return}
 const release=()=>stream.getTracks().forEach(track=>track.stop());
 let recorder;
 try{recorder=new MediaRecorder(stream,{mimeType:type,audioBitsPerSecond:32000})}
 catch{release();toast(sv('تعذر بدء التسجيل في هذا المتصفح.','Recording could not start in this browser.'));return}
 const chunks=[], started=Date.now(), LIMIT=300, modes=[...form.querySelectorAll('[data-mode]')];
 const bar=document.createElement('div');bar.className='voice-bar';bar.setAttribute('role','status');
 bar.innerHTML=`<span class="voice-dot" aria-hidden="true"></span><span>${sv('جارٍ التسجيل','Recording')}</span><time>0:00</time><span class="composer-spacer"></span><button type="button" class="light small" data-voice-cancel>${sv('إلغاء','Cancel')}</button><button type="button" class="small" data-voice-send>${icon('send')}${sv('إرسال','Send')}</button>`;
 form.classList.add('recording');form.querySelector('.composer-tools').before(bar);
 modes.forEach(tab=>{tab.disabled=true});
 // intent: null while recording, then 'send' or 'cancel'. A stop with no intent means the microphone went away.
 let intent=null, closed=false, timer;
 const cleanup=()=>{
  if(closed)return;closed=true;clearInterval(timer);release();bar.remove();form.classList.remove('recording');voiceBusy=false;
  modes.forEach(tab=>{tab.disabled=false});
 };
 recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data)};
 recorder.onerror=()=>{intent=intent||'cancel';cleanup();toast(sv('توقف التسجيل: الميكروفون غير متاح.','Recording stopped: the microphone is unavailable.'))};
 recorder.onstop=async()=>{
  const unexpected=intent===null;cleanup();
  if(unexpected){toast(sv('توقف التسجيل: الميكروفون غير متاح.','Recording stopped: the microphone is unavailable.'));return}
  // A recording abandoned by opening another conversation or page is discarded, never sent to the old one.
  if(intent!=='send'||!form.isConnected)return;
  const seconds=Math.max(1,Math.round((Date.now()-started)/1000)), mime=type.split(';')[0];
  try{await deliver(new Blob(chunks,{type:mime}),mime,seconds);toast(sv('أُرسلت الرسالة الصوتية','Voice note sent'))}catch(e){toast(serviceError(e))}
 };
 function finish(sendIt){
  if(intent)return;intent=sendIt?'send':'cancel';
  if(recorder.state!=='inactive')recorder.stop();else recorder.onstop();
 }
 timer=setInterval(()=>{
  if(!form.isConnected){finish(false);return}
  const s=(Date.now()-started)/1000;bar.querySelector('time').textContent=clock(s);if(s>=LIMIT)finish(true);
 },250);
 bar.querySelector('[data-voice-cancel]').onclick=()=>finish(false);
 bar.querySelector('[data-voice-send]').onclick=()=>finish(true);
 try{recorder.start(500)}
 catch{intent='cancel';cleanup();toast(sv('تعذر بدء التسجيل في هذا المتصفح.','Recording could not start in this browser.'));return}
 bar.querySelector('[data-voice-send]').focus();
}
function dayLabel(seconds){
 const day=orgDay(seconds), now=Date.now()/1000;
 if(day===orgDay(now)) return sv('اليوم','Today');
 if(day===orgDay(now-86400)) return sv('أمس','Yesterday');
 return new Intl.DateTimeFormat(document.documentElement.lang==='ar'?'ar-SA-u-nu-latn':'en-GB',{timeZone:orgZone(),day:'numeric',month:'long',year:day.slice(0,4)===orgDay(now).slice(0,4)?undefined:'numeric'}).format(new Date((seconds||0)*1000));
}
// IN-08: a quoted message links back to the original in the same timeline.
function quoteMarkup(ticket,message){
 if(!message.reply_to_id) return '';
 const quoted=ticket.messages.find(item=>item.id===message.reply_to_id);
 const text=quoted?quoted.body.slice(0,120):sv('رسالة أقدم','Earlier message');
 return `<button type="button" class="message-quote" data-jump="${esc(message.reply_to_id)}"><span dir="auto">${esc(text)}</span></button>`;
}
// P10.4 bubble details: a short clock time (the day is in the separator), the delivery state as ticks with its
// name for assistive technology, and the reply action.
const tick='<path d="M5 12.5l4 4L19 7"/>', ticks='<path d="M2 12.5l4 4L16 7"/><path d="M11.5 15.5l1 1L22.5 7"/>';
const deliveryGlyph={queued:'<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',accepted:tick,sent:tick,delivered:ticks,read:ticks,
 failed:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16.2v.3"/>'};
deliveryGlyph.blocked=deliveryGlyph.unknown=deliveryGlyph.failed;
function messageMeta(message){
 const when=new Date((message.occurred_at||0)*1000);
 const clockText=new Intl.DateTimeFormat(document.documentElement.lang==='ar'?'ar-SA-u-nu-latn':'en-GB',{timeZone:orgZone(),hour:'2-digit',minute:'2-digit'}).format(when);
 const glyph=message.direction==='out'&&deliveryGlyph[message.status];
 const state=glyph?`<span class="message-state" data-state="${esc(message.status)}" role="img" aria-label="${ss(message.status)}" title="${ss(message.status)}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${glyph}</svg></span>`
  : message.direction==='out'?`<span class="message-state" data-state="${esc(message.status)}">${ss(message.status)}</span>`:'';
 return `<time datetime="${when.toISOString()}" title="${esc(epoch(message.occurred_at))}"><bdi>${esc(clockText)}</bdi></time>${state}`+
  (message.direction!=='note'?` <button type="button" class="message-reply" data-reply="${esc(message.id)}" aria-label="${sv('رد على هذه الرسالة','Reply to this message')}" title="${sv('رد','Reply')}">${icon('undo')}</button>`:'');
}
const mediaLabels={image:['صورة','Image'],document:['مستند','Document'],audio:['رسالة صوتية','Voice note'],video:['فيديو','Video'],template:['قالب واتساب','WhatsApp template']};
function messageMedia(message){
 const label=mediaLabels[message.kind];
 if(!label) return '';
 const file=message.attachment;
 const size=file?`${Math.max(1,Math.ceil(file.size_bytes/1024))} KB`:'';
 const glyph=icon(message.kind==='template'?'file-text':message.kind==='audio'?'microphone':'attach');
 return file?`<button type="button" class="message-media" data-kind="${esc(message.kind)}" data-download-media="${esc(file.id)}">${glyph}<span>${sv(...label)}<small>${esc(size)}</small></span></button>`
  : `<span class="message-media" data-kind="${esc(message.kind)}">${glyph}<span>${sv(...label)}</span></span>`;
}
// Form values and operation keys live only in the active identity's tab.
function sameReply(left,right){
 return ['body','direction','mention_id','reply_to_id'].every(field=>(left[field]||'')===(right[field]||''));
}
function stopTicketUpdates() {
  serviceStream?.stop();
  serviceStream = null;
}
addEventListener('labbily:routeleave', stopTicketUpdates);
addEventListener('labbily:identitychange', () => {stopTicketUpdates(); serviceSelection = null; inboxDrafts.clear(); modeDrafts.clear(); inboxFilters=null;inboxScroll=0});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) serviceStream?.stop();
  else serviceStream?.start();
});
// P8e-R (reference layout): one conversation row as a card: avatar with channel badge, name and time,
// last message ("You:" when we sent it), the contact stage, flags, unread count and the owner.
let inboxStages=[];
const builtinStages=()=>[['new',sv('جديد','New')],['interested',sv('مهتم','Interested')],['payment',sv('بانتظار الدفع','Awaiting payment')],['customer',sv('عميل','Customer')],['uninterested',sv('غير مهتم','Not interested')]];
const stageLabel=id=>(inboxStages.find(x=>x[0]===id)||[id,id])[1];
const stageIndex=id=>Math.max(0,inboxStages.findIndex(x=>x[0]===id));
function inboxTime(seconds){
 if(!seconds) return '';
 const locale=document.documentElement.lang==='ar'?'ar-SA-u-nu-latn':'en-GB';
 // P15.1: today shows the clock, yesterday a word, older days a short numeric date, so the name keeps the row's width.
 const day=orgDay(seconds), today=orgDay(Date.now()/1000);
 if(day===today) return new Intl.DateTimeFormat(locale,{timeZone:orgZone(),hour:'2-digit',minute:'2-digit'}).format(new Date(seconds*1000));
 if(day===orgDay(Date.now()/1000-86400)) return sv('أمس','Yesterday');
 return new Intl.DateTimeFormat(locale,{timeZone:orgZone(),day:'numeric',month:'numeric'}).format(new Date(seconds*1000));
}
function initials(name){return [...String(name||'?').trim()][0]?.toUpperCase()||'?'}
// A stable hue per name keeps each person's avatar colour the same everywhere.
function nameHue(name){let h=0;for(const c of String(name||''))h=(h*31+c.codePointAt(0))%360;return h}
// The avatar is decorative; its channel badge carries the channel name (and account) for assistive technology.
function avatarMarkup(name,channel,extra='',account=''){
 return `<span class="inbox-avatar ${extra}" data-hue="${nameHue(name)}" data-channel="${esc(channel||'')}"><span class="avatar-initial" aria-hidden="true">${esc(initials(name))}</span>${channelBadge(channel,{account})}</span>`;
}
function stagePill(id){
 return id?`<span class="stage-pill" data-stage="${esc(id)}" data-stage-n="${stageIndex(id)}">${esc(stageLabel(id))}</span>`:'';
}
// P9-R2 card: three independent zones (avatar with channel badge · name, preview, stage · time, unread, owner).
function inboxRow(t){
 const owner=inboxPeople.find(p=>p.id===t.assignee_id);
 const snoozed=Number(t.snoozed_until)>Date.now()/1000;
 const human=Number(t.automation_paused)===1&&!t.assignee_id;
 const ai=t.agent_name&&!Number(t.automation_paused)&&!t.assignee_id;
 const audience=['x','telegram'].includes(t.channel)?'<span class="row-flag">'+(t.channel==='x'?'X':'Telegram')+' · '+sv('خاص','Private')+'</span>':'';
 const flags=[audience,t.priority==='urgent'&&`<span class="row-flag urgent">${sv('عاجلة','Urgent')}</span>`,
  human&&`<span class="row-flag human">${icon('user-profile')}${sv('يحتاج موظفًا','Needs a person')}</span>`,
  ai&&`<span class="row-flag ai">${icon('ai-assistant')}<bdi>${esc(t.agent_name)}</bdi></span>`,
  snoozed&&`<span class="row-flag snoozed">${icon('clock')}${sv('مؤجلة','Snoozed')}</span>`,
  t.archived_at&&`<span class="row-flag archived">${sv('مؤرشفة','Archived')}</span>`,
  t.has_draft&&`<span class="row-flag draft-flag">${sv('مسودة','Draft')}</span>`].filter(Boolean).join('');
 const unread=t.unread_count>0;
 const mine=t.last_direction&&t.last_direction!=='in'?`<span class="row-you">${sv('أنت:','You:')}</span> `:'';
 const ownerName=owner?.name||sv('غير مسندة','Unassigned');
 const state=[unread?'unread':'read',owner?'assigned':'unassigned',ai?'ai':'',human?'human':'',snoozed?'snoozed':'',t.archived_at?'archived':''].filter(Boolean).join(' ');
 return `<button class="service-ticket inbox-row${serviceSelection===t.id?' active':''}${unread?' unread':''}" data-ticket="${t.id}" data-state="${state}" aria-pressed="${serviceSelection===t.id}">`+
  avatarMarkup(t.name,t.channel,'',t.account_label||'')+
  `<span class="inbox-row-main"><strong class="inbox-row-name" title="${esc(t.name)}"><bdi>${esc(t.name)}</bdi></strong>`+
  `<span class="inbox-row-snippet" dir="auto">${mine}${esc((t.last_message||'').slice(0,160))||'—'}</span>`+
  `<span class="inbox-row-meta">${stagePill(t.contact_stage)}${flags}</span></span>`+
  `<span class="inbox-row-side"><time datetime="${new Date((t.updated_at||0)*1000).toISOString()}" title="${esc(epoch(t.updated_at))}"><bdi>${esc(inboxTime(t.updated_at))}</bdi></time>`+
  `${unread?`<b class="unread-count" aria-label="${esc(sv('غير مقروءة: ','Unread: ')+Number(t.unread_count))}">${Number(t.unread_count)>99?'99+':Number(t.unread_count)}</b>`:''}`+
  // P15.1: only an assigned row shows its owner; "unassigned" is a list view, not a mark on every row.
  `${owner?`<span class="row-owner" title="${esc(ownerName)}" aria-label="${esc(sv('المسؤول: ','Owner: ')+owner.name)}">${esc(initials(owner.name))}</span>`:''}</span></button>`;
}
// A small disclosure menu used by the list and conversation pickers; Escape closes it and returns focus.
function bindPicker(details){
 details.addEventListener('keydown',event=>{if(event.key==='Escape'&&details.open){event.stopPropagation();details.open=false;details.querySelector('summary').focus()}});
 details.addEventListener('click',event=>{if(event.target.closest('.drop-menu button:not([data-keep])'))details.open=false});
 document.addEventListener('click',event=>{if(details.open&&!details.contains(event.target))details.open=false},{signal:routeReads.signal});
}

async function inboxView(main){
 stopTicketUpdates();
 const pageSize=40;
 const params=new URLSearchParams(inboxFilters);
 params.set('limit',pageSize+1);
 const [data,team,replies,views,crm]=await Promise.all([api('/v2/tickets?'+params),api('/team'),api('/v2/replies'),api('/v2/inbox-views'),api('/v2/crm/settings').catch(e=>{if(e.status!==403)toast(sv('تعذر تحميل مراحل جهات الاتصال؛ تظهر المعرّفات مؤقتًا.','Contact stages could not load; raw stage IDs are shown for now.'));return {stages:[]}})]);
 inboxStages=[...builtinStages(),...(crm.stages||[]).map(x=>[x.id,x.name])];
 let hasMore=data.length>pageSize, request=0, ticketRequest=0, timer;
 inboxPeople=team.filter(a=>a.active&&['admin','supervisor','sales'].includes(a.role));
 const routeSignal=routeReads.signal;
 let detailRead, refreshSelected, listRead;
 let saveDraft=()=>{};
 routeSignal.addEventListener('abort',()=>{saveDraft();clearTimeout(timer);detailRead?.abort();listRead?.abort()},{once:true});
 if(hasMore)data.pop();
 const viewChoices=[['',sv('كل المحادثات','All conversations')],[me.id,sv('محادثاتي','Mine')],['none',sv('غير مسندة','Unassigned')]];
 const stateChoices=[['all',sv('نشطة','Active')],['snoozed',sv('مؤجلة','Snoozed')],['archived',sv('مؤرشفة','Archived')]];
 const quickChoices=[['unread',sv('غير مقروءة','Unread'),sv('فيها رسائل لم تقرأها بعد.','Messages you have not read yet.')],['not_replied',sv('لم يتم الرد','Not replied'),sv('آخر رسالة من العميل.','The customer spoke last.')],['ai',sv('يتولاها الذكاء الاصطناعي','Handled by AI'),sv('الأتمتة أو الوكيل يرد على المحادثة.','Automation or an agent replies.')],['human',sv('تحتاج تدخلًا بشريًا','Needs a human'),sv('الأتمتة متوقفة والفريق يتولى الرد.','Automation is paused; the team replies.')]];
 const listMore=sv('إجراءات القائمة','List actions');
 main.innerHTML=`<div class="service-workspace inbox"><aside class="service-list inbox-list" aria-label="${sv('قائمة المحادثات','Conversation list')}">
 <header class="inbox-list-head"><div class="inbox-title"><h1>${sv('المحادثات','Conversations')}</h1><span class="inbox-total" id="inbox-total"></span></div><div class="inbox-head-actions"><button type="button" id="new-conversation" class="ws-icon-button inbox-new" aria-label="${sv('محادثة جديدة','New conversation')}" title="${sv('محادثة جديدة','New conversation')}">${icon('plus')}</button><button type="button" class="ws-icon-button" id="service-refresh" aria-label="${sv('تحديث','Refresh')}" title="${sv('تحديث','Refresh')}">${icon('history')}</button><details class="list-more"><summary class="ws-icon-button" aria-label="${listMore}" title="${listMore}">${icon('more')}</summary><div class="drop-menu"><button type="button" id="mark-all-read">${icon('check')}${sv('تعليم المعروضة كمقروءة','Mark shown as read')}</button>${me.role!=='sales'?`<button type="button" id="list-bulk">${icon('queue')}${sv('إجراء جماعي','Bulk action')}</button>`:''}</div></details></div></header>
 <div class="inbox-search"><label class="inbox-search-field control-search">${icon('search')}<input id="service-search" type="search" aria-label="${sv('بحث المحادثات','Search conversations')}" placeholder="${sv('البحث في المحادثات…','Search conversations…')}"></label></div>
 <div class="inbox-viewbar"><details class="inbox-drop" id="view-drop"><summary><span data-label></span>${icon('chevron-down')}</summary><div class="drop-menu">${viewChoices.map(([k,l],i)=>`<button type="button" data-assignee-view="${esc(k)}"><i class="dot" data-tone="${i}"></i>${l}</button>`).join('')}</div></details><details class="inbox-drop" id="state-drop"><summary><i class="dot" data-tone="state"></i><span data-label></span>${icon('chevron-down')}</summary><div class="drop-menu">${stateChoices.map(([k,l])=>`<button type="button" data-state="${k}"><i class="dot" data-state-dot="${k}"></i>${l}</button>`).join('')}</div></details><details class="inbox-drop inbox-quick"><summary class="ws-icon-button" aria-label="${sv('مرشحات سريعة','Quick filters')}" title="${sv('مرشحات سريعة','Quick filters')}">${icon('sliders')}</summary><div class="drop-menu quick-menu"><h3>${sv('مرشحات سريعة','Quick filters')}</h3>${quickChoices.map(([k,l,d])=>`<button type="button" role="switch" aria-checked="false" data-quick="${k}" data-keep><span><b>${l}</b><small>${d}</small></span><i class="switch"></i></button>`).join('')}</div></details></div>
 <select id="service-state" aria-label="${sv('الحالة','Status')}"><option value="">${sv('كل الحالات','All statuses')}</option>${Object.keys(sl).slice(0,6).map(x=>`<option value="${x}">${ss(x)}</option>`).join('')}</select>
 <div id="inbox-list-feedback"></div><div id="service-list" class="inbox-rows"></div><button class="light" id="more-tickets" data-cursor-more hidden>${sv('تحميل المزيد','Load more')}</button></aside>
 <section class="service-thread" id="service-thread">${empty(sv('اختر محادثة','Choose a conversation'),sv('تظهر المحادثات بعد استقبال أحداث قناة مُعدّة.','Conversations appear after a configured channel receives events.'))}</section><aside class="customer-context" id="customer-context" hidden></aside></div>`;
 document.querySelector('#new-conversation').onclick=studioActions(main,()=>startConversation());
 bindResultKeys(main.querySelector('#service-list'),'.inbox-row');
 function list(){if(!main.isConnected||!main.querySelector('#service-list'))return;
  const filtered=Object.entries(inboxFilters||{}).some(([key,value])=>key==='scope'?value!=='all':key==='order'?false:!!value);
  const rows=main.querySelector('#service-list');
  const before=rows.scrollTop;
  const focus=rows.querySelector(':focus')?.dataset.ticket;
  const scope=main.querySelector('[name=scope]')?.value||'all', owner=main.querySelector('[name=assignee]')?.value||'';
  const viewText=main.querySelector(`[data-assignee-view="${CSS.escape(owner)}"]`)?.textContent||sv('كل المحادثات','All conversations');
  main.querySelector('#view-drop [data-label]').textContent=viewText;
  main.querySelectorAll('[data-assignee-view]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.assigneeView===owner)));
  const state=['snoozed','archived'].includes(scope)?scope:'all';
  main.querySelector('#state-drop [data-label]').textContent=main.querySelector(`[data-state="${state}"]`).textContent;
  main.querySelector('#state-drop summary .dot').dataset.stateDot=state;
  main.querySelectorAll('[data-state]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.state===state)));
  main.querySelectorAll('[data-quick]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.quick===scope)));
  main.querySelector('.inbox-quick').classList.toggle('active',main.querySelector('[data-quick][aria-checked=true]')!==null);
  main.querySelector('#inbox-total').textContent=data.length+(hasMore?'+':'');
  main.querySelector('#more-tickets').hidden=!hasMore;
  main.querySelector('#service-list').innerHTML=data.map(inboxRow).join('')||(empty(filtered?sv('لا توجد محادثات مطابقة','No matching conversations'):sv('لا توجد محادثات بعد','No conversations yet'),undefined,filtered?'search':'inbox')+(!filtered&&me.role==='admin'?'<a class="button light" href="/app/channels">'+sv('إضافة قناة','Add channel')+'</a>':''));main.querySelectorAll('[data-ticket]').forEach(item=>item.onclick=async event=>{
   await open(item.dataset.ticket);
   if(event.detail===0 && serviceSelection===item.dataset.ticket) main.querySelector('.service-messages')?.focus();
  });
  rows.scrollTop=before;
  if(focus) main.querySelector(`[data-ticket="${CSS.escape(focus)}"]`)?.focus({preventScroll:true});
 }
 async function open(id){
  const attempt=++ticketRequest;
  detailRead?.abort();
  detailRead=new AbortController();
  saveDraft();
  const thread=main.querySelector('#service-thread');
  const context=main.querySelector('#customer-context');
  refreshSelected=null;
  const rows=main.querySelector('#service-list');
  if(rows.clientHeight)inboxScroll=rows.scrollTop;
  stopTicketUpdates();serviceSelection=id;list();
  main.querySelector('.service-workspace').classList.add('thread-open');
  context.hidden=true;
  context.replaceChildren();
  thread.replaceChildren(contentSkeleton('thread',sv('جارٍ تحميل المحادثة…','Loading conversation…')));
  let t;
  try {
   t=await api('/v2/tickets/'+id,{signal:detailRead.signal});
  } catch(error){
   if(error.name==='AbortError' || attempt!==ticketRequest || !thread.isConnected) return;
   if([403,404].includes(error.status)){inboxDrafts.delete(id);modeDrafts.delete(id)}
   thread.innerHTML=errorState(serviceError(error),button('retry-ticket',tr("إعادة المحاولة")));
   thread.querySelector('#retry-ticket').onclick=()=>open(id);
   thread.prepend(backButton(id));
   return;
  }
  if(attempt!==ticketRequest || serviceSelection!==id || !main.isConnected)return;
  let current=t, reading=false, refreshPending=false;
  renderCustomerContext(main,t,()=>current);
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
 const canAssign=me.role!=='sales';
 const moreLabel=sv('إجراءات المحادثة','Conversation actions'), detailsLabel=sv('ملف العميل','Customer details');
 const stagePicker=t.contact?`<details class="head-pick" id="stage-pick"><summary aria-label="${sv('مرحلة جهة الاتصال','Contact stage')}">${icon('chevron-down')}<span data-stage-current></span></summary><div class="drop-menu">${inboxStages.map(([k,l],i)=>`<button type="button" data-stage-choice="${esc(k)}" data-stage-n="${i}"><i class="dot stage-dot"></i>${esc(l)}</button>`).join('')}</div></details>`:'';
 const assigneePicker=canAssign?`<details class="head-pick" id="assignee-pick"><summary aria-label="${sv('المسؤول','Assignee')}"><span class="mini-avatar" data-owner-initial></span><span data-owner-name></span>${icon('chevron-down')}</summary><div class="drop-menu people-menu"><label class="drop-search">${icon('search')}<input type="search" data-keep placeholder="${sv('ابحث عن شخص','Search people')}" aria-label="${sv('ابحث عن شخص','Search people')}"></label><button type="button" data-assign="${esc(me.id)}" class="assign-me"><span class="mini-avatar">${esc(initials(me.name))}</span>${sv('تعيين لي','Assign to me')}</button><p class="drop-label">${sv('الفريق','Team')}</p>${inboxPeople.map(p=>`<button type="button" data-assign="${esc(p.id)}" data-name="${esc(p.name.toLowerCase())}"><span class="mini-avatar">${esc(initials(p.name))}</span>${esc(p.name)}</button>`).join('')}<button type="button" data-assign=""><span class="mini-avatar">${icon('user-profile')}</span>${sv('غير مسند','Unassigned')}</button><p class="drop-foot" data-ai-state></p></div></details>`:'';
 document.querySelector('#service-thread').innerHTML=`<header class="service-thread-head"><button type="button" id="back-to-tickets"></button>${avatarMarkup(t.identity.name,t.account.channel)}<div class="thread-who"><h2><bdi>${esc(t.identity.name)}</bdi></h2><p id="ticket-overview"></p></div><div class="thread-head-actions">${stagePicker}${assigneePicker}<button type="button" class="ws-icon-button" id="thread-details" aria-controls="customer-context" aria-label="${detailsLabel}" title="${detailsLabel}">${icon('panel-right')}</button><details class="thread-more"><summary class="ws-icon-button" aria-label="${moreLabel}" title="${moreLabel}">${icon('more')}</summary><div class="thread-menu" id="thread-actions"><button type="button" id="ticket-manage">${icon('settings')}${sv('إدارة الطلب','Manage ticket')}</button><button type="button" id="ticket-suggest">${icon('quick-reply')}${sv('اقتراح رد','Suggest reply')}</button><button type="button" id="ticket-consent">${icon('check')}${sv('توثيق موافقة','Record consent')}</button><button type="button" id="ticket-rating">${icon('satisfaction')}${sv('تسجيل تقييم','Record rating')}</button>${me.role!=='sales'?`<button type="button" id="ticket-hold">${icon('privacy-lock')}${sv('حظر الحذف / رفع الحظر','Hold / release deletion')}</button>`:''}${me.role==='admin'?`<button type="button" id="ticket-crm">${icon('contacts')}${sv('ربط عميل CRM','Link CRM customer')}</button>`:''}${me.role!=='sales'?`<button type="button" id="reply-create">${icon('plus')}${sv('إضافة رد محفوظ','Add saved reply')}</button>`:''}<hr></div></details></div></header><div class="thread-status" tabindex="0" role="group" aria-label="${sv('حالة المحادثة','Conversation status')}"><span id="stream-status" role="status"></span><span id="ticket-automation"></span><span class="service-policy"></span></div><div id="thread-feedback"></div><button type="button" class="light small" id="older-messages" hidden>${sv('عرض رسائل أقدم','Show earlier messages')}</button><div class="messages service-messages" role="region" tabindex="0" aria-label="${sv('الرسائل','Messages')}"></div><div class="composer-wrap"><button type="button" class="jump-latest" id="jump-latest" hidden>${icon('arrow-down')}<span>${sv('رسائل جديدة','New messages')}</span></button><form id="service-composer" class="composer inbox-composer">${errorBox}<input type="hidden" name="direction" value="${t.reply_window_open?'out':'note'}"><div class="reply-target" id="reply-target" hidden><span dir="auto"></span><button type="button" class="link-button" id="reply-cancel">${sv('إلغاء الاقتباس','Cancel quote')}</button></div><div class="window-notice" id="window-notice" role="status" hidden>${icon('clock')}<span></span><button type="button" class="link-button" id="window-template" hidden>${sv('إرسال قالب','Send a template')}</button></div><input type="hidden" name="reply_to_id" value="">${area('body',sv('نص الرسالة','Message text')).replace('<textarea ','<textarea aria-describedby="composer-hint" rows="1" ')}<div class="composer-tools"><button type="button" class="ws-icon-button" id="attach-file" aria-label="${sv('إرفاق ملفات','Attach files')}" title="${sv('إرفاق ملفات','Attach files')}">${icon('attach')}</button><button type="button" class="ws-icon-button" id="template-reply" aria-label="${sv('قالب واتساب','WhatsApp template')}" title="${sv('قالب واتساب','WhatsApp template')}">${icon('chat')}</button><details class="composer-saved"><summary class="ws-icon-button" aria-label="${sv('الردود المحفوظة','Saved replies')}" title="${sv('الردود المحفوظة','Saved replies')}">${icon('quick-reply')}</summary><div class="composer-pop saved-pop"><label class="drop-search">${icon('search')}<input type="search" data-saved-filter aria-label="${sv('ابحث في الردود المحفوظة','Search saved replies')}" placeholder="${sv('ابحث في الردود المحفوظة','Search saved replies')}"></label><div class="saved-list" role="listbox" aria-label="${sv('الردود المحفوظة','Saved replies')}"></div></div></details><details class="composer-emoji"><summary class="ws-icon-button" aria-label="${sv('رموز تعبيرية','Emoji')}" title="${sv('رموز تعبيرية','Emoji')}">${icon('emoji')}</summary><div class="composer-pop emoji-pop"></div></details>${t.account.channel==='whatsapp'?`<button type="button" class="ws-icon-button" id="voice-record" aria-label="${sv('تسجيل رسالة صوتية','Record a voice note')}" title="${sv('تسجيل رسالة صوتية','Record a voice note')}">${icon('microphone')}</button>`:''}<button type="button" class="ws-icon-button" id="mention-toggle" aria-expanded="false" aria-label="${sv('إشارة إلى زميل','Mention a teammate')}" title="${sv('إشارة إلى زميل','Mention a teammate')}">${icon('team')}</button><span class="composer-spacer"></span><div class="composer-modes" role="tablist" aria-label="${sv('نوع الرسالة','Message mode')}"><button type="button" role="tab" data-mode="out">${icon('chat')}<span class="mode-label">${sv('رد','Reply')}</span></button><button type="button" role="tab" data-mode="note">${icon('note')}<span class="mode-label">${sv('ملاحظة','Note')}</span></button></div><button type="submit" class="composer-send"><span class="visually-hidden" data-send-label></span>${icon('send')}</button></div></form><p class="composer-hint visually-hidden" id="composer-hint">${sv('اكتب / لإدراج رد محفوظ بسرعة · Enter للإرسال · Shift+Enter لسطر جديد','Type / to insert a saved reply · Enter sends · Shift+Enter adds a line')}</p></div>`;
 // P8e-R: the overflow menu, details toggle, assignee control and composer modes.
 inboxTicketActions(main,t,()=>current);
 const detailsButton=thread.querySelector('#thread-details');
 // Wide screens remember the choice; below 1200px the pane floats over the conversation and starts closed.
 const compact=matchMedia('(max-width: 1199px)');
 const showDetails=(open,remember=!compact.matches)=>{
  context.hidden=!open;detailsButton.setAttribute('aria-pressed',String(open));
  if(remember){
   detailsPreferred=open;
   try{localStorage.setItem('labbily.inbox.details',open?'1':'0')}catch{}
  }
 };
 let detailsPreferred=true;try{detailsPreferred=localStorage.getItem('labbily.inbox.details')!=='0'}catch{}
 showDetails(!compact.matches&&detailsPreferred,false);
 compact.addEventListener('change',()=>{
  const restore=context.contains(document.activeElement);
  showDetails(!compact.matches&&detailsPreferred,false);
  if(context.hidden&&restore)detailsButton.focus();
 },{signal:detailRead.signal});
 detailsButton.onclick=()=>{showDetails(context.hidden);if(!context.hidden&&compact.matches)context.querySelector('summary,button,[tabindex]')?.focus()};
 context.onkeydown=event=>{if(event.key==='Escape'&&compact.matches){showDetails(false);detailsButton.focus()}};
 const menu=thread.querySelector('.thread-more');
 menu.addEventListener('click',event=>{if(event.target.closest('.thread-menu button'))menu.open=false});
 menu.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu.open){event.stopPropagation();menu.open=false;menu.querySelector('summary').focus()}});
 const assignPick=thread.querySelector('#assignee-pick'), stagePick=thread.querySelector('#stage-pick');
 if(assignPick){
  bindPicker(assignPick);
  const filter=assignPick.querySelector('input[type=search]');
  filter.oninput=()=>assignPick.querySelectorAll('[data-name]').forEach(b=>{b.hidden=!b.dataset.name.includes(filter.value.trim().toLowerCase())});
  assignPick.addEventListener('toggle',()=>{if(assignPick.open)filter.focus()});
  assignPick.querySelectorAll('[data-assign]').forEach(b=>b.onclick=async()=>{
   if((current.assignee_id||'')===b.dataset.assign)return;
   try{await send('/v2/inbox-actions','POST',{action:'assign',assignee_id:b.dataset.assign,tickets:[{id,version:current.version}]});invalidateWorkspaceReadModels(['tickets'],false);await refreshThread();loadPage()}
   catch(e){toast(serviceError(e))}
  });
 }
 if(stagePick){
  bindPicker(stagePick);
  stagePick.querySelectorAll('[data-stage-choice]').forEach(b=>b.onclick=async()=>{
   const contact=current.contact;if(!contact||contact.stage_id===b.dataset.stageChoice)return;
   try{
    await send('/v2/crm/contacts/'+encodeURIComponent(contact.id)+'/stage','PUT',{stage:b.dataset.stageChoice,revision:contact.revision});
    toast(sv('نُقلت جهة الاتصال إلى ','Moved to ')+stageLabel(b.dataset.stageChoice));
    invalidateWorkspaceReadModels(['tickets'],false);await refreshThread();loadPage();
   }catch(e){toast(e.status===409?sv('تغيّرت جهة الاتصال؛ أعد المحاولة.','The contact changed; try again.'):serviceError(e));refreshThread()}
  });
 }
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
 const jumpLatest=thread.querySelector('#jump-latest');
 messages.addEventListener('newer-messages',()=>{jumpLatest.hidden=false});
 messages.addEventListener('scroll',()=>{if(!jumpLatest.hidden&&messages.scrollHeight-messages.clientHeight-messages.scrollTop<40)jumpLatest.hidden=true},{passive:true});
 jumpLatest.onclick=()=>{messages.scrollTo({top:messages.scrollHeight,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});jumpLatest.hidden=true;editor.elements.body.focus({preventScroll:true})};
 messages.addEventListener('click',event=>{
  const reply=event.target.closest('[data-reply]');
  if(reply){setReply(reply.dataset.reply);return}
  const media=event.target.closest('[data-download-media]');
  if(media){api('/v2/attachments/'+media.dataset.downloadMedia+'/download').then(r=>location.assign(r.url)).catch(e=>toast(serviceError(e)));return}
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
  if(draft.body){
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
  // Leaving the page saves the draft from pagehide: only a keepalive request may outlive the document.
  api('/v2/tickets/'+encodeURIComponent(id)+'/draft',{method:'PUT',body:JSON.stringify(value),keepalive:true}).catch(()=>{storedDraft=null});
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
  const assignment=me.role==='sales'?'':peopleSelect('assignee_id',sv('إسناد إلى موظف','Assign to teammate'),
   team.filter(a=>a.active&&['admin','supervisor','sales'].includes(a.role)).map(teamPerson),t.assignee_id||'',{none:sv('غير مسند','Unassigned')});
  modal(sv('إدارة الطلب','Manage ticket'),
   select('status',sv('الحالة','Status'),Object.keys(sl).slice(0,6).map(x=>[x,ss(x)]),t.status)+assignment+
   select('priority',sv('الأولوية','Priority'),['low','normal','high','urgent'],t.priority)+
   field('category',sv('التصنيف','Category'),'text',t.category)+field('team',sv('الفريق','Team'),'text',t.team)+
   field('branch',sv('الفرع','Branch'),'text',t.branch,false)+select('language',sv('اللغة','Language'),['ar','en'],t.language)+
   field('resolution_code',sv('رمز الحل عند الإغلاق','Resolution code when closing'),'text',t.resolution_code,false)+
   field('followup',sv('موعد المتابعة','Follow-up'),'datetime-local',
    t.followup_at?orgWall(t.followup_at*1000):'',false)+
   field('next_action',sv('الإجراء التالي','Next action'),'text',t.next_action||'',false)+
   field('campaign',sv('مصدر الحملة','Campaign source'),'text',t.campaign||'',false)+
   area('summary',sv('ملخص التصعيد والمتابعة','Escalation and follow-up summary'),t.summary,false),
   d=>send('/v2/tickets/'+id,'PATCH',{...d,assignee_id:d.assignee_id??t.assignee_id,
    followup_at:d.followup?Math.floor(wallInstant(d.followup)/1000):null,version:t.version}));
 };
 const form=document.querySelector('#service-composer');mountCopilot(form,t,()=>current);const mention=document.createElement('div');mention.innerHTML=peopleSelect('mention_id',sv('إشارة داخلية إلى','Mention in team note'),team.filter(v=>v.active&&['admin','supervisor','sales'].includes(v.role)&&(v.role!=='sales'||v.id===t.assignee_id)).map(teamPerson),'',{placeholder:sv('اختر زميلًا (اختياري)','Choose a teammate (optional)')});mention.className='composer-mention';form.elements.body.closest('label').before(mention);
 // P10.4: the message box grows with its text up to the CSS maximum. CSS field-sizing does it where supported; elsewhere
 // the height follows scrollHeight on typing and on every programmatic value change (send, saved reply, suggestion).
 if(!CSS.supports('field-sizing','content')){
  const box=form.elements.body, native=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
  const grow=()=>{box.style.blockSize='auto';box.style.blockSize=box.scrollHeight+'px'};
  Object.defineProperty(box,'value',{configurable:true,get(){return native.get.call(this)},set(v){native.set.call(this,v);grow()}});
  box.addEventListener('input',grow);grow();
 }
 const modeInput=form.elements.direction, sendLabel=form.querySelector('[data-send-label]');
 // R12.2: the paperclip opens the file picker directly; files upload, scan and wait in the draft until Send.
 const attachments=mountAttachments(form,{ticket:id,rules:t.media_rules,direction:()=>modeInput.value});
 const attachButton=form.querySelector('#attach-file');
 attachButton.onclick=()=>attachments.pick();
 const sandboxNotice=document.createElement('div');
 if(t.sandbox||t.social){
   sandboxNotice.className='reply-target';sandboxNotice.setAttribute('role','status');
   editor.prepend(sandboxNotice);
   form.querySelector('#template-reply').hidden=true;
 }
 const isTikTok=t.social&&t.account.channel==='tiktok';
 let expiresTimer;
 if(isTikTok){
   sandboxNotice.dataset.tiktok='';
   sandboxNotice.style.cssText='block-size:5.8em;overflow:auto;font-variant-numeric:tabular-nums;align-items:flex-start;overflow-wrap:anywhere';
   sandboxNotice.tabIndex=0;
   detailRead.signal.addEventListener('abort',()=>clearTimeout(expiresTimer),{once:true});
   // bindForm restores its original disabled flag when an async submit completes.
   new MutationObserver(()=>{if(form.isConnected&&!form.hasAttribute('aria-busy'))sandboxStatus(current)})
     .observe(form,{attributes:true,attributeFilter:['aria-busy']});
 }
 function sandboxStatus(ticket){
   if(!ticket.sandbox&&!ticket.social)return;
   const note=form.elements.direction.value==='note';
   let active=(ticket.social?ticket.social.state==='eligible':ticket.sandbox.state==='active')&&ticket.reply_window_open;
   const last=ticket.messages.findLast(m=>m.direction==='out');
   const uncertain=last?.status==='unknown';
   let summary='';
   if(isTikTok){
     const {deadline,remaining,account_eligible,image}=ticket.social;
     const delay=deadline*1000-Date.now();
     clearTimeout(expiresTimer);
     if(delay>0)expiresTimer=setTimeout(()=>{if(form.isConnected)sandboxStatus(current)},delay);
     active=active&&delay>0&&remaining>0;
     summary=[sv('رسالة خاصة','Private message'),'TikTok · '+ticket.account.id.slice(-6),
       !account_eligible?sv('أعد التحقق من الحساب','Recheck account permissions'):
       !deadline?sv('بانتظار رسالة من العميل','Waiting for customer message'):
       delay<=0?sv('انتهت مهلة الرد','Reply window expired'):
       !remaining?sv('نفدت الردود المسموحة','Reply limit reached'):sv('حساب مؤهل','Eligible account'),
       remaining!=null?(delay>0?remaining:0)+'/10':'',
       deadline?date(deadline*1000)+' '+orgZone():'',
       image?sv('محاكاة نص أو صورة واحدة','Simulate text or one image'):sv('محاكاة نصية فقط','Text simulation only')
     ].filter(Boolean).join(' · ');
   }
   const label=note?sv('ملاحظة داخلية للفريق فقط','Private team note'):
     summary|| (ticket.social?[
       sv('رسالة خاصة','Private message'),ticket.account.channel==='x'?'X (Twitter)':channelName(ticket.account.channel),
       ticket.account.label+' · '+ticket.account.id.slice(-6),sv('محاكاة نصية فقط','Text simulation only'),
       ticket.account.channel==='x'?sv('قد تغيب رسائل مشفّرة','Encrypted messages may be missing'):sv('سجل جزئي','Partial history'),
       !active?sv('الرد غير متاح. راجع النافذة والصلاحية.','Replies unavailable. Check window and permissions.'):''
     ].filter(Boolean).join(' · '):
     [sv('اختبار واتساب','WhatsApp sandbox'),ticket.sandbox.recipient,
      active?sv('نافذة الرد مفتوحة','Reply window open'):sv('الرد غير متاح','Replies unavailable'),
      sv('المرفقات غير متاحة','No attachments')].filter(Boolean).join(' · '));
   form.querySelector('.composer-send').disabled=!note&&(!active||uncertain)||form.hasAttribute('aria-busy');
   if(isTikTok){
     attachButton.hidden=!attachments.available()||!note&&(!active||!ticket.social.image);
     const stamp=JSON.stringify([label,last?.status,last?.id]);
     if(sandboxNotice.dataset.stamp===stamp)return;
     sandboxNotice.dataset.stamp=stamp;
   }
   sandboxNotice.innerHTML=(note?icon('privacy-lock'):'')+'<span>'+esc(label)+'</span>';

   if(!note&&uncertain){
     sandboxNotice.querySelector('span').textContent=sv('نتيجة الإرسال غير معروفة. اطلب من المسؤول مطابقتها قبل أي إعادة.','Send outcome unknown. Ask an administrator to reconcile before resending.');
     const check=document.createElement('button');check.type='button';check.className='link-button';
     check.textContent=sv('تحديث الحالة','Refresh status');check.onclick=refreshThread;sandboxNotice.append(check);
   }else if(!note&&['failed','blocked','dead'].includes(last?.status)&&last.kind==='text'){
     const restore=document.createElement('button');restore.type='button';restore.className='link-button';
     restore.textContent=sv('استعادة الرد الفاشل','Restore failed reply');
     restore.onclick=()=>{if(!form.elements.body.value){form.elements.body.value=last.body;form.elements.body.dispatchEvent(new Event('input'))}form.elements.body.focus()};
     sandboxNotice.append(restore);
   }
 }
 // P15.1: the team-note mention is one tool away instead of a permanent row; a chosen teammate keeps it open.
 const mentionToggle=form.querySelector('#mention-toggle');let mentionOpen=false;
 const paintMention=()=>{
  const note=modeInput.value==='note', chosen=!!form.elements.mention_id?.value;
  mention.hidden=!note||!(mentionOpen||chosen);
  mentionToggle.disabled=!!form.querySelector('[data-mode=note]')?.disabled;
  mentionToggle.setAttribute('aria-expanded',String(!mention.hidden));
 };
 mentionToggle.onclick=()=>{
  // From a reply, the tool starts a team note with the mention open; in a note it opens or closes the row.
  if(modeInput.value!=='note'){const tab=form.querySelector('[data-mode=note]');if(tab.disabled)return;tab.click();mentionOpen=true}else mentionOpen=mention.hidden;
  paintMention();
  if(!mention.hidden)mention.querySelector('.v3-trigger,select')?.focus();else form.elements.body.focus();
 };
 form.elements.mention_id?.addEventListener('change',()=>{if(form.elements.mention_id.value)mentionOpen=true;paintMention()});
 const setMode=()=>{
  const note=modeInput.value==='note';
  form.classList.toggle('mode-note',note);paintMention();
  form.querySelectorAll('[data-mode]').forEach(tab=>tab.setAttribute('aria-selected',String(tab.dataset.mode===modeInput.value)));
  const mic=form.querySelector('#voice-record');if(mic)mic.hidden=note||!!t.sandbox||!!t.social;
  if(t.social)form.elements.body.maxLength=note?4000:t.social.limit;
  sandboxStatus(current);
  if(!isTikTok)attachButton.hidden=!attachments.available();
  sendLabel.textContent=note?sv('إضافة ملاحظة','Add note'):sv('إرسال','Send');
  sendLabel.parentElement.title=sendLabel.textContent;
  form.elements.body.placeholder=note?sv('ملاحظة يراها الفريق فقط…','Note only your team can see…'):sv('اكتب رسالة','Write a message');
 };
 modeInput.addEventListener('change',setMode);
 form.querySelectorAll('[data-mode]').forEach(tab=>tab.onclick=()=>{
   if(modeInput.value===tab.dataset.mode)return;
   const cache=modeDrafts.get(id)||{};
   cache[modeInput.value]={body:form.elements.body.value,quote:form.elements.reply_to_id.value};
   modeDrafts.set(id,cache);
   if(modeDrafts.size>20)modeDrafts.delete(modeDrafts.keys().next().value);
   // Direct channels historically let a teammate turn a reply into a note. Never copy in reverse.
   const seedNote=tab.dataset.mode==='note'&&!t.social&&!t.sandbox;
   const target=cache[tab.dataset.mode];
   form.elements.body.value=target?.body||(seedNote?cache.out.body:'');
   setReply(target?.quote??(seedNote?cache.out.quote:''));
   modeInput.value=tab.dataset.mode;
   form.elements.body.dispatchEvent(new Event('input'));
   setMode();form.elements.body.focus();
 });
 form.elements.body.addEventListener('keydown',event=>{
  // Enter sends; Shift+Enter keeps a new line; IME composition is never interrupted.
  if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing&&!event.ctrlKey&&!event.altKey){
   event.preventDefault();
   // A "/shortcut" picks the first matching saved reply; it is never sent to the customer as typed.
   if(savedMenu.open&&/^\/\S*$/.test(form.elements.body.value)){savedList.querySelector('[data-saved-reply]')?.click();return}
   form.requestSubmit();
  }
  if(event.key==='ArrowDown'&&savedMenu.open&&/^\/\S*$/.test(form.elements.body.value)){event.preventDefault();savedList.querySelector('[data-saved-reply]')?.focus()}
 });
 setMode();
 // Saved replies: the ⚡ menu, or "/" at the start of the message, opens a searchable list.
 const savedMenu=form.querySelector('.composer-saved'), savedList=savedMenu.querySelector('.saved-list'), savedFilter=savedMenu.querySelector('[data-saved-filter]');
 const paintSaved=q=>{
  const hits=replies.filter(r=>(r.title+' '+r.body).toLowerCase().includes(q.trim().toLowerCase())).slice(0,30);
  savedList.innerHTML=hits.map(r=>`<button type="button" role="option" data-saved-reply="${esc(r.id)}"><b>${esc(r.title)}</b><small dir="auto">${esc(r.body.slice(0,90))}</small></button>`).join('')||`<p class="drop-foot">${sv('لا توجد ردود محفوظة مطابقة.','No matching saved replies.')}</p>`;
 };
 savedMenu.addEventListener('toggle',()=>{if(savedMenu.open){paintSaved(savedFilter.value);savedFilter.focus()}});
 savedFilter.oninput=()=>paintSaved(savedFilter.value);
 savedList.onclick=event=>{
  const pick=event.target.closest('[data-saved-reply]');if(!pick)return;
  const r=replies.find(x=>x.id===pick.dataset.savedReply);
  savedMenu.open=false;form.elements.body.focus();
  if(!r)return;
  // P10.8: a saved reply is internal text the agent edits before sending; {{customer_name}} and the other shared
  // fields fill from this conversation (template-engine.js), anything else stays for the agent to complete.
  loadChunk('template-engine').then(()=>{
   if(!form.isConnected)return;
   form.elements.body.value=r.body.replace(/\{\{([a-z_]+)\}\}/g,(m,key)=>{const field=contactFields.find(([k])=>k===key);return field?.[2](t)||m});
   form.elements.body.dispatchEvent(new Event('input'));form.elements.body.focus();
  }).catch(e=>toast(serviceError(e)));
 };
 savedMenu.addEventListener('keydown',event=>{if(event.key==='Escape'&&savedMenu.open){event.stopPropagation();savedMenu.open=false;form.elements.body.focus()}});
 form.elements.body.addEventListener('input',()=>{
  const value=form.elements.body.value;
  if(/^\/\S*$/.test(value)){savedFilter.value=value.slice(1);savedMenu.open=true;paintSaved(savedFilter.value);form.elements.body.focus()}
  else if(savedMenu.open&&value&&!value.startsWith('/')&&document.activeElement===form.elements.body) savedMenu.open=false;
 });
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
  const files=attachments.items();
  if(isTikTok&&d.direction==='out'){
    if(current.social.state!=='eligible'||current.social.deadline*1000<=Date.now()||current.social.remaining<1){
      sandboxStatus(current);
      throw new Error(sv('الرد غير متاح. راجع الموعد وعدد الردود المتبقية.','Reply unavailable. Check the deadline and remaining replies.'));
    }
    if(files.length&&(!current.social.image||files.length!==1||files[0].kind!=='image'||d.body.trim()))
      throw new Error(sv('اختر نصًا أو صورة واحدة دون تعليق.','Choose text or one image without a caption.'));
  }
  if(files.some(file=>file.state==='failed'))throw new Error(sv('أعد رفع الملفات التي تعذر رفعها أو أزلها قبل الإرسال.','Retry or remove the files that could not upload before sending.'));
  if(files.some(file=>file.state!=='ready'))throw new Error(sv('انتظر حتى تجهز المرفقات، ثم اضغط إرسال.','Wait until the attachments are ready, then press Send.'));
  // Files added to a team note never go to the customer.
  if(d.direction!=='note'&&files.some(file=>file.purpose==='note'))throw new Error(sv(...serviceErrors.internal_attachment_not_sendable));
  if(!files.length&&!d.body.trim())throw new Error(sv('اكتب رسالة أو أرفق ملفًا.','Write a message or attach a file.'));
  attachments.lock(true);
  try{
   if(!operation || !sameReply(operation.fields,d)) operation={key:crypto.randomUUID(),fields:d};
   const submitted=operation;
   // Provider-compatible queue: one message per file, in order. The text rides as the first file's caption where the
   // channel supports captions for that type, otherwise it goes first on its own. Each message has its own key, so a
   // retry after a failure resumes without sending anything twice; sent files leave the tray as they go.
   let version=current.version, body=d.body, firstExtras={mention_id:d.direction==='note'?d.mention_id:'',reply_to_id:d.reply_to_id||''};
   const post=async(payload,key)=>{
    const result=await send('/v2/tickets/'+id+'/messages','POST',{body:'',direction:d.direction,mention_id:'',reply_to_id:'',...firstExtras,...payload,version},{'Idempotency-Key':key});
    version=result?.version??version+1;firstExtras={};
    return result;
   };
   const clearText=()=>{if(form.isConnected&&form.elements.body.value===d.body){form.elements.body.value='';form.elements.body.dispatchEvent(new Event('input'))}};
   const captionable=d.direction==='note'||(t.media_rules?.caption||[]).includes(files[0]?.kind);
   if(body.trim()&&(!files.length||!captionable)){await post({body,kind:'text'},submitted.key);body='';clearText()}
   for(const file of files){
    await post({body,kind:file.kind,attachment_id:file.id},file.sendKey);
    attachments.release(file);
    if(body){body='';clearText()}
   }
   const saved=inboxDrafts.get(id);
   if(saved?.operation===submitted && sameReply(saved.fields,d)) inboxDrafts.delete(id);
   if(!form.isConnected) return;
   operation=null;
   if(modeDrafts.has(id))delete modeDrafts.get(id)[d.direction];
   if(!form.elements.body.value){
    setReply('');
    clearTimeout(draftTimer);
    storedDraft={body:'',direction:d.direction,reply_to_id:''};
   }
   await refreshThread();
  }catch(e){
   if(e.status===409) refreshThread();
   e.message=serviceError(e);throw e;
  }finally{attachments.lock(false)}
 });
 document.querySelector('#window-template').onclick=()=>document.querySelector('#template-reply').click();
 document.querySelector('#template-reply').onclick=async()=>{
  try{await loadChunk('template-sender');if(form.isConnected) await openTemplateSender({ticket:t,version:()=>current.version,onSent:refreshThread})}
  catch(e){toast(serviceError(e))}
 };
 mountEmoji(form,detailRead.signal);
 // Voice notes: record in the browser, upload through the same direct, validated path, then send as WhatsApp audio.
 const voiceButton=form.querySelector('#voice-record');
 if(voiceButton) voiceButton.onclick=()=>recordVoice(form,async(blob,mime,seconds)=>{
  const extension={'audio/ogg':'ogg','audio/mp4':'m4a','audio/mpeg':'mp3'}[mime]||'ogg';
  const [voice]=attachments.add([new File([blob],'voice-note.'+extension,{type:mime})],{held:true});
  let attachment;
  try{attachment=await attachments.ready(voice)}catch(e){attachments.discard(voice);throw e}
  await send('/v2/tickets/'+id+'/messages','POST',{body:sv('رسالة صوتية','Voice note')+' · '+clock(seconds),direction:'out',version:current.version,kind:'audio',attachment_id:attachment,reply_to_id:''},{'Idempotency-Key':voice.sendKey});
  attachments.release(voice);
  await refreshThread();
 });
 wireRows('data-download',async mid=>{try{const r=await api('/v2/attachments/'+mid+'/download');location.assign(r.url)}catch(e){toast(serviceError(e))}});
 document.querySelector('#ticket-consent').onclick=()=>modal(sv('توثيق موافقة العميل','Record customer consent'),select('purpose',sv('الغرض','Purpose'),['template_messages','marketing','identity_link',
    ...(me.role==='admin'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)?
    [['followup_service',sv('متابعة خدمية','Service follow-up')],['followup_marketing',sv('متابعة تسويقية','Marketing follow-up')]]:[])])+area('source',sv('مصدر الموافقة ودليلها','Consent source and evidence'))+select('action',sv('الإجراء','Action'),[['record',sv('تسجيل','Record')],['revoke',sv('سحب','Revoke')]]),async d=>{await send('/v2/identities/'+t.identity_id+'/consents','POST',{...d,revoke:d.action==='revoke'});await open(id)});
 document.querySelector('#ticket-rating').onclick=()=>modal(sv('تقييم العميل الموثق','Evidenced customer rating'),select('score',sv('الدرجة من 5','Score out of 5'),['1','2','3','4','5'])+area('source',sv('مصدر التقييم','Rating source')),d=>send('/v2/tickets/'+id+'/rating','POST',{...d,score:Number(d.score)}));
 if(document.querySelector('#ticket-hold'))document.querySelector('#ticket-hold').onclick=()=>modal(sv('حفظ محتوى الطلب','Retain ticket content'),select('release',sv('الإجراء','Action'),[['false',sv('حظر حذف المحتوى','Hold content deletion')],['true',sv('رفع حظر الحذف','Release deletion hold')]])+area('reason',sv('سبب موثق','Documented reason')),d=>send('/v2/tickets/'+id+'/hold','POST',{reason:d.reason,release:d.release==='true'}));
 document.querySelector('#ticket-suggest').onclick=async()=>{const r=await api('/v2/tickets/'+id+'/suggestions');if(!form.isConnected)return;if(!r.suggestions.length){toast(sv('لا يوجد رد معتمد مطابق؛ يرجى متابعة الموظف.','No matching approved reply. Human follow-up required.'));return}modal(sv('اقتراح يحتاج مراجعتك','Suggestion requires your review'),select('reply',sv('المصدر: الردود المحفوظة','Source: saved replies'),r.suggestions.map(x=>[x.id,x.title])),async d=>{form.elements.body.value=r.suggestions.find(x=>x.id===d.reply).body})};
 if(document.querySelector('#ticket-crm'))document.querySelector('#ticket-crm').onclick=()=>modal(sv('ربط هوية مؤكدة بعميل','Link verified customer identity'),field('customer_id',sv('معرف العميل الحالي، أو اتركه لإنشاء عميل','Existing customer ID, or leave empty to create'),'text',t.identity.customer_id||'',false)+field('name',sv('اسم العميل الجديد','New customer name'),'text','',false)+field('phone',sv('رقم العميل المؤكد','Verified phone'),'text','',false)+area('evidence',sv('دليل تحقق الهوية','Identity verification evidence')),d=>send('/v2/identities/'+t.identity_id+'/crm','POST',d));
 const streamStatus=main.querySelector('#stream-status');
 let connections=0;
 const syncLabel=document.createElement('span');
 const retrySync=document.createElement('button');
 retrySync.type='button';
 retrySync.className='link-button';
 retrySync.hidden=true;
 retrySync.textContent=sv('تحديث المحادثة','Refresh thread');
 retrySync.onclick=async()=>{
   if(retrySync.getAttribute('aria-busy')==='true')return;
   retrySync.setAttribute('aria-busy','true');
   try{await refreshThread()}finally{retrySync.removeAttribute('aria-busy')}
 };
 streamStatus.after(retrySync,syncLabel);
 function showConnection(online){
   const sync=current.channel_sync;
   const delayed=Boolean(sync?.delayed);
   const next= !online ? sv('التحديثات المباشرة غير متصلة','Live updates disconnected') :
     delayed ? sv('تأخرت تحديثات القناة','Channel updates delayed') :
     sv('متصل بالتحديثات المباشرة','Live updates connected');
   streamStatus.dataset.online=String(online);
   if(streamStatus.textContent!==next)streamStatus.textContent=next;
   if(online&&!sync&&document.activeElement===retrySync)form.elements.body.focus({preventScroll:true});
   retrySync.hidden=online&&!sync;
   const label=sync ? (sync.last_sync ?
     sv('آخر مزامنة ','Last sync ')+new Date(sync.last_sync*1000).toLocaleString(document.documentElement.lang) :
     sv('لم تتم المزامنة بعد','No sync yet')) : '';
   if(syncLabel.textContent!==label)syncLabel.textContent=label;
 }
 const controller=new TicketUpdates({
   snapshot:t.stream_state,
   verifyAccess:async()=>{
     // A denied EventSource handshake hides its status. The authorized
     // fallback read already includes the timeline, so reuse that snapshot.
     const source=controller.source;
     const snapshot=await api('/v2/tickets/'+encodeURIComponent(id),{signal:detailRead.signal});
     if(controller.source!==source || !controller.active() || reading || snapshot.version<current.version) return;
     controller.last=snapshot.stream_state;
     if(!matchesCurrent(snapshot.stream_state)){
       invalidateWorkspaceReadModels(['tickets'],false);
       applySnapshot(snapshot);
     }
   },
   active:()=>form.isConnected && currentView==='inbox' && serviceSelection===id && !document.hidden,
   connect:()=>{
     streamMetrics.streamConnections++;
     if(connections++) streamMetrics.streamReconnects++;
     return new EventSource('/api/v2/tickets/'+encodeURIComponent(id)+'/stream');
   },
   onState:online=>{
     showConnection(online);
     if(online && thread.querySelector('#retry-thread')) refreshThread();
   },
   onDenied:denyTicket,
   onChange:()=>{
    if(matchesCurrent(controller.last)) return;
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
  modeDrafts.delete(id);
  if(dialog.open) dialog.close();
  const url=new URL(location.href);
  url.searchParams.delete('ticket');
  history.replaceState(history.state,'',url);
  renderDashboard('inbox');
 }
 function paintThreadHeader(ticket){
  followupTimeline(context,ticket,refreshThread);
  const assignee=team.find(member=>member.id===ticket.assignee_id);
  const heading=thread.querySelector('#ticket-overview');
  heading.innerHTML='<span class="service-channel channel-label">'+channelBadge(ticket.account.channel,{decorative:true})+'<span>'+esc(ticket.account.label||channelName(ticket.account.channel))+'</span></span> · '+ss(ticket.status)+
   (thread.querySelector('#assignee-pick')?'':' · <bdi>'+esc(assignee?.name || (ticket.assignee_id ? sv('مسند','Assigned') : sv('غير مسند','Unassigned')))+'</bdi>');
  // P15.1: a running follow-up is visible in the conversation header; the chip opens its card in the details pane.
  const run=(ticket.followups||[]).find(r=>r.outcome==='unknown')||(ticket.followups||[]).find(r=>['active','paused'].includes(r.state));
  if(run){
   const chip=document.createElement('button');
   chip.type='button';chip.className='followup-chip';chip.id='followup-chip';
   chip.dataset.tone=run.outcome==='unknown'?'warn':run.state;
   chip.innerHTML=icon(run.outcome==='unknown'?'history':'clock')+'<span>'+esc(run.outcome==='unknown'?sv('متابعة غير محسومة','Follow-up uncertain'):
     run.state==='paused'?sv('متابعة معلّقة','Follow-up held'):sv('متابعة · ','Follow-up · ')+date(run.due_at*1000))+'</span>';
   chip.onclick=()=>{showDetails(true);const card=context.querySelector('[data-followup-timeline]');if(card){card.open=true;card.querySelector('summary').focus()}};
   heading.append(' · ',chip);
  }
  const humanOnly=ticket.social&&['x','telegram'].includes(ticket.account.channel);
  const humanLabel=sv('الرد بواسطة موظف فقط','Human replies only');
  const owner=thread.querySelector('#assignee-pick');
  if(owner){
   owner.querySelector('[data-owner-name]').textContent=assignee?.name||sv('غير مسند','Unassigned');
   owner.querySelector('[data-owner-initial]').innerHTML=assignee?esc(initials(assignee.name)):icon('user-profile');
   owner.querySelectorAll('[data-assign]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.assign===(ticket.assignee_id||'')&&!b.classList.contains('assign-me'))));
   owner.querySelector('[data-ai-state]').textContent=humanOnly?humanLabel:ticket.automation_paused==null?'':ticket.automation_paused?sv('الذكاء الاصطناعي متوقف في هذه المحادثة','AI is paused in this conversation'):sv('الذكاء الاصطناعي يعمل في هذه المحادثة','AI is active in this conversation');
  }
  const stage=thread.querySelector('#stage-pick');
  if(stage&&ticket.contact){
   const sid=ticket.contact.stage_id||'new';
   const label=stage.querySelector('[data-stage-current]');label.textContent=stageLabel(sid);
   stage.style.setProperty('--stage-n',stageIndex(sid));
   stage.querySelectorAll('[data-stage-choice]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.stageChoice===sid)));
  }
  const policy=thread.querySelector('.service-policy');
  policy.classList.toggle('expired',!ticket.reply_window_open);
  // P15.1: the strip names the window state; the full sentence is its title and, when closed, the composer notice.
  policy.title=ticket.reply_window_open?sv('نافذة الرد مفتوحة؛ يُعاد فحصها عند الإرسال.','Reply window open; checked again before dispatch.'):
   sv('نافذة الرد مغلقة؛ الرد النصي غير متاح.','Reply window closed; free-form reply unavailable.');
  policy.innerHTML=(ticket.reply_window_open?sv('نافذة الرد مفتوحة','Reply window open'):sv('نافذة الرد مغلقة','Reply window closed'))+' · '+ss(ticket.account.state);
  // P15.1: a closed reply window is said where the reply is written, with the way to reopen it.
  const windowNotice=thread.querySelector('#window-notice');
  if(windowNotice){
   const closed=!ticket.reply_window_open&&!ticket.sandbox&&!ticket.social;
   const template=windowNotice.querySelector('#window-template'), canTemplate=closed&&!thread.querySelector('#template-reply')?.hidden&&ticket.account.channel==='whatsapp';
   windowNotice.hidden=!closed;template.hidden=!canTemplate;
   if(closed)windowNotice.querySelector('span').textContent=sv('نافذة الرد مغلقة، فلا يمكن إرسال رد نصي الآن.','The reply window is closed, so a text reply cannot be sent now.')+
    (canTemplate?' '+sv('أرسل قالبًا معتمدًا لإعادة فتح المحادثة.','Send an approved template to reopen the conversation.'):'');
  }
  const automation=thread.querySelector('#ticket-automation');
  let ownerStatus=humanOnly?humanLabel:ticket.automation_paused ? sv('الأتمتة متوقفة مؤقتًا','Automation paused') : sv('الأتمتة مفعّلة','Automation enabled');
  automation.hidden=ticket.automation_paused==null;
  if(ticket.handoff){
    paintHandoff(context,ticket);
    if(!humanOnly){
      const who={human:sv('موظف مسؤول','Staff in control'),external:sv('انتظار تطبيق آخر','Another app in control'),
        workflow:sv('مسار عمل','Workflow'),assistant:sv('مساعد محلي','Local assistant'),inbox:sv('بانتظار موظف','Awaiting staff')};
      ownerStatus=who[ticket.handoff.owner]||ownerStatus;
    }
  }
  if(automation.textContent!==ownerStatus)automation.textContent=ownerStatus;
  automation.dataset.tone=humanOnly||ticket.automation_paused||ticket.handoff?.owner==='human'?'person':'auto';
 }
 function matchesCurrent(state){
  return state && state.version===current.stream_state?.version && state.messages===current.stream_state.messages;
 }
 function applySnapshot(snapshot){
  current=snapshot;
  showConnection(streamStatus.dataset.online==='true');
  paintThreadHeader(snapshot);
  sandboxStatus(snapshot);
  reconcileThreadMessages(messages,timeline(snapshot));
  markSeen(snapshot);
  thread.querySelector('#thread-feedback').replaceChildren();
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
    applySnapshot(snapshot);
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
  back.type='button';back.id='back-to-tickets';back.className='ws-icon-button thread-back';
  back.innerHTML=icon('arrow');back.setAttribute('aria-label',sv('قائمة المحادثات','Conversation list'));back.title=back.getAttribute('aria-label');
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
   main.querySelector('#service-list').scrollTop=inboxScroll;
   main.querySelector(`[data-ticket="${CSS.escape(id)}"]`)?.focus({preventScroll:true});
  };
  return back;
 }
 const more=main.querySelector('#more-tickets');
 function criteria(){
  return {q:main.querySelector('#service-search').value.trim(),status:main.querySelector('#service-state').value,
   scope:main.querySelector('[name=scope]').value,channel:main.querySelector('[name=channel]').value,
   team:main.querySelector('[name=team_filter]').value.trim(),order:main.querySelector('[name=order]').value,
   assignee:main.querySelector('[name=assignee]').value,tag:main.querySelector('[name=tag]').value.trim(),
   campaign:main.querySelector('[name=campaign_filter]').value.trim()};
 }
 const feedback=main.querySelector('#inbox-list-feedback');
 async function loadPage(append=false){
  listRead?.abort();
  listRead=new AbortController();
  const current=++request,last=data.at(-1);
  const params=new URLSearchParams({...criteria(),limit:pageSize+1});
  if(append&&last)params.set('before',last.updated_at+'|'+last.id);
  more.disabled=true;
  // Loading more appends below the rows; a new search or filter keeps the rows, dimmed, under one progress line.
  const rows=main.querySelector('#service-list');
  if(append) feedback.replaceChildren(loadingStatus());
  else{rows.setAttribute('aria-busy','true');feedback.innerHTML=`<p class="list-progress" role="status"><span class="visually-hidden">${sv('جارٍ تحديث المحادثات…','Updating conversations…')}</span></p>`}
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
  }finally{if(current===request){more.disabled=false;rows.removeAttribute('aria-busy');feedback.querySelector('.list-progress')?.remove()}}
 }
 function change(){
  inboxScroll=0;inboxFilters=criteria();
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
    team_filter:inboxFilters.team,order:inboxFilters.order,assignee:inboxFilters.assignee||'',tag:inboxFilters.tag||'',campaign_filter:inboxFilters.campaign||''})){
   const input=main.querySelector(`[name="${name}"]`);
   if(input) input.value=value;
  }
 }
 // The view (owner), state and quick-filter menus set the same filter fields that saved views use.
 const fire=(name,value)=>{const input=main.querySelector(`[name=${name}]`);input.value=value;input.dispatchEvent(new Event('change'))};
 for(const menu of main.querySelectorAll('.inbox-viewbar details, .list-more')) bindPicker(menu);
 main.querySelectorAll('[data-assignee-view]').forEach(b=>b.onclick=()=>fire('assignee',b.dataset.assigneeView));
 main.querySelectorAll('[data-state]').forEach(b=>b.onclick=()=>fire('scope',b.dataset.state));
 main.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>{
  const on=b.getAttribute('aria-checked')!=='true';
  main.querySelectorAll('[data-quick]').forEach(x=>x.setAttribute('aria-checked',String(on&&x===b)));
  fire('scope',on?b.dataset.quick:'all');
 });
 main.querySelector('#list-bulk')?.addEventListener('click',()=>main.querySelector('#inbox-bulk')?.click());
 main.querySelector('#mark-all-read').onclick=async()=>{
  const unread=data.filter(t=>t.unread_count>0).slice(0,100);
  if(!unread.length){toast(sv('لا توجد محادثات غير مقروءة.','Nothing unread.'));return}
  try{
   // Several conversations in one action is a manager action on the server; other roles mark each conversation.
   let updated=0;
   if(['admin','supervisor'].includes(me.role)) updated=(await send('/v2/inbox-actions','POST',{action:'read',tickets:unread.map(t=>({id:t.id,version:t.version})),partial:true})).updated;
   else for(const t of unread) updated+=(await send('/v2/inbox-actions','POST',{action:'read',tickets:[{id:t.id,version:t.version}]})).updated;
   toast(sv(`تم تعليم ${updated} كمقروءة`,`${updated} marked as read`));invalidateWorkspaceReadModels(['tickets'],false);loadPage()}
  catch(e){toast(serviceError(e))}
 };
 list();
 const scrollList=main.querySelector('#service-list');
 scrollList.scrollTop=inboxScroll;
 scrollList.addEventListener('scroll',()=>{if(scrollList.clientHeight)inboxScroll=scrollList.scrollTop},{passive:true});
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

function followupTimeline(context,ticket,refresh){
 let panel=context.querySelector('[data-followup-timeline]');
 const runs=ticket.followups||[],option=ticket.followup_option;
 if(!runs.length&&!option){panel?.remove();return}
 const t=sv;
 if(!panel){
   panel=document.createElement('details');panel.className='context-card';panel.dataset.followupTimeline='';panel.open=true;
   panel.innerHTML='<summary>'+t('المتابعات الذكية','Smart follow-ups')+'</summary><div></div><p role="status"></p>';
   context.querySelector('[data-card=contact]')?.after(panel);
 }
 const list=panel.querySelector('div'),feedback=panel.querySelector('p[role=status]');
 const signature=JSON.stringify([option?.id,option?.version,option?.reason,runs.map(r=>[r.id,r.fence,r.outcome,r.reason])]);
 if(list.dataset.signature===signature)return;
 const restore=list.contains(document.activeElement);
 list.dataset.signature=signature;
 list.replaceChildren();
 if(option&&option.reason!=='ALREADY_ENROLLED'){
   const add=document.createElement('button'),note=document.createElement('p'),key=crypto.randomUUID();
   add.type='button';add.className='outline';add.dataset.enroll='';
   add.disabled=!option.next_at;
   add.textContent=t('تسجيل في ','Enroll in ')+option.name+' · v'+option.version;
   note.textContent=option.next_at?t('موعد المحاكاة','Simulation due')+' · '+date(option.next_at*1000):
     ({CONSENT_REQUIRED:t('وثّق الموافقة أولًا','Record consent first'),OPT_OUT:t('ألغى العميل الاشتراك','Opted out'),
       WINDOW_CLOSED:t('انتهت نافذة الرد','Reply window closed'),HUMAN_CONTROL:t('المحادثة لدى موظف','Human control'),
       FREQUENCY_CAP:t('بلغ العميل حد المتابعات','Contact limit reached'),BUDGET_EXCEEDED:t('نفدت الحصة','Quota exhausted'),
       TEMPLATE_REQUIRED:t('يلزم قالب معتمد','Approved template required')})[option.reason]||
       t('التسجيل محظور. راجع السياسة والحساب.','Enrollment blocked. Review policy and account.');
   add.onclick=async()=>{
     if(add.disabled)return;
     add.disabled=true;
     try{
       await send('/v2/followups/'+encodeURIComponent(option.id)+'/enroll','POST',
         {ticket:ticket.id,version:option.version},{'Idempotency-Key':key});
       if(panel.isConnected)await refresh();
     }catch{
       feedback.textContent=t('لم يتأكد التسجيل. راجع الإصدار والأهلية.','Enrollment unconfirmed. Check version and eligibility.');
       add.disabled=false;
     }
   };
   list.append(note,add);
 }
 for(const row of runs){
   const action=({active:t('الموعد','Due')+' · '+date(row.due_at*1000),paused:t('معلّقة','Held'),
     stopped:t('توقفت الخطوات اللاحقة','Future steps stopped'),completed:t('اكتملت الخطوات','Steps completed'),
     expired:t('انتهت المدة','Expired')})[row.state];
   const result=({dispatching:t('قيد الإرسال. قد تصل الرسالة.','In flight. May still arrive.'),
     unknown:t('النتيجة غير محسومة. طابق السجل.','Uncertain. Reconcile the outcome.'),
     accepted:t('قُبلت ولم يتأكد التسليم','Accepted, delivery unconfirmed'),delivered:t('تم التسليم','Delivered'),
     read:t('مقروءة','Read'),dead:t('راجع الرفض في الأتمتة','Review rejection in Automation'),
     failed:t('فشل التسليم','Delivery failed'),blocked:t('لم تُرسل','Not sent')})[row.outcome];
   const reason=row.reason==='REPLIED'?t('رد العميل','Customer replied'):'';
   const item=document.createElement('section');
   item.innerHTML='<p>'+icon(row.outcome==='unknown'?'history':row.state==='completed'?'check':'clock')+
     ' <bdi>'+esc(row.name)+'</bdi></p><p class="micro">'+esc([action,result,reason].filter(Boolean).join(' · '))+'</p>';
   if(['active','paused'].includes(row.state)){
     const controls=document.createElement('div');controls.className='v3-actions';
     const actions=row.state==='active'?['pause','stop']:row.outcome?['stop']:['resume','stop'];
     for(const key of actions){
       const button=document.createElement('button');
       button.type='button';button.className='link-button';button.dataset.runAction=key;
       button.textContent=({pause:t('تعليق','Pause'),stop:t('إيقاف','Stop'),resume:t('تحقق واستأنف','Recheck and resume')})[key];
       button.onclick=async()=>{
         if(panel.getAttribute('aria-busy')==='true')return;
         panel.setAttribute('aria-busy','true');
         try{
           await send('/v2/followups/runs/'+encodeURIComponent(row.id)+'/'+key,'POST',{revision:row.fence});
           if(!panel.isConnected)return;
           feedback.textContent=key==='stop'?t('لا يسترجع الإيقاف الرسائل المقبولة.','Stopping cannot recall accepted messages.'):t('حُدّثت الحالة.','State updated.');
           await refresh();
         }catch{feedback.textContent=t('تحقق من الحالة والموافقة.','Check the latest status and consent.')}
         finally{panel.removeAttribute('aria-busy')}
       };
       controls.append(button);
     }
     item.append(controls);
   }
   list.append(item);
 }
 if(restore)panel.querySelector('summary').focus({preventScroll:true});
}
