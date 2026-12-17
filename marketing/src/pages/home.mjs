import { t, esc, icon, ctaBand } from '../site.mjs';
import { demo } from '../demo.mjs';
import { tour, fragment } from '../product.mjs';
import { data as channelData } from './channels.mjs';

export const meta = c => ({
  title: t(c.lang, 'لبيلي | متابعة محادثات العملاء من أول رسالة حتى الرد', 'Labbily | Follow every customer conversation from first message to reply'),
  description: t(c.lang,
    'لبيلي يجمع محادثات عملائك في صندوق وارد واحد، ويسند كل محادثة للموظف المتاح، ويُظهر حالتها حتى تُحل.',
    'Labbily gathers customer conversations in one inbox, assigns each to an available teammate, and shows where it stands until it is resolved.'),
});

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  // Capability grid (R2): each cell pairs a workspace fragment with one claim (P14.02: C5, C9, C10, C18-C20).
  const caps = [
    ['roles', 'wide', L('صلاحيات بحسب الدور', 'Access by role'), L('مدير ومشرف وموظف مبيعات، ولكل دور ما يراه. يرى موظف المبيعات محادثاته فقط.', 'Admin, supervisor and sales, each seeing what their role allows. A sales agent sees only their own conversations.'), 'features.html#roles'],
    ['hours', 'wide', L('أوقات العمل وهدف الرد', 'Business hours and a reply target'), L('حدد أيام العمل وساعاته والعطل وهدفًا زمنيًا لأول رد، فيعرف الفريق ما المتأخر.', 'Set working days, hours, holidays and a first-reply target, so the team knows what is late.'), 'features.html#assignment'],
    ['notes', '', L('ملاحظات وإشارات داخلية', 'Internal notes and mentions'), L('اكتب ملاحظة لا يراها العميل وأشر إلى زميل، فيصله تنبيه إن كانت المحادثة ضمن صلاحيته.', 'Write a note the customer never sees and mention a teammate; they are notified if they can access the conversation.'), 'features.html#inbox'],
    ['tasks', '', L('مهام وتذكيرات', 'Tasks and reminders'), L('مهام مرتبطة بالعميل، بتذكيرات وتكرار، حتى لا تضيع متابعة.', 'Tasks linked to a customer, with reminders and repeats, so no follow-up slips.'), 'features.html#lifecycle'],
    ['audit', '', L('سجل تدقيق', 'Audit log'), L('يسجل لبيلي الإجراءات المهمة، ويطّلع المدير على من فعل ماذا ومتى.', 'Labbily records important actions, and admins can see who did what and when.'), 'features.html#roles'],
    ['bidi', 'band', L('عربي أولًا، وبالإنجليزية أيضًا', 'Arabic first, and English too'), L('الواجهة مصممة للعربية من اليمين إلى اليسار، وتعمل بالإنجليزية بالاتجاه الصحيح لكل لغة.', 'The interface is designed for right-to-left Arabic and works in English, each in its own direction.'), 'features.html'],
  ].map(([id, size, h, p, href]) => `<li class="cap${size ? ' cap--' + size : ''}">
      ${fragment(c, id)}
      <div class="cap__text"><h3>${h}</h3><p>${p}</p><a href="${href}">${L('التفاصيل', 'Details')}<span class="visually-hidden">: ${h}</span></a></div>
    </li>`).join('');

  // Channels, stated as they are (C11), from the same data as channels.html.
  const names = code => channelData.channels.filter(ch => (code === 'ready') === (ch.code === 'ready')).map(ch => `<li lang="${/[\u0600-\u06FF]/.test(ch.name[c.lang]) ? 'ar' : 'en'}">${esc(ch.name[c.lang])}</li>`).join('');
  const announced = channelData.channels.some(ch => ch.commercial === 'available');

  return `<section class="hero" data-hero>
  <div class="wrap">
    <div class="hero__copy">
      <h1>${L('من أول رسالة حتى آخر رد، فريقك يعرف من يتابع كل عميل.', 'From the first message to the last reply, your team knows who owns every customer.')}</h1>
      <p class="lede">${L('لبيلي يجمع محادثات عملائك في صندوق وارد واحد، ويسند كل محادثة للموظف المتاح، ويُظهر حالتها حتى تُحل.', 'Labbily gathers customer conversations in one inbox, assigns each to an available teammate, and shows where it stands until it is resolved.')}</p>
      <div class="ctas">
        <a class="btn btn-primary" href="#demo">${icon(c, 'play')}${L('شاهد كيف تعمل لبيلي', 'See how Labbily works')}</a>
        <a class="btn btn-secondary" href="${c.app('/request')}">${L('اطلب الوصول', 'Request access')}</a>
      </div>
    </div>
    ${tour(c, { assignCard: true })}
  </div>
</section>

<section class="section section--mist" id="demo" aria-labelledby="demo-title" tabindex="-1">
  <div class="wrap">
    <div class="section-head">
      <h2 id="demo-title">${L('رسالة واحدة، من وصولها حتى إغلاقها', 'One message, from arrival to resolution')}</h2>
      <p class="lede">${L('اختر خطوة لترى ما يراه فريقك في لبيلي عند كل مرحلة.', 'Pick a step to see what your team sees in Labbily at each stage.')}</p>
    </div>
    ${demo(c)}
  </div>
</section>

<section class="section" aria-labelledby="caps-title">
  <div class="wrap">
    <div class="section-head">
      <h2 id="caps-title">${L('ما يحتاجه فريق يعمل على محادثات العملاء كل يوم', 'What a team working customer conversations every day needs')}</h2>
      <p class="lede">${L('أدوات الإدارة اليومية في المكان نفسه الذي يرد منه الفريق.', 'Day-to-day management tools in the same place the team replies from.')}</p>
    </div>
    <ul class="caps">${caps}</ul>
  </div>
</section>

<section class="section section--tight section--mist" aria-labelledby="channels-title">
  <div class="wrap channels-band">
    <div class="section-head">
      <h2 id="channels-title">${L('القنوات كما هي', 'Channels, as they are')}</h2>
      <p class="lede">${L('تصل رسائل القنوات المربوطة إلى صندوق وارد واحد. نعرض حالة كل قناة كما هي، ولا نعلن إتاحة قناة قبل تأكيدها.', 'Messages from connected channels arrive in one inbox. We show each channel as it is and never announce one before it is confirmed.')}</p>
    </div>
    <dl class="channels-band__list">
      <div><dt>${L('جاهزة في المنصة', 'Built into the platform')}</dt><dd><ul>${names('ready')}</ul></dd></div>
      <div><dt>${L('غير متاحة للمراسلة الآن', 'Not available for messaging now')}</dt><dd><ul>${names('other')}</ul></dd></div>
    </dl>
    <p class="channels-band__note">${announced ? '' : L('لم تُعلن الإتاحة التجارية لأي قناة بعد.', 'Commercial availability has not been announced for any channel yet.')} <a href="channels.html">${L('حالة كل قناة وحدودها', 'Each channel’s status and limits')}</a></p>
  </div>
</section>

${ctaBand(c, {
  title: L('جرّب طريقة عمل فريقك مع لبيلي', 'See how your team would work in Labbily'),
  text: L('اطلب الوصول من تطبيق لبيلي، ونتواصل معك لإعداد مساحة فريقك.', 'Request access in the Labbily app and we will get in touch to set up your team’s workspace.'),
  demoHref: '#demo',
})}`;
}
