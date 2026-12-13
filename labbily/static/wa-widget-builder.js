'use strict';
// P9-R7: WhatsApp website widget builder (Settings → WhatsApp manager → Website WhatsApp button).
// P10-R R6: the builder is its own page (…&section=wa-widget&widget=<id|new>) with grouped settings and a sticky preview.
// The live preview renders through LabbilyWaWidget.render() from wa-widget.js, the same code the customer's site runs.

const waIcons=[['whatsapp',sv('واتساب','WhatsApp')],['sales',sv('المبيعات','Sales')],['support',sv('الدعم','Support')],['chat',sv('محادثة','Chat')]];
const waStatNames={impression:sv('ظهور','Impressions'),open:sv('فتح النافذة','Opens'),click:sv('اختيار زر','Button choices'),phone:sv('أرقام مكتملة','Phone numbers'),redirect:sv('تحويل إلى واتساب','Sent to WhatsApp'),contact:sv('جهات اتصال جديدة','New contacts')};
const waDefaultConfig=()=>({
 buttons:[{id:'sales',label:{ar:'المبيعات',en:'Sales'},number:'',account_id:'',icon:'whatsapp',message:{ar:'مرحبًا، أود الاستفسار عن {{page_link}}',en:'Hello, I have a question about {{page_link}}'}}],
 appearance:{color:'#25d366',position:'end',size:'md',shape:'circle',offset_x:20,offset_y:20,theme:'light'},
 behaviour:{language:'auto',languages:['ar','en'],auto_open_seconds:0,show_on_mobile:true,phone:'required'},
 texts:{ar:{},en:{}}
});
const waHref=id=>'/app/settings?section=wa-widget&lang='+encodeURIComponent(LANG)+(id?'&widget='+encodeURIComponent(id):'');
const waSnippet=w=>'<script src="'+location.origin+'/static/wa-widget.js" data-labbily-wa-widget="'+w.public_key+'" async></script>';
const waOpt=(value,label,current)=>'<option value="'+esc(value)+'"'+(String(value)===String(current)?' selected':'')+'>'+esc(label)+'</option>';
const waGet=(obj,path)=>path.split('.').reduce((o,k)=>o?.[k],obj);
function waSet(obj,path,value){const keys=path.split('.'),last=keys.pop();let o=obj;for(const k of keys)o=o[k]??=({});o[last]=value}

async function waWidgetSettings(panel){
 const data=await api('/v2/wa-widgets');
 const target=new URLSearchParams(location.search).get('widget');
 if(target){
  const widget=data.widgets.find(w=>w.id===target);
  if(widget||target==='new')return waWidgetBuilder(panel,widget||null,data.channels);
  panel.innerHTML=alertBox({tone:'warning',title:sv('هذا الزر غير موجود','This button does not exist'),body:sv('ربما حُذف. ارجع إلى القائمة.','It may have been deleted. Go back to the list.')})+'<p><a href="'+waHref()+'">'+sv('كل أزرار واتساب','All WhatsApp buttons')+'</a></p>';
  return;
 }
 const total=(w,k)=>w.stats?.[k]||0;
 panel.innerHTML=alertBox({tone:'info',title:sv('زر واتساب للموقع','Website WhatsApp button'),body:sv('زر عائم يفتح واتساب بعد أن يترك الزائر رقمه بموافقته. يُضاف الرقم إلى جهات الاتصال دون تكرار. التحويل إلى واتساب لا يعني أن الرسالة أُرسلت. هذا مستقل عن «دردشة الموقع».','A floating button that opens WhatsApp after the visitor leaves their number with consent. The number is added to contacts without duplicates. Being sent to WhatsApp does not mean a message was sent. This is separate from website chat.')})
  +'<div class="actions"><a class="button" id="new-wa-widget" href="'+waHref('new')+'">'+icon('plus')+' '+sv('إنشاء زر واتساب','Create WhatsApp button')+'</a></div>'
  +(data.widgets.length?'<div class="wa-widget-list">'+data.widgets.map(w=>uiCard(
    '<header class="wa-widget-head"><div><h2>'+esc(w.label)+'</h2><p dir="ltr">'+w.origins.map(esc).join(', ')+'</p></div><span class="wa-status '+(w.active?'ok':'muted')+'">'+(w.active?sv('مفعّل','Active'):sv('متوقف','Paused'))+'</span></header>'
    +'<dl class="wa-widget-stats">'+['impression','open','phone','redirect','contact'].map(k=>'<div><dt>'+esc(waStatNames[k])+'</dt><dd>'+total(w,k).toLocaleString('en-US')+'</dd></div>').join('')+'</dl>'
    +'<p class="wa-note">'+sv('آخر 30 يومًا · ','Last 30 days · ')+w.config.buttons.length+' '+sv('زر','button(s)')+'</p>'
    +'<label class="field full"><span>'+sv('رمز التثبيت','Install snippet')+'</span><textarea readonly dir="ltr" rows="2" data-snippet="'+esc(w.id)+'">'+esc(waSnippet(w))+'</textarea></label>'
    +'<div class="actions"><a class="button" data-wa-edit="'+esc(w.id)+'" href="'+waHref(w.id)+'">'+sv('تعديل','Edit')+'</a><button type="button" class="light" data-wa-copy="'+esc(w.id)+'">'+sv('نسخ الرمز','Copy snippet')+'</button><button type="button" class="light" data-wa-stats="'+esc(w.id)+'">'+sv('التحليلات','Analytics')+'</button><button type="button" class="light danger-outline" data-wa-delete="'+esc(w.id)+'">'+sv('حذف','Delete')+'</button></div>')).join('')+'</div>'
   :empty(sv('لا يوجد زر واتساب بعد','No WhatsApp button yet'),sv('أنشئ زرًا، اختر وجهته ومظهره، ثم انسخ رمز التثبيت إلى موقعك.','Create a button, choose its destination and look, then copy the install snippet to your site.')));
 const refresh=()=>waWidgetSettings(panel);
 panel.querySelectorAll('[data-wa-stats]').forEach(b=>b.onclick=()=>waWidgetStats(data.widgets.find(w=>w.id===b.dataset.waStats)));
 panel.querySelectorAll('[data-wa-copy]').forEach(b=>b.onclick=async()=>{const t=panel.querySelector('[data-snippet="'+b.dataset.waCopy+'"]');try{await navigator.clipboard.writeText(t.value);toast(sv('نُسخ الرمز','Snippet copied'))}catch{t.select()}});
 panel.querySelectorAll('[data-wa-delete]').forEach(b=>b.onclick=async()=>{
  const w=data.widgets.find(x=>x.id===b.dataset.waDelete);
  if(!await confirmDialog({title:sv('حذف «','Delete “')+w.label+sv('»؟','”?'),body:sv('سيتوقف الزر على موقعك فورًا وتُحذف إحصاءاته. تبقى جهات الاتصال التي أنشأها.','The button stops working on your site at once and its analytics are deleted. Contacts it created are kept.'),confirm:sv('حذف','Delete'),danger:true}))return;
  try{await send('/v2/wa-widgets/'+w.id,'DELETE',{});toast(sv('حُذف الزر','Button deleted'));refresh()}catch(e){toast(serviceError(e))}
 });
}

function waButtonCard(b,i,count,channels){
 const lang=(l,label)=>'<div class="wa-lang-pair"><label class="field">'+label+' · العربية<input dir="rtl" maxlength="40" data-b="'+i+'" data-k="label.ar" value="'+esc(b.label?.ar||'')+'"></label><label class="field">'+label+' · English<input dir="ltr" maxlength="40" data-b="'+i+'" data-k="label.en" value="'+esc(b.label?.en||'')+'"></label></div>';
 const msg=l=>'<label class="field full">'+(l==='ar'?sv('الرسالة الافتتاحية · العربية','Opening message · Arabic'):sv('الرسالة الافتتاحية · English','Opening message · English'))+'<textarea rows="2" maxlength="500" dir="'+(l==='ar'?'rtl':'ltr')+'" data-b="'+i+'" data-k="message.'+l+'">'+esc(b.message?.[l]||'')+'</textarea></label><button type="button" class="light wa-insert" data-insert="'+i+'" data-lang="'+l+'">'+sv('إدراج رابط الصفحة','Insert page link')+' <code dir="ltr">{{page_link}}</code></button>';
 return '<fieldset class="wa-button-card" data-index="'+i+'"><legend>'+sv('زر ','Button ')+(i+1)+'</legend>'
  +'<div class="wa-card-tools">'+(i>0?'<button type="button" class="ws-icon-button light" data-move="'+i+'" data-dir="-1" aria-label="'+sv('تحريك للأعلى','Move up')+'">'+icon('arrow-up')+'</button>':'')+(i<count-1?'<button type="button" class="ws-icon-button light" data-move="'+i+'" data-dir="1" aria-label="'+sv('تحريك للأسفل','Move down')+'">'+icon('arrow-down')+'</button>':'')+(count>1?'<button type="button" class="ws-icon-button light" data-remove-button="'+i+'" aria-label="'+sv('حذف الزر','Remove button')+'">'+icon('close')+'</button>':'')+'</div>'
  +lang('label',sv('اسم الزر','Button name'))
  +'<div class="wa-lang-pair"><label class="field">'+sv('الوجهة','Destination')+'<select data-b="'+i+'" data-k="account_id" data-placeholder="'+esc(sv('رقم واتساب مباشر','Direct WhatsApp number'))+'">'+waOpt('',sv('رقم واتساب مباشر','Direct WhatsApp number'),b.account_id)+channels.map(c=>'<option value="'+esc(c.id)+'" data-channel="whatsapp"'+(c.id===b.account_id?' selected':'')+'>'+esc(c.label)+'</option>').join('')+'</select></label>'
  +'<label class="field">'+(b.account_id?sv('رقم هذه القناة (E.164)','This channel\'s number (E.164)'):sv('رقم واتساب (E.164)','WhatsApp number (E.164)'))+'<input type="tel" dir="ltr" required maxlength="24" placeholder="+966 50 123 4567" data-b="'+i+'" data-k="number" value="'+esc(b.number||'')+'"></label></div>'
  +'<label class="field">'+sv('الأيقونة','Icon')+'<select data-b="'+i+'" data-k="icon">'+waIcons.map(([v,l])=>'<option value="'+v+'" data-icon="'+({whatsapp:'chat',sales:'catalog',support:'customer-support',chat:'messages'})[v]+'"'+(v===b.icon?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'
  +msg('ar')+msg('en')+'</fieldset>';
}

function waWidgetBuilder(panel,widget,channels){
 const state=widget?structuredClone(widget.config):waDefaultConfig();
 state.texts||={};state.texts.ar||={};state.texts.en||={};
 const ap=state.appearance,bh=state.behaviour;
 bh.phone||='required';                  // saved before R6: the number was always required
 const textField=(l,k,label,max,area)=>'<label class="field'+(area?' full':'')+'">'+label+(area?'<textarea rows="2"':'<input')+' maxlength="'+max+'" dir="'+(l==='ar'?'rtl':'ltr')+'" data-path="texts.'+l+'.'+k+'" placeholder="'+esc(waTextDefault(l,k))+'"'+(area?'>'+esc(state.texts[l][k]||'')+'</textarea>':' value="'+esc(state.texts[l][k]||'')+'">')+'</label>';
 const texts=l=>'<fieldset class="wa-texts" data-texts="'+l+'"><legend>'+(l==='ar'?'العربية':'English')+'</legend><div class="wa-lang-pair">'+textField(l,'title',sv('العنوان','Title'),60)+textField(l,'subtitle',sv('الوصف','Subtitle'),140)+textField(l,'cta',sv('نص الزر العائم','Floating button text'),40)+textField(l,'submit',sv('زر المتابعة','Continue button'),40)+'</div>'+textField(l,'phone_label',sv('عنوان حقل الهاتف','Phone field label'),60)+textField(l,'consent',sv('نص الموافقة','Consent text'),300,true)+'</fieldset>';
 const body='<div class="wa-builder"><div class="wa-builder-form">'
  +'<section class="task-section" id="wa-basics" aria-labelledby="wa-basics-title"><h3 id="wa-basics-title">'+sv('الأساسيات','Basics')+'</h3>'
   +'<label class="field">'+sv('اسم الزر داخليًا','Internal name')+'<input name="label" required maxlength="80" value="'+esc(widget?.label||'')+'" placeholder="'+esc(sv('موقع المتجر','Store website'))+'"></label>'
   +'<label class="field full">'+sv('النطاقات المسموح بها (سطر لكل نطاق https)','Allowed sites (one https origin per line)')+'<textarea name="origins" dir="ltr" required rows="2" maxlength="1000" placeholder="https://www.example.com">'+esc((widget?.origins||[]).join('\n'))+'</textarea></label>'
   +'<label class="chip-check"><input type="checkbox" name="active"'+(widget?.active===false?'':' checked')+'><span>'+sv('مفعّل على الموقع','Active on the site')+'</span></label></section>'
  +'<section class="task-section" id="wa-buttons" aria-labelledby="wa-buttons-title"><h3 id="wa-buttons-title">'+sv('الأزرار والوجهات','Buttons and destinations')+'</h3><p class="wa-note">'+sv('حتى 5 أزرار. مع زر واحد ينتقل الزائر مباشرة إلى إدخال رقمه.','Up to 5 buttons. With one button the visitor goes straight to entering their number.')+'</p><div data-buttons></div><button type="button" class="light" data-add-button>'+icon('plus')+' '+sv('إضافة زر','Add button')+'</button></section>'
  +'<section class="task-section" id="wa-appearance" aria-labelledby="wa-appearance-title"><h3 id="wa-appearance-title">'+sv('المظهر','Appearance')+'</h3><div class="wa-lang-pair">'
   +'<label class="field">'+sv('اللون','Colour')+'<input type="color" data-path="appearance.color" value="'+esc(ap.color)+'"></label>'
   +'<label class="field">'+sv('الموضع','Position')+'<select data-path="appearance.position">'+waOpt('end',sv('نهاية الصفحة','End side'),ap.position)+waOpt('start',sv('بداية الصفحة','Start side'),ap.position)+'</select></label>'
   +'<label class="field">'+sv('الحجم','Size')+'<select data-path="appearance.size">'+waOpt('sm',sv('صغير','Small'),ap.size)+waOpt('md',sv('متوسط','Medium'),ap.size)+waOpt('lg',sv('كبير','Large'),ap.size)+'</select></label>'
   +'<label class="field">'+sv('الشكل','Shape')+'<select data-path="appearance.shape">'+waOpt('circle',sv('دائري (أيقونة)','Circle (icon)'),ap.shape)+waOpt('pill',sv('مستطيل مع نص','Pill with text'),ap.shape)+'</select></label>'
   +'<label class="field">'+sv('سمة النافذة','Window theme')+'<select data-path="appearance.theme">'+waOpt('light',sv('فاتحة','Light'),ap.theme)+waOpt('dark',sv('داكنة','Dark'),ap.theme)+'</select></label>'
   +'<label class="field">'+sv('المسافة الجانبية (px)','Side offset (px)')+'<input type="number" min="0" max="120" step="1" data-path="appearance.offset_x" data-num value="'+ap.offset_x+'"></label>'
   +'<label class="field">'+sv('المسافة السفلية (px)','Bottom offset (px)')+'<input type="number" min="0" max="200" step="1" data-path="appearance.offset_y" data-num value="'+ap.offset_y+'"></label></div></section>'
  +'<section class="task-section" id="wa-behaviour" aria-labelledby="wa-behaviour-title"><h3 id="wa-behaviour-title">'+sv('السلوك واللغات','Behaviour and languages')+'</h3><div class="wa-lang-pair">'
   +'<label class="field">'+sv('لغة النافذة','Window language')+'<select data-path="behaviour.language">'+waOpt('auto',sv('حسب لغة الموقع','Match the website'),bh.language)+waOpt('ar','العربية',bh.language)+waOpt('en','English',bh.language)+'</select></label>'
   +'<label class="field">'+sv('فتح تلقائي بعد (ثوانٍ، 0 = لا)','Auto-open after (seconds, 0 = off)')+'<input type="number" min="0" max="120" step="1" data-path="behaviour.auto_open_seconds" data-num value="'+bh.auto_open_seconds+'"></label>'
   +'<label class="field">'+sv('حقل رقم الزائر','Visitor number field')+'<select data-path="behaviour.phone">'+waOpt('required',sv('إلزامي','Required'),bh.phone)+waOpt('optional',sv('اختياري','Optional'),bh.phone)+waOpt('off',sv('بدون رقم','Off'),bh.phone)+'</select></label></div>'
   +'<div class="wa-row"><label class="chip-check"><input type="checkbox" data-lang-enabled="ar"'+(bh.languages.includes('ar')?' checked':'')+'><span>العربية</span></label><label class="chip-check"><input type="checkbox" data-lang-enabled="en"'+(bh.languages.includes('en')?' checked':'')+'><span>English</span></label><label class="chip-check"><input type="checkbox" data-path="behaviour.show_on_mobile" data-bool'+(bh.show_on_mobile?' checked':'')+'><span>'+sv('إظهاره على الجوال','Show on mobile')+'</span></label></div>'
   +'<p class="wa-note">'+sv('يُطلب الرقم مع الموافقة عند جعله إلزاميًا أو اختياريًا، ويُضاف إلى جهات الاتصال. ليس موافقة تسويقية ولا رقمًا موثقًا. «بدون رقم» ينقل الزائر إلى واتساب مباشرة ولا يحفظ شيئًا. الفتح التلقائي يحدث مرة واحدة في الزيارة.','A number, when required or optional, is asked together with consent and added to contacts. It is not marketing consent and the number is not verified. Off sends the visitor straight to WhatsApp and stores nothing. Auto-open happens once per visit.')+'</p></section>'
  +'<section class="task-section" id="wa-texts" aria-labelledby="wa-texts-title"><h3 id="wa-texts-title">'+sv('النصوص','Texts')+'</h3><p class="wa-note">'+sv('اترك الحقل فارغًا لاستخدام النص الافتراضي الظاهر.','Leave a field empty to use the default shown.')+'</p>'+texts('ar')+texts('en')+'</section>'
  +'</div><aside class="wa-builder-preview" aria-label="'+esc(sv('معاينة مباشرة','Live preview'))+'"><div class="wa-preview-bar"><div class="wa-seg" role="group" aria-label="'+esc(sv('لغة المعاينة','Preview language'))+'"><button type="button" class="light" data-preview-lang="ar" aria-pressed="true">العربية</button><button type="button" class="light" data-preview-lang="en" aria-pressed="false">English</button></div>'
  +'<div class="wa-seg" role="group" aria-label="'+esc(sv('الجهاز','Device'))+'"><button type="button" class="light" data-device="desktop" aria-pressed="true">'+sv('حاسوب','Desktop')+'</button><button type="button" class="light" data-device="mobile" aria-pressed="false">'+sv('جوال','Mobile')+'</button></div>'
  +'<button type="button" class="light" data-preview-open>'+sv('افتح النافذة','Open window')+'</button></div><div class="wa-stage" data-stage><div class="wa-stage-page" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div><p class="wa-note">'+sv('المعاينة تستخدم كود الموقع نفسه ولا ترسل أي بيانات.','The preview runs the same code as your site and sends nothing.')+'</p></aside></div>';
 const groups=[['basics',sv('الأساسيات','Basics')],['buttons',sv('الأزرار','Buttons')],['appearance',sv('المظهر','Appearance')],['behaviour',sv('السلوك','Behaviour')],['texts',sv('النصوص','Texts')]];
 panel.innerHTML='<div class="wa-page"><header class="wa-page-head"><a class="wa-back" href="'+waHref()+'">'+sv('كل أزرار واتساب','All WhatsApp buttons')+'</a>'
  +'<h2>'+esc(widget?widget.label:sv('زر واتساب جديد','New WhatsApp button'))+'</h2>'
  +'<nav class="wa-jump" aria-label="'+esc(sv('أقسام المنشئ','Builder sections'))+'">'+groups.map(([k,l])=>'<button type="button" class="light small" data-jump="wa-'+k+'">'+esc(l)+'</button>').join('')+'</nav></header>'
  +'<form id="wa-builder" novalidate><p class="error" role="alert" hidden></p>'+body
  +'<footer class="wa-page-foot"><a class="button light" href="'+waHref()+'">'+sv('إلغاء','Cancel')+'</a><button type="submit">'+(widget?sv('حفظ','Save'):sv('إنشاء','Create'))+'</button></footer></form></div>';
 const form=panel.querySelector('#wa-builder'),list=form.querySelector('[data-buttons]'),stage=form.querySelector('[data-stage]'),failure=form.querySelector('.error');
 panel.querySelector('.wa-jump').addEventListener('click',e=>{const b=e.target.closest('[data-jump]');if(!b)return;const target=form.querySelector('#'+b.dataset.jump);target.scrollIntoView({block:'start'});target.querySelector('input,select,textarea,button')?.focus({preventScroll:true})});
 form.addEventListener('submit',async e=>{
  e.preventDefault();readAll(form);
  const label=form.elements.label.value.trim(),origins=form.elements.origins.value.split(/\s+/).filter(Boolean);
  const fail=(text,field)=>{failure.textContent=text;failure.hidden=false;field?.focus()};
  if(!label)return fail(sv('اكتب اسمًا داخليًا للزر.','Enter an internal name for the button.'),form.elements.label);
  if(!origins.length)return fail(sv('أضف موقعًا واحدًا على الأقل يبدأ بـ https.','Add at least one site that starts with https.'),form.elements.origins);
  const submit=form.querySelector('[type=submit]');submit.disabled=true;failure.hidden=true;
  try{
   await send('/v2/wa-widgets'+(widget?'/'+widget.id:''),widget?'PUT':'POST',{label,origins,active:form.elements.active.checked,revision:widget?.revision||0,config:clean()});
   toast(widget?sv('حُفظ الزر','Button saved'):sv('أُنشئ الزر. انسخ رمز التثبيت إلى موقعك.','Button created. Copy the install snippet to your site.'));
   preview?.destroy();history.pushState(null,'',waHref());await renderDashboard(currentView);
  }catch(err){submit.disabled=false;fail(serviceError(err))}
 });
 let previewLang=bh.languages[0]||'ar',preview=null,previewKey='',timer=0,wasOpen=false;
 function drawButtons(){list.innerHTML=state.buttons.map((b,i)=>waButtonCard(b,i,state.buttons.length,channels)).join('');enhanceWithin(list);form.querySelector('[data-add-button]').hidden=state.buttons.length>=5}
 function clean(){
  const c=structuredClone(state);
  for(const l of ['ar','en'])c.texts[l]=Object.fromEntries(Object.entries(c.texts[l]||{}).filter(([,v])=>String(v).trim()));
  c.buttons=c.buttons.map(b=>({...b,label:Object.fromEntries(Object.entries(b.label||{}).filter(([,v])=>v.trim())),message:Object.fromEntries(Object.entries(b.message||{}).filter(([,v])=>v.trim()))}));
  return c;
 }
 function readControl(el){
  if(el.dataset.b!==undefined){waSet(state.buttons[Number(el.dataset.b)],el.dataset.k,el.value);return el.dataset.k==='account_id'}
  if(el.dataset.langEnabled){const on=[...form.querySelectorAll('[data-lang-enabled]')].filter(x=>x.checked).map(x=>x.dataset.langEnabled);if(!on.length){el.checked=true;return}bh.languages=on;if(!on.includes(previewLang))setPreviewLang(on[0]);return}
  if(el.dataset.path)waSet(state,el.dataset.path,el.dataset.bool!==undefined?el.checked:el.dataset.num!==undefined?Math.max(Number(el.min||0),Math.min(Number(el.max||999),Number(el.value)||0)):el.value);
 }
 function readAll(f){f.querySelectorAll('[data-b],[data-path],[data-lang-enabled]').forEach(readControl)}
 function renderPreview(){
  // A blur's change event repeats the last input; re-rendering an unchanged config would replay the open panel.
  const cfg=clean(),key=previewLang+JSON.stringify(cfg);
  if(preview&&key===previewKey)return;
  previewKey=key;
  wasOpen=!!preview&&preview.host.shadowRoot.querySelector('.panel:not([hidden])');
  preview?.destroy();
  preview=LabbilyWaWidget.render(cfg,{preview:true,lang:previewLang,container:stage});
  if(wasOpen)preview.open();
 }
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(renderPreview,120)};
 function setPreviewLang(l){previewLang=l;form.querySelectorAll('[data-preview-lang]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.previewLang===l));b.hidden=!bh.languages.includes(b.dataset.previewLang)});schedule()}
 form.addEventListener('input',e=>{if(e.target.closest('[data-b],[data-path],[data-lang-enabled]')){readControl(e.target);schedule()}});
 form.addEventListener('change',e=>{if(e.target.closest('[data-b],[data-path],[data-lang-enabled]')){const redraw=readControl(e.target);if(redraw)drawButtons();schedule()}});
 form.addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;
  if(t.matches('[data-add-button]')){const n=state.buttons.length+1;let id='button'+n;while(state.buttons.some(b=>b.id===id))id+='x';state.buttons.push({id,label:{},number:'',account_id:'',icon:'whatsapp',message:{}});drawButtons();schedule();list.querySelector('.wa-button-card:last-child input')?.focus();return}
  if(t.dataset.removeButton!==undefined||t.dataset.move!==undefined){
   const i=Number(t.dataset.removeButton??t.dataset.move);
   let j=i;
   if(t.dataset.move!==undefined){
    j+=Number(t.dataset.dir);
    [state.buttons[i],state.buttons[j]]=[state.buttons[j],state.buttons[i]];
   }else{
    state.buttons.splice(i,1);
    j=Math.min(i,state.buttons.length-1);
   }
   drawButtons();schedule();
   const card=list.querySelector('[data-index="'+j+'"]');
   const move=t.dataset.dir&&card.querySelector('[data-dir="'+t.dataset.dir+'"]');
   (move||card.querySelector('input')).focus();
   return;
  }
  if(t.dataset.insert!==undefined){const ta=list.querySelector('[data-b="'+t.dataset.insert+'"][data-k="message.'+t.dataset.lang+'"]'),at=ta.selectionStart??ta.value.length;ta.value=(ta.value.slice(0,at)+'{{page_link}}'+ta.value.slice(ta.selectionEnd??at)).slice(0,500);readControl(ta);ta.focus();schedule();return}
  if(t.dataset.previewLang){setPreviewLang(t.dataset.previewLang);return}
  if(t.dataset.device){form.querySelectorAll('[data-device]').forEach(b=>b.setAttribute('aria-pressed',String(b===t)));stage.classList.toggle('mobile',t.dataset.device==='mobile');return}
  if(t.matches('[data-preview-open]')){preview?.open();return}
 });
 drawButtons();setPreviewLang(previewLang);
}
function waTextDefault(l,k){
 const d={ar:{title:'تواصل معنا عبر واتساب',subtitle:'نرد عادةً خلال دقائق.',cta:'واتساب',phone_label:'رقم هاتفك مع رمز الدولة',consent:'أوافق على أن يتواصل معي الفريق عبر واتساب بخصوص طلبي.',submit:'المتابعة إلى واتساب'},
  en:{title:'Chat with us on WhatsApp',subtitle:'We usually reply within minutes.',cta:'WhatsApp',phone_label:'Your phone number with country code',consent:'I agree that the team may contact me on WhatsApp about my request.',submit:'Continue to WhatsApp'}};
 return d[l][k];
}

async function waWidgetStats(w){
 const s=await api('/v2/wa-widgets/'+w.id+'/stats?days=30');
 const days=[...new Set(s.daily.map(r=>r.day))].sort().reverse();
 const cell=(day,k)=>s.daily.find(r=>r.day===day&&r.event===k)?.count||0;
 const keys=['impression','open','click','phone','redirect','contact'];
 const rate=(a,b)=>b?Math.round(100*a/b)+'%':'—';
 const body='<dl class="wa-widget-stats">'+keys.map(k=>'<div><dt>'+esc(waStatNames[k])+'</dt><dd>'+(s.totals[k]||0).toLocaleString('en-US')+'</dd></div>').join('')+'</dl>'
  +'<p class="wa-note">'+sv('نسبة إكمال الرقم من مرات الفتح: ','Phone completion from opens: ')+rate(s.totals.phone||0,s.totals.open||0)+'. '+sv('«تحويل إلى واتساب» يعني فتح رابط واتساب، لا إرسال رسالة ولا إتمام بيع.','“Sent to WhatsApp” means the WhatsApp link opened, not that a message was sent or a sale was made.')+'</p>'
  +(days.length?'<div class="table-wrap"><table><thead><tr><th>'+sv('اليوم','Day')+'</th>'+keys.map(k=>'<th>'+esc(waStatNames[k])+'</th>').join('')+'</tr></thead><tbody>'+days.map(d=>'<tr><td dir="ltr">'+esc(d)+'</td>'+keys.map(k=>'<td>'+cell(d,k)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty(sv('لا توجد بيانات بعد','No data yet'),sv('تظهر الأرقام بعد تثبيت الرمز وزيارة الموقع.','Numbers appear once the snippet is installed and the site gets visits.')))
  +'<h3>'+sv('آخر الأرقام','Latest numbers')+'</h3>'+(s.leads.length?'<ul class="wa-leads">'+s.leads.map(l=>'<li><a href="/app/contacts?contact='+encodeURIComponent(l.contact_id||'')+'&lang='+LANG+'"><bdi>'+esc(l.name||sv('جهة محذوفة','Deleted contact'))+'</bdi></a> · <span>'+esc(w.config.buttons.find(b=>b.id===l.button_id)?.label?.[LANG]||l.button_id)+'</span> · <code dir="ltr">'+esc(l.page_path||'/')+'</code> · <time dir="ltr">'+esc(new Date(l.created_at*1000).toLocaleString(LANG==='ar'?'ar-u-nu-latn':'en'))+'</time>'+(l.created_contact?' <span class="wa-status ok">'+sv('جديد','New')+'</span>':'')+'</li>').join('')+'</ul>':'<p class="wa-note">'+sv('لا توجد أرقام بعد.','No numbers yet.')+'</p>');
 openDrawer({title:sv('تحليلات: ','Analytics: ')+w.label,subtitle:sv('آخر 30 يومًا (UTC)','Last 30 days (UTC)'),size:'lg',body});
}
