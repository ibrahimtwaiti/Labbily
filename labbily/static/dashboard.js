'use strict';

function mountOperationalDashboard(main){
 const t=sv,{chart,panel,donut,spark,bars,format,events,stamp,labels,emptyPanel}=analyticsUI;
 const title={
  waiting:t('بانتظار العميل أو الفريق الآن','Waiting now'),
  growth:t('النمو والنتائج بحسب يوم الدخول','Growth and outcomes by entry day'),
  archive:t('الوقت حتى الأرشفة','Time to archive'),staff:t('العبء الحالي حسب الفريق','Current team workload'),
  latency:t('توزيع أوقات الاستجابة والحل','Response and resolution times'),
  executive:t('الملخص التنفيذي','Executive'),operations:t('العمليات','Operations'),crm:t('العملاء والمبيعات','CRM & sales'),automation:t('الذكاء الاصطناعي والأتمتة','AI & automation'),
  volume:t('المحادثات الجديدة والحلول','New conversations and resolutions'),channels:t('المحادثات الجديدة حسب القناة','New conversations by channel'),
  workload:t('العمل الحالي حسب الموظف','Current workload by assignee'),actions:t('مركز الإجراءات','Action center'),
  aging:t('عمر المحادثات النشطة','Active conversation age'),peak:t('ساعات الذروة','Peak hours'),
  insights:t('تغيّر حجم المحادثات','Conversation volume changes'),journey:t('الوصول إلى مراحل العميل','Contacts reaching each stage'),
  sources:t('مصادر جهات الاتصال الجديدة','New contact sources'),followups:t('متابعاتي الحالية','My current follow-ups'),
  outcomes:t('محادثات المساعد الذكي','AI conversations'),workflows:t('نتائج مسارات العمل','Workflow results'),usage:t('الاستهلاك الشهري','Monthly usage'),
  active:t('نشطة الآن','Active now'),unassigned:t('دون إسناد','Unassigned'),overdue:t('بانتظار أول رد بعد المهلة','First response overdue'),
  first_median:t('وسيط زمن أول رد','Median first response'),csat:t('رضا العملاء','Customer satisfaction'),
  handled:t('عالجها المساعد','Handled by AI'),handovers:t('تحويل لموظف','Handed over'),agents:t('المساعدون المنشورون','Published agents'),
  flows:t('المسارات النشطة','Active flows'),success:t('نسبة النجاح','Success rate'),succeeded:t('ناجحة','Succeeded'),cancelled:t('ملغاة','Cancelled')
 };
 const params=new URLSearchParams(location.search),route=routeReads.signal,scope=workspaceScope(me);
 let filters={},data,request;
 for(const key of ['view','start','end','channel_id','team_id','user_id','compare'])if(params.get(key))filters[key]=params.get(key);
 const root=document.createElement('div');
 root.className='ar-root ar-board';
 root.classList.add('ar-initial');
 main.append(root);
 events(root);
 const valid=signal=>!signal.aborted&&root.isConnected&&me&&workspaceScope(me)===scope;
 const url=f=>'/app/overview?'+new URLSearchParams({lang:LANG,...f});
 function destination(id){
  const query={lang:LANG,report:id,start:data.start,end:data.end};
  if(filters.user_id&&['conversations','responses'].includes(id))query.user_id=filters.user_id;
  if(filters.channel_id)query.channel_id=filters.channel_id;
  return '/app/reports?'+new URLSearchParams(query);
 }
 function tile(k,v,url,unit='',sample=null){
  const series=data.trend?.[data.start]?.[k]!=null?data.trend:data.cohort;
  const micro=series&&Object.hasOwn(series[data.start],k)?spark(Object.values(series).map(row=>row[k])):'';
  if(url==='/app/inbox'&&!menus[me.role].some(([route])=>route==='inbox'))url=destination('conversations');
  return `<a class="ar-tile" href="${esc(url)}">${title[k]||labels(k)}<strong>${format(v,unit)}</strong>${micro}
   ${sample!=null?`<small>${t('العينة','Sample')} · ${format(sample)}</small>`:''}</a>`;
 }
 const tiles=html=>`<div class="ar-tiles">${html}</div>`;
 function heatmap(peak){
  const week=Array.from({length:7},(_,i)=>new Date(Date.UTC(2026,2,i+2)).toLocaleDateString(LANG,{weekday:'short',timeZone:'UTC'}));
  const max=Math.max(1,...peak.flat());
  return `<div class="ar-scroll" tabindex="0" role="region" aria-label="${title.peak}"><table><thead><tr><th>${t('اليوم','Day')}</th>
  ${peak[0].map((_,i)=>`<th>${format(i)}</th>`).join('')}</tr></thead><tbody>
  ${peak.map((row,i)=>`<tr><th scope="row">${week[i]}</th>${row.map(v=>`<td data-level="${Math.ceil(3*v/max)}">${format(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 }
 function widget(key){
  const d=data,conversations=destination('conversations'),inbox='/app/inbox',agents='/app/agents',flows='/app/workflows';
  const card=(html,note)=>panel(title[key],html,note);
  const compare=filters.compare!=='off',lifecycle=destination('lifecycle');
  switch(key){
   case 'volume':return card(tiles(tile('created',d.created,conversations)+tile('resolved',d.resolved,conversations)+
    tile('first_median',d.first_median,destination('responses'),'seconds',d.first_samples)+tile('csat',d.csat,conversations,'percent',d.csat_samples))+
    chart(d.trend,compare&&d.comparable?['created','resolved','previous_created']:['created','resolved'],title.volume),t('محادثات فريدة. أول رد والرضا للمحادثات المنشأة في الفترة، والرضا من تقييم ٤ فأعلى.','Distinct tickets. First response and ratings of 4+ use the creation cohort.'));
   case 'actions':return card(tiles(['active','waiting','unassigned','overdue'].map(k=>tile(k,d[k],inbox)).join(''))+
     (!d.accounts.length&&menus[me.role].some(([key])=>key==='channels')?`<a href="/app/channels">${t('ربط قناة','Connect a channel')}</a>`:''),
     t('الحالة الآن وفق مهلة أول رد وساعات عمل المؤسسة','Current status using the organization’s first response target and working hours'));
   case 'channels':return card(donut(d.channels,k=>k));
   case 'latency':return card(analyticsUI.grid('<div><h3>'+labels('first_seconds')+'</h3>'+bars(d.first_distribution)+'</div>'+
     '<div><h3>'+labels('resolution')+'</h3>'+bars(d.resolution_distribution)+'</div>')+
     `<a href="${esc(destination('responses'))}">${title.first_median} ↗</a>`,
     t('الهدف بالدقائق ضمن ساعات العمل','Target in business minutes')+' · '+format(d.sla)+' · '+
     t('من الإنشاء إلى أول إغلاق في الفترة','From creation to first closure in period'));
   case 'staff':return card(bars(d.team_load,'','',k=>k));
   case 'workload':case 'aging':case 'sources':return card(bars(d[key],'','',key==='sources'?labels:v=>v));
   case 'peak':return card(heatmap(d.peak),t('عدد الرسائل الواردة حسب الساعة المحلية','Inbound messages per local hour'));
   case 'journey':{
    if(!d.funnel)return card(emptyPanel(t('أزل فلتر الفريق والموظف لعرض مراحل العملاء','Clear team and member filters to see stages')));
    const f=d.funnel;
    const steps=`<div class="ar-stack"><h3>${t('مسار التحويل','Conversion funnel')}</h3>
     ${bars({entrants:f.entrants,decided:f.won+f.lost},'','',k=>k==='decided'?t('حُسمت','Decided'):labels(k))}
     ${donut({won:f.won,lost:f.lost,undecided:f.undecided})}</div>`;
    return card(tiles(tile('new_contacts',d.new_contacts,lifecycle)+tile('conversion',d.conversion.value,lifecycle,'percent',f.entrants))+
     (compare&&d.prior_conversion?`<small>${t('تحويل الفترة السابقة','Previous conversion')} · ${format(d.prior_conversion.value,'percent')}</small>`:'')+
     analyticsUI.grid(steps+'<div class="ar-stack"><h3>'+title.journey+'</h3>'+bars(d.journey)+'</div>'),
     t('أول نتيجة بعد الدخول في الفترة نفسها. زيارات المراحل مستقلة.','First outcome after entry in the period. Stage visits are independent.'));
   }
   case 'growth':return card(chart(d.cohort,['new_contacts','entrants','won','lost'],title.growth)+
    `<h3>${labels('user_performance')}</h3>${bars(d.wins,'','',k=>k)}<a href="${esc(lifecycle)}">${title.journey} ↗</a>`,
    t('الفوز حسب الموظف عند الانتقال. أسباب الخسارة غير مسجّلة.','Wins by recorded assignee at transition. Loss reasons are not recorded.'));
   case 'archive':return card(bars(d.archive));
   case 'followups':return card(tiles(tile('active',d.followups.open,'/app/tasks')+tile('late',d.followups.overdue,'/app/tasks'))+
    d.followups.due.map(date=>`<a href="/app/tasks">${stamp(Date.parse(date)/1000,d.timezone)}</a>`).join(''),
    t('كل مهامي المفتوحة عبر القنوات','My open tasks across all channels'));
   case 'outcomes':return card(tiles(tile('handled',d.handled,agents)+tile('handovers',d.handovers,agents))+
    (d.run_trend?chart(d.run_trend,['runs','transfers'],title.outcomes):'')+
    (compare&&d.prior_runs!=null?`<small>${t('التشغيل السابق','Previous runs')} · ${format(d.prior_runs)} / ${t('الحالي','Current')} · ${format(d.runs)}</small>`:''),
    t('الحل التلقائي غير متاح لغياب إثبات مستقل للحل دون تدخل بشري.','Containment is unavailable without verified resolution and handoff history.'));
   case 'workflows':return card(tiles(tile('success',d.success,flows,'percent',(d.workflows.succeeded||0)+(d.workflows.failed||0)))+
    chart(d.run_trend,['succeeded','failed','cancelled'],title.workflows)+donut(d.workflows,k=>title[k]||labels(k))+`<a href="${flows}">${t('مراجعة مسارات العمل','Review workflows')}</a>`,
    t('المسارات ذات وقت انتهاء موثّق. تُستبعد الإلغاءات من نسبة النجاح.','Runs with a recorded finish time. Success rate excludes cancellations.'));
   case 'usage':return card(tiles(tile('agents',d.agents,agents)+tile('flows',d.flows,flows))+
    `<a href="/app/billing">${t('تشغيل المساعدين','Agent runs')} · ${format(d.usage)} / ${format(d.limit)}</a>`,t('الوضع الحالي وشهر الاستخدام','Current configuration and usage month'));
   case 'insights':return card(compare&&d.insight?`<a href="${esc(conversations)}">${format(d.insight.change,'percent')} · ${format(d.insight.prior)} ← ${format(d.insight.current)}</a>`:
    emptyPanel(t('لا يوجد تغيّر مؤهل للمقارنة','No qualifying change to compare')),
    t('تغيّر ٢٠٪ أو أكثر بين فترتين مكتملتين، لكل منهما ٢٠ محادثة على الأقل.','Changes of at least 20% between complete periods with 20 or more tickets each.'));
  }
 }
 title.late=t('متأخرة','Overdue');
 function select(key,values,name){
  if(!values.length)return '';
  return `<label>${name}<select name="${key}"><option value="">${t('الكل','All')}</option>
  ${values.map(v=>`<option value="${esc(v.id)}" ${filters[key]===v.id?'selected':''}>${esc(v.name||v.label)}</option>`).join('')}</select></label>`;
 }
 async function paint(signal){
  const d=data;
  root.innerHTML=`<div class="ar-stack"${signal?' inert':''}><div class="ar-tabs">${d.views.map(view=>`<button data-view-key="${view}" aria-pressed="${d.view===view}">${title[view]}</button>`).join('')}</div>
   <form class="ar-filter"><label>${t('من','From')}<input name="start" type="date" required value="${d.start}"></label>
   <label>${t('إلى','To')}<input name="end" type="date" required value="${d.end}"></label>
   ${d.view!=='automation'?select('channel_id',d.accounts,labels('account')):''}
   ${['operations','executive'].includes(d.view)?select('user_id',d.people,labels('user'))+select('team_id',d.teams,t('الفريق','Team')):''}
   <label>${t('المقارنة','Comparison')}<select name="compare"><option value="on">${t('الفترة السابقة','Previous period')}</option><option value="off" ${filters.compare==='off'?'selected':''}>${t('بدون','None')}</option></select></label>
   <button type="submit">${t('تحديث','Refresh')}</button><button type="button" data-reset>${t('مسح الكل','Clear all')}</button></form>
   <div class="ar-row"><small>${stamp(d.as_of,d.timezone)} · ${esc(d.timezone)} ${d.partial?t(' · الفترة أو السجل غير مكتمل',' · Incomplete period or history'):''}</small>
   ${[1,7,30].map(n=>`<button data-period="${n}">${n===1?t('اليوم','Today'):format(n)+t(' يوم',' days')}</button>`).join('')}
   <button data-edit>${t('تخصيص','Customize')}</button></div>
   ${filters.compare!=='off'&&!d.comparable?`<small>${t('تحتاج المقارنة إلى فترتين مكتملتين','Comparison requires two complete periods')}</small>`:''}
   ${filters.user_id||filters.team_id?`<small>${t('روابط التقارير تستخدم الموظف المسجّل عند الحدث ولا تنقل فلتر الفريق','Report links use event attribution and omit the team filter')}</small>`:''}
   <div class="ar-grid ar-layout">${d.widgets.filter(w=>!w.hidden).map(w=>`<div data-widget="${w.key}" data-span="${w.size}">${signal?'':widget(w.key)}</div>`).join('')}</div>
   <dialog class="ar-dialog" aria-label="${t('تخصيص اللوحة','Customize dashboard')}"></dialog></div>`;
  if(signal){
   const panels=[...root.querySelectorAll('[data-widget]')];
   for(const [index,panel] of panels.entries()){
    // Yield between the critical widget and secondary panels. Never paint an
    // old response into a different workspace after navigation or refresh.
    // The form observer enhances controls in a microtask. Let that layout
    // finish once, then yield for input without forcing more grid layouts.
    if(index===0)await analyticsUI.nextPaint();
    else if(index===1||index===4){
     if(globalThis.scheduler?.yield)await scheduler.yield();
     else await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(!valid(signal))return;
    panel.innerHTML=widget(panel.dataset.widget);
   }
   root.firstElementChild.inert=false;
  }
  root.querySelector('form').onsubmit=e=>{e.preventDefault();refresh({view:d.view,...Object.fromEntries(new FormData(e.target))});};
 }
 function edit(){
  const modal=root.querySelector('dialog'),draft=data.widgets.map(w=>({...w}));
  function rows(){
   modal.innerHTML=`<h2>${t('تخصيص اللوحة','Customize dashboard')}</h2>${draft.map((w,i)=>`<div class="ar-row" draggable="true" data-index="${i}">
    <label><input type="checkbox" ${w.hidden?'':'checked'}>${title[w.key]}</label>
    <button data-size-toggle>${w.size==='half'?t('نصف العرض','Half width'):t('عرض كامل','Full width')}</button>
    <button data-move="-1" ${!i?'disabled':''}>${t('أعلى','Up')}</button>
    <button data-move="1" ${i===draft.length-1?'disabled':''}>${t('أسفل','Down')}</button></div>`).join('')}
    <div class="ar-row"><button data-default>${t('استعادة الافتراضي','Restore defaults')}</button><button data-cancel>${t('إلغاء','Cancel')}</button><button data-save>${t('حفظ','Save')}</button></div>`;
  }
  let drag;
  modal.ondragstart=e=>{drag=e.target.closest('[data-index]')?.dataset.index;};
  modal.ondragover=e=>{if(drag!=null)e.preventDefault();};
  modal.ondrop=e=>{
   const index=e.target.closest('[data-index]')?.dataset.index;
   if(index==null||drag==null)return;
   e.preventDefault();
   draft.splice(Number(index),0,...draft.splice(Number(drag),1));
   drag=null;
   rows();
  };
  modal.ondragend=()=>{drag=null;};
  modal.onchange=e=>draft[e.target.closest('[data-index]').dataset.index].hidden=!e.target.checked;
  modal.onclick=async e=>{
   const b=e.target.closest('button');
   if(!b)return;
   if(b.hasAttribute('data-cancel'))return modal.close();
   if(b.matches('[data-move],[data-size-toggle]')){
    const i=Number(b.closest('[data-index]').dataset.index),next=i+Number(b.dataset.move||0);
    if(b.dataset.move)draft.splice(next,0,...draft.splice(i,1));
    else draft[i].size=draft[i].size==='half'?'full':'half';
    rows();modal.querySelectorAll('[data-size-toggle]')[next].focus();return;
   }
   if(modal.hasAttribute('aria-busy'))return;
   modal.setAttribute('aria-busy','true');
   const signal=request.signal;
   try{
    const result=await api('/v2/dashboard/preferences',{method:'PUT',signal,body:JSON.stringify({view:data.view,revision:data.revision,widgets:b.hasAttribute('data-default')?[]:draft})});
    if(!valid(signal))return;
    Object.assign(data,result);modal.close();await paint();root.querySelector('[data-edit]').focus();
   }catch(e){if(valid(signal))modal.insertAdjacentHTML('beforeend',`<p role="alert">${t('تعذّر الحفظ. حدّث اللوحة ثم أعد المحاولة.','Could not save. Refresh the dashboard and retry.')}</p>`);}
   finally{modal.removeAttribute('aria-busy');}
  };
  rows();modal.showModal();
 }
 async function refresh(next,push=true){
  request?.abort();
  request=new AbortController();
  const signal=AbortSignal.any([request.signal,route]);
  filters=Object.fromEntries(Object.entries(next).filter(([,v])=>v));
  if(push&&url(filters)!==location.pathname+location.search)history.pushState(null,'',url(filters));
  root.setAttribute('aria-busy','true');
  if(!data)root.replaceChildren(contentSkeleton('overview',t('جارٍ تحميل اللوحة…','Loading dashboard…')));
  try{
   const answer=await requestJson('/v2/dashboard/summary',{method:'POST',body:JSON.stringify({...filters,compare:undefined}),signal});
   if(!valid(signal))return;
   data=answer;
   await paint(signal);
   if(!valid(signal))return;
   root.classList.remove('ar-initial');
   if(push)root.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  }catch(e){
   root.classList.remove('ar-initial');
   if(valid(signal))root.innerHTML=`<div role="alert">${t('تعذّر تحميل اللوحة. اختر فترة حتى ٩٠ يومًا.','Could not load dashboard. Select up to 90 days.')}
    <button data-retry>${t('إعادة المحاولة','Retry')}</button><button data-reset>${t('مسح الكل','Clear all')}</button></div>`;
  }finally{if(valid(signal))root.removeAttribute('aria-busy');}
 }
 root.onclick=e=>{
  const b=e.target.closest('button');
  if(!b||root.hasAttribute('aria-busy'))return;
  if(b.hasAttribute('data-reset'))return refresh({});
  if(b.hasAttribute('data-retry'))return refresh(filters,false);
  if(b.hasAttribute('data-edit'))return edit();
  if(b.dataset.viewKey){
   const next={...filters,view:b.dataset.viewKey};
   if(['automation','crm'].includes(next.view)){delete next.user_id;delete next.team_id;}
   if(next.view==='automation')delete next.channel_id;
   return refresh(next);
  }
  if(b.dataset.period){
   const end=orgWall(Date.now()).slice(0,10);
   const start=new Date(Date.parse(end)-(Number(b.dataset.period)-1)*86400000).toISOString().slice(0,10);
   return refresh({...filters,start,end});
  }
 };
 return refresh(filters,false);
}
