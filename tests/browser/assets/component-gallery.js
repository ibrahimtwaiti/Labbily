'use strict';

const gallery=document.querySelector('#main');
const galleryDialog=document.querySelector('#dialog');
const title=sv('معرض مكونات Labbily','Labbily component gallery');
document.title=title;
const labelsForGallery={
  buttons:sv('الأزرار والتنبيهات','Buttons and alerts'),
  fields:sv('الحقول والفلاتر','Fields and filters'),
  views:sv('التبويبات والجدول','Views and table'),
  feedback:sv('الرسائل وحالات الواجهة','Messages and feedback')
};

gallery.innerHTML=heading(title,sv('أمثلة تُشغَّل ببيانات اختبارية.','Examples run with test data.'),
  '<div class="actions">'+themeControl()+languageLink()+'</div>')+
  '<div class="grid" id="gallery-cards">'+
  uiCard('<h2>'+labelsForGallery.buttons+'</h2><div class="actions">'+
    button('show-notice',icon('notifications')+sv('إظهار تنبيه','Show notification'))+
    button('open-form',sv('فتح نافذة','Open dialog'),'outline')+
    button('disabled-example',sv('إجراء معطّل','Disabled action'),'light',{disabled:true})+
    '</div>'+disclosure(sv('قائمة الإجراءات','Action menu'),
      button('menu-action',sv('عرض إشعار','Show a notice'),'light'))) +
  uiCard('<h2>'+labelsForGallery.fields+'</h2>'+filterBar(labelsForGallery.fields,
    searchField('gallery-search',sv('بحث','Search'),'search')+
    uiSelect('filter',sv('الحالة','Status'),[['all',sv('الكل','All')],['active',sv('نشطة','Active')]]))+
    '<div class="form-grid">'+field('day',sv('التاريخ','Date'),'date','',false)+
    '<label class="field">'+sv('مرفق','Attachment')+'<input type="file"></label>'+
    '<label class="check"><input type="checkbox">'+sv('إظهار الإشعارات','Show notifications')+'</label>'+
    area('note',sv('ملاحظة','Note'),'',false)+'</div>')+
  uiCard('<h2>'+sv('المكونات V3','Components V3')+'</h2><div class="form-grid" id="gallery-v3">'+
    '<label class="field">'+sv('القناة','Channel')+'<select name="channel"><option value="">'+sv('اختر قناة','Choose a channel')+'</option>'+
      channelChoices().map(([k,t])=>'<option value="'+k+'" data-channel="'+k+'">'+t+'</option>').join('')+'</select></label>'+
    '<label class="field">'+sv('الموظف','Employee')+'<select name="employee" data-search><optgroup label="'+sv('المبيعات','Sales')+'">'+
      ['سارة القحطاني','Mahmoud Fawzee','عبدالرحمن بن محمد بن عبدالله آل سعود'].map((n,i)=>'<option value="e'+i+'" data-avatar="'+n+'"'+(i===1?' data-description="'+sv('غير متاح الآن','Away now')+'"':'')+'>'+n+'</option>').join('')+
      '</optgroup><optgroup label="'+sv('الدعم','Support')+'"><option value="e3" data-avatar="Huda">Huda</option><option value="e4" data-avatar="Khalid" disabled>Khalid</option></optgroup></select></label>'+
    '<label class="field">'+sv('الوسوم','Tags')+'<select name="tags" multiple>'+
      [['vip','VIP','#d97706'],['lead',sv('عميل محتمل','Lead'),'#2563eb'],['late',sv('متأخر','Late'),'#dc2626'],['new',sv('جديد','New'),'#16a34a']].map(([v,t,c])=>'<option value="'+v+'" data-color="'+c+'">'+t+'</option>').join('')+'</select></label>'+
    '<label class="field">'+sv('موعد المتابعة','Follow-up')+'<input type="datetime-local" name="due" value="2026-12-10T15:30"></label>'+
    '<label class="field">'+sv('الوقت','Time')+'<input type="time" name="at"></label>'+
    '<label class="field">'+sv('تاريخ الانتهاء','End date')+'<input type="date" name="end" min="2026-12-03" max="2027-01-20" required></label>'+
    '</div><div class="actions">'+button('v3-confirm',sv('حذف','Delete'),'outline')+button('v3-drawer',sv('فتح درج','Open drawer'),'outline')+
    button('v3-menu',sv('المزيد','More'),'light',{ariaLabel:sv('المزيد','More')})+'</div><p id="v3-result" role="status"></p>')+
  uiCard('<h2>'+labelsForGallery.views+'</h2><div id="gallery-switch"></div>'+
    table([sv('الاسم','Name'),sv('الحالة','Status')],
      ['<tr><td>'+sv('محادثة تجريبية','Example conversation')+'</td><td>'+uiBadge(sv('نشطة','Active'),'active')+'</td></tr>'])+
    '<p id="selected-view" role="status"></p>')+
  uiCard('<h2>'+labelsForGallery.feedback+'</h2><div class="messages service-messages">'+
    messageBubble({direction:'in',sender:sv('العميل','Customer'),body:sv('هل يمكن تحديث موعد التسليم؟','Can I change the delivery date?')})+
    messageBubble({direction:'out',sender:sv('الفريق','Team'),body:sv('نعم، أرسل الموعد المناسب.','Yes. Send us a date that works.')})+
    messageBubble({direction:'note',body:sv('ملاحظة داخلية','Internal note')})+
    '</div><div id="gallery-loading"></div>'+
    empty(sv('لا توجد نتائج','No results'),sv('غيّر الفلتر وحاول مجددًا.','Change the filter and try again.'))+
    errorState(sv('تعذّر تحميل البيانات','Could not load data'),button('retry-example',sv('إعادة المحاولة','Retry'),'light'))+
    '<div id="gallery-alerts">'+
    errorState(Object.assign(new Error('channel_credentials_missing'),{status:409,code:'channel_credentials_missing',kind:errorKind(409,'channel_credentials_missing')}))+
    errorState(new TypeError('Failed to fetch'),button('',sv('إعادة المحاولة','Retry'),'light small'))+
    errorState(Object.assign(new Error(readableError(403,'workspace_admin_required')),{status:403,code:'workspace_admin_required',kind:'permission'}))+
    alertBox({tone:'success',title:sv('تم الحفظ','Saved'),body:sv('حُفظت إعدادات القناة.','Channel settings saved.')})+
    alertBox({tone:'info',title:sv('معلومة','Note'),body:sv('تظهر الإحصائيات بعد أول زيارة.','Statistics appear after the first visit.')})+'</div>')+
  '</div>';

const notify=()=>toast(sv('إشعار تجريبي','Example notification'));
for (const id of ['show-notice','retry-example','menu-action']) gallery.querySelector('#'+id).onclick=notify;
gallery.querySelector('#gallery-loading').append(loadingStatus(sv('جارٍ التحميل…','Loading…'),'loading-inline'));
gallery.querySelector('#open-form').onclick=()=>{
  openFormDialog(galleryDialog,sv('نافذة تجريبية','Example dialog'),
    field('title',sv('العنوان','Title'))+
    area('body',sv('المحتوى','Body'),'',false),async data=>{
      if (data.title.trim().length<3) throw new Error(sv('اكتب ثلاثة أحرف على الأقل.','Enter at least three characters.'));
      galleryDialog.close();
      notify();
    });
};

const v3Result=gallery.querySelector('#v3-result');
gallery.querySelector('#gallery-v3').addEventListener('change',event=>{v3Result.textContent=event.target.name+'='+[...(event.target.selectedOptions||[{value:event.target.value}])].map(o=>o.value).join(',');});
gallery.querySelector('#v3-confirm').onclick=async()=>{
  v3Result.textContent='confirm='+await confirmDialog({title:sv('حذف المهمة؟','Delete this task?'),body:sv('لا يمكن التراجع عن هذا الإجراء.','This cannot be undone.'),confirm:sv('حذف','Delete'),danger:true});
};
gallery.querySelector('#v3-drawer').onclick=()=>openDrawer({title:sv('مهمة جديدة','New task'),subtitle:sv('تفاصيل المهمة','Task details'),
  body:field('title',sv('العنوان','Title'))+'<label class="field">'+sv('الأولوية','Priority')+'<select name="priority"><option value="low">'+sv('منخفضة','Low')+'</option><option value="high">'+sv('عالية','High')+'</option></select></label>',
  onSubmit:async data=>{v3Result.textContent='saved='+data.title+'/'+data.priority;}});
gallery.querySelector('#v3-menu').onclick=event=>openMenu(event.currentTarget,[
  {label:sv('تعديل','Edit'),icon:'note',run:()=>{v3Result.textContent='menu=edit';}},
  {label:sv('تكرار','Duplicate'),icon:'plus',run:()=>{v3Result.textContent='menu=duplicate';}},'-',
  {label:sv('حذف','Delete'),danger:true,run:()=>{v3Result.textContent='menu=delete';}}]);

const views=[sv('قائمة','List'),sv('لوحة','Board')];
const switcher=viewSwitch(labelsForGallery.views,views.map((text,index)=>({
  id:'gallery-view-'+index,text,selected:index===0,choose:()=>{
    for (const control of switcher.children) control.setAttribute('aria-pressed',String(control.id==='gallery-view-'+index));
    gallery.querySelector('#selected-view').textContent=text;
  }
})));
gallery.querySelector('#gallery-switch').replaceWith(switcher);

const search=gallery.querySelector('[name=search]');
const filter=gallery.querySelector('[name=filter]');
function updateTable() {
  const grid=gallery.querySelector('.data-sheet');
  for (const row of grid.querySelectorAll('tbody tr')) {
    row.hidden=!row.textContent.toLowerCase().includes(search.value.trim().toLowerCase()) ||
      (filter.value!=='all' && !row.querySelector('.status').classList.contains(filter.value));
  }
}
search.addEventListener('input',updateTable);
filter.addEventListener('change',updateTable);
