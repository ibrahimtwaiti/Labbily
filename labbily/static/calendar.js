'use strict';
// P9-R5: tasks with details, rich text, recurrence, reminders and day/week/month/list/board views.
// Times are entered and shown on the organization's clock (orgWall / wallInstant), as the task engine schedules them.
const calendarDay=86400000;
const calendarDate=key=>new Date(key+'T00:00:00Z');
const dayKey=d=>d.toISOString().slice(0,10);
const offsetDay=(key,n)=>dayKey(new Date(calendarDate(key).getTime()+n*calendarDay));
const calendarPrefs=new Map();
addEventListener('labbily:identitychange', () => calendarPrefs.clear());
const taskKinds=()=>[['todo',sv('مهمة','To-do'),'check'],['call',sv('اتصال','Call'),'customer-support'],['meeting',sv('اجتماع','Meeting'),'team'],
 ['follow_up',sv('متابعة','Follow-up'),'history'],['email',sv('بريد إلكتروني','Email'),'mail-jobs'],['visit',sv('زيارة','Visit'),'organization']];
const taskReminderChoices=()=>[[0,sv('عند الموعد','At the due time')],[5,sv('قبل 5 دقائق','5 minutes before')],[10,sv('قبل 10 دقائق','10 minutes before')],
 [15,sv('قبل 15 دقيقة','15 minutes before')],[30,sv('قبل 30 دقيقة','30 minutes before')],[60,sv('قبل ساعة','1 hour before')],[120,sv('قبل ساعتين','2 hours before')],
 [1440,sv('قبل يوم','1 day before')],[2880,sv('قبل يومين','2 days before')],[10080,sv('قبل أسبوع','1 week before')]];
const taskWeekdays=()=>[[5,sv('السبت','Sat')],[6,sv('الأحد','Sun')],[0,sv('الاثنين','Mon')],[1,sv('الثلاثاء','Tue')],[2,sv('الأربعاء','Wed')],[3,sv('الخميس','Thu')],[4,sv('الجمعة','Fri')]];
const toOrgIso=wall=>new Date(wallInstant(wall)).toISOString();

// Rich text: a small editor on contenteditable. The server keeps an allowlist; the editor only offers what it keeps.
function richEditor(name,label,value,members){
 // R10.5: one bordered box; icon tools in groups (inline style, lists, link, history) with soft separators.
 const groups=[[['bold','text-bold',sv('عريض','Bold')],['italic','text-italic',sv('مائل','Italic')],['underline','text-underline',sv('تسطير','Underline')]],
  [['insertUnorderedList','list',sv('قائمة نقطية','Bulleted list')],['insertOrderedList','list-numbered',sv('قائمة مرقمة','Numbered list')]],
  [['createLink','link',sv('رابط','Link')]],[['undo','undo',sv('تراجع','Undo')],['redo','redo',sv('إعادة','Redo')]]];
 return '<div class="rich-field full" data-rich="'+esc(name)+'"><span class="rich-label" id="'+esc(name)+'-label">'+esc(label)+'</span><div class="rich-box">'+
  '<div class="rich-tools" role="toolbar" aria-label="'+esc(sv('تنسيق النص','Text formatting'))+'">'+groups.map(tools=>tools.map(([cmd,glyph,text])=>
   '<button type="button" class="rich-tool" data-cmd="'+cmd+'" aria-label="'+esc(text)+'" title="'+esc(text)+'">'+icon(glyph)+'</button>').join('')).join('<span class="rich-sep" aria-hidden="true"></span>')+
   '<span class="rich-hint">'+esc(sv('اكتب @ للإشارة إلى زميل','Type @ to mention a teammate'))+'</span></div>'+
  '<div class="rich-area" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="'+esc(name)+'-label" dir="auto" aria-placeholder="'+esc(sv('أضف تفاصيل المهمة…','Add details for the task…'))+'" data-placeholder="'+esc(sv('أضف تفاصيل المهمة…','Add details for the task…'))+'">'+(value||'')+'</div></div>'+
  '<input type="hidden" name="'+esc(name)+'"></div>';
}
function bindRichEditor(root,members){
 const wrap=root.querySelector('[data-rich]');if(!wrap)return;
 const area=wrap.querySelector('.rich-area'),hidden=wrap.querySelector('input[type=hidden]');
 const syncHidden=()=>{hidden.value=area.innerHTML};syncHidden();
 area.addEventListener('input',syncHidden);
 // Keep the caret and selection in the editor when a toolbar button is pressed.
 wrap.querySelector('.rich-tools').addEventListener('mousedown',e=>{if(e.target.closest('[data-cmd]'))e.preventDefault()});
 wrap.querySelector('.rich-tools').addEventListener('click',async e=>{
  const b=e.target.closest('[data-cmd]');if(!b)return;
  if(document.activeElement!==area)area.focus();
  if(b.dataset.cmd==='createLink'){
   // The dialog takes focus, so the selection is kept and restored before the link is applied.
   const sel=getSelection(),range=sel.rangeCount&&area.contains(sel.anchorNode)?sel.getRangeAt(0).cloneRange():null;
   const url=await promptDialog({title:sv('إضافة رابط','Add link'),label:sv('عنوان الرابط','Link address'),value:'https://',type:'url',pattern:'(https?://|mailto:).+',hint:sv('يبدأ بـ https:// أو mailto:','Starts with https:// or mailto:')});
   area.focus();if(range){sel.removeAllRanges();sel.addRange(range)}
   if(url&&/^(https?:\/\/|mailto:)/i.test(url.trim()))document.execCommand('createLink',false,url.trim());
  }else document.execCommand(b.dataset.cmd);
  syncHidden();area.dispatchEvent(new Event('input',{bubbles:true}));
 });
 area.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&['b','i','u'].includes(e.key.toLowerCase())){e.preventDefault();document.execCommand({b:'bold',i:'italic',u:'underline'}[e.key.toLowerCase()]);syncHidden()}
 });
 // @mention: a listbox of teammates under the caret; choosing inserts a non-editable chip the server recognises.
 let menuClose=null;
 area.addEventListener('keyup',e=>{
  if(['ArrowUp','ArrowDown','Enter','Escape'].includes(e.key))return;
  const sel=getSelection();if(!sel.rangeCount)return;
  const node=sel.anchorNode;if(!node||node.nodeType!==3)return;
  const offset=sel.anchorOffset;   // captured now: choosing from the list moves the live selection
  const before=node.textContent.slice(0,offset);const m=/(^|\s)@([^\s@]{0,30})$/.exec(before);
  menuClose?.();menuClose=null;
  if(!m)return;
  const q=m[2].toLocaleLowerCase();const hits=members.filter(([,name])=>name.toLocaleLowerCase().includes(q)).slice(0,6);
  if(!hits.length)return;
  menuClose=openMenu(area,hits.map(([id,name])=>({label:name,icon:'user-profile',run:()=>{
   area.focus();const r=document.createRange();r.setStart(node,offset-m[2].length-1);r.setEnd(node,Math.min(node.length,offset));
   r.deleteContents();const chip=document.createElement('span');chip.dataset.mention=id;chip.className='mention';chip.contentEditable='false';chip.textContent='@'+name;
   r.insertNode(chip);const space=document.createTextNode(' ');chip.after(space);
   const caret=document.createRange();caret.setStartAfter(space);caret.collapse(true);sel.removeAllRanges();sel.addRange(caret);
   syncHidden();area.dispatchEvent(new Event('input',{bubbles:true}));
  }})),{autofocus:false});
 });
 // While the list is open, typing continues in the editor; arrows move into the list, Escape closes it.
 area.addEventListener('keydown',e=>{
  if(!menuClose?.menu?.isConnected)return;
  if(e.key==='ArrowDown'){e.preventDefault();menuClose.menu.querySelector('[role=menuitem]')?.focus()}
  else if(e.key==='Enter'){e.preventDefault();menuClose.menu.querySelector('[role=menuitem]')?.click()}
  else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();menuClose();menuClose=null}
 });
}

function recurrenceFields(rule){
 const freq=rule?.freq||'',custom=rule&&(rule.interval>1||(rule.freq==='weekly'&&rule.weekdays?.length>1)||rule.end?.type!=='never');
 const end=rule?.end||{type:'never'};
 return '<fieldset class="task-recurrence full"><legend>'+esc(sv('التكرار','Repeat'))+'</legend>'+
  '<label class="field">'+esc(sv('يتكرر','Repeats'))+'<select name="repeat">'+[['',sv('لا يتكرر','Does not repeat')],['daily',sv('يوميًا','Daily')],['weekly',sv('أسبوعيًا','Weekly')],['monthly',sv('شهريًا','Monthly')],['custom',sv('مخصص…','Custom…')]]
   .map(([k,l])=>'<option value="'+k+'"'+((custom?'custom':freq)===k?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'+
  '<div class="task-recurrence-custom"'+(custom?'':' hidden')+'>'+
   '<label class="field">'+esc(sv('كل','Every'))+'<input type="number" name="interval" min="1" max="30" value="'+esc(rule?.interval||1)+'" dir="ltr"></label>'+
   '<label class="field">'+esc(sv('الوحدة','Unit'))+'<select name="freq">'+[['daily',sv('يوم','Day')],['weekly',sv('أسبوع','Week')],['monthly',sv('شهر','Month')]]
    .map(([k,l])=>'<option value="'+k+'"'+((rule?.freq||'weekly')===k?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'+
   '<div class="task-weekdays" role="group" aria-label="'+esc(sv('أيام الأسبوع','Days of the week'))+'">'+taskWeekdays().map(([d,l])=>
    '<label class="chip-check"><input type="checkbox" name="weekday" value="'+d+'"'+(rule?.weekdays?.includes(d)?' checked':'')+'><span>'+esc(l)+'</span></label>').join('')+'</div>'+
   '<label class="field">'+esc(sv('ينتهي','Ends'))+'<select name="end">'+[['never',sv('أبدًا','Never')],['date',sv('في تاريخ','On a date')],['count',sv('بعد عدد مرات','After a number of times')]]
    .map(([k,l])=>'<option value="'+k+'"'+(end.type===k?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>'+
   '<label class="field" data-end="date"'+(end.type==='date'?'':' hidden')+'>'+esc(sv('تاريخ الانتهاء','End date'))+'<input type="date" name="end_date" value="'+esc(end.date||'')+'"></label>'+
   '<label class="field" data-end="count"'+(end.type==='count'?'':' hidden')+'>'+esc(sv('عدد المرات','Occurrences'))+'<input type="number" name="end_count" min="1" max="366" value="'+esc(end.count||10)+'" dir="ltr"></label>'+
  '</div></fieldset>';
}
function bindRecurrence(root){
 const box=root.querySelector('.task-recurrence');if(!box)return;
 const repeat=box.querySelector('[name=repeat]'),custom=box.querySelector('.task-recurrence-custom'),freq=box.querySelector('[name=freq]'),end=box.querySelector('[name=end]');
 const update=()=>{custom.hidden=repeat.value!=='custom';box.querySelector('.task-weekdays').hidden=freq.value!=='weekly';
  box.querySelectorAll('[data-end]').forEach(el=>el.hidden=el.dataset.end!==end.value)};
 for(const el of [repeat,freq,end])el.addEventListener('change',update);update();
}
function readRecurrence(form,dueWall){
 const repeat=form.querySelector('[name=repeat]')?.value;if(!repeat)return null;
 if(repeat!=='custom'){
  const weekday=(calendarDate(dueWall.slice(0,10)).getUTCDay()+6)%7;
  return {freq:repeat,interval:1,weekdays:repeat==='weekly'?[weekday]:[],end:{type:'never'}};
 }
 const freq=form.querySelector('[name=freq]').value,end=form.querySelector('[name=end]').value;
 const rule={freq,interval:Math.max(1,Math.min(30,Number(form.querySelector('[name=interval]').value)||1)),
  weekdays:freq==='weekly'?[...form.querySelectorAll('[name=weekday]:checked')].map(c=>Number(c.value)):[],end:{type:end}};
 if(end==='date')rule.end.date=form.querySelector('[name=end_date]').value;
 if(end==='count')rule.end.count=Math.max(1,Math.min(366,Number(form.querySelector('[name=end_count]').value)||1));
 if(end==='date'&&!rule.end.date)throw new Error(sv('اختر تاريخ انتهاء التكرار.','Choose when the repetition ends.'));
 return rule;
}

// R11: the drawer's Google Calendar section shows the real per-task sync state. Sync is off until the assignee turns
// it on with their own connection; the switch saves at once and is not part of the task form.
const calendarLink=url=>{try{const u=new URL(url);return u.protocol==='https:'&&/(^|\.)google\.com$/.test(u.hostname)?u.href:''}catch{return ''}};
function taskCalendarStatus(c){
 const states={pending:[sv('بانتظار المزامنة','Waiting to sync'),''],synced:[sv('متزامنة','Synced'),'success'],error:[sv('تعذّرت المزامنة','Sync failed'),'warning'],
  read_only:[sv('سلسلة متكررة من Google للقراءة فقط','Recurring Google series, read-only'),''],removed:[sv('أُزيلت من التقويم','Removed from the calendar'),'']};
 const state=c.target_status==='reauth'?[sv('يلزم إعادة الربط','Reconnect needed'),'warning']:states[c.state];
 return state?'<span class="status'+(state[1]?' '+state[1]:'')+'" data-calendar-state="'+esc(c.target_status==='reauth'?'reauth':c.state)+'">'+esc(state[0])+'</span>':'';
}
function taskCalendarSection(task){
 const c=task?.calendar, account='/app/account?lang='+LANG+'#calendar', apps='/app/channels?app=google_calendar&lang='+LANG;
 const note=(text,link='')=>'<p class="task-note" data-calendar-note>'+icon('calendar')+'<span>'+esc(text)+(link?' '+link:'')+'</span></p>';
 const go=(href,label)=>'<a href="'+esc(href)+'">'+esc(label)+'</a>';
 let inner;
 if(!task)inner=note(sv('احفظ المهمة أولًا، ثم اختر إن كنت تريد إضافتها إلى تقويم Google.','Save the task first, then choose whether to add it to your Google Calendar.'));
 else if(!c)inner=note(sv('تعذّر قراءة حالة تقويم Google.','Google Calendar status could not be read.'));
 else if(c.platform!=='available')inner=note(sv('تقويم Google غير متاح بعد: لم يُكمل مقدم الخدمة إعداد الربط مع Google.','Google Calendar is not available yet: the service provider has not finished the Google setup.'));
 else if(!c.enabled)inner=note(sv('لم تفعّل مؤسستك تطبيق تقويم Google.','Your organization has not turned on Google Calendar.'),me.role==='admin'?go(apps,sv('تفعيله من التطبيقات','Turn it on in Apps')):esc(sv('اطلب ذلك من مدير المؤسسة.','Ask an organization admin.')));
 else if(!c.target_is_me)inner=note(sv('يضيف المسؤول عن المهمة مهامه إلى تقويمه بنفسه، باتصاله وموافقته.','Only the assignee can add this task, to their own calendar.'))+(c.sync?'<p class="task-calendar-state">'+taskCalendarStatus(c)+'</p>':'');
 else if(!c.target_connected||c.target_status!=='connected')inner=note(c.target_status==='reauth'?sv('انتهى إذن Google. أعد ربط تقويمك لاستئناف المزامنة.','Google access ended. Reconnect your calendar to resume syncing.'):sv('اربط تقويم Google من حسابك أولًا.','Connect your Google Calendar from your account first.'),go(account,c.target_status==='reauth'?sv('إعادة الربط','Reconnect'):sv('ربط التقويم','Connect calendar')));
 else{
  const link=calendarLink(c.link);
  inner='<div class="task-calendar" data-calendar-sync-box>'
   +'<label class="v3-switch"><input type="checkbox" role="switch" data-calendar-sync'+(c.sync?' checked':'')+'><span class="v3-switch-track" aria-hidden="true"></span><span>'+esc(sv('إضافة هذه المهمة إلى تقويم Google','Add this task to my Google Calendar'))+'</span></label>'
   +'<p class="task-calendar-state" role="status">'+taskCalendarStatus(c)
   +(c.origin==='google'?' <small>'+esc(sv('مستوردة من تقويمك','Imported from your calendar'))+'</small>':'')
   +(c.state==='error'?' <button type="button" class="light small" data-calendar-retry>'+esc(sv('إعادة المحاولة','Retry'))+'</button>':'')
   +(link&&c.sync?' <a href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">'+esc(sv('فتح في تقويم Google','Open in Google Calendar'))+'</a>':'')+'</p>'
   +'<p class="cx-help">'+esc(sv('يُرسل العنوان والموعد فقط، دون مدعوين. إلغاء المزامنة يزيل الحدث الذي أنشأه Labbily، وإكمال المهمة لا يحذفه.','Only the title and time are sent, with no guests. Turning sync off removes the event Labbily created; completing the task keeps it.'))+'</p>'
   +'<p class="error" data-calendar-error hidden></p></div>';
 }
 return '<section class="task-section" aria-labelledby="task-s4"><h3 id="task-s4">'+esc(sv('تقويم Google','Google Calendar'))+'</h3>'+inner+'</section>';
}
function bindTaskCalendar(dialog,task){
 const box=dialog.querySelector('[data-calendar-sync-box]');
 if(!box)return;
 const toggle=box.querySelector('[data-calendar-sync]'),error=box.querySelector('[data-calendar-error]');
 const reasons={calendar_export_needs_duration:sv('اختر مدة للمهمة واحفظها قبل إضافتها إلى التقويم.','Choose a duration and save the task before adding it to the calendar.'),
  calendar_not_connected:sv('اربط تقويم Google من حسابك أولًا.','Connect your Google Calendar from your account first.'),google_calendar_disabled:sv('أوقفت مؤسستك تطبيق تقويم Google.','Your organization turned Google Calendar off.')};
 const save=async sync=>{
  toggle.disabled=true;error.hidden=true;
  try{
   const state=await send('/v2/tasks/'+task.id+'/calendar','PUT',{sync});
   task.calendar={...task.calendar,...state};
   box.closest('.task-section').outerHTML=taskCalendarSection(task);
   bindTaskCalendar(dialog,task);
   dialog.querySelector('[data-calendar-sync]')?.focus();
  }catch(e){toggle.checked=!sync;toggle.disabled=false;error.textContent=reasons[e.code||e.message]||serviceError(e);error.hidden=false}
 };
 // The switch saves on its own: it must not mark the task form as having unsaved changes.
 for(const type of ['input','change'])toggle.addEventListener(type,e=>e.stopPropagation());
 toggle.addEventListener('change',()=>save(toggle.checked));
 box.querySelector('[data-calendar-retry]')?.addEventListener('click',()=>save(true));
}
async function tasksView(main){
 const manager=['admin','supervisor'].includes(me.role);
 const s=calendarPrefs.get(me.id)||{view:'week',anchor:orgWall(Date.now()).slice(0,10),q:'',priority:'',status:'',kind:'',owner:manager?'':'mine'};
 calendarPrefs.set(me.id,s);
 const [rows,team]=await Promise.all([api('/tasks?scope='+(manager?'team':'mine')),api('/team').catch(()=>[])]);
 const owners=team.filter(u=>u.active&&['admin','supervisor','sales'].includes(u.role)).map(u=>[u.id,u.name]);
 const members=team.filter(u=>u.active).map(u=>[u.id,u.name]);
 const priorities=[['normal',sv('عادية','Normal')],['high',sv('عالية','High')],['low',sv('منخفضة','Low')]];
 const states=[['open',sv('مفتوحة','Open')],['done',sv('مكتملة','Done')],['cancelled',sv('ملغاة','Cancelled')]];
 const kinds=taskKinds(),kindName=k=>(kinds.find(([id])=>id===k)||kinds[0])[1],kindIcon=k=>(kinds.find(([id])=>id===k)||kinds[0])[2];
 const views=[['day',sv('يوم','Day')],['week',sv('أسبوع','Week')],['month',sv('شهر','Month')],['list',sv('قائمة','List')],['board',sv('لوحة','Board')]];
 const all=sv('الكل','All'),today=orgWall(Date.now()).slice(0,10),locale=LANG==='en'?'en-GB':'ar-SA-u-ca-gregory-nu-latn';
 const fmt=(key,options)=>calendarDate(key).toLocaleDateString(locale,{...options,timeZone:'UTC'});
 const opt=(list,value)=>list.map(([k,l,ic])=>'<option value="'+esc(k)+'"'+(ic?' data-icon="'+esc(ic)+'"':'')+(String(k)===String(value)?' selected':'')+'>'+esc(l)+'</option>').join('');
 main.innerHTML=heading(sv('المهام','Tasks'),sv('المواعيد بتوقيت المؤسسة: ','Times in the organization\'s timezone: ')+zoneName(),button('add-task',icon('plus')+' '+esc(sv('إضافة مهمة','Add task'))))+
 '<div class="studio-tools"><label class="control-search">'+icon('search')+'<input type="search" id="task-search" class="search" aria-label="'+sv('بحث في المهام','Search tasks')+'" placeholder="'+sv('ابحث في المهام…','Search tasks…')+'" value="'+esc(s.q)+'"></label>'+
 (manager?select('owner',sv('المسؤول','Assignee'),[['',sv('كل الفريق','Entire team')],...owners],s.owner):'')+
 select('kind',sv('النوع','Type'),[['',all],...kinds.map(([k,l])=>[k,l])],s.kind)+
 select('priority',sv('الأولوية','Priority'),[['',all],...priorities],s.priority)+select('status',sv('الحالة','Status'),[['',all],...states],s.status)+'</div>'+
 '<section class="schedule"><header><div class="schedule-dates">'+button('cal-today',sv('اليوم','Today'),'light')+
 '<button class="light" id="cal-prev" aria-label="'+sv('السابق','Previous')+'">'+(LANG==='en'?'‹':'›')+'</button><button class="light" id="cal-next" aria-label="'+sv('التالي','Next')+'">'+(LANG==='en'?'›':'‹')+'</button><strong id="cal-caption"></strong></div><div class="switcher">'+
 views.map(([k,l])=>'<button type="button" class="light" data-mode="'+k+'">'+l+'</button>').join('')+'</div></header><div id="cal-body"></div></section>';

 async function edit(summary,wall){
  // R10.3: contacts come from the existing contacts API (the 500 most recent, searchable in the shared select);
  // a contact outside that list that the task already has is added from the task itself.
  const [task,contacts]=await loadingLayer(main,'popup',()=>Promise.all([summary?api('/tasks/'+summary.id):null,api('/contacts').catch(()=>null)]));
  const series=!!task?.series_id;
  const due=task?orgWall(task.due_at):wall;
  const reminding=!!task?.reminders?.length;
  const scope=series?'<fieldset class="task-scope full"><legend>'+esc(sv('تطبيق التعديل على','Apply changes to'))+'</legend>'+
   [['this',sv('هذه المهمة فقط','This task only')],['following',sv('هذه وما يليها','This and following')],['series',sv('كل المهام المفتوحة في السلسلة','All open tasks in the series')]]
   .map(([k,l],i)=>'<label class="chip-check"><input type="radio" name="scope" value="'+k+'"'+(i?'':' checked')+'><span>'+esc(l)+'</span></label>').join('')+'</fieldset>':'';
  const people=contacts?[...contacts.map(c=>[c.id,c.name,c.phone||''])]:[];
  if(task?.contact_id&&!people.some(([id])=>id===task.contact_id))people.unshift([task.contact_id,task.contact_name||sv('جهة اتصال','Contact'),task.contact_phone||'']);
  const contactField=contacts||task?.contact_id?
   '<label class="field full">'+esc(sv('جهة الاتصال','Contact'))+'<select name="contact_id" data-search data-clearable data-placeholder="'+esc(sv('ابحث باسم أو رقم','Search by name or number'))+'">'+
    '<option value="">'+esc(sv('بدون جهة اتصال','No contact'))+'</option>'+
    people.map(([id,name,phone])=>'<option value="'+esc(id)+'" data-avatar="'+esc(name)+'"'+(phone?' data-description="'+esc(phone)+'" data-keywords="'+esc(phone)+'"':'')+(id===task?.contact_id?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>':
   '<p class="task-note full" role="status">'+icon('contacts')+'<span>'+esc(sv('تعذّر تحميل جهات الاتصال، فلن تتغير جهة الاتصال المرتبطة.','Contacts could not be loaded, so the linked contact stays as it is.'))+'</span></p>';
  const body=scope+
   '<section class="task-section" aria-labelledby="task-s1"><h3 id="task-s1">'+esc(sv('التفاصيل','Details'))+'</h3><div class="form-grid task-grid'+(task?' three':'')+'">'+
    '<label class="field">'+esc(sv('نوع المهمة','Task type'))+'<select name="kind">'+opt(kinds,task?.kind||'todo')+'</select></label>'+
    '<label class="field">'+esc(sv('الأولوية','Priority'))+'<select name="priority">'+opt(priorities,task?.priority||'normal')+'</select></label>'+
    (task?'<label class="field">'+esc(sv('الحالة','Status'))+'<select name="status">'+opt(states,task.status)+'</select></label>':'')+
    field('title',sv('عنوان المهمة','Task title'),'text',task?.title||'').replace('class="field"','class="field full"')+
    contactField+
    richEditor('body',sv('الوصف','Description'),task?.body||'',members)+
    '<p class="task-note full">'+icon('attach')+'<span>'+esc(sv('المرفقات غير مفعّلة: رفع الملفات يحتاج تخزينًا خاصًا.','Attachments are not enabled: uploading files needs private storage.'))+'</span></p></div></section>'+
   '<section class="task-section" aria-labelledby="task-s2"><h3 id="task-s2">'+esc(sv('الموعد','Scheduling'))+'</h3><div class="form-grid task-grid">'+
    field('due_at',sv('التاريخ والوقت','Date and time'),'datetime-local',due)+
    '<label class="field">'+esc(sv('المدة','Duration'))+'<select name="duration_minutes">'+opt([[0,sv('بدون مدة','No duration')],[15,sv('15 دقيقة','15 min')],[30,sv('30 دقيقة','30 min')],[45,sv('45 دقيقة','45 min')],[60,sv('ساعة','1 hour')],[90,sv('ساعة ونصف','1.5 hours')],[120,sv('ساعتان','2 hours')],[240,sv('4 ساعات','4 hours')],[480,sv('يوم عمل','Working day')]],task?.duration_minutes||0)+'</select></label>'+
    '<div class="task-reminders full"><label class="v3-switch"><input type="checkbox" role="switch" name="remind"'+(reminding?' checked':'')+'><span class="v3-switch-track" aria-hidden="true"></span><span>'+esc(sv('تذكير قبل الموعد','Remind before the due time'))+'</span></label>'+
     '<label class="field" data-reminders'+(reminding?'':' hidden')+'>'+esc(sv('التذكيرات','Reminders'))+'<select name="reminders" multiple data-placeholder="'+esc(sv('اختر وقت التذكير','Choose when to remind'))+'">'+taskReminderChoices().map(([m,l])=>'<option value="'+m+'"'+(task?.reminders?.includes(m)?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label></div>'+
    recurrenceFields(task?.recurrence)+'</div></section>'+
   (manager?'<section class="task-section" aria-labelledby="task-s3"><h3 id="task-s3">'+esc(sv('الفريق','Team'))+'</h3><div class="form-grid task-grid">'+
    '<label class="field full">'+esc(sv('المسؤول','Responsible'))+'<select name="owner_id" data-search>'+
      (task&&!owners.some(([id])=>id===task.owner_id)?[...owners,[task.owner_id,task.owner_name]]:owners).map(([id,name])=>'<option value="'+esc(id)+'" data-avatar="'+esc(name)+'"'+(id===(task?.owner_id||(s.owner&&s.owner!=='mine'?s.owner:me.id))?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'+
    '</div></section>':'')+
   taskCalendarSection(task);
  const footer=task?'<button type="button" class="outline danger-outline" id="task-delete">'+icon('close')+' '+esc(sv('حذف','Delete'))+'</button>':'';
  const dialog=openDrawer({title:task?sv('تعديل المهمة','Edit task'):sv('إضافة مهمة','Add task'),subtitle:task&&series?sv('مهمة متكررة','Recurring task'):'',size:'md',body,footer,
   submitLabel:task?sv('حفظ التعديلات','Save changes'):sv('إضافة المهمة','Add task'),
   onSubmit:async(_,form)=>{
    const value=n=>form.querySelector('[name='+n+']')?.value;
    const wallDue=value('due_at');
    const payload={title:value('title'),kind:value('kind'),body:value('body'),due_at:toOrgIso(wallDue),duration_minutes:Number(value('duration_minutes'))||0,
     reminders:form.querySelector('[name=remind]').checked?[...form.querySelector('[name=reminders]').selectedOptions].map(o=>Number(o.value)):[],priority:value('priority')};
    if(form.querySelector('[name=contact_id]'))payload.contact_id=value('contact_id')||'';
    if(manager)payload.owner_id=value('owner_id');
    if(task)payload.status=value('status');
    const rule=readRecurrence(form,wallDue);
    if(rule)payload.recurrence=rule;
    if(series)payload.scope=form.querySelector('[name=scope]:checked')?.value||'this';
    await send('/tasks'+(task?'/'+task.id:''),task?'PATCH':'POST',payload);
    s.anchor=wallDue.slice(0,10);
    toast(task?sv('حُفظت المهمة','Task saved'):sv('أُضيفت المهمة','Task added'),'success');
    renderLocation();
   }});
  bindRichEditor(dialog,members);bindRecurrence(dialog);bindTaskCalendar(dialog,task);
  const remind=dialog.querySelector('[name=remind]'),reminderField=dialog.querySelector('[data-reminders]');
  remind.addEventListener('change',()=>{reminderField.hidden=!remind.checked});
  dialog.querySelector('#task-delete')?.addEventListener('click',async()=>{
   let scopeValue='this';
   if(series){
    scopeValue=dialog.querySelector('[name=scope]:checked')?.value||'this';
   }
   const label={this:sv('هذه المهمة','this task'),following:sv('هذه المهمة وما يليها','this and the following tasks'),series:sv('كل المهام المفتوحة في السلسلة','every open task in the series')}[scopeValue];
   if(!await confirmDialog({title:sv('حذف المهمة؟','Delete the task?'),body:sv('سيُحذف ','This deletes ')+label+sv('. لا يمكن التراجع.','. It cannot be undone.'),confirm:sv('حذف','Delete'),danger:true}))return;
   await send('/tasks/'+task.id+(series?'?scope='+scopeValue:''),'DELETE',{});
   dialog.markClean();dialog.close();toast(sv('حُذفت المهمة','Task deleted'),'success');renderLocation();
  });
 }
 main.querySelector('#add-task').onclick=()=>edit(null,s.anchor+'T09:00');
 const jobs=rows.map(t=>({...t,wall:orgWall(t.due_at)})).sort((a,b)=>a.wall.localeCompare(b.wall));
 const overdue=t=>t.status==='open'&&t.wall<orgWall(Date.now());
 const card=t=>'<button type="button" class="light cal-job" data-priority="'+esc(t.priority)+'" data-kind="'+esc(t.kind||'todo')+'" data-status="'+esc(t.status)+'"'+(overdue(t)?' data-overdue':'')+' data-task="'+esc(t.id)+'">'+
  '<span class="cal-job-line">'+icon(kindIcon(t.kind))+'<time dir="ltr">'+t.wall.slice(11)+'</time>'+(t.series_id?'<span class="cal-job-repeat" title="'+esc(sv('متكررة','Repeats'))+'" aria-label="'+esc(sv('متكررة','Repeats'))+'">↻</span>':'')+'</span> <strong>'+esc(t.title)+'</strong><small>'+esc(t.owner_name)+(overdue(t)?' · '+esc(sv('متأخرة','Overdue')):'')+'</small></button>';
 const createSlot=(wall,label)=>'<button type="button" class="slot-add" data-slot="'+wall+'" aria-label="'+esc(sv('إضافة مهمة','Add task')+' '+wall)+'">'+label+'</button>';
 const body=main.querySelector('#cal-body');
 function draw(){
  const matches=jobs.filter(t=>(!s.q||t.title.toLocaleLowerCase().includes(s.q.toLocaleLowerCase()))&&(!s.priority||t.priority===s.priority)&&(!s.status||t.status===s.status)&&(!s.kind||(t.kind||'todo')===s.kind)&&(!manager||!s.owner||s.owner===t.owner_id));
  const date=calendarDate(s.anchor),monthStart=s.anchor.slice(0,7)+'-01',month=s.view==='month',dayView=s.view==='day',first=month?monthStart:s.anchor;
  const start=dayView?s.anchor:offsetDay(first,-calendarDate(first).getUTCDay());
  const period=s.view==='week'||month||dayView;
  main.querySelector('.schedule-dates').hidden=!period;
  main.querySelector('#cal-caption').textContent=month?fmt(monthStart,{month:'long',year:'numeric'}):dayView?fmt(s.anchor,{weekday:'long',day:'numeric',month:'long',year:'numeric'}):fmt(start,{day:'numeric',month:'short'})+' – '+fmt(offsetDay(start,6),{day:'numeric',month:'long',year:'numeric'});
  main.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===s.view)));
  if(!period){
   body.innerHTML=s.view==='board'?'<div class="task-board">'+states.map(([k,l])=>'<section><h3>'+l+' <small>'+matches.filter(t=>t.status===k).length+'</small></h3>'+matches.filter(t=>t.status===k).map(t=>'<div><small>'+fmt(t.wall.slice(0,10),{day:'numeric',month:'long'})+'</small>'+card(t)+'</div>').join('')+'</section>').join('')+'</div>':
    matches.length?table([sv('المهمة','Task'),sv('النوع','Type'),sv('الموعد','Due'),sv('المسؤول','Assignee'),sv('الأولوية','Priority'),sv('الحالة','Status')],matches.map(t=>'<tr'+(overdue(t)?' data-overdue':'')+'><td><button class="light" data-task="'+esc(t.id)+'">'+esc(t.title)+(t.series_id?' <span aria-label="'+esc(sv('متكررة','Repeats'))+'">↻</span>':'')+'</button></td><td>'+esc(kindName(t.kind))+'</td><td dir="ltr">'+t.wall.replace('T',' ')+'</td><td>'+esc(t.owner_name)+'</td><td>'+priorities.find(([k])=>k===t.priority)[1]+'</td><td>'+(states.find(([k])=>k===t.status)||states[0])[1]+(overdue(t)?' · '+esc(sv('متأخرة','Overdue')):'')+'</td></tr>')):empty(sv('لا توجد مهام مطابقة','No matching tasks'),sv('غيّر الفلاتر أو أضف مهمة جديدة.','Change the filters or add a task.'),'calendar');
   return;
  }
  const days=dayView?[s.anchor]:Array.from({length:7},(_,i)=>offsetDay(start,i));
  const grouped=new Map();
  for(const t of matches){const key=t.wall.slice(0,month?10:13);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(t)}
  let html='<div class="cal-scroll"><div class="cal-grid '+(month?'month':dayView?'day':'week')+'">';
  if(!month)html+='<span class="cal-head">UTC+3</span>';
  html+=days.map(key=>'<div class="cal-head '+(key===today?'is-today':'')+'">'+fmt(key,{weekday:dayView?'long':'short'})+(month?'':' <b>'+Number(key.slice(-2))+'</b>')+'</div>').join('');
  if(month){
   const daysInMonth=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
   const count=Math.ceil((calendarDate(monthStart).getUTCDay()+daysInMonth)/7)*7;
   for(let i=0;i<count;i++){
    const key=offsetDay(start,i);
    html+='<div class="cal-cell month-cell '+(key===today?'is-today ':'')+(key.slice(0,7)!==s.anchor.slice(0,7)?'adjacent':'')+'">'+createSlot(key+'T09:00',Number(key.slice(-2)))+(grouped.get(key)||[]).map(card).join('')+'</div>';
   }
  }else{
   for(let h=0;h<24;h++){
    const hour=String(h).padStart(2,'0');
    html+='<div class="cal-hour" dir="ltr">'+hour+':00</div>';
    for(const key of days){const slot=key+'T'+hour;
     html+='<div class="cal-cell '+(key===today?'is-today':'')+'">'+createSlot(slot+':00',icon('plus'))+(grouped.get(slot)||[]).map(card).join('')+'</div>';
    }
   }
  }
  const oldTop=body.querySelector('.cal-scroll')?.scrollTop;
  body.innerHTML=html+'</div></div>';
  body.querySelector('.cal-scroll').scrollTop=month?0:(oldTop??(body.querySelector('.cal-hour')?.offsetHeight||52)*8);
 }
 function shift(n){
  if(s.view==='month'){const d=calendarDate(s.anchor.slice(0,7)+'-01');d.setUTCMonth(d.getUTCMonth()+n);s.anchor=dayKey(d)}
  else s.anchor=offsetDay(s.anchor,(s.view==='day'?1:7)*n);
  draw();
 }
 main.querySelector('#cal-prev').onclick=()=>shift(-1);main.querySelector('#cal-next').onclick=()=>shift(1);
 main.querySelector('#cal-today').onclick=()=>{s.anchor=today;draw()};
 main.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{s.view=b.dataset.mode;draw()});
 main.querySelector('#task-search').oninput=e=>{s.q=e.target.value;draw()};
 main.querySelectorAll('.studio-tools select').forEach(el=>el.onchange=()=>{s[el.name]=el.value;draw()});
 body.onclick=e=>{const b=e.target.closest('button');if(b?.dataset.task)edit(jobs.find(t=>t.id===b.dataset.task)).catch(error=>toast(error,'error'));else if(b?.dataset.slot)edit(null,b.dataset.slot)};
 draw();
}
