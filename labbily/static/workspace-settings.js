'use strict';
const settingsGroups=[
 [sv('حسابي','My account'),'user-profile',[
  ['account',sv('الملف الشخصي والتفضيلات','Profile and preferences'),sv('بياناتك وتوفرك وتقويم Google والإشعارات وكلمة المرور','Your details, availability, Google Calendar, notifications and password'),'account']]],
 [sv('المؤسسة','Organization'),'team',[
  ['organization',sv('عام','General'),sv('اسم المؤسسة والمنطقة الزمنية','Organization name and time zone')],
  ['members',sv('الأعضاء','Members'),sv('الحسابات والأدوار وحالة الوصول','Accounts, roles and access')],
  ['teams',sv('الفرق','Teams'),sv('توزيع أعضاء المؤسسة على فرق العمل','Organize colleagues into teams')],
  ['access',sv('الوصول إلى القنوات','Channel access'),sv('القنوات التي يراها كل عضو أو فريق','Which members and teams can use each channel')],
  ['hours',sv('ساعات العمل','Business hours'),sv('أيام الدوام ومواعيد الاستجابة بتوقيت المؤسسة','Working days and hours in the organization’s timezone')],
  ['privacy',sv('الخصوصية وحذف البيانات','Privacy and deletion'),sv('تصدير البيانات وطلبات الحذف','Data export and deletion requests'),'privacy'],
  ['audit',sv('سجل التدقيق','Audit log'),sv('من غيّر ماذا ومتى في مساحة العمل','Who changed what, and when'),'audit']]],
 [sv('جهات الاتصال','Contacts'),'contacts',[
  ['stages',sv('مراحل جهات الاتصال','Contact stages'),sv('مراحل المسار المعروضة في لوحة العملاء','Stages used by the contact board')],
  ['fields',sv('حقول العملاء المخصصة','Custom contact fields'),sv('الخصائص التي تظهر في ملف العميل','Properties shown on each contact profile')],
  ['tags',sv('الوسوم','Tags'),sv('قائمة الوسوم الموحدة وألوانها','Shared tag list and colors')],
  ['lead-forms',sv('نماذج العملاء المحتملين','Lead forms'),sv('استقبل العملاء من نماذج موقعك وZapier وMake دون تكرار','Receive leads from your site forms, Zapier and Make without duplicates')]]],
 [sv('صندوق الوارد','Inbox'),'messages',[
  ['replies',sv('الردود السريعة','Quick replies'),sv('رسائل محفوظة متاحة لموظفي المحادثات','Saved messages for the conversation composer')],
  ['notifications',sv('إعدادات الإشعارات','Notifications'),sv('تنبيهات الإشارة إليك في ملاحظات الفريق','Mentions in internal notes')]]],
 [sv('مدير واتساب','WhatsApp manager'),'integrations',[
  ['templates',sv('قوالب واتساب','WhatsApp templates'),sv('المسودات والقوالب المتزامنة مع Meta','Local drafts and templates synchronized from Meta')],
  ['library',sv('مكتبة القوالب','Template library'),sv('نماذج رسائل قابلة للتخصيص حسب النشاط','Industry-specific message starters')],
  ['wa-widget',sv('زر واتساب للموقع','Website WhatsApp button'),sv('زر عائم يجمع رقم الزائر ثم يفتح واتساب','A floating button that collects the visitor number, then opens WhatsApp')]]],
 [sv('الاشتراك والتكاليف','Subscription and costs'),'analytics',[
  ['billing',sv('الخطة والاستهلاك','Plan and usage'),sv('حدود الخطة والاستهلاك الحالي','Plan limits and current usage'),'billing'],
  ['costs',sv('استهلاك رسائل Meta','Meta messaging costs'),sv('حجم الرسائل وتكلفتها من حساب واتساب للأعمال','Volume and costs from the WhatsApp business account')],
  ['ai-costs',sv('تكلفة الذكاء الاصطناعي','AI costs'),sv('الاستخدام المقاس وتقدير التكلفة لهذا الشهر','Metered usage and estimated costs for this month')]]],
 [sv('التكاملات والمطورون','Integrations and developers'),'api-connection',[
  ['channels',sv('القنوات والتطبيقات','Channels and apps'),sv('ربط واتساب وإنستغرام وماسنجر وأدوات الموقع','Connect WhatsApp, Instagram, Messenger and site tools'),'channels'],
  ['api-keys',sv('مفاتيح API','API keys'),sv('مفاتيح محدودة الصلاحيات لربط أنظمتك','Scoped keys for your own systems')],
  ['webhooks',sv('Webhooks','Webhooks'),sv('إرسال الأحداث الموقعة إلى عنوان HTTPS','Signed events delivered to your HTTPS endpoint')],
  ['webchat',sv('دردشة الموقع','Website chat'),sv('نافذة محادثة لموقعك تصل رسائلها إلى صندوق الوارد','A chat window for your website that feeds the inbox')],
  ['metadata',sv('كتالوج Meta والإعلانات','Meta catalogue and ads'),sv('كتالوجات المنتجات وإعلانات العملاء المحتملين وتقارير الإعلانات من Meta','Product catalogues, lead ads and ad reports from Meta'),'metadata']],'admin']
];
// An item with a fourth value is a page outside settings: it is listed only when the person's menu has that page,
// so the overview never offers what the role cannot open.
// Everyone has their own account page; organization settings without a page of their own need the settings menu.
const routeAllowed=route=>route==='account'||(menus[me.role]||[]).some(m=>m[0]===route);
const settingsItemVisible=item=>item[3]?routeAllowed(item[3]):routeAllowed('settings');
const visibleSettingsGroups=()=>settingsGroups.filter(g=>!g[3]||me.role===g[3]).map(([g,sym,items,role])=>[g,sym,items.filter(settingsItemVisible),role]).filter(g=>g[2].length);
function settingsHref(key){const route=settingsGroups.flatMap(g=>g[2]).find(i=>i[0]===key)?.[3];if(route)return '/app/'+route+'?lang='+LANG;const url=new URL('/app/settings',location.origin);url.searchParams.set('section',key);url.searchParams.set('lang',LANG);return url.pathname+url.search}
const settingLink=(key,label)=>'<a href="'+settingsHref(key)+'">'+esc(label)+'</a>';
async function workspaceSettings(main){
 const key=new URLSearchParams(location.search).get('section')||'home';
 const match=visibleSettingsGroups().flatMap(g=>g[2]).find(i=>i[0]===key);
 const home=sv('إعدادات مساحة العمل','Workspace settings');
 const group=match&&visibleSettingsGroups().find(g=>g[2].includes(match));
 let shell=main.querySelector('.settings-shell');
 // UX reset rollout: every settings page sits in the contextual settings tree beside the icon rail.
 shell=await settingsFrame(main,shell,key,match,group);
 const panel=shell.querySelector('#settings-panel');
 if(!match){settingsHome(panel);return}
 if(key==='library'){
  await loadChunk('template-library');
  const accounts=(await api('/v2/accounts')).accounts.filter(a=>a.channel==='whatsapp');
  if(panel.isConnected) await templateLibrary(panel,{accounts});
  return;
 }
 if(key==='members'){const member=new URLSearchParams(location.search).get('member');if(member)await memberProfilePage(panel,member);else await teamView(panel);return}
 if(key==='lead-forms'){await loadChunk('lead-forms');if(panel.isConnected)await leadFormsSettings(panel);return}
 const save=sv('حفظ التغييرات','Save changes');
 function action(id,fn){panel.querySelector('#'+id).onclick=studioActions(panel,fn)}
 if(key==='organization'){await organizationGeneral(panel);return}
 if(key==='stages'){
  // CRM-03: default stages are fixed; custom stages can be renamed, reordered and deleted after moving their contacts.
  const crm=await api('/v2/crm/settings'),defaultStages=LANG==='en'?['New','Interested','Awaiting payment','Customer','Not interested']:['جديد','مهتم','بانتظار الدفع','عميل','غير مهتم'];
  const codes=['new','interested','payment','customer','uninterested'];
  const custom=crm.stages;
  panel.innerHTML=studioButton('create-stage',sv('إضافة مرحلة','Add stage'),false)+table([sv('المرحلة','Stage'),sv('النوع','Type'),''],[
   ...defaultStages.map(t=>'<tr><td>'+esc(t)+'</td><td>'+sv('افتراضية','Default')+'</td><td></td></tr>'),
   ...custom.map((s,i)=>'<tr><td>'+esc(s.name)+'</td><td>'+sv('مخصصة','Custom')+'</td><td class="row-actions">'+
    '<button type="button" class="light small" data-stage-move="-1" data-stage="'+esc(s.id)+'" aria-label="'+sv('أعلى','Move up')+'" '+(i===0?'disabled':'')+'>↑</button>'+
    '<button type="button" class="light small" data-stage-move="1" data-stage="'+esc(s.id)+'" aria-label="'+sv('أسفل','Move down')+'" '+(i===custom.length-1?'disabled':'')+'>↓</button>'+
    '<button type="button" class="light small" data-stage-rename="'+esc(s.id)+'">'+sv('إعادة تسمية','Rename')+'</button>'+
    '<button type="button" class="light small" data-stage-delete="'+esc(s.id)+'">'+sv('حذف','Delete')+'</button></td></tr>')]);
  const reload=async()=>{if(panel.isConnected) await renderDashboard(currentView)};
  action('create-stage',()=>modal(sv('إضافة مرحلة','Add stage'),field('name',sv('اسم المرحلة','Stage name')),async d=>{await send('/v2/crm/stages','POST',d);await reload()}));
  panel.querySelectorAll('[data-stage-move]').forEach(b=>b.onclick=studioActions(panel,async()=>{
   const ids=custom.map(s=>s.id),i=ids.indexOf(b.dataset.stage),j=i+Number(b.dataset.stageMove);
   ids.splice(j,0,...ids.splice(i,1));
   await send('/v2/crm/stages-order','PUT',{ids});await reload();
  }));
  panel.querySelectorAll('[data-stage-rename]').forEach(b=>b.onclick=()=>{
   const stage=custom.find(s=>s.id===b.dataset.stageRename);
   modal(sv('إعادة تسمية المرحلة','Rename stage'),field('name',sv('اسم المرحلة','Stage name'),'text',stage.name),async d=>{await send('/v2/crm/stages/'+encodeURIComponent(stage.id),'PUT',d);await reload()});
  });
  panel.querySelectorAll('[data-stage-delete]').forEach(b=>b.onclick=()=>{
   const stage=custom.find(s=>s.id===b.dataset.stageDelete);
   const targets=[...codes.map((c,i)=>[c,defaultStages[i]]),...custom.filter(s=>s.id!==stage.id).map(s=>[s.id,s.name])];
   modal(sv('حذف المرحلة ','Delete stage ')+stage.name,'<p class="full">'+sv('تُنقل جهات الاتصال في هذه المرحلة إلى المرحلة التي تختارها قبل الحذف.','Contacts in this stage move to the stage you choose before it is deleted.')+'</p>'+
    select('reassign_to',sv('نقل جهات الاتصال إلى','Move contacts to'),targets),async d=>{
     const r=await api('/v2/crm/stages/'+encodeURIComponent(stage.id)+'?reassign_to='+encodeURIComponent(d.reassign_to),{method:'DELETE'});
     toast(sv('حُذفت المرحلة ونُقلت جهات الاتصال: ','Stage deleted; contacts moved: ')+r.moved);await reload();
    });
  });
  return;
 }
 if(key==='teams'){
  const [teams,members]=await Promise.all([api('/v2/workspace/teams'),api('/team')]);
  const routes=[['none',sv('يدوي','Manual')],['round_robin',sv('بالتناوب','Round robin')],['least_loaded',sv('الأقل حملًا','Least loaded')]];
  const nameOf=id=>members.find(m=>m.id===id)?.name||'—';
  function edit(t){modal(t?t.name:sv('إنشاء فريق','Create team'),field('name',sv('اسم الفريق','Team name'),'text',t?.name||'')
   +select('manager_id',sv('مدير الفريق','Team manager'),[['',sv('بدون مدير','No manager')],...members.filter(m=>m.active&&['admin','supervisor'].includes(m.role)).map(m=>[m.id,m.name])],t?.manager_id||'')
   +select('routing',sv('توزيع المحادثات الجديدة','New conversation routing'),routes,t?.routing||'none')
   +select('accepts_chats',sv('استقبال المحادثات','Accepts conversations'),[['yes',sv('نعم','Yes')],['no',sv('لا','No')]],t&&!t.accepts_chats?'no':'yes')
   +'<fieldset class="full check-options"><legend>'+sv('الأعضاء','Members')+'</legend>'+members.filter(m=>m.active).map(m=>'<label><input type="checkbox" name="member" value="'+esc(m.id)+'" '+(t?.members.includes(m.id)?'checked':'')+'>'+esc(m.name)+'</label>').join('')+'</fieldset>',
   (d,f)=>send('/v2/workspace/teams'+(t?'/'+t.id:''),t?'PUT':'POST',{name:d.name,members:new FormData(f).getAll('member'),revision:t?.revision||0,manager_id:d.manager_id||null,routing:d.routing,accepts_chats:d.accepts_chats==='yes'}))}
  function presence(t){modal(sv('التوفر في ','Availability in ')+t.name,'<fieldset class="full check-options"><legend>'+sv('الأعضاء المتاحون لاستقبال المحادثات','Members available for new conversations')+'</legend>'+t.members.map(id=>'<label><input type="checkbox" name="available" value="'+esc(id)+'" '+(t.unavailable.includes(id)?'':'checked')+'>'+esc(nameOf(id))+'</label>').join('')+'</fieldset>',
   async(d,f)=>{const on=new Set(new FormData(f).getAll('available'));for(const id of t.members){const now=on.has(id);if(now===t.unavailable.includes(id))await send('/v2/workspace/teams/'+t.id+'/availability','PUT',{user_id:id,available:now})}})}
  panel.innerHTML=filterBar(sv('إدارة الفرق','Team management'),searchField('search-teams',sv('بحث في الفرق والأعضاء','Search teams and members'))+studioButton('add-team',sv('إنشاء فريق','Create team'),false))
   +table([sv('الفريق','Team'),sv('المدير','Manager'),sv('التوزيع','Routing'),sv('الأعضاء','Members'),''],teams.map(t=>'<tr><td>'+esc(t.name)+(t.accepts_chats?'':' <small>· '+sv('لا يستقبل','Paused')+'</small>')+'</td><td>'+esc(t.manager_id?nameOf(t.manager_id):'—')+'</td><td>'+new Map(routes).get(t.routing)+'</td><td>'+t.members.map(id=>esc(nameOf(id))+(t.unavailable.includes(id)?' <small>('+sv('غير متاح','away')+')</small>':'')).join('، ')+'</td><td><button class="light" data-edit="'+esc(t.id)+'">'+sv('تعديل','Edit')+'</button> <button class="light" data-presence="'+esc(t.id)+'">'+sv('التوفر','Availability')+'</button></td></tr>'));
  wireTableFilters(panel,'search-teams',sv('لا توجد فرق مطابقة','No matching teams'));
  action('add-team',()=>edit(null));panel.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(teams.find(t=>t.id===b.dataset.edit)));
  panel.querySelectorAll('[data-presence]').forEach(b=>b.onclick=()=>presence(teams.find(t=>t.id===b.dataset.presence)));return;
 }
 if(key==='access'){
  const [accounts,members,teams]=await Promise.all([api('/v2/workspace/channel-grants'),api('/team'),api('/v2/workspace/teams')]);
  const people=members.filter(m=>m.active&&['supervisor','sales','admin'].includes(m.role)),label=(list,id)=>list.find(x=>x.id===id)?.name||'—';
  function edit(a){modal(a.label,'<p class="full">'+sv('بدون اختيار تبقى القناة متاحة لكل أعضاء المحادثات. المديرون يرون كل القنوات دائمًا. إذا غادر كل من اخترتهم تبقى القناة مقيدة للمديرين حتى تحفظ اختيارًا جديدًا.','With nothing selected, every inbox member can use this channel. Workspace admins always can. If everyone you chose leaves, the channel stays limited to admins until you save a new choice.')+'</p><fieldset class="full check-options"><legend>'+sv('الأعضاء','Members')+'</legend>'+people.map(m=>'<label><input type="checkbox" name="user" value="'+esc(m.id)+'" '+(a.users.includes(m.id)?'checked':'')+'>'+esc(m.name)+'</label>').join('')+'</fieldset><fieldset class="full check-options"><legend>'+sv('الفرق','Teams')+'</legend>'+(teams.map(t=>'<label><input type="checkbox" name="team" value="'+esc(t.id)+'" '+(a.teams.includes(t.id)?'checked':'')+'>'+esc(t.name)+'</label>').join('')||sv('لا توجد فرق بعد','No teams yet'))+'</fieldset>',
   (d,f)=>{const form=new FormData(f);return send('/v2/workspace/channel-grants/'+a.id,'PUT',{users:form.getAll('user'),teams:form.getAll('team')})})}
  panel.innerHTML=accounts.length?table([sv('القناة','Channel'),sv('الوصول','Access'),''],accounts.map(a=>'<tr><td><bdi>'+esc(a.label)+'</bdi> <small>'+esc(a.channel)+'</small></td><td>'+(a.restricted?([...a.users.map(id=>esc(label(members,id))),...a.teams.map(id=>esc(label(teams,id)))].join('، ')||sv('المديرون فقط','Admins only')):sv('كل أعضاء المحادثات','All inbox members'))+'</td><td><button class="light" data-access="'+esc(a.id)+'">'+sv('تعديل','Edit')+'</button></td></tr>')):empty(sv('لا توجد قنوات مربوطة','No connected channels'),sv('اربط قناة أولًا ثم حدد من يمكنه استخدامها.','Connect a channel, then choose who can use it.'));
  panel.querySelectorAll('[data-access]').forEach(b=>b.onclick=()=>edit(accounts.find(a=>a.id===b.dataset.access)));return;
 }
 if(key==='tags'){
  const data=await api('/v2/workspace/tags'),colors=[['neutral',sv('رمادي','Gray')],['blue',sv('أزرق','Blue')],['green',sv('أخضر','Green')],['amber',sv('كهرماني','Amber')],['red',sv('أحمر','Red')],['navy',sv('كحلي','Navy')]];
  function edit(t,name=''){modal(t?t.name:sv('وسم جديد','New tag'),field('name',sv('اسم الوسم','Tag name'),'text',t?.name||name)+select('color',sv('اللون','Color'),colors,t?.color||'neutral'),d=>send('/v2/workspace/tags'+(t?'/'+t.id:''),t?'PUT':'POST',{name:d.name,color:d.color,position:t?.position||0,revision:t?.revision||0}))}
  panel.innerHTML=studioButton('new-tag',sv('إضافة وسم','Add tag'),false)
   +(data.items.length?table([sv('الوسم','Tag'),sv('اللون','Color'),sv('جهات الاتصال','Contacts'),''],data.items.map(t=>'<tr><td><span class="tag-chip" data-color="'+esc(t.color)+'">'+esc(t.name)+'</span></td><td>'+new Map(colors).get(t.color)+'</td><td>'+t.contacts+'</td><td><button class="light" data-tag="'+esc(t.id)+'">'+sv('تعديل','Edit')+'</button> <button class="light" data-remove-tag="'+esc(t.id)+'">'+sv('حذف','Delete')+'</button></td></tr>')):empty(sv('لا توجد وسوم في القائمة','No tags in the list'),sv('أضف وسومًا لتوحيد تصنيف جهات الاتصال.','Add tags to keep contact labels consistent.')))
   +(data.unmanaged.length?'<h3>'+sv('وسوم مستخدمة غير مضافة للقائمة','Tags in use but not in the list')+'</h3>'+table([sv('الوسم','Tag'),sv('جهات الاتصال','Contacts'),''],data.unmanaged.map((t,i)=>'<tr><td>'+esc(t.name)+'</td><td>'+t.contacts+'</td><td><button class="light" data-adopt="'+i+'">'+sv('إضافة للقائمة','Add to list')+'</button></td></tr>')):'');
  action('new-tag',()=>edit(null));
  panel.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>edit(data.items.find(t=>t.id===b.dataset.tag)));
  panel.querySelectorAll('[data-adopt]').forEach(b=>b.onclick=()=>edit(null,data.unmanaged[Number(b.dataset.adopt)].name));
  panel.querySelectorAll('[data-remove-tag]').forEach(b=>b.onclick=async()=>{const t=data.items.find(x=>x.id===b.dataset.removeTag);if(!await askConfirm(sv('حذف الوسم «'+t.name+'» من القائمة ومن جهات الاتصال؟ لن تُحذف جهات الاتصال نفسها.','Delete “'+t.name+'” from the list and from contacts? The contacts themselves stay.')))return;try{await send('/v2/workspace/tags/'+t.id,'DELETE',{});toast(sv('حُذف الوسم','Tag deleted'));await renderDashboard(currentView)}catch(e){toast(e.message)}});
  return;
 }
 if(key==='fields'){
  const fields=await api('/v2/workspace/fields'),types=[['text',sv('نص','Text')],['number',sv('رقم','Number')],['date',sv('تاريخ','Date')]];
  panel.innerHTML=studioButton('new-field',sv('إضافة حقل','Add field'),false)+table([sv('اسم الحقل','Field name'),sv('النوع','Type')],fields.map(f=>'<tr><td>'+esc(f.name)+'</td><td>'+new Map(types).get(f.kind)+'</td></tr>'));
  action('new-field',()=>modal(sv('حقل جديد','New field'),field('name',sv('اسم الحقل','Field name'))+select('kind',sv('النوع','Type'),types),d=>send('/v2/workspace/fields','POST',d)));return;
 }
 if(key==='hours'){
  const c=await api('/v2/settings'),days=LANG==='en'?['Mon','Tue','Wed','Thu','Fri','Sat','Sun']:['الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد'];
  panel.innerHTML=studioForm('business-hours','<p>Asia/Riyadh · UTC+3</p><fieldset class="check-options"><legend>'+sv('أيام العمل','Working days')+'</legend>'+days.map((day,i)=>'<label><input type="checkbox" name="day" value="'+i+'" '+(c.workdays.includes(i)?'checked':'')+'>'+day+'</label>').join('')+'</fieldset>'+field('start_hour',sv('ساعة بداية الدوام','Opening hour'),'number',c.start_hour)+field('end_hour',sv('ساعة نهاية الدوام','Closing hour'),'number',c.end_hour),save);
  bindForm(panel.querySelector('form'),async(d,f)=>{await send('/v2/workspace/hours','PUT',{workdays:new FormData(f).getAll('day').map(Number),start_hour:Number(d.start_hour),end_hour:Number(d.end_hour)});toast(save)});return;
 }
 if(key==='notifications'){await notificationSettings(panel);return}
 if(key==='replies'){
  const replies=await api('/v2/replies');
  function edit(r){modal(sv('الرد السريع','Quick reply'),field('title',sv('العنوان','Title'),'text',r?.title||'')+area('body',sv('نص الرد','Reply text'),r?.body||''),d=>send('/v2/replies'+(r?'/'+r.id:''),r?'PUT':'POST',d))}
  panel.innerHTML=studioButton('new-reply',sv('إضافة رد سريع','Add quick reply'),false)+table([sv('العنوان','Title'),sv('الرسالة','Message'),''],replies.map(r=>'<tr><td>'+esc(r.title)+'</td><td>'+esc(r.body)+'</td><td><button data-reply="'+esc(r.id)+'" class="light">'+sv('تعديل','Edit')+'</button></td></tr>'));
  action('new-reply',()=>edit(null));panel.querySelectorAll('[data-reply]').forEach(b=>b.onclick=()=>edit(replies.find(r=>r.id===b.dataset.reply)));return;
 }
 if(key==='api-keys'||key==='webhooks'){await developerSettings(panel,key);return}
 if(key==='webchat'){await webchatSettings(panel);return}
 if(key==='wa-widget'){await loadScripts(['wa-widget','wa-widget-builder']);await waWidgetSettings(panel);return}
 const costLinks=()=>'<div class="actions">'+settingLink('costs',sv('تكلفة Meta','Meta costs'))+
   settingLink('ai-costs',sv('تكلفة الذكاء الاصطناعي','AI costs'))+
   `<a href="/app/billing?lang=${esc(LANG)}">${sv('اشتراك Labbily','Labbily subscription')}</a></div>`;
 if(key==='ai-costs'){
  const costs=await api('/v2/agent-costs');
  panel.innerHTML=costLinks()+uiCard('<h2>'+sv('الاستهلاك المسجّل منذ بداية الشهر (UTC)','Metered usage since the start of the month (UTC)')+'</h2>'+
   '<p>'+sv('التقدير بالدولار يعتمد على الأسعار التي ضبطها المزود. تظهر القيمة عند توفر سعر لكل عملية في الصف.','Estimated USD uses provider-configured rates. A row shows an amount when every call has a recorded price.')+'</p>'+
   agentCostTable(costs));
  return;
 }
 const accounts=(await api('/v2/accounts')).accounts.filter(a=>a.channel==='whatsapp'&&a.state!=='disconnected');
 const accountSelect=select('account',sv('رقم واتساب','WhatsApp number'),accounts.map(a=>[a.id,a.label+' · '+a.provider_id]));
 const noAccount='<p>'+sv('اربط حساب واتساب للأعمال من دليل التطبيقات لقراءة بياناته.','Connect a WhatsApp business account to read its data.')+'</p><a class="button light" href="/app/channels?app=whatsapp">'+sv('ربط واتساب','Connect WhatsApp')+'</a>';
 if(key==='templates'){
  // P10.8/R05: the sync form, then the shared template component (synced, drafts and starters) from template-library.js.
  const [readiness,synced]=await Promise.all([api('/v2/meta/readiness'),api('/v2/templates')]);
  const connections=readiness.connections||[];
  panel.innerHTML='<div class="setting-block">'+(accounts.length?studioForm('sync-templates',accountSelect+field('business_account_id',sv('معرّف حساب واتساب للأعمال (WABA)','WhatsApp business account ID')),sv('مزامنة من Meta','Sync from Meta'))+'<p class="small-text" id="template-sync-status" aria-live="polite"></p>':noAccount)+'</div><div id="template-workspace"></div>';
  const form=panel.querySelector('form');if(form){
   // The last time Meta's list was read for the chosen account; the library shows the templates themselves.
   const lastSync=()=>{const at=Math.max(0,...synced.filter(t=>t.account_id===form.elements.account.value).map(t=>t.checked_at||0));panel.querySelector('#template-sync-status').textContent=sv('آخر مزامنة: ','Last sync: ')+(at?epoch(at):sv('لم تتم بعد','not yet'))};
   const fill=()=>{form.elements.business_account_id.value=connections.find(c=>c.account_id===form.elements.account.value)?.business_account_id||'';lastSync()};
   form.elements.account.onchange=fill;fill();
   bindForm(form,async d=>{const r=await send('/v2/accounts/'+d.account+'/templates/sync','POST',{business_account_id:d.business_account_id});toast(sv('تمت مزامنة القوالب','Templates synchronized')+' · '+r.count);if(panel.isConnected) await renderDashboard('settings')});
  }
  await loadChunk('template-library');
  const host=panel.querySelector('#template-workspace');if(host) await templateLibrary(host,{accounts,mode:'manage'});
  return;
 }
 if(key==='costs'){
  panel.innerHTML=costLinks()+'<div class="setting-block"><p>'+sv('التكلفة التقريبية لحساب واتساب للأعمال كما ترد من Meta بعملة الحساب.','Estimated cost for the business account, reported by Meta in its account currency.')+'</p>'+(accounts.length?studioForm('read-costs',accountSelect+select('days',sv('الفترة','Period'),[['7',sv('آخر 7 أيام','Last 7 days')],['30',sv('آخر 30 يومًا','Last 30 days')]]),sv('جلب الاستهلاك','Load usage')):noAccount)+'</div><div id="cost-results" aria-live="polite"></div>';
  const form=panel.querySelector('form');if(form)bindForm(form,async d=>{const out=panel.querySelector('#cost-results');out.replaceChildren(contentSkeleton('table',sv('جارٍ تحميل تكلفة Meta','Loading Meta costs')));
   let r;
   try{r=await api('/v2/workspace/accounts/'+d.account+'/costs?days='+d.days)}
   finally{out.replaceChildren()}
   out.innerHTML=r.points.length?table([sv('اليوم','Day'),sv('عدد الرسائل','Volume'),sv('التكلفة','Cost')+' '+esc(r.currency||'')],r.points.map(p=>'<tr><td>'+esc(epoch(p.start))+'</td><td>'+esc(p.volume??'—')+'</td><td>'+esc(p.cost??'—')+'</td></tr>')):empty(sv('لم تُرجع Meta بيانات لهذه الفترة','Meta returned no data for this period'))});return;
 }
}

async function notificationSettings(panel){
 const c=await api('/v2/workspace/notifications'),hours=[['',sv('بدون كتم مجدول','No quiet period')],...Array.from({length:24},(_,h)=>[String(h),String(h).padStart(2,'0')+':00'])];
 panel.innerHTML=studioForm('notification-prefs',select('mentions',sv('إشعارات الإشارة إليّ في الملاحظات الداخلية','Notify me about mentions in internal notes'),[['yes',sv('مفعلة','On')],['no',sv('مكتومة','Muted')]],c.mentions?'yes':'no')+
 select('quiet_start',sv('بداية ساعات الهدوء','Quiet hours start')+' · '+zoneName(),hours,String(c.quiet_start??''))+select('quiet_end',sv('نهاية ساعات الهدوء','Quiet hours end')+' · '+zoneName(),hours,String(c.quiet_end??''))
 +select('mute',sv('كتم التنبيهات مؤقتًا (يبقى العدّاد محدّثًا)','Mute alerts for a while (counts stay updated)'),[['keep',c.muted_until*1000>Date.now()?sv('مكتومة حتى ','Muted until ')+date(c.muted_until*1000):sv('غير مكتومة','Not muted')],['0',sv('إلغاء الكتم','Unmute')],['3600',sv('ساعة','1 hour')],['28800',sv('8 ساعات','8 hours')],['86400',sv('يوم','1 day')],['604800',sv('أسبوع','1 week')]],'keep'),sv('حفظ التفضيلات','Save preferences'));
 bindForm(panel.querySelector('form'),async d=>{await send('/v2/workspace/notifications','PUT',{mentions:d.mentions==='yes',quiet_start:d.quiet_start===''?null:Number(d.quiet_start),quiet_end:d.quiet_end===''?null:Number(d.quiet_end),muted_until:d.mute==='keep'?(c.muted_until*1000>Date.now()?c.muted_until:0):d.mute==='0'?0:Math.floor(Date.now()/1000)+Number(d.mute)});toast(sv('حُفظ تفضيلك','Preference saved'))});
}

// T23/T24: tenant API keys and signed webhooks. A secret appears once, in this panel, and the browser never stores it.
function secretNotice(title,value){
 return '<div class="callout secret-once" role="status"><strong>'+esc(title)+'</strong><p>'+sv('انسخه الآن واحفظه في مكان آمن. لن يظهر مرة أخرى.','Copy it now and keep it somewhere safe. It will not be shown again.')+'</p>'
  +'<label class="field full"><span>'+sv('القيمة','Value')+'</span><input id="secret-value" readonly dir="ltr" spellcheck="false" autocomplete="off" value="'+esc(value)+'"></label>'
  +'<button type="button" class="light" id="copy-secret">'+sv('نسخ','Copy')+'</button></div>';
}
function bindSecret(panel){
 const input=panel.querySelector('#secret-value');if(!input)return;
 input.focus();input.select();
 panel.querySelector('#copy-secret').onclick=async()=>{try{await navigator.clipboard.writeText(input.value);toast(sv('تم النسخ','Copied'))}catch{input.select()}};
}
const developerDate=v=>v?new Date(v*1000).toLocaleString(LANG==='en'?'en-GB':'ar-SA-u-nu-latn',{dateStyle:'medium',timeStyle:'short'}):'—';
async function developerSettings(panel,key,secret){
 const shown=secret?secretNotice(secret[0],secret[1]):'';
 const ask=(title,body,run)=>openFormDialog(dialog,title,body,async(d,f)=>{const result=await run(d,f);dialog.close();await developerSettings(panel,key,result)});
 const guarded=fn=>async()=>{try{await fn()}catch(e){toast(e.message||String(e))}};
 if(key==='api-keys'){
  const keys=await api('/v2/developer/api-keys'),scopes=[['contacts:read',sv('قراءة جهات الاتصال','Read contacts')],['contacts:write',sv('إنشاء جهات اتصال','Create contacts')],['conversations:read',sv('قراءة بيانات المحادثات','Read conversation metadata')]];
  const label=s=>new Map(scopes).get(s)||s;
  panel.innerHTML=shown+'<p>'+sv('أرسل المفتاح في الترويسة Authorization: Bearer إلى واجهة /api/public/v1. لكل مفتاح صلاحيات محددة ويمكن إلغاؤه في أي وقت.','Send the key as Authorization: Bearer to /api/public/v1. Each key has fixed scopes and can be revoked at any time.')+'</p>'
   +studioButton('new-api-key',sv('إنشاء مفتاح','Create key'),false)
   +(keys.length?table([sv('الاسم','Name'),sv('البادئة','Prefix'),sv('الصلاحيات','Scopes'),sv('آخر استخدام','Last used'),sv('الحالة','Status'),''],keys.map(k=>'<tr><td>'+esc(k.name)+'</td><td><bdi dir="ltr">lbk_'+esc(k.prefix)+'_…</bdi></td><td>'+k.scopes.map(s=>esc(label(s))).join(LANG==='en'?', ':'، ')+'</td><td>'+developerDate(k.last_used_at)+'</td><td>'+(k.revoked_at?sv('ملغى','Revoked'):sv('نشط','Active'))+'</td><td>'+(k.revoked_at?'':'<button class="light" data-rotate-key="'+esc(k.id)+'">'+sv('تدوير','Rotate')+'</button> <button class="light" data-revoke-key="'+esc(k.id)+'">'+sv('إلغاء','Revoke')+'</button>')+'</td></tr>'))
    :empty(sv('لا توجد مفاتيح','No API keys'),sv('أنشئ مفتاحًا لربط نظامك بجهات الاتصال.','Create a key to connect your own system to contacts.')));
  bindSecret(panel);
  panel.querySelector('#new-api-key').onclick=()=>ask(sv('مفتاح API جديد','New API key'),field('name',sv('اسم المفتاح','Key name'))+'<fieldset class="full check-options"><legend>'+sv('الصلاحيات','Scopes')+'</legend>'+scopes.map(([v,l])=>'<label><input type="checkbox" name="scope" value="'+v+'">'+l+'</label>').join('')+'</fieldset>',
   async(d,f)=>{const r=await send('/v2/developer/api-keys','POST',{name:d.name,scopes:new FormData(f).getAll('scope')});return [sv('المفتاح الجديد','New key'),r.key]});
  panel.querySelectorAll('[data-revoke-key]').forEach(b=>b.onclick=guarded(async()=>{if(!await askConfirm(sv('إلغاء هذا المفتاح؟ ستتوقف الأنظمة التي تستخدمه فورًا.','Revoke this key? Systems using it stop working immediately.')))return;await send('/v2/developer/api-keys/'+b.dataset.revokeKey+'/revoke','POST',{});toast(sv('أُلغي المفتاح','Key revoked'));await developerSettings(panel,key)}));
  panel.querySelectorAll('[data-rotate-key]').forEach(b=>b.onclick=guarded(async()=>{if(!await askConfirm(sv('إصدار مفتاح جديد وإلغاء الحالي؟','Issue a new key and revoke the current one?')))return;const r=await send('/v2/developer/api-keys/'+b.dataset.rotateKey+'/rotate','POST',{});await developerSettings(panel,key,[sv('المفتاح الجديد','New key'),r.key])}));
  return;
 }
 const subs=await api('/v2/developer/webhooks'),events=[['message.received',sv('رسالة واردة','Message received')],['message.status_changed',sv('تغيّر حالة رسالة','Message status changed')],['contact.created',sv('جهة اتصال جديدة','Contact created')],['contact.updated',sv('تحديث جهة اتصال','Contact updated')],['conversation.status_changed',sv('تغيّر حالة محادثة','Conversation status changed')],['conversation.owner_changed',sv('تغيّر مسؤول محادثة','Conversation owner changed')]];
 const states={pending:sv('بالانتظار','Pending'),sending:sv('قيد الإرسال','Sending'),delivered:sv('وصل','Delivered'),failed:sv('فشل','Failed'),cancelled:sv('أُلغي','Cancelled')};
 const form=s=>field('url',sv('عنوان HTTPS','HTTPS endpoint'),'url',s?.url||'')+'<fieldset class="full check-options"><legend>'+sv('الأحداث','Events')+'</legend>'+events.map(([v,l])=>'<label><input type="checkbox" name="event" value="'+v+'" '+(s?.events.includes(v)?'checked':'')+'>'+l+'</label>').join('')+'</fieldset>'
  +'<label class="full"><input type="checkbox" name="include_content" '+(s?.include_content?'checked':'')+'> '+sv('تضمين نص الرسائل (بيانات شخصية)','Include message text (personal data)')+'</label>'
  +(s?'<label class="full"><input type="checkbox" name="active" '+(s.active?'checked':'')+'> '+sv('مفعّل','Active')+'</label>':'');
 const body=(d,f)=>({url:d.url,events:new FormData(f).getAll('event'),include_content:!!f.elements.include_content.checked});
 panel.innerHTML=shown+'<p>'+sv('نرسل كل حدث بطلب POST موقّع في الترويسة X-Labbily-Signature (HMAC-SHA256 على الطابع الزمني والمحتوى). يتوقف العنوان تلقائيًا بعد إخفاقات متتالية.','Each event is a POST signed in X-Labbily-Signature (HMAC-SHA256 over timestamp and body). An endpoint pauses itself after repeated failures.')+'</p>'
  +studioButton('new-webhook',sv('إضافة عنوان','Add endpoint'),false)
  +(subs.length?table([sv('العنوان','Endpoint'),sv('الأحداث','Events'),sv('الحالة','Status'),''],subs.map(s=>'<tr><td><bdi dir="ltr">'+esc(s.url)+'</bdi></td><td>'+s.events.length+'</td><td>'+(s.active?sv('مفعّل','Active'):sv('متوقف','Paused')+(s.deactivated_reason?' · '+esc(s.deactivated_reason):''))+'</td><td><button class="light" data-hook-edit="'+esc(s.id)+'">'+sv('تعديل','Edit')+'</button> <button class="light" data-hook-log="'+esc(s.id)+'">'+sv('السجل','Log')+'</button> <button class="light" data-hook-test="'+esc(s.id)+'">'+sv('اختبار','Test')+'</button> <button class="light" data-hook-rotate="'+esc(s.id)+'">'+sv('تدوير السر','Rotate secret')+'</button> <button class="light" data-hook-delete="'+esc(s.id)+'">'+sv('حذف','Delete')+'</button></td></tr>'))
   :empty(sv('لا توجد عناوين','No endpoints'),sv('أضف عنوان HTTPS عامًا لاستقبال الأحداث.','Add a public HTTPS endpoint to receive events.')))
  +'<div id="webhook-log"></div>';
 bindSecret(panel);
 const find=id=>subs.find(s=>s.id===id);
 panel.querySelector('#new-webhook').onclick=()=>ask(sv('عنوان جديد','New endpoint'),form(null),async(d,f)=>{const r=await send('/v2/developer/webhooks','POST',body(d,f));return [sv('سر التوقيع','Signing secret'),r.secret]});
 panel.querySelectorAll('[data-hook-edit]').forEach(b=>b.onclick=()=>{const s=find(b.dataset.hookEdit);ask(s.url,form(s),async(d,f)=>{await send('/v2/developer/webhooks/'+s.id,'PUT',{...body(d,f),active:!!f.elements.active.checked,revision:s.revision})})});
 panel.querySelectorAll('[data-hook-test]').forEach(b=>b.onclick=guarded(async()=>{await send('/v2/developer/webhooks/'+b.dataset.hookTest+'/test','POST',{});toast(sv('أُضيف حدث اختبار إلى قائمة الإرسال','Test event queued'))}));
 panel.querySelectorAll('[data-hook-rotate]').forEach(b=>b.onclick=guarded(async()=>{if(!await askConfirm(sv('إصدار سر توقيع جديد؟ سيتوقف قبول السر الحالي.','Issue a new signing secret? The current one stops being used.')))return;const r=await send('/v2/developer/webhooks/'+b.dataset.hookRotate+'/rotate','POST',{});await developerSettings(panel,key,[sv('سر التوقيع','Signing secret'),r.secret])}));
 panel.querySelectorAll('[data-hook-delete]').forEach(b=>b.onclick=guarded(async()=>{if(!await askConfirm(sv('حذف هذا العنوان وسجل إرساله؟','Delete this endpoint and its delivery log?')))return;await send('/v2/developer/webhooks/'+b.dataset.hookDelete,'DELETE',{});toast(sv('حُذف العنوان','Endpoint deleted'));await developerSettings(panel,key)}));
 panel.querySelectorAll('[data-hook-log]').forEach(b=>b.onclick=guarded(async function log(){
  const items=await api('/v2/developer/webhooks/'+b.dataset.hookLog+'/deliveries'),box=panel.querySelector('#webhook-log');
  box.innerHTML='<h3 tabindex="-1">'+sv('سجل الإرسال','Delivery log')+'</h3>'+(items.length?table([sv('الحدث','Event'),sv('الحالة','Status'),sv('المحاولات','Attempts'),sv('الرد','Response'),sv('الوقت','Time'),''],items.map(i=>'<tr><td><bdi dir="ltr">'+esc(i.event_type)+'</bdi></td><td>'+(states[i.state]||esc(i.state))+'</td><td>'+i.attempts+'</td><td><bdi dir="ltr">'+esc(String(i.response_status||i.error||''))+'</bdi></td><td>'+developerDate(i.created_at)+'</td><td>'+(['failed','cancelled'].includes(i.state)?'<button class="light" data-retry="'+esc(i.id)+'">'+sv('إعادة المحاولة','Retry')+'</button>':'')+'</td></tr>')):empty(sv('لا توجد عمليات إرسال','No deliveries yet'),''));
  box.querySelectorAll('[data-retry]').forEach(r=>r.onclick=guarded(async()=>{await send('/v2/developer/deliveries/'+r.dataset.retry+'/retry','POST',{});toast(sv('ستُعاد المحاولة','Retry queued'));await log()}));
  box.querySelector('h3').focus();
 }));
}

// CH-08: website chat widgets. The snippet carries only the public widget key; the site must be on the allowlist.
async function webchatSettings(panel){
 const widgets=await api('/v2/webchat-widgets');
 const snippet=w=>'<script src="'+location.origin+'/static/webchat.js" data-labbily-widget="'+w.public_key+'" async></script>';
 const form=w=>field('label',sv('اسم النافذة','Widget name'),'text',w?.label||'')
  +'<label class="field full">'+sv('النطاقات المسموح بها (سطر لكل نطاق https)','Allowed sites (one https origin per line)')+'<textarea name="origins" dir="ltr" required maxlength="1000">'+esc((w?.origins||[]).join('\n'))+'</textarea></label>'
  +area('greeting',sv('رسالة الترحيب','Greeting'),w?.greeting||'',false)
  +area('offline_message',sv('رسالة خارج أوقات العمل','Outside working hours message'),w?.offline_message||'',false)
  +field('color',sv('لون النافذة','Widget colour'),'color',w?.color||'#1f3fbf')
  +select('position',sv('الموضع','Position'),[['end',sv('نهاية الصفحة','End side')],['start',sv('بداية الصفحة','Start side')]],w?.position||'end')
  +select('language',sv('اللغة','Language'),[['auto',sv('حسب لغة الموقع','Match the website')],['ar','العربية'],['en','English']],w?.language||'auto')
  +field('whatsapp_number',sv('رقم واتساب اختياري للتحويل','Optional WhatsApp number for hand-off'),'tel',w?.whatsapp_number||'',false)
  +(w?'<label class="full"><input type="checkbox" name="active" '+(w.active?'checked':'')+'> '+sv('مفعّلة','Active')+'</label>':'');
 const body=(d,f,w)=>({label:d.label,origins:d.origins.split(/\s+/).filter(Boolean),greeting:d.greeting||'',offline_message:d.offline_message||'',color:d.color,position:d.position,language:d.language,whatsapp_number:d.whatsapp_number||'',
  active:w?!!f.elements.active.checked:true,revision:w?.revision||0});
 const save=(title,w)=>openFormDialog(dialog,title,form(w),async(d,f)=>{try{await send('/v2/webchat-widgets'+(w?'/'+w.id:''),w?'PUT':'POST',body(d,f,w))}catch(e){throw new Error(serviceError(e))}dialog.close();await webchatSettings(panel)});
 panel.innerHTML='<p>'+sv('تصل رسائل الزوار إلى صندوق الوارد كقناة «دردشة الموقع» وتخضع للتوزيع والأتمتة والوكلاء. لا يعمل الرمز إلا على النطاقات المسموح بها.','Visitor messages arrive in the inbox as the website chat channel and follow routing, workflows and agents. The snippet works only on the allowed sites.')+'</p>'
  +studioButton('new-webchat',sv('إنشاء نافذة','Create widget'),false)
  +(widgets.length?widgets.map(w=>uiCard('<h2>'+esc(w.label)+' · '+(w.active?sv('مفعّلة','Active'):sv('متوقفة','Paused'))+'</h2><p dir="ltr">'+w.origins.map(esc).join(', ')+'</p>'
    +'<label class="field full"><span>'+sv('رمز التثبيت','Install snippet')+'</span><textarea readonly dir="ltr" data-snippet="'+esc(w.id)+'">'+esc(snippet(w))+'</textarea></label>'
    +'<div class="actions"><button type="button" class="light" data-copy-snippet="'+esc(w.id)+'">'+sv('نسخ الرمز','Copy snippet')+'</button> <button type="button" class="light" data-webchat-edit="'+esc(w.id)+'">'+sv('تعديل','Edit')+'</button></div>')).join('')
   :empty(sv('لا توجد نوافذ دردشة','No website chat widgets'),sv('أنشئ نافذة وأضف رمزها إلى موقعك.','Create a widget and add its snippet to your website.')));
 panel.querySelector('#new-webchat').onclick=()=>save(sv('نافذة دردشة جديدة','New website chat'),null);
 panel.querySelectorAll('[data-webchat-edit]').forEach(b=>b.onclick=()=>{const w=widgets.find(x=>x.id===b.dataset.webchatEdit);save(w.label,w)});
 panel.querySelectorAll('[data-copy-snippet]').forEach(b=>b.onclick=async()=>{const t=panel.querySelector('[data-snippet="'+b.dataset.copySnippet+'"]');try{await navigator.clipboard.writeText(t.value);toast(sv('تم النسخ','Copied'))}catch{t.select()}});
}

// P10-R R3: the overview is the navigation. Search narrows the tiles across groups by name and description.
function settingsHome(panel){
 const label=sv('ابحث في الإعدادات','Search settings');
 panel.innerHTML='<div class="settings-search control-search"><label class="visually-hidden" for="settings-search">'+label+'</label>'+icon('search')
  +'<input id="settings-search" type="search" placeholder="'+label+'" autocomplete="off"></div>'
  +visibleSettingsGroups().map(([group,symbol,items])=>'<section class="settings-group"><h2>'+icon(symbol)+esc(group)+'</h2><div class="catalog-grid">'+items.map(([id,name,desc])=>
   '<a class="settings-tile" href="'+settingsHref(id)+'" data-terms="'+esc((group+' '+name+' '+desc).toLowerCase())+'"><span class="tile-icon">'+icon(settingIcons[id])+'</span><span><strong>'+esc(name)+'</strong><small>'+esc(desc)+'</small></span>'+icon('arrow')+'</a>').join('')+'</div></section>').join('')
  +'<p class="settings-none" role="status" hidden>'+sv('لا يوجد إعداد بهذا الاسم. جرّب كلمة أخرى.','No setting matches. Try another word.')+'</p>';
 const input=panel.querySelector('#settings-search'),none=panel.querySelector('.settings-none');
 input.addEventListener('keydown',event=>{
  if(event.key!=='ArrowDown'||event.isComposing||event.altKey||event.ctrlKey||event.metaKey)return;
  const first=panel.querySelector('.settings-group:not([hidden]) .settings-tile:not([hidden])');
  if(first){event.preventDefault();first.focus()}
 });
 input.addEventListener('input',()=>{
  // Each word matches the start of a word (after the Arabic article too), so “tag” finds Tags and not “stages”.
  const words=input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);let shown=0;
  for(const section of panel.querySelectorAll('.settings-group')){
   let here=0;for(const tile of section.querySelectorAll('.settings-tile')){const terms=' '+tile.dataset.terms;const hit=words.every(w=>terms.includes(' '+w)||terms.includes(' ال'+w));tile.hidden=!hit;if(hit)here++}
   section.hidden=!here;shown+=here;
  }
  none.hidden=shown>0;
 });
}
// Leaving a settings form with unsaved edits asks first; saving (a submit) or a fresh render clears the mark.
// The check covers every link on the page (the workspace rail too), while this shell is the one on screen.
function guardUnsavedSettings(shell){
 const mark=e=>{if(e.target.closest('#settings-panel form')&&e.target.id!=='settings-search')shell.dataset.dirty='1'};
 shell.addEventListener('input',mark);shell.addEventListener('change',mark);
 shell.addEventListener('submit',()=>{shell.dataset.dirty=''},true);
 const guard=async e=>{
  if(!shell.isConnected){document.removeEventListener('click',guard,true);return}
  const link=e.target.closest('a[href]');
  if(!link||shell.dataset.dirty!=='1'||e.defaultPrevented||link.target||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey)return;
  e.preventDefault();e.stopPropagation();
  if(!await confirmDialog({title:sv('لديك تعديلات لم تُحفظ','You have unsaved changes'),body:sv('ستضيع التعديلات إذا غادرت هذه الصفحة الآن.','Your edits will be lost if you leave this page now.'),confirm:sv('مغادرة دون حفظ','Leave without saving'),cancel:sv('البقاء في الصفحة','Stay on this page'),danger:true}))return;
  shell.dataset.dirty='';link.click();
 };
 document.addEventListener('click',guard,true);
 addEventListener('beforeunload',e=>{if(shell.isConnected&&shell.dataset.dirty==='1')e.preventDefault()});
}

// ---------------------------------------------------------------------------------------------------------------
// UX reset pilot (P10-R/UX-RESET): contextual settings navigation beside the icon rail, used by the pilot pages only.
// The tree is the same registry as the overview (visibleSettingsGroups), so roles see only what they can open.
const pilotTitles={organization:sv('إعدادات المؤسسة','Organization settings'),account:sv('حسابي','My account')};
const pilotGroupState=()=>{try{return JSON.parse(sessionStorage.getItem('labbily.settings.open')||'{}')}catch{return {}}};
function pilotTree(key,group){
 const open=pilotGroupState();
 const row=(href,label,sym,current)=>'<a class="cx-row" href="'+href+'"'+(current?' aria-current="page"':'')+'>'+icon(sym)+'<span>'+esc(label)+'</span></a>';
 return '<ul class="cx-tree">'
  +(routeAllowed('settings')?'<li>'+row(settingsHref('home'),sv('الرئيسية','Home'),'dashboard',key==='home')+'</li>':'')
  +visibleSettingsGroups().map(([name,sym,items],n)=>{
   const id='cx-group-'+n, expanded=open[name]??(group?.[0]===name);
   return '<li class="cx-group"><button type="button" class="cx-row cx-toggle" aria-expanded="'+Boolean(expanded)+'" aria-controls="'+id+'" data-group="'+esc(name)+'">'
    +icon(sym)+'<span>'+esc(name)+'</span>'+icon('chevron-down')+'</button>'
    +'<ul class="cx-sub" id="'+id+'"'+(expanded?'':' hidden')+'>'+items.map(([id2,label])=>'<li>'+row(settingsHref(id2),label,settingIcons[id2]||sym,id2===key)+'</li>').join('')+'</ul></li>';
  }).join('')+'</ul>';
}
// Pages that are one configuration form are centred at 720px; lists of settings at up to 1040px; catalogs, builders,
// reports and the library use the content width (R02).
const settingsLayouts={organization:'form',account:'form',hours:'form',notifications:'form',webchat:'list',stages:'list',fields:'list',tags:'list',replies:'list',
 teams:'list',access:'list','api-keys':'list',webhooks:'list',costs:'list','ai-costs':'list',home:'list','lead-forms':'list',
 members:'wide',templates:'wide',library:'wide','wa-widget':'wide',billing:'list',audit:'wide',channels:'wide',metadata:'wide'};
// A page outside /app/settings that the settings tree lists (audit, billing, channels, Meta data, privacy).
// Its own page heading becomes the settings title, so the page keeps one h1 (its subtitle and actions stay in place).
async function settingsPage(main,key,render){
 const match=visibleSettingsGroups().flatMap(g=>g[2]).find(i=>i[0]===key);
 const group=match&&visibleSettingsGroups().find(g=>g[2].includes(match));
 const shell=await settingsFrame(main,main.querySelector('.settings-shell'),key,match,group);
 const panel=shell.querySelector('#settings-panel'),title=shell.querySelector('.cx-head h1');
 const adopt=()=>{
  if(!shell.isConnected||shell.dataset.section!==key){watch.disconnect();return}
  const inner=panel.querySelector('.page-heading h1');
  if(inner){title.textContent=inner.textContent;inner.remove()}
 };
 const watch=new MutationObserver(adopt);
 watch.observe(panel,{childList:true,subtree:true});
 try{await render(panel)}finally{adopt()}
}
async function settingsFrame(main,shell,key,match,group){
 if(!shell){
  const outlet=main.querySelector('#settings-panel');
  const label=sv('قائمة الإعدادات','Settings menu');
  main.innerHTML='<div class="settings-shell cx-shell">'
   +'<aside class="cx-side" id="settings-sidebar" aria-label="'+label+'"><div class="cx-side-head"><b>'+sv('الإعدادات','Settings')+'</b>'
   +'<button type="button" class="cx-icon" data-cx-close aria-controls="settings-sidebar" aria-label="'+sv('إخفاء قائمة الإعدادات','Hide settings menu')+'">'+icon('sidebar')+'</button></div>'
   +'<nav class="cx-nav" aria-label="'+label+'"></nav></aside><div class="cx-scrim" hidden></div>'
   +'<section class="settings-content cx-content"><header class="cx-head">'
   +'<button type="button" class="cx-icon cx-open" data-cx-open aria-controls="settings-sidebar" aria-expanded="false" aria-label="'+sv('إظهار قائمة الإعدادات','Show settings menu')+'">'+icon('sidebar')+'</button>'
   +'<a class="cx-back" href="'+settingsHref('home')+'">'+icon('arrow')+'<span>'+sv('الإعدادات','Settings')+'</span></a>'
   +'<div class="cx-title"><h1></h1><span class="cx-role" hidden></span></div></header>'
   +'<section id="settings-panel"></section></section></div>';
  shell=main.firstElementChild;
  if(outlet)shell.querySelector('#settings-panel').replaceWith(outlet);
  guardUnsavedSettings(shell);
  bindPilotSidebar(shell);
 }
 shell.querySelector('.cx-nav').innerHTML=pilotTree(key,group);
 shell.querySelector('.cx-head h1').textContent=match?(pilotTitles[key]||match[1]):sv('إعدادات مساحة العمل','Workspace settings');
 shell.querySelector('.cx-back').hidden=!match||!routeAllowed('settings');
 const role=shell.querySelector('.cx-role');
 role.hidden=key!=='organization';
 role.textContent=sv('للمدير فقط','Admins only');
 shell.dataset.section=key;
 // U2: an open lead form is a five-step wizard, laid out as a form page (720px) rather than the list.
 shell.dataset.layout=key==='lead-forms'&&new URLSearchParams(location.search).get('form')?'form':settingsLayouts[key]||'list';
 shell.dataset.dirty='';
 const panel=shell.querySelector('#settings-panel');
 if(!panel.childElementCount){
  const shape=shell.dataset.layout==='form'?'settings':key==='home'?'cards':'table';
  panel.append(contentSkeleton(shape));
 }
 shell.dispatchEvent(new Event('cx:navigated'));
 return shell;
}
// Desktop (1024px and wider): the menu sits beside the rail and can be hidden. Narrower: it opens over the page.
function bindPilotSidebar(shell){
 const side=shell.querySelector('.cx-side'), scrim=shell.querySelector('.cx-scrim'), opener=shell.querySelector('[data-cx-open]');
 const narrow=matchMedia('(max-width:1023px)');
 let open=!narrow.matches&&sessionStorage.getItem('labbily.settings.menu')!=='0';
 const paint=()=>{
  shell.dataset.menu=open?'open':'closed';
  shell.dataset.overlay=narrow.matches?'1':'';
  scrim.hidden=!(open&&narrow.matches);
  opener.setAttribute('aria-expanded',String(open));
  side.toggleAttribute('inert',!open);
 };
 const set=(value,{focus=false}={})=>{
  open=value;
  if(!narrow.matches)sessionStorage.setItem('labbily.settings.menu',open?'1':'0');
  paint();
  if(focus)(open?side.querySelector('[aria-current=page]')||side.querySelector('a'):opener).focus();
 };
 opener.onclick=()=>set(!open,{focus:true});
 shell.querySelector('[data-cx-close]').onclick=()=>set(false,{focus:true});
 scrim.onclick=()=>set(false,{focus:true});
 side.addEventListener('keydown',e=>{if(e.key==='Escape'&&narrow.matches&&open){e.stopPropagation();set(false,{focus:true})}});
 side.addEventListener('click',e=>{
  const toggle=e.target.closest('.cx-toggle');
  if(toggle){
   const sub=shell.querySelector('#'+toggle.getAttribute('aria-controls')),expanded=toggle.getAttribute('aria-expanded')!=='true';
   toggle.setAttribute('aria-expanded',String(expanded));sub.hidden=!expanded;
   const state=pilotGroupState();state[toggle.dataset.group]=expanded;sessionStorage.setItem('labbily.settings.open',JSON.stringify(state));
   return;
  }
  // A link chosen from the overlay closes it; the page keeps focus management from the router.
  if(e.target.closest('a[href]')&&narrow.matches){open=false;paint()}
 });
 narrow.addEventListener('change',()=>{open=!narrow.matches&&sessionStorage.getItem('labbily.settings.menu')!=='0';paint()});
 paint();
}

// Organization / General: profile, contact and location, and the danger zone. One form, one save.
const industryNames={retail:sv('التجزئة','Retail'),store:sv('متجر إلكتروني','Online store'),food:sv('المطاعم والأغذية','Food and restaurants'),health:sv('الصحة والعيادات','Health and clinics'),
 beauty:sv('التجميل والعناية','Beauty and wellness'),education:sv('التعليم والتدريب','Education and training'),property:sv('العقارات','Real estate'),travel:sv('السفر والضيافة','Travel and hospitality'),
 automotive:sv('السيارات','Automotive'),finance:sv('الخدمات المالية','Financial services'),technology:sv('التقنية والبرمجيات','Technology and software'),logistics:sv('الشحن والخدمات اللوجستية','Shipping and logistics'),
 professional:sv('الخدمات المهنية','Professional services'),nonprofit:sv('غير ربحي','Non-profit'),government:sv('جهة حكومية','Government'),other:sv('أخرى','Other')};
const teamSizeNames={'1':sv('شخص واحد','Just me'),'2-10':sv('2 إلى 10','2–10 people'),'11-50':sv('11 إلى 50','11–50 people'),'51+':sv('أكثر من 50','More than 50')};
const organizationErrors={invalid_timezone:['timezone',sv('اختر منطقة زمنية من القائمة.','Choose a timezone from the list.')],
 invalid_industry:['industry',sv('اختر النشاط من القائمة.','Choose an industry from the list.')],invalid_team_size:['team_size',sv('اختر حجم الفريق من القائمة.','Choose a team size from the list.')],
 invalid_country:['country',sv('اختر الدولة من القائمة.','Choose a country from the list.')],invalid_phone:['phone_local',sv('أدخل رقمًا دوليًا صحيحًا يبدأ برمز الدولة.','Enter a valid number for the selected country code.')],
 invalid_website:['website',sv('أدخل عنوان موقع يبدأ بـ https:// أو اتركه فارغًا.','Enter a website address such as https://example.com, or leave it empty.')]};
async function organizationGeneral(panel){
 const org=await api('/v2/workspace/organization');
 if(!panel.isConnected)return;
 const {options}=org, dial=new Map(options.countries);
 const names=lang=>{try{const d=new Intl.DisplayNames([lang],{type:'region'});return code=>{try{return d.of(code)||code}catch{return code}}}catch{return code=>code}};
 const countryName=names(LANG),otherName=names(LANG==='ar'?'en':'ar');
 const countries=[...options.countries].map(([code])=>[code,countryName(code)]).sort((a,b)=>a[1].localeCompare(b[1],LANG));
 const country=org.country||org.suggested.country||'';
 // F01: the dialling code is chosen by country (ISO 3166), never by the code alone: +1, +7 and +44 are shared.
 // R03: the phone's country is stored (phone_country). A number saved before that keeps the organization's country when
 // its code matches, or the one country that owns its code; a shared code (+1, +7, +44 ...) with no stored choice shows
 // no country until one is picked, and the number itself is kept as it was.
 const codes=[...new Set(options.countries.map(([,d])=>d))].sort((a,b)=>b.length-a.length);
 const owners=code=>options.countries.filter(([,d])=>d===code).map(([c])=>c);
 const digits=(org.phone||'').replace(/^\+/,'');
 const explicit=digits&&dial.has(org.phone_country)&&digits.startsWith(dial.get(org.phone_country))?org.phone_country:'';
 const stored=explicit?dial.get(explicit):digits&&(dial.get(org.country)&&digits.startsWith(dial.get(org.country))?dial.get(org.country):codes.find(c=>digits.startsWith(c))||'');
 const phoneCountry=digits?explicit||(stored&&dial.get(org.country)===stored?org.country:owners(stored).length===1?owners(stored)[0]:''):(dial.has(country)?country:'');
 const ambiguous=Boolean(digits&&!phoneCountry);
 const local=digits?digits.slice((stored||'').length):'';
 const flagOption=([code,name],value,short)=>'<option value="'+code+'" data-flag="'+code+'"'+(short?' data-short="+'+dial.get(code)+'"':'')
  +' data-keywords="'+esc(otherName(code)+' '+code+' '+dial.get(code))+'"'+(code===value?' selected':'')+'>'+esc(name)+(short?' \u2066+'+dial.get(code)+'\u2069':'')+'</option>';
 const zones=[...new Set([org.timezone,...(Intl.supportedValuesOf?.('timeZone')||[])])];
 const offset=zone=>{try{return new Intl.DateTimeFormat('en',{timeZone:zone,timeZoneName:'shortOffset'}).formatToParts(new Date()).find(p=>p.type==='timeZoneName').value}catch{return ''}};
 const choose=sv('اختر','Choose');
 const opt=(list,value)=>list.map(([v,l])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(l)+'</option>').join('');
 const fieldBox=(id,label,control,help='',full=false)=>'<div class="cx-field'+(full?' cx-full':'')+'"><label for="org-'+id+'">'+label+'</label>'+control
  +'<p class="cx-help" id="org-'+id+'-help">'+help+'</p><p class="cx-error" id="org-'+id+'-error" hidden></p></div>';
 const ctl=(id,attrs)=>'id="org-'+id+'" name="'+id+'" aria-describedby="org-'+id+'-help org-'+id+'-error" '+attrs;
 const suggested=s=>org.suggested[s]?' '+sv('اقتُرحت من إجابات التسجيل؛ احفظ لتأكيدها.','Suggested from your sign-up answers; save to confirm.'):'';
 panel.innerHTML='<form class="cx-stack" id="org-form" novalidate>'
  +'<section class="cx-card" aria-labelledby="org-profile-title"><h2 id="org-profile-title">'+sv('ملف المؤسسة','Organization profile')+'</h2>'
  +'<p class="cx-card-lede">'+sv('يظهر الاسم لأعضاء الفريق وفي الفواتير.','The name is shown to your team and on invoices.')+'</p><div class="cx-grid">'
  +fieldBox('name',sv('اسم المؤسسة','Organization name'),'<input '+ctl('name','required maxlength="120" autocomplete="organization"')+' value="'+esc(org.name)+'">','',true)
  +fieldBox('industry',sv('النشاط','Industry'),'<select '+ctl('industry','')+'><option value="">'+choose+'</option>'+opt(options.industries.map(i=>[i,industryNames[i]||i]),org.industry)+'</select>')
  +fieldBox('team_size',sv('حجم الفريق','Team size'),'<select '+ctl('team_size','')+'><option value="">'+choose+'</option>'+opt(options.team_sizes.map(t=>[t,teamSizeNames[t]||t]),org.team_size||org.suggested.team_size||'')+'</select>',suggested('team_size'))
  +'</div></section>'
  +'<section class="cx-card" aria-labelledby="org-contact-title"><h2 id="org-contact-title">'+sv('التواصل والموقع','Contact and location')+'</h2>'
  +'<p class="cx-card-lede">'+sv('بيانات تواصل المؤسسة، لا تُرسل إلى العملاء تلقائيًا.','How to reach the organization. Not sent to customers automatically.')+'</p><div class="cx-grid">'
  +fieldBox('country',sv('الدولة','Country'),'<select '+ctl('country','data-search')+'><option value="">'+choose+'</option>'+countries.map(c=>flagOption(c,country,false)).join('')+'</select>',suggested('country'),true)
  +'<div class="cx-field"><span class="cx-label" id="org-phone-label">'+sv('رقم الهاتف','Phone')+'</span><div class="cx-phone" role="group" aria-labelledby="org-phone-label">'
  +'<select id="org-phone_code" name="phone_code" data-search aria-label="'+sv('رمز الاتصال الدولي','International dialling code')+'"><option value="">'+sv('الرمز','Code')+'</option>'+countries.map(c=>flagOption(c,phoneCountry,true)).join('')+'</select>'
  +'<input id="org-phone_local" name="phone_local" type="tel" inputmode="tel" dir="ltr" maxlength="15" autocomplete="tel-national" aria-labelledby="org-phone-label" aria-describedby="org-phone_local-help org-phone_local-error" value="'+esc(local)+'"></div>'
  +'<p class="cx-help" id="org-phone_local-help">'+(ambiguous?sv('اختر دولة هذا الرقم؛ الرمز ','Choose the country for this number; ')+'<bdi dir="ltr">+'+esc(stored)+'</bdi>'+sv(' مشترك بين عدة دول.',' is shared by several countries.'):sv('اختياري. يُحفظ بالصيغة الدولية.','Optional. Saved in international format.'))+'</p><p class="cx-error" id="org-phone_local-error" hidden></p></div>'
  +fieldBox('website',sv('الموقع الإلكتروني','Website'),'<input '+ctl('website','type="url" dir="ltr" inputmode="url" maxlength="200" placeholder="https://example.com" autocomplete="url"')+' value="'+esc(org.website)+'">',sv('اختياري.','Optional.'))
  +fieldBox('timezone',sv('المنطقة الزمنية','Timezone'),'<select '+ctl('timezone','')+'>'+opt(zones.map(z=>[z,z.replaceAll('_',' ')+' ('+offset(z)+')']),org.timezone)+'</select>',
   sv('تُعرض التواريخ ومواعيد المهام وساعات العمل والتقارير بهذه المنطقة لكل الأعضاء.','Dates, task times, business hours and reports use this timezone for everyone.'),true)
  +'</div></section>'
  +'<div class="cx-savebar"><p class="cx-state" role="status" aria-live="polite"></p><button type="button" class="cx-btn cx-secondary" data-org-cancel disabled>'+sv('تجاهل التغييرات','Discard changes')+'</button>'
  +'<button type="submit" class="cx-btn cx-primary" disabled>'+sv('حفظ التغييرات','Save changes')+'</button></div>'
  +'<section class="cx-card cx-danger" aria-labelledby="org-danger-title"><h2 id="org-danger-title">'+sv('منطقة الخطر','Danger zone')+'</h2>'
  +'<p>'+sv('حذف بيانات المؤسسة يوقف وصول كل الأعضاء ويحذف المحادثات وجهات الاتصال والقوالب بعد فترة الاحتفاظ القانونية، ولا يمكن التراجع عنه.','Deleting the organization’s data ends access for every member and removes conversations, contacts and templates after the legal retention period. It cannot be undone.')+'</p>'
  +'<p class="cx-help">'+sv('يتم ذلك بطلب موثّق بكلمة المرور من صفحة الخصوصية وحذف البيانات، ويمكنك متابعة حالته هناك.','This is a password-confirmed request on the Privacy and deletion page, where you can follow its status.')+'</p>'
  +'<a class="cx-btn cx-danger-link" href="'+workspaceHref('privacy')+'?lang='+LANG+'">'+sv('طلب حذف بيانات المؤسسة','Request organization data deletion')+'</a></section>'
  +'</form>';
 const form=panel.querySelector('form'), state=form.querySelector('.cx-state'), submit=form.querySelector('[type=submit]'), cancel=form.querySelector('[data-org-cancel]');
 const shell=panel.closest('.settings-shell');
 const read=()=>{const d=formData(form);return {name:d.name.trim(),industry:d.industry,team_size:d.team_size,country:d.country,timezone:d.timezone,website:d.website.trim(),
  ...phoneValue(d)}};
 // A number whose country was never chosen (ambiguous shared code) is kept unchanged until a country is picked.
 function phoneValue(d){
  const number=d.phone_local.replace(/\D/g,'').replace(/^0+/,'');
  if(!number)return {phone:'',phone_country:''};
  if(dial.has(d.phone_code))return {phone:'+'+dial.get(d.phone_code)+number,phone_country:d.phone_code};
  return {phone:ambiguous&&number===local?org.phone:'+'+number,phone_country:''};
 }
 let saved=JSON.stringify(read());
 // Suggestions are not saved yet, so a page that shows one starts with something to save.
 if(org.suggested.country||org.suggested.team_size)saved=JSON.stringify({...read(),country:org.country,team_size:org.team_size});
 const clearErrors=()=>form.querySelectorAll('.cx-error').forEach(e=>{e.hidden=true;e.textContent='';const input=form.querySelector('#'+e.id.replace(/-error$/,''));input?.removeAttribute('aria-invalid')});
 const showError=(name,text)=>{const box=form.querySelector('#org-'+name+'-error'),input=form.querySelector('#org-'+name);box.textContent=text;box.hidden=false;input?.setAttribute('aria-invalid','true');return input};
 const sync=()=>{
  const dirty=JSON.stringify(read())!==saved;
  submit.disabled=cancel.disabled=!dirty||form.getAttribute('aria-busy')==='true';
  form.dataset.state=dirty?'dirty':form.dataset.state==='dirty'?'':form.dataset.state||'';
  if(dirty)state.textContent=sv('لديك تغييرات لم تُحفظ.','You have unsaved changes.');
  else if(form.dataset.state!=='saved'&&form.dataset.state!=='error')state.textContent='';
  if(shell)shell.dataset.dirty=dirty?'1':'';
 };
 form.addEventListener('input',sync);form.addEventListener('change',sync);
 // Picking a country offers its calling code while no number has been typed and no code was chosen by hand;
 // a chosen code never resets the country, and neither rewrites the number.
 let manualCode=!!digits;
 form.elements.phone_code.addEventListener('change',e=>{if(!e.detail?.auto)manualCode=true});
 form.elements.country.addEventListener('change',()=>{const c=form.elements.country.value;if(dial.has(c)&&!manualCode&&!form.elements.phone_local.value.trim()){form.elements.phone_code.value=c;form.elements.phone_code.dispatchEvent(new CustomEvent('change',{bubbles:true,detail:{auto:true}}))}});
 cancel.onclick=()=>{form.dataset.state='';organizationGeneral(panel)};
 form.addEventListener('submit',async e=>{
  e.preventDefault();e.stopPropagation();
  if(form.getAttribute('aria-busy')==='true')return;
  clearErrors();
  const data=read();
  if(!data.name){showError('name',sv('اكتب اسم المؤسسة.','Enter the organization name.')).focus();form.dataset.state='error';state.textContent=sv('راجع الحقول المظللة.','Check the highlighted fields.');return}
  if(data.phone&&((!dial.has(form.elements.phone_code.value)&&data.phone!==org.phone)||!data.phone.match(/^\+\d{8,15}$/))){showError('phone_local',organizationErrors.invalid_phone[1]).focus();form.dataset.state='error';state.textContent=sv('راجع الحقول المظللة.','Check the highlighted fields.');return}
  form.setAttribute('aria-busy','true');form.dataset.state='saving';state.textContent=sv('جارٍ الحفظ…','Saving…');submit.disabled=cancel.disabled=true;
  try{
   const r=await send('/v2/workspace/organization','PUT',data);
   if(typeof me!=='undefined'&&me)me.timezone=r.timezone;
   form.removeAttribute('aria-busy');
   if(!panel.isConnected)return;
   form.elements.name.value=r.name;form.elements.website.value=r.website;
   saved=JSON.stringify(read());form.dataset.state='saved';
   state.textContent=sv('حُفظت إعدادات المؤسسة.','Organization settings saved.');
   paintWorkspaceName();
  }catch(err){
   form.removeAttribute('aria-busy');
   const known=organizationErrors[err.code||err.message];
   if(known)showError(known[0],known[1]).focus();
   form.dataset.state='error';state.textContent=known?sv('راجع الحقول المظللة.','Check the highlighted fields.'):serviceError(err);
  }
  sync();
 });
 sync();
}
