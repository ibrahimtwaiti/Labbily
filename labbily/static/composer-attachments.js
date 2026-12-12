'use strict';
// R12.2 composer attachments. The paperclip opens the file picker; each file is hashed, authorised by the server,
// PUT straight to private storage with real XHR progress, validated server-side and then waits in the draft until the
// agent presses Send. Files belong to one conversation: the tray state is keyed by ticket, so switching conversations
// never carries a file across, and an upload that is still running finishes for the conversation that started it.

const attachmentTrays=new Map();
const MIME_ALIASES={'image/jpg':'image/jpeg','audio/mp3':'audio/mpeg','audio/x-m4a':'audio/mp4','audio/m4a':'audio/mp4','audio/wave':'audio/wav','audio/x-wav':'audio/wav','audio/vnd.wave':'audio/wav','audio/opus':'audio/ogg','audio/x-aac':'audio/aac'};
const EXTENSION_TYPES={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',mp4:'video/mp4','3gp':'video/3gpp',mov:'video/quicktime',webm:'video/webm',
 mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',amr:'audio/amr',ogg:'audio/ogg',opus:'audio/ogg',wav:'audio/wav',txt:'text/plain',pdf:'application/pdf',
 doc:'application/msword',xls:'application/vnd.ms-excel',ppt:'application/vnd.ms-powerpoint',
 docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
const ATTACHMENT_ICONS={image:'image',video:'play',audio:'microphone',document:'file-text'};

function attachmentType(file){
 const declared=(file.type||'').split(';')[0].trim().toLowerCase();
 const type=MIME_ALIASES[declared]||declared;
 if(type&&type!=='application/octet-stream')return type;
 return EXTENSION_TYPES[(file.name||'').split('.').pop().toLowerCase()]||'';
}
function attachmentKind(mime){return ['image','video','audio'].find(kind=>mime.startsWith(kind+'/'))||'document'}
// Sizes and percentages are left-to-right runs inside Arabic sentences: isolate them so the order never flips.
const ltr=value=>'\u2066'+value+'\u2069';
function fileSize(bytes){
 const units=[[1024*1024*1024,'GB'],[1024*1024,'MB'],[1024,'KB']];
 const [size,unit]=units.find(([n])=>bytes>=n)||[1,'B'];
 const value=bytes/size;
 return ltr((value>=100||size===1?Math.round(value):Math.round(value*10)/10)+' '+unit);
}
function attachmentDuration(seconds){
 if(seconds<60)return sv(`${seconds} ث`,`${seconds} s`);
 const minutes=Math.ceil(seconds/60);
 return sv(`${minutes} د`,`${minutes} min`);
}
// The server's copy of the channel table decides; the browser only refuses early what the server would refuse.
function attachmentRule(rules,purpose,mime){
 const table=(rules||{})[purpose==='note'?'note':'reply']||{};
 const kind=attachmentKind(mime);
 return table[kind]?.[mime]?{kind,limit:table[kind][mime]}:null;
}
function attachmentAccept(rules,purpose){
 const table=(rules||{})[purpose==='note'?'note':'reply']||{};
 const types=Object.values(table).flatMap(kinds=>Object.keys(kinds));
 const extensions=Object.entries(EXTENSION_TYPES).filter(([,type])=>types.includes(type)).map(([ext])=>'.'+ext);
 return [...types,...extensions].join(',');
}
async function attachmentDigest(file){
 const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
 return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function attachmentThumb(file){
 if(!/^image\/(png|jpeg)$/.test(file.type)||file.size>16*1024*1024||typeof createImageBitmap!=='function')return '';
 try{
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,80/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  return canvas.toDataURL('image/jpeg',.72);
 }catch{return ''}
}
// The attachment requests bypass the page activity indicator: the tray shows its own state for each file.
const attachmentRequest=(path,method)=>requestJson(path,{method,body:'{}'});

function attachmentTray(ticket){
 if(!attachmentTrays.has(ticket)){
  attachmentTrays.set(ticket,{ticket,items:[],listeners:new Set()});
  // Old empty trays are dropped; a tray with files stays until its files are sent or removed.
  for(const [key,tray] of attachmentTrays) if(attachmentTrays.size>20&&!tray.items.length&&key!==ticket) attachmentTrays.delete(key);
 }
 return attachmentTrays.get(ticket);
}
function notifyTray(tray,item){tray.listeners.forEach(listener=>listener(item))}
const RETRYABLE=new Set([0,408,409,425,429,500,502,503,504]);

function addAttachment(tray,file,{purpose,rules,held=false}){
 const mime=attachmentType(file);
 const item={key:crypto.randomUUID(),file,name:file.name||sv('ملف','File'),size:file.size,mime,kind:attachmentKind(mime),purpose,held,
  state:'preparing',loaded:0,id:'',thumb:'',sendKey:crypto.randomUUID(),error:'',retryable:false,waiters:[]};
 const rule=attachmentRule(rules,purpose,mime);
 if(!mime||!rule){
  item.state='failed';item.error=sv('هذه القناة لا تستقبل هذا النوع من الملفات.','This channel does not accept this file type.');
 }else if(file.size>rule.limit){
  item.state='failed';item.error=sv(`الحد الأقصى لهذا النوع ${fileSize(rule.limit)}.`,`The limit for this type is ${fileSize(rule.limit)}.`);
 }else if(!file.size){
  item.state='failed';item.error=sv('الملف فارغ.','The file is empty.');
 }
 tray.items.push(item);
 notifyTray(tray);
 if(item.state!=='failed'){
  attachmentThumb(file).then(thumb=>{if(thumb){item.thumb=thumb;notifyTray(tray,item)}});
  runAttachment(tray,item);
 }else settleAttachment(item);
 return item;
}
function settleAttachment(item){
 const waiters=item.waiters;item.waiters=[];
 for(const [resolve,reject] of waiters) item.state==='ready'?resolve(item.id):reject(Object.assign(new Error(item.error||sv('أُلغي الرفع.','The upload was cancelled.')),{handled:true}));
}
function whenAttachmentReady(item){
 if(item.state==='ready')return Promise.resolve(item.id);
 if(item.state==='failed'||item.cancelled)return Promise.reject(Object.assign(new Error(item.error),{handled:true}));
 return new Promise((resolve,reject)=>item.waiters.push([resolve,reject]));
}
function failAttachment(tray,item,error){
 if(item.cancelled)return;
 item.state='failed';item.xhr=null;
 item.retryable=RETRYABLE.has(error.status??0)&&error.code!=='upload_not_pending';
 item.error=error.message||sv('تعذر رفع الملف.','The file could not be uploaded.');
 notifyTray(tray,item);settleAttachment(item);
}
// Upload stages: preparing (SHA-256 in the browser) -> uploading (direct PUT, XHR progress) -> checking (server-side
// file validation and release; no malware scan) -> ready. A retry resumes the stage that failed: a check retry never
// uploads again.
async function runAttachment(tray,item){
 const live=()=>!item.cancelled&&tray.items.includes(item);
 try{
  if(item.stage!=='complete'){
   item.state='preparing';item.loaded=0;notifyTray(tray,item);
   if(!item.sha)item.sha=await attachmentDigest(item.file);
   if(!live())return;
   if(item.id){const old=item.id;item.id='';attachmentRequest('/v2/uploads/'+encodeURIComponent(old),'DELETE').catch(()=>{})}
   const grant=await requestJson('/v2/tickets/'+encodeURIComponent(tray.ticket)+'/uploads',{method:'POST',
    body:JSON.stringify({mime_type:item.mime,size_bytes:item.size,sha256:item.sha,purpose:item.purpose})});
   item.id=grant.id;
   if(!live()){attachmentRequest('/v2/uploads/'+encodeURIComponent(grant.id),'DELETE').catch(()=>{});return}
   item.state='uploading';item.started=performance.now();notifyTray(tray,item);
   await putAttachment(tray,item,grant);
   if(!live())return;
   item.stage='complete';
  }
  item.state='checking';notifyTray(tray,item);
  await attachmentRequest('/v2/uploads/'+encodeURIComponent(item.id)+'/complete','POST');
  if(!live())return;
  item.state='ready';item.error='';notifyTray(tray,item);settleAttachment(item);
 }catch(error){
  // A rejected file cannot be retried; an expired or interrupted upload starts again from the authorisation.
  if(error.code==='upload_not_pending'||error.code==='upload_incomplete')item.stage='';
  failAttachment(tray,item,error);
 }
}
function putAttachment(tray,item,grant){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest();item.xhr=xhr;
  xhr.open(grant.method||'PUT',grant.url);
  for(const [name,value] of Object.entries(grant.headers||{}))xhr.setRequestHeader(name,value);
  let frame=0;
  xhr.upload.onprogress=event=>{
   item.loaded=event.loaded;
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;notifyTray(tray,item)});
  };
  xhr.onload=()=>{item.xhr=null;if(xhr.status>=200&&xhr.status<300){item.loaded=item.size;resolve()}
   else reject(Object.assign(new Error(sv('رفض التخزين الملف. أعد المحاولة.','Storage refused the file. Try again.')),{status:xhr.status===403?409:xhr.status}))};
  xhr.onerror=()=>{item.xhr=null;reject(Object.assign(new Error(sv('انقطع الاتصال أثناء الرفع. أعد المحاولة.','The connection dropped during the upload. Try again.')),{status:0}))};
  xhr.onabort=()=>{item.xhr=null;reject(Object.assign(new Error(sv('أُلغي الرفع.','The upload was cancelled.')),{status:-1}))};
  xhr.send(item.file);
 });
}
function cancelAttachment(tray,item){
 item.cancelled=true;item.xhr?.abort();
 tray.items=tray.items.filter(x=>x!==item);
 if(item.id&&item.state!=='sent')attachmentRequest('/v2/uploads/'+encodeURIComponent(item.id),'DELETE').catch(()=>{});
 notifyTray(tray);settleAttachment(item);
}
function retryAttachment(tray,item){
 if(item.state!=='failed'||!item.retryable)return;
 item.error='';item.cancelled=false;runAttachment(tray,item);
}
// A file that went out in a message leaves the tray without a delete: the message now owns it.
function releaseAttachment(tray,item){item.state='sent';tray.items=tray.items.filter(x=>x!==item);notifyTray(tray)}

function attachmentStatus(item){
 if(item.state==='failed')return item.error;
 if(item.state==='preparing')return sv('جارٍ التحضير…','Preparing…');
 if(item.state==='checking')return sv('جارٍ التحقق من الملف…','Checking the file…');
 if(item.state==='ready')return sv('جاهز','Ready')+' · '+fileSize(item.size);
 const percent=Math.floor(item.loaded*100/Math.max(1,item.size)), left=item.size-item.loaded;
 const parts=[ltr(percent+'%'),sv(`${fileSize(item.loaded)} من ${fileSize(item.size)}`,`${fileSize(item.loaded)} of ${fileSize(item.size)}`),sv(`متبقٍ ${fileSize(left)}`,`${fileSize(left)} left`)];
 // ETA only once the measured rate is meaningful: at least a second and 5% of the file in.
 const elapsed=(performance.now()-item.started)/1000;
 if(elapsed>=1&&item.loaded>=item.size*.05&&left>0){
  const seconds=Math.max(1,Math.round(left/(item.loaded/elapsed)));
  parts.push(sv(`نحو ${attachmentDuration(seconds)}`,`about ${attachmentDuration(seconds)}`));
 }
 return parts.join(' · ');
}
function attachmentRow(item){
 const row=document.createElement('div');
 row.className='composer-file';row.setAttribute('role','listitem');row.dataset.key=item.key;
 row.innerHTML=`<span class="composer-file-thumb" aria-hidden="true"></span><span class="composer-file-text"><span class="composer-file-name"></span><small class="composer-file-status"></small></span><progress class="composer-file-progress" max="100"></progress><span class="composer-file-actions"></span>`;
 return row;
}
function paintAttachment(row,item,locked){
 row.dataset.state=item.state;row.dataset.purpose=item.purpose;
 const thumb=row.querySelector('.composer-file-thumb');
 const art=item.thumb?`<img src="${item.thumb}" alt="">`:icon(ATTACHMENT_ICONS[item.kind]||'file-text');
 if(thumb.dataset.art!==(item.thumb?'img':item.kind)){thumb.innerHTML=art;thumb.dataset.art=item.thumb?'img':item.kind}
 const name=row.querySelector('.composer-file-name');
 if(name.textContent!==item.name){name.textContent=item.name;name.title=item.name}
 row.querySelector('.composer-file-status').textContent=attachmentStatus(item);
 const bar=row.querySelector('.composer-file-progress');
 bar.hidden=!['preparing','uploading','checking'].includes(item.state);
 if(item.state==='uploading')bar.value=Math.floor(item.loaded*100/Math.max(1,item.size));else bar.removeAttribute('value');
 bar.setAttribute('aria-label',sv('تقدم رفع ','Upload progress for ')+item.name);
 const actions=row.querySelector('.composer-file-actions');
 const signature=item.state+(item.retryable?'r':'')+(locked?'l':'');
 if(actions.dataset.signature===signature)return;
 actions.dataset.signature=signature;
 const busy=['preparing','uploading','checking'].includes(item.state);
 const remove=busy?sv('إلغاء رفع ','Cancel upload of '):sv('إزالة ','Remove ');
 actions.innerHTML=(item.state==='failed'&&item.retryable?`<button type="button" class="ws-icon-button" data-file-retry aria-label="${esc(sv('إعادة رفع ','Retry ')+item.name)}" title="${sv('إعادة المحاولة','Retry')}">${icon('undo')}</button>`:'')+
  `<button type="button" class="ws-icon-button" data-file-remove aria-label="${esc(remove+item.name)}" title="${busy?sv('إلغاء','Cancel'):sv('إزالة','Remove')}"${locked?' disabled':''}>${icon('close')}</button>`;
}

// Mounts the paperclip, drag and drop and paste on one composer. Returns the queue the send handler drains.
function mountAttachments(form,{ticket,rules,direction}){
 const tray=attachmentTray(ticket);
 const list=document.createElement('div');
 list.className='composer-files';list.setAttribute('role','list');list.setAttribute('aria-label',sv('المرفقات','Attachments'));
 const announcer=document.createElement('span');announcer.className='visually-hidden';announcer.setAttribute('aria-live','polite');
 form.querySelector('.reply-target').after(list,announcer);
 const picker=document.createElement('input');
 picker.type='file';picker.multiple=true;picker.hidden=true;picker.tabIndex=-1;picker.setAttribute('aria-hidden','true');
 form.append(picker);
 const body=form.elements.body;
 let locked=false;
 const purpose=()=>direction()==='note'?'note':'reply';
 const visible=()=>tray.items.filter(item=>!item.held);
 function paint(changed){
  if(!list.isConnected){tray.listeners.delete(paint);return}
  const items=visible(), rows=new Map([...list.children].map(row=>[row.dataset.key,row]));
  if(changed&&rows.has(changed.key)){paintAttachment(rows.get(changed.key),changed,locked)}
  else{
   for(const [key,row] of rows) if(!items.some(item=>item.key===key)) row.remove();
   items.forEach((item,index)=>{
    const row=rows.get(item.key)||attachmentRow(item);
    if(list.children[index]!==row)list.insertBefore(row,list.children[index]||null);
    paintAttachment(row,item,locked);
   });
  }
  list.hidden=!items.length;
  // Text is optional once a file is attached; the browser's own required check would block an attachment-only send.
  body.required=!items.length;
  if(changed&&['ready','failed'].includes(changed.state)&&!changed.held)
   announcer.textContent=changed.name+': '+(changed.state==='ready'?sv('جاهز للإرسال','ready to send'):changed.error);
 }
 tray.listeners.add(paint);
 function add(files,options={}){
  return [...files].map(file=>addAttachment(tray,file,{purpose:purpose(),rules,...options}));
 }
 picker.onchange=()=>{add(picker.files);picker.value='';body.focus()};
 list.addEventListener('click',event=>{
  const row=event.target.closest('.composer-file');if(!row)return;
  const item=tray.items.find(x=>x.key===row.dataset.key);if(!item)return;
  if(event.target.closest('[data-file-retry]'))retryAttachment(tray,item);
  else if(event.target.closest('[data-file-remove]')){cancelAttachment(tray,item);body.focus()}
 });
 form.addEventListener('dragover',event=>{if(!event.dataTransfer?.types.includes('Files'))return;event.preventDefault();form.classList.add('drag-over')});
 form.addEventListener('dragleave',event=>{if(!form.contains(event.relatedTarget))form.classList.remove('drag-over')});
 form.addEventListener('drop',event=>{
  form.classList.remove('drag-over');
  if(!event.dataTransfer?.files.length)return;
  event.preventDefault();add(event.dataTransfer.files);body.focus();
 });
 // A pasted screenshot becomes an attachment; pasted text keeps its normal behaviour.
 body.addEventListener('paste',event=>{
  const files=[...(event.clipboardData?.files||[])].filter(file=>file.type.startsWith('image/'));
  if(!files.length)return;
  if(!event.clipboardData.getData('text/plain'))event.preventDefault();
  add(files.map((file,index)=>file.name&&file.name!=='image.png'?file:new File([file],`${sv('صورة ملصقة','Pasted image')} ${index+1}.${file.type==='image/jpeg'?'jpg':'png'}`,{type:file.type})));
 });
 paint();
 return {
  pick(){picker.accept=attachmentAccept(rules,purpose());picker.click()},
  // Only offer the paperclip where the current mode accepts at least one file type.
  available:()=>Object.keys((rules||{})[purpose()]||{}).length>0,
  add,
  items:visible,
  ready:item=>whenAttachmentReady(item),
  release:item=>releaseAttachment(tray,item),
  discard:item=>cancelAttachment(tray,item),
  lock(value){locked=value;tray.items.forEach(item=>{const row=list.querySelector(`[data-key="${item.key}"]`);if(row)paintAttachment(row,item,locked)})},
 };
}
