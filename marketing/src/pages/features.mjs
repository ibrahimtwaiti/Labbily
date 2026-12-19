// Every claim here maps to docs/blueprint/v1.0/P14/evidence/P14.02.md (C1–C12, C18–C23).
// R2: each area is shown with the same product window as the home page (src/product.mjs).
import { t, esc, ctaBand, pageHead } from '../site.mjs';
import { productFigure, fragment } from '../product.mjs';
import { aiConsole, followups, workflowCanvas, workflowSummary } from '../showcase.mjs';

export const meta = c => ({
  title: t(c.lang, 'المزايا | لبيلي', 'Features | Labbily'),
  description: t(c.lang,
    'صندوق وارد مشترك بحالات واضحة، وإسناد تلقائي للموظف الأقل انشغالًا، ومراحل العميل والمتابعات، وتقارير الفريق، وأدوار وصلاحيات.',
    'A shared inbox with clear states, automatic assignment to the least-busy teammate, customer stages and follow-ups, team reports, and roles.'),
});

/** One feature area: heading and copy side by side, then the product window at full width. */
const area = (c, { id, mist, title, lede, points, figure }) => `<section class="section fx${mist ? ' section--mist' : ''}" id="${id}" aria-labelledby="${id}-title">
  <div class="wrap">
    <div class="fx__head">
      <h2 id="${id}-title">${title}</h2>
      <div class="fx__copy"><p class="lede">${lede}</p>${points.length ? `<ul class="fx__points">${points.map(p => `<li>${p}</li>`).join('')}</ul>` : ''}</div>
    </div>
    ${figure}
  </div>
</section>`;

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const roles = [
    [L('مدير', 'Admin'), L('يضبط المساحة والفريق والإعدادات ويرى كل المحادثات.', 'Sets up the workspace, team and settings, and sees every conversation.')],
    [L('مشرف', 'Supervisor'), L('يتابع محادثات فريقه ويعيد إسنادها عند الحاجة.', 'Oversees their team’s conversations and reassigns them when needed.')],
    [L('مبيعات', 'Sales'), L('يرى المحادثات المسندة إليه ويرد عليها.', 'Sees and answers the conversations assigned to them.')],
  ];

  return `${pageHead(c, {
    title: L('كيف يتابع فريقك كل عميل في لبيلي', 'How your team follows every customer in Labbily'),
    lede: L('من وصول الرسالة إلى إغلاقها: من يتولاها، وما حالتها، ومتى نعود إلى العميل.', 'From arrival to resolution: who owns it, where it stands, and when to get back to the customer.'),
    links: [['#inbox', L('صندوق الوارد', 'Inbox')], ['#assignment', L('الإسناد', 'Assignment')], ['#lifecycle', L('مراحل العميل', 'Customer stages')], ['#reports', L('التقارير', 'Reports')], ['#roles', L('الأدوار', 'Roles')], ['#ai-agents', L('وكلاء الذكاء الاصطناعي', 'AI agents')], ['#automation', L('الأتمتة', 'Automation')], ['#widget', L('زر واتساب للموقع', 'Website WhatsApp button')]],
  })}

${area(c, {
  id: 'inbox',
  title: L('صندوق وارد واحد بحالات لا تحتمل التخمين', 'One inbox, with states nobody has to guess'),
  lede: L('يرى الفريق كل محادثات العملاء في مكان واحد. لكل محادثة حالة واحدة واضحة، فيعرف الجميع ما ينتظر ردًا وما انتهى.', 'Your team sees every customer conversation in one place. Each has one clear state, so everyone knows what still needs a reply and what is done.'),
  points: [
    L('الحالات: جديدة، قيد المعالجة، بانتظار العميل، بانتظار الفريق، محلولة، مغلقة.', 'States: new, in progress, waiting on the customer, waiting on the team, resolved, closed.'),
    L('ملاحظات داخلية لا تصل إلى العميل، وإشارة إلى زميل تصله كتنبيه إن كانت المحادثة ضمن صلاحيته.', 'Internal notes never reach the customer; a mentioned teammate is notified if they can access the conversation.'),
  ],
  figure: productFigure(c, 'inbox'),
})}

${area(c, {
  id: 'assignment', mist: true,
  title: L('كل محادثة تصل إلى من يستطيع الرد الآن', 'Every conversation goes to someone who can answer now'),
  lede: L('يسند لبيلي المحادثة الجديدة إلى الموظف المتاح الأقل انشغالًا، دون تجاوز حد المحادثات الذي تحدده لكل موظف.', 'Labbily assigns a new conversation to the least-busy available teammate, without going over the limit you set for each person.'),
  points: [
    L('فرق بحالة توفر، وتوجيه المحادثات إلى الفريق المناسب.', 'Teams with availability, and routing conversations to the right team.'),
    L('أيام العمل وساعاته وهدف زمني للرد، ويستطيع كل موظف إيقاف الاستقبال مؤقتًا.', 'Working days, hours and a response-time target; each teammate can pause new conversations.'),
  ],
  figure: productFigure(c, 'assign'),
})}

${area(c, {
  id: 'lifecycle',
  title: L('اعرف أين يقف كل عميل، ومتى تعود إليه', 'Know where each customer stands, and when to get back to them'),
  lede: L('انقل العميل بين المراحل: جديد، مهتم، دفع، عميل، أو غير مهتم.', 'Move customers through stages: new, interested, payment, customer, or not interested.'),
  points: [
    L('مهام مرتبطة بالعميل، بتذكيرات وتكرار، حتى لا يُنسى من ينتظر خطوتك التالية.', 'Tasks linked to a customer, with reminders and repeats, so nobody waiting on you is forgotten.'),
  ],
  figure: productFigure(c, 'customers'),
})}

${area(c, {
  id: 'reports', mist: true,
  title: L('تقارير تجيب عن أسئلة المدير', 'Reports that answer a manager’s questions'),
  lede: L('تقارير دورة العميل والفريق والرسائل والمحادثات والردود والحملات، مع تصدير جداولها.', 'Reports on customer lifecycle, team, messages, conversations, responses and campaigns, with exportable tables.'),
  points: [],
  figure: productFigure(c, 'reports'),
})}

<section class="section" id="roles" aria-labelledby="roles-title">
  <div class="wrap">
    <div class="fx__head">
      <h2 id="roles-title">${L('كل عضو في الفريق يرى ما يخصه', 'Everyone on the team sees what is theirs')}</h2>
      <div class="fx__copy"><p class="lede">${L('أدوار واضحة تحدد من يضبط المساحة ومن يشرف ومن يرد، وسجل تدقيق يطّلع عليه المدير.', 'Clear roles decide who sets things up, who oversees and who replies, with an audit log for admins.')}</p></div>
    </div>
    <div class="fx__pair">
      <dl class="roles">${roles.map(([r, d]) => `<div><dt>${r}</dt><dd>${d}</dd></div>`).join('')}</dl>
      <div class="fx__minis">${fragment(c, 'roles')}${fragment(c, 'audit')}</div>
    </div>
  </div>
</section>

${area(c, {
  id: 'ai-agents',
  title: L('وكلاء الذكاء الاصطناعي ومتابعات ذكية', 'AI agents and smart follow-ups'),
  lede: L('وكيل يعمل مع فريقك داخل المحادثة نفسها: يرد من إجاباتك المعتمدة، ويقترح، ويحوّل لموظف حين يلزم.', 'An agent that works with your team inside the same conversation: it replies from your approved answers, suggests, and hands over to a person when needed.'),
  points: [
    L('يرد تلقائيًا فقط من إجابة معتمدة تطابق السؤال، والمطابقة الجزئية تصبح اقتراحًا يراجعه موظف.', 'It replies on its own only from an approved answer that matches; a partial match becomes a suggestion a teammate reviews.'),
    L('حين يطلب العميل شخصًا أو يلزم التدخل: يوقف الأتمتة، ويسند المحادثة لمشرف مع ملاحظة داخلية بالسبب.', 'When the customer asks for a person or a person is needed, it pauses automation and assigns a supervisor with an internal note giving the reason.'),
    L('متابعات ذكية حتى ثلاث خطوات خلال 72 ساعة، خارج ساعات الهدوء، وتتوقف عند رد العميل.', 'Smart follow-ups of up to three steps within 72 hours, outside quiet hours, stopping when the customer replies.'),
  ],
  figure: `<div class="fx-ai band--night" data-scene><figure class="fx__stage"><p class="visually-hidden">${L('محاكاة: رد تلقائي من إجابة معتمدة، ومسودة للمراجعة، وتحويل لموظف.', 'Simulation: an automatic reply from an approved answer, a draft for review, and a hand-over to a person.')}</p>${aiConsole(c)}</figure><figure class="fx__stage"><p class="visually-hidden">${L('محاكاة متابعة ذكية بخطوتين تحترم ساعات الهدوء وتتوقف عند رد العميل.', 'Simulation of a two-step smart follow-up that respects quiet hours and stops when the customer replies.')}</p>${followups(c)}</figure></div><p class="frame__caption">${L('محاكاة ببيانات مصطنعة', 'Simulation with sample data')}</p>`,
})}

${area(c, {
  id: 'automation', mist: true,
  title: L('أتمتة بمحرر مسارات مرئي', 'Automation with a visual flow builder'),
  lede: L('ابنِ مسارات العمل المتكررة بخطوات وشروط مرئية داخل مساحة العمل.', 'Build repeatable workflows with visual steps and conditions inside your workspace.'),
  points: [
    L('حملات وتسلسلات تتوقف عند رد العميل وتتحقق من موافقته.', 'Campaigns and sequences that stop when the customer replies and check their consent.'),
    L('يعتمد ما ترسله المسارات والحملات للعملاء على القنوات المفعّلة لمساحتك.', 'What flows and campaigns can send to customers depends on the channels enabled for your workspace.'),
  ],
  figure: `<figure class="fx__stage" data-scene><p class="visually-hidden">${esc(workflowSummary(c))}</p>${workflowCanvas(c)}<figcaption class="frame__caption">${L('محاكاة ببيانات مصطنعة', 'Simulation with sample data')}</figcaption></figure>`,
})}

<section class="section section--tight" id="widget" aria-labelledby="widget-title">
  <div class="wrap">
    <div class="fx__head">
      <h2 id="widget-title">${L('زر واتساب لموقعك', 'A WhatsApp button for your website')}</h2>
      <div class="fx__copy"><p class="lede">${L('يحوّل الزر زائر موقعك إلى محادثة واتساب، ويربط رقمه بالعميل في لبيلي.', 'The button hands a website visitor over to a WhatsApp chat and links their number to the customer in Labbily.')}</p>
      <p class="fx__note">${L('يُحسب ما يقيسه الزر تحويلات إلى المحادثة، لا رسائل مرسلة ولا مبيعات. تشغيل واتساب نفسه يتبع حالة القناة.', 'What the button counts are hand-offs to the chat, not sent messages or sales. WhatsApp itself follows the channel’s status.')} <a href="channels.html">${L('حالة القنوات', 'Channel status')}</a></p></div>
    </div>
  </div>
</section>

${ctaBand(c, {
  title: L('شاهد هذه المزايا تعمل معًا', 'See these features work together'),
  text: L('يعرض العرض التفاعلي في الصفحة الرئيسية رسالة واحدة من وصولها حتى إغلاقها.', 'The interactive demo on the home page follows one message from arrival to resolution.'),
  demoHref: './#story',
})}`;
}
