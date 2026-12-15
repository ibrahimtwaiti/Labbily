'use strict';
// Shared bilingual definitions, report contract v1. User-provided labels are always escaped.
const analyticsUI = (() => {
 const reportNumber=new Intl.NumberFormat(LANG,{maximumFractionDigits:2});
 const reportPercent=v=>v==null?"—":reportNumber.format(v)+"%";
 const t=sv, n=v=>reportNumber.format(v), no='—', locale=LANG==='ar'?'ar-EG':'en-GB';
 const views={
  lifecycle:t('دورة حياة جهة الاتصال','Contact lifecycle'), users:t('المستخدمون','Users'),
  messages:t('الرسائل','Messages'), conversations:t('المحادثات','Conversations'),
  responses:t('الاستجابات','Responses'), campaigns:t('الحملات','Campaigns')
 };
 const words={
  previous_created:t('جديدة · الفترة السابقة','New · previous period'),new_contacts:t('جهات اتصال جديدة','New contacts'),
  entrants:t('الداخلون','Entrants'),lost:t('خسارة','Lost'),undecided:t('بلا نتيجة بعد','Pending outcome'),
  runs:t('تشغيل المساعدين','Agent runs'),transfers:t('طلبات التحويل','Handoff requests'),
  succeeded:t('ناجحة','Succeeded'),cancelled:t('ملغاة','Cancelled'),
  created:t('جديدة','New'),resolved:t('حُلّت','Resolved'),
  conversion:t('معدل التحويل الإجمالي','Overall conversion rate'),conversion_time:t('متوسط الوقت حتى التحويل','Average time to convert'),
  churn:t('معدل التسرب','Churn rate'),churn_time:t('متوسط الوقت حتى التسرب','Average time to churn'),
  archive_count:t('جهات الاتصال المؤرشفة','Archived contacts'),archive_mean:t('متوسط وقت أرشفة جهة الاتصال','Average time to archive'),
  user_performance:t('أداء المستخدمين','User performance'),outcomes:t('نظرة عامة على الفوز والخسارة','Wins and losses'),
  journey:t('مسار رحلة مراحل جهات الاتصال','Contact stage journey'),loss_stages:t('تفصيل مراحل الخسارة','Loss breakdown'),
  stages:t('تفصيل مراحل جهات الاتصال','Contact stage breakdown'),archive_distribution:t('تفصيل وقت أرشفة جهات الاتصال','Time to archive'),
  conversions:t('الأكثر تحويلاً','Most conversions'),reply_ranking:t('الأسرع استجابة','Fastest responses'),
  performance:t('تفصيل أداء المستخدمين','User performance breakdown'),failures:t('سجل الرسائل الفاشلة','Failed message log'),
  templates:t('أداء القوالب','Template performance'),inbound:t('الواردة','Inbound'),outbound:t('الصادرة','Outbound'),
  sent:t('مُرسلة','Sent'),delivered:t('تم التسليم','Delivered'),read:t('تمت القراءة','Read'),replied:t('تم الرد','Replied'),failed:t('فشلت','Failed'),
  delivery_rate:t('معدل التسليم','Delivery rate'),read_rate:t('معدل القراءة','Read rate'),failure_rate:t('معدل الفشل','Failure rate'),
  reply_rate:t('معدل الرد','Reply rate'),opened:t('مفتوحة','Opened'),closed:t('مغلقة','Closed'),
  opened_by_channel:t('المحادثات المفتوحة حسب القناة','Openings by channel'),closed_by_user:t('المحادثات المغلقة حسب المستخدم','Closures by user'),
  first_mean:t('متوسط زمن أول رد','Average first response time'),reply_mean:t('متوسط زمن الرد','Average response time'),
  first_distribution:t('توزيع زمن أول رد','First response distribution'),episode_distribution:t('توزيع متوسط زمن الرد','Average response distribution'),
  completed:t('مكتملة','Completed'),failed_runs:t('فاشلة','Failed'),recipients:t('المستلمون','Recipients'),
  sender:t('حسب المُرسل','By sender'),channel:t('حسب القناة','By channel'),type:t('حسب النوع','By type'),subtype:t('حسب النوع الفرعي','By subtype'),
  source:t('المصدر','Source'),channel_type:t('نوع القناة','Channel type'),account:t('القناة','Channel'),user:t('المستخدم','User'),sent_by:t('أُرسلت بواسطة','Sent by'),
  stage:t('المرحلة','Stage'),next_rate:t('معدل التحويل إلى المرحلة التالية','Next stage conversion'),dwell:t('متوسط الوقت في المرحلة','Average time in stage'),
  destination:t('أكثر وجهة تسرب','Top loss destination'),time:t('التوقيت','Time'),origin:t('المصدر','Origin'),contact:t('جهة الاتصال','Contact'),
  kind:t('النوع','Type'),content:t('المحتوى','Content'),error:t('الخطأ','Error'),template:t('القالب','Template'),category:t('الفئة','Category'),
  state:t('الحالة','Status'),opened_at:t('تاريخ الفتح','Opened at'),closed_at:t('تاريخ الإغلاق','Closed at'),closer:t('أُغلقت بواسطة','Closed by'),
  first_user:t('أول مُسند إليه','First assignee'),last_user:t('آخر مُسند إليه','Last assignee'),first_seconds:t('زمن أول رد','First response time'),
  resolution:t('زمن الحل','Resolution time'),ticket:t('معرّف المحادثة','Conversation ID'),responder:t('أول من رد','First responder'),
  mean_seconds:t('متوسط زمن الرد','Mean response time'),campaign:t('الحملة','Campaign'),phone:t('الهاتف','Phone'),progress:t('مراحل التقدم','Progress'),
  won:t('جهات الاتصال المكتسبة','Won contacts'),reply_count:t('عدد الردود','Replies'),first_count:t('عدد الردود الأولى','First responses'),
  customer:t('عميل','Customer'),new:t('جديد','New'),payment:t('الدفع','Payment'),interested:t('مهتم','Interested'),uninterested:t('غير مهتم','Uninterested'),
  manual:t('يدوي','Manual'),api:'API',import:t('استيراد','Import'),lead_form:t('نموذج العملاء','Lead form'),wa_widget:t('زر واتساب','WhatsApp widget'),
  human:t('موظف','Human'),workflow:t('مسار آلي','Workflow'),ai:t('ذكاء اصطناعي','AI'),system:t('النظام','System'),unknown:t('غير معروف','Unknown'),
  text:t('نص','Text'),audio:t('صوت','Audio'),image:t('صورة','Image'),video:t('فيديو','Video'),document:t('مستند','Document'),interactive:t('تفاعلية','Interactive'),
  verified:t('موثّقة','Verified'),disconnected:t('غير متصلة','Disconnected'),blocked:t('محظورة','Blocked'),dead:t('تعذّر التسليم','Undeliverable'),
  queued:t('في الانتظار','Queued'),accepted:t('مقبولة','Accepted'),day:t('يوميًا','Daily'),week:t('أسبوعيًا','Weekly'),month:t('شهريًا','Monthly')
 };
 const labels=k=>Object.hasOwn(words,k)?words[k]:k;
 const columns={
  stages:'stage next_rate dwell churn destination',performance:'user won first_count first_seconds reply_count mean_seconds opened closed',
  templates:'template category sent failed', failures:'time origin user contact account kind content error',
  conversations:'contact account state opened_at closed_at closer first_user last_user first_seconds resolution inbound outbound ticket',
  responses:'contact responder channel_type account opened_at first_seconds mean_seconds inbound outbound ticket',
  campaigns:'campaign sent delivered read replied reply_rate progress',recipients:'campaign contact phone state sent delivered read replied'
 };
 const help={
  conversion:t('جهات الاتصال التي انتهت بالفوز من بين من دخلوا المرحلة الأولى خلال الفترة نفسها.','Entrants won during the same period divided by all entrants.'),
  churn:t('جهات الاتصال التي انتهت بالخسارة خلال الفترة من إجمالي الداخلين فيها.','Entrants lost during the same period divided by all entrants.'),
  conversion_time:t('متوسط الوقت من دخول المرحلة الأولى إلى الفوز ضمن الفترة.','Mean time from entry to a win in the period.'),
  churn_time:t('متوسط الوقت من دخول المرحلة الأولى إلى الخسارة ضمن الفترة.','Mean time from entry to a loss in the period.'),
  archive_mean:t('من إنشاء جهة الاتصال إلى أول أرشفة لها خلال الفترة.','Creation to first archive in the period, per contact.'),
  archive_count:t('نحسب كل جهة اتصال مرة واحدة حتى عند تكرار الأرشفة.','Each archived contact counts once even after a restore.'),
  conversions:t('جهات اتصال فريدة حسب الموظف المُسند إليه عند الفوز.','Distinct contacts by assignee when won.'),
  reply_ranking:t('متوسط زمن الردود البشرية المكتملة، من الأسرع إلى الأبطأ.','Mean time for completed human responses, fastest first.'),
  first_mean:t('من أول رسالة واردة إلى قبول أول رد بشري في المحادثة. تُحتسب الردود المكتملة خلال الفترة فقط.','First inbound to first accepted human reply per episode. Only replies completed in the period count.'),
  reply_mean:t('مجموع أزمنة الرد مقسومًا على عدد الردود البشرية خلال الفترة. تبدأ المدة من أقدم رسالة لم يُرد عليها.','Total waiting time divided by completed human replies. Each turn starts at the earliest unanswered message.'),
  first_distribution:t('زمن أول رد بشري لكل محادثة. الحد الأعلى لكل فئة غير مشمول.','One first human response per episode. Upper limits are exclusive.'),
  episode_distribution:t('متوسط واحد لكل محادثة لها رد مؤهل خلال الفترة. الحد الأعلى غير مشمول.','One mean per episode with a qualifying reply. Upper limits are exclusive.'),
  inbound:t('الرسائل العامة الواردة خلال الفترة، دون الملاحظات الداخلية.','Incoming public messages in the period, excluding notes.'),
  outbound:t('الرسائل الصادرة خلال الفترة بعد دمج محاولات الإرسال المتكررة.','Outbound messages in the period, counting retries once.'),
  sent:t('رسائل قبلها المزوّد. لا يعني القبول تأكيد التسليم.','Logical sends accepted by the provider. Delivery requires a receipt.'),
  delivery_rate:t('المُسلّمة أو المقروءة من الرسائل المقبولة أو الفاشلة نهائيًا في القنوات الداعمة للإيصالات.','Delivered including read, over accepted or finally failed sends on receipt-capable channels.'),
  read_rate:t('القراءات المؤكدة من الرسائل المقبولة أو الفاشلة نهائيًا في القنوات الداعمة. قد تُعطّل إيصالات القراءة.','Confirmed reads over accepted or finally failed sends on supported channels. Read receipts may be disabled.'),
  failure_rate:t('الفشل النهائي من إجمالي المقبول والفاشل نهائيًا، مع دمج المحاولات.','Final failures divided by accepted or finally failed logical sends.'),
  opened:t('مرات الفتح وإعادة الفتح خلال الفترة، بما فيها ما أُغلق لاحقًا.','Openings and reopenings during the period, including episodes since closed.'),
  closed:t('مرات الإغلاق خلال الفترة، بما فيها المحادثات الأقدم.','Closures in the period, including earlier openings.'),
  completed:t('حملات وصلت لحالة الاكتمال خلال الفترة.','Runs reaching completion in the period.'),
  failed_runs:t('حملات فشل تشغيلها خلال الفترة، بصرف النظر عن تعثّر رسالة منفردة.','Runs reaching failed status in the period. Individual message failures are counted separately.'),
  recipients:t('جهات اتصال فريدة عبر الحملات المحددة.','Distinct contacts across selected campaigns.'),
  journey:t('عدد جهات الاتصال الفريدة التي وصلت إلى كل مرحلة خلال الفترة.','Distinct contacts reaching each stage in the period.'),
  user_performance:t('الفوز حسب الموظف المسؤول عند الانتقال، دون إسناد بأثر رجعي.','Wins by recorded assignee at the transition.'),
  outcomes:t('أول نتيجة نهائية لكل جهة اتصال خلال الفترة.','First terminal outcome per contact in the period.'),
  opened_by_channel:t('مرات فتح المحادثات وإعادة فتحها في كل حساب.','Openings and reopenings per account.'),
  closed_by_user:t('الإغلاقات حسب منفّذ الإجراء عند الإغلاق.','Closures by the recorded closing actor.'),
  reply_rate:t('الردود المرتبطة صراحةً برسالة مقبولة من إجمالي المقبول.','Explicitly linked replies divided by accepted sends.'),
  progress:t('نسبة المستلمين الذين انتهت معالجتهم من إجمالي الجمهور المخطط للحملة بما فيه المستبعدون.','Processed recipients including skips divided by the entire planned campaign audience.'),
  replied:t('رسائل مقبولة ارتبط بها رد صريح في المحادثة نفسها.','Accepted sends with an explicitly linked reply in the same conversation.'),
  failed:t('رسائل فشلت نهائيًا بعد دمج المحاولات.','Final failures after retries are combined.'),
  delivered:t('الرسائل التي ورد لها إيصال تسليم أو قراءة.','Messages with delivery or read evidence.'),
  read:t('رسائل لها إيصال قراءة مؤكد.','Messages with a confirmed read receipt.')
 };
 const format=(v,unit)=>v==null?no:unit==='percent'?reportPercent(v):unit!=='seconds'?n(v):
  v>=86400?n(v/86400)+t(' يوم',' d'):v>=3600?n(v/3600)+t(' س',' h'):v>=60?n(v/60)+t(' د',' min'):n(v)+t(' ث',' s');
 const stamp=(v,zone)=>new Date(v*1000).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short',timeZone:zone,hour12:true});
 const readingDate=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'});
 const tickDate=new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',timeZone:'UTC'});
 const calendarDate=(v,options)=>{
  const date=new Date(v+'T00:00Z');
  return options?date.toLocaleDateString(locale,{...options,timeZone:'UTC'}):tickDate.format(date);
 };
 let counter=0;
 function info(key,extra=''){
  if(!help[key])return '';
  const id='metric-help-'+(++counter);
  return `<span class="ar-help"><button type="button" aria-label="${esc(labels(key))}" aria-describedby="${id}" aria-expanded="false">!</button><span role="tooltip" hidden id="${id}">${esc(help[key]+extra)}</span></span>`;
 }
 const emptyPanel=msg=>`<div class="ar-empty">${icon('search')}${msg||t('لا توجد بيانات ضمن هذه الفلاتر','No data matches these filters')}</div>`;
 const panel=(title,body,note='',key='')=>`<section class="ar-panel"><h2>${title}${info(key)}</h2>${note?`<p>${note}</p>`:''}${body}</section>`;
 const grid=(content,kind='')=>`<div class="ar-grid ${kind}">${content}</div>`;
 function kpi(data,k,title){
  const m=data.metrics[k],prior=data.metrics['prior_'+k];
  const part=m.denominator!=null?`${n(m.numerator)} / ${n(m.denominator)}`:'';
  const sample=m.samples!=null?t('العينة ','Sample ')+n(m.samples):'';
  return `<section class="ar-panel ar-kpi" data-metric="${k}"><h2>${title||labels(k)}${info(k,sample?' · '+sample:'')}</h2>
    <strong>${format(m.value,m.unit)}</strong><small>${m.value==null?t('غير متاح','Unavailable'):m.unit==='percent'?part:sample}</small>
    ${prior?`<p>${t('الفترة السابقة','Previous period')} · ${format(prior.value,m.unit)}</p>`:''}</section>`;
 }
 function bars(items,unit='',msg='',translate=labels){
  const entries=Object.entries(items),max=Math.max(0,...Object.values(items).filter(Number.isFinite));
  if(!entries.length)return emptyPanel(msg);
  return `<ul class="ar-bars">${entries.map(([key,value],i)=>`<li data-color="${i%5}"><bdi>${esc(translate(key))}</bdi>
    ${value==null?'<span></span>':`<progress aria-label="${esc(translate(key))}" value="${value}" max="${unit==='percent'?100:max||1}"></progress>`}<b>${format(value,unit)}</b></li>`).join('')}</ul>`;
 }
 function segments(items){
  const keys=Object.keys(items);
  return `<div class="ar-switch"><div class="ar-tabs">${keys.map((k,i)=>`<button type="button" aria-pressed="${!i}">${k}</button>`).join('')}</div>
   ${Object.values(items).map((v,i)=>`<div class="ar-choice" ${i?'hidden':''}>${v}</div>`).join('')}</div>`;
 }
const percentFor={delivered:'delivery_rate',read:'read_rate',failed:'failure_rate',replied:'reply_rate'};
 function cumulative(data){
  const totals={},result={};
  for(const [date,values] of Object.entries(data)){
   for(const [key,v] of Object.entries(values))if(v!=null&&!key.endsWith('_rate'))totals[key]=(totals[key]||0)+v;
   const row=result[date]={...totals};
   for(const [key,rate] of Object.entries(percentFor)){
    const base=key==='failed'?row.finished:key==='replied'?row.sent:row.eligible;
    row[rate]=base?100*row[key]/base:null;
   }
  }
  return result;
 }
 // Keep the DOM proportional to series count. Expand rows only on demand.
 const models=new WeakMap();
 function model(el){
  if(!models.has(el))models.set(el,JSON.parse(el.dataset.plot));
  return models.get(el);
 }
 function line(values,ceiling,fill=false){
  const x=i=>values.length===1?300:600*i/(values.length-1);
  let path='',area='',first;
  values.forEach((v,i)=>{
   if(!Number.isFinite(v))return;
   const start=!Number.isFinite(values[i-1]),end=!Number.isFinite(values[i+1]);
   const left=x(i).toFixed(2),top=(160-160*v/ceiling).toFixed(2);
   if(start)first=left;
   const step=(start?'M':'L')+left+' '+top;
   path+=step;
   if(start&&end)path+=`h${i===values.length-1?-2:2}`;
   if(fill)area+=step+(end?`V160H${first}Z`:'');
  });
  return (fill?`<path d="${area}" fill="currentColor" opacity=".09"/>`:'')+
   `<path d="${path}" stroke="currentColor" fill="none" stroke-width="2.25" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
 }
 function spark(values){
  if(!values.some(Number.isFinite))return '';
  return `<svg class="ar-spark" viewBox="0 -6 600 172" preserveAspectRatio="none" aria-hidden="true">${line(values,Math.max(1,...values),true)}</svg>`;
 }
 function donut(items,translate=labels){
  const values=Object.values(items),total=values.reduce((a,b)=>a+b,0);
  if(!total||values.some(v=>!Number.isFinite(v))||values.length>5)return bars(items,'','',translate);
  let offset=0;
  const arcs=values.map((v,i)=>{
   const size=v*100/total;
   offset+=size;
   return `<circle data-color="${i}" cx="50" cy="50" r="41" pathLength="100" stroke-dasharray="${size} ${100-size}" stroke-dashoffset="${size-offset}" />`;
  });
  return `<div class="ar-ring"><svg viewBox="0 0 100 100" aria-hidden="true">${arcs.join('')}</svg>
   <strong>${n(total)}</strong></div>${bars(items,'','',translate)}`;
 }
 function chart(data,keys,title){
  if(!data)return emptyPanel(t('لا تتوفر بيانات لهذه الصلاحية','Unavailable for this access level'));
  const days=Object.keys(data),last=days.length-1;
  if(!days.length)return emptyPanel();
  const series=keys.map(k=>days.map(day=>data[day][k]??null));
  const max=Math.max(0,...series.flat()),ceiling=4*Math.max(1,Math.ceil(max/4));
  const points=days.map((day,i)=>keys.map((k,j)=>[series[j][i],data[day][percentFor[k]]??null]));
  const ticks=last?[0,last]:[0];
  if(last>=4)ticks.splice(1,0,Math.round(last/2));
  const legend=keys.map((k,j)=>{
   const high=Math.max(...series[j].filter(Number.isFinite)),peak=series[j].indexOf(high);
   return `<button type="button" data-series="${j}" data-color="${j}" aria-pressed="true">${esc(labels(k))}
    ${high>0?`<small>↑ ${n(high)} · ${calendarDate(days[peak])}</small>`:''}</button>`;
  }).join('');
  const note=!series.flat().some(Number.isFinite)?t('غير متاح','Unavailable'):max===0?t('لا نشاط مسجّل','No recorded activity'):'';
  return `<div class="ar-chart" data-plot="${esc(JSON.stringify({days,keys,points,ceiling}))}">
   <div class="ar-legend" role="group" aria-label="${esc(title)}">${legend}</div>
   ${note?`<small>${note}</small>`:''}
   <div class="ar-coords" dir="ltr">
    <div class="ar-scale" aria-hidden="true">${[4,3,2,1,0].map(i=>`<span>${n(ceiling*i/4)}</span>`).join('')}</div>
    <div class="ar-plot"><svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
     ${[0,40,80,120,160].map(y=>`<path d="M0 ${y}H600" stroke="var(--stroke)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>`).join('')}
     ${series.map((values,i)=>`<g data-color="${i}">${line(values,ceiling,i===0)}</g>`).join('')}</svg>
     <span class="ar-cursor" hidden></span><span class="ar-pin"><span class="ar-reading" role="tooltip" hidden></span></span>
     <input type="range" min="0" max="${last}" value="${last}" aria-label="${esc(title)}" aria-valuetext="${calendarDate(days[last])}">
    </div>
    <div class="ar-axis">${ticks.map(i=>`<span>${calendarDate(days[i])}</span>`).join('')}</div>
   </div>
   <details><summary>${t('عرض القيم في جدول','View chart data')}</summary></details></div>`;
 }
 function plotTable(el){
  const {days,keys,points}=model(el.closest('.ar-chart'));
  el.insertAdjacentHTML('beforeend',`<div class="ar-scroll" role="region" tabindex="0" aria-label="${esc(el.querySelector('summary').textContent)}"><table>
   <thead><tr><th>${t('التاريخ','Date')}</th>${keys.map(k=>`<th>${esc(labels(k))}</th>`).join('')}</tr></thead>
   <tbody>${days.map((day,i)=>`<tr><th scope="row">${esc(day)}</th>${points[i].map(([v])=>`<td>${format(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
 }
 function point(input,i){
  const el=input.closest('.ar-chart'),{days,keys,points,ceiling}=model(el);
  i=Math.min(days.length-1,Math.max(0,i));
  input.value=i;
  const reading=el.querySelector('.ar-reading'),cursor=el.querySelector('.ar-cursor');
  cursor.hidden=false;
  cursor.style.left=(days.length===1?50:100*i/(days.length-1))+'%';
  let markers='',html=`<b>${readingDate.format(new Date(days[i]+'T00:00Z'))}</b>`;
  points[i].forEach(([v,r],j)=>{
   if(el.querySelector('[data-series="'+j+'"]').getAttribute('aria-pressed')==='false')return;
   html+=` <span data-color="${j}">${esc(labels(keys[j]))} <b>${format(v)}</b>${r==null?'':' · '+reportPercent(r)}</span>`;
   if(v!=null)markers+=`<i data-color="${j}" data-top="${100-100*v/ceiling}"></i>`;
  });
  cursor.innerHTML=markers;
  for(const marker of cursor.children)marker.style.top=marker.dataset.top+'%';
  reading.innerHTML=html;
  input.setAttribute('aria-valuetext',reading.textContent.trim());
 }
 function cell(key,v,zone){
  if(v==null)return no;
  if(['time','opened_at','closed_at'].includes(key))return stamp(v,zone);
  if(['first_seconds','mean_seconds','dwell','resolution'].includes(key))return format(v,'seconds');
  if(key.endsWith('_rate')||['churn','progress'].includes(key))return reportPercent(v);
  if(typeof v==='number')return n(v);
  if(key==='channel_type')return esc(channelName(v));
  const text=esc(['stage','destination','state','origin','kind','error'].includes(key)?labels(v):v);
  return key==='ticket'&&['admin','supervisor'].includes(me.role)?`<a href="/app/inbox?ticket=${encodeURIComponent(v)}">${text}</a>`:`<bdi>${text}</bdi>`;
 }
 const tableTitle=k=>['responses','conversations'].includes(k)?t('قائمة المحادثات','Conversation list'):k==='campaigns'?t('أداء الحملات','Campaign performance'):k==='recipients'?t('محادثات الحملات','Campaign conversations'):labels(k);
 const download=key=>`<button type="button" data-export="${key}">${t('تصدير','Export')} CSV</button>`;
 function table(data,key){
  const {rows,page,page_size:size,total,sort,descending}=data.tables[key],cols=columns[key].split(' ');
  const pages=Math.max(1,Math.ceil(total/size));
  return `<section class="ar-panel" data-table="${key}" aria-label="${tableTitle(key)}">
   <div class="ar-row"><h2>${tableTitle(key)}</h2>${data.options.export&&total&&total<=5000?download(key):''}</div>
   <div class="ar-scroll" tabindex="0" role="region" aria-label="${tableTitle(key)}"><table><thead><tr>
   ${cols.map(k=>`<th scope="col" ${sort===k?'aria-sort="'+(descending?'descending':'ascending')+'"':''}><button data-sort="${k}" ${!total?'disabled':''}>${labels(k)}${sort===k?descending?' ↓':' ↑':''}</button>${info(k)}</th>`).join('')}</tr></thead>
   <tbody>${rows.map(row=>`<tr>${cols.map(k=>`<td>${cell(k,row[k],data.timezone)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
   ${!rows.length?emptyPanel():''}
   <div class="ar-row ar-pages"><label>${t('عدد الصفوف في الصفحة','Rows per page')} <select data-size>${[10,20,30,50].map(v=>`<option value="${v}" ${size===v?'selected':''}>${n(v)}</option>`).join('')}</select></label>
   <span>${n(total?1+(page-1)*size:0)}–${n(Math.min(total,page*size))} ${t('من','of')} ${n(total)}</span>
   <button data-page="${page-1}" ${page<=1?'disabled':''}>${t('السابق','Previous')}</button><button data-page="${page+1}" ${page>=pages?'disabled':''}>${t('التالي','Next')}</button></div></section>`;
 }
 function sections(d){
  const g=d.groups, cards=keys=>grid(keys.split(' ').map(k=>kpi(d,k)).join(''),'ar-cards');
  const group=(k,msg,unit)=>panel(labels(k),bars(g[k]||{},unit,msg,['inbound','kind','origin'].includes(k)?labels:v=>v),'',k);
  const trend=(title,keys)=>panel(title,chart(d.series.trend,keys,title));
  const tbl=k=>table(d,k);
  const delivery=()=>{
   const title=t('تسليم الرسائل','Message delivery'),keys=['sent','delivered','read','replied','failed'];
   const plot=data=>chart(data,keys,title);
   return cards('sent delivery_rate read_rate failure_rate')+panel(title,d.report_id==='messages'?plot(d.series.delivery):
     segments({[t('خطي','Daily')]:plot(d.series.delivery),[t('تراكمي','Cumulative')]:plot(cumulative(d.series.delivery))}),
     t('بحسب تاريخ الإرسال وآخر إيصال متاح. قد يعطّل المستلم إيصالات القراءة.','By send date and latest available receipt. Recipients may disable read receipts.'));
  };
  switch(d.report_id){
   case 'lifecycle':{
    const ended=(g.outcomes.customer||0)+(g.outcomes.uninterested||0);
    const outcomes=panel(words.outcomes,donut({[t('فوز','Won')]:g.outcomes.customer||0,[t('خسارة','Lost')]:g.outcomes.uninterested||0}),t('إجمالي المنتهية','Total ended')+' · '+n(ended),'outcomes');
    const journey=`<ol class="ar-journey">${Object.entries(g.journey).map(([k,v],i)=>`<li data-color="${i%5}"><bdi>${esc(labels(k))}</bdi><strong>${n(v)}</strong>${k==='new'?t('افتراضية','Default'):k==='customer'?t('فوز','Won'):''}</li>`).join('')}</ol>`;
    const grouping=`<label>${t('التجميع','Group by')} <select data-grouping>${['day','week','month'].map(k=>`<option value="${k}" ${k===d.normalized_filters.grouping?'selected':''}>${labels(k)}</option>`).join('')}</select></label>`;
    return cards('conversion conversion_time churn churn_time')+grid(group('user_performance')+outcomes,'ar-wide')+panel(words.journey,journey,'','journey')+
     panel(words.loss_stages,grouping+bars(g.loss_stages))+tbl('stages')+grid('<div class="ar-stack">'+kpi(d,'archive_mean')+kpi(d,'archive_count')+'</div>'+group('archive_distribution'));
   }
   case 'users':return group('conversions',t('لا توجد جهات اتصال مكتسبة','No won contacts'))+panel(words.reply_ranking,bars(g.reply_ranking,'seconds',t('لا توجد ردود مسجّلة','No recorded replies'),v=>v+' · '+n(g.reply_samples[v])+' '+words.reply_count),'','reply_ranking')+tbl('performance');
   case 'messages':return grid(kpi(d,'inbound',t('الرسائل الواردة','Inbound messages'))+kpi(d,'outbound',t('الرسائل الصادرة','Outbound messages')))+
    panel(t('الرسائل الواردة حسب نوع القناة','Inbound by channel type'),donut(g.inbound,channelName))+
    panel(t('تفصيل الرسائل الصادرة','Outbound breakdown'),segments({[words.channel]:bars(g.channel,'','',v=>v),[t('حسب المصدر','By origin')]:bars(g.origin),[words.type]:bars(g.kind),[words.subtype]:bars(g.subtype)}))+
    panel(t('القوالب حسب الفئة','Templates by category'),bars(g.template_categories))+tbl('templates')+delivery()+tbl('failures');
   case 'conversations':return cards('opened closed')+trend(t('المحادثات المفتوحة مقابل المغلقة','Opened vs closed'),['opened','closed'])+group('opened_by_channel')+group('closed_by_user')+tbl('conversations');
   case 'responses':return grid(kpi(d,'first_mean')+group('first_distribution'))+grid(kpi(d,'reply_mean')+group('episode_distribution'))+tbl('responses');
   case 'campaigns':return cards('sent delivered read replied failed')+cards('completed failed_runs')+
    trend(t('الحملات المكتملة مقابل الفاشلة','Completed vs failed'),['completed','failed_runs'])+
    panel(t('الحملات المكتملة','Completed campaigns'),segments({[words.channel]:bars(g.channel||{}),[words.sender]:bars(g.sender||{})}))+
    grid(panel(t('رسائل الحملات','Campaign messages'),bars(g.messages))+kpi(d,'recipients'))+delivery()+tbl('campaigns')+tbl('recipients');
  }
 }
const iso=dt=>dt.toISOString().slice(0,10);
 function dates(popup,range,apply){
  const today=orgWall(Date.now()).slice(0,10),dayMs=86400000;
  let start=range.from,end=range.to,anchor=new Date(end.slice(0,7)+'-01T00:00Z');
  const month=offset=>new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+offset,1));
  anchor=month(-1);
  const custom=t('فترة مخصصة','Custom range');
  popup.innerHTML=`<h2>${custom}</h2><div class="ar-tabs">
   ${[7,30,90].map(i=>`<button data-preset="${i}">${t('آخر ','Last ')+n(i)+t(' يوم',' days')}</button>`).join('')}
   <button data-preset="quarter">${t('الربع الحالي','This quarter')}</button></div>
   <div class="ar-row"><button data-step="-1">${t('الشهر السابق','Previous month')}</button><button data-step="1">${t('الشهر التالي','Next month')}</button></div>
   <div class="ar-calendar"></div><div class="ar-row">
   <label>${t('من','From')}<input type="date" name="start"></label><label>${t('إلى','To')}<input type="date" name="end"></label>
   <button data-cancel>${t('إلغاء','Cancel')}</button><button data-apply>${t('تطبيق','Apply')}</button></div>
   <small>${t('اختر فترة لا تتجاوز ٣٦٦ يومًا','Select up to 366 days')}</small>`;
  const field=name=>popup.querySelector('[name="'+name+'"]');
  function paint(){
   field('start').value=start;
   field('end').value=end;
   const diff=Date.parse(end)-Date.parse(start);
   popup.querySelector('[data-apply]').disabled=!(diff>=0&&diff<366*dayMs&&start>='1971-01-01'&&end<='9998-12-31');
   popup.querySelector('.ar-calendar').innerHTML=[0,1].map(i=>{
    const first=month(i),last=month(i+1),days=(last-first)/dayMs;
    const week=Array.from({length:7},(_,j)=>`<small>${calendarDate('2026-03-0'+(j+1),{weekday:'short'})}</small>`).join('');
    return `<div><h3>${calendarDate(iso(first),{month:'long',year:'numeric'})}</h3><div class="ar-month">${week}${'<span></span>'.repeat(first.getUTCDay())}
     ${Array.from({length:days},(_,j)=>{
       const date=iso(new Date(first.getTime()+j*dayMs));
       return `<button aria-label="${date}" data-day="${date}" aria-pressed="${date===start||date===end}" class="${date>start&&date<end?'in-range':''}">${n(j+1)}</button>`;
     }).join('')}</div></div>`;
   }).join('');
  }
  popup.onchange=()=>{start=field('start').value;end=field('end').value;paint();};
  popup.onclick=e=>{
   const button=e.target.closest('button');
   if(!button)return;
   const {step,day,preset}=button.dataset;
   if(step)anchor=month(Number(step));
   if(day){
    if(!start||end||day<start){start=day;end='';}else end=day;
   }
   if(preset){
    const dt=new Date(today);
    start=iso(new Date(preset==='quarter'?Date.UTC(dt.getUTCFullYear(),3*Math.floor(dt.getUTCMonth()/3),1):+dt-(Number(preset)-1)*dayMs));
    end=today;anchor=new Date(today.slice(0,7)+'-01T00:00Z');anchor=month(-1);
   }
   if(button.hasAttribute('data-cancel'))return popup.close();
   if(button.hasAttribute('data-apply')){popup.close();return apply({start,end});}
   paint();
   if(day)popup.querySelector('[data-day="'+day+'"]').focus();
  };
  paint();
 }
 const filterNames={user_id:words.user,channel_id:words.account,channel_type:words.channel_type,source:words.source,sent_by:words.sent_by};
 function filterKeys(id){
  return ['channel_type','channel_id',id==='campaigns'?'sent_by':'user_id',...(['lifecycle','conversations','responses'].includes(id)?['source']:[])];
 }
 function choices(options,key,f){
  if(key==='channel_type')return Object.entries(options.types).map(([k,v])=>[k,channelName(k)+(v.messaging?'':t(' · المراسلة غير مدعومة',' · Messaging unsupported'))]);
  if(key==='channel_id')return options.accounts.filter(a=>!f.channel_type||a.channel===f.channel_type).map(a=>[a.id,a.label+' · '+channelName(a.channel)+' · '+labels(a.state)]);
  if(key==='source')return options.sources.map(k=>[k,k==='channel'?words.account:labels(k)]);
  return options.people.map(p=>[p.id,p.name+(p.active?'':t(' · غير نشط',' · Inactive'))]);
 }
 function picker(popup,key,values,change){
  const all=t('الكل','All');
  popup.innerHTML=`<h2>${filterNames[key]}</h2><input type="search" autofocus placeholder="${t('بحث','Search')}" aria-label="${t('بحث','Search')}"><div class="ar-options"></div>
    <button data-close>${t('إلغاء','Cancel')}</button>`;
  const search=popup.querySelector('input');
  function list(){
   const matches=values.filter(([,label])=>label.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()));
   popup.querySelector('.ar-options').innerHTML=`<button data-value="">${all}</button>`+matches.map(([id,label])=>`<button data-value="${esc(id)}"><bdi>${esc(label)}</bdi></button>`).join('')+(!matches.length?emptyPanel():'');
  }
  popup.onchange=null;
  search.oninput=list;
  popup.onclick=e=>{
   const b=e.target.closest('button');
   if(!b)return;
   popup.close();
   if(b.hasAttribute('data-value'))change(b.dataset.value);
  };
  list();
 }
 function header(d,id,f){
  const opts=d.options;
  return `<header class="ar-top"><div class="ar-row"><h1>${views[id]}</h1><small>${esc(d.timezone)} · ${stamp(d.as_of,d.timezone)}</small>
   ${id==='lifecycle'&&menus[me.role].some(([k])=>k==='lifecycle')?`<a href="/app/lifecycle">${t('دورة حياة العميل','Customer lifecycle')}</a>`:''}
   ${me.role==='admin'?`<a href="/app/settings?section=costs&lang=${esc(LANG)}">${t('التكاليف والاستهلاك','Costs and usage')}</a>`:''}
   <button data-refresh>${t('تحديث','Refresh')}</button>${id==='lifecycle'&&opts.export?download('stages'):''}</div>
   <div class="ar-filter"><button data-dates aria-haspopup="dialog">${icon('calendar')}${calendarDate(d.range.from)} – ${calendarDate(d.range.to,{dateStyle:'medium'})}</button>
   ${(id==='campaigns'?['channel_type','channel_id','name','sent_by']:filterKeys(id)).map(k=>{
     if(k==='name')return `<form><input type="search" maxlength="100" aria-label="${t('اسم الحملة','Campaign name')}" placeholder="${t('اسم الحملة','Campaign name')}" value="${esc(f.campaign_name||'')}"><button>${t('بحث','Search')}</button></form>`;
     const label=choices(opts,k,f).find(([v])=>v===f[k])?.[1];
     return `<button data-filter="${k}" aria-haspopup="dialog" aria-pressed="${!!label}">${filterNames[k]} · <bdi>${esc(label||t('الكل','All'))}</bdi> ⌄</button>`;
   }).join('')}
   <button data-clear>${t('مسح الكل','Clear all')}</button></div></header>`;
 }
 function coverage(d){
  const reasons={incomplete_history:t('السجل جزئي منذ ','Partial history since ')+stamp(d.coverage.start,d.timezone),
   partial_campaign:t('بعض الحملات مكتملة جزئيًا','Some campaigns are partially complete'),
   unsupported_receipts:t('تُستبعد القنوات غير الداعمة من نسب الإيصالات','Receipt rates exclude unsupported channels'),
   restricted_runs:t('إجماليات الحملات خارج نطاق الفريق','Run totals exceed team permissions')};
  const notes=d.coverage.reasons.map(k=>reasons[k]);
  const type=d.normalized_filters.channel_type||d.options.accounts.find(a=>a.id===d.normalized_filters.channel_id)?.channel;
  if(type&&!d.options.types[type].messaging)notes.push(t('المراسلة غير مدعومة لهذه القناة','Messaging is unsupported on this channel'));
  if(type&&!d.options.types[type].delivery_events)notes.push(t('إيصالات التسليم والقراءة غير متاحة','Delivery and read receipts unavailable'));
  return notes.length?`<p class="ar-notice">${esc(notes.join(' · '))}</p>`:'';
 }
 function events(root){
  root.addEventListener('toggle',e=>{
   if(e.target.matches('.ar-chart details[open]')&&!e.target.querySelector('table'))plotTable(e.target);
  },true);
  let active=null,timer;
  const signal=routeReads.signal;
  function close(){
   clearTimeout(timer);
   if(!active)return;
   const {tip,control}=active;
   active=null;
   labbilyFloat.close(tip);
   tip.hidden=true;
   if(control.matches('button'))control.setAttribute('aria-expanded','false');
   else control.parentNode.querySelector('.ar-cursor').hidden=true;
  }
  function show(control,index){
   clearTimeout(timer);
   if(active?.control!==control)close();
   const chart=control.matches('input');
   const anchor=chart?control.parentNode.querySelector('.ar-pin'):control;
   const tip=chart?anchor.firstElementChild:control.nextElementSibling;
   if(chart){
    // Pointer, native range input and focus may all report the same point.
    index=index??Number(control.value);
    if(active?.index===index)return;
    point(control,index);
    anchor.style.left=control.parentNode.querySelector('.ar-cursor').style.left;
   }else control.setAttribute('aria-expanded','true');
   tip.hidden=false;
   if(active){
    active.index=index;
    return labbilyFloat.place(tip);
   }
   active={tip,control,index};
   labbilyFloat.open(tip,anchor);
  }
  const observer=new MutationObserver(()=>{if(active&&!active.control.isConnected)close();});
  observer.observe(root,{childList:true,subtree:true});
  signal.addEventListener('abort',()=>{observer.disconnect();close();},{once:true});
  document.addEventListener('pointerdown',e=>{
   if(active&&!active.tip.contains(e.target)&&active.control!==e.target)close();
  },{capture:true,signal});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close();},{signal});
  const controls='.ar-help button,.ar-plot input';
  root.addEventListener('focusin',e=>{if(e.target.matches(controls))show(e.target);});
  root.addEventListener('focusout',e=>{if(e.target===active?.control)close();});
  root.addEventListener('pointerover',e=>{
   if(active?.tip.contains(e.target))clearTimeout(timer);
   if(e.pointerType==='mouse'&&e.target.matches('.ar-help button'))show(e.target);
  });
  root.addEventListener('pointerout',e=>{
   if(!active||e.pointerType==='touch')return;
   if(e.target===active.control||active.tip.contains(e.target)){
    clearTimeout(timer);
    timer=setTimeout(()=>{if(!active?.control.matches(':focus-visible'))close();},140);
   }
  });
  function move(e){
   if(!e.target.matches('.ar-plot input'))return;
   const box=e.target.getBoundingClientRect();
   const index=Math.round((e.clientX-box.left)*e.target.max/box.width);
   if(active?.control!==e.target||Number(e.target.value)!==index)show(e.target,index);
  }
  root.addEventListener('pointerdown',move);
  root.addEventListener('pointermove',move);
  root.addEventListener('input',e=>{if(e.target.matches('.ar-plot input'))show(e.target);});
  root.addEventListener('click',e=>{
   const b=e.target.closest('button');
   if(b?.matches('.ar-help button')){
    if(active?.control===b&&active.pinned)return close();
    show(b);
    active.pinned=true;
    return;
   }
   if(b?.hasAttribute('data-series')){
    close();
    const el=b.closest('.ar-chart'),hide=b.getAttribute('aria-pressed')==='true';
    if(hide&&el.querySelectorAll('[data-series][aria-pressed=true]').length===1)return;
    b.setAttribute('aria-pressed',String(!hide));
    el.querySelectorAll('svg g')[Number(b.dataset.series)].style.display=hide?'none':'';
    return;
   }
   if(!b?.matches('.ar-switch .ar-tabs button'))return;
   const wrap=b.closest('.ar-switch');
   [...b.parentNode.children].forEach((button,i)=>{
    button.setAttribute('aria-pressed',String(button===b));
    wrap.querySelectorAll('.ar-choice')[i].hidden=button!==b;
   });
  });
 }

 // Let input and layout run between the toolbar and the heavier data regions.
 // scheduler.yield alone may resume in the same frame on an idle event loop.
 function nextPaint(){
  return new Promise(resolve=>{
   const fallback=setTimeout(resolve,80);
   requestAnimationFrame(()=>{clearTimeout(fallback);setTimeout(resolve,0);});
  });
 }
 async function render(main){
  const params=new URLSearchParams(location.search),id=Object.hasOwn(views,params.get('report'))?params.get('report'):'lifecycle';
  const allowed=target=>['start','end',...filterKeys(target),...(target==='lifecycle'?['grouping']:[])];
  const take=(target,items)=>Object.fromEntries(Object.entries(items).filter(([k,v])=>allowed(target).includes(k)&&v));
  let f=take(id,Object.fromEntries(params)),controller,data;
  const route=routeReads.signal,scope=workspaceScope(me);
  const valid=()=>main.isConnected&&!route.aborted&&me&&workspaceScope(me)===scope;
  const url=target=>'/app/reports?'+new URLSearchParams({lang:LANG,report:target,...take(target,f)});
  main.innerHTML=`<div class="ar-root"><nav aria-label="${t('التقارير','Reports')}"></nav><div class="ar-body"></div>
   <div class="visually-hidden" aria-live="polite"></div><dialog class="ar-dialog"></dialog></div>`;
  const root=main.querySelector('.ar-root'),body=root.querySelector('.ar-body'),popup=root.querySelector('dialog');
  const announce=msg=>root.querySelector('[aria-live=polite].visually-hidden').textContent=msg;
  const base='/v2/analytics/'+id+'/';
  const problem=t('تعذّر تحميل التقرير. تحقق من الفلاتر أو اختر فترة أقصر.','Could not load the report. Check filters or shorten the date range.');
  const post=(suffix,filters,signal)=>requestJson(base+suffix,{method:'POST',signal,body:JSON.stringify(filters)});
  const nav=()=>root.querySelector('nav').innerHTML=Object.entries(views).map(([key,name])=>`<a href="${esc(url(key))}" data-report="${key}" ${key===id?'aria-current="page"':''}>${name}</a>`).join('');
  async function refresh(changes={},reset=false,push=true){
   controller?.abort();
   controller=new AbortController();
   const signal=AbortSignal.any([controller.signal,route]);
   f=reset?{}:{...f,...changes};
   for(const k in f)if(!f[k])delete f[k];
   if(push&&url(id)!==location.pathname+location.search)history.pushState(null,'',url(id));
   nav();
   const focus=document.activeElement;
   const key=focus?.dataset.filter;
   const target=key?'[data-filter="'+key+'"]':focus?.matches('[data-dates]')?'[data-dates]':focus?.matches('[data-grouping]')?'[data-grouping]':'h1';
   body.setAttribute('aria-busy','true');
   body.querySelectorAll('button').forEach(button=>button.disabled=true);
   if(!data){
    body.innerHTML=`<h1>${views[id]}</h1>`;
    body.append(contentSkeleton('reports',t('جارٍ تحميل التقرير…','Loading report…')));
   }
   try{
    const current=await post('summary',f,signal);
    if(signal.aborted||!valid())return;
    data=current;
    if(!push&&!body.querySelector('.ar-top')){
     body.innerHTML=header(data,id,f)+coverage(data);
     body.inert=true;
     await nextPaint();
     if(signal.aborted||!valid())return;
     body.inert=false;
     body.insertAdjacentHTML('beforeend',sections(data));
    }else body.innerHTML=header(data,id,f)+coverage(data)+sections(data);
    if(push){
     body.querySelector('h1').tabIndex=-1;
     body.querySelector(target)?.focus({preventScroll:true});
     announce(t('تم تحديث التقرير','Report updated'));
    }
   }catch(err){
    if(signal.aborted||!valid())return;
    data=null;
    body.innerHTML=`<h1>${views[id]}</h1><p role="alert">${problem}</p><button data-refresh>${t('إعادة المحاولة','Retry')}</button> <button data-clear>${t('مسح الكل','Clear all')}</button>`;
   }finally{if(!signal.aborted)body.removeAttribute('aria-busy');}
  }
  async function page(tableEl,patch){
   if(tableEl.hasAttribute('aria-busy'))return;
   const k=tableEl.dataset.table,{page_size,sort,descending}=data.tables[k];
   const signal=AbortSignal.any([controller.signal,route]);
   tableEl.setAttribute('aria-busy','true');
   try{
    const result=await post('tables/'+k,{...f,page:1,page_size,sort,descending,...patch},signal);
    if(signal.aborted||!valid())return;
    data.tables[k]=result;
    tableEl.outerHTML=table(data,k);
    body.querySelector('[data-table="'+k+'"] .ar-scroll').focus({preventScroll:true});
    announce(t('الصفحة ','Page ')+n(result.page));
   }catch(err){if(!signal.aborted&&valid())alertError(tableEl);}
   finally{tableEl.removeAttribute('aria-busy');}
  }
  function alertError(el){
   el.querySelector('[role=alert]')?.remove();
   el.insertAdjacentHTML('beforeend',`<div role="alert">${problem}</div>`);
  }
  async function save(b){
   const signal=AbortSignal.any([controller.signal,route]),key=b.dataset.export;
   b.disabled=true;
   try{
    const response=await fetch('/api'+base+'export/'+key,{method:'POST',credentials:'same-origin',signal,
      headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrf},body:JSON.stringify(f)});
    if(!response.ok||!response.headers.get('Content-Type')?.includes('text/csv'))throw Error();
    const blob=await response.blob();
    if(signal.aborted||!valid())return;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=id+'-'+key+'.csv';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
   }catch(err){if(!signal.aborted&&valid())alertError(b.parentNode);}
   finally{b.disabled=false;}
  }
  events(root);
  body.onsubmit=e=>{e.preventDefault();refresh({campaign_name:e.target.querySelector('input').value.trim()});};
  body.onchange=e=>{
   if(e.target.matches('[data-grouping]'))refresh({grouping:e.target.value});
   if(e.target.matches('[data-size]'))page(e.target.closest('[data-table]'),{page_size:Number(e.target.value)});
  };
  body.onclick=e=>{
   const b=e.target.closest('button');
   if(!b||body.hasAttribute('aria-busy'))return;
   const {filter,sort}=b.dataset;
   if(b.matches('[data-clear]'))return refresh({},true);
   if(b.matches('[data-refresh]'))return refresh({},false,false);
   if(b.matches('[data-export]'))return save(b);
   if(b.matches('[data-page],[data-sort]')){
    const el=b.closest('[data-table]'),old=data.tables[el.dataset.table];
    return page(el,sort?{sort,descending:sort===old.sort&&!old.descending}:{page:Number(b.dataset.page)});
   }
   if(!filter&&!b.matches('[data-dates]'))return;
   popup.setAttribute('aria-label',filter?filterNames[filter]:t('الفترة','Date range'));
   if(filter)picker(popup,filter,choices(data.options,filter,f),value=>{
    const changes={[filter]:value};
    if(filter==='channel_type'&&value&&f.channel_id&&!choices(data.options,'channel_id',changes).some(([k])=>k===f.channel_id)){
     changes.channel_id='';announce(t('تم مسح القناة غير المتوافقة','Incompatible channel cleared'));
    }
    refresh(changes);
   });
   else dates(popup,data.range,refresh);
   popup.showModal();
  };
  await refresh({},false,false);
 }
 return {render,nextPaint,chart,donut,spark,events,panel,bars,grid,format,stamp,labels,emptyPanel};
})();
