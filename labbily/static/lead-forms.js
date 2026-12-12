'use strict';
// P10-R R4: Lead Forms (Settings → Contacts → Lead forms). A list of forms and a five-step wizard whose step and
// draft are saved on the server after every step, so a form resumes where it stopped (?section=lead-forms&form=…).
// The public endpoint and its rules live in labbily/lead_forms.py; this file only builds and explains the config.

Object.assign(serviceErrors,{
 lead_form_name_exists:['يوجد نموذج بهذا الاسم. اختر اسمًا آخر.','A form with this name exists. Choose another name.'],
 lead_form_changed_reload:['تغير النموذج في نافذة أخرى. أعد تحميل الصفحة.','The form changed in another window. Reload the page.'],
 lead_form_origin_must_be_https_site:['أدخل مواقع https فقط، دون مسار.','Enter https sites only, without a path.'],
 lead_form_limit_reached:['وصلت إلى الحد الأقصى (50 نموذجًا).','You reached the limit of 50 forms.']
});

const lfSteps=[sv('الإعدادات','Settings'),sv('الربط','Integration'),sv('مطابقة الحقول','Field mapping'),sv('مطابقة الإجابات','Answer mapping'),sv('المراجعة والتفعيل','Review and activate')];
const lfStatus={draft:[sv('مسودة','Draft'),''],active:[sv('مفعّل','Active'),'success'],paused:[sv('متوقف','Paused'),'warning']};
const lfPolicies=[['fill_empty',sv('أكمل الحقول الفارغة فقط (موصى به)','Fill empty fields only (recommended)')],['skip',sv('لا تغيّر جهة الاتصال الموجودة','Leave existing contacts unchanged')],['overwrite',sv('استبدل القيم بالقيم الجديدة','Replace values with the new ones')]];
const lfProblems={
 phone_mapping_required:sv('اربط حقلًا بالهاتف؛ الهاتف يعرّف جهة الاتصال.','Map a field to Phone; the phone number identifies the contact.'),
 phone_must_be_required:sv('اجعل حقل الهاتف مطلوبًا.','Make the phone field required.'),
 target_mapped_twice:sv('حقلان مربوطان بالوجهة نفسها.','Two fields are mapped to the same target.'),
 unknown_target:sv('وجهة الحقل غير موجودة؛ ربما حُذف الحقل المخصص.','The target no longer exists; the custom field may have been deleted.'),
 invalid_field_key:sv('اسم الحقل يحوي رموزًا غير مسموحة.','The field name has characters that are not allowed.'),
 answers_need_stage_field:sv('مطابقة الإجابات تحتاج حقلًا مربوطًا بالمرحلة.','Answer mapping needs a field mapped to Stage.'),
 unknown_stage:sv('مرحلة غير موجودة في جهات الاتصال.','A stage that does not exist in contacts.'),
 default_required:sv('اختر مرحلة افتراضية للإجابات غير المعروفة.','Choose a default stage for unknown answers.'),
 stage_answers_required:sv('طابق إجابات حقل المرحلة مع مراحل جهات الاتصال.','Map the stage field answers to contact stages.'),
 origin_or_signed_only_required:sv('أضف موقعًا مسموحًا أو اقبل طلبات الخوادم الموقعة فقط.','Add an allowed site, or accept signed server requests only.'),
 sample_missing_required:sv('العينة المستلمة لا تحوي حقلًا مطلوبًا.','The received sample lacks a required field.'),
 sample_has_unmapped:sv('العينة تحوي حقلًا غير مربوط وأنت ترفض الحقول غير المربوطة.','The sample has an unmapped field and unmapped fields are rejected.')
};
const lfErrors={missing_phone:sv('لا يوجد رقم هاتف','No phone number'),invalid_phone:sv('رقم هاتف غير صالح','Invalid phone number'),invalid_email:sv('بريد غير صالح','Invalid email'),
 unknown_answer:sv('إجابة غير مطابقة','Unmapped answer'),unmapped_field:sv('حقل غير مربوط','Unmapped field'),invalid_number:sv('قيمة رقمية غير صالحة','Invalid number'),
 invalid_date:sv('تاريخ غير صالح','Invalid date'),missing_required_field:sv('حقل مطلوب ناقص','A required field is missing')};
const lfOutcomes={created:sv('جهة اتصال جديدة','New contact'),updated:sv('حُدّثت جهة الاتصال','Contact updated'),unchanged:sv('دون تغيير','Unchanged'),rejected:sv('مرفوض','Rejected')};
const lfHref=(id,step)=>{const u=new URL(settingsHref('lead-forms'),location.origin);if(id)u.searchParams.set('form',id);if(step)u.searchParams.set('step',step);return u.pathname+u.search};
const lfWhen=t=>t?new Date(t*1000).toLocaleString(LANG==='ar'?'ar':'en',{dateStyle:'medium',timeStyle:'short'}):sv('لم يصل شيء بعد','Nothing received yet');
const lfChip=(label,tone)=>'<span class="status'+(tone?' '+tone:'')+'">'+esc(label)+'</span>';
const lfKind=v=>Array.isArray(v)?'list':/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?'email':/^\+?[\d\s()\-٠-٩]{8,}$/.test(v)?'phone':/^\d{4}-\d{2}-\d{2}$/.test(v)?'date':/^-?\d+(\.\d+)?$/.test(v)?'number':'text';
const lfKinds={list:sv('عدة قيم','Several values'),email:sv('بريد','Email'),phone:sv('هاتف','Phone'),date:sv('تاريخ','Date'),number:sv('رقم','Number'),text:sv('نص','Text')};
const lfCode=(id,text)=>'<div class="lf-code"><textarea readonly dir="ltr" rows="'+Math.min(10,text.split('\n').length)+'" data-lf-snippet="'+id+'" aria-label="'+esc(id)+'">'+esc(text)+'</textarea><button type="button" class="outline small" data-lf-copy="'+id+'">'+sv('نسخ','Copy')+'</button></div>';

async function leadFormsSettings(panel){
 const params=new URLSearchParams(location.search);
 if(params.get('form'))return leadFormWizard(panel,params.get('form'),Number(params.get('step'))||0);
 const {forms}=await api('/v2/lead-forms');
 if(!panel.isConnected)return;
 panel.innerHTML='<div class="lf-page"><div class="lf-toolbar"><label class="field lf-search"><span class="sr-only">'+sv('ابحث في النماذج','Search forms')+'</span><input type="search" id="lf-search" placeholder="'+sv('ابحث في النماذج','Search forms')+'"></label>'
  +studioButton('lf-new',sv('إنشاء نموذج','Create form'),false,'plus')+'</div>'
  +'<p class="lf-lede">'+sv('استقبل العملاء المحتملين من نماذج موقعك أو من Zapier وMake. كل إرسال ينشئ جهة اتصال أو يحدّثها دون تكرار، ويبدأ مسارات «إنشاء جهة اتصال».','Receive leads from your website forms or from Zapier and Make. Each submission creates or updates a contact without duplicates and starts “Contact created” workflows.')+'</p>'
  +(forms.length?'<ul class="lf-list" role="list">'+forms.map(f=>{
   const [label,tone]=lfStatus[f.status];
   return '<li class="lf-item" data-name="'+esc(f.name.toLocaleLowerCase())+'"><div class="lf-item-main"><a class="lf-item-title" href="'+lfHref(f.id)+'">'+esc(f.name)+'</a>'
    +'<div class="lf-item-meta">'+lfChip(label,tone)+(f.last_error?lfChip(lfErrors[f.last_error]||f.last_error,'danger'):'')+'</div></div>'
    +'<dl class="lf-item-stats"><div><dt>'+sv('الإرسالات','Submissions')+'</dt><dd>'+f.submissions.toLocaleString('en-US')+'</dd></div><div><dt>'+sv('آخر استلام','Last received')+'</dt><dd>'+esc(lfWhen(f.last_received_at))+'</dd></div></dl>'
    +'<a class="button outline small" href="'+lfHref(f.id,f.status==='draft'?f.step:5)+'">'+(f.status==='draft'?sv('أكمل الإعداد','Continue setup'):sv('فتح','Open'))+'</a></li>'}).join('')+'</ul><p class="lf-none" role="status" hidden>'+sv('لا توجد نماذج بهذا الاسم.','No forms match this name.')+'</p>'
   :empty(sv('لا توجد نماذج بعد','No lead forms yet'),sv('أنشئ نموذجًا، ثم أرسل إليه عينة من موقعك لتطابق حقولها مع جهات الاتصال.','Create a form, send it a sample from your site, then map its fields to contacts.'),'contacts'))+'</div>';
 const search=panel.querySelector('#lf-search');
 search.oninput=()=>{const q=search.value.trim().toLocaleLowerCase();let shown=0;panel.querySelectorAll('.lf-item').forEach(li=>{li.hidden=!!q&&!li.dataset.name.includes(q);shown+=!li.hidden});const none=panel.querySelector('.lf-none');if(none)none.hidden=shown>0};
 panel.querySelector('#lf-new').onclick=()=>modal(sv('إنشاء نموذج','Create form'),field('name',sv('اسم النموذج','Form name')),async d=>{
  const r=await send('/v2/lead-forms','POST',{name:d.name});
  history.pushState(null,'',lfHref(r.id,1));   // modal() renders the new location after saving
 });
}

async function leadFormWizard(panel,id,wanted){
 const f=await api('/v2/lead-forms/'+encodeURIComponent(id));
 if(!panel.isConnected)return;
 const reached=f.status==='draft'?f.step:5,step=Math.min(Math.max(wanted||reached,1),Math.max(reached,1));
 const cfg=f.config,cat=f.catalogue,problems=f.problems||[];
 const go=n=>{history.pushState(null,'',lfHref(id,n));return renderDashboard(currentView)};
 const [statusLabel,statusTone]=lfStatus[f.status];
 const stageNames=s=>({new:sv('جديد','New'),interested:sv('مهتم','Interested'),payment:sv('بانتظار الدفع','Awaiting payment'),customer:sv('عميل','Customer'),uninterested:sv('غير مهتم','Not interested')})[s]||s;
 const targets=[['ignore',sv('تجاهل','Ignore')],['name',sv('الاسم','Name')],['phone',sv('الهاتف','Phone')],['email',sv('البريد','Email')],['stage',sv('المرحلة','Stage')],['tags',sv('الوسوم','Tags')],...cat.custom.map(c=>['field:'+c.id,c.name])];
 const opt=(v,l,cur)=>'<option value="'+esc(v)+'"'+(v===cur?' selected':'')+'>'+esc(l)+'</option>';
 const stepProblems=n=>problems.filter(p=>p.step===n);
 const problemList=list=>list.length?'<ul class="lf-problems" role="list">'+list.map(p=>'<li><span>'+esc(lfProblems[p.code]||p.code)+(p.field?' <bdi dir="ltr">'+esc(p.field)+'</bdi>':'')+(p.value?' <bdi dir="ltr">'+esc(p.value)+'</bdi>':'')+'</span></li>').join('')+'</ul>':'';
 let body='';
 if(step===1){
  const s=cfg.settings||{};
  body=field('name',sv('اسم النموذج','Form name'),'text',f.name)
   +'<fieldset class="lf-choice full"><legend>'+sv('إذا كانت جهة الاتصال موجودة','When the contact already exists')+'</legend>'+lfPolicies.map(([v,l])=>'<label><input type="radio" name="existing" value="'+v+'"'+((s.existing||'fill_empty')===v?' checked':'')+'> '+esc(l)+'</label>').join('')+'</fieldset>'
   +'<label class="field full">'+sv('المواقع المسموح لها بالإرسال (موقع في كل سطر)','Sites allowed to send (one per line)')+'<textarea name="origins" dir="ltr" rows="3" placeholder="https://www.example.com">'+esc((s.origins||[]).join('\n'))+'</textarea><small>'+sv('تحدد المتصفحات التي تستطيع الإرسال، وليست كلمة مرور. لطلبات الخوادم استخدم بيانات اعتماد الخادم في الخطوة التالية.','This limits which browsers can send; it is not a password. Server requests use the server credential in the next step.')+'</small></label>'
   +'<label class="field">'+sv('المصدر','Source')+'<input name="source" maxlength="60" value="'+esc(s.source||'')+'" placeholder="'+sv('مثل: صفحة العروض','e.g. Offers page')+'"></label>'
   +'<label class="field">'+sv('وسوم تضاف لكل عميل','Tags added to every lead')+'<input name="tags" maxlength="200" value="'+esc(s.tags||'')+'"></label>'
   +'<label class="lf-check full"><input type="checkbox" name="signed_only"'+(s.signed_only?' checked':'')+'> '+sv('اقبل طلبات الخوادم الموقعة فقط (لا نماذج متصفح)','Accept signed server requests only (no browser forms)')+'</label>'
   +alertBox({tone:'info',title:sv('المسارات','Workflows'),body:sv('كل جهة اتصال جديدة من هذا النموذج تبدأ مسارات «عند إنشاء جهة اتصال» بالمصدر lead_form، فتستطيع توزيعها أو تغيير مرحلتها أو وسمها.','Each new contact from this form starts “Contact created” workflows with source lead_form, so they can assign, stage or tag it.')})
   +problemList(stepProblems(1));
 }
 if(step===2){
  const fields=(cfg.fields||[]).map(x=>x.key).filter(k=>k);
  const names=fields.length?fields:['name','phone','email'];
  const html='<form action="'+f.url+'" method="post">\n'+names.map(n=>'  <input name="'+n+'"'+(n.includes('phone')||n.includes('mobile')?' type="tel" required':'')+(n.includes('mail')?' type="email"':'')+' placeholder="'+n+'">').join('\n')+'\n  <input name="_gotcha" tabindex="-1" autocomplete="off" hidden>\n  <button type="submit">Send</button>\n</form>';
  const js="const form = document.querySelector('#lead-form');\nform.addEventListener('submit', async event => {\n  event.preventDefault();\n  const response = await fetch('"+f.url+"', {\n    method: 'POST',\n    headers: {'Content-Type': 'application/json'},\n    body: JSON.stringify(Object.fromEntries(new FormData(form)))\n  });\n  form.dataset.state = response.ok ? 'sent' : 'failed';\n});";
  const sample=f.sample||{},keys=Object.keys(sample);
  const state=keys.length?['success',sv('وصلت عينة','Sample received'),lfWhen(f.sample_at)]:['',sv('بانتظار أول إرسال','Waiting for the first submission'),sv('أرسل النموذج مرة من موقعك أو من Zapier، ثم اضغط «تحقق مجددًا». العينة لا تنشئ جهة اتصال.','Submit the form once from your site or from Zapier, then choose “Check again”. A sample creates no contact.')];
  body='<div class="lf-url full"><label class="field">'+sv('رابط الاستقبال','Ingestion URL')+'<input id="lf-url" readonly dir="ltr" value="'+esc(f.url)+'"></label><div class="lf-row">'
    +'<button type="button" class="outline small" data-lf-copy="url">'+sv('نسخ الرابط','Copy URL')+'</button><button type="button" class="outline small" id="lf-rotate">'+sv('استبدال الرابط','Replace URL')+'</button></div></div>'
   +'<section class="lf-sample full" aria-live="polite"><header>'+lfChip(state[1],state[0])+'<small>'+esc(state[2])+'</small></header>'
    +(keys.length?'<table class="lf-table"><thead><tr><th>'+sv('الحقل','Field')+'</th><th>'+sv('النوع','Type')+'</th><th>'+sv('القيمة','Value')+'</th></tr></thead><tbody>'+keys.map(k=>'<tr><td><bdi dir="ltr">'+esc(k)+'</bdi></td><td>'+esc(lfKinds[lfKind(sample[k])])+'</td><td><bdi>'+esc([].concat(sample[k]).join(', ').slice(0,80))+'</bdi></td></tr>').join('')+'</tbody></table>':'')
    +'<div class="lf-row"><button type="button" class="outline small" id="lf-check">'+sv('تحقق مجددًا','Check again')+'</button>'+(keys.length?'<button type="button" class="outline small" id="lf-retest">'+sv('امسح العينة وأعد الاختبار','Clear sample and retest')+'</button>':'')+'</div></section>'
   +'<details class="lf-how full" open><summary>'+sv('نموذج HTML','HTML form')+'</summary>'+lfCode('html',html)+'</details>'
   +'<details class="lf-how full"><summary>'+sv('JavaScript ‏(fetch)','JavaScript (fetch)')+'</summary>'+lfCode('js',js)+'</details>'
   +'<details class="lf-how full"><summary>'+sv('Zapier وMake وخوادمك','Zapier, Make and your servers')+'</summary><ol class="lf-steps-text"><li>'+sv('أرسل POST إلى رابط الاستقبال بمحتوى JSON.','Send a POST to the ingestion URL with a JSON body.')+'</li><li>'
    +sv('أضف الترويسة Authorization: Bearer ثم بيانات اعتماد الخادم.','Add the header Authorization: Bearer followed by the server credential.')+'</li><li>'+sv('اختياري: Idempotency-Key بمعرف فريد لكل إرسال، فلا يتكرر العميل عند إعادة المحاولة.','Optional: an Idempotency-Key with a unique id per delivery, so retries never duplicate a lead.')+'</li></ol>'
    +'<div id="lf-secret-box"></div><p class="lf-row">'+lfChip(f.has_secret?sv('بيانات الاعتماد مفعّلة','Credential active'):sv('لا توجد بيانات اعتماد','No credential'),f.has_secret?'success':'')
    +'<button type="button" class="outline small" id="lf-secret">'+(f.has_secret?sv('إصدار بيانات جديدة','Issue a new credential'):sv('إصدار بيانات اعتماد','Issue credential'))+'</button>'+(f.has_secret?'<button type="button" class="outline small" id="lf-revoke">'+sv('إلغاء','Revoke')+'</button>':'')+'</p>'
    +'<p class="small-text">'+sv('إعلانات Meta للعملاء المحتملين تُربط من التكاملات ← بيانات Meta، وهي منفصلة عن نماذج الموقع.','Meta lead ads connect from Integrations → Meta data, separately from website forms.')+'</p></details>';
 }
 if(step===3){
  const sample=f.sample||{},configured=cfg.fields||[];
  const keys=[...new Set([...configured.map(x=>x.key),...Object.keys(sample)])];
  body='<p class="full lf-lede">'+sv('اختر أين يذهب كل حقل في ملف جهة الاتصال. الهاتف مطلوب لأنه يعرّف جهة الاتصال ويمنع التكرار.','Choose where each field goes on the contact. Phone is required because it identifies the contact and prevents duplicates.')+'</p>'
   +'<table class="lf-table lf-map full"><thead><tr><th>'+sv('الحقل الوارد','Incoming field')+'</th><th>'+sv('العينة','Sample')+'</th><th>'+sv('يذهب إلى','Goes to')+'</th><th>'+sv('مطلوب','Required')+'</th></tr></thead><tbody>'
   +keys.map((k,i)=>{const c=configured.find(x=>x.key===k)||{target:'ignore',required:false};
    return '<tr data-key="'+esc(k)+'"><th scope="row"><bdi dir="ltr">'+esc(k)+'</bdi></th><td>'+(k in sample?esc(lfKinds[lfKind(sample[k])]):'—')+'</td>'
     +'<td><select name="target-'+i+'" aria-label="'+sv('وجهة ','Target for ')+esc(k)+'">'+targets.map(([v,l])=>opt(v,l,c.target)).join('')+'</select></td>'
     +'<td><input type="checkbox" name="required-'+i+'" aria-label="'+sv('مطلوب: ','Required: ')+esc(k)+'"'+(c.required?' checked':'')+'></td></tr>'}).join('')
   +'</tbody></table><div class="lf-row full"><label class="field lf-add">'+sv('أضف حقلًا باسمه','Add a field by name')+'<input id="lf-add-key" dir="ltr" maxlength="64" pattern="[A-Za-z0-9_.\\-\\[\\] ]{1,64}"></label><button type="button" class="outline small" id="lf-add">'+icon('plus')+sv('إضافة','Add')+'</button></div>'
   +'<label class="field">'+sv('الحقول غير المربوطة','Unmapped fields')+'<select name="unmapped">'+opt('ignore',sv('تجاهلها','Ignore them'),cfg.unmapped||'ignore')+opt('reject',sv('ارفض الإرسال','Reject the submission'),cfg.unmapped)+'</select></label>'
   +problemList(stepProblems(3));
 }
 if(step===4){
  const stageField=(cfg.fields||[]).find(x=>x.target==='stage');
  if(!stageField)body='<div class="full">'+empty(sv('لا توجد إجابات للمطابقة','No answers to map'),sv('اربط حقلًا بالمرحلة في الخطوة السابقة لتطابق خياراته مع مراحل جهات الاتصال، أو تابع.','Map a field to Stage in the previous step to match its options to contact stages, or continue.'),'flow')+'</div>';
  else{
   const a=(cfg.answers||[]).find(x=>x.key===stageField.key)||{values:{},unknown:'default',default:'new'};
   const seen=[...new Set([...Object.keys(a.values),...[].concat((f.sample||{})[stageField.key]||[]).filter(Boolean)])];
   const stages=cat.stages.map(s=>[s,stageNames(s)]);
   body='<p class="full lf-lede">'+sv('طابق كل إجابة في الحقل ','Match each answer in the field ')+'<bdi dir="ltr">'+esc(stageField.key)+'</bdi>'+sv(' مع مرحلة.',' to a stage.')+'</p>'
    +'<table class="lf-table lf-answers full"><thead><tr><th>'+sv('الإجابة الواردة','Incoming answer')+'</th><th>'+sv('المرحلة','Stage')+'</th><th><span class="sr-only">'+sv('إزالة','Remove')+'</span></th></tr></thead><tbody>'
    +seen.map((v,i)=>'<tr><td><input name="answer-'+i+'" value="'+esc(v)+'" aria-label="'+sv('الإجابة','Answer')+'"></td><td><select name="stage-'+i+'" aria-label="'+sv('المرحلة لـ ','Stage for ')+esc(v)+'">'+opt('',sv('اختر','Choose'),'')+stages.map(([s,l])=>opt(s,l,a.values[v]||'')).join('')+'</select></td><td><button type="button" class="outline small" data-lf-drop aria-label="'+sv('إزالة ','Remove ')+esc(v)+'">'+icon('close')+'</button></td></tr>').join('')
    +'</tbody></table><div class="lf-row full"><button type="button" class="outline small" id="lf-add-answer">'+icon('plus')+sv('إضافة إجابة','Add answer')+'</button></div>'
    +'<label class="field">'+sv('إجابة غير معروفة','Unknown answer')+'<select name="unknown">'+opt('default',sv('استخدم المرحلة الافتراضية','Use the default stage'),a.unknown)+opt('keep',sv('احتفظ بها إن كانت مرحلة','Keep it if it is a stage'),a.unknown)+opt('reject',sv('ارفض الإرسال','Reject the submission'),a.unknown)+'</select></label>'
    +'<label class="field">'+sv('المرحلة الافتراضية','Default stage')+'<select name="default">'+opt('',sv('بلا','None'),a.default)+stages.map(([s,l])=>opt(s,l,a.default)).join('')+'</select></label>'
    +problemList(stepProblems(4));
  }
 }
 if(step===5){
  const p=f.preview||{};
  const row=(k,v)=>v?'<div><dt>'+k+'</dt><dd><bdi>'+esc(v)+'</bdi></dd></div>':'';
  body=(problems.length?alertBox({tone:'warning',title:sv('أكمل هذه النقاط قبل التفعيل','Fix these before activating')})+problemList(problems)
     :alertBox({tone:'success',title:sv('الإعداد مكتمل','Setup is complete'),body:sv('بعد التفعيل ينشئ كل إرسال جهة اتصال أو يحدّثها ويبدأ المسارات. يمكنك الإيقاف في أي وقت.','Once active, every submission creates or updates a contact and starts workflows. You can pause at any time.')}))
   +'<section class="lf-review full"><h3>'+sv('معاينة العينة بعد التحويل','The sample after mapping')+'</h3>'
   +(p.contact?'<dl class="lf-preview">'+row(sv('الاسم','Name'),p.contact.name)+row(sv('الهاتف','Phone'),p.contact.phone)+row(sv('البريد','Email'),p.contact.email)+row(sv('المرحلة','Stage'),p.contact.stage&&stageNames(p.contact.stage))+row(sv('الوسوم','Tags'),p.contact.tags)
       +Object.entries(p.contact.custom||{}).map(([k,v])=>row(esc(cat.custom.find(c=>c.id===k)?.name||k),v)).join('')+'</dl>'
     :'<p>'+(p.error?lfChip(lfErrors[p.error]||p.error,'danger'):sv('لا توجد عينة بعد. أرسل واحدة من خطوة الربط.','No sample yet. Send one from the Integration step.'))+'</p>')
   +'</section>'
   +'<dl class="lf-preview full">'+row(sv('رابط الاستقبال','Ingestion URL'),f.url)+row(sv('جهة الاتصال الموجودة','Existing contact'),lfPolicies.find(x=>x[0]===(cfg.settings?.existing||'fill_empty'))[1])+row(sv('الحالة','Status'),statusLabel)+row(sv('الإصدار المفعّل','Active version'),f.version?String(f.version):'')+'</dl>'
   +(f.submissions_recent?.length?'<section class="lf-review full"><h3>'+sv('آخر الإرسالات','Latest submissions')+'</h3><table class="lf-table"><thead><tr><th>'+sv('الوقت','Time')+'</th><th>'+sv('النتيجة','Outcome')+'</th><th>'+sv('جهة الاتصال','Contact')+'</th></tr></thead><tbody>'
     +f.submissions_recent.map(s=>'<tr><td>'+esc(lfWhen(s.created_at))+'</td><td>'+lfChip(lfOutcomes[s.outcome],s.outcome==='rejected'?'danger':s.outcome==='created'?'success':'')+(s.error?' <small>'+esc(lfErrors[s.error]||s.error)+'</small>':'')+'</td><td>'+(s.name?'<bdi>'+esc(s.name)+'</bdi>':'—')+'</td></tr>').join('')+'</tbody></table></section>':'');
 }
 const nav='<ol class="lf-stepper" aria-label="'+sv('خطوات الإعداد','Setup steps')+'">'+lfSteps.map((t,i)=>{const n=i+1,cur=n===step,open=n<=Math.max(reached,1),bad=stepProblems(n).length&&n<5;
   return '<li'+(cur?' aria-current="step"':'')+(bad?' data-review="true"':'')+' data-state="'+(cur?'current':n<reached||f.status!=='draft'?'done':'todo')+'">'+(open&&!cur?'<a class="lf-step" href="'+lfHref(id,n)+'">':'<span class="lf-step">')+'<b class="lf-num">'+n+'</b><span class="lf-text"><span class="lf-label">'+esc(t)+'</span>'+(bad?'<span class="lf-review">'+icon('notifications')+'<span>'+sv('تحتاج مراجعة','Needs review')+'</span></span>':'')+'</span>'+(open&&!cur?'</a>':'</span>')+'</li>'}).join('')+'</ol>';
 panel.innerHTML='<div class="lf-page"><nav class="lf-back" aria-label="'+sv('النماذج','Forms')+'"><a href="'+lfHref()+'">'+sv('كل النماذج','All forms')+'</a></nav>'
  +'<header class="lf-head"><h2>'+esc(f.name)+'</h2>'+lfChip(statusLabel,statusTone)+'</header>'+nav
  +'<form class="lf-form" id="lf-form" novalidate>'+errorBox+'<h3 class="full lf-step-title">'+esc(lfSteps[step-1])+'</h3>'+body
  +'<div class="lf-foot full">'+(step>1?'<a class="button outline" href="'+lfHref(id,step-1)+'">'+sv('السابق','Back')+'</a>':'<span></span>')
  +(step<5?'<button type="submit">'+sv('حفظ ومتابعة','Save and continue')+'</button>'
   :'<div class="lf-row">'+(f.status==='active'?'<button type="button" class="outline" id="lf-pause">'+sv('إيقاف النموذج','Pause form')+'</button>':'')
    +'<button type="button" id="lf-activate"'+(problems.length?' disabled aria-disabled="true"':'')+'>'+(f.status==='active'?sv('تفعيل التعديلات','Activate changes'):sv('تفعيل النموذج','Activate form'))+'</button></div>')+'</div></form>'
  +(step===5?'<div class="lf-danger"><button type="button" class="outline small danger" id="lf-delete">'+sv('حذف النموذج','Delete form')+'</button></div>':'')+'</div>';
 const form=panel.querySelector('#lf-form');
 const copy=async b=>{const t=b.dataset.lfCopy==='url'?panel.querySelector('#lf-url'):panel.querySelector('[data-lf-snippet="'+b.dataset.lfCopy+'"]');try{await navigator.clipboard.writeText(t.value);toast(sv('تم النسخ','Copied'))}catch{t.select()}};
 panel.querySelectorAll('[data-lf-copy]').forEach(b=>b.onclick=()=>copy(b));
 const collect=()=>{
  const c=structuredClone(cfg);c.settings??={};c.fields??=[];c.answers??=[];
  const d=new FormData(form);
  if(step===1)Object.assign(c.settings,{existing:d.get('existing')||'fill_empty',origins:String(d.get('origins')||'').split(/\s+/).filter(Boolean),source:d.get('source')||'',tags:d.get('tags')||'',signed_only:d.get('signed_only')==='on'});
  if(step===3){c.fields=[...form.querySelectorAll('.lf-map tbody tr')].map((tr,i)=>({key:tr.dataset.key,target:d.get('target-'+i),required:d.get('required-'+i)==='on'})).filter(x=>x.target!=='ignore'||x.required);c.unmapped=d.get('unmapped')}
  if(step===4){const sf=c.fields.find(x=>x.target==='stage');if(sf){const values={};form.querySelectorAll('.lf-answers tbody tr').forEach(tr=>{const v=tr.querySelector('input').value.trim(),s=tr.querySelector('select').value;if(v&&s)values[v]=s});
   c.answers=[{key:sf.key,values,unknown:d.get('unknown')||'default',default:d.get('default')||''}]}else c.answers=[]}
  return c;
 };
 const save=async next=>{await send('/v2/lead-forms/'+encodeURIComponent(id),'PUT',{name:step===1?String(new FormData(form).get('name')||f.name).trim():f.name,step:Math.max(next,f.status==='draft'?f.step:1),config:collect(),revision:f.revision})};
 bindForm(form,async()=>{await save(Math.min(step+1,5));await go(step+1)});
 const act=(sel,fn)=>{const b=panel.querySelector(sel);if(b)b.onclick=studioActions(panel,fn)};
 act('#lf-check',()=>renderDashboard(currentView));
 act('#lf-retest',async()=>{await api('/v2/lead-forms/'+encodeURIComponent(id)+'/sample',{method:'DELETE',body:'{}'});await renderDashboard(currentView)});
 act('#lf-rotate',async()=>{if(!await confirmDialog({title:sv('استبدال رابط الاستقبال؟','Replace the ingestion URL?'),body:sv('يتوقف الرابط الحالي فورًا. حدّث نماذجك وZapier بالرابط الجديد.','The current URL stops working at once. Update your forms and Zapier with the new URL.'),confirm:sv('استبدال الرابط','Replace URL'),danger:true}))return;
  await send('/v2/lead-forms/'+encodeURIComponent(id)+'/rotate','POST',{});toast(sv('أُصدر رابط جديد','A new URL was issued'));await renderDashboard(currentView)});
 act('#lf-secret',async()=>{
  // Shown once, here only: the server keeps it sealed and never returns it again.
  const r=await send('/v2/lead-forms/'+encodeURIComponent(id)+'/secret','POST',{});f.revision++;
  const box=panel.querySelector('#lf-secret-box');
  box.innerHTML=alertBox({tone:'warning',title:sv('انسخ بيانات الاعتماد الآن','Copy the credential now'),body:sv('لن تظهر مرة أخرى. أي بيانات سابقة توقفت.','It will not be shown again. Any previous credential has stopped working.')})+lfCode('secret',r.secret);
  box.querySelector('[data-lf-copy]').onclick=e=>copy(e.currentTarget);box.querySelector('textarea').focus()});
 act('#lf-revoke',async()=>{if(!await confirmDialog({title:sv('إلغاء بيانات الاعتماد؟','Revoke the credential?'),body:sv('تتوقف طلبات Zapier وMake والخوادم حتى تصدر بيانات جديدة.','Zapier, Make and server requests stop until you issue a new credential.'),confirm:sv('إلغاء','Revoke'),danger:true}))return;
  await api('/v2/lead-forms/'+encodeURIComponent(id)+'/secret',{method:'DELETE',body:'{}'});await renderDashboard(currentView)});
 act('#lf-add',async()=>{const k=panel.querySelector('#lf-add-key').value.trim();if(!/^[A-Za-z0-9_.\-\[\] ]{1,64}$/.test(k)||(cfg.fields||[]).some(x=>x.key===k)){toast(sv('اكتب اسم حقل جديدًا بأحرف لاتينية وأرقام.','Enter a new field name using Latin letters and digits.'));return}
  const c=collect();c.fields.push({key:k,target:'ignore',required:true});await send('/v2/lead-forms/'+encodeURIComponent(id),'PUT',{name:f.name,step:f.step,config:c,revision:f.revision});await renderDashboard(currentView)});
 act('#lf-add-answer',async()=>{const body=form.querySelector('.lf-answers tbody'),i=body.rows.length,tpl=body.rows[0]?.cloneNode(true);
  if(!tpl){const c=collect();c.answers=[{key:(cfg.fields||[]).find(x=>x.target==='stage').key,values:{},unknown:'default',default:'new'}];await send('/v2/lead-forms/'+encodeURIComponent(id),'PUT',{name:f.name,step:f.step,config:c,revision:f.revision});return renderDashboard(currentView)}
  tpl.querySelector('input').value='';tpl.querySelector('input').name='answer-'+i;tpl.querySelector('select').name='stage-'+i;tpl.querySelector('select').value='';body.append(tpl);tpl.querySelector('input').focus()});
 form.addEventListener('click',e=>{const b=e.target.closest('[data-lf-drop]');if(b){const tr=b.closest('tr'),next=tr.nextElementSibling||tr.previousElementSibling;tr.remove();(next?.querySelector('input')||panel.querySelector('#lf-add-answer'))?.focus()}});
 act('#lf-activate',async()=>{await send('/v2/lead-forms/'+encodeURIComponent(id)+'/activate','POST',{revision:f.revision});toast(sv('النموذج مفعّل','Form activated'),'success');await renderDashboard(currentView)});
 act('#lf-pause',async()=>{await send('/v2/lead-forms/'+encodeURIComponent(id)+'/pause','POST',{revision:f.revision});toast(sv('أوقف النموذج','Form paused'));await renderDashboard(currentView)});
 act('#lf-delete',async()=>{if(!await confirmDialog({title:sv('حذف النموذج؟','Delete this form?'),body:sv('يتوقف الرابط ويُحذف سجل الإرسالات. تبقى جهات الاتصال التي أنشأها.','The URL stops and the submission log is deleted. Contacts it created stay.'),confirm:sv('حذف النموذج','Delete form'),danger:true}))return;
  await api('/v2/lead-forms/'+encodeURIComponent(id),{method:'DELETE',body:'{}'});history.pushState(null,'',lfHref());await renderDashboard(currentView)});
}
