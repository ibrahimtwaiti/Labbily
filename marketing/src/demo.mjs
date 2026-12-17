// Journey demo (R2): the four-station ownership line drives one inbox window.
// One synthetic conversation moves through the states the product has (labbily/service.py STATES,
// assignment by open load and conversation limit, internal notes with mentions, customer STAGES,
// follow-ups). All states are in the HTML; site.js only switches data-step. Without JS the final
// step is shown, which is the static fallback.
import { esc, t, icon } from './site.mjs';
import { frame, inbox } from './product.mjs';

const STEPS = [
  { ar: ['تصل الرسالة', 'تظهر في صندوق وارد الفريق كمحادثة جديدة غير مسندة.'], en: ['A message arrives', 'It lands in the team inbox as a new, unassigned conversation.'] },
  { ar: ['تُسند تلقائيًا', 'لحظة وصولها، إلى الموظف المتاح الأقل انشغالًا ضمن حد محادثاته.'], en: ['It is assigned', 'On arrival, to the least-busy available teammate, within their limit.'] },
  { ar: ['يتابعها الفريق', 'ملاحظة داخلية تذكر زميلًا، ثم رد للعميل.'], en: ['The team follows up', 'An internal note that mentions a teammate, then a reply to the customer.'] },
  { ar: ['تُغلق بحالة واضحة', 'تصبح محلولة، مع متابعة مجدولة للعميل.'], en: ['It closes clearly', 'Marked resolved, with a follow-up scheduled.'] },
];

export function demo(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const steps = STEPS.map((s, i) => {
    const [title, text] = s[c.lang];
    return `<li role="presentation"><button type="button" role="tab" id="demo-tab-${i + 1}" aria-controls="demo-stage" aria-selected="${i === 3}" tabindex="${i === 3 ? 0 : -1}" data-step-to="${i + 1}">
      <span class="journey__node" aria-hidden="true"></span><span class="journey__title">${esc(title)}</span><span class="journey__text">${esc(text)}</span></button></li>`;
  }).join('');
  return `<div class="demo journey" data-demo data-step="4">
  <div class="journey__head">
    <ol class="journey__track" role="tablist" aria-label="${L('خطوات متابعة رسالة', 'Steps of following up a message')}">${steps}</ol>
    <button type="button" class="demo-play" data-demo-play hidden aria-pressed="false">${icon(c, 'play')}<span data-label-play>${L('تشغيل الخطوات', 'Play the steps')}</span><span data-label-pause hidden>${L('إيقاف التشغيل', 'Pause')}</span></button>
    <p class="visually-hidden" aria-live="polite" data-demo-status></p>
  </div>
  <figure class="journey__stage" id="demo-stage" role="tabpanel" aria-labelledby="demo-tab-4" data-demo-stage>
    ${frame(c, inbox(c, { journey: true }), { rail: 1, label: L('محاكاة صندوق وارد لبيلي', 'Labbily inbox simulation') })}
    <figcaption class="frame__caption">${L('محاكاة ببيانات مصطنعة', 'Simulation with sample data')}</figcaption>
  </figure>
</div>`;
}
