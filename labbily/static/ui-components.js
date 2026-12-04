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
const empty=(title,body=tr("ستظهر البيانات هنا بعد إضافتها."),illustration='/static/labbily/digital/light/empty.svg')=>
  `<div class="empty"><img class="state-art" src="${esc(illustration)}" width="96" height="80" alt=""><h3>${title}</h3><p>${body}</p></div>`;
// Empty-state artwork is optional. Keep the message and actions in normal document flow.
document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && event.target.matches('.empty .state-art')) event.target.hidden = true;
}, true);
const heading=(title,subtitle,action='')=>`<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
function button(id,label,cls='',{type='button',disabled=false,pressed,ariaLabel}={}) {
  return `<button type="${esc(type)}"${id ? ` id="${esc(id)}"` : ''} class="${esc(cls)}"${disabled ? ' disabled' : ''}${pressed == null ? '' : ` aria-pressed="${Boolean(pressed)}"`}${ariaLabel ? ` aria-label="${esc(ariaLabel)}"` : ''}>${label}</button>`;
}
const table=(headers,body)=>`<div class="data-sheet"><div class="sheet-tools"><button type="button" class="light small expand-sheet">${icon('expand')} ${sv('توسيع الجدول','Expand table')}</button></div><div class="table-scroll" tabindex="0" role="region" aria-label="${sv('جدول قابل للتمرير','Scrollable table')}"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div></div>`;
const errorBox='<div class="error" role="alert"></div>';
let toastTimer;
function toast(message) {
  const el=document.querySelector('#toast');
  clearTimeout(toastTimer);
  el.textContent=message;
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
    document.querySelector('.page-heading h1,.workspace-location b')?.textContent || sv('الجدول','Table');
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
const searchField = (id,label) => `<label class="field">${esc(label)}<input type="search" class="search" id="${esc(id)}"></label>`;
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

function messageBubble({direction,sender,body,source,metadata}) {
  const author=sender ? `<strong class="message-sender">${sender}</strong>` : '';
  const sourceLabel=source ? `<small>${esc(source)}</small>` : '';
  const details=metadata ? `<small>${metadata}</small>` : '';
  return `<article class="message ${esc(direction)}">${author}<div dir="auto">${esc(body)}</div>${sourceLabel}${details}</article>`;
}

function loadingStatus(text,variant='loading') {
  const status=document.createElement('p');
  status.className=variant;
  status.setAttribute('role','status');
  status.textContent=text;
  return status;
}

const errorState = (message,action='') =>
  `<div class="ui-feedback"><div class="error" role="alert">${esc(message)}</div>${action}</div>`;

function openFormDialog(dialog,title,body,onSubmit) {
  dialog.innerHTML=`<div class="dialog-header"><h2 id="dialog-title">${esc(title)}</h2>
    <button class="icon" id="close-dialog" type="button" aria-label="${tr("إغلاق")}">${icon('close')}</button></div>
    <form>${errorBox}<div class="form-grid">${body}</div><div class="actions">
      ${button('',tr("حفظ التغييرات"),'',{type:'submit'})}
      ${button('cancel-dialog',tr("إلغاء"),'outline')}</div></form>`;
  dialog.querySelector('#close-dialog').onclick=()=>dialog.close();
  dialog.querySelector('#cancel-dialog').onclick=()=>dialog.close();
  bindForm(dialog.querySelector('form'),onSubmit);
  dialog.showModal();
  dialog.querySelector('.form-grid :is(input,select,textarea):not([disabled],[type=hidden])')?.focus();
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
  group.addEventListener('keydown',event=>{
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key) || event.target.parentElement!==group) return;
    const buttons=Array.from(group.children).filter(control=>!control.disabled);
    const index=buttons.indexOf(event.target);
    if (index<0) return;
    event.preventDefault();
    const step=(event.key==='ArrowRight'?1:-1)*(getComputedStyle(group).direction==='rtl'?-1:1);
    const target=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+step+buttons.length)%buttons.length;
    buttons[target].focus();
  });
  return group;
}

function agentCostTable(costs){
 if(!costs.length)return empty(sv('لا يوجد استهلاك مقاس لهذا الشهر','No metered usage this month'));
 const headers=[sv('النموذج','Model'),sv('العملية','Operation'),sv('الاستدعاءات','Calls'),sv('رموز الإدخال','Input tokens'),sv('رموز الإخراج','Output tokens'),sv('تقدير USD','Estimated USD')];
 return table(headers,costs.map(item=>{
  const cost=Number(item.priced)===Number(item.calls)&&item.cost!=null?Number(item.cost).toFixed(6):sv('غير متاح','Unavailable');
  return `<tr><td>${esc(item.model)}</td><td>${esc(item.operation)}</td><td>${esc(item.calls)}</td><td>${esc(item.inputs)}</td><td>${esc(item.outputs)}</td><td>${esc(cost)}</td></tr>`;
 }));
}
