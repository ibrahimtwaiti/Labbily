'use strict';
// Marks come from the shared channel registry (ui-components.js); website chat falls back to the chat icon.
function channelLogo(key){return channelRegistry[key]?channelMark(key):icon('chat')}
const connectedChannelDetails=channelsView;
// P10.6: the base view and three integrations render in four network steps, then this directory reorganises them.
// Composing in a hidden staging element and revealing once removes the layout shift (Channels CLS 0.27). `main`
// becomes the real outlet after the reveal, so later handlers find their elements; a refresh from inside the chain
// passes the staging element back and is redirected to the outlet.
channelsView=async function(target){
 const outlet=target.composeTarget||target;
 let main=document.createElement('div');main.hidden=true;main.composeTarget=outlet;outlet.append(main);
 const reveal=()=>{const staging=main;main=outlet;outlet.replaceChildren(...staging.childNodes)};
 try{await connectedChannelDetails(main)}catch(error){main.remove();throw error}
 const grid=main.querySelector('.service-accounts');
 if(!grid){reveal();return}
 const headingEl=main.querySelector('.page-heading'),directory=document.createElement('div');
 directory.className='channel-directory';
 directory.innerHTML='<nav class="channel-nav" aria-label="'+sv('القنوات والتطبيقات','Channels and apps')+'"><h3>'+sv('القنوات والتطبيقات','Channels and apps')+'</h3>'+studioButton('channel-apps',sv('دليل التطبيقات','App directory'))+studioButton('channel-accounts',sv('الحسابات والتشغيل','Accounts and operations'))+'</nav><section class="channel-apps"><header class="studio-tools"><h2>'+sv('التطبيقات','Apps')+'</h2><input class="search" type="search" id="app-search" aria-label="'+sv('بحث في التطبيقات','Search apps')+'" placeholder="'+sv('ابحث عن تطبيق…','Search apps…')+'"></header></section>';
 const sections=Array.from(main.children).filter(el=>el!==headingEl&&el!==grid);
 const setupPanels=['#meta-prepare','#facebook-prepare','#instagram-connect'].map(s=>main.querySelector(s)?.closest('section'));
 main.prepend(headingEl,directory);
 const catalog=directory.querySelector('.channel-apps'),nav=directory.querySelector('nav');
 const ops=document.createElement('section');ops.className='channel-operations';directory.append(ops);
 sections.filter(el=>!setupPanels.includes(el)).forEach(el=>ops.append(el));
 const detail=document.createElement('div');detail.className='channel-details';catalog.append(grid,detail);
 for(const panel of setupPanels)if(panel){panel.hidden=true;detail.append(panel)}
 const names={whatsapp:'WhatsApp Business',instagram:'Instagram',messenger:'Facebook Messenger',snapchat:'Snapchat',tiktok:'TikTok',webchat:sv('نافذة دردشة الموقع','Website chat widget')};
 const selectors={whatsapp:'#meta-prepare',instagram:'#instagram-connect',messenger:'#facebook-prepare'};
 const order=['whatsapp','messenger','instagram','webchat','snapchat','tiktok'];
 const cards=Array.from(grid.querySelectorAll('article')).sort((a,b)=>order.indexOf(a.querySelector('.service-channel').textContent)-order.indexOf(b.querySelector('.service-channel').textContent));
 cards.forEach(card=>grid.append(card));
 for(const card of cards){
  const key=card.querySelector('.service-channel').textContent.toLowerCase();
  const title=card.querySelector('h2'),kind=title.textContent;title.textContent=names[key]||key;
  card.classList.add('catalog-card');card.querySelector('.service-channel').remove();
  const badge=document.createElement('span');badge.className='channel-mark '+key;badge.innerHTML=channelLogo(key);card.prepend(badge);
  const label=document.createElement('small');label.textContent=kind;title.after(label);
  if(selectors[key]){
   const go=document.createElement('button');go.className='light';go.textContent=sv('إعداد الاتصال','Set up connection');card.insertBefore(go,card.querySelector('.channel-account-summary'));
   go.dataset.connect=key;go.onclick=()=>openConnector(key);
  }
 }
 const guides={
  messenger:[[sv('صلاحية إدارة الصفحة','Page access'),sv('استخدم حساب فيسبوك الذي يدير الصفحة المطلوبة.','Use the Facebook account that manages the Page.')],[sv('اختيار الصفحة','Choose a Page'),sv('وافق على التفويض ثم حدّد صفحة العمل من الحسابات المتاحة.','Authorize access and choose your business Page.')],[sv('التحقق من الأحداث','Check events'),sv('فعّل الاشتراك ثم أرسل رسالة إلى الصفحة من حساب اختبار.','Subscribe to events and message the Page from a test account.')]],
  instagram:[[sv('حساب احترافي','Professional account'),sv('جهّز حساب الأعمال أو المنشئ المراد ربطه.','Use the business or creator account you want to connect.')],[sv('تفويض Instagram','Authorize Instagram'),sv('سجّل الدخول في نافذة Instagram وامنح الصلاحيات المطلوبة.','Sign in to Instagram and grant the requested permissions.')],[sv('اختبار الرسائل','Test messaging'),sv('أرسل رسالة إلى الحساب وافتح صندوق الوارد للتحقق من وصولها.','Message the account and check the inbox for delivery.')]]
 };
 function openConnector(key){
  const control=main.querySelector(selectors[key]),panel=control.closest('section');
  showApps(true);grid.hidden=true;catalog.querySelector('header').hidden=true;none.hidden=true;
  detail.hidden=false;panel.hidden=false;
  if(!panel.querySelector('.connector-header')){
   const header=document.createElement('header');header.className='connector-header';
   header.innerHTML='<span class="channel-mark '+key+'">'+channelLogo(key)+'</span><div><small>Meta Business</small><h2>'+names[key]+'</h2></div>'+studioButton('back-'+key,sv('دليل التطبيقات','App directory'));
   panel.querySelector('h2')?.remove();panel.prepend(header);header.querySelector('button').onclick=()=>{showApps(true);grid.querySelector('[data-connect='+key+']')?.focus()};
   if(guides[key]){const guide=document.createElement('ol');guide.className='connection-steps';guide.innerHTML=guides[key].map(([t,d],i)=>'<li><b>'+String(i+1).padStart(2,'0')+'</b><div><strong>'+t+'</strong><p>'+d+'</p></div></li>').join('');header.after(guide);
    if(control.disabled){const note=document.createElement('p');note.className='connector-note';note.textContent=sv('الخطوة المطلوبة من مدير مقدم الخدمة: تجهيز تطبيق القناة وعنوان العودة وإتاحة مساحة العمل.','The service provider must configure the channel app, its callback and workspace access.');guide.after(note)}
   }
  }
  panel.tabIndex=-1;panel.focus({preventScroll:true});headerIntoView(panel);
 }
 function headerIntoView(el){el.scrollIntoView({block:'start'})}
 // P9-R7: the WhatsApp website button has its own builder (settings); the quick direct link stays here.
 const widget=document.createElement('article');widget.className='catalog-card';
 widget.innerHTML='<span class="channel-mark whatsapp">'+channelLogo('whatsapp')+'</span><h2>'+sv('زر واتساب للموقع','Website WhatsApp button')+'</h2><p>'+sv('زر عائم بأكثر من وجهة يجمع رقم الزائر ثم يفتح واتساب، أو رابط مباشر سريع.','A floating button with several destinations that collects the visitor number and opens WhatsApp, or a quick direct link.')+'</p>'
  +'<div class="actions"><a class="button" id="wa-widget-builder" href="'+(typeof settingsHref==='function'?settingsHref('wa-widget'):'/app/settings?section=wa-widget&lang='+LANG)+'">'+sv('فتح المنشئ','Open builder')+'</a>'+studioButton('wa-link-tool',sv('رابط مباشر','Direct link'))+'</div>';
 grid.append(widget);cards.push(widget);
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
 const search=catalog.querySelector('input'),none=document.createElement('p');none.textContent=sv('لا توجد تطبيقات تطابق البحث','No matching apps');none.hidden=true;grid.after(none);
 search.oninput=()=>{for(const card of cards)card.hidden=!card.textContent.toLowerCase().includes(search.value.trim().toLowerCase());none.hidden=cards.some(c=>!c.hidden)};
 function showApps(show){
  catalog.hidden=!show;ops.hidden=show;detail.hidden=true;grid.hidden=false;catalog.querySelector('header').hidden=false;setupPanels.forEach(p=>{if(p)p.hidden=true});search.oninput();
  nav.querySelector('#channel-apps').setAttribute('aria-pressed',String(show));nav.querySelector('#channel-accounts').setAttribute('aria-pressed',String(!show));
 }
 nav.querySelector('#channel-apps').onclick=()=>showApps(true);nav.querySelector('#channel-accounts').onclick=()=>showApps(false);
 const add=main.querySelector('#service-add');if(add){add.textContent=sv('اختيار قناة','Choose channel');add.onclick=()=>{showApps(true);search.focus()}}
 showApps(true);
 reveal();
 const requested=new URLSearchParams(location.search).get('app');if(selectors[requested])openConnector(requested);
};
