'use strict';
const settingsGroups=[
 [sv('المؤسسة','Organization'),'team',[
  ['organization',sv('عام','General'),sv('اسم المؤسسة والمنطقة الزمنية','Organization name and time zone')],
  ['members',sv('الأعضاء','Members'),sv('الحسابات والأدوار وحالة الوصول','Accounts, roles and access')],
  ['teams',sv('الفرق','Teams'),sv('توزيع أعضاء المؤسسة على فرق العمل','Organize colleagues into teams')],
  ['access',sv('الوصول إلى القنوات','Channel access'),sv('القنوات التي يراها كل عضو أو فريق','Which members and teams can use each channel')],
  ['hours',sv('ساعات العمل','Business hours'),sv('أيام الدوام ومواعيد الاستجابة بتوقيت الرياض','Working days and hours in Riyadh')]]],
 [sv('جهات الاتصال','Contacts'),'contacts',[
  ['stages',sv('مراحل جهات الاتصال','Contact stages'),sv('مراحل المسار المعروضة في لوحة العملاء','Stages used by the contact board')],
  ['fields',sv('حقول العملاء المخصصة','Custom contact fields'),sv('الخصائص التي تظهر في ملف العميل','Properties shown on each contact profile')],
  ['tags',sv('الوسوم','Tags'),sv('قائمة الوسوم الموحدة وألوانها','Shared tag list and colors')]]],
 [sv('صندوق الوارد','Inbox'),'messages',[
  ['replies',sv('الردود السريعة','Quick replies'),sv('رسائل محفوظة متاحة لموظفي المحادثات','Saved messages for the conversation composer')],
  ['notifications',sv('إعدادات الإشعارات','Notifications'),sv('تنبيهات الإشارة إليك في ملاحظات الفريق','Mentions in internal notes')]]],
 [sv('مدير واتساب','WhatsApp manager'),'integrations',[
  ['templates',sv('قوالب واتساب','WhatsApp templates'),sv('المسودات والقوالب المتزامنة مع Meta','Local drafts and templates synchronized from Meta')],
  ['library',sv('مكتبة القوالب','Template library'),sv('نماذج رسائل قابلة للتخصيص حسب النشاط','Industry-specific message starters')]]],
 [sv('التكاليف والاستهلاك','Costs and usage'),'analytics',[
  ['costs',sv('استهلاك رسائل Meta','Meta messaging costs'),sv('حجم الرسائل وتكلفتها من حساب واتساب للأعمال','Volume and costs from the WhatsApp business account')],
  ['ai-costs',sv('تكلفة الذكاء الاصطناعي','AI costs'),sv('الاستخدام المقاس وتقدير التكلفة لهذا الشهر','Metered usage and estimated costs for this month')]]]
];
function settingsHref(key){const url=new URL('/app/settings',location.origin);url.searchParams.set('section',key);url.searchParams.set('lang',LANG);return url.pathname+url.search}
const settingLink=(key,label)=>'<a href="'+settingsHref(key)+'">'+esc(label)+'</a>';
function messagePreview(body){return '<div class="wa-preview"><div class="wa-bubble" dir="auto">'+esc(body).replace(/\{\{\d+\}\}/g,v=>'<mark>'+v+'</mark>')+'</div></div>'}
function templateEditor(t,existing=false){
 modal(existing?sv('تعديل المسودة','Edit draft'):sv('استخدام النموذج','Use template'),
 (existing?'<p class="full"><bdi>'+esc(t.name)+'</bdi> · '+esc(t.language)+'</p>':field('name',sv('اسم القالب بالحروف اللاتينية','Template identifier'),'text',t.name)+select('language',sv('لغة القالب','Template language'),[['ar','العربية'],['en','English']],t.language))+
 select('category',sv('فئة الرسالة','Category'),[['UTILITY',sv('خدمي','Utility')],['MARKETING',sv('تسويقي','Marketing')]],t.category)+area('body',sv('نص الرسالة','Message body'),t.body),
 d=>send('/v2/workspace/template-drafts'+(existing?'/'+t.id:''),existing?'PUT':'POST',{...d,name:d.name||t.name,language:d.language||t.language}));
 dialog.querySelector('textarea').maxLength=1024;
}
function templateLibrary(panel){
 let group='',query='';
 panel.innerHTML='<div class="library-layout"><nav class="industry-list"></nav><section><input class="search" type="search" id="template-search" aria-label="'+sv('بحث في القوالب','Search templates')+'" placeholder="'+sv('ابحث باسم النموذج أو نص الرسالة…','Search names and messages…')+'"><div class="library-cards"></div></section></div>';
 const nav=panel.querySelector('nav'),grid=panel.querySelector('.library-cards');
 const all=industryCatalog.flatMap(([id,label,items])=>items.map(([name,title,body,marketing])=>({id,label,name,title,body,category:marketing?'MARKETING':'UTILITY',language:'ar'})));
 function draw(){
  nav.innerHTML=[['',sv('كل الأنشطة','All industries'),all],...industryCatalog].map(([id,label,items])=>'<button class="light" data-industry="'+id+'" aria-pressed="'+(group===id)+'">'+label+' <small>'+items.length+'</small></button>').join('');
  nav.querySelectorAll('button').forEach(b=>b.onclick=()=>{group=b.dataset.industry;draw()});
  const filtered=all.filter(t=>(!group||t.id===group)&&(t.title+' '+t.name+' '+t.body).toLowerCase().includes(query));
  grid.innerHTML=filtered.map(t=>'<article class="template-card"><small>'+t.label+' · '+(t.category==='UTILITY'?sv('خدمي','Utility'):sv('تسويقي','Marketing'))+' · AR</small><h3>'+t.title+'</h3><bdi>'+t.name+'</bdi>'+messagePreview(t.body)+'<button data-model="'+t.name+'">'+sv('استخدم النموذج','Use template')+'</button></article>').join('')||empty(sv('لا توجد قوالب مطابقة','No matching templates'));
  grid.querySelectorAll('[data-model]').forEach(b=>b.onclick=()=>templateEditor(all.find(t=>t.name===b.dataset.model)));
 }
 panel.querySelector('input').oninput=e=>{query=e.target.value.trim().toLowerCase();draw()};draw();
}
async function workspaceSettings(main){
 const key=new URLSearchParams(location.search).get('section')||'home';
 const match=settingsGroups.flatMap(g=>g[2]).find(i=>i[0]===key);
 const home=sv('إعدادات مساحة العمل','Workspace settings');
 let shell=main.querySelector('.settings-shell');
 if(!shell){
  main.innerHTML='<div class="settings-shell"><aside id="settings-navigation" class="settings-nav"><h2>'+sv('الإعدادات','Settings')+'</h2>'+settingLink('home',sv('الرئيسية','Settings home'))+
   settingsGroups.map(([label,symbol,items])=>'<details><summary>'+icon(symbol)+label+'</summary>'+items.map(([id,title])=>settingLink(id,title)).join('')+'</details>').join('')+
   '</aside><section class="settings-content"><header><button id="settings-toggle" aria-controls="settings-navigation" type="button" class="light" aria-label="'+sv('تبديل الشريط الجانبي الفرعي','Toggle settings sidebar')+'">'+icon('sidebar')+'</button><h1></h1></header><section id="settings-panel"></section></section></div>';
  shell=main.firstElementChild;
  const toggle=shell.querySelector('#settings-toggle');
  function collapse(value){
   shell.classList.toggle('settings-collapsed',value);
   toggle.setAttribute('aria-expanded',String(!value));
  }
  const preference=sessionStorage.getItem('labbily.settings.collapsed');
  collapse(preference===null ? matchMedia('(max-width:760px)').matches && !!match : preference==='1');
  toggle.onclick=()=>{
   const collapsed=!shell.classList.contains('settings-collapsed');
   collapse(collapsed);
   sessionStorage.setItem('labbily.settings.collapsed',collapsed?'1':'0');
  };
 }
 const panel=shell.querySelector('#settings-panel');
 shell.querySelector('header h1').textContent=match?.[1]||home;
 const current=settingsHref(match ? key : 'home');
 for(const link of shell.querySelectorAll('#settings-navigation a')){
  if(link.getAttribute('href')===current){
   link.setAttribute('aria-current','page');
   const group=link.closest('details');
   if(group) group.open=true;
  }else link.removeAttribute('aria-current');
 }
 if(!match){
  panel.innerHTML=settingsGroups.map(([group,symbol,items])=>'<section class="settings-group"><h2>'+group+'</h2><div class="catalog-grid">'+items.map(([id,name,desc])=>'<a class="settings-tile" href="'+settingsHref(id)+'"><span class="tile-icon">'+icon(settingIcons[id])+'</span><span><strong>'+name+'</strong><small>'+desc+'</small></span>'+icon('arrow')+'</a>').join('')+'</div></section>').join('');return;
 }
 if(key==='library'){
  await loadChunk('template-library');
  if(panel.isConnected) templateLibrary(panel);
  return;
 }
 if(key==='members'){await teamView(panel);return}
 const save=sv('حفظ التغييرات','Save changes');
 function action(id,fn){panel.querySelector('#'+id).onclick=studioActions(panel,fn)}
 if(key==='organization'){
  const org=await api('/v2/workspace/organization');panel.innerHTML=studioForm('org-form',field('name',sv('اسم المؤسسة','Organization name'),'text',org.name)+'<p><bdi>'+esc(org.timezone)+'</bdi></p>',save);
  bindForm(panel.querySelector('form'),async d=>{await send('/v2/workspace/organization','PUT',d);toast(sv('تم حفظ اسم المؤسسة','Organization name saved'))});return;
 }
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
  panel.querySelectorAll('[data-remove-tag]').forEach(b=>b.onclick=async()=>{const t=data.items.find(x=>x.id===b.dataset.removeTag);if(!confirm(sv('حذف الوسم «'+t.name+'» من القائمة ومن جهات الاتصال؟ لن تُحذف جهات الاتصال نفسها.','Delete “'+t.name+'” from the list and from contacts? The contacts themselves stay.')))return;try{await send('/v2/workspace/tags/'+t.id,'DELETE',{});toast(sv('حُذف الوسم','Tag deleted'));await renderDashboard(currentView)}catch(e){toast(e.message)}});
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
  const [templates,drafts,readiness]=await Promise.all([api('/v2/templates'),api('/v2/workspace/template-drafts'),api('/v2/meta/readiness')]);
  const connections=readiness.connections||[];

  const names=new Map(accounts.map(a=>[a.id,a.label]));
  const accountTemplates='<section id="account-template-list"><h2>'+sv('قوالب الحساب','Account templates')+'</h2>'+
   filterBar(sv('فلاتر القوالب','Template filters'),searchField('search-templates',sv('بحث في القوالب','Search templates'))+
   select('template-account',sv('الحساب','Account'),[['',sv('كل الحسابات','All accounts')],...names]))+
   table([sv('الاسم','Name'),sv('الحساب','Account'),sv('اللغة','Language'),sv('الحالة لدى Meta','Meta status'),sv('آخر مزامنة','Last sync')],
   templates.map(t=>`<tr data-account="${esc(t.account_id)}"><td>${esc(t.name)}</td><td>${esc(names.get(t.account_id)||'—')}</td><td>${esc(t.language)}</td><td>${uiBadge(t.status)}</td><td>${epoch(t.checked_at)}</td></tr>`))+'</section>';
  panel.innerHTML='<div class="setting-block">'+(accounts.length?studioForm('sync-templates',accountSelect+field('business_account_id',sv('معرّف حساب واتساب للأعمال (WABA)','WhatsApp business account ID')),sv('مزامنة من Meta','Sync from Meta')):noAccount)+'</div>'+
   accountTemplates+'<h2>'+sv('مسودات المؤسسة','Workspace drafts')+'</h2>'+
   settingLink('library',sv('اختيار نموذج من المكتبة','Choose from the library'))+
   table([sv('الاسم','Name'),sv('النص','Body'),''],drafts.map(d=>`<tr><td>${esc(d.name)}</td><td>${esc(d.body)}</td><td><button class="light" data-draft="${esc(d.id)}">${sv('تعديل','Edit')}</button> ${connections.length?`<button class="light" data-review="${esc(d.id)}">${sv('إرسال للمراجعة','Submit for review')}</button>`:''}</td></tr>`));
  const synced=panel.querySelector('#account-template-list');
  wireTableFilters(synced,'search-templates',sv('لا توجد قوالب متزامنة مطابقة','No matching synchronized templates'),[[synced.querySelector('[name=template-account]'),'account']]);
  const form=panel.querySelector('form');if(form){
   const fill=()=>{form.elements.business_account_id.value=connections.find(c=>c.account_id===form.elements.account.value)?.business_account_id||''};
   form.elements.account.onchange=fill;fill();
  }
  panel.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>{
   const draft=drafts.find(d=>d.id===b.dataset.review),params=[...new Set(draft.body.match(/\{\{\d+\}\}/g)||[])].sort((a,b)=>Number(a.slice(2,-2))-Number(b.slice(2,-2)));
   modal(sv('إرسال القالب إلى Meta للمراجعة','Submit template to Meta for review'),select('account_id',sv('الحساب','Account'),connections.map(c=>[c.account_id,c.label]))+messagePreview(draft.body)+params.map((v,i)=>field('sample'+i,sv('مثال للمتغير','Example for')+' '+v)).join(''),async d=>{const out=await send('/v2/workspace/template-drafts/'+draft.id+'/submit','POST',{account_id:d.account_id,examples:params.map((_,i)=>d['sample'+i])});toast(esc(out.status))});
  });
  if(form)bindForm(form,async d=>{const r=await send('/v2/accounts/'+d.account+'/templates/sync','POST',{business_account_id:d.business_account_id});toast(sv('تمت مزامنة القوالب','Templates synchronized')+' · '+r.count);if(panel.isConnected) await renderDashboard('settings')});
  panel.querySelectorAll('[data-draft]').forEach(b=>b.onclick=()=>templateEditor(drafts.find(d=>d.id===b.dataset.draft),true));return;
 }
 if(key==='costs'){
  panel.innerHTML=costLinks()+'<div class="setting-block"><p>'+sv('التكلفة التقريبية لحساب واتساب للأعمال كما ترد من Meta بعملة الحساب.','Estimated cost for the business account, reported by Meta in its account currency.')+'</p>'+(accounts.length?studioForm('read-costs',accountSelect+select('days',sv('الفترة','Period'),[['7',sv('آخر 7 أيام','Last 7 days')],['30',sv('آخر 30 يومًا','Last 30 days')]]),sv('جلب الاستهلاك','Load usage')):noAccount)+'</div><div id="cost-results" aria-live="polite"></div>';
  const form=panel.querySelector('form');if(form)bindForm(form,async d=>{const out=panel.querySelector('#cost-results');out.replaceChildren(loadingStatus(sv('جارٍ تحميل تكلفة Meta','Loading Meta costs')));
   let r;
   try{r=await api('/v2/workspace/accounts/'+d.account+'/costs?days='+d.days)}
   finally{out.replaceChildren()}
   out.innerHTML=r.points.length?table([sv('اليوم','Day'),sv('عدد الرسائل','Volume'),sv('التكلفة','Cost')+' '+esc(r.currency||'')],r.points.map(p=>'<tr><td>'+esc(epoch(p.start))+'</td><td>'+esc(p.volume??'—')+'</td><td>'+esc(p.cost??'—')+'</td></tr>')):empty(sv('لم تُرجع Meta بيانات لهذه الفترة','Meta returned no data for this period'))});return;
 }
}

async function notificationSettings(panel){
 const c=await api('/v2/workspace/notifications'),hours=[['',sv('بدون كتم مجدول','No quiet period')],...Array.from({length:24},(_,h)=>[String(h),String(h).padStart(2,'0')+':00'])];
 panel.innerHTML=studioForm('notification-prefs',select('mentions',sv('إشعارات الإشارة إليّ في الملاحظات الداخلية','Notify me about mentions in internal notes'),[['yes',sv('مفعلة','On')],['no',sv('مكتومة','Muted')]],c.mentions?'yes':'no')+
 select('quiet_start',sv('بداية ساعات الهدوء · الرياض','Quiet hours start · Riyadh'),hours,String(c.quiet_start??''))+select('quiet_end',sv('نهاية ساعات الهدوء · الرياض','Quiet hours end · Riyadh'),hours,String(c.quiet_end??''))
 +select('mute',sv('كتم التنبيهات مؤقتًا (يبقى العدّاد محدّثًا)','Mute alerts for a while (counts stay updated)'),[['keep',c.muted_until*1000>Date.now()?sv('مكتومة حتى ','Muted until ')+date(c.muted_until*1000):sv('غير مكتومة','Not muted')],['0',sv('إلغاء الكتم','Unmute')],['3600',sv('ساعة','1 hour')],['28800',sv('8 ساعات','8 hours')],['86400',sv('يوم','1 day')],['604800',sv('أسبوع','1 week')]],'keep'),sv('حفظ التفضيلات','Save preferences'));
 bindForm(panel.querySelector('form'),async d=>{await send('/v2/workspace/notifications','PUT',{mentions:d.mentions==='yes',quiet_start:d.quiet_start===''?null:Number(d.quiet_start),quiet_end:d.quiet_end===''?null:Number(d.quiet_end),muted_until:d.mute==='keep'?(c.muted_until*1000>Date.now()?c.muted_until:0):d.mute==='0'?0:Math.floor(Date.now()/1000)+Number(d.mute)});toast(sv('حُفظ تفضيلك','Preference saved'))});
}
