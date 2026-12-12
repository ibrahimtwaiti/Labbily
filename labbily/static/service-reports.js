'use strict';
const crmReportsView=reportsView;
const serviceReportFields={
 team:sv('الفريق','Team'),branch:sv('الفرع','Branch'),agent:sv('معرّف الموظف','Staff ID'),
 category:sv('التصنيف','Category'),priority:sv('الأولوية','Priority'),campaign:sv('مصدر الحملة','Campaign source')
};
const reportChannels=[['',sv('كل القنوات','All channels')],['whatsapp','WhatsApp'],['instagram','Instagram'],['messenger','Messenger'],['webchat',sv('دردشة الموقع','Website chat')]];
const reportDate=stamp=>orgWall(stamp*1000).slice(0,10);
const reportNumber=new Intl.NumberFormat(LANG,{maximumFractionDigits:2});
const reportPercent=n=>n==null?'—':reportNumber.format(n)+'%';

function channelReportChart(channels){
 const names=new Map(reportChannels);
 const entries=Object.entries(channels);
 const max=Math.max(1,...entries.map(([,row])=>row.tickets));
 return uiCard('<h2>'+sv('المحادثات حسب القناة','Conversations by channel')+'</h2>'+
  (entries.length?'<ul class="report-bars">'+entries.map(([key,row])=>{
   const label=names.get(key)||key;
   return `<li><strong>${esc(label)}</strong><div><span>${sv('الطلبات','Tickets')} · ${reportNumber.format(row.tickets)}</span><progress aria-label="${esc(label+' · '+sv('الطلبات','Tickets'))}" value="${row.tickets}" max="${max}"></progress></div><div><span>${sv('المتراكم','Backlog')} · ${reportNumber.format(row.backlog)}</span><progress aria-label="${esc(label+' · '+sv('المتراكم','Backlog'))}" value="${row.backlog}" max="${max}"></progress></div></li>`;
  }).join('')+'</ul>':empty(sv('لا توجد محادثات ضمن هذه الفلاتر','No conversations match these filters'),undefined,'search')));
}

async function messengerReport(section){
 section.replaceChildren(loadingStatus(sv('جارٍ تحميل قراءات Messenger','Loading Messenger reads')));
 try{
  const m=await api('/v2/meta/messenger/metrics');
  section.innerHTML=`<h2>${sv('قراءات Messenger المرصودة','Observed Messenger reads')}</h2><p>${sv('نافذة مستقلة من 30 يومًا للرسائل المسجلة في Labbily. غياب الإيصال لا يحدد حالة القراءة.','Separate 30-day window for messages recorded in Labbily. Missing receipts leave read status unknown.')}</p>${m.accounts.length?table([sv('الصفحة','Page'),sv('قُبلت','Accepted'),sv('وصلت','Delivered'),sv('قُرئت','Read'),sv('نسبة مرصودة','Observed rate')],m.accounts.map(a=>`<tr><td>${esc(a.label)}</td><td>${a.accepted}</td><td>${a.delivered}</td><td>${a.read}</td><td>${reportPercent(a.observed_read_rate===null?null:a.observed_read_rate*100)}</td></tr>`)):empty(sv('لا توجد صفحات Messenger مرتبطة','No connected Messenger Pages'))}`;
 }catch(error){
  if(error.name==='AbortError')return;
  section.innerHTML=errorState(sv('تعذر تحميل قراءات Messenger','Could not load Messenger reads'),button('retry-messenger',sv('إعادة المحاولة','Retry'),'light'));
  section.querySelector('#retry-messenger').onclick=()=>messengerReport(section);
 }
}

const serviceReportsView=async function reportsView(main,filters={}){
 const r=await api('/v2/reports?'+new URLSearchParams(filters));
 const minutes=value=>value==null?'—':reportNumber.format(Math.round(value/6)/10);
 const kpis=[
  [r.tickets,sv('الطلبات','Tickets'),'chat','volume'],[r.backlog,sv('المتراكم الحالي','Current backlog'),'queue','volume'],
  [r.messages.inbound,sv('رسائل واردة','Inbound messages'),'arrow-down','volume'],[r.messages.outbound,sv('رسائل صادرة','Outbound messages'),'arrow-up','volume'],
  [r.missed,sv('محادثات فائتة','Missed conversations'),'notifications','volume'],
  [minutes(r.first_human_median_seconds),sv('وسيط أول رد بشري بالدقائق','Median first human reply, min'),'clock','speed'],
  [minutes(r.first_human_p90_seconds),sv('المئين 90 لأول رد بالدقائق','90th percentile first reply, min'),'clock','speed'],
  [minutes(r.resolution_median_seconds),sv('وسيط زمن الحل بالدقائق','Median resolution, min'),'check','speed'],
  [reportPercent(r.sla_percent),'SLA','security','quality'],[reportPercent(r.csat_percent),'CSAT','satisfaction','quality'],
  [reportPercent(r.delivery_percent),sv('التسليم المؤكد · WhatsApp','Confirmed delivery · WhatsApp'),'send','quality']
 ];
 // RP-01/RP-04: outcome tables, each with its definition; no figure is estimated.
 const outcomeNames={answer:sv('إجابة','Answered'),review:sv('للمراجعة','For review'),handover:sv('تحويل لموظف','Handed over'),followup:sv('متابعة','Follow-up'),workflow_started:sv('بدأ سير عمل','Workflow started'),
  queued:sv('بالانتظار','Queued'),running:sv('قيد التنفيذ','Running'),waiting:sv('بانتظار','Waiting'),succeeded:sv('نجح','Succeeded'),failed:sv('فشل','Failed'),cancelled:sv('أُلغي','Cancelled'),completed:sv('اكتمل','Completed'),stopped:sv('توقف','Stopped'),
  pending:sv('بانتظار الإرسال','Waiting to send'),sent:sv('أُرسل','Handed to channel'),skipped:sv('مستبعد','Skipped'),replied:sv('ردّ','Replied')};
 const outcomes=(title,map,definition)=>map==null?'':uiCard('<h2>'+title+'</h2>'+(Object.keys(map).length?table([sv('النتيجة','Outcome'),sv('العدد','Count')],Object.entries(map).map(([k,n])=>'<tr><td>'+esc(outcomeNames[k]||k)+'</td><td>'+reportNumber.format(n)+'</td></tr>')):'<p class="report-none">'+sv('لا توجد بيانات في هذه الفترة','No data in this period')+'</p>')+'<p class="small-text report-definition">'+esc(definition)+'</p>');
 const active=Object.keys(serviceReportFields).filter(k=>filters[k]).length;
 const links=button('crm-reports',sv('تقارير CRM','CRM reports'),'light')+
  `<a class="button light" href="/app/lifecycle">${sv('دورة حياة العميل','Customer lifecycle')}</a>`+
  (me.role==='admin'?`<a class="button light" href="/app/settings?section=costs&lang=${esc(LANG)}">${sv('التكاليف والاستهلاك','Costs and usage')}</a>`:'');
 main.innerHTML=heading(sv('أداء خدمة العملاء','Customer-service performance'),
  sv('الطلبات المنشأة خلال الفترة المحددة، بتوقيت المؤسسة: ','Tickets created in the selected period, in the organization\'s timezone: ')+esc(zoneName())+'.','<div class="actions">'+links+'</div>')+
  `<form id="service-report-filters" class="report-filters">${filterBar(sv('فلاتر التقرير','Report filters'),
    '<div class="report-range">'+field('from',sv('من','From'),'date',reportDate(r.start))+'<span aria-hidden="true">–</span>'+field('to',sv('إلى','To'),'date',reportDate(r.end))+'</div>'+
    select('channel',sv('القناة','Channel'),reportChannels,filters.channel||'')+
    '<details class="report-more"'+(Object.keys(serviceReportFields).some(k=>filters[k])?' open':'')+'><summary>'+icon('filter')+' '+sv('فلاتر إضافية','More filters')+(active?' <span class="flows-count">'+active+'</span>':'')+'</summary><div class="report-more-body">'+
    Object.entries(serviceReportFields).map(([key,label])=>field(key,label,'text',filters[key]||'',false)).join('')+'</div></details>'+
    '<div class="report-apply">'+button('apply-report',sv('تطبيق الفلاتر','Apply filters'),'',{type:'submit'})+
    button('reset-report',sv('إعادة ضبط','Reset'),'light')+'</div>','report-toolbar')}${errorBox}</form>
  <h2 class="report-section-title">${sv('المؤشرات الرئيسية','Key metrics')}</h2>
  <div class="service-kpis report-kpis">${kpis.map(([value,label,sym,group])=>`<div data-group="${group}"><span class="report-kpi-icon">${icon(sym)}</span><strong>${typeof value==='number'?reportNumber.format(value):value}</strong><span>${label}</span></div>`).join('')}</div>`+
  channelReportChart(r.channels)+
  '<div class="report-outcomes">'+outcomes(sv('نتائج المساعد الذكي','AI agent outcomes'),r.ai_outcomes,r.definitions.ai_outcomes)+outcomes(sv('تشغيلات سير العمل','Workflow runs'),r.automation_runs,r.definitions.automation_runs)+outcomes(sv('مستلمو الحملات','Campaign recipients'),r.campaign_recipients,r.definitions.campaign_recipients)+'</div>'+
  uiCard(`<h2>${sv('تغطية البيانات','Data coverage')}</h2><p class="report-coverage">${sv('استجابات الرضا','CSAT responses')} · ${r.csat_responses} / ${r.tickets} · ${sv('طلبات مؤهلة لـ SLA','SLA-eligible tickets')} · ${r.sla_eligible}</p><p>${sv('رسائل WhatsApp بانتظار إيصال','WhatsApp messages awaiting delivery')} · ${r.pending_delivery} / ${r.delivery_eligible}</p><p>${sv('أول رد بشري يُحسب عند قبول المزود للرد. يتبع SLA ساعات العمل ويشمل الطلبات المتأخرة دون رد.','First human response uses provider acceptance. SLA follows working hours and includes overdue unanswered tickets.')}</p><small>${sv('آخر تحديث','Updated')} · ${date(r.updated_at)}</small>`)+
  '<section class="card" id="messenger-report"></section>';
 main.querySelector('#crm-reports').onclick=studioActions(main,async()=>{
  await crmReportsView(main);
  const back=document.createElement('button');back.className='light';back.textContent=sv('أداء خدمة العملاء','Customer-service performance');
  back.onclick=studioActions(main,()=>reportsView(main,filters));main.querySelector('.page-heading').append(back);back.focus();
 });
 main.querySelector('#reset-report').onclick=studioActions(main,()=>reportsView(main));
 bindForm(main.querySelector('#service-report-filters'),async ({from,to,...rest})=>{
  // Whole days on the organization's clock; a daylight-saving day is 23 or 25 hours long.
  const start=wallInstant(from)/1000,end=wallInstant(new Date(Date.parse(to+'T00:00Z')+864e5).toISOString().slice(0,10))/1000-1;
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>366*86400)
   throw Error(sv('اختر نطاقًا زمنيًا يصل إلى 366 يومًا','Choose a date range up to 366 days'));
  await reportsView(main,{...Object.fromEntries(Object.entries(rest).map(([key,value])=>[key,value.trim()])),start,end});
  main.querySelector('#apply-report')?.focus();
 });
 await messengerReport(main.querySelector('#messenger-report'));
};

reportsView=main=>analyticsUI.render(main,serviceReportsView);
