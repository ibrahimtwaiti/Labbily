// Product window (R3): one renderer for every product scene on the site. It mirrors the Labbily workspace as it is
// today (labbily/static/workspace-controls.css, R06 monochrome light theme, P10.4 conversation canvas), with synthetic data.
// Reference captures of the real workspace: docs/blueprint/v1.0/P14/R3/R3.03.md. Claims: P14/evidence/P14.02.md.
// Scenes are driven by one scalar position (site.js): an element with data-at="n" shows once pos >= n, and
// data-till="m" hides it again from m. The hero plays positions 0-9 on a timer; the story maps scroll to 1-6.99.
import { esc, t } from './site.mjs';

const P = (c, ar, en) => esc(t(c.lang, ar, en));
const at = (a, b) => (a == null ? '' : ` data-at="${a}"`) + (b == null ? '' : ` data-till="${b}"`);

/** Position flags, shared with site.js: data-at/data-till -> is-on (inside the range); the others switch on from their value. */
export const FLAGS = { 'sel-at': 'is-sel', 'pick-at': 'is-picked', 'open-at': 'is-open' };
/** Bake the classes a scene has at `pos` into its HTML, so it reads complete without JS and under reduced motion. */
export function settle(html, pos) {
  return html.replace(/<([a-z0-9]+)(\s(?:[^>]*?\s)?data-(?:at|till|sel-at|pick-at|open-at)="[^"]*"[^>]*)>/gi, (m, tag, attrs) => {
    const get = name => { const r = new RegExp(`\\sdata-${name}="([^"]*)"`).exec(attrs); return r ? parseFloat(r[1]) : null; };
    const add = [];
    const a = get('at'), b = get('till');
    if ((a != null || b != null) && (a == null || pos >= a) && (b == null || pos < b)) add.push('is-on');
    for (const [name, cls] of Object.entries(FLAGS)) { const v = get(name); if (v != null && pos >= v) add.push(cls); }
    if (!add.length) return m;
    return /\sclass="/.test(attrs) ? `<${tag}${attrs.replace(/\sclass="([^"]*)"/, (x, cl) => ` class="${cl} ${add.join(' ')}"`)}>` : `<${tag} class="${add.join(' ')}"${attrs}>`;
  });
}

/* ---- channel marks: the workspace's own glyphs (labbily/static/ui-components.js, workspace.css) ---- */
const MARKS = {
  whatsapp: '<path class="cm-line" d="M20.7 11.7a8.7 8.7 0 0 1-12.9 7.7l-4.6 1.3 1.3-4.5a8.7 8.7 0 1 1 16.2-4.5Z"/><path class="cm-fill" d="M8.4 6.8c-.8 0-1.5 1-1.5 2.1 0 2.4 3.7 6.7 7.4 7.5 1.6.4 3.1-.8 3-2 0-.3-.3-.4-.7-.6l-2-1c-.5-.2-.6.1-1.1.8-.2.3-.5.3-.8.2-1.5-.6-2.8-1.7-3.6-3.1-.2-.3 0-.5.3-.8.5-.6.6-.8.4-1.2l-.7-1.6c-.2-.4-.4-.4-.7-.3Z"/>',
  instagram: '<rect class="cm-line" x="3.5" y="3.5" width="17" height="17" rx="5"/><circle class="cm-line" cx="12" cy="12" r="4"/><circle class="cm-fill" cx="17.2" cy="6.8" r="1.25"/>',
  messenger: '<path class="cm-fill" d="M12 2.3C6.6 2.3 2.4 6.2 2.4 11.5c0 2.8 1.1 5.1 3.2 6.8l.2 2.5c0 .6.6 1 1.2.7l2.6-1.4c.8.2 1.6.3 2.4.3 5.5 0 9.6-3.9 9.6-9 0-5.2-4.1-9.1-9.6-9.1Z"/><path class="cm-cut" d="m5.9 14.3 4.5-6 3.3 2.4 4.4-2.7-4.5 6-3.3-2.4Z"/>',
  webchat: '<path class="cm-fill" d="M5.5 4.5h13A2 2 0 0 1 20.5 6.5v8.5a2 2 0 0 1-2 2H10.2l-4.6 3.4V17H5.5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z"/><circle class="cm-cut" cx="8.3" cy="10.8" r="1.25"/><circle class="cm-cut" cx="12" cy="10.8" r="1.25"/><circle class="cm-cut" cx="15.7" cy="10.8" r="1.25"/>',
  tiktok: '<path class="cm-fill" d="M14 2h3.2c.2 2.5 1.7 4.3 4.4 4.6v3.3a8.5 8.5 0 0 1-4.4-1.6V16a6 6 0 1 1-7-5.9v3.4a2.8 2.8 0 1 0 3.8 2.6Z"/>',
  snapchat: '<path class="cm-snap" d="M6.9 10c-.6-3.8 1.3-7 5.1-7s5.7 3.2 5.1 7c1.2.3 2-.9 2.5-.1.5 1-1.4 1.7-2.2 2.1.4 2.2 2.3 3.9 4.1 4.4-.3 1-1.4 1.2-2.6 1.4l-.5 1.4c-1.3-.3-2.2-.4-3.3.4-1.8 1.5-4.4 1.5-6.2 0-1.1-.8-2-.7-3.3-.4l-.5-1.4c-1.2-.2-2.3-.4-2.6-1.4 1.8-.5 3.7-2.2 4.1-4.4-.8-.4-2.7-1.1-2.2-2.1.5-.8 1.3.4 2.5.1Z"/>',
};
export const CHANNEL_NAMES = { whatsapp: ['واتساب', 'WhatsApp'], instagram: ['إنستغرام', 'Instagram'], messenger: ['ماسنجر', 'Messenger'], webchat: ['دردشة الموقع', 'Website chat'], tiktok: ['تيك توك', 'TikTok'], snapchat: ['سناب شات', 'Snapchat'] };
export const badge = (ch, size = '') => `<span class="ch-badge${size ? ' ch-badge--' + size : ''}" data-ch="${ch}" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false">${MARKS[ch]}</svg></span>`;

/** Avatar as in the workspace: initial on a pastel of the contact's hue, an optional channel badge at the corner. */
const av = (letter, hue = 222, { ch = '', size = '' } = {}) =>
  `<span class="pw-av${size ? ' pw-av--' + size : ''}" style="--hue:${hue}" aria-hidden="true">${esc(letter)}${ch ? badge(ch) : ''}</span>`;
const pill = (kind, label, extra = '') => `<span class="pw-pill pw-pill--${kind}"${extra}>${esc(label)}</span>`;
const svg = (c, id) => `<svg class="pw-ic" aria-hidden="true" focusable="false"><use href="${c.asset('brand/icons.svg')}#${id}"></use></svg>`;
const TICK = '<path d="M5 12.5l4 4L19 7"/>', TICKS = '<path d="M2 12.5l4 4L16 7"/><path d="M11.5 15.5l1 1L22.5 7"/>';
const ticks = (state, a, b) => `<span class="pw-state" data-state="${state}"${at(a, b)}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${state === 'sent' ? TICK : TICKS}</svg></span>`;

/** Synthetic people shared by every scene, so the same story reads across the site. [initial, name, hue] */
export const cast = c => ({
  noura: [t(c.lang, 'ن', 'N'), t(c.lang, 'نورة', 'Noura'), 160],
  khaled: [t(c.lang, 'خ', 'K'), t(c.lang, 'خالد', 'Khaled'), 28],
  reem: [t(c.lang, 'ر', 'R'), t(c.lang, 'ريم', 'Reem'), 262],
  sara: [t(c.lang, 'س', 'S'), t(c.lang, 'سارة', 'Sara'), 330],
  omar: [t(c.lang, 'ع', 'O'), t(c.lang, 'عمر', 'Omar'), 205],
  lina: [t(c.lang, 'ل', 'L'), t(c.lang, 'لينا', 'Lina'), 95],
});
const who = p => av(p[0], p[2], { size: 'sm' });

/** The two conversations the hero alternates between and the story follows (A). */
const SCN = c => {
  const k = cast(c);
  return {
    a: {
      p: k.noura, ch: 'whatsapp', agent: k.reem, load: [3, 8], time: '10:42', reply: '10:44',
      in: t(c.lang, 'مرحبًا، أريد تعديل موعد استلام الطلب إلى الخميس.', 'Hi, can I move my order pickup to Thursday?'),
      out: t(c.lang, `أهلًا ${k.noura[1]}، عدّلنا الموعد إلى الخميس من 4 إلى 6 مساءً.`, `Hi ${k.noura[1]}, your pickup is now Thursday, 4 to 6 pm.`),
      typed: t(c.lang, 'أهلًا نورة، عدّلنا الموعد…', 'Hi Noura, your pickup is now…'),
      from: ['new', t(c.lang, 'جديد', 'New')], to: ['int', t(c.lang, 'مهتم', 'Interested')],
    },
    b: {
      p: k.khaled, ch: 'instagram', agent: k.sara, load: [2, 8], time: '11:05', reply: '11:07',
      in: t(c.lang, 'هل يتوفر مقاس أكبر من هذا الطراز؟', 'Is this style available in a larger size?'),
      out: t(c.lang, 'نعم، يتوفر المقاس XL. هل أرسل لك رابط الطلب؟', 'Yes, it comes in XL. Shall I send you the order link?'),
      typed: t(c.lang, 'نعم، يتوفر المقاس XL…', 'Yes, it comes in XL…'),
      from: ['int', t(c.lang, 'مهتم', 'Interested')], to: ['pay', t(c.lang, 'دفع', 'Payment')],
    },
  };
};

/* ---- window parts ---- */
const RAIL = ['list', 'chat', 'customers', 'calendar', 'team', 'automation', 'reports'];
/** Icon rail. `on` is the active item id from RAIL; `onAt` lets a scene move the active item with position. */
export function rail(c, on = 'chat', moves = []) {
  const items = RAIL.map(id => {
    const step = moves.find(m => m[0] === id);
    const cls = id === on && !moves.length ? ' class="on"' : '';
    return `<i${cls}${step ? at(step[1], step[2]) + ' data-on' : ''}>${svg(c, id)}</i>`;
  }).join('');
  return `<div class="pw-rail" aria-hidden="true"><img src="${c.asset('brand/symbol.svg')}" alt="" width="26" height="19">${items}</div>`;
}

/** Window chrome around the columns. */
export function frame(c, body, { railOn = 'chat', railMoves = [], label = '', hidden = false, cls = '' } = {}) {
  const a11y = hidden ? ' aria-hidden="true"' : (label ? ` role="group" aria-label="${esc(label)}"` : '');
  return `<div class="pw${cls ? ' ' + cls : ''}"${a11y}>${rail(c, railOn, railMoves)}${body}</div>`;
}

const STATIC_ROWS = c => [
  [t(c.lang, 'م', 'R'), 120, t(c.lang, 'متجر الريحان', 'Rayhan Store'), t(c.lang, 'تم التحويل، شكرًا لكم', 'Transfer sent, thank you'), '10:31', 'whatsapp', 'omar'],
  [t(c.lang, 'س', 'S'), 300, t(c.lang, 'سلمى', 'Salma'), t(c.lang, 'متى يصل الطلب؟', 'When will my order arrive?'), '09:56', 'messenger', 'sara'],
  [t(c.lang, 'ف', 'F'), 45, t(c.lang, 'فهد', 'Fahad'), t(c.lang, 'أرسلت لكم صورة الفاتورة', 'I sent you the invoice photo'), '09:40', 'webchat', 'omar'],
];

const row = (c, [letter, hue, name, text, time, ch, owner], { cls = '', extra = '', unread = '', ownerHtml = '' } = {}) => {
  const k = cast(c);
  return `<li class="pw-row${cls}"${extra}>${av(letter, hue, { ch })}
    <span class="pw-row__main"><span class="pw-row__name">${esc(name)}</span><span class="pw-row__text">${esc(text)}</span></span>
    <span class="pw-row__meta"><time>${time}</time>${unread}${ownerHtml || (owner ? who(k[owner]) : '')}</span></li>`;
};

/** Conversation list. `live` rows come first; their states are driven by data-at. */
function list(c, { live = '', count = '12', countAttr = '' } = {}) {
  const rows = live + STATIC_ROWS(c).map(r => row(c, r)).join('');
  return `<div class="pw-list"><p class="pw-list__head"><b>${P(c, 'المحادثات', 'Conversations')}</b> <span class="pw-count"${countAttr}>${count}</span></p>
    <p class="pw-search">${svg(c, 'list')}${P(c, 'البحث في المحادثات…', 'Search conversations…')}</p>
    <p class="pw-filters"><span>${P(c, 'كل المحادثات', 'All conversations')}</span><span><i class="pw-live-dot"></i>${P(c, 'نشطة', 'Active')}</span></p>
    <ul class="pw-rows">${rows}</ul></div>`;
}

/** Owner picker in the thread head: "Unassigned" until `from`, then the agent. */
const ownerPick = (c, agent, from, till) => from == null
  ? `<span class="pw-pick">${who(agent)}${esc(agent[1])}</span>`
  : `<span class="pw-pick pw-pick--none"${at(null, from)}>${svg(c, 'team')}${P(c, 'غير مسند', 'Unassigned')}</span><span class="pw-pick"${at(from, till)}>${who(agent)}${esc(agent[1])}</span>`;

/** Thread: head, canvas with the workspace motif, messages and the composer card. */
function thread(c, s, { b = {}, extra = '', scope = '' } = {}) {
  const k = cast(c);
  const ch = t(c.lang, ...CHANNEL_NAMES[s.ch]);
  const state = b.resolve != null
    ? `<span${at(null, b.resolve)}>${P(c, 'مفتوحة', 'Open')}</span><span${at(b.resolve)}>${P(c, 'محلولة', 'Resolved')}</span>`
    : P(c, 'مفتوحة', 'Open');
  return `<div class="pw-thread"${scope}>
    <div class="pw-thread__head">${av(s.p[0], s.p[2], { ch: s.ch, size: 'lg' })}
      <span class="pw-thread__who"><b>${esc(s.p[1])}</b><small><span class="pw-caps">${esc(ch)}</span> · ${state}</small></span>
      ${ownerPick(c, s.agent, b.assign)}<span class="pw-iconbtn">${svg(c, 'list')}</span></div>
    <ol class="pw-msgs">
      <li class="pw-day"><span>${P(c, 'اليوم', 'Today')}</span></li>
      <li class="pw-msg pw-msg--in" style="--hue:${s.p[2]}" data-initial="${esc(s.p[0])}"${at(b.in)}><span class="pw-msg__sender">${esc(s.p[1])}</span>${esc(s.in)}<small><time>${s.time}</time></small></li>
      ${b.assign != null ? `<li class="pw-sys"${at(b.assign)}><span>${P(c, `أُسندت تلقائيًا إلى ${s.agent[1]} · الأقل انشغالًا (${s.load[0]} من ${s.load[1]})`, `Assigned to ${s.agent[1]} automatically · least busy (${s.load[0]} of ${s.load[1]})`)}</span></li>` : ''}
      ${extra}
      ${b.typing != null ? `<li class="pw-typing"${at(b.typing, b.out)} aria-hidden="true"><span>${esc(s.agent[1])}</span><i></i><i></i><i></i></li>` : ''}
      <li class="pw-msg pw-msg--out"${at(b.out)}><span class="pw-msg__sender">${esc(s.agent[1])}</span>${esc(s.out)}<small><time>${s.reply}</time>${b.read != null ? ticks('sent', b.out, b.read) + ticks('read', b.read) : ticks('read')}</small></li>
    </ol>
    ${composer(c, s, b)}
  </div>`;
}

/** The composer card (P10.4): text, tools, reply/note switch and the round send button. */
function composer(c, s = null, b = {}) {
  const typing = s && b.typing != null
    ? `<span class="pw-composer__ph"${at(null, b.typing)}>${P(c, 'اكتب رسالة', 'Write a message')}</span><span class="pw-composer__typed"${at(b.typing, b.out)}><span>${esc(s.typed)}</span></span><span class="pw-composer__ph"${at(b.out)}>${P(c, 'اكتب رسالة', 'Write a message')}</span>`
    : `<span class="pw-composer__ph">${P(c, 'اكتب رسالة', 'Write a message')}</span>`;
  return `<div class="pw-composer" aria-hidden="true"><div class="pw-composer__text">${typing}</div>
    <div class="pw-composer__bar"><span class="pw-send${b.typing != null ? '" data-pulse-at="' + b.typing : ''}">${svg(c, 'send')}</span>
      <span class="pw-seg"><span class="on">${svg(c, 'chat')}${P(c, 'رد', 'Reply')}</span><span>${svg(c, 'note')}${P(c, 'ملاحظة', 'Note')}</span></span>
      <span class="pw-tools">${svg(c, 'note')}${svg(c, 'calendar')}${svg(c, 'link-out')}</span></div></div>`;
}

/** Details column: contact fields, stage, owner and follow-up. */
function details(c, s, { b = {}, scope = '' } = {}) {
  const ch = t(c.lang, ...CHANNEL_NAMES[s.ch]);
  const stage = b.stage != null
    ? `${pill(s.from[0], s.from[1], at(null, b.stage))}${pill(s.to[0], s.to[1], at(b.stage))}`
    : pill(s.to[0], s.to[1]);
  const owner = b.assign != null
    ? `<span${at(null, b.assign)} class="pw-muted">—</span><span${at(b.assign)}>${esc(s.agent[1])}</span>`
    : esc(s.agent[1]);
  return `<aside class="pw-details"${scope}><p class="pw-tabsline"><span class="on">${P(c, 'التفاصيل', 'Details')}</span><span>${P(c, 'المهام', 'Tasks')}</span></p>
    <div class="pw-panel"><p class="pw-panel__head">${P(c, 'حقول جهة الاتصال', 'Contact fields')}</p>
      <div class="pw-person">${av(s.p[0], s.p[2], { ch: s.ch, size: 'lg' })}<b>${esc(s.p[1])}</b></div>
      <dl class="pw-kv">
        <dt>${P(c, 'القناة', 'Channel')}</dt><dd>${badge(s.ch)}${esc(ch)}</dd>
        <dt>${P(c, 'المرحلة', 'Stage')}</dt><dd>${stage}</dd>
        <dt>${P(c, 'المسؤول', 'Owner')}</dt><dd>${owner}</dd>
        <dt>${P(c, 'هدف الرد', 'Reply target')}</dt><dd>${P(c, '15 دقيقة', '15 minutes')}</dd>
      </dl></div>
    <div class="pw-panel pw-task"${at(b.task)}><span class="pw-check"></span><span><b>${P(c, `اتصال متابعة مع ${s.p[1]}`, `Follow-up call with ${s.p[1]}`)}</b><small>${P(c, 'الخميس 3:30 م · تذكير قبل 30 دقيقة', 'Thursday 3:30 pm · reminder 30 minutes before')}</small></span></div>
  </aside>`;
}

/** Static inbox (features page): the conversation in its final state. */
export function inbox(c) {
  const s = SCN(c).a;
  const k = cast(c);
  const note = `<li class="pw-msg pw-msg--note"><span class="pw-msg__sender">${P(c, `ملاحظة داخلية · ${k.reem[1]}`, `Internal note · ${k.reem[1]}`)}</span><span class="pw-mention">@${esc(k.sara[1])}</span> ${P(c, 'هل موعد الخميس متاح في الفرع الشمالي؟', 'is Thursday free at the north branch?')}<small><time>10:43</time></small></li>`;
  const live = row(c, [s.p[0], s.p[2], s.p[1], s.in, s.time, s.ch, 'reem'], { cls: ' is-sel' });
  return settle(list(c, { live }) + thread(c, s, { b: { assign: 0 }, extra: note }) + details(c, s, { b: { task: 0 } }), 99);
}

/* ---- R3.04/R3.05: the hero's live window. Two conversations alternate; each plays beats 1-9 (site.js). ----
   1 a message arrives (notification) · 2 it lands in the list and the count rises · 3 it is opened · 4 it is assigned
   5 the agent types · 6 the reply is sent · 7 it is read and the customer's stage moves · 8 the event shows elsewhere
   (a follow-up task, the stage board) · 9 it is resolved and the next conversation begins. */
const HB = { in: 0, assign: 4, typing: 5, out: 6, read: 7, stage: 7, task: 8, resolve: 9 };
export function liveScene(c) {
  const all = SCN(c);
  const k = cast(c);
  const liveRow = (id, s) => row(c, [s.p[0], s.p[2], s.p[1], s.in, s.time, s.ch, ''], {
    cls: ' pw-row--live', extra: ` data-row="${id}"`,
    unread: `<span class="pw-unread"${at(2, 3)}>1</span>`,
    ownerHtml: `<span class="pw-owner-none"${at(null, 4)}>${svg(c, 'team')}</span><span${at(4)}>${who(s.agent)}</span>`,
  });
  // Static state (no JS, reduced motion): conversation A near its end (beat 8); B is the earlier, resolved one.
  const rows = settle(liveRow('a', all.a), 8).replace('pw-row--live', 'pw-row--live is-sel') + settle(liveRow('b', all.b), 9);
  const parts = id => settle(thread(c, all[id], { b: HB, scope: ` data-part="${id}"` }) + details(c, all[id], { b: HB, scope: ` data-part="${id}"` }), id === 'a' ? 8 : 9);
  const win = frame(c, list(c, { live: rows, count: '13', countAttr: ' data-count' }) + parts('a') + parts('b'), { hidden: true, cls: 'pw--live' });
  // Event cards raised above the window, each tied to a beat of the current conversation.
  const ev = (id, s) => `
    <div class="ev ev--msg" data-part="${id}"${at(1, 3)}>${av(s.p[0], s.p[2], { ch: s.ch })}<span><b>${P(c, `رسالة جديدة من ${s.p[1]}`, `New message from ${s.p[1]}`)}</b><small>${esc(s.in)}</small></span></div>
    <div class="ev ev--assign" data-part="${id}"${at(4, 6)}>${av(s.agent[0], s.agent[2])}<span><b>${P(c, `أُسندت إلى ${s.agent[1]}`, `Assigned to ${s.agent[1]}`)}</b><small>${P(c, `تلقائيًا · الأقل انشغالًا · ${s.load[0]} من ${s.load[1]}`, `Automatically · least busy · ${s.load[0]} of ${s.load[1]}`)}</small></span></div>
    <div class="ev ev--stage" data-part="${id}"${at(7, 9)}><span><b>${P(c, 'تحدّثت مرحلة العميل', 'Customer stage updated')}</b><small class="ev__pills">${pill(s.from[0], s.from[1])}<span class="ev__to" aria-hidden="true"></span>${pill(s.to[0], s.to[1])}</small></span></div>
    ${id === 'a'
      ? `<div class="ev ev--task" data-part="a"${at(8, 10)}><span class="pw-check"></span><span><b>${P(c, 'مهمة متابعة أُنشئت', 'Follow-up task created')}</b><small>${P(c, 'الخميس 3:30 م · مرتبطة بنورة', 'Thursday 3:30 pm · linked to Noura')}</small></span></div>`
      : `<div class="ev ev--board" data-part="b"${at(8, 10)}><b>${P(c, 'مراحل العملاء', 'Customer stages')}</b><span class="ev__board"><span>${P(c, 'مهتم', 'Interested')}<i></i></span><span>${P(c, 'دفع', 'Payment')}<i class="on">${esc(s.p[1])}</i></span></span></div>`}`;
  return `<div class="stage__tilt">${win}<div class="stage__events" aria-hidden="true">${settle(ev('a', all.a), 8)}${ev('b', all.b)}</div></div>`;
}

/** What the hero shows, in words, for screen readers and as the static fallback. */
export const liveSummary = c => t(c.lang,
  'عرض حي لصندوق وارد لبيلي ببيانات مصطنعة: تصل رسالة من نورة على واتساب، فتظهر في القائمة ويرتفع العدد، ثم تُسند تلقائيًا إلى ريم الأقل انشغالًا، فتكتب ردًا وترسله، ثم تُقرأ الرسالة وتنتقل نورة إلى مرحلة «مهتم» وتُنشأ مهمة متابعة، وتُحل المحادثة. ثم تبدأ محادثة خالد على إنستغرام بالطريقة نفسها.',
  'A live view of the Labbily inbox with sample data: Noura’s WhatsApp message arrives, lands in the list and the count rises, it is assigned automatically to Reem, the least busy, who types and sends a reply; the message is read, Noura moves to the Interested stage, a follow-up task is created and the conversation is resolved. Then Khaled’s Instagram conversation starts the same way.');

/* ---- R3.06: the story stage. One window, six steps; position 1.00-6.99 comes from the scroll. ---- */
export function storyStage(c) {
  const s = SCN(c).a;
  const k = cast(c);
  const B = { in: 1.15, assign: 2.4, typing: 3.45, out: 3.65, read: 3.85, stage: 4.35, task: 4.65 };
  const live = row(c, [s.p[0], s.p[2], s.p[1], s.in, s.time, s.ch, ''], {
    cls: ' pw-row--live', extra: ' data-row="a" data-at="1.15" data-sel-at="2.05"',
    unread: `<span class="pw-unread"${at(1.15, 2.05)}>1</span>`,
    ownerHtml: `<span class="pw-owner-none"${at(null, B.assign)}>${svg(c, 'team')}</span><span${at(B.assign)}>${who(s.agent)}</span>`,
  });
  const note = `<li class="pw-msg pw-msg--note"${at(3.1)}><span class="pw-msg__sender">${P(c, `ملاحظة داخلية · ${k.reem[1]}`, `Internal note · ${k.reem[1]}`)}</span><span class="pw-mention">@${esc(k.sara[1])}</span> ${P(c, 'هل موعد الخميس متاح في الفرع الشمالي؟', 'is Thursday free at the north branch?')}<small><time>10:43</time></small></li>`;
  // Assignment candidates (C2, C21): least busy available agent within the limit; off-shift agents get none.
  const agents = [[k.reem, 3, 8, true, ''], [k.sara, 5, 8, true, ''], [k.omar, 7, 8, true, ''], [k.lina, 0, 6, false, '']]
    .map(([p, load, max, on], i) => `<li class="pw-agent${i === 0 ? '" data-pick-at="2.45' : ''}${on ? '' : ' is-out'}">${who(p)}<b>${esc(p[1])}</b>
      <span class="pw-load"><i><b style="--w:${load / max}"></b></i>${load}/${max}</span>${on ? '' : `<small>${P(c, 'خارج الدوام', 'Off shift')}</small>`}</li>`).join('');
  const inboxView = `<div class="pw-view pw-view--inbox"${at(null, 5)}>
    ${list(c, { live, count: '13', countAttr: ' data-count="1:12,1.15:13"' })}
    ${thread(c, s, { b: B, extra: note, scope: ' data-region="thread"' })}
    ${details(c, s, { b: B, scope: ' data-region="details"' })}
    <div class="pw-pop" data-region="assign"${at(2.15, 3)}><p><b>${P(c, 'الإسناد التلقائي · فريق الطلبات', 'Automatic assignment · Orders team')}</b></p><ul class="pw-agents">${agents}</ul></div>
  </div>`;
  return settle(frame(c, inboxView + automationView(c, 5) + reportsView(c, 6), {
    hidden: true, cls: 'pw--story" data-open-at="2.05',
    railMoves: [['chat', null, 5], ['automation', 5, 6], ['reports', 6]],
  }), 4.9);
}

/* ---- screens (features page, story views) ---- */
const main = (c, title, action, body, cls = '') => `<div class="pw-main${cls}"><div class="pw-main__head"><b class="pw-main__title">${title}</b>${action}</div><div class="pw-main__body">${body}</div></div>`;

/** Assignment and teams (C2, C5, C21). */
export function assign(c) {
  const k = cast(c);
  const agents = [[k.reem, t(c.lang, 'متاحة · فريق الطلبات', 'Available · Orders team'), 3, 8, 'is-picked', true],
    [k.sara, t(c.lang, 'متاحة · فريق الطلبات', 'Available · Orders team'), 5, 8, '', true],
    [k.omar, t(c.lang, 'متاح · فريق المبيعات', 'Available · Sales team'), 7, 8, '', true],
    [k.lina, t(c.lang, 'خارج الدوام', 'Off shift'), 0, 6, 'is-out', false]]
    .map(([p, state, load, max, cls, on]) => `<li class="pw-agent pw-agent--row ${cls}">${av(p[0], p[2])}<span><b>${esc(p[1])}</b><small><span class="pw-dot${on ? '' : ' pw-dot--off'}">${esc(state)}</span></small></span>
      <span class="pw-load"><i><b style="--w:${load / max}"></b></i>${load}/${max}</span>${cls === 'is-picked' ? pill('new', t(c.lang, 'التالية', 'Next')) : '<span></span>'}</li>`).join('');
  return main(c, P(c, 'الإسناد التلقائي', 'Automatic assignment'), `<span class="pw-tabs"><span class="on">${P(c, 'فريق الطلبات', 'Orders team')}</span><span>${P(c, 'فريق المبيعات', 'Sales team')}</span></span>`,
    `<ul class="pw-agents">${agents}</ul><div class="pw-panel"><b>${P(c, 'أوقات العمل وهدف الرد', 'Business hours and reply target')}</b><small>${P(c, 'الأحد إلى الخميس، 9 ص إلى 6 م · هدف أول رد 15 دقيقة', 'Sunday to Thursday, 9 am to 6 pm · first reply target 15 minutes')}</small></div>`);
}

/** Customers: stage board and a follow-up task (C6, C7, C19). */
export function customers(c) {
  const cols = [['new', t(c.lang, 'جديد', 'New'), [[t(c.lang, 'نورة', 'Noura'), t(c.lang, 'واتساب · اليوم', 'WhatsApp · today')], [t(c.lang, 'فهد', 'Fahad'), t(c.lang, 'دردشة الموقع · أمس', 'Website chat · yesterday')]]],
    ['int', t(c.lang, 'مهتم', 'Interested'), [[t(c.lang, 'خالد', 'Khaled'), t(c.lang, 'سأل عن المقاسات', 'Asked about sizes')]]],
    ['pay', t(c.lang, 'دفع', 'Payment'), [[t(c.lang, 'متجر الريحان', 'Rayhan Store'), t(c.lang, 'بانتظار التحويل', 'Awaiting transfer')]]],
    ['cust', t(c.lang, 'عميل', 'Customer'), [[t(c.lang, 'سلمى', 'Salma'), t(c.lang, 'طلب ثانٍ', 'Second order')]]]]
    .map(([kind, label, deals]) => `<div class="pw-col pw-col--${kind}"><p class="pw-col__head"><b>${esc(label)}</b><span>${deals.length}</span></p>
      ${deals.map(([n, s]) => `<div class="pw-deal"><b>${esc(n)}</b><small>${esc(s)}</small></div>`).join('')}</div>`).join('');
  return main(c, P(c, 'مراحل العملاء', 'Customer stages'), `<span class="pw-btn">${P(c, 'عميل جديد', 'New customer')}</span>`,
    `<div class="pw-board">${cols}</div><div class="pw-panel pw-task"><span class="pw-check"></span><span><b>${P(c, 'مهمة: الاتصال بخالد لتأكيد المقاس', 'Task: call Khaled to confirm the size')}</b><small>${P(c, 'غدًا 11:00 ص · تذكير قبل 30 دقيقة · مرتبطة بالعميل', 'Tomorrow 11:00 am · reminder 30 minutes before · linked to the customer')}</small></span></div>`);
}

/** Reports (C8): the real report tabs, KPI cards and the stage path with its colours. a = story position. */
function reportsView(c, a = null) {
  const tabs = [['دورة حياة جهة الاتصال', 'Contact lifecycle'], ['المستخدمون', 'Users'], ['الرسائل', 'Messages'], ['المحادثات', 'Conversations'], ['الاستجابات', 'Responses'], ['الحملات', 'Campaigns']]
    .map(([ar, en], i) => `<span${i === 0 ? ' class="on"' : ''}>${P(c, ar, en)}</span>`).join('');
  const num = (v, i) => (a == null ? v : `<span data-num="0,${v},${a + 0.05 + i * 0.04},${a + 0.6 + i * 0.04}">${v}</span>`);
  const kpis = [['محادثات مفتوحة', 'Open conversations', 18], ['بانتظار الفريق', 'Waiting on team', 4], ['محلولة اليوم', 'Resolved today', 27], ['متوسط أول رد (د)', 'Avg first reply (min)', 6]]
    .map(([ar, en, v], i) => `<div class="pw-kpi"><small>${P(c, ar, en)}</small><b>${num(v, i)}</b></div>`).join('');
  const funnel = [['new', 'جديد', 'New', 42], ['int', 'مهتم', 'Interested', 23], ['pay', 'دفع', 'Payment', 11], ['cust', 'عميل', 'Customer', 9], ['lost', 'غير مهتم', 'Not interested', 6]]
    .map(([k, ar, en, v], i) => `<div class="pw-stagebar pw-stagebar--${k}"><i></i><small>${P(c, ar, en)}</small><b>${num(v, i)}</b></div>`).join('');
  const bars = [38, 52, 44, 61, 57, 70, 48].map((h, i) => `<i style="--h:${h / 100};--i:${i}"></i>`).join('');
  return main(c, P(c, 'التقارير', 'Reports'), `<span class="pw-btn">${P(c, 'تصدير CSV', 'Export CSV')}</span>`,
    `<div class="pw-tabs pw-tabs--report">${tabs}</div><div class="pw-kpis">${kpis}</div><div class="pw-funnel">${funnel}</div><div class="pw-bars" aria-hidden="true">${bars}</div>`,
    a == null ? '' : ` pw-view pw-view--reports" data-at="${a}`);
}
export const reports = c => reportsView(c);

/** Automation (C12): a flow built only from real builder node kinds (labbily/static/workflow-graph.js), no sending. */
function automationView(c, a = null) {
  const step = i => (a == null ? '' : at(a + 0.1 + i * 0.16));
  const node = (i, ic, title, sub, cls = '') => `<div class="pw-node ${cls}"${step(i)}><span class="pw-node__ic" aria-hidden="true">${svg(c, ic)}</span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span></div>`;
  const link = i => `<span class="pw-link"${a == null ? '' : ` style="--k:${i}"`}><i></i></span>`;
  return main(c, P(c, 'مسار: طلبات التعديل', 'Flow: change requests'), `<span class="pw-tabs"><span class="on">${P(c, 'مسودة', 'Draft')}</span></span>`,
    `<div class="pw-flow">
      ${node(0, 'chat', t(c.lang, 'محادثة جديدة', 'New conversation'), t(c.lang, 'البداية', 'Trigger'), 'pw-node--trigger')}${link(0)}
      ${node(1, 'list', t(c.lang, 'شرط', 'Condition'), t(c.lang, 'الرسالة تحتوي «موعد»', 'Message contains “pickup”'))}
      <div class="pw-branch"><div class="pw-flow"><span class="pw-chip">${P(c, 'نعم', 'Yes')}</span>${node(2, 'check', t(c.lang, 'إضافة وسم', 'Add tag'), t(c.lang, 'تعديل موعد', 'Pickup change'))}${link(2)}${node(3, 'team', t(c.lang, 'إسناد إلى موظف', 'Assign to a teammate'), t(c.lang, 'فريق الطلبات', 'Orders team'))}</div>
      <div class="pw-flow"><span class="pw-chip">${P(c, 'لا', 'No')}</span>${node(2, 'note', t(c.lang, 'ملاحظة داخلية', 'Internal note'), t(c.lang, 'راجع الطلب يدويًا', 'Review by hand'))}</div></div>
    </div>`, a == null ? ' pw-main--flow' : ` pw-main--flow pw-view pw-view--flow" data-at="${a}" data-till="${a + 1}`);
}
export const automation = c => automationView(c);

export const SCREENS = {
  inbox: { rail: 'chat', render: inbox, ar: 'صندوق الوارد', en: 'Inbox' },
  assign: { rail: 'team', render: assign, ar: 'الإسناد والفرق', en: 'Assignment and teams' },
  customers: { rail: 'customers', render: customers, ar: 'العملاء والمتابعات', en: 'Customers and follow-ups' },
  reports: { rail: 'reports', render: reports, ar: 'التقارير', en: 'Reports' },
  automation: { rail: 'automation', render: automation, ar: 'الأتمتة', en: 'Automation' },
};

/** One screen inside a window, decorative (aria-hidden) with its summary given by the caller. */
export const screen = (c, id) => frame(c, SCREENS[id].render(c), { railOn: SCREENS[id].rail, hidden: true });

/** What each screen shows, said in words for screen readers and for the static fallback. */
export const SUMMARY = {
  inbox: ['صندوق وارد مشترك: رسالة نورة على واتساب أُسندت تلقائيًا إلى ريم، مع ملاحظة داخلية تذكر سارة، ثم رد قرأته العميلة.', 'A shared inbox: Noura’s WhatsApp message was assigned to Reem automatically, with an internal note mentioning Sara, then a reply the customer has read.'],
  assign: ['الإسناد التلقائي داخل فريق: ريم هي التالية لأنها الأقل انشغالًا (3 من 8)، ولينا خارج الدوام فلا تُسند إليها محادثات. أوقات العمل وهدف أول رد قابلان للضبط.', 'Automatic assignment within a team: Reem is next because she is least busy (3 of 8), and Lina is off shift so she gets none. Business hours and the first-reply target are configurable.'],
  customers: ['مراحل العملاء من جديد إلى مهتم ثم دفع ثم عميل، ومهمة مرتبطة بالعميل مع تذكير.', 'Customer stages from new to interested, payment and customer, and a task linked to a customer with a reminder.'],
  reports: ['تقارير دورة العميل والمستخدمين والرسائل والمحادثات والاستجابات والحملات، مع تصدير CSV. الأرقام في المحاكاة مصطنعة.', 'Reports on lifecycle, users, messages, conversations, responses and campaigns, with CSV export. The figures in the simulation are sample data.'],
  automation: ['مسار أتمتة مرئي: عند محادثة جديدة يُفحص شرط، ثم يُضاف وسم وتُسند إلى فريق، أو تُكتب ملاحظة داخلية.', 'A visual automation flow: on a new conversation a condition is checked, then a tag is added and it is assigned to a team, or an internal note is written.'],
};

/** A screen as a figure: the window is decorative, its summary is the figure's text alternative. */
export const productFigure = (c, id) => `<figure class="fx__stage"><p class="visually-hidden">${esc(t(c.lang, ...SUMMARY[id]))}</p>${screen(c, id)}<figcaption class="frame__caption">${esc(t(c.lang, 'محاكاة ببيانات مصطنعة', 'Simulation with sample data'))}</figcaption></figure>`;

/* ---- R3.07: feature scenes. Small live slices of the workspace; they loop only while visible (site.js adds .is-live). ---- */
export const SCENES = {
  // C1: conversations arrive in one list and the count rises.
  inbox: c => {
    const k = cast(c);
    const r = (p, ch, text, time) => `<li class="pw-row">${av(p[0], p[2], { ch })}<span class="pw-row__main"><span class="pw-row__name">${esc(p[1])}</span><span class="pw-row__text">${esc(text)}</span></span><span class="pw-row__meta"><time>${time}</time></span></li>`;
    return `<div class="sc-inbox"><p class="pw-list__head"><b>${P(c, 'المحادثات', 'Conversations')}</b> <span class="pw-count sc-odo"><span>12</span><span>13</span></span></p>
      <ul class="pw-rows sc-inbox__rows">
        ${r(k.khaled, 'instagram', t(c.lang, 'هل يتوفر مقاس أكبر؟', 'Is a larger size available?'), '11:05')}
        ${r(k.noura, 'whatsapp', t(c.lang, 'أريد تعديل موعد الاستلام', 'Can I move my pickup?'), '10:42')}
        ${r([t(c.lang, 'م', 'R'), t(c.lang, 'متجر الريحان', 'Rayhan Store'), 120], 'webchat', t(c.lang, 'تم التحويل، شكرًا لكم', 'Transfer sent, thank you'), '10:31')}
        ${r([t(c.lang, 'س', 'S'), t(c.lang, 'سلمى', 'Salma'), 300], 'messenger', t(c.lang, 'متى يصل الطلب؟', 'When will my order arrive?'), '09:56')}
      </ul></div>`;
  },
  // C2, C21: the conversation moves to the least-busy available teammate.
  assign: c => {
    const k = cast(c);
    const lane = (p, load, max, cls = '') => `<li class="sc-lane${cls}">${av(p[0], p[2], { size: 'sm' })}<b>${esc(p[1])}</b><span class="pw-load"><i><b style="--w:${load / max}"></b></i>${load}/${max}</span></li>`;
    return `<div class="sc-assign"><div class="sc-assign__conv">${av(k.noura[0], k.noura[2], { ch: 'whatsapp' })}<b>${esc(k.noura[1])}</b><span class="sc-assign__tag">${P(c, 'غير مسند', 'Unassigned')}</span></div>
      <ul class="sc-assign__lanes">${lane(k.omar, 7, 8)}${lane(k.reem, 3, 8, ' is-target')}${lane(k.sara, 5, 8)}</ul></div>`;
  },
  // C12: a flow whose steps light up along the links (animated beam).
  automation: c => `<div class="sc-flow">${[['chat', t(c.lang, 'محادثة جديدة', 'New conversation')], ['list', t(c.lang, 'شرط: «موعد»', 'Condition: “pickup”')], ['check', t(c.lang, 'إضافة وسم', 'Add tag')], ['team', t(c.lang, 'إسناد إلى فريق الطلبات', 'Assign to Orders team')]]
    .map(([ic, label], i) => `${i ? '<span class="sc-flow__link"><i></i></span>' : ''}<span class="sc-flow__node" style="--i:${i}">${svg(c, ic)}${esc(label)}</span>`).join('')}</div>`,
  // C8: charts form as the tile scrolls through the viewport (--sp from site.js).
  reports: c => `<div class="sc-report"><div class="sc-report__kpi"><small>${P(c, 'محلولة اليوم', 'Resolved today')}</small><b>27</b></div>
    <div class="sc-report__bars">${[38, 52, 44, 61, 57, 70, 48].map((h, i) => `<i style="--h:${h / 100};--i:${i}"></i>`).join('')}</div>
    <div class="sc-report__path">${['new', 'int', 'pay', 'cust', 'lost'].map((k, i) => `<i class="pw-stagebar--${k}" style="--v:${[1, .55, .26, .21, .14][i]}"></i>`).join('')}</div></div>`,
  // C6: the customer card moves through the stages.
  lifecycle: c => {
    const st = [['new', t(c.lang, 'جديد', 'New')], ['int', t(c.lang, 'مهتم', 'Interested')], ['pay', t(c.lang, 'دفع', 'Payment')], ['cust', t(c.lang, 'عميل', 'Customer')]];
    const k = cast(c);
    return `<div class="sc-life"><div class="sc-life__cols">${st.map(([kind, label]) => `<span class="sc-life__col pw-col--${kind}"><b>${esc(label)}</b></span>`).join('')}</div>
      <div class="sc-life__card">${av(k.khaled[0], k.khaled[2], { ch: 'instagram', size: 'sm' })}<b>${esc(k.khaled[1])}</b><span class="sc-life__pills">${st.map(([kind, label]) => pill(kind, label)).join('')}</span></div></div>`;
  },
  // C4, C18: an internal note mentions a teammate, who is notified.
  notes: c => {
    const k = cast(c);
    return `<div class="sc-notes"><div class="pw-msg pw-msg--note"><span class="pw-msg__sender">${P(c, `ملاحظة داخلية · ${k.reem[1]}`, `Internal note · ${k.reem[1]}`)}</span><span class="pw-mention">@${esc(k.sara[1])}</span> ${P(c, 'العميلة تفضّل الاستلام مساءً.', 'the customer prefers evening pickup.')}</div>
      <p class="sc-notes__ping">${av(k.sara[0], k.sara[2], { size: 'sm' })}<span>${P(c, `أشارت إليك ${k.reem[1]} في محادثة نورة`, `${k.reem[1]} mentioned you in Noura’s conversation`)}</span></p></div>`;
  },
  // C19: a task is created, then completed.
  tasks: c => `<div class="sc-tasks"><div class="pw-panel pw-task sc-tasks__card"><span class="pw-check"></span><span><b>${P(c, 'اتصال متابعة مع نورة', 'Follow-up call with Noura')}</b><small>${P(c, 'الخميس 3:30 م · يتكرر أسبوعيًا', 'Thursday 3:30 pm · repeats weekly')}</small></span></div>
    <p class="sc-tasks__done">${P(c, 'اكتملت المهمة', 'Task completed')}</p></div>`,
};
export const scene = (c, id) => `<div class="sc sc--${id}" aria-hidden="true">${SCENES[id](c)}</div>`;

/* ---- Capability fragments (features page and the governance list). ---- */
export const FRAGMENTS = {
  roles: c => {
    const k = cast(c);
    const role = (p, label, scope) => `<li class="pw-mini-row">${who(p)}<b>${esc(p[1])}</b><span class="pw-role">${esc(label)}</span><small>${esc(scope)}</small></li>`;
    return `<ul class="pw-mini-list">${role(k.omar, t(c.lang, 'مدير', 'Admin'), t(c.lang, 'الإعدادات والفريق', 'Settings and team'))}${role(k.sara, t(c.lang, 'مشرف', 'Supervisor'), t(c.lang, 'متابعة المحادثات', 'Oversees conversations'))}${role(k.reem, t(c.lang, 'مبيعات', 'Sales'), t(c.lang, 'محادثاتها فقط', 'Her conversations only'))}</ul>`;
  },
  audit: c => {
    const k = cast(c);
    const line = (n, what, time) => `<li><time>${esc(time)}</time><span><b>${esc(n)}</b> ${esc(what)}</span></li>`;
    return `<ol class="pw-log">${line(k.reem[1], t(c.lang, 'نقلت نورة إلى مرحلة «عميل»', 'moved Noura to the Customer stage'), '10:52')}${line(k.omar[1], t(c.lang, 'حدّث بيانات عضو في الفريق', 'updated a team member'), '10:31')}${line(k.sara[1], t(c.lang, 'صدّرت قائمة جهات الاتصال', 'exported the contact list'), '09:58')}</ol>`;
  },
};
export const fragment = (c, id) => `<div class="pw-mini" aria-hidden="true">${FRAGMENTS[id](c)}</div>`;
