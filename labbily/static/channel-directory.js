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
 let apps=[],health=null,setup=null;
 try{[,apps,health,setup]=await Promise.all([connectedChannelDetails(main),api('/v2/apps').catch(()=>[]),api('/v2/channel-health').catch(()=>null),api('/v2/workspace-setup/draft').catch(()=>null)])}catch(error){main.remove();throw error}
 const grid=main.querySelector('.service-accounts');
 if(!grid){reveal();return}
 const headingEl=main.querySelector('.page-heading'),directory=document.createElement('div');
 directory.className='channel-directory';
 directory.innerHTML='<nav class="channel-nav" aria-label="'+sv('القنوات والتطبيقات','Channels and apps')+'"><h3>'+sv('القنوات والتطبيقات','Channels and apps')+'</h3>'+studioButton('channel-apps',sv('دليل التطبيقات','App directory'))+studioButton('channel-accounts',sv('الحسابات والتشغيل','Accounts and operations'))+'</nav><section class="channel-apps"><header class="studio-tools catalog-toolbar"><h2 class="visually-hidden">'+sv('التطبيقات','Apps')+'</h2><label class="control-search">'+icon('search')+'<input class="search" type="search" id="app-search" aria-label="'+sv('بحث في التطبيقات','Search apps')+'" placeholder="'+sv('ابحث عن تطبيق…','Search apps…')+'"></label></header></section>';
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
 // P13 owner review: one row shape for every app (catalogRow in channel-catalog.js).
 const card=catalogRow;
 const appMark=symbol=>'<span class="app-mark">'+icon(symbol)+'</span>';
 // Each channel appears once. Providers: Meta direct (when the service provider shows it, or accounts already exist) and Zernio (simulation).
 const sim=data.simulation, metaVisible=data.meta?.visible!==false;
 const simTitles={x:'X',whatsapp:'WhatsApp Business',instagram:'Instagram',messenger:'Facebook Messenger',telegram:'Telegram',tiktok:'TikTok',googlebusiness:'Google Business',snapchat:'Snapchat'};
 const simHelp={x:sv('رسائل خاصة وردود علنية منفصلة. إكس · تويتر.','Private messages and separate public replies.'),
   whatsapp:sv('رقم اختباري واحد في المحاكاة. لا إرسال فعلي.','One test number in the simulation. No live sending.'),
   instagram:sv('رسائل خاصة لحساب احترافي. التفاعل العام غير متاح.','Professional DMs. Public engagement unavailable.'),
   messenger:sv('رسائل الصفحة خلال 24 ساعة.','Page messages within 24 hours.'),
   googlebusiness:sv('تقييمات المواقع والردود العلنية فقط.','Location reviews and public replies only.'),
   tiktok:sv('ردود خاصة خلال 48 ساعة وتعليقات علنية منفصلة.','Private replies within 48 hours and separate public comments.'),
   telegram:sv('رسائل البوت فقط. دون سجل شخصي.','Bot messages only. No personal history.')};
 const simState=key=>{
  const linked=sim.linked.filter(a=>a.channel===key);if(!linked.length)return null;
  const h=simHealth(linked,key);return [h.healthy?'connected':'attention',h.label,h.tone];
 };
 const channelRow=key=>{
  const cap=data.capabilities.find(c=>c.channel===key),linked=live(key),n=linked.length;
  const metaable=!!(cap&&cap.messaging&&selectors[key]),meta=metaable&&(metaVisible||n>0),zernio=!!sim?.channels.includes(key);
  if(!meta&&!zernio)return cap?card({app:key,mark:channelLogo(key),title:names[key],text:about[key],state:['unavailable',sv('غير متاح','Not available')]}):'';
  const both=meta&&zernio,prefix=label=>both?label+' · ':'';
  let state=['off',sv('غير متصل','Not connected')];const actions=[],providers=[];
  // The first action is the filled one; the rest are outline.
  const act=(attrs,text)=>actions.push('<button type="button"'+(actions.length?' class="outline"':'')+' '+attrs+'>'+text+'</button>');
  if(meta){
   providers.push({id:'meta',label:sv('Meta مباشر','Meta direct')});
   const blocked=!n&&(!metaVisible||main.querySelector(selectors[key])?.disabled);
   const attention=linked.some(a=>['invalid','expired'].includes(a.token_health)||['invalid','expired'].includes(a.state));
   state=attention?['attention',sv('يحتاج مراجعة','Needs attention'),'warning']:n?['connected',sv('متصل','Connected')+' · '+n,'success']
    :blocked?['blocked',sv('بانتظار إعداد مقدم الخدمة','Waiting for provider setup'),'warning']:state;
   if(metaVisible)act('data-connect="'+key+'"',prefix('Meta')+(n?sv('إدارة الاتصال','Manage connection'):sv('إعداد الاتصال','Set up connection')));
   if(n)act('data-linked="'+key+'"',sv('الحسابات','Accounts')+' · '+n);
  }
  if(zernio){
   providers.push({id:'zernio',label:'Zernio'});
   const z=simState(key);
   if(z&&(z[0]==='attention'||state[0]!=='attention'&&state[0]!=='connected'))state=z;
   act('data-simulate="'+esc(key)+'" data-prefix="'+esc(prefix('Zernio'))+'"',prefix('Zernio')+(z?sv('إدارة المحاكاة','Manage simulation'):sv('إعداد الربط','Set up connection')));
  }
  const text=meta?about[key]:simHelp[key]||sv('الربط التجريبي فقط. الرد غير متاح.','Test connection only. Reply unavailable.');
  return card({app:key,mark:channelLogo(key),title:simTitles[key]||names[key],text,state,providers,aliases:key==='x'?'X إكس تويتر Twitter':'',
   actions:actions.join(''),metaCount:n});
 };
 const channelCards=['whatsapp','instagram','messenger','telegram','x','tiktok','snapchat'].map(channelRow).filter(Boolean);
 const reviewCards=['googlebusiness'].map(channelRow).filter(Boolean);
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
 const group=(id,title,body)=>body?'<section class="app-group" aria-labelledby="apps-'+id+'" data-group="'+id+'"><h3 id="apps-'+id+'">'+title+'</h3><div class="app-list">'+body+'</div></section>':'';
 const groups=document.createElement('div');groups.className='app-groups';
 const groupTitles=[['channels',sv('قنوات المراسلة','Messaging channels')],['reviews',sv('التقييمات','Reviews')],['site',sv('أدوات الموقع','Site tools')],['integrations',sv('التكاملات','Integrations')]];
 const bodies={channels:channelCards.join(''),reviews:reviewCards.join(''),site:toolCards,integrations:integrationCards};
 groups.innerHTML=groupTitles.map(([id,title])=>group(id,title,bodies[id])).join('');
 // Hero: the fan of channels, a title and the counts.
 const channelRows=[...groups.querySelectorAll('[data-group=channels] .app-row,[data-group=reviews] .app-row')];
 const fanLabel={connected:sv('متصل','Connected'),attention:sv('يحتاج مراجعة','Needs attention'),blocked:sv('بانتظار المزوّد','Waiting for provider'),off:sv('اربط الآن','Connect now')};
 const fanItems=channelRows.filter(r=>r.dataset.state!=='unavailable').map(r=>({key:r.dataset.app,title:channelLogoTitles[r.dataset.app]||r.querySelector('h4').textContent,state:r.dataset.state,stateLabel:fanLabel[r.dataset.state]||fanLabel.off}));
 const count=state=>channelRows.filter(r=>r.dataset.state===state).length;
 const hero=document.createElement('div');hero.className='catalog-hero';
 // P15.4 A: with connected accounts, "My channels" takes the hero's place; the fan stays for a company with none.
 // P15.4 C: a company without a channel, or one that started the guide, gets the guided first connection instead.
 // A company offered no channel at all (Meta hidden, provider off) keeps the catalogue, whose rows say it waits for the provider.
 const offered=channelRows.filter(r=>r.querySelector('[data-connect],[data-simulate]')).map(r=>({key:r.dataset.app,title:channelLogoTitles[r.dataset.app]||r.querySelector('h4').textContent,provider:r.querySelector('[data-connect]')?'meta':'zernio'}));
 const guide=offered.length&&firstConnectionWanted(health)?firstConnectionGuide({
  offered,
  preferred:(setup?.draft?.channels||[]).filter(k=>k!=='later'),accounts:health.accounts,simulation:health.simulation,
  connect:k=>healthAction({channel:k},['[data-connect]','[data-simulate]']),finish:()=>renderLocation()}):null;
 const mine=!guide&&health?.accounts?.length?channelHealthSection(health,{focus:new URLSearchParams(location.search).get('account'),
  // A Meta account never falls back to the provider's simulated connect: while Meta is hidden its row offers only the account list.
  reconnect:a=>healthAction(a,a.source==='zernio'?['[data-simulate]','[data-linked]']:['[data-connect]','[data-linked]']),
  details:a=>healthAction(a,a.source==='zernio'?['[data-simulate]']:['[data-linked]','[data-connect]'])}):null;
 const healthAction=(a,order)=>{const row=groups.querySelector('.app-row[data-app="'+CSS.escape(a.channel)+'"]');for(const s of order){const b=row?.querySelector(s);if(b){b.click();return}}showApps(false)};
 if(guide)hero.append(guide);
 else if(mine)hero.append(mine);
 else if(fanItems.length)hero.append(channelFan(fanItems));
 if(!mine&&!guide)hero.insertAdjacentHTML('beforeend','<div class="catalog-hero-copy"><small>'+sv('القنوات','Channels')+'</small><p class="catalog-hero-title">'+sv('كل محادثات عملائك في مكان واحد','Every customer conversation in one place')+'</p><p>'+
  sv('اختر قناة لربطها. تصل رسائلها إلى صندوق الوارد المشترك.','Choose a channel to connect. Its messages arrive in the shared inbox.')+'</p>'+catalogSummary({connected:count('connected'),attention:count('attention'),available:count('off')})+'</div>');
 catalog.querySelector('header').before(hero);
 hero.querySelector('.channel-fan')?.addEventListener('click',e=>{
  const key=e.target.closest('[data-fan]')?.dataset.fan;if(!key)return;
  groups.querySelector('.app-row[data-app="'+key+'"] :is([data-connect],[data-simulate],[data-linked])')?.click();
 });
 // Filter tabs: one per non-empty group.
 let activeGroup='all';
 const tabs=viewSwitch(sv('تصفية التطبيقات','Filter apps'),[['all',sv('الكل','All')],...groupTitles.filter(([id])=>bodies[id])].map(([id,text])=>({id:'apps-tab-'+id,text,selected:id==='all',
  choose:()=>{activeGroup=id;for(const b of tabs.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.id==='apps-tab-'+id));search.oninput()}})),'switcher catalog-tabs');
 catalog.querySelector('header').prepend(tabs);
 if(sim){
   const draft={};
   const costs=document.createElement('button');
   costs.type='button';costs.className='outline';costs.dataset.usageOpen='';
   costs.textContent=sv('الاستخدام والتكلفة التقديرية','Usage and cost estimates');
   catalog.querySelector('header').append(costs);
   costs.onclick=()=>channelUsage(sim);
   for(const trigger of groups.querySelectorAll('[data-simulate]')){
     const key=trigger.dataset.simulate;trigger.dataset.title=simTitles[key];
     trigger.onclick=()=>simulatedConnector(trigger,sim,key,draft);
   }
 }
 grid.replaceWith(groups);catalog.append(detail);
 const cards=[...groups.querySelectorAll('.app-row')];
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
  showApps(true);groups.hidden=true;hero.hidden=true;catalog.querySelector('header').hidden=true;none.hidden=true;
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
 search.oninput=()=>{const q=search.value.trim().toLowerCase();
  for(const c of cards)c.hidden=(activeGroup!=='all'&&c.closest('[data-group]').dataset.group!==activeGroup)||!!q&&!(c.textContent+' '+(c.dataset.aliases||'')).toLowerCase().includes(q);
  for(const g of groups.querySelectorAll('.app-group'))g.hidden=!g.querySelector('.app-row:not([hidden])');none.hidden=cards.some(c=>!c.hidden)};
 function showApps(show){
  catalog.hidden=!show;ops.hidden=show;detail.hidden=true;groups.hidden=false;hero.hidden=false;catalog.querySelector('header').hidden=false;setupPanels.forEach(p=>{if(p)p.hidden=true});search.oninput();
  nav.querySelector('#channel-apps').setAttribute('aria-pressed',String(show));nav.querySelector('#channel-accounts').setAttribute('aria-pressed',String(!show));
 }
 nav.querySelector('#channel-apps').onclick=()=>showApps(true);nav.querySelector('#channel-accounts').onclick=()=>showApps(false);
 const add=main.querySelector('#service-add');if(add){add.textContent=sv('اختيار قناة','Choose channel');add.onclick=()=>{showApps(true);search.focus()}}
 showApps(true);
 reveal();
 const requested=new URLSearchParams(location.search).get('app');if(selectors[requested])openConnector(requested);
 else if(requested==='google_calendar')groups.querySelector('[data-app=google_calendar]')?.scrollIntoView({block:'center'});
};

// The mock grant lives only in the open drawer. Keep safe team choices in this directory instance.
function simulatedConnector(trigger, directory, channel, draft) {
 const t=sv, accounts=directory.linked.filter(a=>a.channel===channel);
 const linked=accounts.find(a=>a.id===draft[channel+'-id'])||accounts.find(a=>a.status==='active')||accounts[0];
 const title=channel==='x'?'X (Twitter)':trigger.dataset.title;
 const google=channel==='googlebusiness';
 const place=key=>key==='south'?t('الفرع الجنوبي','South location'):t('الفرع الشمالي','North location');
 const unused=()=>['north','south'].filter(key=>!accounts.some(a=>a.label==='Google · '+key));
 const guide=google?t('فوّض موقعًا تديره. التقييمات علنية، ولا تنشئ محادثات أو متابعات.','Authorize a location you manage. Public reviews create no chats or follow-ups.'):channel==='tiktok'?t('يتطلب حساب أعمال متقدمًا أو موثّقًا مع الرسائل الخاصة في منطقة مدعومة. تختبر المحاكاة التسجيل السعودي فقط. لا تقبل تطبيقات المطور القديمة.','Requires advanced or verified Business access, enabled DMs and a supported signup region. This demo verifies Saudi registration only. Legacy developer apps are ineligible.'):channel==='x'?t(
   'اختر القسم ثم فوّض الحساب. افتح الرسائل الخاصة من الوارد، وراجع نص الرد العلني قبل تأكيده. قد تغيب الرسائل المشفّرة. عند رفض الصلاحية أعد تفويض الحساب نفسه، وعند نقص الرصيد راجع المسؤول.',
   'Choose a team and authorize the account. Open private messages in Inbox. Review public replies before confirming. Encrypted messages may be missing. Reauthorize the same account for denied permissions. Ask an administrator about funding.'):
   t('تُلغى الجلسة عند الرجوع. نحتفظ باختيار القسم هنا فقط.','Going back cancels authorization. Only your department choice stays here.');
 const labels=[t('الوجهة','Destination'),t('التفويض','Authorization'),t('الحساب المرتبط','Linked account')];
 const dialog=openDrawer({title,subtitle:directory.workspace+' · '+t('محاكاة محلية','Local simulation'),
   body:'<ol class="connect-progress" data-steps></ol><div data-stage></div><p role="status" data-progress></p>',
   footer:'<div class="v3-actions" data-nav></div>'});
 const find=s=>dialog.querySelector(s), form=find('form'), stage=find('[data-stage]'), nav=find('[data-nav]');
 const progress=find('[data-progress]'), error=find('.v3-drawer-body > .error');
 let state='', busy=false, index=0, current=linked, linkedNow=false;
 const teamName=id=>id&&id!=='all'?(directory.teams.find(x=>x.id===id)?.name||id):t('صندوق الوارد المشترك','Shared inbox');
 // Permissions shown on the consent step: what the simulated provider would read, reply to, or never do.
 const allowed='<span class="connect-ok">'+icon('check')+t('مسموح','Allowed')+'</span>',notAsked='<span class="connect-no">'+t('غير مطلوب','Not requested')+'</span>';
 const permissions=()=>[
  ...(google?[[t('قراءة تقييمات الموقع والرد عليها علنًا بعد تأكيدك','Read location reviews and reply publicly after you confirm'),allowed]]
   :[[t('قراءة الرسائل الخاصة والرد عليها','Read and reply to private messages'),allowed]]),
  ...(['x','tiktok','instagram'].includes(channel)?[[t('قراءة الردود العلنية والرد بعد تأكيدك','Read public replies and reply after you confirm'),allowed]]:[]),
  [t('النشر على حسابك','Post on your account'),notAsked],
  [t('الوجهة','Destination'),'<bdi>'+esc(teamName(draft[channel]))+'</bdi>']
 ];
 const identity=workspaceScope(me), live=()=>dialog.open && trigger.isConnected && me && workspaceScope(me)===identity;
 const call=(name,data)=>send('/v2/zernio/'+name,'POST',data);
 const cancel=()=>{
   if(!state)return;
   const old=state;state='';
   if(me && workspaceScope(me)===identity)call('complete',{state:old,decision:'cancel'}).catch(()=>{});
 };
 dialog.addEventListener('close',()=>{cancel();if(trigger.isConnected)trigger.focus()},{once:true});
 form.addEventListener('change',event=>{if(!event.target.closest('details'))dialog.markClean()});
 stage.addEventListener('click',async event=>{
   const choice=event.target.closest('button')?.dataset.choice;
   if(!['sandbox','simulate'].includes(choice)||busy||!live())return;
   const button=event.target.closest('button');
   setBusy(true);
   let message='';
   try {
     const result=await call('sandbox/'+encodeURIComponent(current.id)+(choice==='simulate'?'/simulate-reply':''),
       choice==='simulate'?{}:{consent:true});
     if(result.state==='pending'){
       button.dataset.choice='simulate';button.textContent=t('محاكاة رد الرقم','Simulate phone reply');
       message=t('بانتظار رد الرقم التجريبي.','Waiting for the test phone to reply.');
     }else{
       button.hidden=true;
       message=result.queued?t('الرد في قائمة المعالجة. افتح صندوق الوارد بعد معالجته.','Reply queued. Open the inbox after processing.'):
         t('جلسة الاختبار نشطة.','Sandbox session active.');
     }
   }catch{message=t('تعذر بدء الاختبار. تحقق من الجلسة الحالية.','Could not start the test. Check the current session.')}
   finally{if(live()){setBusy(false);progress.textContent=message;(button.hidden?nav.querySelector('button'):button)?.focus()}}
 });
 const action=(id,text,primary=false)=>'<button type="button" data-choice="'+id+'" class="'+(primary?'':'outline')+'">'+text+'</button>';
 function render(step,confirmed) {
   index=step;
   // A three-segment progress bar; each segment names its step for assistive technology.
   find('[data-steps]').innerHTML=labels.map((x,i)=>'<li'+(i===index?' aria-current="step"':'')+(i<index?' data-done':'')+'><span class="visually-hidden">'+(i+1)+'. '+x+(i<index?' · '+t('مكتملة','done'):'')+'</span></li>').join('');
   const head=(heading,sub)=>'<div class="connect-head">'+(step===1?'<div class="connect-bridge" aria-hidden="true"><span class="connect-tile"><img src="/static/favicon.svg" alt=""></span><i></i><span class="connect-tile">'+channelLogo(channel)+'</span></div>'
     :'<span class="connect-tile" aria-hidden="true">'+channelLogo(channel)+'</span>')+'<h3>'+heading+'</h3><p>'+sub+'</p></div>';
   if(step===0){
     stage.innerHTML=head(t('أين تصل رسائل ','Where should ')+esc(title)+t('؟',' messages arrive?'),t('محاكاة محلية · لا رسائل ولا خصم','Local simulation · no messages or charges'))+
       (current?'<p class="connect-note"><bdi>'+esc(current.label)+'</bdi> · '+t('إعادة تفويض نفس الحساب فقط','Reauthorize this account only')+'</p>':
        '<fieldset class="connect-choices"><legend>'+t('الوجهة','Destination')+'</legend>'+
        [['all',t('صندوق الوارد المشترك','Shared inbox'),t('يراه كل الفريق','Visible to the whole team')],...directory.teams.map(item=>[item.id,item.name,t('قسم','Department')])].map(([id,name,hint])=>
          '<label class="connect-choice"><input type="radio" name="team" value="'+esc(id)+'"'+(draft[channel]===id?' checked':'')+'><span><b>'+esc(name)+'</b><small>'+hint+'</small></span></label>').join('')+'</fieldset>')+
       (google&&!current?'<label class="field">'+t('الموقع','Location')+'<select name="location">'+unused().map(key=>'<option value="'+key+'">'+place(key)+'</option>').join('')+'</select></label>':'')+
       '<details><summary>'+t('كيف يعمل الربط؟','How does this work?')+'</summary><p>'+guide+'</p></details>';
     nav.innerHTML=action('start',t('متابعة','Continue'),true);
   } else if(step===1) {
     stage.innerHTML=head(t('السماح لـ Labbily بالوصول إلى ','Allow Labbily to access ')+esc(title),t('السماح بالربط التجريبي؟','Allow simulated connection?'))+
       '<table class="connect-permissions"><caption class="visually-hidden">'+t('الصلاحيات المطلوبة','Requested permissions')+'</caption><tbody>'+
       permissions().map(([what,value])=>'<tr><th scope="row">'+what+'</th><td>'+value+'</td></tr>').join('')+'</tbody></table><p class="connect-note">'+
       (google||channel==='tiktok'?guide:channel==='x'?t('الرسائل الخاصة والتعليقات العلنية منفصلة. قد تغيب الرسائل المشفّرة. قد تُحتسب تكلفة للقراءة والرد عند التشغيل الفعلي.','Private messages and public comments are separate. Encrypted messages may be missing. Live reads and replies may cost money.'):
         t('هذه معاينة للحساب وصلاحياته دون اتصال خارجي.','Preview the account and its permissions offline.'))+'</p>';
     nav.innerHTML=action('allow',t('سماح','Allow'),true)+action('deny',t('رفض','Decline'))+action('back',t('رجوع','Back'));
   } else {
     const moving=current.status==='paused';
     const active=current.status==='active'&&current.state==='verified';
     // A row that also has Meta accounts keeps its Meta state; the simulation writes to a detached chip.
     const row=trigger.closest('.app-row');
     const chip=row&&!+row.dataset.metaCount?row.querySelector('.status'):document.createElement('span');
     const members=directory.linked.filter(a=>a.channel===channel);
     const health=simHealth(members,channel),count=health.active;
     chip.className='status '+health.tone;
     chip.textContent=health.label;
     trigger.textContent=(trigger.dataset.prefix||'')+t('إدارة المحاكاة','Manage simulation');
     stage.innerHTML='<h3><bdi>'+esc(current.label)+' · '+esc(current.id.slice(-6))+'</bdi></h3><p role="status">'+
       (moving?t('الإرسال متوقف. راجع خطوات الاستعادة.','Sending paused. Review recovery steps.'):active?t('مرتبط في المحاكاة فقط','Connected in simulation only'):t('يتطلب تفويضًا جديدًا','New authorization required'))+'</p>';
     const repair=current.status==='revoked'?t('فُصل الحساب. أعد تفويض الحساب نفسه لاستئناف العمل.','Disconnected. Reauthorize this account to resume.'):
       t('تعذّر التحقق من الصلاحيات. راجع المسؤول ثم أعد التفويض.','Permissions unverified. Contact an administrator and reauthorize.');
     // Only the render that follows Allow opens with the success panel.
     if(linkedNow){linkedNow=false;stage.insertAdjacentHTML('afterbegin','<div class="connect-success"><span class="connect-check" aria-hidden="true">'+icon('check')+'</span><h3><bdi>'+
       t('تم ربط ','Linked: ')+esc(current.label)+'</bdi></h3><p>'+t('مرتبط في المحاكاة فقط','Connected in simulation only')+' · '+esc(teamName(draft[channel]))+'</p>'+
       '<a class="button" href="/app/inbox?lang='+esc(LANG)+'">'+t('افتح صندوق الوارد','Open inbox')+'</a></div>')}
     stage.insertAdjacentHTML('beforeend','<p class="micro">'+t('آخر فحص','Last checked')+' · <bdi>'+esc(date(current.verified_at*1000||null))+'</bdi></p>'+
       (!active&&!moving?alertBox({tone:'warning',body:repair}):'')+
       '<details data-usage><summary>'+t('الاستخدام المحلي والمساعدة','Local usage and help')+'</summary><p class="micro">'+
       (google?t('تقييمات علنية فقط','Public reviews only'):t('عناصر خاصة','Private items')+' '+(current.private_count||0)+' · '+t('عناصر علنية','Public items')+' '+(current.public_count||0)+
       ' · '+t('منها مستوردة','Imported')+' '+(current.imports||0))+'</p><p>'+guide+'</p></details>');
     if(google){
       const locations=document.createElement('div');
       locations.className='v3-actions';
       for(const account of accounts){
         const button=document.createElement('button');
         button.type='button';button.className='outline';
         button.dataset.place=account.label.split(' · ').at(-1);
         button.textContent=place(button.dataset.place);
         button.setAttribute('aria-pressed',String(account.id===current.id));
         button.onclick=()=>{
           current=account;draft[channel+'-id']=account.id;render(2);
           stage.querySelector('[data-place][aria-pressed=true]').focus();
         };
         locations.append(button);
       }
       stage.prepend(locations);
       if(active)businessReviews(stage,current.id,live,place);
     }else if(accounts.length>1){
       const picker=document.createElement('div');
       picker.innerHTML='<label class="field">'+t('الحساب','Account')+'<select name="connection">'+accounts.map(a=>
         '<option value="'+esc(a.id)+'" '+(a.id===current.id?'selected':'')+'>'+esc(a.label+' · '+a.id.slice(-6))+'</option>').join('')+'</select></label>';
       stage.prepend(picker);
       picker.querySelector('select').onchange=e=>{
         current=accounts.find(a=>a.id===e.target.value);
         draft[channel+'-id']=current.id;render(2);
       };
     }
     if(active&&['x','telegram','instagram','messenger','tiktok'].includes(channel)){
       socialHistory(stage,current,title,live);
     }
     if(active&&channel==='whatsapp'){
       stage.insertAdjacentHTML('beforeend','<p>'+t('رقم اصطناعي واحد • 0123. لا إرسال خارجي.','One fictional phone • 0123. No external send.')+'</p>'+
          action('sandbox',t('بدء جلسة الاختبار','Start sandbox session'))+
          '<p>'+t('ربط رقمك أو استخدامه مع تطبيق الأعمال يتطلب التحقق من الملكية والأهلية.','Own-number signup and coexistence require verified ownership and eligibility.')+'</p>');
       const phone=document.createElement('button');
       phone.type='button';phone.className='outline';phone.dataset.businessPhone='';
       phone.textContent=t('خيارات رقم الأعمال','Business number options');
       stage.querySelector('[data-choice=sandbox]').before(phone);
       const reflect=info=>{
         if(!live()||!phone.isConnected||!info?.mode)return;
         current.phone_health=info.active?'connected':'reverify';
         stage.querySelector('[data-choice=sandbox]').hidden=true;
         chip.className='status '+(info.active?'success':'warning');
         chip.textContent=info.active?t('رقم محاكاة نشط','Simulated number active'):t('تحقق من الرقم','Check number');
         stage.querySelector('p[role=status]').textContent=chip.textContent;
       };
       if(current.phone_health)reflect({mode:true,active:current.phone_health==='connected'});
       phone.onclick=()=>businessPhone(current.id,live,reflect);
       whatsappSample(stage,current.id);
       const sample=draft['sample-'+current.id];
       if(sample){form.elements.sample_name.value=sample.name;form.elements.sample_language.value=sample.language}
     }
     if(!google&&(active||moving))transferPanel(stage,current,live,info=>{
       if(!info){
         chip.className='status warning';
         chip.textContent=t('تحقق من الحالة','Check state');
         stage.querySelector('p[role=status]').textContent=chip.textContent;
         for(const el of stage.children)if(!el.matches('[data-transfer]'))el.inert=true;
         nav.replaceChildren();
         return;
       }
       if(form.elements.sample_name)draft['sample-'+current.id]={name:form.elements.sample_name.value,language:form.elements.sample_language.value};
       current.status=info.stage==='source'?'active':'paused';
       current.transfer_stage=info.stage;
       current.verified_at=info.verified_at;
       render(2,info);
     },confirmed);
     nav.innerHTML=moving?'':active?action('health',t('فحص','Check'))+action('disconnect',t('فصل','Disconnect')):action('restart',t('إعادة الربط','Reconnect'),true);
     if(google&&unused().length)nav.innerHTML+=action('add-location',t('إضافة موقع','Add location'));
     if(channel==='tiktok'&&!count&&current.status==='revoked'){
       nav.innerHTML+=action('replace',t('ربط حساب مختلف','Link a different account'));
     }
   }
   enhanceWithin(stage);
   if(!confirmed&&!stage.querySelector('[data-transfer][open]'))(stage.querySelector('.v3-trigger')||nav.querySelector('button'))?.focus();
 }
 function setBusy(value){
   busy=value;
   form.setAttribute('aria-busy',String(value));
   dialog.querySelectorAll('button').forEach(b=>b.disabled=value);
   progress.textContent=value?t('جارٍ التحقق…','Checking…'):'';
 }
 dialog.addEventListener('cancel',e=>{if(busy){e.preventDefault();e.stopImmediatePropagation()}},true);
 nav.onclick=async e=>{
   const choice=e.target.closest('button')?.dataset.choice;
   if(!choice||busy||!live())return;
   error.textContent='';
   if(choice==='add-location'&&google){current=null;render(0);return}
   if(choice==='back'||choice==='restart'){cancel();render(0);return}
   const radios=stage.querySelectorAll('[name=team]'),team=radios.length?{value:stage.querySelector('[name=team]:checked')?.value||''}:null;
   if(choice==='start' && team && !team.value){
     error.textContent=t('اختر الوجهة أولًا.','Choose a destination first.');
     radios[0].focus();return;
   }
   if(team)draft[channel]=team.value;
   setBusy(true);
   let next=0, message='';
   try {
     if(choice==='start'||choice==='replace'){
       const replace=choice==='replace';
       if(replace&&!await confirmDialog({title:t('استبدال حساب تيك توك؟','Replace TikTok account?'),
         body:current.label+' · '+current.id.slice(-6)+' · '+t('يبقى السجل منفصلًا وتنتقل قيود الوصول للحساب الجديد.','History stays separate. Access restrictions carry over to the new account.'),
         confirm:t('متابعة الاستبدال','Continue replacement'),danger:true})){next=2;return}
       if(!live())return;
       const result=await call('start',{channel,team:team&&team.value!=='all'?team.value:'',account:current?.id||'',...(google&&!current?{location:form.elements.location.value}:{}),...(replace?{replace:'confirmed'}:{})});
       state=result.state;
       if(!live()){cancel();return}
       next=1;
     } else if(choice==='allow'||choice==='deny'){
       const token=state;state='';
       const result=await call('complete',{state:token,decision:choice});
       if(!live())return;
       if(result.connected){
         if(current?.id!==result.account){
           current={id:result.account,label:google?'Google · '+result.location:title,channel};directory.linked.push(current);accounts.push(current);
           draft[channel+'-id']=current.id;
         }
         current.status='active';current.state='verified';current.verified_at=result.verified_at;next=2;linkedNow=true;
       }else message=t('رُفض التفويض. ابدأ جلسة جديدة للمتابعة.','Consent declined. Start a new session to continue.');
     } else if(choice==='health'||choice==='disconnect'){
       const result=await call('accounts/'+encodeURIComponent(current.id)+'/'+choice,{});
       if(!live())return;
       current.status=result.status;current.verified_at=result.verified_at;next=2;
       if(choice==='health')message=t('تم التحقق من حالة المحاكاة.','Simulation status checked.');
     }
   } catch(err) {
     if(current&&['health','disconnect'].includes(choice))next=2;
     message=({invalid_session:t('انتهت الجلسة. ابدأ تفويضًا جديدًا.','Session expired. Start a new authorization.'),
       location_taken:t('الموقع مرتبط بالفعل. حدّث القائمة.','Location already linked. Refresh the list.'),
       review_permission_required:t('تحقق من صلاحية قراءة التقييمات.','Check review read permissions.'),
       location_mismatch:t('تعذّر إثبات ملكية الموقع.','Could not verify location ownership.'),
       tiktok_region_unknown:t('تعذّر التحقق من منطقة التسجيل.','Signup region could not be verified.'),
       tiktok_business_required:guide,tiktok_dm_disabled:t('فعّل الرسائل الخاصة أولًا.','Enable private messaging first.'),
       tiktok_already_linked:t('افصل الحساب النشط أولًا.','Disconnect the active account first.'),
       reconcile_before_retry:t('راجع الردود المعلّقة أولًا.','Reconcile pending replies first.'),
       twitter_passthrough:t('راجع الفوترة قبل الربط.','Review billing before connecting.'),
       insufficient_balance:t('الرصيد غير كافٍ. راجع المسؤول.','Insufficient balance. Contact an administrator.'),
       account_mismatch:t('الحساب مختلف. أعد ربط الحساب الأصلي.','Account mismatch. Reconnect the original account.')
     })[err.code]||t('تعذّر تأكيد الربط. تحقّق من الحساب قبل المحاولة مجددًا.','Could not confirm. Check the account before trying again.');
   } finally {
     if(live()){setBusy(false);render(next);progress.textContent=message}
   }
 };
 render(linked?2:0);
}

function transferPanel(stage,account,live,changed,confirmed){
 const t=sv, aid=encodeURIComponent(account.id), path='/v2/zernio/transfer/'+aid;
 const labels={
   source:t('المصدر هو زيرنيو','Source is Zernio'),
   paused:t('الإرسال متوقف','Sending paused'),
   mock_meta:t('وجهة تجريبية فقط · لا إرسال','Mock destination only · sending off'),
   restoring:t('العودة بانتظار التحقق','Return pending verification')
 };
 const choices={
   pause:t('إيقاف الإرسال التجريبي','Pause simulated sending'),
   cancel:t('إلغاء النقل واستعادة المصدر','Cancel and restore source'),
   switch:t('محاكاة التحويل إلى ميتا','Simulate switch to Meta'),
   rollback:t('بدء التراجع','Start rollback'),
   resume:t('تأكيد العودة إلى زيرنيو','Confirm return to Zernio')
 };
 const root=document.createElement('details');
 root.dataset.transfer='';
 root.innerHTML='<summary>'+t('النقل والاستعادة والتصدير','Migration, recovery and export')+'</summary>'+
   '<div data-impact></div><p role="status"></p><div class="v3-actions" data-moves></div>'+
   '<button class="link-button" type="button" data-inspect>'+t('تحديث الفحص','Refresh preflight')+'</button>'+
   '<p class="micro">'+t('تصدير المعرّفات والحالات فقط. احفظ الملف في مكان آمن وفق سياسة الاحتفاظ.','IDs and states only. Store the export securely under your retention policy.')+'</p>'+
   '<button class="outline" type="button" data-portable>'+t('تنزيل سجل الحساب','Download account records')+'</button>';
 stage.append(root);
 const summary=root.querySelector('summary'), status=root.querySelector('[role=status]');
 const steps=root.querySelector('[data-moves]'), impact=root.querySelector('[data-impact]');
 const refresh=root.querySelector('[data-inspect]'), download=root.querySelector('[data-portable]');
 const active=()=>root.isConnected&&live();
 let info=confirmed,reading=false,run=0;
 function draw(){
   const target=info.destination?'Meta · '+t('محاكاة','Simulation'):t('إيقاف فقط','Pause only');
   impact.innerHTML='<h3>'+labels[info.stage]+'</h3><p>'+t('من','From')+' <bdi>Zernio</bdi> · '+t('إلى','To')+
    ' <bdi>'+target+'</bdi> · '+t('حساب واحد','One account')+'</p><p>'+t('في الطابور','Queued')+
    ' '+info.queued+' · '+t('نتيجة غير محسومة','Unresolved')+' '+info.unresolved+'</p>'+
    '<p class="micro">'+t('الخطوات تجريبية. تتوقف المهام السابقة ولا تُعاد تلقائيًا. لا نحرر الرقم أو نحذف السجل.',
    'Rehearsal only. Old jobs will not replay. The number and history stay with the customer.')+'</p>'+
    (info.destination?'<p>'+t('تحقق من الملكية ورمز التحقق وأهلية الرقم والقوالب. حدّد وقت الانقطاع، ثم أعد اشتراك الإشعارات وطابق سجل التسليم قبل الاستئناف.',
    'Check ownership, PIN, phone and template eligibility. Plan downtime, resubscribe webhooks and reconcile delivery before resuming.')+'</p>':'');
   const options={source:['pause'],paused:info.destination?['switch','cancel']:['cancel'],mock_meta:['rollback'],restoring:['resume']};
   const blocked=info.unresolved>0||!info.ready;
   status.textContent=info.unresolved?t('راجع الإرسال غير المحسوم قبل المتابعة.','Reconcile unresolved sends before proceeding.'):
    !info.ready?t('تعذر التحقق من الحساب الأصلي. راجع المسؤول.','Original account unverified. Contact the administrator.'):'';
   steps.replaceChildren();
   for(const action of options[info.stage]){
     if(action==='switch'&&!info.destination_ready){
       status.textContent=t('تحقق من أهلية الوجهة قبل النقل.','Check destination eligibility before switching.');continue;
     }
     if(blocked&&action!=='rollback'&&!(action==='pause'&&info.ready))continue;
     const b=document.createElement('button');
     b.type='button';b.dataset.move=action;b.textContent=choices[action];b.className='outline';
     steps.append(b);
   }
 }
 async function check(action){
   if(!active()||reading)return;
   if(action&&[...stage.querySelectorAll('textarea')].some(el=>el.value.trim())){
     status.textContent=t('احتفظ بمسودة الرد قبل الإيقاف.','Save your reply draft before pausing.');return;
   }
   const stamp=++run;
   reading=true;root.setAttribute('aria-busy','true');
   status.textContent=t('جارٍ التحقق…','Checking…');
   try{
     const updated=action?await send(path,'POST',{action,version:info.version,revision:info.revision,confirm:'mock_only'}):await api(path);
     if(!active()||run!==stamp)return;
     if(action||stage.querySelector('[inert]')||updated.stage!==(account.transfer_stage||'source')){changed(updated);return}
     info=updated;draw();
   }catch{
     if(!active()||run!==stamp)return;
     info=null;steps.replaceChildren();impact.replaceChildren();changed(null);
     status.textContent=t('لم تتأكد الحالة. حدّث الفحص قبل أي خطوة.','State unconfirmed. Refresh preflight before another action.');
     if(root.open)refresh.focus();
   }finally{reading=false;root.removeAttribute('aria-busy')}
 }
 steps.onclick=e=>{
   const action=e.target.closest('button')?.dataset.move;
   if(info&&action)check(action);
 };
 refresh.onclick=()=>check();
 root.ontoggle=()=>{if(root.open&&!info)check()};
 download.onclick=async()=>{
   if(!active()||reading)return;
   reading=true;download.setAttribute('aria-busy','true');
   const parts=[];
   try{
     for(const dataset of ['contacts','messages','items']){
       let after='';
       do{
         const page=await api('/v2/zernio/portable/'+aid+'?'+new URLSearchParams({dataset,after}));
         if(!active())return;
         parts.push(page);after=page.next;
       }while(after);
     }
     const link=document.createElement('a');
     link.href=URL.createObjectURL(new Blob([JSON.stringify(parts)],{type:'application/json'}));
     link.download='account-records.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
   }catch{if(active())status.textContent=t('تعذر التصدير. تحقق من الصلاحيات.','Export failed. Check access.')}
   finally{reading=false;download.removeAttribute('aria-busy')}
 };
 if(confirmed){root.open=true;draw();summary.focus()}
 else if(account.transfer_stage&&account.transfer_stage!=='source'){root.open=true;summary.focus()}
}

function whatsappSample(container,account){
 const t=sv;
 const form=container.closest('form');
 const section=document.createElement('details');
 section.innerHTML='<summary>'+t('معاينة قالب تجريبي','Preview a sample template')+'</summary>'+
   '<p>'+t('مثال فقط. يتطلب إرسال القوالب اعتمادًا وموافقة وقد تترتب عليه رسوم.','Example only. Template sending requires approval and consent and may incur charges.')+'</p>'+
   '<label class="field">'+t('لغة القالب','Template language')+'<select name="sample_language"><option value="ar">العربية</option><option value="en">English</option></select></label>'+
   '<label class="field">'+t('اسم تجريبي','Sample name')+'<input name="sample_name" maxlength="80" autocomplete="off"></label>'+
   '<p>'+t('المرفقات غير متاحة في المحاكاة','Attachments unavailable in simulation')+'</p>'+
   '<p dir="auto" data-sample-text></p><p role="status"></p><button type="button" class="outline" data-sample-check></button>';
 container.append(section);
 const language=form.elements.sample_language, name=form.elements.sample_name;
 language.value=LANG==='ar'?'ar':'en';
 const output=section.querySelector('[data-sample-text]'), status=section.querySelector('[role=status]'), check=section.querySelector('button');
 let revision='',generation=0;
 const reset=()=>{
   generation++;revision='';check.disabled=false;output.textContent='';status.textContent='';
   check.textContent=t('عرض المعاينة','Preview');
 };
 section.addEventListener('input',reset);
 section.addEventListener('change',reset);
 section.addEventListener('toggle',()=>{if(!section.open)reset()});
 reset();
 check.onclick=async()=>{
   if(!name.value.trim()){status.textContent=t('أدخل اسمًا للمعاينة.','Enter a sample name.');name.focus();return}
   const run=++generation,scope=workspaceScope(me);
   check.disabled=true;
   status.textContent=t('جارٍ التحقق…','Checking…');
   const active=()=>run===generation&&section.isConnected&&section.open&&form.closest('dialog')?.open&&me&&workspaceScope(me)===scope;
   try{
     const r=await send('/v2/zernio/whatsapp/'+encodeURIComponent(account)+'/preview','POST',
       {language:language.value,name:name.value.trim(),...(revision?{revision}:{})});
     if(!active())return;
     output.textContent=r.preview;
     status.textContent=revision?t('تم التحقق من المثال دون إرسال.','Sample checked. Nothing sent.'):t('مثال غير معتمد','Unapproved sample');
     revision=r.revision;check.textContent=t('إعادة التحقق دون إرسال','Recheck without sending');
   }catch{
     if(!active())return;
     reset();status.textContent=t('تغيّرت الحالة. راجع البيانات وأعد المعاينة.','Status changed. Review the fields and preview again.');
   }finally{if(active())check.disabled=false}
 };
}

function socialHistory(stage,account,title,live){
 const t=sv, root=document.createElement('section'), aid=account.id;
 const path='/v2/zernio/social/'+encodeURIComponent(aid)+'/';
 const label=title+' · '+aid.slice(-6);
 const privateLabel=t('رسائل خاصة','Private messages'), publicLabel=account.channel==='tiktok'?t('تعليقات تيك توك العلنية','TikTok public comments'):t('رد علني على X','Public reply on X');
 const limits={
   tiktok:t('حساب أعمال تجريبي. عشرة ردود خاصة خلال 48 ساعة من رسالة العميل. أسعار المزوّد غير مؤكدة.','Simulated Business account. Ten private replies within 48 hours of a customer message. Provider pricing unverified.'),
   x:t('قد لا تظهر بعض الرسائل المشفّرة. قد تترتب رسوم على التفاعل الفعلي.','Encrypted messages may be missing. Live actions may incur charges.'),
   telegram:t('محادثات البوت فقط. لا يشمل سجل الحساب الشخصي أو إرسال ملفات.','Bot chats only. No personal history or file sending.'),
   instagram:t('رسائل خاصة خلال 24 ساعة. التفاعل التجريبي مع المنشورات غير متاح.','DMs within 24 hours. Beta post engagement unavailable.'),
   messenger:t('الرد النصي من الصفحة خلال 24 ساعة.','Page text replies within 24 hours.')
 };
 root.setAttribute('aria-label',label);
 root.innerHTML='<p>'+t('سجل جزئي','Partial history')+' · '+limits[account.channel]+'</p>'+
   '<div class="v3-actions"><button type="button" class="outline" data-surface="dm">'+privateLabel+'</button>'+
   (['x','tiktok'].includes(account.channel)?'<button type="button" class="outline" data-surface="public">'+publicLabel+'</button>':'')+
   '</div><p data-items-error role="alert"></p><div data-items aria-live="off"></div>'+
   '<button type="button" class="link-button" data-demo>'+t('إضافة مثال محلي','Add local example')+'</button>';
 stage.append(root);
 const list=root.querySelector('[data-items]'), error=root.querySelector('[role=alert]');
 const valid=()=>live()&&root.isConnected;
 let epoch=0;
 const button=(text,action)=>{
   const b=document.createElement('button');b.type='button';b.className='outline';b.textContent=text;b.onclick=action;return b;
 };
 const failure=()=>{error.textContent=t('تعذّرت العملية. تحقّق من صلاحية الحساب والهدف قبل المتابعة.','Unavailable. Check account permissions and target before continuing.')};
 function compose(card,item){
   const field=document.createElement('textarea'), preview=document.createElement('p');
   field.setAttribute('aria-label',publicLabel+' · '+label+' · '+item.author_ref);
   field.dir='auto';field.maxLength=280;preview.dir='auto';
   let version=0,confirmation='';
   const text=t('معاينة الرد العلني','Preview public reply');
   const reset=()=>{version++;confirmation='';preview.textContent='';check.disabled=false;check.textContent=text};
   const check=button(text,async()=>{
     if(!field.value.trim()){field.focus();return}
     const current=++version;
     check.disabled=true;error.textContent='';
     const data={thread:item.thread_id,parent:item.platform_id,body:field.value};
     const confirming=!!confirmation;
     if(confirming){data.confirm_public=true;data.confirmation=confirmation;field.readOnly=true}
     const active=()=>valid()&&card.isConnected&&current===version;
     try{
       const result=await send(path+'public','POST',data);
       if(!active())return;
       if(confirming){
         preview.textContent=result.status==='accepted'?t('قُبل الرد في المحاكاة فقط.','Accepted in simulation only.'):
           t('لم يتأكد الرد. راجع الحالة قبل أي محاولة.','Unconfirmed. Reconcile before retrying.');
         check.hidden=true;return;
       }
       confirmation=result.confirmation;
       preview.textContent=publicLabel+' · '+label+' · '+item.author_ref+' · '+result.body;
       check.textContent=t('تأكيد محاكاة الرد العلني','Confirm simulated public reply');check.disabled=false;check.focus();
     }catch{if(active()){field.readOnly=false;reset();failure()}}
   });
   field.oninput=reset;
   card.append(field,preview,check);
 }
 async function load(surface,offset=0){
   const run=++epoch;
   const active=()=>valid()&&run===epoch;
   const name=surface==='dm'?privateLabel:publicLabel;
   for(const b of root.querySelectorAll('[data-surface]'))b.setAttribute('aria-pressed',String(b.dataset.surface===surface));
   error.textContent='';
   list.replaceChildren();list.setAttribute('aria-busy','true');
   try{
     const data=await api(path+surface+'?offset='+offset);
     if(!active()||data.surface!==surface||data.account!==aid)return;
     if(!data.items.length)list.textContent=t('لا توجد محادثات هنا.','No conversations here.');
     for(const item of data.items){
       const card=document.createElement('article');
       const identity=name+' · '+label+' · '+(item.author_ref||t('الفريق','Team'));
       card.setAttribute('aria-label',identity);
       card.innerHTML='<strong><bdi>'+esc(identity)+'</bdi></strong><p dir="auto">'+esc(item.body||'')+'</p>';
       if(item.imported)card.append(t('من السجل','Imported history'));
       if(surface==='public'&&item.status==='unknown')card.append(t('نتيجة غير معروفة. طابق الرد أولًا.','Unknown outcome. Reconcile before retrying.'));
       if(surface==='dm'&&item.ticket_id){
         const link=document.createElement('a');link.href='/app/inbox?lang='+LANG+'&ticket='+encodeURIComponent(item.ticket_id);
         link.textContent=t('فتح المحادثة الخاصة','Open private chat');card.append(link);
       }
       if(surface==='public'&&item.direction==='in'&&item.status==='received'&&data.can_reply)compose(card,item);
       if(surface==='public'&&account.channel==='tiktok'&&item.direction==='in'&&data.can_reply&&!item.imported&&['received','hidden'].includes(item.status)){
         const hide=item.status==='received';
         const title=hide?t('إخفاء التعليق','Hide comment'):t('إظهار التعليق','Unhide comment');
         const change=button(title,async()=>{
           if(!await confirmDialog({title,body:identity+' · '+item.platform_id+' · '+item.body,confirm:title})||!active())return;
           change.disabled=true;
           try{
             await send('/v2/zernio/tiktok/'+encodeURIComponent(aid)+'/moderate','POST',
               {grant:data.grant,thread:item.thread_id,parent:item.platform_id,hide,confirmed:true});
             if(active()){await load(surface,offset);if(valid())root.querySelector('[data-surface=public]').focus()}
           }catch{if(active()){failure();change.disabled=false}}
         });
         card.append(change);
       }
       list.append(card);
     }
     if(!data.can_reply)list.append(t('للقراءة فقط. راجع الصلاحيات.','Read only. Check permissions.'));
     if(offset)list.append(button(t('الأحدث','Newer'),()=>load(surface,offset-25)));
     if(data.more)list.append(button(t('الأقدم','Older'),()=>load(surface,offset+25)));
   }catch{if(active())failure()}finally{if(active())list.removeAttribute('aria-busy')}
 }
 root.querySelectorAll('[data-surface]').forEach(b=>b.onclick=()=>load(b.dataset.surface));
 root.querySelector('[data-demo]').onclick=async e=>{
   const b=e.currentTarget;b.disabled=true;
   try{await send(path+'sample','POST',{});if(valid())b.textContent=t('أُضيف المثال للمزامنة.','Example queued for sync.')}
   catch{if(valid()){b.disabled=false;failure()}}
 };
}

function channelUsage(directory){
 const t=sv,scope=workspaceScope(me),unknown=t('غير معروف','Unknown');
 const resources={dm_read:t('قراءة خاصة','DM reads'),dm_reply:t('رد خاص','DM replies'),
   public_read:t('قراءة علنية','Public reads'),public_reply:t('رد علني','Public replies'),sync:t('مزامنة','Sync')};
 const current=new Date().toISOString().slice(0,7);
 const choices=[['',t('كل الحسابات','All accounts')],...directory.linked.map(a=>[a.id,a.label+' · '+a.id.slice(-6)])];
 const modal=openDrawer({title:t('الاستخدام والتكلفة التقديرية','Usage and cost estimates'),size:'lg',
   subtitle:directory.workspace+' · '+t('محاكاة بالدولار الأمريكي، دون خصم','Simulation in USD. No charges.'),
   body:select('usage_account',t('الحساب','Account'),choices)+field('usage_month',t('الشهر بتوقيت UTC','Month in UTC'),'month',current)+
    '<p role="status"></p><div data-usage-report></div>'});
 const form=modal.querySelector('form'),status=form.querySelector('[role=status]'),result=form.querySelector('[data-usage-report]');
 const money=value=>value==null?unknown:(value/1e6).toFixed(6);
 let revision=0;
 async function update(){
   const account=form.elements.usage_account.value,month=form.elements.usage_month.value;
   const request=++revision;
   const valid=()=>request===revision&&modal.open&&me&&scope===workspaceScope(me);
   modal.markClean();result.inert=true;
   if(!month){status.textContent=t('اختر شهرًا.','Choose a month.');return}
   status.textContent=t('تحديث الاستخدام…','Updating usage…');
   try{
     const data=await api('/v2/zernio/usage?'+new URLSearchParams({account,month}));
     if(!valid()||account!==data.scope||month!==data.period)return;
     const {budget,base,plan_limit,quota_used}=data.workspace;
     const advice=budget.state==='billing_block'?t('الفوترة متوقفة. راجع المسؤول.','Billing blocked. Contact the operator.'):
       budget.state==='exhausted'?t('الميزانية مستنفدة. راجع الحد مع المسؤول.','Budget exhausted. Review the cap with your administrator.'):
       data.meters.some(m=>m.delayed)?t('التأكيد متأخر. طابق الاستخدام قبل إعادة المحاولة.','Confirmation delayed. Reconcile before retrying.'):
       t('راجع الأسعار غير المعروفة قبل الاستخدام.','Verify unknown rates before use.');
     const columns=[t('المورد','Resource'),t('الطلبات','Calls'),t('الوحدات','Units'),t('تقديري','Estimated'),
       t('محجوز','Reserved'),t('مؤكد','Confirmed')];
     const values=data.meters.map(m=>[resources[m.resource],m.calls,m.units??unknown,money(m.estimate),money(m.reserved),money(m.confirmed)]);
     const maximum=Math.max(1,...data.meters.map(m=>m.calls));
     const states={accepted:t('مقبول','Accepted'),delivered:t('تم التسليم','Delivered'),read:t('مقروء','Read'),
       failed:t('فشل','Failed'),received:t('وارد','Received'),sent:t('أُرسل','Sent'),unknown};
     const distribution=[...data.private_outbound,...data.imports_and_public].map(record=>{
       const surface=record.surface==='public'?t('علني','Public'):t('خاص','Private');
       return '<tr><td><bdi>'+esc(record.channel+' · '+record.account_id.slice(-6))+'</bdi></td><td>'+
        surface+(record.imported?' · '+t('مستورد','Imported'):'')+'</td><td>'+esc(states[record.status]||record.status)+'</td><td>'+record.n+'</td></tr>';
     });
     const body=values.map((row,i)=>'<tr>'+row.map((v,k)=>'<td>'+(k===1?
       '<button type="button" class="link-button" data-meter="'+i+'" aria-label="'+esc(row[0]+' · '+v)+'"><meter aria-hidden="true" min="0" max="'+maximum+'" value="'+v+'"></meter> '+v+'</button>':
       '<bdi>'+esc(String(v))+'</bdi>')+'</td>').join('')+'</tr>');
     const tt=data.tiktok_local||{};
     result.innerHTML=(Object.keys(tt).length?'<h3>TikTok Business</h3><p>'+t('حجوزات الرد الخاص','Private reservations')+' '+(tt.tiktok_reply||0)+
       ' · '+t('الردود العلنية','Public replies')+' '+(tt.tiktok_public||0)+' · '+t('الإشراف','Moderation')+' '+(tt.tiktok_moderation||0)+
       ' · '+t('محاكاة. أسعار المزوّد غير مؤكدة.','Simulation. Provider pricing unverified.')+'</p>':'')+'<h3>'+t('تقدير موارد X','X resource estimates')+'</h3><p>'+esc(data.price_version)+' · '+
       t('فتح سجل محلي لا يُحتسب قراءة مدفوعة.','Opening stored history is not a billed read.')+'</p>'+
       table(columns,body)+'<p data-tip role="tooltip" hidden></p>'+
       '<button type="button" class="outline" data-export>'+t('تنزيل الجدول','Download table')+'</button>'+
       '<details><summary>'+t('حالة الرسائل والتفاعلات','Message and interaction status')+'</summary>'+
       (distribution.length?table([t('الحساب','Account'),t('الجمهور','Audience'),t('الحالة','Status'),t('العدد','Count')],distribution):
         t('لا توجد عناصر في هذه الفترة.','No items for this period.'))+'</details>'+
       '<h3>'+t('مساحة العمل كاملة','Whole workspace')+'</h3><p>'+esc(advice)+'</p>'+
       '<p>'+t('المحجوز والمؤكد من الحد','Held and confirmed against cap')+' <bdi>'+money(budget.held_or_confirmed)+' / '+money(budget.cap)+'</bdi> · '+budget.alert+'%</p>'+
       '<p>'+t('حصة رسائل الخطة','Plan message quota')+' <bdi>'+quota_used+' / '+(plan_limit??unknown)+'</bdi></p>'+
       '<p>'+t('الحسابات','Accounts')+' '+money(base?.accounts)+' · '+t('الصادر','Outbound')+' '+money(base?.outbound)+
       ' · '+t('الأرقام','Numbers')+' '+money(base?.numbers)+' · Meta '+money(base?.meta)+'</p>'+
       '<p class="micro">'+t('التقدير يفترض حسابات نشطة وأرقامًا غير مستأجرة. الفاتورة منفصلة.','Estimate assumes active accounts and no rented numbers. Invoice separate.')+' '+esc(base?.as_of||'')+'</p>';
     const tip=result.querySelector('[data-tip]');
     for(const button of result.querySelectorAll('[data-meter]')){
       const index=Number(button.dataset.meter),meter=data.meters[index];
       const inspect=()=>{
         tip.hidden=false;
         tip.textContent=values[index][0]+' · '+columns[3]+' '+money(meter.estimate)+' · '+columns[5]+' '+money(meter.confirmed)+
          (meter.delayed?' · '+t('متأخر','Delayed'):'');
       };
       button.onclick=button.onfocus=button.onmouseenter=inspect;
       button.onblur=button.onmouseleave=()=>{tip.hidden=true};
       button.onkeydown=e=>{if(e.key==='Escape'&&!tip.hidden){e.stopPropagation();e.preventDefault();tip.hidden=true}};
     }
     result.querySelector('[data-export]').onclick=()=>{
       if(!valid())return;
       const csv=[['UTC','account',...columns],...values.map(row=>[month,account||'all',...row])]
         .map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n');
       const link=document.createElement('a');
       link.href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
       link.download='usage-'+month+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
     };
     result.inert=false;
     status.textContent=month+' UTC · '+choices.find(c=>c[0]===account)[1];
   }catch{if(valid()){result.replaceChildren();status.textContent=t('تعذّر التحميل. راجع الشهر والحساب.','Could not load. Check the month and account.')}}
 }
 form.addEventListener('input',()=>{revision++;result.inert=true;modal.markClean()});
 form.addEventListener('change',update);
 update();
}

function businessPhone(aid,live,reflect){
 const t=sv,base='/v2/zernio/phone/'+encodeURIComponent(aid);
 const modal=openDrawer({title:t('رقم واتساب للأعمال','WhatsApp Business number'),
   subtitle:t('محاكاة محلية · رقم واحد · لا رسوم أو رسائل فعلية','Local simulation · One number · No charges or live messages'),
   body:'<section data-phone><p role="status" aria-atomic="true"></p><div data-phone-stage></div></section>'});
 const root=modal.querySelector('[data-phone]'),stage=root.querySelector('[data-phone-stage]'),status=root.querySelector('[role=status]');
 const safe=()=>live()&&modal.open&&root.isConnected;
 const button=(key,text,primary=false)=>'<button type="button" data-phone-action="'+key+'" class="'+(primary?'':'outline')+'">'+esc(text)+'</button>';
 const labels={cloud:t('السحابة فقط','Cloud API only'),coexistence:t('الهاتف ولبيلي معًا','Keep Business app + Cloud API'),
   activate:t('تنشيط الرقم','Activate number'),check:t('فحص الرقم والاشتراك','Check number and subscription'),
   disconnect:t('محاكاة فصل الهاتف','Simulate phone disconnect'),rollback:t('تعليق الرقم','Pause number'),
   history:t('استيراد الصفحة التالية','Import next page'),decline:t('إيقاف الاستيراد','Stop import'),
   incoming:t('محاكاة وارد','Simulate inbound'),phone_reply:t('محاكاة رد من الهاتف','Simulate phone reply'),
   resume:t('استعادة التحكم','Resume control'),reload:t('تحديث','Refresh'),refresh:t('تجديد الجلسة','Refresh session'),
   deny:t('رفض','Decline'),allow:t('موافقة تجريبية','Simulate approval'),cancel:t('رجوع','Back')};
 const history={declined:t('لم تتم مشاركة السجل','History declined'),partial:t('سجل جزئي','Partial history'),
   requested:t('استيراد محدود بموافقة المسؤول','Limited import with consent'),
   already_synced:t('سبق استخدام فرصة المشاركة','History already shared'),refused:t('رُفض الاستيراد','Import refused')};
 const sources={cloud_api:t('الواجهة السحابية','Cloud API'),whatsapp_business_app:t('تطبيق الأعمال','Business app'),
   meta_business_agent:t('مساعد Meta','Meta Business Agent'),unknown:t('مصدر غير معروف','Unknown source')};
 const b=key=>button(key,labels[key]);
 let info,mode='',state='',timer,busy=false;
 const cancel=()=>{
   clearTimeout(timer);
   const previous=state;state='';
   if(previous&&live())send(base+'/complete','POST',{state:previous,decision:'cancel'}).catch(()=>{});
 };
 modal.addEventListener('close',cancel,{once:true});
 function focus(key){
   (stage.querySelector('[data-phone-action="'+key+'"]')||stage.querySelector('button'))?.focus();
 }
 function render(result,restore){
   info=result;reflect(info);
   const note=info.health==='phone_disconnected'?t('فُصل الرقم من الهاتف. يلزم ربط جديد ولو كان الرمز صالحًا.',
     'Disconnected on the phone. Reconnect even if the access token is valid.'):
     t('يلزم التحقق من الرقم والاشتراك قبل أي إرسال.','Verify the number and subscription before sending.');
   stage.innerHTML='<details><summary>'+t('الأهلية والتكلفة','Eligibility and fees')+'</summary><p>'+
    t('لأرقام أعمال موثّقة فقط. لا تدعم الأرقام الشخصية أو المكالمات أو المجموعات. قد تطبق رسوم المزوّد وMeta. تجنّب نقل الرقم من مزوّد آخر دون خطة مستقلة.',
      'Verified business numbers only. Personal accounts, calls and groups are unsupported. Provider and Meta fees may apply. Transferring from another provider requires a separate plan.')+'</p></details>';
   if(!info.mode){
     stage.insertAdjacentHTML('beforeend','<h3>'+labels.cloud+'</h3><p>'+
       t('رقم سحابي موجود، بلا استخدام تطبيق الهاتف أو استيراد سجله.','Existing cloud number without phone app or history import.')+'</p>'+b('cloud')+
       '<h3>'+labels.coexistence+'</h3><p>'+t('يتطلب تطبيق الأعمال المؤهل وتأكيد الملكية. السجل اختياري وجزئي، بحد ٢٠ رسالة في الثانية.',
       'Requires an eligible Business app and proof of ownership. Optional partial history, up to 20 messages per second.')+'</p>'+b('coexistence'));
   }else{
     mode=info.mode;
     const health=info.active?t('الرقم والاشتراك متصلان في المحاكاة','Number and subscription connected in simulation'):note;
     stage.insertAdjacentHTML('beforeend','<h3>'+labels[mode]+'</h3><p data-phone-health>'+health+'</p><p>'+
       t('آخر فحص','Last checked')+' · <bdi>'+esc(date(info.checked_at*1000))+'</bdi></p>');
     if(!info.active){
       stage.insertAdjacentHTML('beforeend',info.health==='setup'?b('activate'):
         button(mode,t('إعادة ربط الرقم نفسه','Reconnect same number'))+
         (info.health==='reverify'?b('check'):''));
     }else{
       const text=history[info.history]||t('السجل غير متاح','History unavailable');
       stage.insertAdjacentHTML('beforeend','<p data-history>'+text+' · '+t('جهات اتصال ','Contacts ')+info.contacts+
         ' · '+t('رسائل ','Messages ')+info.messages+'</p>'+
         (info.history==='requested'?b('history')+b('decline'):'')+
         '<p>'+t('لا يغيّر الاستيراد عدد غير المقروء. حدّث بعد معالجة الصف.','Import does not add unread messages. Refresh after queue processing.')+'</p>'+
         '<div class="actions">'+b('incoming')+(mode==='coexistence'?b('phone_reply'):'')+b('reload')+'</div><div data-owners></div>'+
         '<div class="actions">'+b('check')+b('disconnect')+b('rollback')+'</div>');
       const owners=stage.querySelector('[data-owners]'),seen=new Set();
       for(const [i,item] of info.sources.entries()){
         const row=document.createElement('p');
         const origin=item.direction==='in'?t('وارد','Inbound'):sources[item.send_origin]||sources.unknown;
         const outside=item.owner&&item.owner!=='app';
         row.textContent=[origin,date(item.occurred_at*1000),item.imported?t('سجل مستورد','Imported'):
           outside?t('تحكّم خارجي','External control'):t('تحكّم لبيلي','Labbily control')].join(' · ');
         if(!item.imported&&outside&&!seen.has(item.thread_id)){
           row.append(document.createTextNode(t(' · المتابعات معلّقة. استئنافها منفصل.',' · Follow-ups paused. Resume them separately.')));
           row.insertAdjacentHTML('beforeend',b('resume'));
           row.querySelector('button').dataset.index=String(i);seen.add(item.thread_id);
         }
         owners.append(row);
       }
     }
   }
   modal.markClean();focus(restore);
 }
 async function action(key,el){
   if(busy||!safe())return;
   busy=true;stage.setAttribute('aria-busy','true');status.textContent=t('جارٍ التحقق…','Checking…');
   let next=key;
   try{
     if(['cloud','coexistence','refresh'].includes(key)){
       if(key!=='refresh')mode=key;
       const session=await send(base+'/start','POST',{mode});
       state=session.state;
       if(!safe()){cancel();return}
       const qr=mode==='coexistence';
       stage.innerHTML='<h3>'+labels[mode]+'</h3><p>'+
         (qr?t('محاكاة QR في نافذة Meta المستضافة. لا يوجد رمز قابل للمسح. لا تشارك رمز التحقق أو PIN.',
         'Simulated QR in Meta’s hosted signup. No scannable code. Never share a verification code or PIN.'):
         t('محاكاة اختيار الحساب السحابي الموثّق.','Simulate selecting the verified cloud account.'))+'</p>'+
         (qr?'<label><input type="checkbox" name="history"> '+t('أوافق على استيراد جهات الاتصال والسجل المتاح فقط','Import contacts and available history with my consent')+'</label>':'')+
         '<div class="actions">'+b('cancel')+b('deny')+b('allow')+'</div>';
       status.textContent=t('تنتهي الجلسة خلال دقيقتين.','The session expires in two minutes.');
       clearTimeout(timer);
       timer=setTimeout(()=>{
         if(!safe()||state!==session.state||busy)return;
         state='';stage.innerHTML=b('refresh')+b('cancel');
         status.textContent=t('انتهت جلسة الربط. جدّدها للمتابعة.','Signup expired. Refresh to continue.');focus('refresh');
       },session.expires_in*1000);
       focus('allow');return;
     }
     let result,message='';
     if(['allow','deny','cancel'].includes(key)){
       clearTimeout(timer);
       const token=state;state='';
       if(token)result=await send(base+'/complete','POST',{state:token,decision:key,history:!!stage.querySelector('[name=history]')?.checked});
       if(key!=='allow'){
         result=info;next=mode;
         if(key==='deny')message=t('رُفض التفويض. لم يتغيّر الرقم.','Access denied. Number unchanged.');
       }
     }else if(key==='reload')result=await api(base);
     else{
       if(['rollback','resume','disconnect'].includes(key)&&!await confirmDialog({title:labels[key],
         body:t('لا يمكن استرجاع ما قُبل. لا تُستأنف أي متابعة تلقائيًا.','Accepted messages cannot be recalled. Follow-ups do not restart automatically.')})){
         status.textContent='';return;
       }
       const owner=info.sources?.[Number(el.dataset.index)];
       result=await send(base+'/action','POST',{action:key,grant:info.grant,cursor:info.cursor||'',
         thread:owner?.thread_id||'',changed_at:owner?.changed_at||0});
       if(['phone_reply','history','incoming'].includes(key))message=t('أُضيف للمعالجة المحلية. حدّث بعد المعالجة.','Queued locally. Refresh after processing.');
     }
     if(safe()){render(result,next);status.textContent=message}
   }catch(error){
     if(!safe())return;
     if(info)render(info,mode);else stage.innerHTML=b('reload');
     status.textContent=({expired_signup:t('انتهت الجلسة. ابدأ من جديد.','Session expired. Start again.'),
       sandbox_busy:t('انتظر انتهاء جلسة الاختبار.','Wait for the sandbox session to expire.'),
       not_registered:t('الرقم غير مسجل في تطبيق الأعمال. لم يتم تحويله.','Number not registered in the Business app. No conversion made.'),
       reconcile_before_retry:t('طابق النتائج المجهولة قبل إعادة الربط.','Reconcile unknown outcomes before reconnecting.')
     })[error.code]||t('تعذر التحقق. راجع الملكية والحالة قبل إعادة المحاولة.','Could not verify. Check ownership and status before retrying.');
   }finally{busy=false;stage.removeAttribute('aria-busy')}
 }
 stage.onclick=e=>{const el=e.target.closest('[data-phone-action]');if(el)action(el.dataset.phoneAction,el)};
 action('reload');
}

function businessReviews(stage,aid,live,place){
 const t=sv, root=document.createElement('section'), path='/v2/zernio/reviews/'+encodeURIComponent(aid);
 const title=t('تقييمات علنية','Public reviews'), drafts=new Map();
 root.dataset.reviews='';
 root.innerHTML='<h3 tabindex="-1">'+title+'</h3><p class="micro">'+
   t('بيانات اختبار محلية. لا نشر فعلي ولا رسائل خاصة.','Local test data. No live publishing or private messaging.')+
   '</p><div class="v3-actions" data-tools></div><p role="status"></p><div data-results></div>';
 stage.append(root);
 const tools=root.querySelector('[data-tools]'), output=root.querySelector('[data-results]');
 const status=root.querySelector('[role=status]'),heading=root.querySelector('h3');
 const button=(name,fn,key)=>{
   const b=document.createElement('button');
   b.type='button';b.textContent=name;b.className='outline';b.dataset.reviewAction=key;b.onclick=fn;return b;
 };
 const text=(node,tag,value)=>{
   const el=document.createElement(tag);el.dir='auto';el.textContent=value;node.append(el);return el;
 };
 const valid=()=>live()&&root.isConnected;
 let sequence=0, page=0;
 const refresh=button(t('تحديث القائمة','Refresh list'),()=>load(page,true),'refresh');
 tools.append(refresh);
 const sync=button(t('مزامنة تجريبية','Simulate sync'),null,'sync');
 tools.append(sync);
 function metrics(data,active){
   const m=data.metrics, stars=t('النجوم','Stars'),count=t('التقييمات','Reviews');
   const rows=m.stars.map((n,i)=>'<tr><th scope="row">'+(i+1)+'/5</th><td><button class="link-button" type="button" data-stars="'+(i+1)+
     '" aria-label="'+(i+1)+'/5 · '+n+' '+count+'"><meter aria-hidden="true" min="0" max="'+Math.max(1,m.total)+'" value="'+n+'"></meter> '+n+'</button></td></tr>');
   const region=document.createElement('section');
   region.innerHTML=table([stars,count],rows);
   const total=t('ردود مؤكدة من كل التقييمات','Confirmed replies of all reviews')+' '+m.replied+'/'+m.total;
   text(region,'p',total+' · '+t('غير مؤكد','Uncertain')+' '+m.unknown+' · '+t('مواقع مقيّمة','Reviewed locations')+' '+m.locations);
   text(region,'p',t('متوسط الثواني حتى الرد الحالي للتقييمات المؤرّخة','Mean seconds to current reply, timed reviews only')+
      ' ('+m.timed+') · '+(m.seconds??t('غير معروف','Unknown')));
   const tip=text(region,'p','');tip.setAttribute('role','tooltip');tip.hidden=true;
   for(const b of region.querySelectorAll('[data-stars]')){
     b.onfocus=b.onclick=b.onmouseenter=()=>{tip.textContent=place(data.location)+' · '+b.getAttribute('aria-label');tip.hidden=false};
     b.onblur=b.onmouseleave=()=>{tip.hidden=true};
     b.onkeydown=e=>{if(e.key==='Escape'&&!tip.hidden){e.preventDefault();e.stopPropagation();tip.hidden=true}};
   }
   region.append(button(t('تصدير إحصاءات الموقع','Export location metrics'),async()=>{
     try{
       const current=await api(path);
       if(!active())return;
       if(current.account!==aid||current.grant!==data.grant||JSON.stringify(current.metrics)!==JSON.stringify(m)){
         status.textContent=t('تغيّرت الإحصاءات. حدّث القائمة.','Metrics changed. Refresh the list.');return;
       }
       const csv=[['location','stars','count','total','replied','unknown','timed','mean_seconds'],
          ...m.stars.map((n,i)=>[data.location,i+1,n,m.total,m.replied,m.unknown,m.timed,m.seconds??''])]
          .map(r=>r.join(',')).join('\r\n');
       const link=document.createElement('a');
       link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
       link.download='reviews-'+data.location+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
     }catch{if(active())status.textContent=t('تعذّر التصدير. راجع الصلاحية.','Export unavailable. Check permissions.')}
   },'export'));
   output.append(region);
 }
 function review(data,item,active){
   const card=document.createElement('article'), id=item.review_ref;
   card.dataset.review=id;card.tabIndex=-1;card.style.overflowWrap='anywhere';
   const label=place(data.location)+' · '+title+' · '+item.rating+'/5 · '+id;
   card.setAttribute('aria-label',label);
   const days=Math.max(0,Math.floor((Date.now()/1000-item.created_at)/86400));
   text(card,'h4',label);
   const age=days+' '+t('يوم منذ التقييم','days since review')+' · '+date(item.created_at*1000);
   const source=item.source==='local'?t('محاكاة','Simulation'):item.source==='sync'?t('مزامنة','Sync'):t('حدث موثّق','Signed event');
   text(card,'p',age+' · '+source+' · '+t('آخر تحديث','Last change')+' '+date(item.changed_at*1000));
   text(card,'p',item.content||t('تقييم بلا نص','Rating only'));
   if(item.owner_reply)text(card,'p',t('الرد العلني الحالي','Current public reply')+' · '+item.owner_reply);
   output.append(card);
   if(item.uncertain){text(card,'p',t('نتيجة غير مؤكدة. طابق الرد قبل إعادة المحاولة.','Uncertain result. Reconcile before retrying.'));return}
   const pathAction=path+'/'+encodeURIComponent(id)+'/action';
   const target={location:data.location,grant:data.grant,version:item.version};
   const field=document.createElement('textarea'),actions=document.createElement('div');
   actions.className='v3-actions';
   field.dir='auto';field.maxLength=4096;field.setAttribute('aria-label',t('مسودة الرد العلني','Public reply draft')+' · '+label);
   field.value=drafts.get(id)??item.owner_reply??'';
   field.oninput=()=>drafts.set(id,field.value);
   let busy=false;
   async function act(operation){
     if(!active()||busy)return;
     const draft=operation==='draft',remove=operation==='delete',message=field.value;
     if(!draft&&!remove&&!message.trim()){field.focus();return}
     busy=true;actions.inert=true;field.readOnly=true;
     const params={...target,operation,...(draft?{language:LANG}:remove?{}:{message})};
     const trigger=actions.querySelector('[data-review-action="'+operation+'"]');
     try{
       const result=await send(pathAction,'POST',params);
       if(!active())return;
       if(draft){
         field.value=result.message;drafts.set(id,field.value);
         status.textContent=t('اقتراح محلي. حرّره وراجعه قبل التأكيد.','Local suggestion. Edit and review before confirming.');
         field.focus();return;
       }
       if(!result.confirmation||result.location!==data.location||result.review!==id||result.operation!==operation)throw Error();
       const ok=await confirmDialog({title:remove?t('حذف ردّ النشاط العلني؟','Delete the public business reply?'):
         t('مراجعة الرد العلني','Review public reply'),body:[label,age,item.content,remove?item.owner_reply:result.message].join(' · '),
         confirm:remove?t('تأكيد الحذف التجريبي','Confirm simulated deletion'):t('تأكيد الرد التجريبي','Confirm simulated reply'),danger:remove});
       if(!active())return;
       if(!ok||field.value!==message){actions.inert=false;trigger.focus();return}
       const outcome=await send(pathAction,'POST',{...params,confirmation:result.confirmation,confirm_public:true});
       if(!active())return;
       if(outcome.state==='accepted')drafts.delete(id);
       await load(page,true,id);
     }catch(e){
       if(!active())return;
       status.textContent=e.status===409?t('تغيّرت الحالة. حدّث القائمة وقارن المسودة قبل التأكيد.','State changed. Refresh the list and compare your draft before confirming.'):
         t('تعذّر التأكيد. راجع الصلاحيات والحالة قبل الإعادة.','Unable to confirm. Check permissions and status before retrying.');
       refresh.focus();
     }finally{
       busy=false;actions.inert=false;field.readOnly=false;
       if(active()&&document.activeElement===document.body)trigger?.focus();
     }
   }
   if(data.permissions.includes('review.reply')){
     card.append(field);
     const mode=item.owner_reply?'edit':'reply';
     actions.append(button(t('مسودة ذكاء اصطناعي محلية','Local AI draft'),()=>act('draft'),'draft'),
         button(item.owner_reply?t('معاينة التعديل العلني','Preview public edit'):t('معاينة الرد العلني','Preview public reply'),()=>act(mode),mode));
   }else text(card,'p',t('صلاحية الرد غير متاحة.','Reply permission unavailable.'));
   if(item.owner_reply&&data.permissions.includes('review.delete'))actions.append(button(t('حذف ردي','Delete my reply'),()=>act('delete'),'delete'));
   card.append(actions);
 }
 async function load(index,focus=false,reviewId=''){
   const turn=++sequence,active=()=>valid()&&sequence===turn;
   sync.disabled=true;output.inert=true;
   status.textContent=t('تحديث التقييمات…','Updating reviews…');
   try{
     const data=await api(path+'?page='+index);
     if(!active()||data.account!==aid)return;
     heading.textContent=place(data.location)+' · '+title;
     output.replaceChildren();page=index;
     metrics(data,active);
     for(const item of data.items)review(data,item,active);
     if(!data.items.length)text(output,'p',t('لا تقييمات محفوظة. جرّب المزامنة المحلية.','No stored reviews. Try local sync.'));
     if(page)output.append(button(t('السابق','Previous'),()=>load(page-1,true),'previous'));
     if(data.more)output.append(button(t('التالي','Next'),()=>load(page+1,true),'next'));
     status.textContent=data.partial?t('سجل جزئي. أكمل المزامنة.','Partial history. Continue sync.'):'';
     sync.textContent=data.partial?t('متابعة المزامنة','Continue sync'):t('مزامنة تجريبية','Simulate sync');
     sync.disabled=false;output.inert=false;
     sync.onclick=async()=>{
       sync.disabled=true;
       try{
         await send(path+'/sync','POST',{grant:data.grant,page_token:data.page_token});
         if(active())await load(0,true);
       }catch{if(active()){status.textContent=t('تعذّرت المزامنة. حدّث القائمة.','Sync failed. Refresh the list.');refresh.focus()}}
     };
     if(focus)(output.querySelector('[data-review="'+reviewId+'"]')||heading).focus();
   }catch{
     if(active()){output.replaceChildren();status.textContent=t('راجع صلاحية الموقع وأعد التفويض.','Check location permissions and reauthorize.');refresh.focus()}
   }
 }
 load(0);
}
