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
 const source=a=>a.source==='zernio'?sv('عبر مقدم الخدمة','Via the service provider'):sv('Meta مباشر','Meta direct');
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
