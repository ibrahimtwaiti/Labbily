// Product simulation: one synthetic conversation moving through the states the
// product actually has (labbily/service.py STATES, assignment by open load and
// conversation limit, internal notes, customer STAGES, follow-ups).
// All states are in the HTML; site.js only switches data-step. Without JS the
// final step is shown, which is the static fallback.
import { esc, t, icon } from './site.mjs';

const STEPS = [
  { ar: ['تصل الرسالة', 'تظهر في صندوق وارد الفريق كمحادثة جديدة.'], en: ['A message arrives', 'It lands in the team inbox as a new conversation.'] },
  { ar: ['تُسند تلقائيًا', 'إلى الموظف المتاح الأقل انشغالًا ضمن حد محادثاته.'], en: ['It is assigned', 'To the least-busy available teammate, within their limit.'] },
  { ar: ['يتابعها الفريق', 'رد للعميل وملاحظة داخلية لا يراها.'], en: ['The team follows up', 'A reply to the customer and an internal note they never see.'] },
  { ar: ['تُغلق بحالة واضحة', 'تصبح محلولة، مع متابعة مجدولة للعميل.'], en: ['It closes clearly', 'Marked resolved, with a follow-up scheduled.'] },
];

export function demo(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const steps = STEPS.map((s, i) => {
    const [title, text] = s[c.lang];
    return `<li role="presentation"><button type="button" role="tab" id="demo-tab-${i + 1}" aria-controls="demo-stage" aria-selected="${i === 3}" tabindex="${i === 3 ? 0 : -1}" data-step-to="${i + 1}">
      <span class="demo-steps__n" aria-hidden="true">${i + 1}</span><span><span class="demo-steps__title">${esc(title)}</span><span class="demo-steps__text">${esc(text)}</span></span></button></li>`;
  }).join('');
  const rows = [
    [L('ن', 'N'), L('نورة', 'Noura'), L('أريد تعديل موعد استلام الطلب', 'I need to change my pickup time'), '10:42', true],
    [L('م', 'R'), L('متجر الريحان', 'Rayhan Store'), L('تم التحويل، شكرًا لكم', 'Transfer sent, thank you'), '10:31', false],
    [L('خ', 'K'), L('خالد', 'Khaled'), L('هل يتوفر مقاس أكبر؟', 'Is a larger size available?'), '10:18', false],
    [L('س', 'S'), L('سلمى', 'Salma'), L('متى يصل الطلب؟', 'When will the order arrive?'), '09:56', false],
  ].map(([a, n, m, time, live]) => `<li class="inbox-row${live ? ' inbox-row--live' : ''}"${live ? ' data-from="1"' : ''}>
      <span class="avatar" aria-hidden="true">${a}</span>
      <span class="inbox-row__body"><span class="inbox-row__name">${esc(n)}</span><span class="inbox-row__text">${esc(m)}</span></span>
      <span class="inbox-row__meta"><time>${time}</time>${live ? '<span class="signal" data-until="3"></span>' : ''}</span></li>`).join('');
  return `<div class="demo" data-demo data-step="4">
  <div class="demo-side">
    <ol class="demo-steps" role="tablist" aria-label="${L('خطوات متابعة رسالة', 'Steps of following up a message')}">${steps}</ol>
    <div class="demo-controls">
      <button type="button" class="demo-play" data-demo-play hidden aria-pressed="false">${icon(c, 'play')}<span data-label-play>${L('تشغيل الخطوات', 'Play the steps')}</span><span data-label-pause hidden>${L('إيقاف التشغيل', 'Pause')}</span></button>
    </div>
    <p class="visually-hidden" aria-live="polite" data-demo-status></p>
  </div>
  <figure class="frame" id="demo-stage" role="tabpanel" aria-labelledby="demo-tab-4" data-demo-stage>
    <figcaption class="frame__caption">${L('محاكاة ببيانات مصطنعة', 'Simulation with sample data')}</figcaption>
    <div class="inbox">
      <div class="inbox__list">
        <p class="inbox__head">${L('صندوق الوارد', 'Inbox')}</p>
        <ul>${rows}</ul>
      </div>
      <div class="inbox__thread">
        <div class="thread-head">
          <span class="avatar avatar--lg" aria-hidden="true">${L('ن', 'N')}</span>
          <span class="thread-head__who"><span class="thread-head__name">${L('نورة', 'Noura')}</span>
            <span class="thread-head__state">
              <span class="chip" data-only="1"><span class="signal"></span>${L('جديدة', 'New')}</span>
              <span class="chip" data-only="2 3"><span class="signal"></span>${L('قيد المعالجة', 'In progress')}</span>
              <span class="chip chip--done" data-only="4">${icon(c, 'check')}${L('محلولة', 'Resolved')}</span>
            </span></span>
        </div>
        <ol class="messages">
          <li class="msg msg--in">${L('مرحبًا، أريد تعديل موعد استلام الطلب إلى الخميس.', 'Hi, I would like to move my order pickup to Thursday.')}<time>10:42</time></li>
          <li class="event" data-from="2">${icon(c, 'team')}${L('أُسندت تلقائيًا إلى ريم', 'Assigned automatically to Reem')}</li>
          <li class="msg msg--note" data-from="3"><span class="msg__label">${icon(c, 'note')}${L('ملاحظة داخلية', 'Internal note')}</span>${L('الطلب جاهز في الفرع الشمالي.', 'The order is ready at the north branch.')}</li>
          <li class="msg msg--out" data-from="3">${L('أهلًا نورة، عدّلنا الموعد إلى الخميس من 4 إلى 6 مساءً.', 'Hi Noura, your pickup is now Thursday, 4 to 6 pm.')}<time>10:47</time></li>
          <li class="event" data-from="4">${icon(c, 'check')}${L('أغلقت ريم المحادثة كمحلولة', 'Reem marked the conversation resolved')}</li>
        </ol>
      </div>
      <aside class="inbox__panel" aria-label="${L('بطاقة العميل', 'Customer card')}">
        <dl class="facts">
          <div><dt>${L('المسؤول', 'Owner')}</dt><dd><span data-only="1">${L('بانتظار الإسناد', 'Waiting for assignment')}</span><span data-from="2" class="owner"><span class="avatar avatar--sm" aria-hidden="true">${L('ر', 'R')}</span>${L('ريم', 'Reem')}</span></dd></div>
          <div data-from="2"><dt>${L('سبب الإسناد', 'Why Reem')}</dt><dd>${L('الأقل انشغالًا الآن: 3 من 8 محادثات', 'Least busy now: 3 of 8 conversations')}</dd></div>
          <div><dt>${L('مرحلة العميل', 'Customer stage')}</dt><dd><span data-until="2">${L('جديد', 'New')}</span><span data-from="3">${L('مهتم', 'Interested')}</span></dd></div>
          <div data-from="4"><dt>${L('متابعة', 'Follow-up')}</dt><dd>${icon(c, 'calendar')}${L('الخميس 10:00 صباحًا', 'Thursday, 10:00 am')}</dd></div>
        </dl>
      </aside>
    </div>
  </figure>
</div>`;
}

/** Compact first-screen scene: the assignment moment, static. */
export function heroScene(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  return `<figure class="scene" aria-label="${L('مثال: رسالة عميل تُسند إلى موظفة ويُرد عليها', 'Example: a customer message is assigned and answered')}">
  <div class="scene__card">
    <div class="scene__top"><span class="avatar" aria-hidden="true">${L('ن', 'N')}</span><span class="scene__name">${L('نورة', 'Noura')}</span><span class="chip"><span class="signal"></span>${L('جديدة', 'New')}</span></div>
    <p class="msg msg--in">${L('مرحبًا، أريد تعديل موعد استلام الطلب إلى الخميس.', 'Hi, I would like to move my order pickup to Thursday.')}</p>
    <div class="scene__assign"><span class="avatar" aria-hidden="true">${L('ر', 'R')}</span><span><span class="scene__assign-title">${L('أُسندت إلى ريم', 'Assigned to Reem')}</span><span class="scene__assign-why">${L('الأقل انشغالًا الآن: 3 من 8 محادثات', 'Least busy now: 3 of 8 conversations')}</span></span></div>
    <p class="msg msg--out">${L('أهلًا نورة، عدّلنا الموعد إلى الخميس من 4 إلى 6 مساءً.', 'Hi Noura, your pickup is now Thursday, 4 to 6 pm.')}</p>
  </div>
  <figcaption class="frame__caption">${L('محاكاة ببيانات مصطنعة', 'Simulation with sample data')}</figcaption>
</figure>`;
}
