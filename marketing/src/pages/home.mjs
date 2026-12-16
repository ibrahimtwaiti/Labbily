import { t, icon } from '../site.mjs';
import { demo, heroScene } from '../demo.mjs';

export const meta = c => ({
  title: t(c.lang, 'لبيلي | متابعة محادثات العملاء من أول رسالة حتى الرد', 'Labbily | Follow every customer conversation from first message to reply'),
  description: t(c.lang,
    'لبيلي يجمع محادثات عملائك في صندوق وارد واحد، ويسند كل محادثة للموظف المتاح، ويُظهر حالتها حتى تُحل.',
    'Labbily gathers customer conversations in one inbox, assigns each to an available teammate, and shows where it stands until it is resolved.'),
});

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const areas = [
    ['chat', L('صندوق وارد مشترك', 'One shared inbox'), L('كل محادثة لها حالة واضحة: جديدة، قيد المعالجة، بانتظار العميل أو الفريق، محلولة، مغلقة.', 'Every conversation has a clear state: new, in progress, waiting on the customer or the team, resolved, closed.'), 'features.html#inbox'],
    ['team', L('إسناد تلقائي عادل', 'Fair automatic assignment'), L('تذهب المحادثة إلى الموظف المتاح الأقل انشغالًا، ضمن حد المحادثات الذي تحدده لكل موظف.', 'Each conversation goes to the least-busy available teammate, within the limit you set for each person.'), 'features.html#assignment'],
    ['lifecycle', L('مراحل العميل والمتابعات', 'Customer stages and follow-ups'), L('انقل العميل من جديد إلى مهتم ثم عميل، وجدول متابعة حتى لا يُنسى أحد.', 'Move customers from new to interested to customer, and schedule follow-ups so nobody is forgotten.'), 'features.html#lifecycle'],
    ['reports', L('تقارير الفريق والمحادثات', 'Team and conversation reports'), L('تقارير لدورة العميل والفريق والرسائل والمحادثات والردود والحملات، مع تصدير الجداول.', 'Reports on lifecycle, team, messages, conversations, responses and campaigns, with table export.'), 'features.html#reports'],
  ].map(([ic, h, p, href]) => `<li class="area"><span class="area__icon">${icon(c, ic)}</span><h3>${h}</h3><p>${p}</p><a href="${href}">${L('التفاصيل', 'Details')}<span class="visually-hidden">: ${h}</span></a></li>`).join('');

  return `<section class="hero">
  <div class="wrap hero__grid">
    <div class="hero__copy">
      <h1>${L('من أول رسالة حتى آخر رد، فريقك يعرف من يتابع كل عميل.', 'From the first message to the last reply, your team knows who owns every customer.')}</h1>
      <p class="lede">${L('لبيلي يجمع محادثات عملائك في صندوق وارد واحد، ويسند كل محادثة للموظف المتاح، ويُظهر حالتها حتى تُحل.', 'Labbily gathers customer conversations in one inbox, assigns each to an available teammate, and shows where it stands until it is resolved.')}</p>
      <div class="ctas">
        <a class="btn btn-primary" href="#demo">${icon(c, 'play')}${L('شاهد كيف تعمل لبيلي', 'See how Labbily works')}</a>
        <a class="btn btn-secondary" href="${c.app('/request')}">${L('اطلب الوصول', 'Request access')}</a>
      </div>
    </div>
    ${heroScene(c)}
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

<section class="section" aria-labelledby="areas-title">
  <div class="wrap">
    <div class="section-head">
      <h2 id="areas-title">${L('ما يحتاجه فريق خدمة العملاء في مكان واحد', 'What a customer team needs, in one place')}</h2>
    </div>
    <ul class="areas">${areas}</ul>
  </div>
</section>

<section class="section section--tight section--mist" aria-labelledby="channels-title">
  <div class="wrap split">
    <div class="section-head">
      <h2 id="channels-title">${L('القنوات بوضوح', 'Channels, stated plainly')}</h2>
      <p class="lede">${L('صُمم صندوق الوارد ليجمع قنوات المراسلة. نعرض لكل قناة حالتها الفعلية، ولا نعلن إتاحة قناة قبل تأكيدها.', 'The inbox is built to bring messaging channels together. We show each channel’s actual status and never announce one before it is confirmed.')}</p>
    </div>
    <a class="btn btn-secondary" href="channels.html">${L('حالة القنوات', 'Channel status')}</a>
  </div>
</section>

<section class="section cta-band section--navy" aria-labelledby="cta-title">
  <div class="wrap cta-band__inner">
    <h2 id="cta-title">${L('جرّب طريقة عمل فريقك مع لبيلي', 'See how your team would work in Labbily')}</h2>
    <p class="lede">${L('اطلب الوصول من تطبيق لبيلي، ونتواصل معك لإعداد مساحة فريقك.', 'Request access in the Labbily app and we will get in touch to set up your team’s workspace.')}</p>
    <div class="ctas"><a class="btn btn-signal" href="${c.app('/request')}">${L('اطلب الوصول', 'Request access')}</a><a class="btn btn-on-navy" href="#demo">${L('شاهد العرض مرة أخرى', 'Watch the demo again')}</a></div>
  </div>
</section>`;
}
