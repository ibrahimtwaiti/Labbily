// Home (R3). Claims: docs/blueprint/v1.0/P14/evidence/P14.02.md. Design: docs/blueprint/v1.0/P14/R3/DECISIONS.md.
// Hero: a live, self-playing inbox (R3.04/R3.05). Story: six steps driven by scroll (R3.06).
// Features: AI agents and smart follow-ups, scenes that run while visible, the workflow canvas and the channel network (OC2).
import { t, esc, ctaBand } from '../site.mjs';
import { liveScene, liveSummary, storyStage, scene } from '../product.mjs';
import { aiConsole, followups, workflowCanvas, workflowSummary, channelNetwork, channelSummary } from '../showcase.mjs';
import { data as channelData } from './channels.mjs';

export const meta = c => ({
  title: t(c.lang, 'لبيلي | متابعة محادثات العملاء من أول رسالة حتى الرد', 'Labbily | Follow every customer conversation from first message to reply'),
  description: t(c.lang,
    'لبيلي يجمع محادثات عملائك في صندوق وارد واحد، ويرد وكيله الذكي من إجاباتك المعتمدة، ويحوّل المحادثة لموظف حين يلزم، ويُظهر حالتها حتى تُحل.',
    'Labbily gathers customer conversations in one inbox. Its AI agent replies from approved answers and hands over to a teammate when needed, until each one is resolved.'),
});

const CAPTION = c => esc(t(c.lang, 'محاكاة ببيانات مصطنعة', 'Simulation with sample data'));

/** The six steps of the story; each says what the stage shows at that point (C1-C8, C12, C18, C19). */
const STEPS = c => [
  ['inbox', t(c.lang, 'صندوق الوارد', 'Inbox'), t(c.lang, 'تصل الرسالة إلى صندوق وارد واحد', 'Every message lands in one inbox'),
    t(c.lang, 'من أي قناة مربوطة تظهر المحادثة الجديدة في قائمة الفريق، ويرتفع عدد المحادثات المفتوحة.', 'From any connected channel, a new conversation appears in the team’s list and the open count rises.')],
  ['assign', t(c.lang, 'الإسناد', 'Assignment'), t(c.lang, 'تُسند تلقائيًا إلى الأقل انشغالًا', 'It goes to the least busy teammate'),
    t(c.lang, 'لحظة وصولها تذهب إلى الموظف المتاح الأقل انشغالًا ضمن حد محادثاته. من هو خارج الدوام لا تُسند إليه.', 'On arrival it is assigned to the available teammate with the lightest load, within their limit. Nobody off shift gets it.')],
  ['thread', t(c.lang, 'المحادثة', 'Conversation'), t(c.lang, 'يتابعها الفريق في مكان واحد', 'The team follows up in one place'),
    t(c.lang, 'ملاحظة داخلية لا يراها العميل تذكر زميلًا، ثم يُرسل الرد وتظهر حالة قراءته.', 'An internal note the customer never sees mentions a teammate, then the reply goes out and shows when it is read.')],
  ['profile', t(c.lang, 'بطاقة العميل', 'Customer'), t(c.lang, 'بطاقة العميل تتحدّث معها', 'The customer record keeps up'),
    t(c.lang, 'تنتقل مرحلة العميل من جديد إلى مهتم، وتُجدول مهمة متابعة مرتبطة به حتى لا يُنسى.', 'The customer moves from New to Interested, and a follow-up task linked to them is scheduled so they are not forgotten.')],
  ['flow', t(c.lang, 'الأتمتة', 'Workflow'), t(c.lang, 'ما يتكرر تتولاه الأتمتة', 'What repeats, a flow handles'),
    t(c.lang, 'مسار مرئي يفحص الرسالة، ويضيف وسمًا، ويسند المحادثة إلى الفريق المناسب، أو يترك ملاحظة للمراجعة.', 'A visual flow checks the message, adds a tag and routes the conversation to the right team, or leaves a note for review.')],
  ['reports', t(c.lang, 'التقارير', 'Reports'), t(c.lang, 'والصورة كاملة في التقارير', 'And the whole picture is in reports'),
    t(c.lang, 'دورة العميل، والمستخدمون، والرسائل، والمحادثات، والاستجابات، والحملات، مع تصدير الجداول CSV.', 'Lifecycle, users, messages, conversations, responses and campaigns, with CSV export.')],
];

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);

  const steps = STEPS(c);
  const storyNav = steps.map(([id, label], i) => `<li><a href="#story-${i + 1}" data-story-to="${i + 1}">${esc(label)}</a></li>`).join('');
  const storyText = steps.map(([id, label, h, p], i) => `<article class="story__step" id="story-${i + 1}" data-step="${i + 1}">
      <p class="story__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</p><h3>${esc(h)}</h3><p>${esc(p)}</p></article>`).join('');

  // Feature scenes (R3.07): an uneven grid; each tile is a scene plus one claim and a link to its area on the features page.
  const tiles = [
    ['inbox', 'a', L('صندوق وارد واحد للفريق', 'One inbox for the team'), L('محادثات القنوات المربوطة في قائمة واحدة، بحالة واضحة لكل منها.', 'Conversations from connected channels in one list, each with a clear state.'), 'features.html#inbox'],
    ['assign', 'b', L('إسناد تلقائي وعادل', 'Fair, automatic assignment'), L('للموظف المتاح الأقل انشغالًا ضمن حده وفريقه.', 'To the least busy available teammate, within their limit and team.'), 'features.html#assignment'],
    ['automation', 'c', L('أتمتة بمحرر مرئي', 'Automation you can see'), L('شروط ووسوم وإسناد في مسار تراه كاملًا قبل تفعيله.', 'Conditions, tags and routing in a flow you see in full.'), 'features.html#automation'],
    ['reports', 'd', L('تقارير تتشكل أمامك', 'Reports at a glance'), L('دورة العميل وأداء الفريق والرسائل، مع تصدير CSV.', 'Lifecycle, team and message reports, with CSV export.'), 'features.html#reports'],
    ['lifecycle', 'e', L('مراحل العميل', 'Customer stages'), L('من جديد إلى مهتم ثم دفع ثم عميل، أمام الفريق كله.', 'New, interested, payment and customer, in front of the whole team.'), 'features.html#lifecycle'],
    ['notes', 'f', L('ملاحظات وإشارات داخلية', 'Internal notes and mentions'), L('لا يراها العميل، ويصل التنبيه لزميلك إن كانت المحادثة ضمن صلاحيته.', 'The customer never sees them; a teammate is notified if they can access the conversation.'), 'features.html#inbox'],
    ['tasks', 'g', L('مهام وتذكيرات', 'Tasks and reminders'), L('مرتبطة بالعميل، بتذكير وتكرار.', 'Linked to the customer, with reminders and repeats.'), 'features.html#lifecycle'],
  ].map(([id, area, h, p, href]) => `<li class="bento__tile bento__tile--${area}" data-scene>
      ${scene(c, id)}
      <div class="bento__text"><h3>${h}</h3><p>${p}</p><a href="${href}">${L('التفاصيل', 'Details')}<span class="visually-hidden">: ${h}</span></a></div>
    </li>`).join('');

  const announced = channelData.channels.some(ch => ch.commercial === 'available');

  const governance = [
    [L('صلاحيات بحسب الدور', 'Access by role'), L('مدير ومشرف وموظف مبيعات، ولكل دور ما يراه. يرى موظف المبيعات محادثاته فقط.', 'Admin, supervisor and sales, each seeing what their role allows. A sales agent sees only their own conversations.'), 'features.html#roles'],
    [L('أوقات العمل وهدف الرد', 'Business hours and a reply target'), L('أيام العمل وساعاته والعطل، وهدف زمني لأول رد يعرف به الفريق ما المتأخر.', 'Working days, hours and holidays, and a first-reply target so the team knows what is late.'), 'features.html#assignment'],
    [L('سجل تدقيق', 'Audit log'), L('يسجل لبيلي الإجراءات المهمة، ويطّلع المدير على من فعل ماذا ومتى.', 'Labbily records important actions, and admins can see who did what and when.'), 'features.html#roles'],
    [L('عربي أولًا، وبالإنجليزية أيضًا', 'Arabic first, and English too'), L('الواجهة مصممة للعربية من اليمين إلى اليسار، وتعمل بالإنجليزية بالاتجاه الصحيح لكل لغة.', 'The interface is designed for right-to-left Arabic and works in English, each in its own direction.'), 'features.html'],
  ].map(([h, p, href]) => `<div class="gov__row"><dt><a href="${href}">${h}</a></dt><dd>${p}</dd></div>`).join('');

  return `<section class="hero" data-hero aria-labelledby="hero-title">
  <div class="hero__light" aria-hidden="true"><i></i><i></i><i></i></div>
  <div class="wrap hero__grid">
    <div class="hero__copy">
      <h1 id="hero-title">${L('كل محادثة عميل، لها من يتابعها حتى تُحل.', 'Every customer conversation has an owner until it is resolved.')}</h1>
      <p class="lede">${L('صندوق وارد واحد لكل قنواتك. وكيل ذكي يرد من إجاباتك المعتمدة ويتابع العميل، ويحوّل المحادثة لزميلك حين يلزم، فلا تبقى محادثة بلا متابعة.', 'One inbox for all your channels. An AI agent replies from your approved answers and follows up, and hands the conversation to a teammate when needed, so no conversation is left without an owner.')}</p>
      <div class="ctas"><a class="btn btn-signal btn-hero" href="${c.app('/request')}" data-magnetic>${L('اطلب الوصول', 'Request access')}</a></div>
    </div>
    <figure class="stage" data-live data-scn="a" data-view="a" data-beat="8" data-mode="static">
      <p class="visually-hidden">${esc(liveSummary(c))}</p>
      ${liveScene(c)}
      <figcaption class="frame__caption">${CAPTION(c)}</figcaption>
    </figure>
  </div>
</section>

<section class="story" id="story" aria-labelledby="story-title" data-story data-mode="static" tabindex="-1">
  <div class="wrap">
    <div class="section-head">
      <h2 id="story-title">${L('رحلة محادثة واحدة داخل لبيلي', 'One conversation, all the way through Labbily')}</h2>
      <p class="lede">${L('مرّر الصفحة لتتقدم الرحلة، ومرّر للأعلى لتعود خطوة.', 'Scroll to move the story forward; scroll back to return a step.')}</p>
    </div>
    <div class="story__grid">
      <div class="story__steps">${storyText}</div>
      <div class="story__aside">
        <figure class="story__stage">
          <p class="visually-hidden">${L('المشهد يعرض الخطوة المكتوبة بجانبه داخل نافذة لبيلي.', 'The scene shows the step written beside it, inside a Labbily window.')}</p>
          ${storyStage(c)}
          <figcaption class="frame__caption">${CAPTION(c)}</figcaption>
        </figure>
        <nav class="story__nav" aria-label="${L('خطوات الرحلة', 'Story steps')}"><ol>${storyNav}</ol></nav>
      </div>
    </div>
  </div>
</section>

<section class="section band--night ai-band" id="ai-agents" aria-labelledby="ai-title" data-scene>
  <div class="wrap">
    <div class="section-head section-head--split">
      <h2 id="ai-title">${L('وكلاء الذكاء الاصطناعي', 'AI agents')}</h2>
      <p class="lede">${L('وكيل يرد من إجاباتك المعتمدة فقط، ويكتب ما لا يعرفه مسودةً لفريقك، ويحوّل المحادثة لموظف مع سبب واضح. ويعمل ضمن قواعد شركتك.', 'An agent that replies only from your approved answers, drafts what it is unsure of for your team, and hands the conversation to a person with a clear reason. All within your company’s rules.')}</p>
    </div>
    <div class="ai-band__grid">
      <figure class="ai-band__console">
        <p class="visually-hidden">${L('محاكاة: سؤال له إجابة معتمدة يُرد عليه تلقائيًا، وسؤال بمطابقة جزئية يصبح مسودة يراجعها موظف، وطلب التحدث مع شخص يُحوَّل إلى مشرفة مع ملاحظة داخلية.', 'Simulation: a question with an approved answer gets an automatic reply, a partial match becomes a draft a teammate reviews, and a request for a person is handed to a supervisor with an internal note.')}</p>
        ${aiConsole(c)}
        <figcaption class="frame__caption">${CAPTION(c)}</figcaption>
      </figure>
      <ul class="ai-band__caps">
        <li><b>${L('ردود من إجابات معتمدة', 'Replies from approved answers')}</b>${L('يرد تلقائيًا فقط حين تطابق إجابة اعتمدها فريقك سؤال العميل.', 'It replies on its own only when an answer your team approved matches the question.')}</li>
        <li><b>${L('مسودة حين لا يكون متأكدًا', 'A draft when it is not sure')}</b>${L('المطابقة الجزئية تصبح اقتراحًا يراجعه موظف قبل الإرسال.', 'A partial match becomes a suggestion a teammate reviews before sending.')}</li>
        <li><b>${L('تحويل لموظف مع السبب', 'Hand-over with the reason')}</b>${L('يوقف الأتمتة، ويسند المحادثة لمشرف، ويترك ملاحظة داخلية بالسبب.', 'It pauses automation, assigns a supervisor and leaves an internal note with the reason.')}</li>
        <li><b>${L('ضمن قواعد شركتك', 'Within your rules')}</b>${L('أربعة أوضاع: اقتراح، أو داخلي، أو تلقائي، أو مختلط، مع حد لعدد مرات التشغيل في الشهر.', 'Four modes: suggest, internal, automatic or hybrid, with a monthly limit on runs.')}</li>
      </ul>
    </div>
    <div class="ai-band__fu">
      <div><h3>${L('متابعات ذكية', 'Smart follow-ups')}</h3><p>${L('إن لم يرد العميل، يتابعه لبيلي بخطوات تحددها، خارج ساعات الهدوء، ويتوقف فور رده أو حين يُحوَّل لموظف.', 'If the customer goes quiet, Labbily follows up in steps you set, outside quiet hours, and stops as soon as they reply or the conversation is handed to a person.')}</p></div>
      <figure><p class="visually-hidden">${L('محاكاة: خطوة متابعة أولى تقع في ساعات الهدوء فتُرسل صباحًا، ثم إما تُرسل الخطوة الثانية، أو تُلغى لأن العميل ردّ.', 'Simulation: a first follow-up step falls in quiet hours and goes in the morning; then either step two is sent, or it is cancelled because the customer replied.')}</p>${followups(c)}</figure>
    </div>
  </div>
</section>

<section class="section bento-section" aria-labelledby="caps-title">
  <div class="wrap">
    <div class="section-head section-head--split">
      <h2 id="caps-title">${L('ما يفعله لبيلي، وهو يعمل', 'What Labbily does, while it does it')}</h2>
      <p class="lede">${L('كل مشهد هنا مأخوذ من واجهة لبيلي نفسها، ويعمل وهو أمامك فقط.', 'Each scene is taken from the Labbily interface itself and runs only while it is in view.')}</p>
    </div>
    <ul class="bento">${tiles}</ul>
    <p class="frame__caption">${CAPTION(c)}</p>
  </div>
</section>

<section class="section section--mist wf-band" id="automation" aria-labelledby="wf-title" data-scene>
  <div class="wrap">
    <div class="section-head section-head--split">
      <h2 id="wf-title">${L('أتمتة تراها وهي تعمل', 'Automation you can watch run')}</h2>
      <p class="lede">${L('محرر مسارات مرئي: مشغّل، ثم وكيل ذكي، ثم فروع لكل نتيجة، وانتظار لرد العميل، وتحويل لموظف حين يلزم.', 'A visual workflow editor: a trigger, then the AI agent, a branch for each outcome, waiting for the customer’s reply, and a hand-over to a person when needed.')}</p>
    </div>
    <figure class="wf-band__fig"><p class="visually-hidden">${esc(workflowSummary(c))}</p>${workflowCanvas(c)}<figcaption class="frame__caption">${CAPTION(c)}</figcaption></figure>
  </div>
</section>

<section class="section band--night channels-band" aria-labelledby="channels-title" data-scene>
  <div class="wrap channels-band__grid">
    <div class="section-head">
      <h2 id="channels-title">${L('القنوات تصب في مكان واحد', 'Channels flow into one place')}</h2>
      <p class="lede">${L('كل قناة تصل إلى المكان المناسب: الرسائل الخاصة إلى صندوق الوارد، والردود العلنية والتقييمات في مكانها. نعرض حالة كل قناة كما هي، ولا نعلن إتاحة قناة قبل تأكيدها.', 'Each channel goes where it belongs: private messages to the inbox, public replies and reviews to their own place. We show each channel as it is and never announce one before it is confirmed.')}</p>
      <p class="channels-band__note">${announced ? '' : L('لم تُعلن الإتاحة التجارية لأي قناة بعد.', 'Commercial availability has not been announced for any channel yet.')} <a href="channels.html">${L('حالة كل قناة وحدودها', 'Each channel’s status and limits')}</a></p>
    </div>
    <figure class="channels-band__net"><p class="visually-hidden">${esc(channelSummary(c, channelData))}</p>${channelNetwork(c, channelData)}</figure>
  </div>
</section>

<section class="section gov" aria-labelledby="gov-title">
  <div class="wrap gov__grid">
    <div class="section-head"><h2 id="gov-title">${L('وما تحتاجه الإدارة كل يوم', 'And what managers need every day')}</h2>
      <p class="lede">${L('أدوات الإدارة في المكان نفسه الذي يرد منه الفريق.', 'Management tools in the same place the team replies from.')}</p></div>
    <dl class="gov__list">${governance}</dl>
  </div>
</section>

${ctaBand(c, {
  title: L('جرّب طريقة عمل فريقك مع لبيلي', 'See how your team would work in Labbily'),
  text: L('اطلب الوصول من تطبيق لبيلي، ونتواصل معك لإعداد مساحة فريقك.', 'Request access in the Labbily app and we will get in touch to set up your team’s workspace.'),
  demoHref: '#story',
})}`;
}
