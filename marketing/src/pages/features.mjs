// Every claim here maps to docs/blueprint/v1.0/P14/evidence/P14.02.md (C1–C12).
import { t, icon, esc, ctaBand, pageHead } from '../site.mjs';

const caption = c => `<figcaption class="frame__caption">${t(c.lang, 'محاكاة ببيانات مصطنعة', 'Simulation with sample data')}</figcaption>`;

export const meta = c => ({
  title: t(c.lang, 'المزايا | لبيلي', 'Features | Labbily'),
  description: t(c.lang,
    'صندوق وارد مشترك بحالات واضحة، وإسناد تلقائي للموظف الأقل انشغالًا، ومراحل العميل والمتابعات، وتقارير الفريق، وأدوار وصلاحيات.',
    'A shared inbox with clear states, automatic assignment to the least-busy teammate, customer stages and follow-ups, team reports, and roles.'),
});

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const states = [['جديدة', 'New'], ['قيد المعالجة', 'In progress'], ['بانتظار العميل', 'Waiting on customer'], ['بانتظار الفريق', 'Waiting on team'], ['محلولة', 'Resolved'], ['مغلقة', 'Closed']];
  const agents = [
    [L('ر', 'R'), L('ريم', 'Reem'), 3, 8, L('متاحة', 'Available'), true],
    [L('ع', 'A'), L('عمر', 'Omar'), 6, 8, L('متاح', 'Available'), false],
    [L('ه', 'H'), L('هند', 'Hind'), 8, 8, L('وصلت إلى حدها', 'At her limit'), false],
    [L('ف', 'F'), L('فهد', 'Fahad'), 0, 8, L('لا يستقبل الآن', 'Not accepting now'), false],
  ];
  const stages = [['جديد', 'New'], ['مهتم', 'Interested'], ['دفع', 'Payment'], ['عميل', 'Customer']];
  const reports = [
    ['lifecycle', L('دورة العميل', 'Customer lifecycle'), L('تنقل العملاء بين المراحل.', 'How customers move between stages.')],
    ['team', L('الفريق', 'Team'), L('عمل كل موظف ومحادثاته.', 'Each teammate’s work and conversations.')],
    ['chat', L('الرسائل', 'Messages'), L('الرسائل الواردة والصادرة.', 'Incoming and outgoing messages.')],
    ['queue', L('المحادثات', 'Conversations'), L('المحادثات وحالاتها.', 'Conversations and their states.')],
    ['clock', L('الردود', 'Responses'), L('الرد على العملاء.', 'Replies to customers.')],
    ['send', L('الحملات', 'Campaigns'), L('نتائج الحملات المرسلة.', 'Results of sent campaigns.')],
  ];
  const roles = [
    [L('مدير', 'Admin'), L('يضبط المساحة والفريق والإعدادات ويرى كل المحادثات.', 'Sets up the workspace, team and settings, and sees every conversation.')],
    [L('مشرف', 'Supervisor'), L('يتابع محادثات فريقه ويعيد إسنادها عند الحاجة.', 'Oversees their team’s conversations and reassigns them when needed.')],
    [L('مبيعات', 'Sales'), L('يرى المحادثات المسندة إليه ويرد عليها.', 'Sees and answers the conversations assigned to them.')],
  ];

  return `${pageHead(c, {
    title: L('كيف يتابع فريقك كل عميل في لبيلي', 'How your team follows every customer in Labbily'),
    lede: L('من وصول الرسالة إلى إغلاقها: من يتولاها، وما حالتها، ومتى نعود إلى العميل.', 'From arrival to resolution: who owns it, where it stands, and when to get back to the customer.'),
    links: [['#inbox', L('صندوق الوارد', 'Inbox')], ['#assignment', L('الإسناد', 'Assignment')], ['#lifecycle', L('مراحل العميل', 'Customer stages')], ['#reports', L('التقارير', 'Reports')], ['#roles', L('الأدوار', 'Roles')], ['#automation', L('الأتمتة', 'Automation')]],
  })}

<section class="section feature" id="inbox" aria-labelledby="inbox-title">
  <div class="wrap feature__grid">
    <div class="feature__copy">
      <h2 id="inbox-title">${L('صندوق وارد واحد بحالات لا تحتمل التخمين', 'One inbox, with states nobody has to guess')}</h2>
      <p class="lede">${L('يرى الفريق كل محادثات العملاء في مكان واحد. لكل محادثة حالة واحدة واضحة، فيعرف الجميع ما ينتظر ردًا وما انتهى.', 'Your team sees every customer conversation in one place. Each has one clear state, so everyone knows what still needs a reply and what is done.')}</p>
      <p>${L('ملاحظات داخلية تبقى بين أعضاء الفريق ولا تصل إلى العميل.', 'Internal notes stay within the team and never reach the customer.')}</p>
    </div>
    <figure class="frame">
      <ol class="state-rail" aria-label="${L('حالات المحادثة', 'Conversation states')}">${states.map(([a, e], i) => `<li class="state-rail__item${i === 1 ? ' is-live' : ''}">${i === 1 ? '<span class="signal" aria-hidden="true"></span>' : ''}${esc(L(a, e))}</li>`).join('')}</ol>
      <div class="panel-card">
        <p class="msg msg--in">${L('هل يتوفر مقاس أكبر من هذا الموديل؟', 'Is this model available in a larger size?')}</p>
        <p class="msg msg--note"><span class="msg__label">${icon(c, 'note')}${L('ملاحظة داخلية', 'Internal note')}</span>${L('المقاس الأكبر يصل الأحد، أكّد مع المستودع.', 'The larger size arrives Sunday, confirm with the warehouse.')}</p>
      </div>
      ${caption(c)}
    </figure>
  </div>
</section>

<section class="section section--mist feature feature--flip" id="assignment" aria-labelledby="assignment-title">
  <div class="wrap feature__grid">
    <div class="feature__copy">
      <h2 id="assignment-title">${L('كل محادثة تصل إلى من يستطيع الرد الآن', 'Every conversation goes to someone who can answer now')}</h2>
      <p class="lede">${L('يسند لبيلي المحادثة الجديدة إلى الموظف المتاح الأقل انشغالًا، دون تجاوز حد المحادثات الذي تحدده لكل موظف.', 'Labbily assigns a new conversation to the least-busy available teammate, without going over the limit you set for each person.')}</p>
      <p>${L('حدد أيام العمل وساعاته وهدفك الزمني للرد، ويستطيع كل موظف إيقاف الاستقبال مؤقتًا.', 'Set working days, hours and your response-time target. Each teammate can pause new conversations.')}</p>
    </div>
    <figure class="frame">
      <div class="panel-card">
        <p class="panel-card__title">${L('من يستلم محادثة نورة؟', 'Who gets Noura’s conversation?')}</p>
        <ul class="agents">${agents.map(([a, n, load, max, st, pick]) => `<li class="agent${pick ? ' is-picked' : ''}${load >= max || st.includes('ستقبل') || st.includes('accepting') ? ' is-out' : ''}">
          <span class="avatar" aria-hidden="true">${a}</span><span class="agent__who"><span class="agent__name">${n}</span><span class="agent__state">${st}</span></span>
          <span class="agent__load"><span class="load" role="img" aria-label="${L(`${load} من ${max} محادثات`, `${load} of ${max} conversations`)}"><span style="inline-size:${Math.round(load / max * 100)}%"></span></span><span class="agent__count" aria-hidden="true">${load}/${max}</span></span>
          ${pick ? `<span class="chip chip--done">${icon(c, 'check')}${L('أُسندت', 'Assigned')}</span>` : ''}</li>`).join('')}</ul>
      </div>
      ${caption(c)}
    </figure>
  </div>
</section>

<section class="section feature" id="lifecycle" aria-labelledby="lifecycle-title">
  <div class="wrap feature__grid">
    <div class="feature__copy">
      <h2 id="lifecycle-title">${L('اعرف أين يقف كل عميل، ومتى تعود إليه', 'Know where each customer stands, and when to get back to them')}</h2>
      <p class="lede">${L('انقل العميل بين المراحل: جديد، مهتم، دفع، عميل، أو غير مهتم. وجدول متابعة حتى لا يُنسى من ينتظر خطوتك التالية.', 'Move customers through stages: new, interested, payment, customer, or not interested. Schedule a follow-up so nobody waiting on you is forgotten.')}</p>
    </div>
    <figure class="frame">
      <div class="panel-card">
        <ol class="stages" aria-label="${L('مراحل العميل', 'Customer stages')}">${stages.map(([a, e], i) => `<li class="stages__item${i < 2 ? ' is-done' : ''}${i === 1 ? ' is-current' : ''}"${i === 1 ? ' aria-current="step"' : ''}>${esc(L(a, e))}</li>`).join('')}</ol>
        <p class="muted stages__aside">${L('أو: غير مهتم', 'Or: not interested')}</p>
        <div class="followup">${icon(c, 'calendar')}<span><span class="followup__title">${L('متابعة نورة', 'Follow up with Noura')}</span><span class="followup__when">${L('الخميس 10:00 صباحًا · ريم', 'Thursday, 10:00 am · Reem')}</span></span></div>
      </div>
      ${caption(c)}
    </figure>
  </div>
</section>

<section class="section section--mist" id="reports" aria-labelledby="reports-title">
  <div class="wrap">
    <div class="section-head">
      <h2 id="reports-title">${L('تقارير تجيب عن أسئلة المدير', 'Reports that answer a manager’s questions')}</h2>
      <p class="lede">${L('ستة تقارير جاهزة، مع إمكانية تصدير جداولها.', 'Six ready reports, with exportable tables.')}</p>
    </div>
    <ul class="reports">${reports.map(([ic, h, p]) => `<li><span class="area__icon">${icon(c, ic)}</span><span><span class="reports__name">${h}</span><span class="reports__text">${p}</span></span></li>`).join('')}</ul>
  </div>
</section>

<section class="section" id="roles" aria-labelledby="roles-title">
  <div class="wrap feature__grid feature__grid--text">
    <div class="feature__copy">
      <h2 id="roles-title">${L('كل عضو في الفريق يرى ما يخصه', 'Everyone on the team sees what is theirs')}</h2>
      <p class="lede">${L('أدوار واضحة تحدد من يضبط المساحة ومن يشرف ومن يرد.', 'Clear roles decide who sets things up, who oversees and who replies.')}</p>
    </div>
    <dl class="roles">${roles.map(([r, d]) => `<div><dt>${r}</dt><dd>${d}</dd></div>`).join('')}</dl>
  </div>
</section>

<section class="section section--tight section--mist" id="automation" aria-labelledby="automation-title">
  <div class="wrap feature__grid feature__grid--text">
    <div class="feature__copy">
      <h2 id="automation-title">${L('أتمتة بمحرر مسارات مرئي', 'Automation with a visual flow builder')}</h2>
    </div>
    <p class="lede">${L('ابنِ مسارات العمل المتكررة بخطوات وشروط مرئية داخل مساحة العمل. يعتمد ما ترسله المسارات للعملاء على القنوات المفعّلة لمساحتك.', 'Build repeatable workflows with visual steps and conditions inside your workspace. What a flow can send to customers depends on the channels enabled for your workspace.')}</p>
  </div>
</section>

${ctaBand(c, {
  title: L('شاهد هذه المزايا تعمل معًا', 'See these features work together'),
  text: L('يعرض العرض التفاعلي في الصفحة الرئيسية رسالة واحدة من وصولها حتى إغلاقها.', 'The interactive demo on the home page follows one message from arrival to resolution.'),
  demoHref: './#demo',
})}`;
}
