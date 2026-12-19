// P15.4 A: "My channels". One card per connected account with its health, last activity and a 7-day trend.
// Data comes from /api/v2/channel-health (own tenant, counts and times only).
const chLocale=()=>LANG==='ar'?'ar-SA-u-ca-gregory-nu-latn':'en-GB';
function chAgo(seconds){
 if(!seconds)return sv('لا رسائل بعد','No messages yet');
 const diff=Math.round(seconds-Date.now()/1000),rtf=new Intl.RelativeTimeFormat(chLocale(),{numeric:'auto'});
 for(const [unit,size] of [['day',86400],['hour',3600],['minute',60]])if(Math.abs(diff)>=size)return rtf.format(Math.round(diff/size),unit);
 return sv('الآن','Just now');
}
function chSpark(series){
 const max=Math.max(1,...series),w=84,h=26,step=w/(series.length-1||1);
 const points=series.map((v,i)=>(i*step).toFixed(1)+','+(h-3-(v/max)*(h-6)).toFixed(1)).join(' ');
 return '<svg class="ch-spark" viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" aria-hidden="true" focusable="false"><polyline points="'+points+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>';
}
const CH_STATUS={
 ok:{tone:'ok',label:()=>sv('تعمل','Working'),text:()=>sv('تستقبل الرسائل وترسلها بشكل طبيعي.','Receiving and sending messages normally.')},
 quiet:{tone:'warn',label:()=>sv('هادئة على غير العادة','Unusually quiet'),text:()=>sv('لم تصل رسائل منذ أكثر من 48 ساعة، وهذا غير معتاد لهذه القناة. تأكد أنها ما زالت متصلة.','No messages for over 48 hours, which is unusual for this channel. Check that it is still connected.')},
 broken:{tone:'bad',label:()=>sv('تحتاج إعادة ربط','Needs reconnection'),text:()=>sv('انتهى التفويض. لن تصل الرسائل الجديدة ولن تُرسل الردود حتى تعيد الربط.','Authorization ended. New messages will not arrive and replies will not send until you reconnect.')},
 pending:{tone:'warn',label:()=>sv('بانتظار التحقق','Pending verification'),text:()=>sv('أُضيفت القناة وتنتظر التحقق من الاتصال.','The channel was added and is waiting for its connection to be verified.')}
};
function channelHealthSection(health,{reconnect,details,focus}){
 const section=document.createElement('section');
 section.className='ch-mine';section.setAttribute('aria-labelledby','ch-mine-title');
 const s=health.summary,pill=(tone,n,ar,en)=>n?'<span class="pc-pill pc-'+tone+'">'+n+' '+sv(ar,en)+'</span>':'';
 const source=a=>a.source==='zernio'?sv('عبر مقدم الخدمة','Via the service provider'):a.source==='meta'?sv('Meta مباشر','Meta direct'):sv('ربط مباشر','Direct connection');
 const titles=channelLogoTitles;
 section.innerHTML='<div class="ch-head"><div><h2 id="ch-mine-title">'+sv('قنواتي','My channels')+'</h2><p>'+sv('حالة كل حساب متصل وآخر نشاط له.','The state of each connected account and its latest activity.')+'</p></div>'
  +'<div class="ch-score">'+pill('ok',s.ok,'تعمل','working')+pill('warn',s.quiet,'هادئة','quiet')+pill('bad',s.broken,'تحتاج إعادة ربط','need reconnection')+pill('warn',s.pending,'بانتظار التحقق','pending')+'</div></div>'
  +'<div class="ch-grid">'+health.accounts.map(a=>{
   const st=CH_STATUS[a.status]||CH_STATUS.ok;
   const acts=(a.status==='broken'?'<button type="button" data-ch-reconnect>'+sv('إعادة الربط','Reconnect')+'</button>':'')
    +(health.simulation&&a.status!=='broken'?'<button type="button" class="outline" data-ch-test>'+sv('إرسال رسالة اختبار','Send test message')+'</button>':'')
    +'<button type="button" class="outline" data-ch-details>'+sv('التفاصيل','Details')+'</button>';
   return '<article class="ch-card" data-ch-account="'+esc(a.id)+'" data-status="'+esc(a.status)+'" data-channel="'+esc(a.channel)+'" data-source="'+esc(a.source)+'" tabindex="-1" aria-labelledby="ch-'+esc(a.id)+'">'
    +'<div class="ch-top">'+channelLogo(a.channel)+'<div class="ch-name"><b id="ch-'+esc(a.id)+'"><bdi>'+esc(a.label||titles[a.channel]||a.channel)+'</bdi></b><small>'+esc(titles[a.channel]||a.channel)+' · '+source(a)+'</small></div>'
    +'<span class="pc-pill pc-'+st.tone+'">'+st.label()+'</span></div>'
    +'<p class="ch-msg" data-tone="'+st.tone+'">'+st.text()+'</p>'
    +'<dl class="ch-stats"><div><dt>'+sv('آخر رسالة واردة','Last inbound')+'</dt><dd>'+chAgo(a.last_inbound_at)+'</dd></div><div><dt>'+sv('آخر رد صادر','Last outbound')+'</dt><dd>'+chAgo(a.last_outbound_at)+'</dd></div>'
    +'<div class="ch-trend"><dt>'+sv('7 أيام','7 days')+'</dt><dd>'+chSpark(a.week)+'<span>'+a.week_total.toLocaleString(chLocale())+' '+sv('رسالة','messages')+'</span></dd></div></dl>'
    +'<div class="ch-acts">'+acts+'</div><p class="ch-result" role="status"></p></article>';
  }).join('')+'</div>';
 const card=el=>{const c=el.closest('[data-ch-account]');return {el:c,account:health.accounts.find(a=>a.id===c.dataset.chAccount)}};
 section.addEventListener('click',async e=>{
  const button=e.target.closest('button');if(!button)return;
  const {el,account}=card(button);
  if(button.hasAttribute('data-ch-reconnect'))reconnect(account);
  else if(button.hasAttribute('data-ch-details'))details(account);
  else if(button.hasAttribute('data-ch-test')){
   const result=el.querySelector('.ch-result');button.disabled=true;result.textContent='';
   try{await send('/v2/channel-health/'+encodeURIComponent(account.id)+'/test','POST',{});
    result.dataset.tone='ok';result.textContent=sv('أُرسلت رسالة الاختبار في المحاكاة فقط. لم يُرسل شيء لأي عميل.','Test message sent in the simulation only. Nothing was sent to any customer.')}
   catch(error){result.dataset.tone='bad';result.textContent=serviceError(error)}
   finally{button.disabled=false}
  }
 });
 if(focus){const target=section.querySelector('[data-ch-account="'+CSS.escape(focus)+'"]');if(target){target.classList.add('ch-focus');requestAnimationFrame(()=>{target.scrollIntoView({block:'center'});target.focus({preventScroll:true})})}}
 return section;
}

// P15.4 C: the guided first connection. Shown instead of the hero while the company has no channel, and until the first
// channel has been tried once (a simulated test message or a real inbound message). Step 1 keeps its choice per member.
function firstConnectionGuide({offered,preferred,accounts,simulation,connect,finish}){
 const key='labbily.first-connection.'+me.id;
 let saved={};try{saved=JSON.parse(localStorage.getItem(key)||'{}')}catch{}
 const store=value=>{saved=value;try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
 const order=[...offered].sort((a,b)=>(preferred.includes(b.key)-preferred.includes(a.key)));
 let pick=order.find(o=>o.key===saved.channel)||order[0];
 const section=document.createElement('section');
 section.className='fc';section.setAttribute('aria-labelledby','fc-title');
 const titleOf=k=>offered.find(o=>o.key===k)?.title||channelLogoTitles[k]||k;
 const via=o=>o.provider==='zernio'?sv('عبر مقدم الخدمة','Through the service provider'):sv('عبر Meta مباشر','Through Meta direct');
 function paint(message){
  const account=accounts[0],chosen=accounts.length?account.channel:saved.channel;
  const done=[!!chosen,accounts.length>0,accounts.some(a=>a.tested)],count=done.filter(Boolean).length,active=done.indexOf(false);
  const step=(i,title,text,body,summary)=>`<li class="fc-step" data-state="${done[i]?'done':i===active?'active':'next'}"${i===active?' aria-current="step"':''}>
   <span class="fc-num" aria-hidden="true">${done[i]?icon('check'):i+1}</span><div class="fc-body"><h3>${title}</h3>${done[i]&&summary?`<p class="fc-summary">${summary}</p>`:`<p>${text}</p>`}${i===active?body:''}</div></li>`;
  const chips=`<fieldset class="fc-choices"><legend class="visually-hidden">${sv('القناة','Channel')}</legend>${order.map(o=>`<label class="fc-choice"><input type="radio" name="fc-channel" value="${esc(o.key)}"${o.key===pick?.key?' checked':''}>${channelLogo(o.key)}<span>${esc(o.title)}</span>${preferred.includes(o.key)?`<small>${sv('اخترتها في الإعداد','Chosen in setup')}</small>`:''}</label>`).join('')}</fieldset>
   <div class="fc-acts"><button type="button" data-fc-choose>${sv('متابعة مع','Continue with')} ${esc(pick?.title||'')}</button><span>${pick?via(pick):''}</span></div>`;
  const current=offered.find(o=>o.key===saved.channel);
  const connectBody=current?`<div class="fc-acts"><button type="button" data-fc-connect>${sv('ربط','Connect')} ${esc(current.title)}</button><span>${via(current)}</span></div>`:'';
  const testBody=account?(simulation
   ?`<div class="fc-acts"><button type="button" data-fc-test>${sv('إرسال رسالة اختبار','Send test message')}</button></div>`
   :`<div class="fc-acts"><button type="button" class="outline" data-fc-check>${sv('تحقق الآن','Check now')}</button></div>`):'';
  section.innerHTML=`<div class="fc-head"><h2 id="fc-title">${count===3?sv('قناتك جاهزة','Your channel is ready'):sv('اربط قناتك الأولى','Connect your first channel')}</h2>
   <p>${count===3?sv('تصل رسائل عملائك الآن إلى صندوق الوارد.','Your customers’ messages now arrive in the inbox.'):sv('ثلاث خطوات وتبدأ رسائل عملائك بالوصول إلى صندوق الوارد.','Three steps and your customers’ messages start arriving in the inbox.')}</p></div>
   <div class="fc-progress"><span id="fc-count">${count} ${sv('من 3 مكتملة','of 3 complete')}</span><progress max="3" value="${count}" aria-labelledby="fc-count"></progress></div>
   <ol class="fc-steps">
   ${step(0,sv('اختر القناة','Choose a channel'),sv('القنوات التي اخترتها في قائمة الإعداد تظهر أولًا.','Channels you chose in the setup checklist come first.'),chips,chosen?esc(titleOf(chosen))+(accounts.length?'':` · <button type="button" class="fc-link" data-fc-change>${sv('تغيير','Change')}</button>`):'')}
   ${step(1,sv('اربط الحساب','Connect the account'),sv('تفتح نافذة ربط القناة المختارة. تختار الحساب وتمنح الصلاحيات، ثم تعود هنا.','The chosen channel’s connection window opens. Pick the account and grant access, then come back here.'),connectBody,account?'<bdi>'+esc(account.label||titleOf(account.channel))+'</bdi>':'')}
   ${step(2,sv('جرّب الاستقبال','Try receiving'),simulation?sv('أرسل رسالة اختبار وتأكد أن القناة تعمل. في المحاكاة لا يُرسل شيء لأي عميل.','Send a test message to check the channel works. In the simulation nothing reaches any customer.')
     :sv('أرسل رسالة من هاتفك إلى هذا الحساب. تكتمل الخطوة عند وصولها.','Send a message from your phone to this account. The step completes when it arrives.'),testBody,sv('وصلت الرسالة','Message received'))}
   </ol>${count===3?`<div class="fc-acts"><button type="button" data-fc-finish>${sv('عرض قنواتي','Show my channels')}</button></div>`:''}<p class="fc-result" role="status">${message||''}</p>`;
 }
 section.addEventListener('change',e=>{if(e.target.name==='fc-channel'){pick=offered.find(o=>o.key===e.target.value);const b=section.querySelector('[data-fc-choose]');b.textContent=sv('متابعة مع','Continue with')+' '+pick.title;b.nextElementSibling.textContent=via(pick)}});
 section.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-fc-choose')&&pick){store({...saved,channel:pick.key,started:true});paint();section.querySelector('[data-fc-connect]')?.focus()}
  else if(b.hasAttribute('data-fc-change')){store({...saved,channel:''});paint();section.querySelector('input[name=fc-channel]:checked')?.focus()}
  else if(b.hasAttribute('data-fc-connect'))connect(saved.channel);
  else if(b.hasAttribute('data-fc-check')||b.hasAttribute('data-fc-finish')){if(b.hasAttribute('data-fc-finish'))store({});finish()}
  else if(b.hasAttribute('data-fc-test')){
   b.disabled=true;
   try{await send('/v2/channel-health/'+encodeURIComponent(accounts[0].id)+'/test','POST',{});accounts[0].tested=true;
    paint(sv('أُرسلت رسالة الاختبار في المحاكاة فقط.','Test message sent in the simulation only.'));section.querySelector('[data-fc-finish]')?.focus()}
   catch(error){b.disabled=false;section.querySelector('.fc-result').textContent=serviceError(error)}
  }
 });
 paint();
 return section;
}
// The guide shows while the company has no channel, or after it was started until a channel has been tried.
function firstConnectionWanted(health){
 if(!health?.accounts)return false;
 let saved={};try{saved=JSON.parse(localStorage.getItem('labbily.first-connection.'+me.id)||'{}')}catch{}
 return !health.accounts.length||(!!saved.started&&!health.accounts.some(a=>a.tested));
}
