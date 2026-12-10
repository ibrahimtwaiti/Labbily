'use strict';
// Editorial starter templates. Provider approval and synchronized templates are tracked separately.
const industryCatalog=[
 ['education',sv('التعليم','Education'),[
  ['course_registration','تأكيد التسجيل','تم تسجيلك في دورة {{1}}. يبدأ اللقاء الأول بتاريخ {{2}} الساعة {{3}}.'],
  ['class_reminder','تذكير بالمحاضرة','نذكّرك بمحاضرة {{1}} يوم {{2}}. رابط القاعة موجود في ملف التسجيل.'],
  ['training_certificate','شهادة إتمام الدورة','أصبحت شهادة إتمام {{1}} متاحة في حسابك. رقم الشهادة {{2}}.'],
  ['exam_schedule','جدول الاختبار','تقرر اختبار {{1}} يوم {{2}} في القاعة {{3}}.'],
  ['class_rescheduled','تحديث موعد اللقاء','تم تغيير موعد لقاء {{1}} إلى {{2}} بناءً على تحديث الجدول.'],
  ['course_material','مواد المقرر','أضفنا مواد الوحدة {{1}} إلى ملف المقرر {{2}}.'],
  ['fee_receipt','تأكيد سداد الرسوم','استلمنا دفعة {{1}} للتسجيل رقم {{2}}.'],
  ['parent_meeting','تأكيد لقاء ولي الأمر','نؤكد موعد لقاء ولي الأمر مع {{1}} بتاريخ {{2}}.'],
  ['assignment_due','تذكير بتسليم التكليف','موعد تسليم {{1}} ضمن مقرر {{2}} هو {{3}}.'],
  ['waitlist_update','تحديث قائمة الانتظار','أصبح مقعدك في {{1}} متاحًا. راجع التسجيل رقم {{2}} لتأكيد حضورك.'],
  ['upcoming_courses','الدورات القادمة','تبدأ دورة {{1}} بتاريخ {{2}}. تواصل معنا للاطلاع على محاور الدورة.',true],
  ['open_day','الدعوة إلى اليوم المفتوح','ندعوك لحضور اليوم المفتوح في {{1}} يوم {{2}}. يسعدنا استقبال أسئلتك.',true]]],
 ['property',sv('العقارات','Real estate'),[
  ['viewing_confirmation','تأكيد المعاينة','تم حجز موعد معاينة العقار {{1}} يوم {{2}} الساعة {{3}}.'],
  ['property_followup','متابعة طلب عقاري','بخصوص طلبك رقم {{1}}، أصبحت تفاصيل الوحدة {{2}} متاحة للمراجعة.'],
  ['project_launch','إطلاق مشروع','بدأ استقبال الحجوزات لمشروع {{1}} في {{2}}. راسلنا لطلب المخططات.',true]]],
 ['travel',sv('السفر والضيافة','Travel & hospitality'),[
  ['hotel_booking','تأكيد حجز الإقامة','تم تأكيد إقامتك في {{1}} من {{2}} إلى {{3}}. رقم الحجز {{4}}.'],
  ['check_in','تعليمات الوصول','موعد تسجيل الوصول للحجز {{1}} يبدأ من الساعة {{2}}.'],
  ['departure_reminder','تذكير بالمغادرة','موعد رحلة {{1}} بتاريخ {{2}}. ننصح بمراجعة بيانات حجزك قبل التوجه للمطار.'],
  ['transfer_arrival','استقبال المسافر','تم ترتيب الاستقبال للحجز {{1}} عند {{2}} في الساعة {{3}}.'],
  ['booking_change','تعديل حجز','نؤكد التعديل المطلوب للحجز {{1}}. تاريخ الوصول الجديد {{2}}.'],
  ['season_trip','عروض الرحلات الموسمية','اكتشف برنامج {{1}} إلى {{2}} خلال موسم {{3}}. اطلب تفاصيل الباقة.',true]]],
 ['health',sv('الرعاية الصحية','Healthcare'),[
  ['appointment_confirmation','تأكيد الموعد','تم تأكيد موعدك في {{1}} يوم {{2}} الساعة {{3}}.'],
  ['visit_reminder','تذكير بالزيارة','نذكّرك بموعد زيارتك يوم {{1}}. للتعديل يرجى الرد على هذه الرسالة.'],
  ['appointment_change','تغيير الموعد','بناء على طلبك، أصبح موعدك الجديد في {{1}} بتاريخ {{2}}.'],
  ['results_ready','إشعار جاهزية النتائج','نتائج طلبك رقم {{1}} جاهزة للمراجعة عبر بوابة المراجعين.']]],
 ['store',sv('التجارة الإلكترونية','E-commerce'),[
  ['order_confirmed','تأكيد الطلب','تم تأكيد طلبك رقم {{1}}. الموعد المتوقع للتجهيز {{2}}.'],
  ['order_shipped','إشعار الشحن','شُحن طلبك رقم {{1}} مع {{2}}. رقم التتبع {{3}}.'],
  ['order_delivered','تأكيد التسليم','اكتمل تسليم طلبك رقم {{1}} بتاريخ {{2}}.'],
  ['return_received','استلام المرتجع','استلمنا المرتجع المرتبط بالطلب {{1}}. رقم المتابعة {{2}}.'],
  ['payment_receipt','إيصال الدفع','استلمنا مبلغ {{1}} للطلب رقم {{2}}. شكرًا لتسوقك معنا.'],
  ['cart_reminder','تذكير بالسلة','ما زالت منتجاتك في السلة لدى {{1}}. يمكنك العودة لإكمال الطلب.',true]]]
];

// What each numbered variable of a starter stands for, [Arabic, English], in the order {{1}} {{2}} ... Shown in the
// library preview only; it never changes the template, its Meta examples or how values are bound when sending.
const starterMeanings=(()=>{
 const L={customer:['اسم العميل','Customer name'],course:['اسم الدورة','Course name'],start:['تاريخ البدء','Start date'],startTime:['وقت البدء','Start time'],
  registration:['رقم التسجيل','Registration number'],amount:['المبلغ','Amount'],order:['رقم الطلب','Order number'],request:['رقم الطلب','Request number'],
  booking:['رقم الحجز','Booking number'],clinic:['اسم العيادة','Clinic name'],date:['تاريخ الموعد','Appointment date'],time:['وقت الموعد','Appointment time'],
  property:['موقع العقار','Property location'],hotel:['اسم الفندق','Hotel name']};
 return {
  course_registration:[L.course,L.start,L.startTime],class_reminder:[['اسم المحاضرة','Class name'],['يوم المحاضرة','Class day']],
  training_certificate:[L.course,['رقم الشهادة','Certificate number']],exam_schedule:[['اسم الاختبار','Exam name'],['تاريخ الاختبار','Exam date'],['رقم القاعة','Room']],
  class_rescheduled:[['اسم اللقاء','Session name'],['الموعد الجديد','New time']],course_material:[['رقم الوحدة','Unit'],['اسم المقرر','Course name']],
  fee_receipt:[L.amount,L.registration],parent_meeting:[['اسم المعلم','Teacher name'],['تاريخ اللقاء','Meeting date']],
  assignment_due:[['اسم التكليف','Assignment'],['اسم المقرر','Course name'],['موعد التسليم','Due date']],waitlist_update:[L.course,L.registration],
  upcoming_courses:[L.course,L.start],open_day:[['مكان اليوم المفتوح','Venue'],['تاريخ اليوم المفتوح','Event date']],
  viewing_confirmation:[L.property,['يوم المعاينة','Viewing day'],['وقت المعاينة','Viewing time']],property_followup:[L.request,['رقم الوحدة','Unit number']],
  project_launch:[['اسم المشروع','Project name'],['موقع المشروع','Project location']],
  hotel_booking:[L.hotel,['تاريخ الوصول','Check-in date'],['تاريخ المغادرة','Check-out date'],L.booking],check_in:[L.booking,['وقت تسجيل الوصول','Check-in time']],
  departure_reminder:[['رقم الرحلة','Flight number'],['تاريخ الرحلة','Flight date']],transfer_arrival:[L.booking,['مكان الاستقبال','Pickup point'],['وقت الاستقبال','Pickup time']],
  booking_change:[L.booking,['تاريخ الوصول الجديد','New arrival date']],season_trip:[['اسم البرنامج','Programme name'],['الوجهة','Destination'],['الموسم','Season']],
  appointment_confirmation:[L.clinic,L.date,L.time],visit_reminder:[L.date],appointment_change:[L.clinic,['الموعد الجديد','New appointment']],results_ready:[L.request],
  order_confirmed:[L.order,['موعد التجهيز','Preparation date']],order_shipped:[L.order,['شركة الشحن','Carrier'],['رقم الشحنة','Tracking number']],
  order_delivered:[L.order,['تاريخ التسليم','Delivery date']],return_received:[L.order,['رقم المتابعة','Reference number']],payment_receipt:[L.amount,L.order],
  cart_reminder:[['اسم المتجر','Store name']],
 };
})();

// Bilingual service starters (owner feedback F03d): one scenario, an Arabic and an English variant with the same
// meaning, the same variables and the same quick replies. Quick replies only; no invented links or numbers.
const starterScenarios=[
 {name:'appointment_reminder_confirm',sector:'health',category:'UTILITY',vars:[['اسم العميل','Customer name'],['اسم الطبيب','Doctor name'],['تاريخ الموعد','Appointment date'],['وقت الموعد','Appointment time'],['اسم الفرع','Branch name']],
  ar:{title:'تذكير بالموعد مع التأكيد',body:'مرحبًا {{1}}، نذكّرك بموعدك مع {{2}} يوم {{3}} الساعة {{4}} في {{5}}. هل يناسبك هذا الموعد؟',buttons:['تأكيد الحضور','طلب موعد آخر']},
  en:{title:'Appointment reminder with confirmation',body:'Hello {{1}}, this is a reminder of your appointment with {{2}} on {{3}} at {{4}} at {{5}}. Does this time still work for you?',buttons:['Confirm','Reschedule']}},
 {name:'results_available_private',sector:'health',category:'UTILITY',vars:[['اسم العميل','Customer name'],['رقم الطلب','Request number'],['اسم الفرع','Branch name']],
  ar:{title:'النتائج متاحة دون تفاصيل',body:'مرحبًا {{1}}، أصبحت نتائج الطلب رقم {{2}} متاحة. حفاظًا على خصوصيتك لا نرسل التفاصيل هنا، ويمكنك الاطلاع عليها عبر بوابة المراجعين أو في {{3}}.',footer:'لا نشارك المعلومات الصحية عبر واتساب.'},
  en:{title:'Results ready, no details shared',body:'Hello {{1}}, the results for request {{2}} are ready. To protect your privacy we do not share them here; you can view them on the patient portal or at {{3}}.',footer:'We do not share health information on WhatsApp.'}},
 {name:'visit_follow_up',sector:'health',category:'UTILITY',vars:[['اسم العميل','Customer name'],['اسم العيادة','Clinic name'],['تاريخ الزيارة','Visit date']],
  ar:{title:'متابعة بعد الزيارة',body:'مرحبًا {{1}}، نأمل أن تكون بخير بعد زيارتك إلى {{2}} بتاريخ {{3}}. إذا احتجت موعد متابعة فاختر من الأزرار أدناه.',buttons:['حجز موعد متابعة','لا أحتاج حاليًا']},
  en:{title:'Follow-up after a visit',body:'Hello {{1}}, we hope you are well after your visit to {{2}} on {{3}}. If you need a follow-up appointment, choose an option below.',buttons:['Book a follow-up','Not now']}},
 {name:'enrollment_documents',sector:'education',category:'UTILITY',vars:[['اسم المتقدم','Applicant name'],['اسم البرنامج','Programme name'],['آخر موعد للتسليم','Submission deadline']],
  ar:{title:'مستندات التسجيل المطلوبة',body:'مرحبًا {{1}}، لاستكمال التسجيل في {{2}} نحتاج إلى المستندات المطلوبة قبل {{3}}. يمكنك إرسالها ردًا على هذه الرسالة أو تسليمها في مكتب القبول.',buttons:['لدي سؤال']},
  en:{title:'Enrollment documents needed',body:'Hello {{1}}, to complete your enrollment in {{2}} we need the required documents before {{3}}. You can reply to this message with them or hand them in at the admissions office.',buttons:['I have a question']}},
 {name:'online_class_reminder',sector:'education',category:'UTILITY',vars:[['اسم الطالب','Student name'],['اسم الحصة','Class name'],['وقت الحصة','Class time']],
  ar:{title:'تذكير بحصة عبر الإنترنت',body:'مرحبًا {{1}}، تبدأ حصة {{2}} عبر الإنترنت اليوم الساعة {{3}}. تجد رابط الحضور في حسابك على المنصة.'},
  en:{title:'Online class reminder',body:'Hello {{1}}, your online class {{2}} starts today at {{3}}. The joining link is in your account on the platform.'}},
 {name:'placement_test_booking',sector:'education',category:'UTILITY',vars:[['اسم الطالب','Student name'],['اسم الدورة','Course name'],['تاريخ الاختبار','Test date'],['وقت الاختبار','Test time']],
  ar:{title:'حجز اختبار تحديد المستوى',body:'مرحبًا {{1}}، حجزنا لك اختبار تحديد المستوى لدورة {{2}} يوم {{3}} الساعة {{4}}. يرجى الحضور قبل الموعد بعشر دقائق.',buttons:['تأكيد','تغيير الموعد']},
  en:{title:'Placement test booked',body:'Hello {{1}}, your placement test for {{2}} is booked for {{3}} at {{4}}. Please arrive ten minutes early.',buttons:['Confirm','Change the time']}},
 {name:'delivery_scheduled',sector:'store',category:'UTILITY',vars:[['اسم العميل','Customer name'],['رقم الطلب','Order number'],['تاريخ التسليم','Delivery date'],['فترة التسليم','Delivery window']],
  ar:{title:'موعد تسليم الطلب',body:'مرحبًا {{1}}، طلبك رقم {{2}} في طريقه إليك، والتسليم المتوقع يوم {{3}} خلال الفترة {{4}}. هل سيكون أحد متاحًا للاستلام؟',buttons:['نعم، متاح','تغيير موعد التسليم']},
  en:{title:'Delivery scheduled',body:'Hello {{1}}, your order {{2}} is on its way. Expected delivery is {{3}} between {{4}}. Will someone be available to receive it?',buttons:['Yes, available','Change delivery time']}},
 {name:'support_follow_up',sector:'store',category:'UTILITY',vars:[['اسم العميل','Customer name'],['رقم طلب الدعم','Support ticket number']],
  ar:{title:'متابعة طلب الدعم',body:'مرحبًا {{1}}، نتابع معك بخصوص طلب الدعم رقم {{2}}. هل تم حل المشكلة؟',buttons:['نعم، تم الحل','ما زلت أحتاج مساعدة']},
  en:{title:'Support follow-up',body:'Hello {{1}}, we are following up on support request {{2}}. Has the issue been resolved?',buttons:['Yes, resolved','I still need help']}},
 {name:'back_in_stock',sector:'store',category:'MARKETING',vars:[['اسم العميل','Customer name'],['اسم المنتج','Product name'],['اسم المتجر','Store name']],
  ar:{title:'عودة منتج إلى المخزون',body:'مرحبًا {{1}}، عاد {{2}} متوفرًا لدى {{3}}. يمكنك الطلب متى ناسبك.',buttons:['إيقاف العروض']},
  en:{title:'Back in stock',body:'Hello {{1}}, {{2}} is back in stock at {{3}}. You can order whenever it suits you.',buttons:['Stop promotions']}},
 {name:'viewing_reminder',sector:'property',category:'UTILITY',vars:[['اسم العميل','Customer name'],['موقع العقار','Property location'],['وقت المعاينة','Viewing time'],['اسم المستشار','Agent name']],
  ar:{title:'تذكير بموعد المعاينة',body:'مرحبًا {{1}}، نذكّرك بموعد معاينة العقار في {{2}} غدًا الساعة {{3}}. سيكون {{4}} في استقبالك.',buttons:['تأكيد الحضور','تغيير الموعد']},
  en:{title:'Viewing reminder',body:'Hello {{1}}, a reminder of your viewing at {{2}} tomorrow at {{3}}. {{4}} will meet you there.',buttons:['Confirm','Change the time']}},
 {name:'availability_reply',sector:'property',category:'UTILITY',vars:[['اسم العميل','Customer name'],['رقم العقار','Property reference'],['حالة التوفر','Availability']],
  ar:{title:'الرد على استفسار التوفر',body:'مرحبًا {{1}}، شكرًا لاستفسارك عن العقار {{2}}. حالة التوفر الحالية: {{3}}. هل تود ترتيب معاينة؟',buttons:['نعم، رتبوا معاينة','لاحقًا']},
  en:{title:'Availability reply',body:'Hello {{1}}, thank you for asking about property {{2}}. Current availability: {{3}}. Would you like to arrange a viewing?',buttons:['Yes, arrange a viewing','Later']}},
 {name:'booking_confirmed_checkin',sector:'travel',category:'UTILITY',vars:[['اسم العميل','Customer name'],['رقم الحجز','Booking number'],['اسم الفندق','Hotel name'],['تاريخ الوصول','Check-in date'],['تاريخ المغادرة','Check-out date'],['وقت تسجيل الوصول','Check-in time']],
  ar:{title:'تأكيد الحجز وتعليمات الوصول',body:'مرحبًا {{1}}، تم تأكيد حجزك رقم {{2}} في {{3}} من {{4}} إلى {{5}}. يبدأ تسجيل الوصول الساعة {{6}}، ويرجى إحضار إثبات الهوية.'},
  en:{title:'Booking confirmed with check-in details',body:'Hello {{1}}, your booking {{2}} at {{3}} from {{4}} to {{5}} is confirmed. Check-in starts at {{6}}; please bring a photo ID.'}},
 {name:'arrival_day_welcome',sector:'travel',category:'UTILITY',vars:[['اسم العميل','Customer name'],['اسم الفندق','Hotel name']],
  ar:{title:'ترحيب يوم الوصول',body:'مرحبًا {{1}}، نتطلع لاستقبالك اليوم في {{2}}. إذا احتجت أي ترتيب قبل وصولك فراسلنا هنا.',buttons:['لدي طلب']},
  en:{title:'Arrival day welcome',body:'Hello {{1}}, we look forward to welcoming you at {{2}} today. If you need anything arranged before you arrive, message us here.',buttons:['I have a request']}},
];

// P10.8: one library for the three sources a WhatsApp template can come from: synced from Meta (any status),
// the workspace's drafts, and the starters above. Cards filter by kind, status, category, language, account,
// number of values and stars; pointing at a card previews it, choosing it shows its actions. Nothing here talks to
// Meta except the explicit "Submit for review" and the sync form on the same page.
const libraryKinds=[['all',sv('الكل','All')],['synced',sv('من Meta','From Meta')],['draft',sv('المسودات','Drafts')],['starter',sv('نماذج جاهزة','Starters')]];
const libraryVariableCounts=[['',sv('أي عدد من القيم','Any number of values')],['0',sv('دون قيم','No values')],['1-2',sv('قيمة أو قيمتان','1–2 values')],['3+',sv('3 قيم أو أكثر','3 or more values')]];

// Synced templates, local drafts and the editorial starters, with the favorites and the Meta connections.
async function libraryData(accounts){
 await loadChunk('template-engine');
 const [synced,drafts,stars,readiness]=await Promise.all([api('/v2/templates'),api('/v2/workspace/template-drafts'),api('/v2/template-favorites').catch(()=>[]),api('/v2/meta/readiness').catch(()=>({}))]);
 const items=[
  ...synced.map(t=>({key:'tpl:'+t.id,source:'synced',account:t.account_id,model:normalizeTemplate(t),raw:t})),
  ...drafts.map(d=>({key:'draft:'+d.id,source:'draft',model:normalizeTemplate({...d,status:'DRAFT'}),raw:d})),
  ...industryCatalog.flatMap(([industry,label,list])=>[
   ...list.map(([name,title,body,marketing])=>starterItem(industry,label,{name,title,body,category:marketing?'MARKETING':'UTILITY',language:'ar',vars:starterMeanings[name]||[]})),
   ...starterScenarios.filter(x=>x.sector===industry).flatMap(x=>['ar','en'].map(language=>starterItem(industry,label,{...x[language],name:x.name+(language==='en'?'_en':''),category:x.category,language,vars:x.vars})))])
 ];
 return {items,starred:new Set(stars),connections:readiness.connections||[],accountNames:new Map(accounts.map(a=>[a.id,a.label]))};
}
// A starter as a library item; meanings are the preview labels of its variables in the template's own language.
function starterItem(industry,label,{name,title,body,category,language,footer='',buttons=[],vars}){
 const quick=buttons.map(text=>({type:'QUICK_REPLY',text}));
 return {key:'starter:'+name,source:'starter',industry,industryLabel:label,meanings:vars.map(v=>v[language==='ar'?0:1]),
  model:normalizeTemplate({id:name,name,title,body,category,language,status:'STARTER',industry,components:[...(footer?[{type:'FOOTER',text:footer}]:[]),...(quick.length?[{type:'BUTTONS',buttons:quick}]:[])]}),
  raw:{name,title,body,category,language,footer,buttons:quick}};
}
// The library's actions: a starter or a synced template becomes a new local draft; a draft opens in the editor.
function runTemplateAction(act,c,connections,reload){
 if(act==='use') openDraftEditor({header:'',footer:'',buttons:[],...c.raw},{onSaved:reload});
 if(act==='copy') openDraftEditor({name:(c.model.name+'_copy').slice(0,80),language:['ar','en'].includes(c.model.language)?c.model.language:'ar',category:['UTILITY','MARKETING'].includes(c.model.category)?c.model.category:'UTILITY',
  body:c.model.body,header:c.model.header?.format==='TEXT'?c.model.header.text:'',footer:c.model.footer,buttons:c.model.buttons},{onSaved:reload});
 if(act==='edit') openDraftEditor({...c.raw,header:c.model.header?.text||'',footer:c.model.footer,buttons:c.model.buttons},{existing:true,onSaved:reload});
 if(act==='review') openReview(c,connections);
}
async function templateWorkspace(panel,{kind='all',accounts=[],keep=null}={}){
 const {items,starred,connections,accountNames}=await libraryData(accounts);
 if(!panel.isConnected) return;
 // A reload (after a save) keeps the filters as they are when its data arrives, not as they were when it started.
 // Industry narrows starters and account narrows synced templates; neither hides the other kinds.
 const s={kind,query:'',status:'',category:'',language:'',account:'',vars:'',industry:'',starred:false,...(keep?{kind:keep.kind,query:keep.query,status:keep.status,category:keep.category,language:keep.language,account:keep.account,vars:keep.vars,industry:keep.industry,starred:keep.starred}:{}),chosen:null,peek:null};
 const focused=panel.contains(document.activeElement)?document.activeElement:null;
 const refocus=focused?.dataset?.kind?'[data-kind="'+focused.dataset.kind+'"]':focused?.dataset?.f?'[data-f="'+focused.dataset.f+'"]':focused?.hasAttribute?.('data-starred')?'[data-starred]':null;
 const opts=(name,label,list)=>'<label class="tpl-filter"><span class="visually-hidden">'+label+'</span><select data-f="'+name+'" aria-label="'+label+'">'+list.map(([v,l])=>'<option value="'+esc(v)+'"'+(s[name]===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
 const statuses=[...new Set(items.map(i=>i.model.status))];
 const languages=[...new Set(items.map(i=>i.model.language).filter(Boolean))].sort();
 panel.innerHTML='<div class="tpl-workspace"><div class="tpl-toolbar"><div class="tpl-toolbar-row">'
  +'<input type="search" class="tpl-search" data-f="query" value="'+esc(s.query)+'" aria-label="'+sv('ابحث بالاسم أو النص','Search by name or text')+'" placeholder="'+sv('ابحث بالاسم أو النص','Search by name or text')+'">'
  +'<div class="tpl-kinds" role="group" aria-label="'+sv('المصدر','Source')+'">'+libraryKinds.map(([k,l])=>'<button type="button" class="tpl-chip" data-kind="'+k+'" aria-pressed="'+(s.kind===k)+'">'+esc(l)+' <small>'+(k==='all'?items.length:items.filter(i=>i.source===k).length)+'</small></button>').join('')
  +'<button type="button" class="tpl-chip" data-starred aria-pressed="'+s.starred+'">'+icon('star')+sv('المميزة بنجمة','Starred')+'</button></div></div>'
  +'<div class="tpl-filter-row">'+opts('status',sv('الحالة','Status'),[['',sv('كل الحالات','All statuses')],...statuses.map(x=>[x,templateStatusNames[x]||x])])
  +opts('category',sv('الفئة','Category'),[['',sv('كل الفئات','All categories')],['UTILITY',sv('خدمي','Utility')],['MARKETING',sv('تسويقي','Marketing')],['AUTHENTICATION',sv('تحقق','Authentication')]])
  +(languages.length>1?opts('language',sv('اللغة','Language'),[['',sv('كل اللغات','All languages')],...languages.map(l=>[l,l])]):'')
  +opts('vars',sv('عدد القيم','Values'),libraryVariableCounts)
  +(accountNames.size>1?opts('account',sv('الحساب','Account'),[['',sv('كل الحسابات','All accounts')],...accountNames]):'')
  +opts('industry',sv('النشاط','Industry'),[['',sv('كل الأنشطة','All industries')],...industryCatalog.map(([id,label])=>[id,label])])
  +'<button type="button" class="outline small tpl-clear" data-clear hidden>'+icon('close')+sv('مسح التصفية','Clear filters')+'</button>'
  +'</div></div><p class="tpl-count" role="status" aria-live="polite"></p>'
  +'<div class="tpl-lib-body"><ul class="tpl-cards" aria-label="'+sv('القوالب','Templates')+'"></ul>'
  +'<aside class="tpl-stage tpl-lib-stage" aria-labelledby="tpl-lib-stage-title"><h3 id="tpl-lib-stage-title" class="tpl-col-title">'+sv('المعاينة','Preview')+'</h3><div class="tpl-phone"></div><div class="tpl-actions"></div></aside></div></div>';
 const root=panel.querySelector('.tpl-workspace'), clearButton=root.querySelector('[data-clear]'), cards=root.querySelector('.tpl-cards'), phone=root.querySelector('.tpl-phone'), actions=root.querySelector('.tpl-actions'), count=root.querySelector('.tpl-count');
 const varsMatch=n=>!s.vars||(s.vars==='0'?n===0:s.vars==='1-2'?n>=1&&n<=2:n>=3);
 const visible=()=>{const q=s.query.trim().toLowerCase();return items.filter(i=>(s.kind==='all'||i.source===s.kind)&&(!s.starred||starred.has(i.key))&&(!s.status||i.model.status===s.status)
  &&(!s.category||i.model.category===s.category)&&(!s.language||i.model.language===s.language)&&(!s.account||i.source!=='synced'||i.account===s.account)&&varsMatch(i.model.variables.length)
  &&(!s.industry||i.source!=='starter'||i.industry===s.industry)&&(!q||[i.model.name,i.model.title,i.model.body,i.model.header?.text||'',i.model.footer].join(' ').toLowerCase().includes(q)))};
 const filtered=()=>Boolean(s.query.trim()||s.status||s.category||s.language||s.account||s.vars||s.industry||s.starred||s.kind!=='all');
 const categoryNames={UTILITY:sv('خدمي','Utility'),MARKETING:sv('تسويقي','Marketing'),AUTHENTICATION:sv('تحقق','Authentication')};
 // One action per source, the same one the preview panel offers first.
 const cardAction=i=>i.source==='starter'?['use',sv('استخدمه كمسودة','Use as a draft')]:i.source==='draft'?['edit',sv('تعديل المسودة','Edit draft')]:['copy',sv('نسخه إلى مسودة','Copy into a draft')];
 const glyphs=m=>[...new Set(m.buttons.map(b=>b.type))].map(t=>icon(t==='URL'?'link-out':t==='PHONE_NUMBER'?'phone':'undo')).join('');
 const paintCards=()=>{
  const list=visible();
  cards.innerHTML=list.map(i=>{const m=i.model,star=starred.has(i.key),title=m.title||m.name,act=cardAction(i);
   return '<li class="tpl-card" data-source="'+i.source+'"><button type="button" class="tpl-card-main" data-key="'+esc(i.key)+'" aria-pressed="'+(s.chosen===i)+'">'
    +'<span class="tpl-card-top">'+uiBadge(templateStatusNames[m.status]||m.status,m.status.toLowerCase())+(i.industryLabel?'<small>'+esc(i.industryLabel)+'</small>':i.account&&accountNames.size>1?'<small>'+esc(accountNames.get(i.account)||'')+'</small>':'')+'</span>'
    +'<b class="tpl-card-title" dir="auto">'+esc(title)+'</b><bdi class="tpl-card-name" dir="ltr">'+esc(m.name)+'</bdi></button>'
    +'<button type="button" class="tpl-star" data-star="'+esc(i.key)+'" aria-pressed="'+star+'" aria-label="'+esc((star?sv('إزالة النجمة عن ','Unstar '):sv('تمييز بنجمة ','Star '))+title)+'">'+icon('star')+'</button>'
    // The inline preview shows the message as the customer sees it, variables highlighted; the panel keeps the full view.
    +'<div class="tpl-card-preview" data-for="'+esc(i.key)+'">'+templatePreview(m,{})+'</div>'
    +'<div class="tpl-card-foot"><span class="tpl-meta"><bdi dir="ltr">'+esc(m.language.toUpperCase())+'</bdi>'+(m.category?' · '+esc(categoryNames[m.category]||m.category):'')
    +' · '+(m.variables.length?sv(`${m.variables.length} قيم`,`${m.variables.length} values`):sv('دون قيم','No values'))+(m.buttons.length?' · '+glyphs(m):'')+'</span>'
    +'<button type="button" class="outline small tpl-card-act" data-card-act="'+act[0]+'" data-for="'+esc(i.key)+'" aria-label="'+esc(act[1]+': '+title)+'">'+esc(act[1])+'</button></div></li>'}).join('')
   ||'<li class="tpl-none">'+sv('لا توجد قوالب مطابقة. غيّر البحث أو التصفية.','No matching templates. Change the search or filter.')+'</li>';
  clearButton.hidden=!filtered();
  count.textContent=sv(`${list.length} من ${items.length} قالبًا`,`${list.length} of ${items.length} templates`);
 };
 const paintStage=()=>{
  const i=s.peek||s.chosen;
  phone.dataset.peek=s.peek&&s.peek!==s.chosen?'true':'false';
  phone.innerHTML=i?templatePreview(i.model,sampleValues(i.model)):'<p class="tpl-none">'+sv('مرّر المؤشر على قالب أو اختره لترى شكله لدى العميل. القيم المعروضة أمثلة.','Point at or choose a template to see it as the customer will. The values shown are examples.')+'</p>';
  const c=s.chosen;
  // Peeking only changes the preview: rebuilding the actions while a button is being pressed would swallow its click.
  if(actions.dataset.for===(c?.key||''))return;
  actions.dataset.for=c?.key||'';
  actions.innerHTML=!c?'':(c.source==='starter'?'<button type="button" data-act="use">'+sv('استخدمه كمسودة','Use as a draft')+'</button>'
   :c.source==='draft'?'<button type="button" data-act="edit">'+sv('تعديل المسودة','Edit draft')+'</button>'+(connections.length?'<button type="button" class="outline" data-act="review">'+sv('إرسال لمراجعة Meta','Submit for Meta review')+'</button>':'<p class="tpl-hint">'+sv('اربط واتساب للأعمال لإرسال المسودة للمراجعة.','Connect WhatsApp Business to submit the draft for review.')+'</p>')
   :'<button type="button" class="outline" data-act="copy">'+sv('نسخه إلى مسودة','Copy into a draft')+'</button>')
   +'<p class="tpl-hint">'+(c.source==='synced'?sv('القوالب المتزامنة تُعدّل في Meta. النسخة مسودة جديدة باسم مختلف.','Synced templates are edited in Meta. A copy is a new draft with a different name.')+' '+sv('آخر مزامنة: ','Last sync: ')+epoch(c.raw.checked_at):sv('القيم في المعاينة أمثلة، لا بيانات عملاء.','Values in the preview are examples, not customer data.'))+'</p>';
 };
 const reload=()=>templateWorkspace(panel,{kind:s.kind,accounts,keep:s});
 root.querySelector('.tpl-toolbar').addEventListener('input',e=>{const f=e.target.dataset.f;if(!f)return;s[f]=e.target.value;paintCards()});
 root.querySelector('.tpl-toolbar').addEventListener('change',e=>{const f=e.target.dataset.f;if(!f)return;s[f]=e.target.value;paintCards()});
 root.querySelector('.tpl-kinds').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-starred')){s.starred=!s.starred;b.setAttribute('aria-pressed',String(s.starred))}
  else{s.kind=b.dataset.kind;root.querySelectorAll('[data-kind]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))}
  paintCards();
 });
 clearButton.addEventListener('click',()=>{
  Object.assign(s,{kind:'all',query:'',status:'',category:'',language:'',account:'',vars:'',industry:'',starred:false});
  root.querySelectorAll('.tpl-toolbar [data-f]').forEach(el=>{el.value=''});
  root.querySelectorAll('[data-kind]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.kind==='all')));
  root.querySelector('[data-starred]').setAttribute('aria-pressed','false');
  paintCards();root.querySelector('.tpl-search').focus();
 });
 cards.addEventListener('click',async e=>{
  const act=e.target.closest('[data-card-act]');
  if(act){const item=items.find(i=>i.key===act.dataset.for);if(item){s.chosen=item;s.peek=null;paintStage();run(act.dataset.cardAct,item)}return}
  const main=e.target.closest('.tpl-card-main')||e.target.closest('.tpl-card-preview')&&cards.querySelector('.tpl-card-main[data-key="'+CSS.escape(e.target.closest('.tpl-card-preview').dataset.for)+'"]'), star=e.target.closest('.tpl-star');
  if(main){s.chosen=items.find(i=>i.key===main.dataset.key);s.peek=null;paintCards();paintStage();cards.querySelector('[data-key="'+CSS.escape(s.chosen.key)+'"]')?.focus();
   if(matchMedia('(max-width:720px)').matches) root.querySelector('.tpl-lib-stage').scrollIntoView({block:'start',behavior:reducedMotion()?'auto':'smooth'});return}
  if(!star)return;
  const key=star.dataset.star,on=!starred.has(key);star.disabled=true;
  try{await send('/v2/template-favorites/'+encodeURIComponent(key),on?'PUT':'DELETE',{});on?starred.add(key):starred.delete(key)}
  catch(err){toast(serviceError(err))}
  finally{if(panel.isConnected){paintCards();cards.querySelector('[data-star="'+CSS.escape(key)+'"]')?.focus()}}
 });
 const peek=t=>{const b=t?.closest?.('.tpl-card-main');s.peek=b?items.find(i=>i.key===b.dataset.key):null;paintStage()};
 onPointedAt(cards,peek);
 cards.addEventListener('focusin',e=>peek(e.target));
 cards.addEventListener('pointerleave',()=>{if(!cards.contains(document.activeElement))peek(null)});
 cards.addEventListener('focusout',e=>{if(!cards.contains(e.relatedTarget))peek(null)});
 const run=(act,c)=>runTemplateAction(act,c,connections,reload);
 actions.addEventListener('click',e=>{const act=e.target.closest('[data-act]')?.dataset.act;if(act&&s.chosen)run(act,s.chosen)});
 paintCards();paintStage();
 if(refocus) root.querySelector(refocus)?.focus();
}
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

// UX reset pilot (owner feedback F03): the library as cards only. Beside the cards a list of sectors; the Meta
// category and the language are toolbar filters of their own. Each card carries its own WhatsApp-style preview, and
// pointing at or focusing a card shows, inside that card only, what its variables stand for.
const libraryCategories=[['UTILITY',sv('خدمي','Utility')],['MARKETING',sv('تسويقي','Marketing')],['AUTHENTICATION',sv('تحقق','Authentication')]];
const librarySynced=sv('من Meta','From Meta');
async function templateLibrary(panel,{accounts=[],keep=null}={}){
 const {items,starred,connections,accountNames}=await libraryData(accounts);
 if(!panel.isConnected) return;
 // The library opens on the starters; "Clear filters" comes back here.
 const defaults={kind:'starter',query:'',status:'',category:'',language:'',account:'',sector:'',starred:false};
 const s={...defaults,...(keep||{})};
 const focused=panel.contains(document.activeElement)?document.activeElement:null;
 const refocus=focused?.dataset?.f?'[data-f="'+focused.dataset.f+'"]':focused?.dataset?.sector!==undefined?'[data-sector="'+focused.dataset.sector+'"]':focused?.dataset?.star?'[data-star="'+CSS.escape(focused.dataset.star)+'"]':null;
 const opts=(name,label,list)=>'<label class="lib-filter"><span class="visually-hidden">'+label+'</span><select data-f="'+name+'" aria-label="'+label+'">'+list.map(([v,l])=>'<option value="'+esc(v)+'"'+(s[name]===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
 const statuses=[...new Set(items.map(i=>i.model.status))];
 // Starters are Arabic or English. Synced templates and drafts in another language stay reachable as "Other".
 const otherLanguage=i=>!['ar','en'].includes(i.model.language);
 const languages=[['',sv('كل اللغات','All languages')],['ar',sv('العربية','Arabic')],['en',sv('الإنجليزية','English')],...(items.some(otherLanguage)?[['other',sv('لغات أخرى (من Meta والمسودات)','Other (Meta and drafts)')]]:[])];
 const sectors=industryCatalog.map(([id,label])=>[id,label]);
 const kinds=libraryKinds.map(([k,l])=>[k,k==='all'?sv('كل الأنواع','All types'):l]);
 panel.innerHTML='<div class="lib">'
  +'<div class="lib-cats" data-open="false"><button type="button" class="lib-cats-toggle" aria-expanded="false" aria-controls="lib-cat-list">'+icon('filter')+'<span></span>'+icon('chevron-down')+'</button>'
  +'<nav id="lib-cat-list" class="lib-cat-list" aria-label="'+sv('القطاعات','Sectors')+'"></nav></div>'
  +'<div class="lib-main"><div class="lib-toolbar">'
  +'<div class="lib-search">'+icon('search')+'<input type="search" data-f="query" value="'+esc(s.query)+'" aria-label="'+sv('ابحث بالاسم أو النص','Search by name or text')+'" placeholder="'+sv('ابحث بالاسم أو النص','Search by name or text')+'"></div>'
  +opts('category',sv('فئة Meta','Meta category'),[['',sv('كل الفئات','All categories')],...libraryCategories])
  +opts('language',sv('اللغة','Language'),languages)
  +opts('kind',sv('النوع','Type'),kinds)
  +opts('status',sv('الحالة','Status'),[['',sv('كل الحالات','All statuses')],...statuses.map(x=>[x,templateStatusNames[x]||x])])
  +(accountNames.size>1?opts('account',sv('الحساب','Account'),[['',sv('كل الحسابات','All accounts')],...accountNames]):'')
  +'<button type="button" class="lib-chip" data-starred aria-pressed="'+s.starred+'">'+icon('star')+sv('المفضلة','Favorites')+'</button></div>'
  +'<div class="lib-summary"><p class="lib-count" role="status" aria-live="polite"></p><ul class="lib-active" aria-label="'+sv('التصفية الحالية','Active filters')+'"></ul>'
  +'<button type="button" class="lib-clear" data-clear hidden>'+icon('close')+sv('مسح التصفية','Clear filters')+'</button></div>'
  +'<ul class="lib-cards" aria-label="'+sv('القوالب','Templates')+'"></ul></div></div>';
 const root=panel.querySelector('.lib'), cards=root.querySelector('.lib-cards'), count=root.querySelector('.lib-count'), clear=root.querySelector('[data-clear]'), active=root.querySelector('.lib-active');
 const cats=root.querySelector('.lib-cats'), catToggle=root.querySelector('.lib-cats-toggle'), catList=root.querySelector('.lib-cat-list');
 const q=()=>s.query.trim().toLowerCase();
 // Every filter but the sector: the sector list counts the cards each sector would show with the other filters.
 const base=()=>items.filter(i=>(s.kind==='all'||i.source===s.kind)&&(!s.starred||starred.has(i.key))&&(!s.status||i.model.status===s.status)
  &&(!s.category||i.model.category===s.category)&&(!s.language||(s.language==='other'?otherLanguage(i):i.model.language===s.language))
  &&(!s.account||i.source!=='synced'||i.account===s.account)
  &&(!q()||[i.model.name,i.model.title,i.model.body,i.model.header?.text||'',i.model.footer].join(' ').toLowerCase().includes(q())));
 const changed=()=>Object.keys(defaults).filter(k=>k==='query'?q():s[k]!==defaults[k]);
 const nameOf=(list,v)=>list.find(x=>x[0]===v)?.[1]||v;
 const action=i=>i.source==='draft'?['edit',sv('تعديل المسودة','Edit draft')]:[i.source==='starter'?'use':'copy',sv('استخدم النموذج','Use template')];
 // What a variable stands for: the starter's own label, the Labbily contact field a named variable reads, or an honest
 // "Variable n" when the template does not say. Never a sample person, date or value.
 const meanings=i=>{const out={};for(const v of i.model.variables){
   if(v.section==='media')continue;
   const named=contactFields.find(([k])=>k===v.index), label=v.section==='body'&&typeof v.index==='number'?i.meanings?.[v.index-1]:null;
   out[v.key]=label?[label,'label']:named?[named[1],'label']:[v.section==='button'?sv('متغير الرابط','Link variable'):typeof v.index==='number'?sv('متغير ','Variable ')+v.index:String(v.index),'fallback'];
  }return out};
 const paintSectors=list=>{
  const here=[['',sv('الكل','All'),list.length],...sectors.map(([id,l])=>[id,l,list.filter(i=>i.industry===id).length])];
  catList.innerHTML='<ul>'+here.map(([id,l,n])=>'<li><button type="button" class="lib-cat" data-sector="'+id+'" aria-pressed="'+(s.sector===id)+'"><i class="lib-dot" data-sector="'+(id||'all')+'" aria-hidden="true"></i><span>'+esc(l)+'</span><small>'+n+'</small></button></li>').join('')+'</ul>';
  catToggle.querySelector('span').textContent=sv('القطاع: ','Sector: ')+(s.sector?nameOf(sectors,s.sector):sv('الكل','All'));
 };
 const chipText={query:()=>sv('بحث: ','Search: ')+s.query.trim(),category:()=>nameOf(libraryCategories,s.category),language:()=>nameOf(languages,s.language),
  kind:()=>nameOf(kinds,s.kind),status:()=>templateStatusNames[s.status]||s.status,account:()=>accountNames.get(s.account)||s.account,sector:()=>nameOf(sectors,s.sector),starred:()=>sv('المفضلة','Favorites')};
 const paintCards=()=>{
  const all=base(), list=all.filter(i=>!s.sector||i.industry===s.sector);
  paintSectors(all);
  cards.innerHTML=list.map(i=>{
   const m=i.model, star=starred.has(i.key), title=m.title||m.name, act=action(i), cat=m.category||'', lang=(m.language||'').toUpperCase();
   const origin=i.source==='starter'?'<span class="lib-sector" data-sector="'+esc(i.industry)+'"><i class="lib-dot" data-sector="'+esc(i.industry)+'" aria-hidden="true"></i>'+esc(i.industryLabel)+'</span>'
    :'<span class="lib-sector" data-sector="'+i.source+'">'+esc(i.source==='synced'?librarySynced:sv('مسودة','Draft'))+(i.account&&accountNames.size>1?' · '+esc(accountNames.get(i.account)||''):'')+'</span>';
   return '<li class="lib-card" data-key="'+esc(i.key)+'" data-source="'+i.source+'"'+(i.industry?' data-sector="'+esc(i.industry)+'"':'')+'>'
    +'<div class="lib-card-head">'+origin
    +'<button type="button" class="lib-star" data-star="'+esc(i.key)+'" aria-pressed="'+star+'" aria-label="'+esc((star?sv('إزالة من المفضلة: ','Remove from favorites: '):sv('إضافة إلى المفضلة: ','Add to favorites: '))+title)+'">'+icon('star')+'</button>'
    +'<h3 class="lib-card-title" dir="auto">'+esc(title)+'</h3><bdi class="lib-card-key" dir="ltr">'+esc(m.name)+'</bdi>'
    +'<span class="lib-chips"><span class="lib-lang" data-language="'+esc(m.language||'')+'"'+(otherLanguage(i)?' data-other':'')+'><bdi dir="ltr">'+esc(lang||'—')+'</bdi></span>'
    +(cat?'<span class="lib-metacat" data-category="'+esc(cat)+'">'+esc(nameOf(libraryCategories,cat))+'</span>':'')
    +(i.source==='starter'?'':uiBadge(templateStatusNames[m.status]||m.status,m.status.toLowerCase()))+'</span></div>'
    +'<div class="lib-preview" tabindex="0" role="group" aria-label="'+esc(sv('معاينة توضيحية لا تُرسل: ','Illustrative preview, not sent: ')+title)+'">'
    +(m.variables.some(v=>v.section!=='media')?'<button type="button" class="lib-meaning" data-reveal aria-pressed="false" aria-label="'+esc(sv('إظهار معنى المتغيرات: ','Show what the variables mean: ')+title)+'">'+icon('help-center')+'</button>':'')
    +'<span class="lib-day" aria-hidden="true">'+sv('اليوم','Today')+'</span>'+templatePreview(m,{})+'</div>'
    +'<div class="lib-card-foot"><button type="button" class="lib-use" data-card-act="'+act[0]+'" aria-label="'+esc(act[1]+': '+title)+'">'+esc(act[1])+'</button>'
    +(i.source==='draft'&&connections.length?'<button type="button" class="lib-review" data-card-act="review">'+sv('إرسال لمراجعة Meta','Submit for Meta review')+'</button>':'')+'</div></li>';
  }).join('')||'<li class="lib-none"><p>'+sv('لا توجد قوالب مطابقة. غيّر البحث أو التصفية.','No matching templates. Change the search or filters.')+'</p>'+(changed().length?'<button type="button" class="lib-clear" data-clear-inline>'+sv('مسح التصفية','Clear filters')+'</button>':'')+'</li>';
  // Each placeholder keeps its token and learns its meaning; showing one swaps text inside that card only.
  for(const li of cards.querySelectorAll('.lib-card')){
   const item=items.find(i=>i.key===li.dataset.key), mean=meanings(item);
   const keyOf=mark=>mark.closest('.tpl-head')?'header.':mark.closest('.tpl-buttons')?'button.'+[...mark.closest('.tpl-buttons').children].indexOf(mark.closest('li'))+'#':'body.';
   for(const mark of li.querySelectorAll('mark.tpl-var')){
    const token=mark.textContent, n=token.slice(2,-2), prefix=keyOf(mark), key=prefix.endsWith('#')?prefix.slice(0,-1):prefix+n, meaning=mean[key];
    mark.dataset.token=token;
    if(meaning){mark.dataset.meaning=meaning[0];mark.dataset.kind=meaning[1]}
   }
  }
  fit();
  const on=changed();
  clear.hidden=!on.length;
  active.innerHTML=on.map(k=>'<li><button type="button" class="lib-active-chip" data-unset="'+k+'" aria-label="'+esc(sv('إزالة التصفية: ','Remove filter: ')+chipText[k]())+'"><span>'+esc(chipText[k]())+'</span>'+icon('close')+'</button></li>').join('');
  count.textContent=sv(`${list.length} من ${items.length} قالبًا`,`${list.length} of ${items.length} templates`);
 };
 // Each preview reserves the taller of its two states (placeholders, meanings), at most 240px with its own scroll
 // beyond, so showing the meanings never moves the card, the grid or the page, and a short message leaves no empty block.
 function fit(){
  // Reads and writes in batches: two layouts for the whole grid, not two per card.
  const list=[...cards.querySelectorAll('.lib-preview')].map(pv=>({pv,msg:pv.querySelector('.tpl-preview'),marks:[...pv.querySelectorAll('mark[data-meaning]')]})).filter(x=>x.msg);
  const height=({pv,msg})=>msg.getBoundingClientRect().bottom-pv.getBoundingClientRect().top+pv.scrollTop+12;
  const rest=list.map(height);
  const now=list.map(x=>x.marks.map(m=>{const t=m.textContent;m.textContent=m.dataset.meaning;return t}));
  const shown=list.map(height);
  list.forEach((x,i)=>{x.marks.forEach((m,j)=>{m.textContent=now[i][j]});x.pv.style.setProperty('--lib-fit',Math.ceil(Math.min(240,Math.max(rest[i],shown[i])))+'px')});
 }
 let width=0;
 const resized=new ResizeObserver(([entry])=>{if(!cards.isConnected){resized.disconnect();return}const w=Math.round(entry.contentRect.width);if(w!==width){width=w;fit()}});
 resized.observe(cards);
 document.fonts?.ready.then(()=>{if(cards.isConnected)fit()});
 // Text only changes inside a preview whose size is reserved for both states, so the grid, the card and the page stay put.
 // One short pulse on the message as the meanings appear (none with reduced motion, see the stylesheet).
 const show=(card,on)=>{
  if(!card||card.dataset.shown===String(on))return;
  card.dataset.shown=String(on);
  for(const mark of card.querySelectorAll('mark[data-token]'))mark.textContent=on&&mark.dataset.meaning?mark.dataset.meaning:mark.dataset.token;
  const bubble=card.querySelector('.lib-preview .tpl-preview');
  if(bubble&&on&&card.querySelector('mark[data-meaning]')){bubble.classList.remove('lib-pulse');void bubble.offsetWidth;bubble.classList.add('lib-pulse')}
 };
 cards.addEventListener('animationend',e=>e.target.classList?.remove('lib-pulse'));
 const pinned=card=>card.querySelector('[data-reveal]')?.getAttribute('aria-pressed')==='true';
 cards.addEventListener('pointerover',e=>{if(e.pointerType!=='touch')show(e.target.closest('.lib-card'),true)});
 cards.addEventListener('pointerout',e=>{const card=e.target.closest('.lib-card');if(e.pointerType==='touch'||!card||card.contains(e.relatedTarget)||card.contains(document.activeElement)||pinned(card))return;show(card,false)});
 cards.addEventListener('focusin',e=>show(e.target.closest('.lib-card'),true));
 cards.addEventListener('focusout',e=>{const card=e.target.closest('.lib-card');if(!card||card.contains(e.relatedTarget)||card.matches(':hover')||pinned(card))return;show(card,false)});
 const reload=()=>templateLibrary(panel,{accounts,keep:{...s}});
 const toolbar=root.querySelector('.lib-toolbar');
 toolbar.addEventListener('input',e=>{const f=e.target.dataset.f;if(f){s[f]=e.target.value;paintCards()}});
 toolbar.addEventListener('change',e=>{const f=e.target.dataset.f;if(f){s[f]=e.target.value;paintCards()}});
 const setFilter=(k,v)=>{s[k]=v;const el=toolbar.querySelector('[data-f="'+k+'"]');if(el)el.value=v;if(k==='starred')root.querySelector('[data-starred]').setAttribute('aria-pressed',String(v))};
 const reset=()=>{for(const k of Object.keys(defaults))setFilter(k,defaults[k]);paintCards();root.querySelector('[data-f=query]').focus()};
 clear.addEventListener('click',reset);
 active.addEventListener('click',e=>{const b=e.target.closest('[data-unset]');if(!b)return;setFilter(b.dataset.unset,defaults[b.dataset.unset]);paintCards();(active.querySelector('[data-unset]')||root.querySelector('[data-f=query]')).focus()});
 root.querySelector('[data-starred]').addEventListener('click',e=>{s.starred=!s.starred;e.currentTarget.setAttribute('aria-pressed',String(s.starred));paintCards()});
 catToggle.addEventListener('click',()=>{const open=cats.dataset.open!=='true';cats.dataset.open=String(open);catToggle.setAttribute('aria-expanded',String(open));if(open)catList.querySelector('[aria-pressed=true]')?.focus()});
 cats.addEventListener('keydown',e=>{if(e.key==='Escape'&&cats.dataset.open==='true'){e.stopPropagation();cats.dataset.open='false';catToggle.setAttribute('aria-expanded','false');catToggle.focus()}});
 catList.addEventListener('click',e=>{
  const b=e.target.closest('[data-sector]');if(!b)return;
  s.sector=b.dataset.sector;paintCards();
  if(cats.dataset.open==='true'){cats.dataset.open='false';catToggle.setAttribute('aria-expanded','false');catToggle.focus()}
  else catList.querySelector('[data-sector="'+s.sector+'"]')?.focus();
 });
 cards.addEventListener('click',async e=>{
  if(e.target.closest('[data-clear-inline]')){reset();return}
  const card=e.target.closest('.lib-card');if(!card)return;
  const item=items.find(i=>i.key===card.dataset.key);
  const reveal=e.target.closest('[data-reveal]');
  if(reveal){const on=reveal.getAttribute('aria-pressed')!=='true';reveal.setAttribute('aria-pressed',String(on));show(card,on||card.matches(':hover')||card.contains(document.activeElement));return}
  const act=e.target.closest('[data-card-act]');
  if(act){runTemplateAction(act.dataset.cardAct,item,connections,reload);return}
  const star=e.target.closest('[data-star]');if(!star)return;
  const key=star.dataset.star,on=!starred.has(key);star.disabled=true;
  try{await send('/v2/template-favorites/'+encodeURIComponent(key),on?'PUT':'DELETE',{});on?starred.add(key):starred.delete(key)}
  catch(err){toast(serviceError(err))}
  finally{if(panel.isConnected){paintCards();cards.querySelector('[data-star="'+CSS.escape(key)+'"]')?.focus()}}
 });
 paintCards();
 if(refocus) root.querySelector(refocus)?.focus();
}

// The draft editor: header text, body, footer and buttons with the live preview and Meta's rules as you type.
function openDraftEditor(t,{existing=false,onSaved}={}){
 const m={name:t.name||'',language:t.language||'ar',category:t.category||'UTILITY',header:t.header||'',body:t.body||'',footer:t.footer||'',buttons:(t.buttons||[]).map(b=>({type:b.type,text:b.text||'',url:b.url||'',phone:b.phone||''}))};
 const L=templateLimits;
 const model=()=>normalizeTemplate({name:m.name,language:m.language,category:m.category,status:'DRAFT',body:m.body,components:[...(m.header?[{type:'HEADER',format:'TEXT',text:m.header}]:[]),...(m.footer?[{type:'FOOTER',text:m.footer}]:[]),...(m.buttons.length?[{type:'BUTTONS',buttons:m.buttons.map(b=>({type:b.type,text:b.text,url:b.url,phone_number:b.phone}))}]:[])]});
 const fieldsMarkup=()=>(existing?'<p class="tpl-hint"><bdi dir="ltr">'+esc(m.name)+'</bdi> · '+esc(m.language)+' — '+sv('الاسم واللغة ثابتان بعد الإنشاء.','The name and language are fixed once created.')+'</p>'
  :'<div class="field"><label for="tpl-d-name">'+sv('المعرّف (حروف إنجليزية صغيرة وأرقام وشرطة سفلية)','Identifier (lowercase letters, digits, underscores)')+'</label><input id="tpl-d-name" data-d="name" dir="ltr" required pattern="[a-z][a-z0-9_]{0,79}" maxlength="80" value="'+esc(m.name)+'" autocomplete="off"></div>'
   +'<div class="field"><label for="tpl-d-language">'+sv('اللغة','Language')+'</label><select id="tpl-d-language" data-d="language"><option value="ar"'+(m.language==='ar'?' selected':'')+'>العربية</option><option value="en"'+(m.language==='en'?' selected':'')+'>English</option></select></div>')
  +'<div class="field"><label for="tpl-d-category">'+sv('الفئة','Category')+'</label><select id="tpl-d-category" data-d="category"><option value="UTILITY"'+(m.category==='UTILITY'?' selected':'')+'>'+sv('خدمي','Utility')+'</option><option value="MARKETING"'+(m.category==='MARKETING'?' selected':'')+'>'+sv('تسويقي','Marketing')+'</option></select></div>'
  +'<div class="field"><label for="tpl-d-header">'+sv('العنوان (اختياري، متغير واحد على الأكثر)','Header (optional, one variable at most)')+'</label><input id="tpl-d-header" data-d="header" dir="auto" maxlength="'+L.header_text+'" value="'+esc(m.header)+'" autocomplete="off"></div>'
  +'<div class="field"><label for="tpl-d-body">'+sv('نص الرسالة','Message')+'</label><textarea id="tpl-d-body" data-d="body" dir="auto" rows="6" required maxlength="'+L.body+'">'+esc(m.body)+'</textarea>'
  +'<span class="tpl-sources" role="group" aria-label="'+sv('إدراج متغير','Insert a variable')+'">'+contactFields.map(([key,label])=>'<button type="button" class="tpl-source" data-insert="'+key+'">'+esc(label)+'</button>').join('')
  +'<button type="button" class="tpl-source" data-insert="#">'+sv('متغير مرقّم','Numbered variable')+'</button></span>'
  +'<small class="tpl-hint">'+sv('استخدم {{1}} {{2}} أو أسماء مثل {{customer_name}}، لا الاثنين معًا. الحقول المسماة تُملأ تلقائيًا من المحادثة.','Use {{1}} {{2}} or names like {{customer_name}}, not both. Named fields fill in from the conversation.')+'</small></div>'
  +'<div class="field"><label for="tpl-d-footer">'+sv('التذييل (اختياري، دون متغيرات)','Footer (optional, no variables)')+'</label><input id="tpl-d-footer" data-d="footer" dir="auto" maxlength="'+L.footer+'" value="'+esc(m.footer)+'" autocomplete="off"></div>'
  +'<fieldset class="tpl-group"><legend>'+sv('الأزرار (حتى 10)','Buttons (up to 10)')+'</legend>'+m.buttons.map((b,i)=>'<div class="tpl-button-row">'
   +'<select data-b="'+i+'.type" aria-label="'+sv(`نوع الزر ${i+1}`,`Button ${i+1} type`)+'"><option value="QUICK_REPLY"'+(b.type==='QUICK_REPLY'?' selected':'')+'>'+sv('رد سريع','Quick reply')+'</option><option value="URL"'+(b.type==='URL'?' selected':'')+'>'+sv('رابط','Link')+'</option><option value="PHONE_NUMBER"'+(b.type==='PHONE_NUMBER'?' selected':'')+'>'+sv('اتصال','Call')+'</option></select>'
   +'<input data-b="'+i+'.text" dir="auto" maxlength="'+L.button_text+'" value="'+esc(b.text)+'" aria-label="'+sv(`نص الزر ${i+1}`,`Button ${i+1} text`)+'" placeholder="'+sv('نص الزر','Button text')+'">'
   +(b.type==='URL'?'<input data-b="'+i+'.url" dir="ltr" maxlength="'+L.url+'" value="'+esc(b.url)+'" aria-label="'+sv(`رابط الزر ${i+1}`,`Button ${i+1} link`)+'" placeholder="https://example.com/{{1}}">'
    :b.type==='PHONE_NUMBER'?'<input data-b="'+i+'.phone" dir="ltr" maxlength="'+L.phone+'" value="'+esc(b.phone)+'" aria-label="'+sv(`رقم الزر ${i+1}`,`Button ${i+1} number`)+'" placeholder="+9665…">':'<span></span>')
   +'<button type="button" class="ws-icon-button tpl-remove" data-drop="'+i+'" aria-label="'+sv(`حذف الزر ${i+1}`,`Remove button ${i+1}`)+'">'+icon('close')+'</button></div>').join('')
  +(m.buttons.length<L.buttons?'<button type="button" class="outline small" data-add-button>'+icon('plus')+sv('إضافة زر','Add button')+'</button>':'')+'</fieldset>';
 const drawer=openDrawer({title:existing?sv('تعديل مسودة القالب','Edit template draft'):sv('مسودة قالب جديدة','New template draft'),size:'full',submitLabel:sv('حفظ المسودة','Save draft'),
  body:'<div class="tpl-draft"><div class="tpl-draft-fields">'+fieldsMarkup()+'</div><section class="tpl-stage" aria-labelledby="tpl-d-stage"><h3 id="tpl-d-stage" class="tpl-col-title">'+sv('المعاينة','Preview')+'</h3><div class="tpl-phone"></div><ul class="tpl-problems" aria-label="'+sv('ما سترفضه Meta','What Meta would reject')+'"></ul></section></div>',
  onSubmit:async()=>{
   const errors=validateTemplate(model(),{},{structureOnly:true});
   if(errors.length) throw new Error(errors[0].text);
   const data={name:m.name,language:m.language,category:m.category,body:m.body,header:m.header,footer:m.footer,buttons:m.buttons.map(b=>({type:b.type,text:b.text,...(b.type==='URL'?{url:b.url}:{}),...(b.type==='PHONE_NUMBER'?{phone:b.phone}:{})}))};
   try{await send('/v2/workspace/template-drafts'+(existing?'/'+t.id:''),existing?'PUT':'POST',data)}catch(e){e.message=serviceError(e);throw e}
   toast(sv('حُفظت المسودة','Draft saved'));onSaved?.();
  }});
 const box=drawer.querySelector('.tpl-draft-fields'), phone=drawer.querySelector('.tpl-phone'), problems=drawer.querySelector('.tpl-problems');
 const paint=()=>{const x=model();phone.innerHTML=templatePreview(x,sampleValues(x));problems.innerHTML=validateTemplate(x,{},{structureOnly:true}).map(e=>'<li>'+esc(e.text)+'</li>').join('')};
 const repaint=focus=>{box.innerHTML=fieldsMarkup();enhanceWithin(box);paint();box.querySelector(focus)?.focus()};
 box.addEventListener('input',e=>{const d=e.target.dataset.d,b=e.target.dataset.b;if(d)m[d]=e.target.value;if(b){const [i,k]=b.split('.');m.buttons[+i][k]=e.target.value}paint()});
 box.addEventListener('change',e=>{const b=e.target.dataset.b;if(b?.endsWith('.type')){m.buttons[+b.split('.')[0]].type=e.target.value;repaint('[data-b="'+b+'"]')}else if(e.target.dataset.d){m[e.target.dataset.d]=e.target.value;paint()}});
 box.addEventListener('click',e=>{
  const ins=e.target.closest('[data-insert]'), drop=e.target.closest('[data-drop]');
  if(ins){const area=box.querySelector('[data-d=body]'), used=variablesIn(m.body);
   const token=ins.dataset.insert==='#'?'{{'+((used.format==='positional'?used.names.length:0)+1)+'}}':'{{'+ins.dataset.insert+'}}';
   const at=area.selectionStart??area.value.length;area.setRangeText(token,at,area.selectionEnd??at,'end');m.body=area.value;area.focus();paint();return}
  if(drop){m.buttons.splice(+drop.dataset.drop,1);repaint('[data-add-button]');return}
  if(e.target.closest('[data-add-button]')){m.buttons.push({type:'QUICK_REPLY',text:'',url:'',phone:''});repaint('[data-b="'+(m.buttons.length-1)+'.text"]')}
 });
 paint();
}

// Submitting a draft for Meta review needs one realistic example per variable (Meta's review reads them).
function openReview(item,connections){
 const m=item.model, named=variablesIn(m.body).format==='named';
 const vars=m.variables.filter(v=>v.section==='body'), header=m.variables.find(v=>v.section==='header'), url=m.variables.find(v=>v.section==='button');
 const input=(name,label)=>'<div class="field"><label for="tpl-r-'+name+'">'+label+'</label><input id="tpl-r-'+name+'" name="'+name+'" dir="auto" required maxlength="'+templateLimits.parameter+'" autocomplete="off"></div>';
 const drawer=openDrawer({title:sv('إرسال القالب لمراجعة Meta','Submit the template for Meta review'),subtitle:m.name,size:'lg',submitLabel:sv('إرسال للمراجعة','Submit for review'),
  body:'<div class="field"><label for="tpl-r-account">'+sv('حساب واتساب','WhatsApp account')+'</label><select id="tpl-r-account" name="account_id">'+connections.map(c=>'<option value="'+esc(c.account_id)+'">'+esc(c.label)+'</option>').join('')+'</select></div>'
   +'<p class="tpl-hint">'+sv('اكتب مثالًا واقعيًا لكل متغير. تقرأ Meta الأمثلة عند المراجعة، ولا تُرسل لأي عميل.','Write a realistic example for each variable. Meta reads the examples during review; no customer receives them.')+'</p>'
   +vars.map(v=>input('ex-'+v.index,variableLabel(v))).join('')+(header?input('header_example',variableLabel(header)):'')+(url?input('url_example',variableLabel(url)):'')
   +'<div class="tpl-phone"></div>',
  onSubmit:async d=>{
   const examples=named?Object.fromEntries(vars.map(v=>[v.index,d['ex-'+v.index]])):vars.map(v=>d['ex-'+v.index]);
   try{const out=await send('/v2/workspace/template-drafts/'+item.raw.id+'/submit','POST',{account_id:d.account_id,examples,header_example:d.header_example||'',url_example:d.url_example||''});
    toast(sv('أُرسل القالب للمراجعة · ','Submitted for review · ')+(templateStatusNames[out.status]||out.status))}
   catch(e){e.message=serviceError(e);throw e}
  }});
 const phone=drawer.querySelector('.tpl-phone');
 const paint=()=>{const f=new FormData(drawer.querySelector('form')),values={};
  vars.forEach(v=>values[v.key]=f.get('ex-'+v.index)||'');if(header)values[header.key]=f.get('header_example')||'';if(url)values[url.key]=f.get('url_example')||'';
  phone.innerHTML=templatePreview(m,values)};
 drawer.addEventListener('input',paint);paint();
}
