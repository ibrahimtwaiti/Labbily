// OC2 owner corrections (docs/blueprint/v1.0/P14/R3/OWNER-CORRECTIONS-2.md): three larger scenes shared by home,
// features and channels. Every capability shown is sourced in docs/blueprint/v1.0/P14/R3/CAPABILITY-SOURCES.md.
// Markup is complete without JS (a resting frame); site.js advances data-step on each scene while it is in view.
import { t, esc } from './site.mjs';
import { av, svg, badge, cast } from './product.mjs';

const P = (c, ar, en) => esc(t(c.lang, ar, en));
const AGENT = c => [t(c.lang, 'و', 'A'), t(c.lang, 'وكيل الطلبات', 'Orders agent'), 222];

/* ---- OC2-C04: AI agent console. Three questions, the three outcomes agent_engine.py can reach. ---- */
export function aiConsole(c) {
  const k = cast(c);
  const a = AGENT(c);
  const cases = [
    { ch: 'whatsapp', who: k.noura, q: t(c.lang, 'هل تفتحون يوم الجمعة؟', 'Are you open on Friday?'), lane: t(c.lang, 'رد تلقائي', 'Automatic reply'),
      out: `<p class="ai-out__msg">${P(c, 'نعم، نفتح الجمعة من 4 م حتى 11 م.', 'Yes, we are open on Friday from 4 pm to 11 pm.')}</p><small>${P(c, 'من إجابة معتمدة تطابق السؤال', 'From an approved answer that matches the question')}</small>` },
    { ch: 'instagram', who: k.khaled, q: t(c.lang, 'هل يصل الطلب إلى جدة غدًا؟', 'Can the order reach Jeddah tomorrow?'), lane: t(c.lang, 'تحتاج مراجعة', 'Needs review'),
      out: `<p class="ai-out__draft">${P(c, 'مسودة: «يصل الطلب إلى جدة خلال يومي عمل…»', 'Draft: “Orders reach Jeddah within two working days…”')}</p><small>${P(c, 'مطابقة جزئية: يراجعها موظف قبل الإرسال', 'Partial match: a teammate reviews it before it is sent')}</small>` },
    { ch: 'messenger', who: [t(c.lang, 'ف', 'F'), t(c.lang, 'فهد', 'Fahad'), 30], q: t(c.lang, 'وصل طلبي تالفًا، أريد التحدث مع شخص.', 'My order arrived damaged. I want to talk to a person.'), lane: t(c.lang, 'تحويل لموظف', 'Hand over'),
      out: `<p class="ai-out__note">${P(c, `ملاحظة داخلية: العميل يطلب موظفًا بسبب طلب تالف. أُسندت إلى ${k.sara[1]}.`, `Internal note: the customer asks for a person about a damaged order. Assigned to ${k.sara[1]}.`)}</p><small>${P(c, 'توقفت الأتمتة لهذه المحادثة', 'Automation is paused for this conversation')}</small>` },
  ];
  const asks = cases.map((x, i) => `<button type="button" class="ai-ask" data-case-to="${i}" aria-pressed="${i ? 'false' : 'true'}"><span>${esc(x.q)}</span><small>${esc(x.lane)}</small></button>`).join('');
  const msgs = cases.map((x, i) => `<div class="ai-q" data-c="${i}">${av(x.who[0], x.who[2], { ch: x.ch, size: 'sm' })}<p><b>${esc(x.who[1])}</b>${esc(x.q)}</p></div>`).join('');
  const lanes = cases.map((x, i) => `<li class="ai-lane ai-lane--${['answer', 'review', 'handover'][i]}" data-c="${i}"><span class="ai-lane__name">${esc(x.lane)}</span><div class="ai-out">${x.out}</div></li>`).join('');
  return `<div class="ai-con" data-ai data-step="2">
    <div class="ai-con__asks" role="group" aria-label="${P(c, 'اختر سؤالًا لترى ما يفعله الوكيل', 'Pick a question to see what the agent does')}">${asks}</div>
    <div class="ai-con__stage" aria-hidden="true">
      <div class="ai-con__in">${msgs}</div>
      <div class="ai-con__agent"><span class="pw-av pw-av--ai" style="--hue:${a[2]}">${esc(a[0])}</span><span><b>${esc(a[1])}</b><small class="ai-con__think">${P(c, 'يطابق السؤال مع الإجابات المعتمدة', 'Matching the question with approved answers')}<i></i><i></i><i></i></small></span></div>
      <ol class="ai-con__lanes">${lanes}</ol>
    </div>
  </div>`;
}

/* ---- OC2-C04: smart follow-up timeline (P13.13–P13.16): up to 3 steps within 72 h, quiet hours, stops on reply. ---- */
export function followups(c) {
  const rules = [t(c.lang, 'حتى 3 خطوات خلال 72 ساعة', 'Up to 3 steps within 72 hours'), t(c.lang, 'لا إرسال في ساعات الهدوء', 'Nothing sent in quiet hours'), t(c.lang, 'تتوقف حين يرد العميل', 'Stops when the customer replies')];
  return `<div class="fu" data-fu data-step="3">
    <div class="fu__head"><span class="fu__ic">${svg(c, 'clock')}</span><b>${P(c, 'متابعة ذكية · خطوتان', 'Smart follow-up · two steps')}</b></div>
    <ul class="fu__rules">${rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    <ol class="fu__track" aria-hidden="true">
      <li class="fu__pt fu__pt--start"><i></i><b>${P(c, 'آخر رسالة من العميل', 'Customer’s last message')}</b><small dir="ltr">${P(c, '11:15 م', '11:15 pm')}</small></li>
      <li class="fu__pt fu__pt--s1"><i></i><b>${P(c, 'الخطوة 1 · بعد 24 ساعة', 'Step 1 · after 24 hours')}</b><small class="fu__defer">${P(c, 'تقع في ساعات الهدوء، فتُرسل 8:00 ص', 'Falls in quiet hours, so it goes at 8:00 am')}</small><small class="fu__sent">${P(c, 'أُرسلت', 'Sent')}</small></li>
      <li class="fu__pt fu__pt--reply"><i></i><b>${P(c, 'ردّ العميل', 'The customer replied')}</b><small>${P(c, 'تعود المحادثة إلى الفريق', 'The conversation is back with the team')}</small></li>
      <li class="fu__pt fu__pt--s2"><i></i><b>${P(c, 'الخطوة 2 · بعد 48 ساعة', 'Step 2 · after 48 hours')}</b><small class="fu__sent">${P(c, 'أُرسلت، وانتهت المتابعة', 'Sent; the follow-up ends')}</small><small class="fu__cancel">${P(c, 'أُلغيت لأن العميل ردّ', 'Cancelled: the customer replied')}</small></li>
    </ol>
  </div>`;
}

/* ---- OC2-C03: automation canvas from the real node registry (graph_runtime.py) and its port names. ---- */
const NODES = c => [
  // id, kind, icon, type name (workflow-graph.js), detail, desktop column/row, narrow column/row, port that leads here
  [1, 'trigger', 'chat', t(c.lang, 'رسالة واردة', 'Incoming message'), t(c.lang, 'واتساب، إنستغرام، ماسنجر', 'WhatsApp, Instagram, Messenger'), 1, 2, 2, 1, ''],
  [2, 'agent', 'pulse', t(c.lang, 'تشغيل وكيل ذكاء اصطناعي', 'Run AI agent'), t(c.lang, 'وكيل الطلبات', 'Orders agent'), 2, 2, 2, 2, ''],
  [3, 'action', 'send', t(c.lang, 'إرسال رسالة', 'Send message'), t(c.lang, 'الإجابة المعتمدة', 'The approved answer'), 3, 1, 1, 3, t(c.lang, 'إجابة', 'Answer')],
  [4, 'action', 'note', t(c.lang, 'ملاحظة داخلية', 'Internal note'), t(c.lang, 'مسودة للمراجعة', 'Draft for review'), 3, 2, 2, 3, t(c.lang, 'تحتاج مراجعة', 'Needs review')],
  [5, 'handoff', 'team', t(c.lang, 'تحويل لموظف', 'Hand over to a person'), t(c.lang, 'مع ملخص السبب', 'With the reason'), 3, 3, 3, 3, t(c.lang, 'تحويل لموظف', 'Hand over')],
  [6, 'wait', 'clock', t(c.lang, 'انتظار رد العميل', 'Wait for reply'), t(c.lang, 'حتى 24 ساعة', 'Up to 24 hours'), 4, 1, 1, 4, ''],
  [7, 'action', 'queue', t(c.lang, 'إسناد إلى موظف', 'Assign to a teammate'), t(c.lang, 'فريق الطلبات', 'Orders team'), 4, 2, 2, 4, ''],
  [8, 'action', 'list', t(c.lang, 'إضافة وسم', 'Add tag'), t(c.lang, 'شكوى', 'Complaint'), 4, 3, 3, 4, ''],
  [9, 'action', 'lifecycle', t(c.lang, 'تغيير المرحلة', 'Change stage'), t(c.lang, 'إلى «مهتم»', 'To “Interested”'), 5, 1, 1, 5, t(c.lang, 'رد', 'Reply')],
  [10, 'action', 'send', t(c.lang, 'إرسال رسالة', 'Send message'), t(c.lang, 'متابعة ذكية', 'Smart follow-up'), 5, 2, 2, 5, t(c.lang, 'انتهت المهلة', 'Timed out')],
];
export const WF_EDGES = [[1, 2], [2, 3], [2, 4], [2, 5], [3, 6], [4, 7], [5, 8], [6, 9], [6, 10]];
export const WF_RUNS = [[1, 2, 3, 6, 9], [1, 2, 3, 6, 10], [1, 2, 4, 7], [1, 2, 5, 8]];

export function workflowCanvas(c) {
  const kinds = { trigger: t(c.lang, 'مشغّل', 'Trigger'), agent: t(c.lang, 'وكيل ذكي', 'AI agent'), action: t(c.lang, 'إجراء', 'Action'), wait: t(c.lang, 'انتظار', 'Wait'), handoff: t(c.lang, 'تحويل', 'Hand-over') };
  const runs = [t(c.lang, 'سؤال له إجابة معتمدة، ثم ردّ العميل', 'An approved answer, then the customer replies'), t(c.lang, 'إجابة معتمدة، ولا رد خلال 24 ساعة', 'An approved answer, and no reply within 24 hours'), t(c.lang, 'مطابقة جزئية: يراجعها الفريق', 'A partial match: the team reviews it'), t(c.lang, 'العميل يطلب التحدث مع شخص', 'The customer asks for a person')];
  const nodes = NODES(c).map(([id, kind, ic, name, detail, col, row, mcol, mrow, port]) => `<div class="wf-n wf-n--${kind}" data-n="${id}" style="--c:${col};--r:${row};--mc:${mcol};--mr:${mrow}">
      ${port ? `<em class="wf-n__port">${esc(port)}</em>` : ''}<span class="wf-n__ic">${svg(c, ic)}</span><span class="wf-n__t"><small>${esc(kinds[kind])}</small><b>${esc(name)}</b><span>${esc(detail)}</span></span><i class="wf-n__st"></i></div>`).join('');
  const wires = WF_EDGES.map(([a, b]) => `<path data-e="${a}-${b}"/>`).join('');
  return `<div class="wf" data-wf data-step="0">
    <div class="wf__bar"><span class="wf__dot"></span><b>${P(c, 'مسار: استقبال الطلبات', 'Workflow: incoming orders')}</b>${runs.map((r, i) => `<span class="wf__run" data-r="${i}">${esc(r)}</span>`).join('')}</div>
    <div class="wf__canvas"><svg class="wf__wires" aria-hidden="true" focusable="false"><g class="wf__base">${wires}</g><g class="wf__beam">${wires}</g></svg><div class="wf__grid">${nodes}</div></div>
    <div class="wf__legend"><span class="is-wait">${P(c, 'بانتظار', 'Waiting')}</span><span class="is-run">${P(c, 'قيد التشغيل', 'Running')}</span><span class="is-done">${P(c, 'تم', 'Done')}</span></div>
  </div>`;
}
export const workflowSummary = c => t(c.lang,
  'محاكاة لمسار أتمتة: رسالة واردة تشغّل الوكيل الذكي، ثم يتفرع المسار: الإجابة المعتمدة تُرسل وينتظر المسار رد العميل؛ إن ردّ تتغير مرحلته إلى «مهتم»، وإن انتهت المهلة تُرسل متابعة. المطابقة الجزئية تصبح ملاحظة داخلية وتُسند إلى فريق الطلبات، وطلب التحدث مع شخص يُحوَّل إلى موظف ويُضاف وسم.',
  'A simulated workflow: an incoming message runs the AI agent, then the flow branches. An approved answer is sent and the flow waits for the customer: a reply changes their stage to Interested, a timeout sends a follow-up. A partial match becomes an internal note assigned to the Orders team, and a request for a person is handed over with a tag.');

/* ---- OC3-C08: organic flow network from src/channels.json (one source for home, channels page and tests).
   Channels stream in from a staggered column (two flanks on phones), curve into the Labbily core and leave it for
   where each kind of message really lands. Paths are measured from the rendered boxes in site.js (any width, RTL and
   LTR), so the markup only names them. Each channel is a button: hover, focus, tap or click shows what it does. ---- */
const DEST_ICON = {
  inbox: '<path d="M4 13h4l1.5 2.5h5L16 13h4M5.5 6h13L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5Z"/>',
  public: '<path d="M4 6h16v10H9l-5 4Z"/><path d="M8 10h8M8 13h5"/>',
  reviews: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.3l-4.8 2.6.9-5.4-3.9-3.8 5.4-.8Z"/>',
  referral: '<path d="M10 14 20 4M14 4h6v6M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
export function channelNetwork(c, data) {
  const L = (ar, en) => t(c.lang, ar, en);
  const list = data.channels;
  const half = Math.ceil(list.length / 2);
  const name = ch => esc(t(c.lang, ...(NAMES[ch.id] || [ch.name.ar, ch.name.en])));
  const kind = ch => ch.private ? 'private' : ch.public ? 'public' : 'referral';
  const status = { ready: L('مبنية في المنصة', 'Built into the platform'), local: L('مبنية، بانتظار التحقق من الحساب', 'Built; needs account verification'), blocked: L('بانتظار موافقة المنصة', 'Awaiting platform approval'), not_messaging: L('لا تدعم المراسلة', 'No messaging') };
  const lands = ch => [...new Set(ch.events.map(e => e.to))].map(to => `<li data-to="${to}">${esc(data.destinations[to][c.lang])}</li>`).join('');
  const node = (ch, i) => `<li class="cn-node cn-node--${ch.code}" data-ch="${ch.id}" style="--i:${i}"><button type="button" class="cn-node__btn" data-ch="${ch.id}" aria-pressed="false" aria-describedby="cn-d-${ch.id}">${badge(ch.id, 'md')}<span class="cn-node__name">${name(ch)}</span><i class="cn-node__st" aria-hidden="true"></i></button></li>`;
  const flank = (part, from, side) => `<ul class="cn__flank cn__flank--${side}" aria-label="${L('القنوات', 'Channels')}">${part.map((ch, k) => node(ch, from + k)).join('')}</ul>`;
  const wire = ch => `<path data-ch="${ch.id}" class="cn-path--${kind(ch)}" pathLength="100" d="M0 0"/>`;
  const out = id => `<path data-to="${id}" pathLength="100" d="M0 0"/>`;
  const dests = Object.entries(data.destinations).map(([id, d]) => `<li data-to="${id}"><svg class="cn-dest__ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${DEST_ICON[id] || ''}</svg><span>${esc(d[c.lang])}</span></li>`).join('');
  const info = list.map(ch => `<div class="cn-info" id="cn-d-${ch.id}" data-ch="${ch.id}"><p class="cn-info__head">${badge(ch.id, 'md')}<b>${name(ch)}</b><span class="status status--${ch.code}">${esc(status[ch.code])}</span></p><p class="cn-info__text">${esc(ch.text[c.lang])}</p><ul class="cn-info__to" aria-label="${L('أين تصل', 'Where it lands')}">${lands(ch)}</ul></div>`).join('');
  const events = list.flatMap(ch => ch.events.map(e => ({ ch: ch.id, ...e })));
  const evs = events.map((e, i) => `<li data-ev="${i}" data-ch="${e.ch}" data-to="${e.to}"><b>${esc(t(c.lang, ...(NAMES[e.ch] || [e.ch, e.ch])))}</b> ${esc(e[c.lang])}</li>`).join('');
  const legend = ['ready', 'local', 'blocked', 'not_messaging'].filter(code => list.some(ch => ch.code === code))
    .map(code => `<li class="cn-key cn-key--${code}">${esc(status[code])}</li>`).join('');
  return `<div class="cn" data-net data-step="0" data-to="${events[0]?.to || 'inbox'}">
    <div class="cn__stage">
      <svg class="cn__wires" aria-hidden="true" focusable="false"><g class="cn__base">${list.map(wire).join('')}${Object.keys(data.destinations).map(out).join('')}</g><g class="cn__beam">${list.map(wire).join('')}</g><g class="cn__out">${Object.keys(data.destinations).map(out).join('')}</g></svg>
      ${flank(list.slice(0, half), 0, 'a')}${flank(list.slice(half), half, 'b')}
      <div class="cn__core"><img src="${c.asset('brand/on-light.svg')}" alt="Labbily" width="96" height="30"><span>${L('صندوق وارد واحد', 'One inbox')}</span></div>
      <ul class="cn__dest" aria-label="${L('أين تصل الرسائل', 'Where messages land')}">${dests}</ul>
    </div>
    <div class="cn__detail">${info}</div>
    <ol class="cn__events" aria-hidden="true">${evs}</ol>
    <ul class="cn__legend" aria-label="${L('مفتاح الحالات', 'Status key')}">${legend}</ul>
  </div>`;
}
const NAMES = {
  whatsapp: ['واتساب', 'WhatsApp'], instagram: ['إنستغرام', 'Instagram'], messenger: ['ماسنجر', 'Messenger'], webchat: ['دردشة الموقع', 'Website chat'],
  telegram: ['تيليجرام', 'Telegram'], x: ['X', 'X'], tiktok: ['تيك توك', 'TikTok'], googlebusiness: ['ملف Google التجاري', 'Google Business Profile'], snapchat: ['سناب شات', 'Snapchat'],
};
/** Words for screen readers: every channel and what it carries, from the same data. */
export function channelSummary(c, data) {
  const status = { ready: t(c.lang, 'مبنية في المنصة', 'built into the platform'), local: t(c.lang, 'مبنية وتحتاج التحقق من الحساب', 'built, needs account verification'), blocked: t(c.lang, 'بانتظار موافقة المنصة', 'awaiting platform approval'), not_messaging: t(c.lang, 'لا تدعم المراسلة', 'no messaging') };
  return data.channels.map(ch => {
    const carries = [ch.private && t(c.lang, 'رسائل خاصة', 'private messages'), ch.public === 'replies' && t(c.lang, 'ردود علنية يعتمدها موظف', 'public replies a person approves'), ch.public === 'comments' && t(c.lang, 'تعليقات علنية', 'public comments'), ch.public === 'reviews' && t(c.lang, 'تقييمات', 'reviews')].filter(Boolean);
    return `${t(c.lang, ...NAMES[ch.id])}: ${status[ch.code]}${carries.length ? ` (${carries.join(t(c.lang, '، ', ', '))})` : ` (${t(c.lang, 'إحالة فقط', 'referral only')})`}`;
  }).join(t(c.lang, '؛ ', '; ')) + '.';
}
