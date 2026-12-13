'use strict';
// WS-12 Labbily support: members file and follow tickets; the provider desk answers them.
const supportStatus = () => ({
  open: sv('مفتوحة','Open'), in_progress: sv('قيد المعالجة','In progress'), waiting_customer: sv('بانتظار ردك','Waiting for you'),
  resolved: sv('تم الحل','Resolved'), closed: sv('مغلقة','Closed')
});
const supportKinds = () => ({problem: sv('مشكلة','Problem'), improvement: sv('تحسين','Improvement'), feature: sv('ميزة جديدة','Feature request')});
const supportTone = {resolved: 'done', closed: 'closed'};
const supportDate = seconds => new Date(seconds * 1000).toLocaleString(LANG === 'en' ? 'en' : 'ar', {dateStyle: 'medium', timeStyle: 'short', timeZone: orgZone()});

function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 1500000) {
      reject(new Error(sv('المرفق يجب أن يكون صورة PNG أو JPEG أو WEBP بحجم 1.5 ميجابايت كحد أقصى.','Attachments must be PNG, JPEG or WEBP images up to 1.5 MB.')));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
async function uploadScreens(ticket, messageId, input) {
  const files = [...(input?.files || [])].slice(0, 3);
  for (const file of files) await send(`/v2/support/tickets/${ticket}/attachments`, 'POST', {message_id: messageId, base64: await readImage(file)});
}
const screenField = () => `<label class="field full">${sv('لقطات شاشة (اختياري، حتى 3 صور)','Screenshots (optional, up to 3 images)')}<input type="file" name="screens" accept="image/png,image/jpeg,image/webp" multiple></label>`;

async function supportView(main, selected = new URLSearchParams(location.search).get('ticket') || '') {
  const provider = me.role === 'provider';
  const statuses = supportStatus(), kinds = supportKinds();
  const filter = new URLSearchParams(location.search).get('status') || '';
  const list = await api('/v2/support/tickets' + (filter ? '?status=' + encodeURIComponent(filter) : ''));
  const help = provider ? '' : `<a class="button outline" href="/faq?lang=${LANG}" target="_blank" rel="noopener">${icon('help-center')} ${sv('مركز مساعدة Labbily','Labbily help center')}</a>`;
  main.innerHTML = heading(provider ? sv('مكتب الدعم','Support desk') : sv('الدعم والمساعدة','Help and support'),
    provider ? sv('تذاكر المؤسسات إلى فريق Labbily. يظهر للعميل اسم Labbily فقط في الردود.','Organization tickets to the Labbily team. Customers see replies from Labbily only.')
      : sv('أبلغ فريق Labbily عن مشكلة أو اقترح تحسينًا أو ميزة، وتابع الحالة والردود هنا.','Report a problem or suggest an improvement or feature to the Labbily team, and follow status and replies here.'),
    `<div class="actions">${help}${provider ? '' : button('new-support-ticket', sv('تذكرة جديدة','New ticket'))}</div>`) +
    `<div class="support-layout"><section class="card"><label class="field">${sv('الحالة','Status')}<select id="support-filter"><option value="">${sv('كل الحالات','All statuses')}</option>${Object.entries(statuses).map(([k, v]) => `<option value="${k}" ${k === filter ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
    ${list.length ? `<ul class="support-list" role="list">${list.map(t => `<li><button type="button" class="light" data-support-ticket="${esc(t.id)}" ${t.id === selected ? 'aria-current="true"' : ''}>
      <span><b dir="auto">${esc(t.subject)}</b><small><bdi dir="ltr">${esc(t.reference)}</bdi> · ${esc(kinds[t.kind])}${provider ? ' · ' + esc(t.workspace) : me.role === 'admin' ? ' · ' + esc(t.requester) : ''}</small></span>
      ${uiBadge(statuses[t.status], supportTone[t.status])}</button></li>`).join('')}</ul>`
      : empty(sv('لا توجد تذاكر','No tickets'), provider ? sv('ستظهر تذاكر المؤسسات هنا.','Organization tickets will appear here.') : sv('افتح تذكرة عندما تحتاج مساعدة من فريق Labbily.','Open a ticket when you need help from the Labbily team.'))}
    </section><section class="card support-detail" id="support-detail" aria-live="polite">${selected ? '' : `<p class="small-text">${sv('اختر تذكرة لعرض الردود.','Choose a ticket to see the conversation.')}</p>`}</section></div>`;
  main.querySelector('#support-filter').onchange = event => {
    const url = new URL(location.href);
    event.target.value ? url.searchParams.set('status', event.target.value) : url.searchParams.delete('status');
    history.replaceState(history.state, '', url);
    supportView(main).catch(error => toast(error.message));
  };
  const tickets=main.querySelector('.support-list');
  if(tickets)bindResultKeys(tickets,'[data-support-ticket]');
  main.querySelectorAll('[data-support-ticket]').forEach(item => item.onclick = () => {
    main.querySelectorAll('[data-support-ticket]').forEach(other => other.removeAttribute('aria-current'));
    item.setAttribute('aria-current', 'true');
    const url = new URL(location.href); url.searchParams.set('ticket', item.dataset.supportTicket); history.replaceState(history.state, '', url);
    supportDetail(main, item.dataset.supportTicket).catch(error => toast(error.message));
  });
  const create = main.querySelector('#new-support-ticket');
  if (create) create.onclick = () => modal(sv('تذكرة دعم جديدة','New support ticket'),
    `${select('kind', sv('النوع','Type'), Object.entries(kinds))}${field('subject', sv('العنوان','Subject'))}${area('body', sv('الوصف: ماذا حدث وما المتوقع؟','Description: what happened and what did you expect?'))}${screenField()}`,
    async (data, form) => {
      const created = await send('/v2/support/tickets', 'POST', {kind: data.kind, subject: data.subject, body: data.body});
      try { await uploadScreens(created.id, created.message_id, form.elements.screens); }
      catch (error) { toast(error.message); }
      toast(sv('تم إرسال التذكرة ','Ticket sent ') + created.reference);
      const url = new URL(location.href); url.searchParams.set('ticket', created.id); history.replaceState(history.state, '', url);
      await supportView(main, created.id);
    });
  if (selected) await supportDetail(main, selected).catch(error => {
    main.querySelector('#support-detail').innerHTML = errorState(error);
  });
}

async function supportDetail(main, ident) {
  const provider = me.role === 'provider';
  const statuses = supportStatus(), kinds = supportKinds();
  const box = main.querySelector('#support-detail');
  const pending=loadingStatus(sv('جارٍ التحميل…','Loading…'));
  box.replaceChildren(pending);
  let result;
  try {
    result=await api('/v2/support/tickets/' + encodeURIComponent(ident));
  } catch(error) {
    if(pending.isConnected)box.innerHTML=errorState(error);
    return;
  }
  // Another selection or route has replaced the loading state.
  if(!pending.isConnected)return;
  const {ticket, messages}=result;
  const closed = ticket.status === 'closed';
  const statusControl = provider
    ? `<label class="field">${sv('حالة التذكرة','Ticket status')}<select id="support-status">${Object.entries(statuses).map(([k, v]) => `<option value="${k}" ${k === ticket.status ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`
    : closed ? '' : `<div class="actions">${ticket.status === 'resolved' ? button('support-reopen', sv('إعادة فتح','Reopen'), 'outline small') : ''}${button('support-close', sv('إغلاق التذكرة','Close ticket'), 'light small')}</div>`;
  box.innerHTML = `<header class="support-head"><div><h2 dir="auto">${esc(ticket.subject)}</h2><p class="small-text"><bdi dir="ltr">${esc(ticket.reference)}</bdi> · ${esc(kinds[ticket.kind])} · ${supportDate(ticket.created_at)}</p></div>${uiBadge(statuses[ticket.status], supportTone[ticket.status])}</header>
    ${statusControl}
    <div class="support-thread">${messages.map(m => `<div class="support-message ${m.side}">${messageBubble({direction: m.side === 'provider' ? 'out' : 'in', sender: esc(m.author || (m.side === 'provider' ? 'Labbily' : '')), body: m.body, metadata: esc(supportDate(m.created_at))})}
      ${m.attachments.length ? `<div class="support-files">${m.attachments.map((f, i) => `<a href="/api/v2/support/attachments/${esc(f.id)}" target="_blank" rel="noopener"><img src="/api/v2/support/attachments/${esc(f.id)}" alt="${esc(sv('لقطة شاشة ','Screenshot ') + (i + 1))}" loading="lazy" width="96" height="72"></a>`).join('')}</div>` : ''}</div>`).join('')}</div>
    ${closed ? `<p class="small-text">${sv('التذكرة مغلقة. افتح تذكرة جديدة إذا احتجت مساعدة.','This ticket is closed. Open a new ticket if you need more help.')}</p>`
      : `<form id="support-reply" class="stack">${errorBox}${area('body', provider ? sv('رد فريق Labbily','Labbily reply') : sv('ردك','Your reply'))}${screenField()}<div class="actions"><button type="submit">${sv('إرسال','Send')}</button></div></form>`}`;
  const refresh = () => supportView(main, ident);
  const reply = box.querySelector('#support-reply');
  if (reply) bindForm(reply, async data => {
    const sent = await send(`/v2/support/tickets/${ident}/messages`, 'POST', {body: data.body});
    try { await uploadScreens(ident, sent.id, reply.elements.screens); } catch (error) { toast(error.message); }
    await refresh();
  });
  const setStatus = async status => { await send(`/v2/support/tickets/${ident}/status`, 'PUT', {status, revision: ticket.revision}); await refresh(); };
  const statusSelect = box.querySelector('#support-status');
  if (statusSelect) statusSelect.onchange = () => setStatus(statusSelect.value).catch(error => { toast(error.message); statusSelect.value = ticket.status; });
  const close = box.querySelector('#support-close');
  if (close) close.onclick = () => setStatus('closed').catch(error => toast(error.message));
  const reopen = box.querySelector('#support-reopen');
  if (reopen) reopen.onclick = () => setStatus('open').catch(error => toast(error.message));
}
