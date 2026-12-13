'use strict';
// Workspace activity timeline and pagination.
async function auditView(main,filters={},cursor=null,previous=[]){
 const params=new URLSearchParams({limit:'50'});
 if(filters.action)params.set('action',filters.action.includes('*')||filters.action.includes('.')?filters.action:filters.action+'.*');
 if(filters.since)params.set('since',filters.since);
 if(filters.until)params.set('until',filters.until+'T23:59:59Z');
 if(filters.outcome)params.set('outcome',filters.outcome);
 if(filters.correlation_id)params.set('correlation_id',filters.correlation_id);
 if(cursor)params.set('before',cursor);
 const page=await api('/v2/workspace/activity?'+params),data=[...previous,...page.items];
 main.innerHTML=heading(tr("سجل التدقيق"),sv('سجل غير قابل للتعديل لعمليات مساحة العمل، مع إخفاء البيانات الحساسة. الأوقات بتوقيت المؤسسة: ','Append-only workspace activity with sensitive values masked. Times in the organization\'s timezone: ')+esc(zoneName()))
  +`<form id="audit-filters" class="toolbar" role="search"><label>${sv('نوع العملية','Action')}<input name="action" maxlength="80" dir="ltr" placeholder="contact" value="${esc(filters.action||'')}"></label><label>${sv('من','From')}<input type="date" name="since" value="${esc(filters.since||'')}"></label><label>${sv('إلى','To')}<input type="date" name="until" value="${esc(filters.until||'')}"></label><label>${sv('النتيجة','Outcome')}<select name="outcome">${[['',sv('الكل','All')],['success',sv('ناجحة','Success')],['denied',sv('مرفوضة','Denied')],['failed',sv('فاشلة','Failed')]].map(([v,l])=>`<option value="${v}" ${filters.outcome===v?'selected':''}>${esc(l)}</option>`).join('')}</select></label><label>${sv('معرّف الطلب','Request ID')}<input name="correlation_id" maxlength="64" dir="ltr" value="${esc(filters.correlation_id||'')}"></label><button type="submit" class="small">${sv('تصفية','Filter')}</button></form>`
  +(data.length?table([tr("العملية"),tr("المستخدم"),tr("المعرف"),tr("التفاصيل"),sv('النتيجة','Outcome'),sv('معرّف الطلب','Request ID'),tr("الوقت")],data.map(a=>`<tr><td dir="ltr">${esc(a.action)}</td><td>${esc(a.actor_name||tr("طلب عام"))}</td><td dir="ltr">${esc(a.entity_id.slice(0,12))}</td><td>${esc(a.detail||'—')}</td><td>${esc(a.outcome)}</td><td dir="ltr"><code>${esc((a.correlation_id||'—').slice(0,12))}</code></td><td>${date(a.created_at)}</td></tr>`)):empty(tr("لا توجد عمليات مسجلة")))
  +(page.next_cursor?`<p>${button('audit-more',sv('عرض المزيد','Load more'),'light')}</p>`:'');
 main.querySelector('#audit-filters').onsubmit=e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));auditView(main,f).catch(error=>toast(error.message))};
 const more=main.querySelector('#audit-more');
 if(more)more.onclick=()=>auditView(main,filters,page.next_cursor,data).catch(error=>toast(error.message));
}
