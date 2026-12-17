// Product window (R2): one renderer for every product scene on the site. It mirrors the Labbily
// workspace (labbily/static: icon rail, conversation list, thread, customer details) with synthetic data.
// Claims: docs/blueprint/v1.0/P14/evidence/P14.02.md (C1-C12, C18-C21). Styles: assets/css/product.css.
import { esc, t } from './site.mjs';

const P = (c, ar, en) => esc(t(c.lang, ar, en));
const av = (letter, tone = '', ch = false, size = '') =>
  `<span class="pw-av${tone ? ' pw-av--' + tone : ''}${size ? ' pw-av--' + size : ''}" aria-hidden="true">${esc(letter)}${ch ? '<span class="pw-av__ch"></span>' : ''}</span>`;
const pill = (kind, label) => `<span class="pw-pill pw-pill--${kind}">${esc(label)}</span>`;
const owner = (c, letter, name) => `<span class="pw-owner">${av(letter, '', false, 'sm')}${esc(name)}</span>`;

/** Synthetic people shared by every scene, so the same story reads across the site. */
export const cast = c => ({
  noura: [t(c.lang, 'ن', 'N'), t(c.lang, 'نورة', 'Noura')],
  reem: [t(c.lang, 'ر', 'R'), t(c.lang, 'ريم', 'Reem')],
  sara: [t(c.lang, 'س', 'S'), t(c.lang, 'سارة', 'Sara')],
  omar: [t(c.lang, 'ع', 'O'), t(c.lang, 'عمر', 'Omar')],
});

/** Window chrome. `rail` marks the active rail icon (0-5). `body` fills the columns after the rail. */
export function frame(c, body, { rail = 1, label = '', hidden = false, extra = '' } = {}) {
  const icons = [0, 1, 2, 3, 4, 5].map(i => `<i${i === rail ? ' class="on"' : ''}></i>`).join('');
  const a11y = hidden ? ' aria-hidden="true"' : (label ? ` role="group" aria-label="${esc(label)}"` : '');
  return `<div class="pw"${a11y}>
  <div class="pw-rail" aria-hidden="true"><img src="${c.asset('brand/symbol.svg')}" alt="" width="24" height="24">${icons}</div>
  ${body}${extra}
</div>`;
}

const ROWS = c => [
  ['ن', '', P(c, 'نورة', 'Noura'), P(c, 'مرحبًا، أريد تعديل موعد استلام الطلب…', 'Hi, I would like to move my pickup…'), '10:42', '1', 'new', t(c.lang, 'جديدة', 'New'), 'is-live', 1],
  ['م', 'g', P(c, 'متجر الريحان', 'Rayhan Store'), P(c, 'تم التحويل، شكرًا لكم', 'Transfer sent, thank you'), '10:31', '', 'pay', t(c.lang, 'بانتظار الدفع', 'Awaiting payment'), '', 0],
  ['خ', 'p', P(c, 'خالد', 'Khaled'), P(c, 'هل يتوفر مقاس أكبر؟', 'Is a larger size available?'), '10:18', '2', 'int', t(c.lang, 'مهتم', 'Interested'), '', 0],
  ['س', 'o', P(c, 'سلمى', 'Salma'), P(c, 'متى يصل الطلب؟', 'When will my order arrive?'), '09:56', '', 'cust', t(c.lang, 'عميل', 'Customer'), '', 0],
  ['ف', '', P(c, 'فهد', 'Fahad'), P(c, 'أرسلت لكم صورة الفاتورة', 'I sent you the invoice photo'), '09:40', '', 'int', t(c.lang, 'مهتم', 'Interested'), '', 0],
];

/** Conversation list column. In the journey the first row carries step attributes. */
function list(c, { journey = false } = {}) {
  const k = cast(c);
  const rows = ROWS(c).map(([a, tone, name, text, time, unread, kind, label, cls, live]) => {
    const letter = c.lang === 'en' ? (name === 'Rayhan Store' ? 'R' : name[0]) : a;
    const ownerCell = live && journey
      ? `<span data-until="1" class="pw-owner pw-owner--none">${P(c, 'غير مسند', 'Unassigned')}</span><span data-from="2">${av(k.reem[0], '', false, 'sm')}</span>`
      : av(live ? k.reem[0] : (tone === 'p' ? k.sara[0] : k.omar[0]), '', false, 'sm');
    return `<li class="pw-row ${cls}">${av(letter, tone, true)}
      <span><span class="pw-row__name">${name}</span><span class="pw-row__text">${text}</span>${pill(kind, label)}</span>
      <span class="pw-row__meta"><time>${time}</time>${unread ? `<span class="pw-unread">${unread}</span>` : ''}${ownerCell}</span></li>`;
  }).join('');
  return `<div class="pw-list"><p class="pw-list__head">${P(c, 'المحادثات', 'Conversations')} <span class="pw-count">13</span></p>
    <p class="pw-search">${P(c, 'البحث في المحادثات', 'Search conversations')}</p><ul class="pw-rows">${rows}</ul></div>`;
}

/** Inbox: list + thread + customer details. journey=true adds step attributes (data-from/until/only). */
export function inbox(c, { journey = false, assignCard = false } = {}) {
  const k = cast(c);
  const J = (attr) => (journey ? ` ${attr}` : '');
  const state = journey
    ? `<span data-only="1 2">${pill('new', t(c.lang, 'جديدة', 'New'))}</span><span data-only="3">${pill('int', t(c.lang, 'قيد المعالجة', 'In progress'))}</span><span data-only="4">${pill('done', t(c.lang, 'محلولة', 'Resolved'))}</span>`
    : pill('new', t(c.lang, 'جديدة', 'New'));
  const ownerHead = journey
    ? `<span data-until="1" class="pw-owner pw-owner--none">${P(c, 'غير مسند', 'Unassigned')}</span><span data-from="2">${owner(c, ...k.reem)}</span>`
    : owner(c, ...k.reem);
  const thread = `<div class="pw-thread">
    <div class="pw-thread__head">${av(k.noura[0], '', true, 'lg')}<span class="pw-thread__who"><b>${esc(k.noura[1])}</b><small>${P(c, 'واتساب · منذ دقيقتين', 'WhatsApp · 2 minutes ago')}</small></span>${state}${ownerHead}</div>
    <ol class="pw-msgs">
      <li class="pw-bubble">${P(c, 'مرحبًا، أريد تعديل موعد استلام الطلب إلى الخميس.', 'Hi, I would like to move my order pickup to Thursday.')}<time>10:42</time></li>
      ${assignCard ? assignmentCard(c) : `<li class="pw-event"${J('data-from="2"')}><span class="pw-sig" aria-hidden="true"></span>${P(c, `أُسندت تلقائيًا إلى ${k.reem[1]} · الأقل انشغالًا (3 من 8)`, `Assigned to ${k.reem[1]} automatically · least busy (3 of 8)`)}</li>`}
      <li class="pw-note"${J('data-from="3"')}><span class="pw-note__tag">${P(c, 'ملاحظة داخلية · لا يراها العميل', 'Internal note · the customer never sees it')}</span><span class="pw-mention">@${esc(k.sara[1])}</span> ${P(c, 'هل موعد الخميس متاح في الفرع الشمالي؟', 'is Thursday free at the north branch?')}</li>
      <li class="pw-bubble pw-bubble--out"${J('data-from="3"')}>${P(c, 'أهلًا نورة، عدّلنا الموعد إلى الخميس من 4 إلى 6 مساءً.', 'Hi Noura, your pickup is now Thursday, 4 to 6 pm.')}<time>10:47</time></li>
      ${journey ? `<li class="pw-event" data-from="4">${P(c, `أغلقت ${k.reem[1]} المحادثة كمحلولة`, `${k.reem[1]} marked the conversation resolved`)}</li>` : ''}
    </ol>
    <div class="pw-composer" aria-hidden="true"><span class="pw-seg"><span class="on">${P(c, 'رد', 'Reply')}</span><span>${P(c, 'ملاحظة', 'Note')}</span></span>${P(c, 'اكتب ردًا…', 'Write a reply…')}</div>
  </div>`;
  const details = `<aside class="pw-details" aria-label="${P(c, 'بطاقة العميل', 'Customer card')}">
    <div class="pw-person">${av(k.noura[0], '', false, 'lg')}<span><b>${esc(k.noura[1])}</b><small>${P(c, 'عميلة منذ مارس', 'Customer since March')}</small></span></div>
    <dl class="pw-kv">
      <dt>${P(c, 'القناة', 'Channel')}</dt><dd>${P(c, 'واتساب', 'WhatsApp')}</dd>
      <dt>${P(c, 'المرحلة', 'Stage')}</dt><dd>${journey ? `<span data-until="2">${pill('new', t(c.lang, 'جديد', 'New'))}</span><span data-from="3">${pill('int', t(c.lang, 'مهتم', 'Interested'))}</span>` : pill('new', t(c.lang, 'جديد', 'New'))}</dd>
      <dt${J('data-from="2"')}>${P(c, 'المسؤول', 'Owner')}</dt><dd${J('data-from="2"')}>${esc(k.reem[1])}</dd>
      <dt>${P(c, 'هدف الرد', 'Reply target')}</dt><dd>${P(c, '15 دقيقة', '15 minutes')}</dd>
    </dl>
    <div class="pw-card"${J('data-from="4"')}><b>${P(c, 'متابعة مجدولة', 'Scheduled follow-up')}</b><small>${P(c, 'الخميس 3:30 م · تأكيد الاستلام', 'Thursday 3:30 pm · confirm pickup')}</small></div>
  </aside>`;
  return list(c, { journey }) + thread + details;
}

/** Assignment and teams (C2, C5, C21). */
export function assign(c) {
  const k = cast(c);
  const agents = [
    [k.reem, t(c.lang, 'متاحة · فريق الطلبات', 'Available · Orders team'), 3, 8, 'is-picked', true],
    [k.sara, t(c.lang, 'متاحة · فريق الطلبات', 'Available · Orders team'), 5, 8, '', true],
    [k.omar, t(c.lang, 'متاح · فريق المبيعات', 'Available · Sales team'), 7, 8, '', true],
    [[t(c.lang, 'ل', 'L'), t(c.lang, 'لينا', 'Lina')], t(c.lang, 'خارج الدوام', 'Off shift'), 0, 6, 'is-out', false],
  ].map(([[l, n], state, load, max, cls, on]) => `<li class="pw-agent ${cls}">${av(l, '', false)}
    <span><b>${esc(n)}</b><small><span class="pw-dot${on ? '' : ' pw-dot--off'}">${esc(state)}</span></small></span>
    <span class="pw-load"><i><b style="width:${Math.round(load / max * 100)}%"></b></i>${load}/${max}</span>
    ${cls === 'is-picked' ? pill('new', t(c.lang, 'التالية', 'Next')) : '<span></span>'}</li>`).join('');
  return `<div class="pw-main"><div class="pw-main__head"><b class="pw-main__title">${P(c, 'الإسناد التلقائي', 'Automatic assignment')}</b><span class="pw-tabs"><span class="on">${P(c, 'فريق الطلبات', 'Orders team')}</span><span>${P(c, 'فريق المبيعات', 'Sales team')}</span></span></div>
  <div class="pw-main__body"><ul class="pw-agents">${agents}</ul>
    <div class="pw-card"><b>${P(c, 'أوقات العمل وهدف الرد', 'Business hours and reply target')}</b><small>${P(c, 'الأحد إلى الخميس، 9 ص إلى 6 م · هدف أول رد 15 دقيقة', 'Sunday to Thursday, 9 am to 6 pm · first reply target 15 minutes')}</small></div></div></div>`;
}

/** Customers: stage board and follow-up task (C6, C7, C19). */
export function customers(c) {
  const cols = [
    ['new', t(c.lang, 'جديد', 'New'), [[t(c.lang, 'نورة', 'Noura'), t(c.lang, 'واتساب · اليوم', 'WhatsApp · today')], [t(c.lang, 'فهد', 'Fahad'), t(c.lang, 'إنستغرام · أمس', 'Instagram · yesterday')]]],
    ['int', t(c.lang, 'مهتم', 'Interested'), [[t(c.lang, 'خالد', 'Khaled'), t(c.lang, 'سأل عن المقاسات', 'Asked about sizes')]]],
    ['pay', t(c.lang, 'دفع', 'Payment'), [[t(c.lang, 'متجر الريحان', 'Rayhan Store'), t(c.lang, 'بانتظار التحويل', 'Awaiting transfer')]]],
    ['cust', t(c.lang, 'عميل', 'Customer'), [[t(c.lang, 'سلمى', 'Salma'), t(c.lang, 'طلب ثانٍ', 'Second order')]]],
  ].map(([kind, label, deals]) => `<div class="pw-col pw-col--${kind}"><p class="pw-col__head"><b>${esc(label)}</b><span>${deals.length}</span></p>
    ${deals.map(([n, s]) => `<div class="pw-deal"><b>${esc(n)}</b><small>${esc(s)}</small></div>`).join('')}</div>`).join('');
  return `<div class="pw-main"><div class="pw-main__head"><b class="pw-main__title">${P(c, 'مراحل العملاء', 'Customer stages')}</b><span class="pw-btn">${P(c, 'عميل جديد', 'New customer')}</span></div>
  <div class="pw-main__body"><div class="pw-board">${cols}</div>
    <div class="pw-task"><span><b>${P(c, 'مهمة: الاتصال بخالد لتأكيد المقاس', 'Task: call Khaled to confirm the size')}</b><small>${P(c, 'غدًا 11:00 ص · تذكير قبل 30 دقيقة · مرتبطة بالعميل', 'Tomorrow 11:00 am · reminder 30 minutes before · linked to the customer')}</small></span></div></div></div>`;
}

/** Reports: the real report tabs, export, and sample figures (C8). Sample data, labelled by the caption. */
export function reports(c) {
  const tabs = [['دورة العميل', 'Lifecycle'], ['الفريق', 'Team'], ['الرسائل', 'Messages'], ['المحادثات', 'Conversations'], ['الردود', 'Responses'], ['الحملات', 'Campaigns']]
    .map(([ar, en], i) => `<span${i === 0 ? ' class="on"' : ''}>${P(c, ar, en)}</span>`).join('');
  const kpis = [['محادثات مفتوحة', 'Open conversations', '18'], ['بانتظار الفريق', 'Waiting on team', '4'], ['محلولة اليوم', 'Resolved today', '27'], ['متوسط أول رد', 'Average first reply', t(c.lang, '6 د', '6 min')]]
    .map(([ar, en, v]) => `<div class="pw-kpi"><small>${P(c, ar, en)}</small><b>${esc(v)}</b></div>`).join('');
  const funnel = [['جديد', 'New', 42], ['مهتم', 'Interested', 23], ['دفع', 'Payment', 11], ['عميل', 'Customer', 9], ['غير مهتم', 'Not interested', 6]]
    .map(([ar, en, v], i) => `<div class="f${i + 1}"><i></i>${P(c, ar, en)}<b>${v}</b></div>`).join('');
  const bars = [38, 52, 44, 61, 57, 70, 48].map((h, i) => `<i${i === 5 ? ' class="hi"' : ''} style="height:${h}%"></i>`).join('');
  return `<div class="pw-main"><div class="pw-main__head"><b class="pw-main__title">${P(c, 'التقارير', 'Reports')}</b><span class="pw-btn">${P(c, 'تصدير CSV', 'Export CSV')}</span></div>
  <div class="pw-main__body"><div class="pw-tabs">${tabs}</div><div class="pw-kpis">${kpis}</div><div class="pw-funnel">${funnel}</div><div class="pw-bars" aria-hidden="true">${bars}</div></div></div>`;
}

/** Automation: a flow built only from real builder nodes (labbily/static/workflow-graph.js), no sending (C12). */
export function automation(c) {
  const node = (ic, title, sub, cls = '') => `<div class="pw-node ${cls}"><span class="pw-node__ic" aria-hidden="true">${ic}</span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span></div>`;
  return `<div class="pw-main"><div class="pw-main__head"><b class="pw-main__title">${P(c, 'مسار: طلبات التعديل', 'Flow: change requests')}</b><span class="pw-tabs"><span class="on">${P(c, 'مسودة', 'Draft')}</span></span></div>
  <div class="pw-main__body"><div class="pw-flow">
    ${node('◆', t(c.lang, 'محادثة جديدة', 'New conversation'), t(c.lang, 'البداية', 'Trigger'), 'pw-node--trigger')}<span class="pw-link"></span>
    ${node('?', t(c.lang, 'شرط', 'Condition'), t(c.lang, 'الرسالة تحتوي «موعد»', 'Message contains “pickup”'))}
    <div class="pw-branch"><div class="pw-flow"><span class="pw-chip">${P(c, 'نعم', 'Yes')}</span>${node('#', t(c.lang, 'إضافة وسم', 'Add tag'), t(c.lang, 'تعديل موعد', 'Pickup change'))}<span class="pw-link"></span>${node('→', t(c.lang, 'إسناد إلى موظف', 'Assign to a teammate'), t(c.lang, 'فريق الطلبات', 'Orders team'))}</div>
    <div class="pw-flow"><span class="pw-chip">${P(c, 'لا', 'No')}</span>${node('✎', t(c.lang, 'ملاحظة داخلية', 'Internal note'), t(c.lang, 'راجع الطلب يدويًا', 'Review by hand'))}</div></div>
  </div></div></div>`;
}

export const SCREENS = {
  inbox: { rail: 1, render: inbox, ar: 'صندوق الوارد', en: 'Inbox' },
  assign: { rail: 3, render: assign, ar: 'الإسناد والفرق', en: 'Assignment and teams' },
  customers: { rail: 2, render: customers, ar: 'العملاء والمتابعات', en: 'Customers and follow-ups' },
  reports: { rail: 4, render: reports, ar: 'التقارير', en: 'Reports' },
  automation: { rail: 5, render: automation, ar: 'الأتمتة', en: 'Automation' },
};

/** One screen inside a window, decorative (aria-hidden) with its summary given by the caller. */
export const screen = (c, id, opts = {}) => frame(c, SCREENS[id].render(c, opts), { rail: SCREENS[id].rail, hidden: opts.hidden !== false, ...opts });

/** What each screen shows, said in words for screen readers and for the static fallback. */
const SUMMARY = {
  inbox: ['صندوق وارد مشترك: رسالة نورة الجديدة أُسندت تلقائيًا إلى ريم، مع ملاحظة داخلية تذكر سارة، ثم رد للعميلة.', 'A shared inbox: Noura’s new message was assigned to Reem automatically, with an internal note mentioning Sara, then a reply to the customer.'],
  assign: ['الإسناد التلقائي داخل فريق: ريم هي التالية لأنها الأقل انشغالًا (3 من 8)، ولينا خارج الدوام فلا تُسند إليها محادثات. أوقات العمل وهدف أول رد قابلان للضبط.', 'Automatic assignment within a team: Reem is next because she is least busy (3 of 8), and Lina is off shift so she gets none. Business hours and the first-reply target are configurable.'],
  customers: ['مراحل العملاء من جديد إلى مهتم ثم دفع ثم عميل، ومهمة مرتبطة بالعميل مع تذكير.', 'Customer stages from new to interested, payment and customer, and a task linked to a customer with a reminder.'],
  reports: ['تقارير دورة العميل والفريق والرسائل والمحادثات والردود والحملات، مع تصدير CSV. الأرقام في المحاكاة مصطنعة.', 'Reports on lifecycle, team, messages, conversations, responses and campaigns, with CSV export. The figures in the simulation are sample data.'],
  automation: ['مسار أتمتة مرئي: عند محادثة جديدة يُفحص شرط، ثم يُضاف وسم وتُسند إلى فريق، أو تُكتب ملاحظة داخلية.', 'A visual automation flow: on a new conversation a condition is checked, then a tag is added and it is assigned to a team, or an internal note is written.'],
};

/** A screen as a figure: the window is decorative, its summary is the figure's text alternative. */
export const productFigure = (c, id) => `<figure class="fx__stage"><p class="visually-hidden">${esc(t(c.lang, ...SUMMARY[id]))}</p>${screen(c, id)}<figcaption class="frame__caption">${esc(t(c.lang, 'محاكاة ببيانات مصطنعة', 'Simulation with sample data'))}</figcaption></figure>`;

/** Module tour: tabs that switch the product window. Without JS only the inbox shows and the tabs are hidden. */
export function tour(c, { assignCard = false } = {}) {
  const ids = Object.keys(SCREENS);
  const tabs = ids.map((id, i) => `<button type="button" role="tab" id="tour-tab-${id}" data-tour-to="${id}" aria-controls="tour-panel-${id}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${esc(SCREENS[id][c.lang])}</button>`).join('');
  const panels = ids.map((id, i) => `<div class="tour__panel" role="tabpanel" id="tour-panel-${id}" aria-labelledby="tour-tab-${id}"${i ? ' hidden' : ''}>
    <p class="visually-hidden">${esc(t(c.lang, ...SUMMARY[id]))}</p>${screen(c, id, i === 0 && assignCard ? { assignCard } : {})}</div>`).join('');
  return `<div class="tour" data-tour>
  <div class="tour-tabs" role="tablist" aria-label="${esc(t(c.lang, 'وحدات المنتج', 'Product areas'))}">${tabs}</div>
  <div class="tour__stage">${panels}</div>
  <p class="frame__caption">${esc(t(c.lang, 'محاكاة ببيانات مصطنعة', 'Simulation with sample data'))}</p>
</div>`;
}

/** The single orchestrated moment: in the hero thread the assignment arrives as a card that rises once (site.js). */
function assignmentCard(c) {
  const k = cast(c);
  return `<li class="pw-float pw-float--inline hero-float" data-hero-float>${av(k.reem[0])}<span><b>${P(c, `أُسندت إلى ${k.reem[1]}`, `Assigned to ${k.reem[1]}`)}</b><small>${P(c, 'تلقائيًا · الأقل انشغالًا الآن · 3 من 8 محادثات', 'Automatically · least busy now · 3 of 8 conversations')}</small></span></li>`;
}

/* ---- Capability fragments (R2, P14.06): small, decorative slices of the workspace for the home grid and features. ---- */
const role = (c, letter, name, label, scope, tone) =>
  `<li class="pw-mini-row">${av(letter, tone, false, 'sm')}<b>${esc(name)}</b><span class="pw-role">${esc(label)}</span><small>${esc(scope)}</small></li>`;

export const FRAGMENTS = {
  // C9: roles; sales agents see only their own conversations.
  roles: c => {
    const k = cast(c);
    return `<ul class="pw-mini-list">
      ${role(c, k.omar[0], k.omar[1], t(c.lang, 'مدير', 'Admin'), t(c.lang, 'الإعدادات والفريق', 'Settings and team'))}
      ${role(c, k.sara[0], k.sara[1], t(c.lang, 'مشرف', 'Supervisor'), t(c.lang, 'متابعة المحادثات', 'Oversees conversations'))}
      ${role(c, k.reem[0], k.reem[1], t(c.lang, 'مبيعات', 'Sales'), t(c.lang, 'محادثاتها فقط', 'Her conversations only'))}
    </ul>`;
  },
  // C5: business hours, holidays and a first-reply target (configurable in service settings; sample values match the assign screen).
  hours: c => {
    const days = t(c.lang, ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'], ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    return `<div class="pw-days">${days.map((d, i) => `<span${i < 5 ? ' class="on"' : ''}>${esc(d)}</span>`).join('')}</div>
    <dl class="pw-kv"><dt>${P(c, 'ساعات العمل', 'Hours')}</dt><dd><bdi>9:00 – 18:00</bdi></dd><dt>${P(c, 'هدف أول رد', 'First-reply target')}</dt><dd>${P(c, '15 دقيقة', '15 minutes')}</dd><dt>${P(c, 'العطل', 'Holidays')}</dt><dd>${P(c, 'تُستثنى من الهدف', 'Excluded from the target')}</dd></dl>`;
  },
  // C18: a mention inside an internal note.
  notes: c => {
    const k = cast(c);
    return `<div class="pw-note"><span class="pw-note__tag">${P(c, 'ملاحظة داخلية · لا يراها العميل', 'Internal note · the customer never sees it')}</span><span class="pw-mention">@${esc(k.sara[1])}</span> ${P(c, 'العميلة تفضّل الاستلام مساءً.', 'the customer prefers evening pickup.')}</div>
    <p class="pw-ping">${av(k.sara[0], '', false, 'sm')}<span>${P(c, `أشارت إليك ${k.reem[1]} في محادثة نورة`, `${k.reem[1]} mentioned you in Noura’s conversation`)}</span></p>`;
  },
  // C19: a task linked to a customer, with a reminder and weekly recurrence.
  tasks: c => {
    const k = cast(c);
    return `<div class="pw-card"><b>${P(c, `اتصال متابعة مع ${k.noura[1]}`, `Follow-up call with ${k.noura[1]}`)}</b><small>${P(c, 'الخميس 3:30 م · تذكير قبل 30 دقيقة', 'Thursday 3:30 pm · reminder 30 minutes before')}</small><small>${P(c, 'يتكرر أسبوعيًا · مرتبطة بالعميلة', 'Repeats weekly · linked to the customer')}</small></div>`;
  },
  // C20: audit log entries (actions recorded by audit() in labbily/*.py).
  audit: c => {
    const k = cast(c);
    const line = (who, what, time) => `<li><time>${esc(time)}</time><span><b>${esc(who)}</b> ${esc(what)}</span></li>`;
    return `<ol class="pw-log">
      ${line(k.reem[1], t(c.lang, 'نقلت نورة إلى مرحلة «عميل»', 'moved Noura to the Customer stage'), '10:52')}
      ${line(k.omar[1], t(c.lang, 'حدّث بيانات عضو في الفريق', 'updated a team member'), '10:31')}
      ${line(k.sara[1], t(c.lang, 'صدّرت قائمة جهات الاتصال', 'exported the contact list'), '09:58')}
    </ol>`;
  },
  // C10: the same pieces read correctly in Arabic and English.
  bidi: c => `<div class="pw-bidi">
    <p dir="rtl" lang="ar"><span class="pw-pill pw-pill--int">مهتم</span><span>أُسندت إلى ريم</span></p>
    <p dir="ltr" lang="en"><span class="pw-pill pw-pill--int">Interested</span><span>Assigned to Reem</span></p>
  </div>`,
};

/** A fragment in a small window-like surface; decorative, its meaning is in the card text beside it. */
export const fragment = (c, id) => `<div class="pw-mini" aria-hidden="true">${FRAGMENTS[id](c)}</div>`;
