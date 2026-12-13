'use strict';
async function workspaceSetup(main){
 const [state,account]=await Promise.all([api('/v2/workspace-setup'),api(onboardingDraftPath)]);
 const steps=[
  ['channel','channels',sv('القناة','Channel'),sv('اربط أول قناة تواصل','Connect your first channel'),sv('اختر واتساب أو إنستغرام أو ماسنجر، ثم راجع جاهزية الحساب.','Select WhatsApp, Instagram or Messenger and review account readiness.')],
  ['team','settings?section=members',sv('الفريق','Team'),sv('أضف أول عضو في الفريق','Add your first teammate'),sv('حدّد دور العضو والصلاحيات التي يحتاجها.','Choose the member’s role and access.')],
  ['stages','settings?section=stages',sv('المراحل','Stages'),sv('خصّص مراحل جهات الاتصال','Customize contact stages'),sv('أضف مرحلة تعبّر عن مسار العميل في مؤسستك.','Create a stage that reflects your customer journey.')],
  ['conversation','inbox',sv('المحادثة','Conversation'),sv('استقبل أول محادثة','Receive a conversation'),sv('تظهر المحادثة عند استقبال حدث من قناة مهيّأة.','Conversations appear when a configured channel receives an event.')],
  ['agent','agents',sv('الوكيل الذكي','AI agent'),sv('جهّز أول وكيل وانشره','Set up and publish an agent'),sv('راجع صلاحيات الوكيل واختبره قبل النشر.','Review the agent’s permissions and test it before publishing.')],
  ['knowledge','agents',sv('المعرفة','Knowledge'),sv('اعتمد أول مصدر معرفة','Approve your first knowledge source'),sv('راجع المحتوى ثم اعتمده في مكتبة المعرفة.','Review the content and approve it in the knowledge library.')],
  ['workflow','workflows',sv('الأتمتة','Automation'),sv('انشر مسار أتمتة','Publish an automation flow'),sv('راجع قواعد المسار ونتيجة اختباره قبل النشر.','Review your flow rules and test result before publishing.')]
 ];
 const goals={
   support:['channel','team','conversation'], crm:['stages','team'],
   ai:['knowledge','agent'], automation:['workflow','channel']
 };
 // R12 S: tasks grouped by area. Only the seven real tasks of /v2/workspace-setup appear, each once.
 const groups=[
  ['channels',sv('القنوات والمحادثات','Channels and conversations'),['channel','conversation']],
  ['team',sv('الفريق والعملاء','Team and customers'),['team','stages']],
  ['automation',sv('الذكاء الاصطناعي والأتمتة','AI and automation'),['agent','knowledge','workflow']]
 ];
 const n=new Intl.NumberFormat(LANG==='en'?'en':'ar-SA-u-nu-latn');   // Latin digits in Arabic, as elsewhere in the workspace
 main.innerHTML='<div class="setup-hub">'+heading(sv('قائمة الإعداد','Setup'),sv('أكمل تهيئة مساحة العمل خطوة بخطوة.','Finish setting up your workspace step by step.'))+
  '<div class="setup-top"><section class="setup-overview" aria-labelledby="setup-overview-title"></section>'+
  '<section class="setup-profile" aria-labelledby="setup-profile-title"><h2 id="setup-profile-title" class="setup-section-title">'+icon('user-profile')+sv('ملف الإعداد','Setup profile')+'</h2><div id="onboarding-wizard"></div></section></div>'+
  '<section class="setup-checklist" aria-labelledby="checklist-title"><h2 id="checklist-title" class="visually-hidden">'+sv('مهام الإعداد','Setup tasks')+'</h2><div class="setup-groups"></div></section></div>';
 const overview=main.querySelector('.setup-overview'),checklist=main.querySelector('.setup-groups'),wizard=main.querySelector('#onboarding-wizard');
 function renderChecklist(draft) {
   const priorities=[...new Set((draft.goals||[]).flatMap(key=>goals[key]||[]))];
   const ordered=[...priorities.map(key=>steps.find(step=>step[0]===key)),...steps.filter(([key])=>!priorities.includes(key))];
   const nextStep=ordered.find(([key])=>!state[key]),next=nextStep?.[0];
   const done=steps.filter(([key])=>state[key]).length,total=steps.length,percent=Math.round(done/total*100);
   const profileStep=Math.min(Number(draft.step)||0,onboardingStages.length),profileDone=profileStep>=onboardingStages.length;
   // Progress overview: task count and percent from one dataset; the setup profile is a separate dimension.
   overview.innerHTML='<h2 id="setup-overview-title" class="setup-section-title">'+icon('setup-checklist')+sv('نظرة عامة على الإعداد','Setup overview')+'</h2>'+
    '<div class="setup-meter"><strong><bdi>'+n.format(percent)+'%</bdi></strong><span id="setup-count">'+sv(n.format(done)+' من '+n.format(total)+' مهام مكتملة',n.format(done)+' of '+n.format(total)+' tasks complete')+'</span></div>'+
    '<progress class="setup-progress" max="'+total+'" value="'+done+'" aria-labelledby="setup-overview-title setup-count"></progress>'+
    '<p class="setup-profile-state" data-profile="'+(profileDone?'done':'open')+'">'+icon(profileDone?'check':'note')+
     (profileDone?sv('ملف الإعداد مكتمل','Setup profile complete'):sv('ملف الإعداد: الخطوة '+n.format(profileStep+1)+' من '+n.format(onboardingStages.length),'Setup profile: step '+n.format(profileStep+1)+' of '+n.format(onboardingStages.length)))+'</p>'+
    (nextStep?'<div class="setup-next"><small>'+sv('المهمة التالية المقترحة','Recommended next task')+'</small><strong>'+nextStep[3]+'</strong><p>'+nextStep[4]+'</p>'+
      '<div class="setup-next-actions"><a class="button" id="setup-continue" href="/app/'+nextStep[1]+'">'+sv('متابعة الإعداد','Continue setup')+'</a>'+
      (profileDone?'':'<button type="button" class="outline" id="setup-resume">'+sv('متابعة ملف الإعداد','Resume setup profile')+'</button>')+'</div></div>'
     :'<div class="setup-next setup-all-done" role="status"><strong>'+icon('check')+sv('اكتملت كل مهام الإعداد','All setup tasks are complete')+'</strong><p>'+sv('يمكنك مراجعة الإعدادات في أي وقت.','You can review your settings at any time.')+'</p>'+
      '<div class="setup-next-actions"><a class="button outline" id="setup-review" href="/app/settings">'+sv('مراجعة الإعدادات','Review settings')+'</a></div></div>');
   overview.querySelector('#setup-resume')?.addEventListener('click',()=>{wizard.scrollIntoView({block:'nearest'});(wizard.querySelector(':is(input,select,textarea,button):enabled:not([type=hidden],.v3-native,[hidden])')||wizard).focus()});
   // Task cards by group: unfinished first in the recommended order, completed ones quieter at the end of their group.
   const rank=key=>ordered.findIndex(step=>step[0]===key)+(state[key]?100:0);
   checklist.innerHTML=groups.map(([id,title,keys])=>{
     const items=keys.map(key=>steps.find(step=>step[0]===key)).sort((a,b)=>rank(a[0])-rank(b[0]));
     const finished=items.filter(([key])=>state[key]).length;
     return '<section class="setup-group" data-group="'+id+'" aria-labelledby="setup-group-'+id+'"><h3 id="setup-group-'+id+'">'+esc(title)+' <span class="setup-group-count"><bdi>'+n.format(finished)+' / '+n.format(items.length)+'</bdi></span></h3><div class="setup-cards">'+
      items.map(([key,route,label,title,desc])=>{
        const status=state[key]?'done':key===next?'next':'pending';
        const chip=status==='done'?sv('مكتملة','Complete'):status==='next'?sv('التالية','Next'):sv('لم تبدأ','Not started');
        const action=status==='done'?sv('مراجعة','Review'):status==='next'?sv('متابعة','Continue'):sv('فتح','Open');
        return '<article class="setup-task" data-task="'+key+'" data-status="'+status+'"><span class="setup-task-icon">'+icon(state[key]?'check':workspaceIcons[route.split('?')[0]])+'</span>'+
         '<div class="setup-task-body"><div class="setup-task-head"><strong>'+title+'</strong><span class="setup-chip" data-status="'+status+'">'+chip+'</span></div><p>'+desc+'</p>'+
         '<a class="setup-task-action" href="/app/'+route+'" aria-label="'+esc(action+' '+label+': '+title)+'">'+action+' '+label+'</a></div></article>';
      }).join('')+'</div></section>';
   }).join('');
 }
 renderChecklist(account.draft);
 mountOnboarding(wizard,account,renderChecklist);
}

async function lifecycleReport(main){
 const data=await api('/v2/lifecycle-report');
 const stages=[['new',sv('جديد','New')],['interested',sv('مهتم','Interested')],['payment',sv('بانتظار الدفع','Awaiting payment')],['customer',sv('عميل','Customer')],['uninterested',sv('غير مهتم','Not interested')],...data.stages.map(s=>[s.id,s.name])],labels=new Map(stages);
 const counts=new Map(data.distribution.map(s=>[s.stage,Number(s.total)])),total=[...counts.values()].reduce((a,b)=>a+b,0);
 main.innerHTML=heading(sv('دورة حياة جهة الاتصال','Contact lifecycle'),sv('التوزيع الحالي لجهات الاتصال وآخر تغييرات المراحل','Current contact distribution and latest stage changes'))+
 '<div class="stage-report">'+stages.map(([id,name])=>'<article class="catalog-card"><small>'+esc(name)+'</small><strong>'+ (counts.get(id)||0)+'</strong><progress aria-label="'+esc(name)+'" max="'+(total||1)+'" value="'+(counts.get(id)||0)+'"></progress></article>').join('')+'</div><h2>'+sv('آخر تغييرات المراحل','Latest stage changes')+'</h2>'+
 (data.changes.length?table([sv('العميل','Customer'),sv('المرحلة','Stage'),sv('التاريخ','Date')],data.changes.map(c=>'<tr><td>'+(c.has_image?'<img class="campaign-thumb" loading="lazy" alt="" src="/api/v2/campaigns/'+esc(c.id)+'/image">':'')+esc(c.name)+'</td><td>'+esc(labels.get(c.stage)||c.stage)+'</td><td>'+esc(date(c.changed_at))+'</td></tr>')):empty(sv('لم تُسجّل تغييرات في المراحل بعد','No stage changes recorded yet')));
}
async function campaignDirectory(main){
 const data=await api('/v2/campaigns');
 const states=[['draft',aw('draft')],['planned',sv('مخططة','Planned')],['paused',aw('paused')]],names=new Map(states);
 const channels=[['whatsapp','WhatsApp'],['instagram','Instagram'],['messenger','Messenger']];
 const metrics=[['queued',sv('في الانتظار','Queued')],['accepted',sv('مقبولة','Accepted')],['sent',sv('مرسلة','Sent')],['delivered',sv('مسلّمة','Delivered')],['read',sv('مقروءة','Read')],['failed',sv('فشلت','Failed')]];
 main.innerHTML='<div class="campaigns-page">'+heading(sv('الحملات','Campaigns')+' <span class="flows-count">'+data.items.length+'</span>',
  sv('خطط الحملات ورسائل المحادثات المنسوبة إليها','Campaign plans and their attributed conversation messages'),
  studioButton('new-campaign',sv('حملة جديدة','New campaign'),false,'plus'))+
  '<section class="card campaign-funnel-card"><header class="campaign-funnel-head"><h2>'+sv('حالات الرسائل المنسوبة إلى الخطط المعروضة','Message statuses for the listed plans')+'</h2><small>'+sv('تتبع الفلاتر أدناه','Follows the filters below')+'</small></header>'+
  '<div id="campaign-metrics" class="campaign-funnel"></div></section>'+
  filterBar(sv('فلاتر الحملات','Campaign filters'),searchField('campaign-search',sv('بحث الحملات','Search campaigns'))+
   select('state',sv('حالة الخطة','Plan status'),[['',sv('الكل','All')],...states])+
   select('campaign-channel',sv('القناة','Channel'),[['',sv('كل القنوات','All channels')],...channels]),'list-toolbar')+
  '<section id="campaign-list"></section></div>';
 function edit(c){
  let picture=null;
  const current=c?.has_image?'/api/v2/campaigns/'+encodeURIComponent(c.id)+'/image':'';

  modal(c?sv('تعديل خطة الحملة','Edit campaign plan'):sv('خطة حملة جديدة','New campaign plan'),
    (c?'<p class="full">'+esc(c.name)+' · '+esc(c.channel)+'</p>':field('name',sv('اسم الحملة','Campaign name'))+select('channel',sv('القناة','Channel'),channels))+
    select('segment_id',sv('الشريحة المستهدفة','Target segment'),[['',sv('كل العملاء','All contacts')],...data.segments.map(x=>[x.id,x.name])],c?.segment_id||'')+
    area('body',sv('نص الرسالة المقترح','Planned message'),c?.body||'',false)+
    '<fieldset class="full campaign-picture"><legend>'+sv('صورة الحملة','Campaign image')+'</legend><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="'+sv('اختيار صورة','Choose image')+'"><img alt="'+sv('معاينة الصورة','Image preview')+'" '+(current?'src="'+current+'"':'hidden')+'><button type="button" class="light small" id="remove-picture" '+(current?'':'hidden')+'>'+sv('إزالة الصورة','Remove image')+'</button><small>JPG · PNG · WebP</small></fieldset>'+

    field('planned_at',sv('الموعد المخطط','Planned time'),'datetime-local',c?.planned_at?orgWall(c.planned_at):'',false)+
    select('state',sv('حالة الخطة','Plan status'),states,c?.state||'draft')+'<p class="full">'+sv('يُحفظ الموعد في خطة الحملة. الإطلاق الفعلي عبر زر «إطلاق» بقوالب واتساب المعتمدة.','The date is saved to the campaign plan. Sending starts from Launch, with approved WhatsApp templates.')+'</p>',
    async d=>send('/v2/campaigns'+(c?'/'+c.id:''),c?'PUT':'POST',{...d,image:picture,name:c?.name||d.name,channel:c?.channel||d.channel,planned_at:d.planned_at?new Date(wallInstant(d.planned_at)).toISOString():'',revision:c?.revision||0}));
  const file=dialog.querySelector('[type=file]'), preview=dialog.querySelector('.campaign-picture img'), remove=dialog.querySelector('#remove-picture');
  let generation=0;
  remove.onclick=()=>{generation++;picture='';preview.hidden=true;preview.removeAttribute('src');file.value='';remove.hidden=true;dialog.querySelector('[type=submit]').disabled=false};
  file.onchange=async()=>{
   const selected=file.files[0];if(!selected)return;
   const turn=++generation,save=dialog.querySelector('[type=submit]');save.disabled=true;
   try{
    if(selected.size>12*1024*1024||!['image/jpeg','image/png','image/webp'].includes(selected.type))throw Error();
    const bitmap=await createImageBitmap(selected),ratio=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const context=canvas.getContext('2d');context.fillStyle='white';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
    const url=canvas.toDataURL('image/jpeg',.77);
    if(url.length>1400000)throw Error();
    if(turn===generation){picture=url.split(',')[1];preview.src=url;preview.hidden=false;remove.hidden=false;dialog.querySelector('.error').textContent=''}
   }catch{if(turn===generation){file.value='';dialog.querySelector('.error').textContent=sv('تعذرت قراءة الصورة. اختر صورة JPG أو PNG أو WebP حتى 12 ميغابايت.','Choose a readable JPG, PNG or WebP up to 12 MB.')}}
   finally{if(turn===generation)save.disabled=false}
  };

 }
 main.querySelector('#new-campaign').onclick=()=>edit(null);
 function draw(){
  const q=main.querySelector('#campaign-search').value.trim().toLowerCase(),state=main.querySelector('[name=state]').value;
  const channel=main.querySelector('[name=campaign-channel]').value;
  const items=data.items.filter(c=>c.name.toLowerCase().includes(q)&&(!state||state===c.state)&&(!channel||channel===c.channel));
  const list=main.querySelector('#campaign-list');
  const campaignNames=new Set(items.map(c=>c.name));
  const totals={};
  for(const item of data.metrics){
   if(campaignNames.has(item.campaign))totals[item.status]=(totals[item.status]||0)+Number(item.total);
  }
  const peak=Math.max(1,...metrics.map(([key])=>totals[key]||0));
  main.querySelector('#campaign-metrics').innerHTML=Object.keys(totals).length?metrics.map(([key,label])=>
   `<div data-metric="${key}"><span>${label}</span><strong>${totals[key]||0}</strong><i data-share="${Math.round((totals[key]||0)/peak*100)}"></i></div>`).join(''):
   '<p class="campaign-funnel-empty">'+sv('لا توجد رسائل منسوبة إلى الخطط المعروضة','No messages attributed to the listed plans')+'</p>';
  main.querySelectorAll('#campaign-metrics [data-share]').forEach(bar=>bar.style.inlineSize=bar.dataset.share+'%');
  list.innerHTML=!items.length?'':table([sv('الحملة','Campaign'),sv('القناة','Channel'),sv('الشريحة','Segment'),sv('الموعد المخطط','Planned time'),sv('حالة الخطة','Plan status'),sv('الإرسال','Delivery'),''],items.map(c=>'<tr><td>'+(c.has_image?'<img class="campaign-thumb" loading="lazy" alt="" src="/api/v2/campaigns/'+esc(c.id)+'/image">':'')+'<bdi>'+esc(c.name)+'</bdi></td><td><span class="channel-pill" data-channel="'+esc(c.channel)+'">'+channelBadge(c.channel,{decorative:true})+esc((channels.find(x=>x[0]===c.channel)||[0,c.channel])[1])+'</span></td><td><bdi>'+esc(c.segment||sv('كل العملاء','All contacts'))+'</bdi></td><td>'+esc(c.planned_at?orgWall(c.planned_at).replace('T',' '):'—')+'</td><td><span class="flow-pill" data-active="'+(c.state==='planned'?1:0)+'">'+names.get(c.state)+'</span></td><td>'+campaignRunNames()[c.run_state||'draft']+'</td><td>'+
   ((c.run_state||'draft')==='draft'?'<button class="light" data-campaign="'+esc(c.id)+'">'+sv('تعديل','Edit')+'</button>'+(c.channel==='whatsapp'?' <button class="light" data-launch="'+esc(c.id)+'">'+sv('إطلاق','Launch')+'</button>':''):'<button class="light" data-report="'+esc(c.id)+'">'+sv('التقرير','Report')+'</button>')+'</td></tr>'));
  if(!items.length)list.insertAdjacentHTML('beforeend',empty(data.items.length?sv('لا توجد نتائج','No matching campaigns'):sv('لا توجد حملات بعد','No campaigns yet'),undefined,data.items.length?'search':'campaigns'));
  list.querySelectorAll('[data-campaign]').forEach(b=>b.onclick=()=>edit(items.find(c=>c.id===b.dataset.campaign)));
  list.querySelectorAll('[data-launch]').forEach(b=>b.onclick=studioActions(list,()=>campaignLaunch(items.find(c=>c.id===b.dataset.launch))));
  list.querySelectorAll('[data-report]').forEach(b=>b.onclick=studioActions(list,()=>campaignReport(main,b.dataset.report)));
 }
 main.querySelector('#campaign-search').oninput=draw;main.querySelector('[name=state]').onchange=draw;main.querySelector('[name=campaign-channel]').onchange=draw;draw();
}

// CA-02..CA-06: launch a WhatsApp campaign with approved templates, then follow it from durable recipient rows.
const campaignRunNames=()=>({draft:aw('draft'),scheduled:sv('مجدولة','Scheduled'),processing:sv('قيد الإرسال','Sending'),completed:sv('اكتملت','Completed'),partial:sv('اكتملت جزئيًا','Partly completed'),failed:sv('فشلت','Failed'),cancelled:sv('أُلغيت','Cancelled')});
const campaignRecipientNames=()=>({pending:sv('بانتظار الإرسال','Waiting to send'),sent:sv('أُرسلت','Handed to channel'),skipped:sv('مستبعد','Skipped'),failed:sv('فشل','Failed'),cancelled:sv('أُلغي','Cancelled'),replied:sv('ردّ فتوقفت السلسلة','Replied, sequence stopped')});
const campaignReasons=()=>({no_marketing_consent:sv('لا توجد موافقة تسويقية','No marketing consent'),contact_blocked:sv('جهة اتصال محظورة','Contact blocked'),no_channel_identity:sv('لم يراسل هذه القناة من قبل','Not reachable on this channel'),template_consent_required:sv('لا توجد موافقة على رسائل القوالب','No template-message consent'),contact_deleted:sv('حُذفت جهة الاتصال','Contact deleted'),customer_replied:sv('ردّ العميل','Customer replied'),campaign_cancelled:sv('أُلغيت الحملة','Campaign cancelled'),sending_paused:sv('الإرسال متوقف في الإعدادات','Sending is paused in settings'),monthly_message_quota_exceeded:sv('تم بلوغ حد الرسائل الشهري','Monthly message limit reached'),approved_recent_template_required:sv('القالب لم يعد معتمدًا','Template no longer approved'),channel_credentials_missing:sv('بيانات اتصال القناة غير مكتملة','Channel credentials are missing'),channel_requires_connection_check:sv('القناة تحتاج إلى فحص الاتصال','The channel needs a connection check'),token_expired_reauthorize:sv('انتهت صلاحية ربط القناة','Channel authorization expired')});
async function campaignLaunch(c){
 await loadChunk('template-engine');
 const accounts=(await api('/v2/accounts')).accounts.filter(a=>a.channel==='whatsapp'&&a.state==='verified');
 if(!accounts.length){toast(sv('اربط رقم واتساب موثّقًا أولًا.','Connect a verified WhatsApp number first.'));return}
 if(!c.segment_id){toast(sv('اختر شريحة للحملة قبل الإطلاق.','Choose a segment for this campaign before launching.'));return}
 let templates=[];
 const stepFields=(n,list)=>select('template'+n,n?sv('قالب التذكير (اختياري)','Reminder template (optional)'):sv('القالب المعتمد','Approved template'),[...(n?[['',sv('بدون تذكير','No reminder')]]:[]),...list.map(t=>[t.name+'|'+t.language,t.name+' · '+t.language])])+'<div class="full" data-params="'+n+'"></div>';
 openFormDialog(dialog,sv('إطلاق الحملة','Launch campaign')+' · '+c.name,
  select('account_id',sv('رقم واتساب','WhatsApp number'),accounts.map(a=>[a.id,a.label||a.id]))+'<div class="full" id="campaign-steps"></div>'+
  field('delay_hours',sv('التذكير بعد (ساعات)','Send the reminder after (hours)'),'number','24',false)+
  select('stop_on_reply',sv('إيقاف التذكير عند رد العميل','Stop the reminder when the customer replies'),[['1',sv('نعم','Yes')],['0',sv('لا','No')]],'1')+
  field('launch_at',sv('موعد الإرسال (اتركه فارغًا للإرسال الآن)','Send time (leave empty to send now)'),'datetime-local','',false)+
  '<p class="full">'+sv('تُثبَّت قائمة المستلمين عند التأكيد. يُستبعد من لا يملك موافقة أو حظرته أو لم يراسل هذا الرقم، ويُعاد التحقق قبل كل رسالة. لا تُعرض تكلفة تقديرية لأن أسعار Meta تُحتسب لدى Meta.','Recipients are fixed when you confirm. Contacts without consent, blocked contacts and contacts who never messaged this number are skipped, and every message is checked again before it is sent. No cost estimate is shown: Meta prices are charged by Meta.')+'</p>'+
  '<p class="full"><small>'+sv('المتغيرات المتاحة: {{contact.name}} و {{contact.phone}}','Available variables: {{contact.name}} and {{contact.phone}}')+'</small></p>',
  async(d,f)=>{
   // P10.8: values go out positionally or by name, as the template is written (template-engine.js).
   const step=n=>{const v=d['template'+n];if(!v)return null;const [template,language]=v.split('|');const inputs=[...f.querySelectorAll('[data-params="'+n+'"] [data-var]')];
    const named=inputs.some(i=>!/^\d+$/.test(i.dataset.index));
    return {template,language,parameters:named?Object.fromEntries(inputs.map(i=>[i.dataset.index,i.value])):inputs.map(i=>i.value),delay_seconds:n?Math.round(Number(d.delay_hours||0)*3600):0}};
   const steps=[step(0),step(1)].filter(Boolean);
   if(!await askConfirm(sv('إطلاق الحملة لجهات الاتصال المؤهلة في الشريحة؟ لا يمكن تعديلها بعد الإطلاق.','Launch to the eligible contacts of the segment? The campaign cannot be edited afterwards.')))return;
   const r=await send('/v2/campaigns/'+c.id+'/launch','POST',{revision:c.revision,account_id:d.account_id,steps,stop_on_reply:d.stop_on_reply==='1',launch_at:d.launch_at?Math.floor(wallInstant(d.launch_at)/1000):0}).catch(e=>{throw Error(serviceError(e))});
   dialog.close();toast(sv('أُطلقت الحملة إلى ','Launched to ')+r.eligible+sv(' مستلم',' recipients'));await renderDashboard(currentView);
  });
 const box=dialog.querySelector('#campaign-steps');
 const params=n=>{const t=templates.find(x=>x.name+'|'+x.language===dialog.querySelector('[name=template'+n+']')?.value),holder=dialog.querySelector('[data-params="'+n+'"]');
  if(!t){holder.innerHTML='';return}
  // The shared preview and variable rules; {{contact.*}} values are filled per recipient by the server.
  const m=normalizeTemplate(t),body=m.variables.filter(v=>v.section==='body'),other=m.variables.filter(v=>v.section!=='body');
  const initial=(v,i)=>v.index==='customer_phone'?'{{contact.phone}}':v.index==='customer_name'||i===0?'{{contact.name}}':'';
  const sample={'{{contact.name}}':sv('سارة','Sarah'),'{{contact.phone}}':'+966500000000'};
  holder.innerHTML='<div class="campaign-template"><div class="campaign-values">'+body.map((v,i)=>'<label class="field">'+variableLabel(v)+'<input required dir="auto" maxlength="1000" data-var="'+esc(v.key)+'" data-index="'+esc(v.index)+'" value="'+initial(v,i)+'"></label>').join('')
   +(other.length?'<p class="callout">'+sv('يحتاج هذا القالب قيمًا للعنوان أو الرابط لكل رسالة، ولا تملؤها الحملات. اختر قالبًا آخر.','This template needs header or link values for each message, which campaigns cannot fill. Choose another template.')+'</p>':'')
   +'</div><div class="tpl-phone" aria-label="'+sv('معاينة بقيم مثال','Preview with example values')+'"></div></div>';
  const paint=()=>{const values={};holder.querySelectorAll('[data-var]').forEach(i=>values[i.dataset.var]=i.value.replace(/\{\{contact\.(name|phone)\}\}/g,x=>sample[x]));holder.querySelector('.tpl-phone').innerHTML=templatePreview(m,values)};
  holder.oninput=paint;paint()};
 const load=async()=>{
  templates=await api('/v2/campaign-templates?account_id='+encodeURIComponent(dialog.querySelector('[name=account_id]').value));
  box.innerHTML=templates.length?stepFields(0,templates)+stepFields(1,templates):'<p class="callout">'+sv('لا توجد قوالب معتمدة لهذا الرقم. زامن القوالب من إعدادات القناة.','This number has no approved templates. Sync templates from the channel settings.')+'</p>';
  [0,1].forEach(n=>{const el=dialog.querySelector('[name=template'+n+']');if(el){el.onchange=()=>params(n);params(n)}});
  dialog.querySelector('[type=submit]').disabled=!templates.length;
 };
 dialog.querySelector('[name=account_id]').onchange=()=>load().catch(e=>toast(e.message));
 await load();
}
async function campaignReport(main,ident){
 const r=await api('/v2/campaigns/'+ident+'/report'),runs=campaignRunNames(),states=campaignRecipientNames(),reasons=campaignReasons();
 const deliveries={queued:sv('في الانتظار','Queued'),sending:sv('قيد الإرسال','Sending'),sent:sv('مرسلة','Sent'),delivered:sv('مسلّمة','Delivered'),read:sv('مقروءة','Read'),failed:sv('فشلت','Failed'),blocked:sv('مُنعت','Blocked'),unknown:sv('غير مؤكدة','Unconfirmed')};
 const kpi=(map,names)=>Object.keys(map).length?Object.entries(map).map(([k,n])=>'<div><strong>'+n+'</strong><span>'+esc(names[k]||k)+'</span></div>').join(''):'<p>'+sv('لا توجد بيانات بعد','No data yet')+'</p>';
 const retryable=x=>(x.state==='failed'&&r.retryable.includes(x.reason))||(['failed','blocked','unknown'].includes(x.delivery)&&r.retryable.includes(x.error));
 main.innerHTML=heading(esc(r.name),esc(runs[r.run_state]||r.run_state),studioButton('campaign-back',sv('الحملات','Campaigns'))+(['scheduled','processing'].includes(r.run_state)?' '+studioButton('campaign-cancel',sv('إيقاف الإرسال المتبقي','Stop remaining sends')):''))+
  '<section class="card"><h2 tabindex="-1" id="campaign-report-title">'+sv('المستلمون','Recipients')+' · '+r.total+'</h2><div class="service-kpis">'+kpi(r.states,states)+'</div></section>'+
  '<section class="card"><h2>'+sv('حالة الرسائل لدى القناة','Channel delivery status')+'</h2><div class="service-kpis">'+kpi(r.delivery,deliveries)+'</div><p class="small-text">'+sv('التسليم والقراءة تُحتسب فقط عند وصول إيصال من القناة.','Delivered and read count only when the channel sends a receipt.')+'</p></section>'+
  (Object.keys(r.reasons).length?'<section class="card"><h2>'+sv('أسباب الاستبعاد والفشل','Skip and failure reasons')+'</h2>'+table([sv('السبب','Reason'),sv('العدد','Count')],Object.entries(r.reasons).map(([k,n])=>'<tr><td>'+esc(reasons[k]||k)+'</td><td>'+n+'</td></tr>'))+'</section>':'')+
  '<section class="card"><h2>'+sv('آخر المستلمين','Latest recipients')+'</h2>'+table([sv('الاسم','Name'),sv('الحالة','Status'),sv('القناة','Channel status'),sv('الخطوة','Step'),''],r.recipients.map(x=>'<tr><td dir="auto">'+esc(x.name||'—')+'</td><td>'+esc(states[x.state]||x.state)+(x.reason?' · '+esc(reasons[x.reason]||x.reason):'')+'</td><td>'+esc(deliveries[x.delivery]||x.delivery||'—')+(x.error?' · <bdi dir="ltr">'+esc(x.error)+'</bdi>':'')+'</td><td>'+(x.step+1)+'</td><td>'+(retryable(x)?'<button class="light" data-retry="'+esc(x.id)+'">'+sv('إعادة المحاولة','Retry')+'</button>':'')+'</td></tr>'))+'</section>';
 main.querySelector('#campaign-report-title').focus();
 main.querySelector('#campaign-back').onclick=()=>renderDashboard(currentView);
 const stop=main.querySelector('#campaign-cancel');
 if(stop)stop.onclick=studioActions(main,async()=>{if(!await askConfirm(sv('إيقاف الرسائل التي لم تُرسل بعد؟ الرسائل المرسلة لا تُسترجع.','Stop messages not sent yet? Messages already sent cannot be recalled.')))return;const x=await send('/v2/campaigns/'+ident+'/cancel','POST',{});toast(sv('أُوقف ','Stopped ')+x.cancelled);await campaignReport(main,ident)});
 main.querySelectorAll('[data-retry]').forEach(b=>b.onclick=studioActions(main,async()=>{await send('/v2/campaign-recipients/'+b.dataset.retry+'/retry','POST',{});toast(sv('ستُعاد المحاولة','Retry queued'));await campaignReport(main,ident)}));
}
