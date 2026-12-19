'use strict';
// Channels directory renderers: official colour logos (21st.dev / svgl), the fan of channel cards and one row per app.
// Logos live in one rendered sprite so gradients keep working when a row is hidden.
const channelLogoSymbols={
 whatsapp:['0 0 360 362','<path fill="#25D366" d="M307.5 52.6A178 178 0 0 0 180.8 0C82 0 1.5 80.4 1.5 179.2c0 31.6 8.2 62.4 23.9 89.6L0 361.7l95-24.9a178.8 178.8 0 0 0 85.7 21.8h.1c98.8 0 179.2-80.4 179.2-179.2 0-47.9-18.6-92.9-52.5-126.8ZM180.8 328.4h-.1a149 149 0 0 1-75.8-20.8l-5.4-3.2-56.4 14.8 15-55-3.5-5.6A148.4 148.4 0 0 1 31.7 179.2c0-82.1 66.9-149 149-149 39.8 0 77.2 15.5 105.4 43.7a148.1 148.1 0 0 1 43.6 105.4c0 82.1-66.9 149-149 149Zm81.7-111.6c-4.5-2.2-26.5-13.1-30.6-14.6-4.1-1.5-7.1-2.2-10.1 2.2-3 4.5-11.6 14.6-14.2 17.6-2.6 3-5.2 3.4-9.7 1.1-4.5-2.2-18.9-7-36-22.2-13.3-11.9-22.3-26.5-24.9-31-2.6-4.5-.3-6.9 2-9.1 2-2 4.5-5.2 6.7-7.8 2.2-2.6 3-4.5 4.5-7.5 1.5-3 .7-5.6-.4-7.8-1.1-2.2-10.1-24.3-13.8-33.3-3.6-8.7-7.3-7.5-10.1-7.7-2.6-.1-5.6-.2-8.6-.2s-7.8 1.1-11.9 5.6c-4.1 4.5-15.7 15.3-15.7 37.4s16 43.3 18.3 46.3c2.2 3 31.6 48.2 76.5 67.6 10.7 4.6 19 7.4 25.5 9.4 10.7 3.4 20.5 2.9 28.2 1.8 8.6-1.3 26.5-10.8 30.2-21.3 3.7-10.5 3.7-19.4 2.6-21.3-1.1-1.9-4.1-3-8.6-5.2Z"/>'],
 instagram:['0 0 64 64','<defs><radialGradient id="logo-ig-g" cx="30%" cy="107%" r="150%"><stop offset="0" stop-color="#fdf497"/><stop offset=".1" stop-color="#fdf497"/><stop offset=".5" stop-color="#fd5949"/><stop offset=".68" stop-color="#d6249f"/><stop offset="1" stop-color="#285AEB"/></radialGradient></defs><rect width="64" height="64" rx="16" fill="url(#logo-ig-g)"/><rect x="14" y="14" width="36" height="36" rx="11" fill="none" stroke="#fff" stroke-width="4.5"/><circle cx="32" cy="32" r="8.5" fill="none" stroke="#fff" stroke-width="4.5"/><circle cx="43" cy="21" r="2.8" fill="#fff"/>'],
 messenger:['0 0 256 256','<defs><radialGradient id="logo-ms-g" cx="19%" cy="99%" r="109%"><stop offset="0" stop-color="#09F"/><stop offset=".61" stop-color="#A033FF"/><stop offset=".93" stop-color="#FF5280"/><stop offset="1" stop-color="#FF7061"/></radialGradient></defs><path fill="url(#logo-ms-g)" d="M128 0C55.9 0 0 52.8 0 124.2c0 37.3 15.3 69.6 40.2 91.8a10 10 0 0 1 3.4 7.3l.7 22.8c.2 7.3 7.7 12 14.4 9L84.1 244a10 10 0 0 1 6.8-.5c11.7 3.2 24.1 4.9 37.1 4.9 72.1 0 128-52.8 128-124.2S200.1 0 128 0Z"/><path fill="#FFF" d="m51.1 160.5 37.6-59.7c6-9.5 18.8-11.9 27.8-5.1l29.9 22.4a7.7 7.7 0 0 0 9.3 0l40.4-30.7c5.4-4.1 12.4 2.4 8.8 8.1l-37.6 59.7c-6 9.5-18.8 11.9-27.8 5.1l-29.9-22.4a7.7 7.7 0 0 0-9.3 0l-40.4 30.7c-5.4 4.1-12.4-2.4-8.8-8.1Z"/>'],
 telegram:['0 0 256 256','<circle cx="128" cy="128" r="128" fill="#229ED9"/><path fill="#FFF" d="M57.9 126.6c37.3-16.2 62.2-27 74.7-32.1 35.6-14.8 42.9-17.4 47.8-17.4 1 0 3.4.2 4.9 1.5 1.3 1 1.6 2.5 1.8 3.5.2 1 .4 3.3.2 5-1.9 20.2-10.3 69.4-14.5 92-1.8 9.6-5.3 12.8-8.7 13.1-7.4.7-13.1-4.9-20.3-9.6-11.3-7.4-17.6-12-28.6-19.2-12.6-8.3-4.4-12.9 2.8-20.4 1.9-2 34.6-31.7 35.3-34.4.1-.3.2-1.6-.6-2.3-.7-.7-1.8-.4-2.6-.3-1.1.3-19.1 12.2-54 35.7-5.1 3.5-9.7 5.2-13.9 5.1-4.6-.1-13.4-2.6-19.9-4.7-8-2.6-14.4-4-13.8-8.4.3-2.3 3.5-4.7 9.5-7.1Z"/>'],
 x:['0 0 64 64','<rect width="64" height="64" rx="14" fill="#000"/><path fill="#fff" d="M36.4 28.6 50.9 12h-3.4L34.9 26.4 24.8 12H13.2l15.2 21.7L13.2 51h3.4l13.3-15.2L40.5 51h11.6L36.4 28.6Zm-4.7 5.4-1.5-2.2-12.3-17.2h5.3l9.9 13.9 1.5 2.2 12.9 18h-5.3L31.7 34Z"/>'],
 tiktok:['0 0 352 399','<path fill="#25f4ee" d="M137.2 157v-15.6c-5.3-.7-10.8-1.2-16.3-1.2C54.2 140.2 0 194.5 0 261.1c0 40.9 20.4 77.1 51.6 99-20.1-21.6-32.5-50.5-32.5-82.3 0-65.7 52.7-119.3 118-120.8ZM140 333c29.7 0 54-23.7 55.1-53.1l.1-263.2h48.1c-1-5.4-1.6-11-1.6-16.7h-65.7l-.1 263.2c-1.1 29.5-25.4 53.1-55.1 53.1-9.2 0-18-2.3-25.6-6.3 10 13.9 26.3 23 44.8 23Zm193.1-227V91.4c-18.3 0-35.4-5.5-49.8-14.8 12.8 14.7 30.1 25.2 49.8 29.4Z"/><path fill="#fe2c55" d="M283.4 76.6c-14-16.1-22.5-37-22.5-59.9h-17.6c4.6 25 19.5 46.5 40.1 59.9ZM120.9 205.9c-30.4 0-55.2 24.8-55.2 55.2 0 21.2 12 39.6 29.6 48.9-6.6-9.1-10.5-20.2-10.5-32.2 0-30.4 24.8-55.2 55.2-55.2 5.7 0 11.1.9 16.3 2.6v-67.1c-5.3-.7-10.8-1.2-16.3-1.2-1 0-1.9.1-2.9.1v51.5c-5.2-1.6-10.6-2.6-16.3-2.6ZM333.1 106v51c-34 0-65.6-10.9-91.4-29.4v133.5c0 66.7-54.2 120.9-120.9 120.9-25.8 0-49.6-8.1-69.3-21.9 22.1 23.7 53.5 38.6 88.4 38.6 66.7 0 120.9-54.2 120.9-120.9V144.3c25.8 18.5 57.3 29.4 91.4 29.4V108c-6.6 0-13-.7-19.1-2Z"/><path class="logo-ink" d="M241.8 261.1V127.7c25.8 18.5 57.3 29.4 91.4 29.4V106c-19.7-4.2-37-14.8-49.8-29.4-20.6-13.4-35.4-34.9-40.1-59.9h-48.1l-.1 263.2c-1.1 29.5-25.4 53.1-55.1 53.1-18.4 0-34.7-9.1-44.8-23-17.6-9.3-29.6-27.7-29.6-48.9 0-30.4 24.8-55.2 55.2-55.2 5.7 0 11.1.9 16.3 2.6v-51.5c-65.3 1.5-118 55.1-118 120.8 0 31.8 12.3 60.7 32.5 82.3C71.2 373.9 95.1 382 120.9 382c66.7 0 120.9-54.2 120.9-120.9Z"/>'],
 googlebusiness:['0 0 92.3 132.3','<path fill="#1a73e8" d="M60.2 2.2A46 46 0 0 0 10.8 16.5l21.8 18.3L60.2 2.2z"/><path fill="#ea4335" d="M10.8 16.5A45.6 45.6 0 0 0 0 46.1c0 8.7 1.7 15.7 4.6 22l28-33.3-21.8-18.3z"/><path fill="#4285f4" d="M46.2 28.5a17.7 17.7 0 0 1 13.5 29.1l27.5-32.7A46.3 46.3 0 0 0 60.2 2.2L32.6 34.8a17.7 17.7 0 0 1 13.6-6.3"/><path fill="#fbbc04" d="M46.2 63.8a17.7 17.7 0 0 1-13.6-29l-28 33.3c4.8 10.6 12.8 19.2 21 29.9l34.1-40.5a17.7 17.7 0 0 1-13.5 6.3"/><path fill="#34a853" d="M59.1 109.2c15.4-24.1 33.3-35 33.3-63 0-7.7-1.9-14.9-5.2-21.3L25.6 98c2.6 3.4 5.3 7.3 7.9 11.3 9.4 14.5 6.8 23.1 12.8 23.1s3.4-8.7 12.8-23.2"/>'],
 snapchat:['0 0 64 64','<rect width="64" height="64" rx="16" fill="#FFFC00"/><path fill="#fff" stroke="#111" stroke-width="2.2" stroke-linejoin="round" d="M32 12c-7 0-11.5 5-11 12l.3 4.4c-1.3.6-3.3-.6-4 .7-.6 1.3 1.6 2.3 3.3 3-1 3.6-3.6 6.7-7.6 8 .4 1.8 2.6 2 4.6 2.4l.7 2.4c2.2-.3 3.8-.6 5.6.8 3.6 2.8 12.6 2.8 16.2 0 1.8-1.4 3.4-1.1 5.6-.8l.7-2.4c2-.4 4.2-.6 4.6-2.4-4-1.3-6.6-4.4-7.6-8 1.7-.7 3.9-1.7 3.3-3-.7-1.3-2.7-.1-4-.7l.3-4.4c.5-7-4-12-11-12Z"/>']
};
const channelLogoTitles={whatsapp:'WhatsApp',instagram:'Instagram',messenger:'Messenger',telegram:'Telegram',x:'X',tiktok:'TikTok',googlebusiness:'Google Business',snapchat:'Snapchat'};
function ensureLogoSprite(){
 if(document.getElementById('channel-logo-sprite'))return;
 document.body.insertAdjacentHTML('beforeend','<svg id="channel-logo-sprite" class="logo-sprite" aria-hidden="true" focusable="false"><defs>'+
  Object.entries(channelLogoSymbols).map(([key,[box,body]])=>'<symbol id="logo-'+key+'" viewBox="'+box+'">'+body+'</symbol>').join('')+'</defs></svg>');
}
// Decorative: the visible title next to it names the channel.
function channelLogo(key){
 if(!channelLogoSymbols[key])return typeof channelBadge==='function'?channelBadge(key,{size:'lg',decorative:true}):'';
 ensureLogoSprite();
 return '<svg class="channel-logo" data-logo="'+esc(key)+'" aria-hidden="true" focusable="false"><use href="#logo-'+esc(key)+'"/></svg>';
}
// The fan: WhatsApp (first item) in the middle, the rest alternating outwards. Each card is a button.
function channelFan(items){
 const fan=document.createElement('div');
 fan.className='channel-fan';fan.setAttribute('role','group');fan.setAttribute('aria-label',sv('القنوات المتاحة','Available channels'));
 const slots=[0,-1,1,-2,2,-3,3];
 fan.innerHTML=items.slice(0,7).map((item,i)=>'<button type="button" class="fan-card light" data-fan="'+esc(item.key)+'" data-i="'+slots[i]+'" data-state="'+esc(item.state)+'">'+channelLogo(item.key)+'<b>'+esc(item.title)+'</b> <small>'+esc(item.stateLabel)+'</small>'+
   (item.state==='connected'||item.state==='attention'?'<i class="fan-dot" aria-hidden="true"></i>':'')+'</button>').join('');
 return fan;
}
// One row per app (metaCount marks rows whose state comes from linked Meta accounts): logo, title with provider chips, description, state, actions.
function catalogRow({app,mark,title,text,state,providers=[],actions='',aliases='',metaCount=0}){
 const [code,label,tone='']=state;
 return '<article class="app-row" data-app="'+esc(app)+'" data-state="'+esc(code)+'"'+(aliases?' data-aliases="'+esc(aliases)+'"':'')+(metaCount?' data-meta-count="'+metaCount+'"':'')+'>'+
  '<span class="app-row-logo">'+mark+'</span>'+
  '<div class="app-row-title"><h4>'+esc(title)+'</h4>'+(providers.length?'<span class="app-row-via">'+providers.map(p=>'<span data-provider="'+esc(p.id)+'">'+esc(p.label)+'</span>').join('')+'</span>':'')+'</div>'+
  '<p>'+esc(text)+'</p>'+
  '<span class="status'+(tone?' '+tone:'')+'">'+esc(label)+'</span>'+
  '<div class="app-row-actions">'+actions+'</div></article>';
}
// Shared by the row chip and the connect drawer: linked simulated accounts of one channel, all healthy or not.
function simHealth(linked,key){
 const active=linked.filter(a=>a.status==='active'&&a.state==='verified'&&a.phone_health!=='reverify').length;
 const healthy=active===linked.length||key==='tiktok'&&active===1;
 return {active,healthy,label:healthy?sv('محاكاة مرتبطة','Linked simulation')+' · '+active:sv('راجع التفويض','Check authorization'),tone:healthy?'success':'warning'};
}
function catalogSummary({connected,attention,available}){
 const pill=(tone,n,ar,en)=>'<span class="catalog-pill" data-tone="'+tone+'"><i aria-hidden="true"></i>'+n+' '+sv(ar,en)+'</span>';
 return '<div class="catalog-summary">'+pill('success',connected,'متصلة','connected')+(attention?pill('warning',attention,'تحتاج مراجعة','need attention'):'')+pill('neutral',available,'متاحة للربط','available')+'</div>';
}
