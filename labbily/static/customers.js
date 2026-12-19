'use strict';

// Search terms can identify customers. Keep this state only for the active identity in memory.
let contactFilters;
addEventListener('labbily:identitychange', () => {contactFilters = null});

async function contactsView(main) {
  const settings = await api('/v2/crm/settings');
  const stages = [
    ['new', sv('جديد', 'New')], ['interested', sv('مهتم', 'Interested')],
    ['payment', sv('بانتظار الدفع', 'Awaiting payment')], ['customer', sv('عميل', 'Customer')],
    ['uninterested', sv('غير مهتم', 'Not interested')], ...settings.stages.map(s => [s.id, s.name])
  ];
  const stageName = id => stages.find(s => s[0] === id)?.[1] || id;
  const admin = me.role === 'admin', editable = ['admin','supervisor','sales'].includes(me.role);
  const all = ['', sv('الكل', 'All')];
  // P8f: one header (title, count, import/export, add) and one toolbar (search, quick filter, facets, view).
  main.innerHTML = '<div class="crm">'+
    '<div class="page-heading crm-head"><div><h1>'+sv('جهات الاتصال','Contacts')+' <span class="crm-count" id="contact-count" aria-live="polite"></span></h1><p>'+
    sv('العملاء الحاليون والمهتمون في سجل واحد.','Prospects and current customers in one directory.')+'</p></div><div class="actions">'+
    (admin ? button('import-csv',sv('استيراد','Import'),'light small')+button('export-csv',sv('تصدير CSV','Export CSV'),'light small') : '')+
    button('add-contact', icon('plus')+sv('إضافة جهة اتصال','Add contact'))+'</div></div>'+
    filterBar(sv('فلاتر جهات الاتصال','Contact filters'),
      '<label class="crm-search control-search">'+icon('search')+'<input type="search" id="contact-search" maxlength="100" aria-label="'+tr("بحث العملاء")+'" placeholder="'+sv('ابحث بالاسم أو الرقم أو الوسم أو البريد','Search name, phone, tag or email')+'"></label>'+
      button('contact-customers',icon('customers')+sv('العملاء الحاليون','Current customers'),'light small crm-chip',{pressed:false})+
      select('stage',sv('مرحلة العميل','Lifecycle stage'),[['',sv('كل المراحل','All stages')],...stages])+
      select('consent',tr("موافقة التسويق"),[['',sv('أي موافقة','Any consent')],['yes',tr("موافق")],['no',tr("غير موافق / منسحب")]])+
      select('segment',sv('الشريحة المحفوظة','Saved segment'),[['',sv('الشرائح المحفوظة','Saved segments')],...settings.segments.map(s=>[s.id,s.name])])+
      (editable ? button('save-segment',sv('حفظ الشريحة','Save segment'),'light small') : '')+
      (admin ? button('add-stage',icon('plus')+sv('مرحلة','Stage'),'light small') : '')+
      '<div id="contact-view-switch"></div>','crm-toolbar')+
    '<div id="contact-feedback"></div><div id="contacts-table" tabindex="-1"></div><button id="more-contacts" data-cursor-more class="light" hidden>'+sv('تحميل المزيد','Load more')+'</button></div>';
  const search=main.querySelector('#contact-search'), stage=main.querySelector('[name=stage]'),
    consent=main.querySelector('[name=consent]'), segment=main.querySelector('[name=segment]'),
    more=main.querySelector('#more-contacts'), grid=main.querySelector('#contacts-table');
  bindResultKeys(grid,'.crm-person,.contact-tile');
  const contactName=c=>'<b dir="auto" title="'+esc(c.name)+'">'+esc(c.name)+'</b>';
  const feedback=main.querySelector('#contact-feedback');
  let items=[], cursor=null, request=0, timer, pageRead, profileRead;
  const routeSignal=routeReads.signal;
  routeSignal.addEventListener('abort', () => clearTimeout(timer), {once:true});
  if(contactFilters){
    search.value=contactFilters.q;
    for(const control of [stage,consent,segment]){
      const value=contactFilters[control.name];
      control.value=Array.from(control.options).some(option=>option.value===value) ? value : '';
    }
  }
  const currentBoard=()=>sessionStorage.getItem('labbily.contacts.view')==='board';
  main.querySelector('#contact-view-switch').replaceWith(viewSwitch(sv('طريقة العرض','Contact view'),
    [['list',sv('قائمة','List')],['board',sv('لوحة المراحل','Board')]].map(([mode,text])=>({
      id:'contacts-'+mode,text,selected:(mode==='board')===currentBoard(),
      choose:()=>{sessionStorage.setItem('labbily.contacts.view',mode);draw()}
    }))));
  const filters=()=>({q:search.value.trim(),stage:stage.value,consent:consent.value});
  async function load(append=false) {
    if(routeSignal.aborted) return;
    pageRead?.abort();
    pageRead=new AbortController();
    const current=++request, criteria=filters(), params=new URLSearchParams(criteria);
    if(append && cursor) params.set('before',cursor);
    more.disabled=true;
    grid.setAttribute('aria-busy','true');
    const pending=loadingStatus();
    // An empty result is still a rendered result. Retain it while filtering.
    const initial=current===1;
    if(!initial)grid.querySelector(':scope > .content-skeleton')?.remove();
    const skeleton=initial?contentSkeleton('contacts'):null;
    if(initial){grid.replaceChildren(skeleton);feedback.replaceChildren()}
    else feedback.replaceChildren(pending);
    try {
      const show=page=>{
        if(current!==request || !grid.isConnected) return;
        items=append ? items.concat(page.items) : page.items;
        cursor=page.next;
        more.hidden=!cursor;
        draw();
      };
      const page=await api('/v2/crm/contacts?'+params,{signal:pageRead.signal, onUpdate:append ? undefined : show});
      show(page);
    } catch (error) {
      if(current!==request || !grid.isConnected || error.name==='AbortError') return;
      feedback.innerHTML=errorState(error.message,button('contacts-retry',tr("إعادة المحاولة"),'light'));
      feedback.querySelector('button').onclick=()=>load(append).then(()=>{
        if(!feedback.querySelector('button') && grid.isConnected) grid.focus({preventScroll:true});
      });
    } finally {
      if(current===request) {
        skeleton?.remove();
        pending.remove();
        grid.removeAttribute('aria-busy');
        more.disabled=false;
      }
    }
  }
  // CRM-01: dragging a card moves the contact at once and rolls back if the server refuses.
  function bindBoardMoves(){
    let dragged=null;
    grid.querySelectorAll('.contact-tile[draggable=true]').forEach(tile=>{
      tile.ondragstart=event=>{dragged=tile.dataset.profile;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',dragged)};
      tile.ondragend=()=>{dragged=null;grid.querySelectorAll('.drop-target').forEach(x=>x.classList.remove('drop-target'))};
    });
    grid.querySelectorAll('[data-stage-drop]').forEach(column=>{
      column.ondragover=event=>{if(dragged){event.preventDefault();column.classList.add('drop-target')}};
      column.ondragleave=()=>column.classList.remove('drop-target');
      column.ondrop=async event=>{
        event.preventDefault();
        column.classList.remove('drop-target');
        const contact=items.find(c=>c.id===dragged), target=column.dataset.stageDrop;
        if(!contact || contact.stage===target) return;
        const before={stage:contact.stage,revision:contact.revision};
        contact.stage=target;draw();
        try{
          const result=await send('/v2/crm/contacts/'+encodeURIComponent(contact.id)+'/stage','PUT',{stage:target,revision:before.revision});
          contact.revision=result.revision;
          toast(sv('نُقلت جهة الاتصال إلى ','Moved to ')+stageName(target));
        }catch(error){
          Object.assign(contact,before);draw();
          toast(error.status===409?sv('تغيّرت جهة الاتصال؛ أعد التحميل ثم حاول مجددًا.','The contact changed; reload and try again.'):error.message);
        }
      };
    });
  }
  function draw() {
    const active=Object.values(filters()).some(Boolean);
    const board=currentBoard();
    for (const mode of ['list','board']) {
      main.querySelector('#contacts-'+mode).setAttribute('aria-pressed',String((mode==='board')===board));
    }
    const focused=document.activeElement?.closest('#contacts-table [data-profile]')?.dataset.profile;
    const blank=items.length ? '' : empty(active?tr("لا توجد نتائج مطابقة"):tr("لا توجد جهات اتصال"),active?tr("جرّب اسمًا أو رقم هاتف آخر."):tr("أضف أول عميل. رقم الهاتف وحده لا يعني موافقة تسويقية."),active?'search':'people');
    const count=main.querySelector('#contact-count');
    count.textContent=items.length+(cursor?'+':'');
    const stageIndex=id=>Math.max(0,stages.findIndex(s=>s[0]===id));
    const pill=id=>'<span class="stage-pill" data-stage="'+esc(id)+'" data-stage-n="'+stageIndex(id)+'">'+esc(stageName(id))+'</span>';
    const chips=tags=>tags?'<span class="crm-tags">'+String(tags).split(',').map(t=>t.trim()).filter(Boolean).slice(0,3).map(t=>'<span>'+esc(t)+'</span>').join('')+'</span>':'<span class="muted">—</span>';
    const avatar=name=>'<span class="crm-avatar" aria-hidden="true">'+esc([...String(name||'?').trim()][0]?.toUpperCase()||'?')+'</span>';
    grid.innerHTML=board ?'<div class="stage-board">'+stages.filter(([id])=>!stage.value||id===stage.value).map(([id,name])=>{
      const matches=items.filter(c=>c.stage===id);
      return '<section aria-label="'+esc(name)+'" data-stage-drop="'+esc(id)+'" data-stage-n="'+stageIndex(id)+'"><h3>'+esc(name)+' <small>'+matches.length+'</small></h3>'+matches.map(c=>'<div role="button" tabindex="0" class="contact-tile" draggable="'+editable+'" data-profile="'+esc(c.id)+'">'+avatar(c.name)+contactName(c)+'<small dir="ltr">'+esc(c.phone)+'</small>'+
        (c.tags?chips(c.tags):'')+'</div>').join('')+(matches.length?'':'<p class="stage-empty">'+sv('اسحب جهة اتصال إلى هنا','Drop a contact here')+'</p>')+'</section>';
    }).join('')+'</div>'+(!items.length ? blank : '') : items.length ? table([sv('جهة الاتصال','Contact'),tr("رقم التواصل"),sv('المرحلة','Stage'),tr("الوسوم"),tr("موافقة التسويق"),'<span class="visually-hidden">'+sv('إجراءات','Actions')+'</span>'],items.map(c=>
      '<tr><td class="table-title"><button type="button" class="crm-person" data-profile="'+esc(c.id)+'">'+avatar(c.name)+'<span>'+contactName(c)+'<small dir="ltr">'+esc(c.email||'')+'</small></span></button></td><td dir="ltr" class="crm-phone">'+esc(c.phone)+'</td><td>'+pill(c.stage)+'</td><td>'+chips(c.tags)+'</td><td><span class="consent-flag" data-ok="'+(c.marketing_consent?'1':'0')+'">'+
      (c.marketing_consent?tr("موافق"):tr("غير موافق / منسحب"))+'</span></td><td class="crm-row-actions"><button class="small light" data-consent="'+esc(c.id)+'">'+tr("الموافقة")+'</button></td></tr>')) :
      blank;
    if(focused) grid.querySelector(`[data-profile="${CSS.escape(focused)}"]`)?.focus({preventScroll:true});
    // Firefox starts no drag from a <button>, so a board tile is a focusable role=button opened with Enter or Space.
    grid.querySelectorAll('.contact-tile[role=button]').forEach(tile=>tile.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();tile.click()}});
    if(board && editable) bindBoardMoves();
    wireRows('data-profile',async id=>{
      profileRead?.abort();
      const read=profileRead=new AbortController();
      const c=items.find(x=>x.id===id),path='/v2/crm/contacts/'+encodeURIComponent(id);
      let history,attributes;
      try{
        [history,attributes]=await loadingLayer(main,'drawer',()=>Promise.all([api(path+'/history',{signal:read.signal}),api(path+'/fields',{signal:read.signal})]));
      }catch(error){
        if(error.name==='AbortError')return;
        throw error;
      }
      if(read.signal.aborted || !grid.isConnected || !items.some(item=>item===c) || dialog.open) return;
      // P8f: the profile opens as a side drawer so the list stays in view.
      const asDrawer=()=>{dialog.classList.add('drawer');dialog.addEventListener('close',()=>dialog.classList.remove('drawer'),{once:true})};
      const timeline='<section class="contact-activity"><h3>'+sv('سجل مراحل العميل','Stage activity')+'</h3>'+
        (history.length ? '<ol>'+history.map(h=>'<li>'+esc(stageName(h.stage))+' · <time datetime="'+esc(h.changed_at)+'">'+
          esc(date(h.changed_at))+'</time></li>').join('')+'</ol>' :
          '<p>'+sv('لا توجد تغييرات في المرحلة بعد.','No stage changes yet.')+'</p>')+'</section>';
      const summary='<p class="contact-profile-summary"><bdi>'+esc(c.phone||'—')+'</bdi><span>'+
        esc(stageName(c.stage))+'</span><span>'+esc(c.tags||'—')+'</span></p>';
      const extra=attributes.map(a=>editable?field('custom_'+a.id,a.name,a.kind,a.value||'',false):
        '<p>'+esc(a.name)+' · <bdi>'+esc(a.value||'—')+'</bdi></p>').join('');
      if(!editable) {
        dialog.innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+esc(c.name)+'</h2>'+
          button('close-contact-profile',tr("إغلاق"),'light')+'</div>'+summary+'<p><bdi>'+esc(c.email||'—')+'</bdi></p>'+extra+timeline;
        dialog.querySelector('button').onclick=()=>dialog.close();
        asDrawer();
        dialog.showModal();
        return;
      }
      const conversations=disclosure(sv('المحادثات المرتبطة','Linked conversations'),
        '<div id="crm-conversations"></div>','contact-activity')+
        disclosure(sv('الملاحظات الداخلية','Internal notes'),'<div id="crm-notes"></div>','contact-activity')+
        disclosure(sv('المهام','Tasks'),'<div id="crm-tasks"></div>','contact-activity');
      modal(c.name,summary+select('stage',sv('مرحلة العميل','Lifecycle stage'),stages,c.stage)+
        field('email',sv('البريد','Email'),'email',c.email,false)+field('tags',tr("الوسوم"),'text',c.tags,false)+
        (me.role==='sales'?'':select('delivery',sv('الرسائل الصادرة','Outbound messages'),[['allow',sv('مسموحة','Allowed')],
          ['block',sv('محظورة','Blocked')]],c.blocked?'block':'allow'))+extra+timeline+conversations,
        ({delivery,stage,email,tags,...d})=>send(path,'PUT',{stage,email,tags,
          custom:Object.fromEntries(attributes.map(a=>[a.id,d['custom_'+a.id]])),...(delivery?{blocked:delivery==='block'}:{}),
          revision:c.revision}));
      asDrawer();
      const region=dialog.querySelector('#crm-conversations');
      if(['admin','supervisor'].includes(me.role)){
        const archive=document.createElement('button');
        archive.type='button';archive.className='light';
        const update=()=>archive.textContent=c.archive_state==='archive'?sv('استعادة جهة الاتصال','Restore contact'):sv('أرشفة جهة الاتصال','Archive contact');
        archive.onclick=async()=>{
          archive.disabled=true;
          try{
            const result=await send(path+'/archive','PUT',{archived:c.archive_state!=='archive'});
            c.archive_state=result.archived?'archive':'restore';
            if(archive.isConnected)update();
          }catch(error){if(archive.isConnected)toast(sv('تعذّر تحديث الأرشفة','Could not update archive status'),'error');}
          finally{archive.disabled=false;}
        };
        update();dialog.querySelector('.contact-profile-summary').after(archive);
      }
      const details=region.closest('details');
      let loading=false,loaded=false;
      async function loadConversations(){
        if(loading || loaded || !details.open) return;
        loading=true;
        region.replaceChildren(contentSkeleton('popup'));
        try{
          const tickets=await api(path+'/conversations');
          if(!region.isConnected)return;
          region.innerHTML=tickets.length ? '<ul>'+tickets.map(ticket=>'<li><a href="/app/inbox?ticket='+
            encodeURIComponent(ticket.id)+'">'+channelBadge(ticket.channel)+' '+esc(channelName(ticket.channel))+' · '+ss(ticket.status)+'</a> · '+
            esc(ticket.assignee||sv('غير مسند','Unassigned'))+' · <bdi>'+epoch(ticket.updated_at)+'</bdi></li>').join('')+'</ul>' :
            '<p>'+sv('لا توجد محادثات مرتبطة ضمن صلاحياتك.','No linked conversations within your access.')+'</p>';
          loaded=true;
        }catch(error){
          if(error.name==='AbortError' || !region.isConnected)return;
          region.innerHTML=errorState(error,button('retry-crm-conversations',tr("إعادة المحاولة"),'light'));
          region.querySelector('button').onclick=loadConversations;
        }finally{loading=false}
      }
      details.ontoggle=loadConversations;
      contactNotes(dialog.querySelector('#crm-notes'),path);
      contactTasks(dialog.querySelector('#crm-tasks'),id);
    });
    wireRows('data-consent',id=>{
      const c=items.find(x=>x.id===id);
      modal(tr("موافقة ")+c.name,select('marketing_consent',tr("حالة الموافقة"),[['no',tr("غير موافق / انسحاب")],['yes',tr("موافقة موثقة")]],c.marketing_consent?'yes':'no')+
        area('consent_source',tr("نص الموافقة ومصدر إثباتها"),c.consent_source,false),d=>send('/contacts/'+id+'/consent','PATCH',{...d,marketing_consent:d.marketing_consent==='yes'}));
    });
  }
  const customers=main.querySelector('#contact-customers');
  customers.setAttribute('aria-pressed',String(stage.value==='customer'));
  customers.onclick=()=>{
    stage.value=stage.value==='customer'?'':'customer';
    segment.value='';
    change();
  };
  function change(delay=0) {
    customers.setAttribute('aria-pressed',String(stage.value==='customer'));
    contactFilters={...filters(),segment:segment.value};
    pageRead?.abort();
    profileRead?.abort();
    ++request; clearTimeout(timer); more.hidden=true; feedback.replaceChildren();
    timer=setTimeout(()=>load().catch(e=>toast(e.message)),delay);
  }
  search.oninput=()=>{segment.value='';change(180)};
  stage.onchange=consent.onchange=()=>{segment.value='';change()};
  segment.onchange=()=>{
    const f=settings.segments.find(s=>s.id===segment.value)?.filters || {};
    search.value=f.q||'';stage.value=f.stage||'';consent.value=f.consent||'';change();
  };
  more.onclick=()=>load(true).catch(e=>toast(e.message));
  if(editable) main.querySelector('#save-segment').onclick=()=>modal(sv('حفظ الشريحة','Save segment'),
    field('name',sv('اسم الشريحة','Segment name')),d=>send('/v2/crm/segments','POST',{...d,filters:filters()}));
  if(admin) {
    main.querySelector('#export-csv').onclick=()=>{
      const params=new URLSearchParams(filters());
      location.assign('/api/v2/crm/contacts/export?'+params);
    };
    main.querySelector('#add-stage').onclick=()=>modal(sv('مرحلة جديدة','New stage'),field('name',sv('اسم المرحلة','Stage name')),d=>send('/v2/crm/stages','POST',d));
    main.querySelector('#import-csv').onclick=openContactImport;
  }
  main.querySelector('#add-contact').onclick=()=>modal(tr("عميل جديد"),field('name',tr("اسم العميل"))+field('phone',tr("رقم دولي"),'tel')+
    field('tags',tr("الوسوم — اختياري"),'text','',false)+tMarkup("<p class=\"full micro\">يضاف العميل دون موافقة تسويقية افتراضيًا. سجّل الموافقة لاحقًا عند توفر إثباتها.</p>"),d=>send('/contacts','POST',d));
  // The inbox links here with ?q=<phone>&profile=<id> to open one contact's full profile.
  const deep=new URL(location.href).searchParams;
  if(deep.get('q')) search.value=deep.get('q').slice(0,100);
  await load();
  const wanted=deep.get('profile');
  if(wanted) main.querySelector(`[data-profile="${CSS.escape(wanted)}"]`)?.click();
}

// CRM-07: internal notes with one level of replies; they never reach the customer.
function contactNotes(region,path){
  const details=region.closest('details');
  async function load(){
    region.replaceChildren(contentSkeleton('popup'));
    try{
      const notes=await api(path+'/notes');
      if(!region.isConnected) return;
      const top=notes.filter(n=>!n.parent_id);
      const item=n=>'<li><p dir="auto">'+esc(n.body)+'</p><small><bdi>'+esc(n.author||'—')+'</bdi> · '+esc(new Date(n.created_at).toLocaleString(LANG==='en'?'en':'ar',{timeZone:orgZone()}))+
        (n.author_id===me.id||['admin','supervisor'].includes(me.role)?' · <button type="button" class="link-button" data-note-delete="'+esc(n.id)+'">'+sv('حذف','Delete')+'</button>':'')+
        (!n.parent_id?' · <button type="button" class="link-button" data-note-reply="'+esc(n.id)+'">'+sv('رد','Reply')+'</button>':'')+'</small>'+
        (!n.parent_id?'<ul>'+notes.filter(r=>r.parent_id===n.id).map(item).join('')+'</ul>':'')+'</li>';
      region.innerHTML=(top.length?'<ul class="contact-notes">'+top.map(item).join('')+'</ul>':'<p>'+sv('لا توجد ملاحظات بعد.','No notes yet.')+'</p>')+
        '<div class="contact-note-form"><input type="hidden" data-note-parent value=""><label class="field full">'+sv('ملاحظة داخلية جديدة','New internal note')+
        '<textarea data-note-body maxlength="4000" rows="2"></textarea></label><p class="micro" data-note-replying hidden></p><button type="button" class="light small" data-note-save>'+sv('حفظ الملاحظة','Save note')+'</button></div>';
      const body=region.querySelector('[data-note-body]'), parent=region.querySelector('[data-note-parent]'), replying=region.querySelector('[data-note-replying]');
      region.querySelectorAll('[data-note-reply]').forEach(b=>b.onclick=()=>{parent.value=b.dataset.noteReply;replying.hidden=false;replying.textContent=sv('رد على ملاحظة','Replying to a note');body.focus()});
      region.querySelectorAll('[data-note-delete]').forEach(b=>b.onclick=async()=>{
        try{await api(path+'/notes/'+encodeURIComponent(b.dataset.noteDelete),{method:'DELETE'});await load()}catch(error){toast(error.message)}
      });
      region.querySelector('[data-note-save]').onclick=async()=>{
        if(!body.value.trim()) return;
        try{await send(path+'/notes','POST',{body:body.value,parent_id:parent.value});await load()}catch(error){toast(error.message)}
      };
    }catch(error){
      if(region.isConnected) region.innerHTML=errorState(error);
    }
  }
  let started=false;
  details.addEventListener('toggle',()=>{if(details.open&&!started){started=true;load()}});
}

// CRM-08: tasks of one contact; done and cancelled remain visible, delete removes the task.
function contactTasks(region,contactId){
  const details=region.closest('details');
  const labels={open:sv('مفتوحة','Open'),done:sv('منجزة','Done'),cancelled:sv('ملغاة','Cancelled')};
  async function load(){
    region.replaceChildren(contentSkeleton('popup'));
    try{
      const scope=['admin','supervisor'].includes(me.role)?'team':'mine';
      const tasks=await api('/tasks?scope='+scope+'&contact_id='+encodeURIComponent(contactId));
      if(!region.isConnected) return;
      region.innerHTML=(tasks.length?'<ul class="contact-notes">'+tasks.map(t=>'<li><p dir="auto">'+esc(t.title)+'</p><small>'+esc(labels[t.status]||t.status)+' · <bdi>'+esc(date(t.due_at))+'</bdi> · <bdi>'+esc(t.owner_name)+'</bdi>'+
        (t.status==='open'?' · <button type="button" class="link-button" data-task-status="done" data-task="'+esc(t.id)+'">'+sv('إنجاز','Complete')+'</button> · <button type="button" class="link-button" data-task-status="cancelled" data-task="'+esc(t.id)+'">'+sv('إلغاء','Cancel')+'</button>':'')+
        '</small></li>').join('')+'</ul>':'<p>'+sv('لا توجد مهام لهذه الجهة.','No tasks for this contact.')+'</p>')+
        '<div class="contact-note-form"><label class="field">'+sv('مهمة جديدة','New task')+'<input data-task-title maxlength="200"></label><label class="field">'+sv('الاستحقاق','Due')+'<input type="datetime-local" data-task-due></label><button type="button" class="light small" data-task-add>'+sv('إضافة مهمة','Add task')+'</button></div>';
      region.querySelectorAll('[data-task-status]').forEach(b=>b.onclick=async()=>{
        try{await send('/tasks/'+encodeURIComponent(b.dataset.task),'PATCH',{status:b.dataset.taskStatus});await load()}catch(error){toast(error.message)}
      });
      region.querySelector('[data-task-add]').onclick=async()=>{
        const title=region.querySelector('[data-task-title]').value.trim(), due=region.querySelector('[data-task-due]').value;
        if(!title||!due){toast(sv('أدخل عنوان المهمة وموعدها.','Enter a task title and due time.'));return}
        try{await send('/tasks','POST',{title,due_at:new Date(wallInstant(due)).toISOString(),contact_id:contactId});await load()}catch(error){toast(error.message)}
      };
    }catch(error){
      if(region.isConnected) region.innerHTML=errorState(error);
    }
  }
  let started=false;
  details.addEventListener('toggle',()=>{if(details.open&&!started){started=true;load()}});
}

function openContactImport() {
  let reviewed=null;
  const title=sv('استيراد عملاء من CSV','Import contacts from CSV');
  modal(title,'<label class="field full">'+sv('اختر ملفًا يتضمن name وphone وعمود tags اختياريًا، حتى 100 صف.','Choose a file with name, phone and optional tags, up to 100 rows.')+
    '<input type="file" accept=".csv,text/csv" required></label><button type="button" id="preview-import" class="light">'+sv('معاينة الصفوف','Preview rows')+'</button><div class="full" id="import-results" aria-live="polite"></div>',
    async()=>{if(!reviewed)throw new Error(sv('عاين الصفوف أولًا','Preview the rows first'));const r=await send('/v2/crm/import','POST',{csv_text:reviewed,apply:true});toast(sv('تمت الإضافة','Added')+' '+r.added+' · '+sv('تم التخطي','Skipped')+' '+r.skipped)});
  const input=dialog.querySelector('[type=file]'), results=dialog.querySelector('#import-results'), save=dialog.querySelector('[type=submit]');
  save.disabled=true;
  input.onchange=()=>{reviewed=null;save.disabled=true;results.replaceChildren()};
  dialog.querySelector('#preview-import').onclick=async()=>{
    const file=input.files[0];
    if(!file)return;
    try {
      if(file.size>60000)throw new Error(sv('الملف كبير. قسّمه إلى ملفات أصغر.','File too large. Split it into smaller files.'));
      const csv_text=await file.text(), preview=await send('/v2/crm/import','POST',{csv_text});
      if(input.files[0]!==file||!input.isConnected)return;
      const labels={ready:sv('جاهز','Ready'),duplicate:sv('مكرر','Duplicate'),invalid:sv('غير صالح','Invalid')};
      results.innerHTML=table([sv('الصف','Row'),tr("العميل"),tr("رقم التواصل"),sv('النتيجة','Result')],preview.rows.map(r=>'<tr><td>'+r.row+'</td><td>'+esc(r.name||'—')+'</td><td>'+esc(r.phone||'—')+'</td><td>'+labels[r.status]+'</td></tr>'));
      if(!preview.rows.some(r=>r.status==='invalid')&&preview.rows.some(r=>r.status==='ready')){reviewed=csv_text;save.disabled=false}
    } catch(e){results.textContent=e.message}
  };
}
