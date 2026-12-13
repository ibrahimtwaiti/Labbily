'use strict';
// P10-R R5: brand marks come only from channelBadge() (ui-components.js); other apps use a sprite icon.
const connectedChannelDetails=channelsView;
// P10.6: the base view and three integrations render in four network steps, then this directory reorganises them.
// Composing in a hidden staging element and revealing once removes the layout shift (Channels CLS 0.27). `main`
// becomes the real outlet after the reveal, so later handlers find their elements; a refresh from inside the chain
// passes the staging element back and is redirected to the outlet.
channelsView=async function(target){
 const outlet=target.composeTarget||target;
 let main=document.createElement('div');main.hidden=true;main.composeTarget=outlet;outlet.append(main);
 const reveal=()=>{const staging=main;main=outlet;outlet.replaceChildren(...staging.childNodes)};
 let apps=[];
 try{[,apps]=await Promise.all([connectedChannelDetails(main),api('/v2/apps').catch(()=>[])])}catch(error){main.remove();throw error}
 const grid=main.querySelector('.service-accounts');
 if(!grid){reveal();return}
 const headingEl=main.querySelector('.page-heading'),directory=document.createElement('div');
 directory.className='channel-directory';
 directory.innerHTML='<nav class="channel-nav" aria-label="'+sv('القنوات والتطبيقات','Channels and apps')+'"><h3>'+sv('القنوات والتطبيقات','Channels and apps')+'</h3>'+studioButton('channel-apps',sv('دليل التطبيقات','App directory'))+studioButton('channel-accounts',sv('الحسابات والتشغيل','Accounts and operations'))+'</nav><section class="channel-apps"><header class="studio-tools"><h2>'+sv('التطبيقات','Apps')+'</h2><label class="control-search">'+icon('search')+'<input class="search" type="search" id="app-search" aria-label="'+sv('بحث في التطبيقات','Search apps')+'" placeholder="'+sv('ابحث عن تطبيق…','Search apps…')+'"></label></header></section>';
 const sections=Array.from(main.children).filter(el=>el!==headingEl&&el!==grid);
 const setupPanels=['#meta-prepare','#facebook-prepare','#instagram-connect'].map(s=>main.querySelector(s)?.closest('section'));
 main.prepend(headingEl,directory);
 const catalog=directory.querySelector('.channel-apps'),nav=directory.querySelector('nav');
 const ops=document.createElement('section');ops.className='channel-operations';directory.append(ops);
 sections.filter(el=>!setupPanels.includes(el)).forEach(el=>ops.append(el));
 const detail=document.createElement('div');detail.className='channel-details';catalog.append(grid,detail);
 for(const panel of setupPanels)if(panel){panel.hidden=true;detail.append(panel)}
 const data=main.channelData||{accounts:[],capabilities:[]};
 // The settings chunk is not loaded on this route, so section links are built here.
 const sectionHref=key=>'/app/settings?section='+encodeURIComponent(key)+'&lang='+encodeURIComponent(LANG);
 const names={whatsapp:'WhatsApp Business',instagram:'Instagram',messenger:'Facebook Messenger',snapchat:'Snapchat',tiktok:'TikTok'};
 const selectors={whatsapp:'#meta-prepare',instagram:'#instagram-connect',messenger:'#facebook-prepare'};
 const about={
  whatsapp:sv('رسائل واتساب الرسمية في صندوق الوارد المشترك.','Official WhatsApp Business messages in the shared inbox.'),
  messenger:sv('رسائل صفحتك على فيسبوك تصل إلى صندوق الوارد.','Messages to your Facebook Page arrive in the inbox.'),
  instagram:sv('الرسائل المباشرة لحسابك الاحترافي.','Direct messages to your professional account.'),
  tiktok:sv('يحتاج موافقة TikTok على رسائل الأعمال، وهي غير متاحة بعد.','Needs TikTok Business Messaging approval, which is not available yet.'),
  snapchat:sv('لا يتيح Snapchat هنا رسائل خدمة العملاء؛ يُستخدم مصدرًا للإحالة فقط.','Snapchat offers no customer-service messages here; it is a referral source only.')
 };
 const live=key=>data.accounts.filter(a=>a.channel===key&&a.state!=='disconnected');
 const chip=(label,tone='')=>'<span class="status'+(tone?' '+tone:'')+'">'+esc(label)+'</span>';
 // One card shape for every app: mark and title side by side, a state chip, one line, then a stable action row.
 const card=({app,mark,title,text,state,actions=''})=>'<article class="app-card" data-app="'+esc(app)+'" data-state="'+esc(state[0])+'"><header class="app-card-head">'+mark
  +'<div class="app-card-title"><h4>'+esc(title)+'</h4>'+chip(state[1],state[2])+'</div></header><p>'+esc(text)+'</p>'+(actions?'<div class="app-card-foot">'+actions+'</div>':'')+'</article>';
 const appMark=symbol=>'<span class="app-mark">'+icon(symbol)+'</span>';
 const channelCards=['whatsapp','messenger','instagram','tiktok','snapchat'].filter(key=>data.capabilities.some(c=>c.channel===key)).map(key=>{
  const cap=data.capabilities.find(c=>c.channel===key),linked=live(key),n=linked.length;
  const mark=channelBadge(key,{size:'lg',decorative:true});
  if(!cap.messaging||!selectors[key])return card({app:key,mark,title:names[key],text:about[key],state:['unavailable',sv('غير متاح','Not available')]});
  const blocked=!n&&main.querySelector(selectors[key])?.disabled;
  const attention=linked.some(a=>['invalid','expired'].includes(a.token_health)||['invalid','expired'].includes(a.state));
  const state=attention?['attention',sv('يحتاج مراجعة','Needs attention'),'warning']:n?['connected',sv('متصل','Connected')+' · '+n,'success']
   :blocked?['blocked',sv('بانتظار إعداد مقدم الخدمة','Waiting for provider setup'),'warning']:['off',sv('غير متصل','Not connected')];
  return card({app:key,mark,title:names[key],text:about[key],state,actions:'<button type="button" data-connect="'+key+'"'+(n?' class="outline"':'')+'>'+(n?sv('إدارة الاتصال','Manage connection'):sv('إعداد الاتصال','Set up connection'))+'</button>'
   +(n?'<button type="button" class="outline" data-linked="'+key+'">'+sv('الحسابات','Accounts')+' · '+n+'</button>':'')});
 });
 const chats=live('webchat').length;
 const toolCards=[
  data.capabilities.some(c=>c.channel==='webchat')?card({app:'webchat',mark:channelBadge('webchat',{size:'lg',decorative:true}),title:sv('دردشة الموقع','Website chat'),
   text:sv('نافذة محادثة على موقعك تصل رسائلها إلى صندوق الوارد.','A chat window on your site whose messages reach the inbox.'),state:chats?['connected',sv('مفعّلة','Active')+' · '+chats,'success']:['off',sv('غير مفعّلة','Not set up')],
   actions:'<a class="button outline" href="'+sectionHref('webchat')+'">'+sv('إدارة دردشة الموقع','Manage website chat')+'</a>'}):'',
  card({app:'wa-widget',mark:channelBadge('whatsapp',{size:'lg',decorative:true}),title:sv('زر واتساب للموقع','Website WhatsApp button'),
   text:sv('زر عائم يجمع رقم الزائر ثم يفتح واتساب، أو رابط مباشر سريع.','A floating button that collects the visitor number, then opens WhatsApp, or a quick direct link.'),state:['tool',sv('أداة موقع','Site tool')],
   actions:'<a class="button" id="wa-widget-builder" href="'+sectionHref('wa-widget')+'">'+sv('فتح المنشئ','Open builder')+'</a>'+studioButton('wa-link-tool',sv('رابط مباشر','Direct link'))}),
  card({app:'lead-forms',mark:appMark('customers'),title:sv('نماذج العملاء المحتملين','Lead forms'),
   text:sv('استقبل العملاء من نماذج موقعك وZapier وMake دون تكرار.','Receive leads from your site forms, Zapier and Make without duplicates.'),state:['tool',sv('أداة موقع','Site tool')],
   actions:'<a class="button outline" href="'+sectionHref('lead-forms')+'">'+sv('إدارة النماذج','Manage forms')+'</a>'})
 ].join('');
 // R11: Google Calendar. Its state is the platform's (Google credentials) and this organization's switch; installing it
 // connects nobody: each member connects their own calendar from their account.
 const gcal=apps.find(a=>a.app==='google_calendar');
 const gcalState=!gcal?null:gcal.platform!=='available'?['unavailable',sv('بانتظار إعداد مقدم الخدمة','Waiting for provider setup'),'warning']
  :gcal.enabled?['installed',sv('مفعّل','On')+(gcal.connected_members!=null?' · '+gcal.connected_members+' '+sv('متصل','connected'):''),'success']:['available',sv('غير مفعّل','Not turned on')];
 const gcalCard=gcal?card({app:'google_calendar',mark:appMark('calendar'),title:sv('تقويم Google','Google Calendar'),
  text:gcal.platform!=='available'?sv('يحتاج مقدم الخدمة إلى إعداد عميل Google OAuth قبل التفعيل.','The service provider must set up the Google OAuth client before it can be turned on.')
   :sv('يضيف كل عضو مهامه إلى تقويمه ويستورد مواعيده كمهام خاصة، باتصاله وموافقته. التفعيل لا يربط أحدًا.','Each member adds their tasks to their own calendar and imports events as private tasks, with their own connection and consent. Turning it on connects nobody.'),
  state:gcalState,
  actions:gcal.platform!=='available'?'':(gcal.can_manage?'<button type="button"'+(gcal.enabled?' class="outline"':'')+' data-gcal-toggle="'+(gcal.enabled?'off':'on')+'">'+(gcal.enabled?sv('إيقاف للمؤسسة','Turn off for organization'):sv('تفعيل للمؤسسة','Turn on for organization'))+'</button>':'')
   +(gcal.enabled?'<a class="button outline" href="/app/account?lang='+esc(LANG)+'#calendar">'+sv('ربط تقويمي','Connect my calendar')+'</a>':'')}):'';
 const integrationCards=[
  gcalCard,
  card({app:'meta-data',mark:appMark('pulse'),title:sv('كتالوج Meta والإعلانات','Meta catalogue and ads'),
   text:sv('كتالوجات المنتجات وإعلانات العملاء المحتملين وتقارير الإعلانات من Meta.','Product catalogues, lead ads and ad reports from Meta.'),state:['tool',sv('تكامل','Integration')],
   actions:'<a class="button outline" href="/app/metadata?lang='+esc(LANG)+'">'+sv('فتح','Open')+'</a>'}),
  card({app:'developers',mark:appMark('api-connection'),title:sv('API و Webhooks','API and webhooks'),
   text:sv('مفاتيح محدودة الصلاحيات وأحداث موقعة لأنظمتك.','Scoped keys and signed events for your own systems.'),state:['tool',sv('تكامل','Integration')],
   actions:'<a class="button outline" href="'+sectionHref('api-keys')+'">'+sv('مفاتيح API','API keys')+'</a><a class="button outline" href="'+sectionHref('webhooks')+'">Webhooks</a>'})
 ].join('');
 const group=(id,title,body)=>'<section class="app-group" aria-labelledby="apps-'+id+'"><h3 id="apps-'+id+'">'+title+'</h3><div class="app-grid">'+body+'</div></section>';
 const groups=document.createElement('div');groups.className='app-groups';
 groups.innerHTML=group('channels',sv('قنوات المراسلة','Messaging channels'),channelCards.join(''))+group('site',sv('أدوات الموقع','Site tools'),toolCards)+group('integrations',sv('التكاملات','Integrations'),integrationCards);
 grid.replaceWith(groups);catalog.append(detail);
 const cards=[...groups.querySelectorAll('.app-card')];
 groups.querySelectorAll('[data-connect]').forEach(b=>b.onclick=()=>openConnector(b.dataset.connect));
 groups.querySelector('[data-gcal-toggle]')?.addEventListener('click',async e=>{
  const button=e.currentTarget,on=button.dataset.gcalToggle==='on';
  if(!on&&!await confirmDialog({title:sv('إيقاف تقويم Google للمؤسسة؟','Turn off Google Calendar for the organization?'),body:sv('تتوقف كل المزامنة لأعضاء هذه المؤسسة. لا تُحذف أحداث Google ولا المهام، وتبقى اتصالات الأعضاء حتى يفصلوها.','All syncing stops for this organization’s members. Google events and tasks are not deleted, and members’ connections stay until they disconnect.'),confirm:sv('إيقاف','Turn off'),danger:true}))return;
  button.disabled=true;
  try{await send('/v2/apps/google_calendar','PUT',{enabled:on});toast(on?sv('فُعّل تقويم Google للمؤسسة','Google Calendar turned on for the organization'):sv('أُوقف تقويم Google للمؤسسة','Google Calendar turned off for the organization'),'success');await renderDashboard(currentView)}
  catch(error){button.disabled=false;toast(serviceError(error),'error')}
 });
 groups.querySelectorAll('[data-linked]').forEach(b=>b.onclick=()=>{showApps(false);const input=main.querySelector('#account-search');if(input){input.value=b.dataset.linked;input.dispatchEvent(new Event('input'));input.focus()}});
 const guides={
  messenger:[[sv('صلاحية إدارة الصفحة','Page access'),sv('استخدم حساب فيسبوك الذي يدير الصفحة المطلوبة.','Use the Facebook account that manages the Page.')],[sv('اختيار الصفحة','Choose a Page'),sv('وافق على التفويض ثم حدّد صفحة العمل من الحسابات المتاحة.','Authorize access and choose your business Page.')],[sv('التحقق من الأحداث','Check events'),sv('فعّل الاشتراك ثم أرسل رسالة إلى الصفحة من حساب اختبار.','Subscribe to events and message the Page from a test account.')]],
  instagram:[[sv('حساب احترافي','Professional account'),sv('جهّز حساب الأعمال أو المنشئ المراد ربطه.','Use the business or creator account you want to connect.')],[sv('تفويض Instagram','Authorize Instagram'),sv('سجّل الدخول في نافذة Instagram وامنح الصلاحيات المطلوبة.','Sign in to Instagram and grant the requested permissions.')],[sv('اختبار الرسائل','Test messaging'),sv('أرسل رسالة إلى الحساب وافتح صندوق الوارد للتحقق من وصولها.','Message the account and check the inbox for delivery.')]]
 };
 function openConnector(key){
  const control=main.querySelector(selectors[key]),panel=control.closest('section');
  showApps(true);groups.hidden=true;catalog.querySelector('header').hidden=true;none.hidden=true;
  detail.hidden=false;panel.hidden=false;
  if(!panel.querySelector('.connector-header')){
   const header=document.createElement('header');header.className='connector-header';
   header.innerHTML=channelBadge(key,{size:'lg',decorative:true})+'<div><small>Meta Business</small><h2>'+names[key]+'</h2></div>'+studioButton('back-'+key,sv('دليل التطبيقات','App directory'));
   panel.querySelector('h2')?.remove();panel.prepend(header);header.querySelector('button').onclick=()=>{showApps(true);groups.querySelector('[data-connect='+key+']')?.focus()};
   if(guides[key]){const guide=document.createElement('ol');guide.className='connection-steps';guide.innerHTML=guides[key].map(([t,d],i)=>'<li><b>'+String(i+1).padStart(2,'0')+'</b><div><strong>'+t+'</strong><p>'+d+'</p></div></li>').join('');header.after(guide);
    if(control.disabled){const note=document.createElement('p');note.className='connector-note';note.textContent=sv('الخطوة المطلوبة من مدير مقدم الخدمة: تجهيز تطبيق القناة وعنوان العودة وإتاحة مساحة العمل.','The service provider must configure the channel app, its callback and workspace access.');guide.after(note)}
   }
  }
  panel.tabIndex=-1;panel.focus({preventScroll:true});headerIntoView(panel);
 }
 function headerIntoView(el){el.scrollIntoView({block:'start'})}
 // P9-R7: the WhatsApp website button has its own builder (settings); the quick direct link stays here.
 const widget=groups.querySelector('[data-app=wa-widget]');
 widget.querySelector('#wa-link-tool').onclick=()=>{
  const toNumber=v=>v.replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\s()-]/g,'').replace(/^(?:[+]|00)/,'');
  const build=f=>{const number=toNumber(f.elements.phone.value),text=f.elements.message.value.trim();if(!/^[1-9][0-9]{7,14}$/.test(number))return '';return 'https://wa.me/'+number+(text?'?text='+encodeURIComponent(text):'')};
  const dialog=openDrawer({title:sv('رابط واتساب مباشر','Direct WhatsApp link'),subtitle:sv('يفتح محادثة مع رقمك دون جمع رقم الزائر. للتحليلات وجمع الأرقام استخدم منشئ الزر.','Opens a chat with your number without collecting the visitor number. For analytics and number capture use the button builder.'),
   body:'<label class="field">'+sv('رقم واتساب مع رمز الدولة','WhatsApp number with country code')+'<input name="phone" type="tel" dir="ltr" inputmode="tel" required maxlength="24" placeholder="+966 50 123 4567"></label>'
    +'<label class="field full">'+sv('رسالة افتتاحية (اختياري)','Opening message (optional)')+'<textarea name="message" rows="3" dir="auto" maxlength="500"></textarea></label>'
    +'<div class="wa-link-result"><p class="wa-note" data-link-hint>'+sv('أدخل رقمًا صحيحًا يبدأ برمز الدولة لعرض الرابط.','Enter a valid number starting with the country code to see the link.')+'</p><div class="wa-preview" data-link-preview hidden><div class="wa-bubble" dir="auto" data-link-text></div></div><code dir="ltr" data-link-url hidden></code></div>',
   footer:'<span class="v3-actions"><button type="button" class="light" data-link-copy disabled>'+sv('نسخ الرابط','Copy link')+'</button><a class="button light" data-link-open target="_blank" rel="noopener noreferrer" hidden>'+sv('تجربة الرابط','Try the link')+'</a></span>'});
  const f=dialog.querySelector('form'),copy=dialog.querySelector('[data-link-copy]'),openLink=dialog.querySelector('[data-link-open]');
  const update=()=>{const url=build(f);dialog.querySelector('[data-link-hint]').hidden=!!url;dialog.querySelector('[data-link-url]').hidden=!url;dialog.querySelector('[data-link-url]').textContent=url;
   const text=f.elements.message.value.trim();dialog.querySelector('[data-link-preview]').hidden=!url||!text;dialog.querySelector('[data-link-text]').textContent=text;copy.disabled=!url;openLink.hidden=!url;if(url)openLink.href=url;dialog.markClean()};
  f.addEventListener('input',update);
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(build(f));toast(sv('نُسخ الرابط','Link copied'))}catch{toast(build(f))}};
 };
 const search=catalog.querySelector('input'),none=document.createElement('p');none.textContent=sv('لا توجد تطبيقات تطابق البحث','No matching apps');none.hidden=true;groups.after(none);
 search.oninput=()=>{const q=search.value.trim().toLowerCase();for(const c of cards)c.hidden=!!q&&!c.textContent.toLowerCase().includes(q);
  for(const g of groups.querySelectorAll('.app-group'))g.hidden=!g.querySelector('.app-card:not([hidden])');none.hidden=cards.some(c=>!c.hidden)};
 function showApps(show){
  catalog.hidden=!show;ops.hidden=show;detail.hidden=true;groups.hidden=false;catalog.querySelector('header').hidden=false;setupPanels.forEach(p=>{if(p)p.hidden=true});search.oninput();
  nav.querySelector('#channel-apps').setAttribute('aria-pressed',String(show));nav.querySelector('#channel-accounts').setAttribute('aria-pressed',String(!show));
 }
 nav.querySelector('#channel-apps').onclick=()=>showApps(true);nav.querySelector('#channel-accounts').onclick=()=>showApps(false);
 const add=main.querySelector('#service-add');if(add){add.textContent=sv('اختيار قناة','Choose channel');add.onclick=()=>{showApps(true);search.focus()}}
 showApps(true);
 reveal();
 const requested=new URLSearchParams(location.search).get('app');if(selectors[requested])openConnector(requested);
 else if(requested==='google_calendar')groups.querySelector('[data-app=google_calendar]')?.scrollIntoView({block:'center'});
};
