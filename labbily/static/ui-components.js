'use strict';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const workspaceIcons = Object.freeze({
  overview: 'dashboard',
  setup: 'setup-checklist',
  inbox: 'messages',
  contacts: 'contacts',
  lifecycle: 'lifecycle',
  tasks: 'calendar',
  requests: 'customer-support',
  projects: 'project-folder',
  tenants: 'organization',
  channels: 'cable',
  integrations: 'integrations',
  agents: 'ai-assistant',
  workflows: 'workflow',
  campaigns: 'campaigns',
  agentpolicy: 'agent-access',
  metadata: 'catalog',
  reports: 'analytics',
  audit: 'history',
  team: 'team',
  settings: 'settings',
  account: 'user-profile',
  privacy: 'privacy-lock',
  privacyops: 'mail-jobs',
  content: 'site-editor',
  billing: 'credit-card',
  commerce: 'plans',
  operations: 'pulse',
  support: 'help-center',
});
const settingIcons = Object.freeze({
  account: 'contacts',
  organization: 'organization',
  members: 'user-profile',
  teams: 'team',
  access: 'security',
  hours: 'clock',
  stages: 'lifecycle',
  fields: 'custom-fields',
  tags: 'catalog',
  replies: 'quick-reply',
  notifications: 'notifications',
  templates: 'file-text',
  library: 'book-open',
  costs: 'receipt',
  'ai-costs': 'ai-assistant',
  'api-keys': 'api-connection',
  webhooks: 'cable',
  webchat: 'chat',
  'wa-widget': 'site-editor',
  audit: 'history',
  billing: 'credit-card',
  channels: 'integrations',
  'lead-forms': 'customers',
  metadata: 'pulse',
  privacy: 'privacy-lock',
});
// Text arrow for flow notation ("No match → Finish"): it follows the reading direction.
const flowArrow=()=>document.documentElement.dir==='rtl'?'←':'→';
// Compatibility names used by the public marketing pages.
const iconAliases = Object.freeze({grid:'dashboard', trend:'analytics', people:'team', layers:'workflow', link:'integrations'});
function icon(name) {
  const symbol = Object.hasOwn(iconAliases, name) ? iconAliases[name] : name;
  if (!symbol || !/^[a-z][a-z0-9-]*$/.test(symbol)) return '';
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" data-icon="${symbol}"><use href="/static/labbily/icons/sprite.svg#${symbol}"></use></svg>`;
}
const field=(name,label,type='text',value='',required=true)=>`<label class="field">${esc(label)}<input name="${esc(name)}" ${['url','email'].includes(type)?'dir="ltr"':''} type="${type}" value="${esc(value)}" ${required?'required':''} ${type==='password'?'minlength="12" maxlength="128" autocomplete="new-password"':''} ${type==='tel'?'dir="ltr" placeholder="+966…"':''} ${type==='number'?'step="0.01" min="0"':''} ${type!=='password'?'maxlength="400"':''}></label>`;
const area=(name,label,value='',required=true)=>`<label class="field full">${esc(label)}<textarea dir="auto" name="${esc(name)}" ${required?'required':''} maxlength="4000">${esc(value)}</textarea></label>`;
function uiSelect(name,label,options,value='') {
  const choices=options.map(([key,text])=>
    `<option value="${esc(key)}"${key===value?' selected':''}>${esc(text)}</option>`).join('');
  return `<label class="field">${esc(label)}<select name="${esc(name)}">${choices}</select></label>`;
}
// P10.5 people picker: a searchable V3 select with an avatar and a role line per person. Without `none` the empty
// value is a hidden "nobody" option the user clears back to (button, Delete or Backspace) instead of a "—" row.
function peopleSelect(name,label,people,value='',{placeholder='',none=''}={}) {
  const empty=none?`<option value="">${esc(none)}</option>`:'<option value="" hidden></option>';
  const choices=people.map(p=>`<option value="${esc(p.id)}" data-avatar="${esc(p.name)}"${p.description?` data-description="${esc(p.description)}"`:''}${p.id===value?' selected':''}>${esc(p.name)}</option>`).join('');
  return `<label class="field">${esc(label)}<select name="${esc(name)}" data-search${none?'':' data-clearable'}${placeholder?` data-placeholder="${esc(placeholder)}"`:''}>${empty}${choices}</select></label>`;
}
// P8k: original state artwork drawn inline so it follows the workspace theme (light, dark) and the screen it explains.
const stateScenes={
 inbox:'<path class="b" d="M16 46 26 30h44l10 16v14q0 6-6 6H22q-6 0-6-6z"/><path class="a" d="M16 46h18l5 7h18l5-7h18v14q0 6-6 6H22q-6 0-6-6z"/><path class="b" d="M40 8h24q5 0 5 5v10q0 5-5 5h-8l-7 6v-6h-9q-5 0-5-5V13q0-5 5-5z"/><path class="m" d="M43 15h17m-17 6h10"/><path class="g" d="M43 59h10"/>',
 search:'<rect class="b" x="14" y="14" width="50" height="50" rx="7"/><path class="m" d="M23 26h30m-30 9h22m-22 9h26m-26 9h14"/><circle class="b" cx="62" cy="48" r="13"/><circle class="s" cx="62" cy="48" r="8"/><path class="l" d="m71 57 10 10"/><path class="g" d="m71 57 10 10"/>',
 people:'<rect class="b" x="10" y="20" width="44" height="46" rx="8"/><circle class="a" cx="32" cy="36" r="8"/><path class="l" d="M20 58q12-14 24 0"/><rect class="b" x="44" y="12" width="42" height="44" rx="8"/><circle class="s" cx="65" cy="27" r="7"/><path class="l" d="M54 48q11-13 22 0"/><path class="g" d="M54 64h22"/>',
 flow:'<rect class="b" x="8" y="12" width="28" height="18" rx="6"/><rect class="a" x="34" y="50" width="28" height="18" rx="6"/><rect class="b" x="60" y="12" width="28" height="18" rx="6"/><path class="l d" d="M22 30v8q0 6 6 6h6m26-14v8q0 6-6 6h-6"/><path class="m" d="M15 21h14m38 0h14"/><path class="g" d="M42 59h12"/>',
 agent:'<path class="l" d="M48 6v8"/><circle class="a" cx="48" cy="6" r="3"/><rect class="b" x="20" y="14" width="56" height="42" rx="14"/><rect class="s" x="28" y="24" width="40" height="20" rx="10"/><circle class="a" cx="39" cy="34" r="4"/><circle class="a" cx="57" cy="34" r="4"/><path class="m" d="M30 66h36"/><path class="g" d="M80 18l4-4m-2 12h6"/>',
 chart:'<rect class="b" x="10" y="10" width="76" height="56" rx="8"/><rect class="s" x="22" y="40" width="10" height="18" rx="2"/><rect class="s" x="38" y="32" width="10" height="26" rx="2"/><rect class="a" x="54" y="22" width="10" height="36" rx="2"/><path class="m" d="M20 58h56"/><path class="g" d="M22 34l16-8 16 4 16-12"/>',
 campaigns:'<path class="b" d="M14 36h12l34-18v44L26 46H14q-4 0-4-4v-2q0-4 4-4z"/><path class="a" d="M26 36v10l-2 16h10l2-16"/><path class="l" d="M70 30q6 10 0 20"/><path class="g" d="M78 24q10 16 0 32"/>',
 billing:'<path class="b" d="M22 8h52v60l-7-5-6 5-7-5-6 5-7-5-6 5-7-5-6 5z"/><path class="m" d="M32 22h32m-32 10h20m-20 10h26"/><circle class="a" cx="62" cy="50" r="9"/><path class="g" d="M58 50l3 3 5-6"/>',
 channels:'<rect class="b" x="8" y="26" width="30" height="28" rx="8"/><rect class="b" x="58" y="26" width="30" height="28" rx="8"/><path class="l d" d="M38 40h20"/><circle class="a" cx="48" cy="40" r="6"/><path class="m" d="M16 36h14m-14 8h10m36-8h14m-14 8h10"/><path class="g" d="M44 64h8"/>',
 calendar:'<rect class="b" x="12" y="14" width="72" height="54" rx="8"/><path class="a" d="M12 22q0-8 8-8h56q8 0 8 8v6H12z"/><path class="l" d="M30 8v12m36-12v12"/><rect class="s" x="22" y="36" width="12" height="10" rx="2"/><rect class="s" x="42" y="36" width="12" height="10" rx="2"/><rect class="s" x="62" y="36" width="12" height="10" rx="2"/><rect class="s" x="22" y="52" width="12" height="10" rx="2"/><path class="g" d="m44 57 4 4 8-9"/>',
 keys:'<circle class="b" cx="30" cy="40" r="16"/><circle class="s" cx="30" cy="40" r="6"/><path class="b" d="M44 36h38v8h-8v8h-8v-8H44z"/><path class="g" d="M58 26h18"/>',
 support:'<path class="b" d="M10 24q0-6 6-6h64q6 0 6 6v6q-6 0-6 10t6 10v6q0 6-6 6H16q-6 0-6-6v-6q6 0 6-10t-6-10z"/><path class="l d" d="M62 20v40"/><path class="m" d="M24 34h28m-28 10h20"/><circle class="a" cx="74" cy="40" r="4"/>',
 page:'<path class="b" d="M24 8h34l16 16v44q0 4-4 4H24q-4 0-4-4V12q0-4 4-4z"/><path class="s" d="M58 8v16h16"/><path class="m" d="M30 34h30m-30 10h22m-22 10h26"/><path class="g" d="M30 62h10"/>',
 error:'<circle class="s" cx="48" cy="40" r="30"/><path class="b" d="M48 14 76 62H20z"/><path class="l" d="M48 32v14"/><circle class="a" cx="48" cy="54" r="2.6"/>',
 success:'<circle class="s" cx="48" cy="40" r="30"/><circle class="b" cx="48" cy="40" r="20"/><path class="l" d="m39 40 7 7 12-13"/><path class="g" d="M78 18l5-5m-3 15h7M16 58l-5 5"/>'
};
const stateSceneFor={inbox:'inbox',overview:'inbox',contacts:'people',team:'people',tenants:'people',tasks:'calendar',
 workflows:'flow',agents:'agent',agentpolicy:'agent',reports:'chart',campaigns:'campaigns',billing:'billing',commerce:'billing',
 channels:'channels',integrations:'channels',settings:'keys',support:'support',requests:'support',audit:'page',privacy:'page',
 privacyops:'page',operations:'chart',metadata:'chart',projects:'page',lifecycle:'people',setup:'channels'};
function stateArt(scene){
  const name=stateScenes[scene]?scene:stateSceneFor[location.pathname.split('/')[2]]||'inbox';
  return `<svg class="state-art" data-scene="${name}" viewBox="0 0 96 80" width="96" height="80" aria-hidden="true" focusable="false"><ellipse class="sh" cx="48" cy="73" rx="30" ry="3.5"/>${stateScenes[name].replace(/class="(g|l)"/g,'class="$1" pathLength="100"')}</svg>`;
}
const empty=(title,body=tr("ستظهر البيانات هنا بعد إضافتها."),scene)=>
  `<div class="empty">${stateArt(scene)}<h3>${title}</h3><p>${body}</p></div>`;
// P9-R2 channels: exactly the channel types the backend stores (service_accounts.channel). One registry gives
// each its name, brand colour and a simple word-free mark; never inferred from a name or phone number.
const channelRegistry={
 whatsapp:{name:['واتساب','WhatsApp'],mark:'<path class="cm-line" d="M20.7 11.7a8.7 8.7 0 0 1-12.9 7.7l-4.6 1.3 1.3-4.5a8.7 8.7 0 1 1 16.2-4.5Z"/><path class="cm-fill" d="M8.4 6.8c-.8 0-1.5 1-1.5 2.1 0 2.4 3.7 6.7 7.4 7.5 1.6.4 3.1-.8 3-2 0-.3-.3-.4-.7-.6l-2-1c-.5-.2-.6.1-1.1.8-.2.3-.5.3-.8.2-1.5-.6-2.8-1.7-3.6-3.1-.2-.3 0-.5.3-.8.5-.6.6-.8.4-1.2l-.7-1.6c-.2-.4-.4-.4-.7-.3Z"/>'},
 instagram:{name:['إنستغرام','Instagram'],mark:'<rect class="cm-line" x="3.5" y="3.5" width="17" height="17" rx="5"/><circle class="cm-line" cx="12" cy="12" r="4"/><circle class="cm-fill" cx="17.2" cy="6.8" r="1.25"/>'},
 messenger:{name:['ماسنجر','Messenger'],mark:'<path class="cm-fill" d="M12 2.3C6.6 2.3 2.4 6.2 2.4 11.5c0 2.8 1.1 5.1 3.2 6.8l.2 2.5c0 .6.6 1 1.2.7l2.6-1.4c.8.2 1.6.3 2.4.3 5.5 0 9.6-3.9 9.6-9 0-5.2-4.1-9.1-9.6-9.1Z"/><path class="cm-cut" d="m5.9 14.3 4.5-6 3.3 2.4 4.4-2.7-4.5 6-3.3-2.4Z"/>'},
 tiktok:{name:['تيك توك','TikTok'],mark:'<path class="cm-fill" d="M14 2h3.2c.2 2.5 1.7 4.3 4.4 4.6v3.3a8.5 8.5 0 0 1-4.4-1.6V16a6 6 0 1 1-7-5.9v3.4a2.8 2.8 0 1 0 3.8 2.6Z"/>'},
 snapchat:{name:['سناب شات','Snapchat'],mark:'<path class="cm-snap" d="M6.9 10c-.6-3.8 1.3-7 5.1-7s5.7 3.2 5.1 7c1.2.3 2-.9 2.5-.1.5 1-1.4 1.7-2.2 2.1.4 2.2 2.3 3.9 4.1 4.4-.3 1-1.4 1.2-2.6 1.4l-.5 1.4c-1.3-.3-2.2-.4-3.3.4-1.8 1.5-4.4 1.5-6.2 0-1.1-.8-2-.7-3.3-.4l-.5-1.4c-1.2-.2-2.3-.4-2.6-1.4 1.8-.5 3.7-2.2 4.1-4.4-.8-.4-2.7-1.1-2.2-2.1.5-.8 1.3.4 2.5.1Z"/>'},
 webchat:{name:['دردشة الموقع','Website chat'],mark:'<path class="cm-fill" d="M5.5 4.5h13A2 2 0 0 1 20.5 6.5v8.5a2 2 0 0 1-2 2H10.2l-4.6 3.4V17H5.5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z"/><circle class="cm-cut" cx="8.3" cy="10.8" r="1.25"/><circle class="cm-cut" cx="12" cy="10.8" r="1.25"/><circle class="cm-cut" cx="15.7" cy="10.8" r="1.25"/>'}
};
const channelName=key=>channelRegistry[key]?sv(...channelRegistry[key].name):String(key||'');
const channelMark=key=>`<svg class="ch-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${channelRegistry[key]?.mark||''}</svg>`;
// A badge carries its accessible name; on an avatar the name and account also appear as a tooltip.
function channelBadge(key,{account='',size='',decorative=false}={}){
 if(!channelRegistry[key])return '';
 const label=channelName(key)+(account?' · '+account:'');
 return `<span class="channel-badge${size?' '+esc(size):''}" data-channel="${esc(key)}" title="${esc(label)}"${decorative?' aria-hidden="true"':` role="img" aria-label="${esc(label)}"`}>${channelMark(key)}</span>`;
}
const channelChoices=(keys=Object.keys(channelRegistry))=>keys.filter(k=>channelRegistry[k]).map(k=>[k,channelName(k)]);
// The CSP refuses style attributes, so per-item colour variables travel as data attributes and reach CSS through the CSSOM,
// before the next paint (mutation observers run as microtasks).
function paintItemVars(root){
  const items=[...root.querySelectorAll('[data-hue],[data-stage-n],[data-swatch]')];
  if(root.matches('[data-hue],[data-stage-n],[data-swatch]'))items.push(root);
  for(const el of items){
    if(el.dataset.hue)el.style.setProperty('--hue',el.dataset.hue);
    if(el.dataset.swatch)el.style.setProperty('--swatch',el.dataset.swatch);
    if(el.dataset.stageN)el.style.setProperty('--stage-n',el.dataset.stageN);
  }
}
new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1)paintItemVars(n)})
  .observe(document.documentElement,{childList:true,subtree:true});
const heading=(title,subtitle,action='')=>`<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
function button(id,label,cls='',{type='button',disabled=false,pressed,ariaLabel}={}) {
  return `<button type="${esc(type)}"${id ? ` id="${esc(id)}"` : ''} class="${esc(cls)}"${disabled ? ' disabled' : ''}${pressed == null ? '' : ` aria-pressed="${Boolean(pressed)}"`}${ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : ''}>${label}</button>`;
}
const table=(headers,body)=>`<div class="data-sheet"><div class="sheet-tools"><button type="button" class="light small expand-sheet" aria-label="${sv('توسيع الجدول','Expand table')}" title="${sv('توسيع الجدول','Expand table')}">${icon('expand')}</button></div><div class="table-scroll" tabindex="0" role="region" aria-label="${sv('جدول قابل للتمرير','Scrollable table')}"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div></div>`;
const errorBox='<div class="error" role="alert"></div>';
let toastTimer;
function toast(message,tone='') {
  const el=document.querySelector('#toast');
  clearTimeout(toastTimer);
  if(message&&typeof message==='object'){const d=describeError(message);message=d.body;tone=tone||d.tone}
  el.dataset.tone=tone||'info';
  el.innerHTML=(tone?feedbackGlyph(tone):'')+`<span>${esc(message)}</span>`;
  el.classList.add('visible');
  toastTimer=setTimeout(()=>el.classList.remove('visible'),4500);
}
const formData=f=>Object.fromEntries(new FormData(f));
function bindForm(form,handler) {
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (form.getAttribute('aria-busy')==='true') return;
    const submit=form.querySelector('button[type=submit]');
    const errorBox=form.querySelector('.error');
    if (errorBox) errorBox.textContent='';
    const data=formData(form);
    const originallyDisabled=submit?.disabled;
    form.setAttribute('aria-busy','true');
    if (submit) submit.disabled=true;
    try {
      await handler(data,form);
    } catch (error) {
      if (errorBox) errorBox.textContent=error.message;
      else toast(error.message);
    } finally {
      form.removeAttribute('aria-busy');
      if (submit) submit.disabled=originallyDisabled;
    }
  });
}
// Move the live table so row actions and their keyboard bindings stay intact.
document.addEventListener('click', event => {
  const trigger = event.target.closest('.expand-sheet');
  if (!trigger) return;
  const sheet = trigger.closest('.data-sheet');
  const grid = sheet.querySelector('.table-scroll');
  const title = sheet.closest('dialog')?.querySelector('h2')?.textContent ||
    sheet.closest('.card')?.querySelector('h3,h2')?.textContent ||
    document.querySelector('.page-heading h1,.ws-page-title')?.textContent || sv('الجدول','Table');
  const viewer = document.createElement('dialog');
  viewer.className = 'sheet-dialog';
  viewer.setAttribute('aria-label', title);
  viewer.innerHTML = `<div class="dialog-header"><h2>${esc(title)}</h2><button type="button" class="outline small">${tr("إغلاق")}</button></div>`;
  sheet.append(viewer);
  viewer.append(grid);
  viewer.querySelector('button').onclick = () => viewer.close();
  viewer.addEventListener('close', () => {
    if (viewer.contains(grid)) sheet.append(grid);
    viewer.remove();
    if (trigger.isConnected) trigger.focus();
  }, {once:true});
  viewer.showModal();
});

// Labels and bodies passed as markup come from the caller. Escape user data at the boundary.
const uiCard = (body, variant='') => `<article class="card ${esc(variant)}">${body}</article>`;
const uiBadge = (label, variant='') => `<span class="status ${esc(variant)}">${esc(label)}</span>`;
const filterBar = (label, body, variant='') =>
  `<div class="service-toolbar ${esc(variant)}" role="group" aria-label="${esc(label)}">${body}</div>`;
const searchField = (id,label,name) => `<label class="field search-field control-search"><span class="visually-hidden">${esc(label)}</span>${icon('search')}<input type="search" class="search"${name?` name="${esc(name)}"`:''} id="${esc(id)}" placeholder="${esc(label)}…"></label>`;
// Keep the normal tab sequence. Browsing results must not open a record or mark it read.
function bindResultKeys(list,selector){
  list.addEventListener('keydown',event=>{
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing)return;
    if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key)||!event.target.matches(selector))return;
    const rows=[...list.querySelectorAll(selector)],i=rows.indexOf(event.target);
    const next={Home:0,End:rows.length-1,ArrowUp:i-1,ArrowDown:i+1}[event.key];
    event.preventDefault();
    rows[next]?.focus();
  });
}
function wireTableFilters(root,searchId,label,facets=[]){
  const input=root.querySelector('#'+searchId);
  const body=root.querySelector('tbody');
  if(!body)return;
  const rows=[...body.rows];
  const feedback=document.createElement('p');
  feedback.setAttribute('role','status');
  root.querySelector('.data-sheet').after(feedback);
  const update=()=>{
    const query=input.value.trim().toLocaleLowerCase();
    let visible=0;
    for(const row of rows){
      row.hidden=!row.textContent.toLocaleLowerCase().includes(query)||facets.some(([control,key])=>control.value&&control.value!==row.dataset[key]);
      if(!row.hidden)visible++;
    }
    feedback.hidden=visible>0;
    feedback.textContent=visible?'':label;
  };
  input.addEventListener('input',update);
  for(const [control] of facets)control.addEventListener('change',update);
  update();
}
const disclosure = (label, body, variant='') =>
  `<details class="${esc(variant)}"><summary>${esc(label)}</summary>${body}</details>`;

// P10.7 organization time. Stored values are instants; people read and type wall-clock times in the organization's
// timezone (from /api/me), whatever the browser's. Conversions follow Python zoneinfo with fold=0, as the task engine
// does: a time skipped by a daylight-saving change uses the offset from before the change, and a repeated time takes
// its first occurrence.
const orgZone=()=>(typeof me!=='undefined'&&me?.timezone)||'Asia/Riyadh';
const zoneParts=(ms,zone)=>Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})
 .formatToParts(new Date(ms)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
const zoneOffset=(ms,zone)=>{const p=zoneParts(ms,zone);return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour%24,+p.minute,+p.second)-Math.floor(ms/1000)*1000};
// An instant (ms or ISO) as 'YYYY-MM-DDTHH:MM' on the organization's clock.
function zoneWall(instant,zone=orgZone()){const p=zoneParts(new Date(instant).getTime(),zone);return `${p.year}-${p.month}-${p.day}T${String(+p.hour%24).padStart(2,'0')}:${p.minute}`}
// A wall-clock 'YYYY-MM-DD[THH:MM]' on the organization's clock as an instant in ms.
function wallInstant(wall,zone=orgZone()){
 const text=wall.length===10?wall+'T00:00':wall.slice(0,16), guess=Date.parse(text+':00Z');
 const before=zoneOffset(guess-864e5,zone), after=zoneOffset(guess+864e5,zone);
 const valid=[guess-before,guess-after].filter(t=>zoneWall(t,zone)===text);
 return valid.length?Math.min(...valid):guess-before;
}
const orgDay=seconds=>zoneWall((seconds||0)*1000).slice(0,10);
// The organization's timezone as people say it ("Arabian Standard Time" / "التوقيت العربي الرسمي").
function zoneName(zone=orgZone()){
 try{return new Intl.DateTimeFormat(document.documentElement.lang==='ar'?'ar':'en',{timeZone:zone,timeZoneName:'longGeneric'}).formatToParts(new Date()).find(p=>p.type==='timeZoneName')?.value||zone}
 catch{return zone}
}

function messageBubble({direction,sender,body,source,metadata}) {
  const author=sender ? `<strong class="message-sender">${sender}</strong>` : '';
  const sourceLabel=source ? `<small>${esc(source)}</small>` : '';
  const details=metadata ? `<small>${metadata}</small>` : '';
  return `<article class="message ${esc(direction)}">${author}<div dir="auto">${esc(body)}</div>${sourceLabel}${details}</article>`;
}

// Shared loading primitives. Only fixed layouts produce markup, never labels or URL parameters.
function loadingStatus(text=sv('جارٍ التحميل…','Loading…'),variant='loading-inline') {
  const status=document.createElement('span');
  status.className=variant;
  status.setAttribute('role','status');
  status.textContent=text;
  return status;
}
function contentSkeleton(shape='table',label=sv('جارٍ تحميل البيانات…','Loading data…')) {
  const bars=count=>'<i></i>'.repeat(count);
  const rows=(count,kind='row')=>('<div class="sk-'+kind+'">'+bars(3)+'</div>').repeat(count);
  const toolbar='<div class="sk-tools">'+bars(2)+'</div>';
  const thread='<div class="sk-thread"><div class="sk-head"><i class="sk-avatar"></i><i></i></div>'+
    '<div class="sk-messages"><i></i><i></i><i></i><i></i><i></i></div><div class="sk-composer"><i></i></div></div>';
  const list=()=>'<div class="sk-list">'+toolbar+rows(10,'person')+'</div>';
  const metrics='<div class="sk-cards">'+rows(4,'metric')+'</div>';
  const chart='<div class="sk-chart">'+bars(12)+'</div>';
  const table=()=>toolbar+rows(7);
  const fields='<div class="sk-fields">'+rows(4,'field')+'</div>';
  const layouts={
    inbox:()=>'<div class="sk-split">'+list()+thread+'</div>',thread:()=>thread,contacts:table,table,
    overview:()=>toolbar+metrics+chart+rows(3),reports:()=>toolbar+metrics+chart+rows(4),
    tasks:()=>toolbar+'<div class="sk-calendar">'+bars(35)+'</div>',
    settings:()=>fields,drawer:()=>rows(1,'person')+fields,popup:()=>rows(3,'person'),
    agents:()=>toolbar+'<div class="sk-cards">'+rows(6,'metric')+'</div>',
    workflows:table,cards:()=>metrics,builder:()=>toolbar+'<div class="sk-builder">'+fields+rows(3,'node')+'</div>'
  };
  const key=Object.hasOwn(layouts,shape)?shape:'table';
  const el=document.createElement('div');
  el.className='content-skeleton'+(key==='thread'?' thread-skeleton':'');
  el.dataset.loading=key;
  el.setAttribute('role','status');
  el.innerHTML='<span class="visually-hidden"></span><div aria-hidden="true">'+layouts[key]()+'</div>';
  el.firstChild.textContent=label;
  return el;
}

// Preserve the previous editor (including unsaved changes) on failure or a fast response.
async function loadingLayer(host,shape,read) {
  let layer;
  const timer=setTimeout(()=>{
    if(!host?.isConnected || host.querySelector('.loading-layer'))return;
    layer=contentSkeleton(shape);
    layer.classList.add('loading-layer');
    host.append(layer);
  },120);
  try { return await read(); }
  finally { clearTimeout(timer); layer?.remove(); }
}

// P9-R1 feedback. Glyphs carry no words (text stays translatable beside them). One alert component for
// error, warning, success and info; server codes become a readable title and next step, never raw text.
const feedbackGlyphs={
 error:'<circle class="fg-fill" cx="10" cy="10" r="8.5"/><path class="fg-mark" d="M10 5.6v5.2"/><circle class="fg-dot" cx="10" cy="14.2" r="1.2"/>',
 warning:'<path class="fg-fill" d="M8.6 2.9a1.6 1.6 0 0 1 2.8 0l7 12.3a1.6 1.6 0 0 1-1.4 2.4H3a1.6 1.6 0 0 1-1.4-2.4z"/><path class="fg-mark" d="M10 7.2v4.6"/><circle class="fg-dot" cx="10" cy="14.6" r="1.1"/>',
 success:'<circle class="fg-fill" cx="10" cy="10" r="8.5"/><path class="fg-mark" d="m6.2 10.3 2.6 2.6 5-5.3"/>',
 info:'<circle class="fg-fill" cx="10" cy="10" r="8.5"/><path class="fg-mark" d="M10 9v5.2"/><circle class="fg-dot" cx="10" cy="5.9" r="1.2"/>'
};
const feedbackGlyph=tone=>`<svg class="fb-glyph" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">${feedbackGlyphs[tone]||feedbackGlyphs.info}</svg>`;
const errorTexts={
 connection:['error',['انقطع الاتصال','Connection lost'],['تعذر الوصول إلى الخادم. تحقق من اتصالك بالإنترنت ثم أعد المحاولة.','We could not reach the server. Check your internet connection and try again.']],
 setup:['warning',['القناة غير مُعدّة','Channel not set up'],['أكمل ربط القناة وإعداداتها من صفحة القنوات ثم أعد المحاولة.','Finish connecting and configuring the channel on the Channels page, then try again.']],
 credentials:['warning',['انتهت صلاحية الربط','Account authorization expired'],['أعد تفويض الحساب المرتبط من صفحة القنوات.','Authorize the linked account again from the Channels page.']],
 permission:['warning',['لا تملك الصلاحية','You do not have access'],['هذا الإجراء غير متاح لدورك. اطلب الصلاحية من مدير المساحة.','This action is not available for your role. Ask a workspace admin for access.']],
 session:['warning',['انتهت الجلسة','Your session ended'],['سجّل الدخول مرة أخرى للمتابعة.','Sign in again to continue.']],
 validation:['error',['تحقق من البيانات','Check the details'],['بعض البيانات غير صالحة. راجعها ثم أعد المحاولة.','Some details are not valid. Review them and try again.']],
 conflict:['warning',['تعارض في البيانات','The data conflicts'],['تغيّر هذا العنصر أو يتعارض مع عنصر موجود. أعد التحميل وراجعه.','This item changed or conflicts with an existing one. Reload and review it.']],
 notfound:['warning',['العنصر غير موجود','Not found'],['ربما حُذف هذا العنصر أو لم يعد متاحًا لك.','This item may have been deleted or is no longer available to you.']],
 limit:['warning',['طلبات كثيرة','Too many requests'],['انتظر قليلًا ثم أعد المحاولة.','Wait a moment and try again.']],
 unavailable:['info',['الخدمة غير متاحة الآن','Not available right now'],['هذه الميزة غير مفعلة في هذه البيئة بعد.','This feature is not enabled in this environment yet.']],
 temporary:['warning',['الخدمة متوقفة مؤقتًا','Temporarily unavailable'],['تعذّر الوصول إلى الخدمة مؤقتًا. أعد المحاولة بعد قليل.','The service is temporarily unavailable. Try again in a moment.']],
 server:['error',['تعذّر إكمال الطلب','We could not finish this'],['حدث خطأ غير متوقع. أعد المحاولة بعد قليل.','Something went wrong. Try again in a moment.']]
};
function errorKind(status,code=''){
 if(!status)return 'connection';
 if(/^channel_(credentials_missing|requires_connection_check|cannot_start_conversations|not_configured|not_connected|unavailable)|_not_connected$|^no_channel|^unknown_or_disconnected_account$/.test(code))return 'setup';
 if(status!==401&&/expired|reauthori|token_invalid|invalid_token|authorization_changed|permissions_missing/.test(code))return 'credentials';
 // 503 with a configuration code means the feature is not enabled here; any other 503 is a passing interruption.
 if(status===503)return /not_configured|configuration|_required|not_enabled|_missing|^model_unavailable$/.test(code)?'unavailable':'temporary';
 return {401:'session',403:'permission',404:'notfound',409:'conflict',413:'validation',429:'limit',501:'unavailable',502:'temporary',504:'temporary'}[status]||(status>=500?'server':'validation');
}
// Readable message for a server answer: a catalogued code, an Arabic server sentence, or the generic next step.
function readableError(status,code){
 const catalogs=[typeof serviceErrors!=='undefined'&&serviceErrors,typeof completionErrors!=='undefined'&&completionErrors];
 for(const catalog of catalogs)if(catalog&&catalog[code])return sv(...catalog[code]);
 if(/[؀-ۿ]/.test(code))return tr(code);
 return sv(...errorTexts[errorKind(status,code)][2]);
}
function describeError(error){
 if(typeof error==='string')return {tone:'error',title:sv(...errorTexts.server[1]),body:error};
 const kind=error?.kind||(error instanceof TypeError?'connection':error?.status?errorKind(error.status,error.code):'');
 if(!kind)return {tone:'error',title:sv(...errorTexts.server[1]),body:error?.message||sv(...errorTexts.server[2])};
 const [tone,title,body]=errorTexts[kind];
 const raw=!error.message||/^[a-z0-9_.:-]+$/i.test(error.message)&&/_|:/.test(error.message);
 return {tone,kind,title:sv(...title),body:kind==='connection'||raw?sv(...body):error.message};
}
function alertBox({tone='info',title='',body='',action='',id=''}={}){
 const role=tone==='error'||tone==='warning'?'alert':'status';
 return `<div class="ui-alert"${id?` id="${esc(id)}"`:''} data-tone="${esc(tone)}" role="${role}"><div class="ui-alert-body">${feedbackGlyph(tone)}<div class="ui-alert-text">${title?`<strong>${esc(title)}</strong>`:''}${body?`<p>${esc(body)}</p>`:''}</div>${action?`<div class="ui-alert-action">${action}</div>`:''}</div></div>`;
}
// Page or panel level failure: the same inline alert, with the retry action beside the next step.
const errorState=(error,action='')=>alertBox({...describeError(error),action});
const noResults=(body=sv('جرّب كلمة أخرى أو أزل بعض الفلاتر.','Try another word or remove some filters.'))=>empty(sv('لا توجد نتائج','No results'),body,'search');

// P10.5: the shared form dialog has the V3 structure: header, scrolling body, footer with Cancel before the primary
// action; a bottom sheet on phones. Closing with unsaved input (Cancel, ×, Escape) asks first. Ids stay for callers.
// P10.9 AU-01/AI-01: name a copy of a workflow or agent; the server creates an inactive, untested draft.
function duplicateDialog(dialog,original,onCopy){
  openFormDialog(dialog,sv('إنشاء نسخة','Duplicate'),field('name',sv('اسم النسخة','Name of the copy'),'text',sv('نسخة من '+original,original+' (copy)'))+
    `<p class="field full small-text">${esc(sv('تُنشأ النسخة مسودةً غير منشورة. اختبرها ثم انشرها عندما تكون جاهزة.','The copy is an unpublished draft. Test it, then publish it when it is ready.'))}</p>`,
    async d=>{const copy=await onCopy(d.name);dialog.close();return copy},sv('إنشاء النسخة','Create copy'));
}
function openFormDialog(dialog,title,body,onSubmit,submitLabel=tr("حفظ التغييرات")) {
  dialog.formGuard?.abort();
  const guard=dialog.formGuard=new AbortController(), opener=document.activeElement;
  dialog.classList.add('v3-form-dialog');
  dialog.innerHTML=`<form class="v3-form"><header class="dialog-header v3-form-head"><h2 id="dialog-title">${esc(title)}</h2>
    <button class="icon v3-close" id="close-dialog" type="button" aria-label="${tr("إغلاق")}">${icon('close')}</button></header>
    <div class="v3-form-body">${errorBox}<div class="form-grid">${body}</div></div>
    <footer class="actions v3-form-foot">${button('cancel-dialog',tr("إلغاء"),'outline')}${button('',submitLabel,'',{type:'submit'})}</footer></form>`;
  const form=dialog.querySelector('form');
  let dirty=false;
  form.addEventListener('input',event=>{if(event.isTrusted||event.target.closest('.v3-select,.v3-date'))dirty=true});
  form.addEventListener('change',event=>{if(event.isTrusted||event.target.closest('.v3-select,.v3-date'))dirty=true});
  const tryClose=async()=>{
    if(form.getAttribute('aria-busy')==='true')return;
    if(dirty&&typeof confirmDialog==='function'&&!(await confirmDialog({title:sv('تجاهل التغييرات؟','Discard changes?'),
      body:sv('لديك تعديلات لم تُحفظ. ستفقدها إذا أغلقت.','You have unsaved changes. Closing will lose them.'),
      confirm:sv('تجاهل','Discard'),cancel:sv('متابعة التعديل','Keep editing'),danger:true})))return;
    dialog.close();
  };
  dialog.querySelector('#close-dialog').onclick=tryClose;
  dialog.querySelector('#cancel-dialog').onclick=tryClose;
  dialog.addEventListener('cancel',event=>{if(dialog.contains(form)){event.preventDefault();tryClose();}},{signal:guard.signal});
  dialog.addEventListener('close',()=>{guard.abort();dialog.classList.remove('v3-form-dialog');if(opener?.isConnected)opener.focus()},{signal:guard.signal});
  bindForm(form,onSubmit);
  dialog.showModal();
  dialog.querySelector('.form-grid :is(input,select,textarea,.v3-trigger):not([disabled],[type=hidden],.v3-native)')?.focus();
}

// Pressed buttons represent view switches, even when choosing a view loads data.
function viewSwitch(label,choices,variant='switcher') {
  const group=document.createElement('div');
  group.className=variant;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',label);
  for (const {id,text,selected,choose} of choices) {
    group.insertAdjacentHTML('beforeend',button(id,esc(text),'light',{pressed:selected}));
    group.lastElementChild.onclick=choose;
  }
  bindButtonKeys(group);
  return group;
}

// Traverse the enabled controls only. Activation stays with the user.
function bindButtonKeys(group) {
  group.addEventListener('keydown',event=>{
    if (event.altKey||event.ctrlKey||event.metaKey||event.isComposing||event.target.parentElement!==group) return;
    const vertical=['ArrowUp','ArrowDown'].includes(event.key);
    if (vertical ? getComputedStyle(group).display!=='grid' : !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    const buttons=Array.from(group.querySelectorAll(':scope > button:enabled:not([hidden])'));
    const index=buttons.indexOf(event.target);
    if (index<0) return;
    event.preventDefault();
    const step=vertical?(event.key==='ArrowDown'?1:-1):(event.key==='ArrowRight'?1:-1)*(getComputedStyle(group).direction==='rtl'?-1:1);
    const target=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+step+buttons.length)%buttons.length;
    buttons[target].focus();
  });
}

function agentCostTable(costs){
 if(!costs.length)return empty(sv('لا يوجد استهلاك مقاس لهذا الشهر','No metered usage this month'));
 const headers=[sv('النموذج','Model'),sv('العملية','Operation'),sv('الاستدعاءات','Calls'),sv('رموز الإدخال','Input tokens'),sv('رموز الإخراج','Output tokens'),sv('تقدير USD','Estimated USD')];
 return table(headers,costs.map(item=>{
  const cost=Number(item.priced)===Number(item.calls)&&item.cost!=null?Number(item.cost).toFixed(6):sv('غير متاح','Unavailable');
  return `<tr><td>${esc(item.model)}</td><td>${esc(item.operation)}</td><td>${esc(item.calls)}</td><td>${esc(item.inputs)}</td><td>${esc(item.outputs)}</td><td>${esc(cost)}</td></tr>`;
 }));
}

// R12.3 shared floating layer. Workspace menus built on <details> (inbox filters and quick filters, list and thread
// menus, assignee and stage pickers, saved replies, emoji, report filters, the account menu) and the notification panel
// were positioned with CSS inside their pane: a pane's stacking context sits below the navigation rail and its edges
// knew nothing of the viewport, so a menu wider than its pane slid under the rail. Each open panel is now promoted to the
// browser top layer (the Popover API: no DOM move, so events, focus order, selectors and inherited styles are kept) and
// placed against its anchor: the CSS placement is the preferred spot, then it flips above/below or to the other side,
// shifts and clamps inside the viewport minus the rail, and follows scrolling and resizing. Phone sheets (a panel the CSS
// already fixes to the viewport) stay as designed. Escape, outside click and focus stay with each component's handlers.
{
  const FLOAT_PANELS = ['drop-menu', 'thread-menu', 'profile-menu', 'composer-pop', 'saved-pop', 'emoji-pop', 'people-menu'];
  const KEEP = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'background-color', 'color', 'overflow-x', 'overflow-y'];
  const SET = ['position', 'inset', 'top', 'left', 'right', 'bottom', 'margin', 'width', 'max-width', 'max-height', 'box-sizing', ...KEEP];
  const floating = new Map();
  const supportsTop = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
  const GAP = 6, EDGE = 8;
  // The free area: the viewport, minus the navigation rail for anything not anchored inside it.
  const floatBoundary = anchor => {
    const box = {left: EDGE, right: innerWidth - EDGE, top: EDGE, bottom: innerHeight - EDGE};
    const rail = document.querySelector('.app-layout .ws-rail');
    if (!rail || rail.contains(anchor)) return box;
    const r = rail.getBoundingClientRect();
    if (r.width < 1 || r.width > innerWidth / 3 || r.height < innerHeight / 2 || getComputedStyle(rail).visibility === 'hidden') return box;
    if (r.left <= 1) box.left = Math.max(box.left, r.right + EDGE); else box.right = Math.min(box.right, r.left - EDGE);
    return box;
  };
  const placeFloating = state => {
    const {panel, anchor} = state;
    if (!panel.isConnected || !anchor.isConnected) return releaseFloating(panel);
    const a = anchor.getBoundingClientRect(), b = floatBoundary(anchor), s = panel.style;
    const width = Math.min(state.width, b.right - b.left);
    s.width = width + 'px';
    s.maxHeight = '';
    let height = panel.offsetHeight;
    let left, top;
    if (state.beside) {
      // Beside the anchor (rail menus): its own side first, the other side when there is no room; aligned with the
      // anchor's top, shifted up to fit.
      const preferred = a.left + state.dx, mirrored = state.dx >= 0 ? a.left - GAP - width : a.right + GAP;
      left = preferred >= b.left && preferred + width <= b.right ? preferred : mirrored;
      top = a.top + state.dy;
    } else {
      // Below or above the anchor: the CSS side first, the other side when it has more room.
      const below = b.bottom - a.bottom - GAP, above = a.top - GAP - b.top;
      const up = state.up ? !(height > above && below > above) : (height > below && above > below);
      const room = Math.max(120, up ? above : below);
      if (height > room) { s.maxHeight = room + 'px'; height = room; }
      top = up ? a.top - GAP - height : a.bottom + GAP;
      left = a.left + state.dx;
      panel.dataset.side = up ? 'top' : 'bottom';
    }
    if (height > b.bottom - b.top) { s.maxHeight = (b.bottom - b.top) + 'px'; height = b.bottom - b.top; }
    left = Math.min(Math.max(b.left, left), b.right - width);
    top = Math.min(Math.max(b.top, top), b.bottom - height);
    s.left = Math.round(left) + 'px';
    s.top = Math.round(top) + 'px';
  };
  const openFloating = (panel, anchor) => {
    if (floating.has(panel) || !panel.isConnected) return;
    const computed = getComputedStyle(panel);
    if (computed.position === 'fixed' || computed.display === 'none') return;  // phone sheets keep their CSS layout
    // Measure the laid-out box, not a frame of the opening animation (it scales the panel). The animation restarts only
    // once the panel is in the top layer: started at the old, possibly scrolled-out spot, Firefox left it at frame 0
    // (opacity 0) after the move.
    panel.style.animation = 'none';
    const p = panel.getBoundingClientRect(), a = anchor.getBoundingClientRect();
    const kept = KEEP.map(name => [name, computed.getPropertyValue(name)]);
    const state = {panel, anchor, width: Math.ceil(p.width), dx: p.left - a.left, dy: p.top - a.top,
      up: p.bottom <= a.top + 1, beside: p.left >= a.right - 1 || p.right <= a.left + 1};
    if (state.beside) state.up = false;
    floating.set(panel, state);
    panel.classList.add('ws-floating');
    if (supportsTop) panel.setAttribute('popover', 'manual');
    const s = panel.style;
    for (const [name, value] of kept) s.setProperty(name, value);
    Object.assign(s, {position: 'fixed', inset: 'auto', margin: '0', boxSizing: 'border-box', maxWidth: 'none'});
    if (supportsTop) { try { panel.showPopover(); } catch {} }
    placeFloating(state);
    panel.offsetWidth;  // apply the placement before the animation starts again
    panel.style.removeProperty('animation');
  };
  function releaseFloating(panel) {
    if (!floating.delete(panel)) return;
    // Nested menus close with their parent: a top-layer child would otherwise stay on screen.
    for (const inner of [...floating.keys()]) if (panel.contains(inner)) {
      const owner = inner.parentElement;
      if (owner instanceof HTMLDetailsElement) owner.open = false;
      releaseFloating(inner);
    }
    if (supportsTop && panel.matches(':popover-open')) { try { panel.hidePopover(); } catch {} }
    panel.removeAttribute('popover');
    panel.classList.remove('ws-floating');
    delete panel.dataset.side;
    for (const name of SET) panel.style.removeProperty(name);
  }
  const floatPanelOf = details => [...details.children].find(el => el.tagName !== 'SUMMARY' && FLOAT_PANELS.some(name => el.classList.contains(name)));
  const inWorkspace = el => !el.closest('.public-site') && !!el.closest('.app-layout, dialog');
  if (typeof document !== 'undefined') {
    const sync = details => {
      if (!(details instanceof HTMLDetailsElement) || !details.isConnected || !inWorkspace(details)) return;
      const panel = floatPanelOf(details), summary = details.querySelector(':scope > summary');
      if (!panel || !summary) return;
      if (details.open) openFloating(panel, summary); else releaseFloating(panel);
    };
    // The open attribute is watched as a microtask, so the panel is promoted before the next paint (no frame in its old,
    // clipped spot); toggle (a later task, capture phase because it does not bubble) covers details inserted already open.
    new MutationObserver(records => records.forEach(record => sync(record.target)))
      .observe(document.documentElement, {subtree: true, attributes: true, attributeFilter: ['open']});
    document.addEventListener('toggle', event => sync(event.target), true);
    const replaceAll = () => floating.forEach(placeFloating);
    addEventListener('resize', replaceAll);
    document.addEventListener('scroll', event => {
      for (const state of [...floating.values()]) if (!state.panel.contains(event.target)) placeFloating(state);
    }, {capture: true, passive: true});
  }
  // For panels that are not <details> (the notification panel) and for content that changes size after opening.
  if (typeof window !== 'undefined') window.labbilyFloat = {open: openFloating, close: releaseFloating, place: panel => floating.has(panel) && placeFloating(floating.get(panel)), boundary: floatBoundary};
}
