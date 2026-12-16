// No public prices are confirmed (/api/public/plans: payment_collection_enabled false,
// signup disabled by default). Prices stay hidden; the only action is the existing
// /request route of the Labbily app. Scope factors mirror the app's own pricing copy
// (labbily/static/marketing.js pricingPage).
import { t, icon, pageHead } from '../site.mjs';

export const meta = c => ({
  title: t(c.lang, 'الباقات | لبيلي', 'Plans | Labbily'),
  description: t(c.lang, 'لا ننشر أسعارًا ثابتة بعد. يتحدد العرض وفق فريقك وقنواتك واحتياجات الإعداد، واطلبه من تطبيق لبيلي.', 'We do not publish fixed prices yet. Your quote depends on your team, channels and setup needs; request it in the Labbily app.'),
});

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const factors = [
    ['team', L('الفريق والقنوات', 'Team and channels'), L('عدد المستخدمين والقنوات التي تربطها.', 'How many people and which channels you connect.')],
    ['queue', L('حجم التشغيل', 'Operating volume'), L('حجم المحادثات وساعات العمل المطلوبة.', 'Conversation volume and the working hours you need.')],
    ['automation', L('الإعداد والربط', 'Setup and integrations'), L('إعداد الحسابات والتكاملات التي يحتاجها فريقك.', 'The account setup and integrations your team needs.')],
  ];
  const path = [
    ['./#demo', L('شاهد العرض التفاعلي', 'Watch the interactive demo'), L('رسالة واحدة من وصولها حتى إغلاقها.', 'One message from arrival to resolution.')],
    ['features.html', L('راجع المزايا', 'Review the features'), L('الإسناد ومراحل العميل والتقارير والأدوار.', 'Assignment, customer stages, reports and roles.')],
    ['channels.html', L('تحقق من حالة القنوات', 'Check channel status'), L('ما هو جاهز وما لم تُعلن إتاحته.', 'What is built and what is not yet announced.')],
  ];
  return `${pageHead(c, {
    title: L('الباقات والأسعار', 'Plans and pricing'),
    lede: L('لا ننشر أسعارًا ثابتة بعد. يتحدد العرض وفق نطاق فريقك، وتطلبه من تطبيق لبيلي.', 'We do not publish fixed prices yet. Your quote depends on your team’s scope, and you request it in the Labbily app.'),
  })}
<section class="section section--flush-top" aria-labelledby="quote-title">
  <div class="wrap quote">
    <div class="quote__panel" data-price-state="unpublished">
      <h2 id="quote-title">${L('السعر يُحدد عند الطلب', 'Priced on request')}</h2>
      <p>${L('لا تُعرض هنا أسعار أو باقات، ولا يُطلب منك أي دفع عبر هذا الموقع.', 'No prices or plans are shown here, and no payment is taken on this site.')}</p>
      <h3 class="quote__sub">${L('ما الذي يحدد العرض؟', 'What shapes the quote?')}</h3>
      <ul class="factors">${factors.map(([ic, h, p]) => `<li><span class="area__icon">${icon(c, ic)}</span><span><span class="factors__name">${h}</span><span class="factors__text">${p}</span></span></li>`).join('')}</ul>
      <div class="ctas"><a class="btn btn-primary" href="${c.app('/request')}">${L('اطلب عرض سعر', 'Request a quote')}</a></div>
      <p class="fine">${L('يفتح نموذج الطلب في تطبيق لبيلي.', 'Opens the request form in the Labbily app.')}</p>
    </div>
    <div class="explore">
      <h2 class="group-title" id="explore-title">${L('قبل أن تطلب: تعرّف على المنتج', 'Before you ask: get to know the product')}</h2>
      <ol class="explore__steps" aria-labelledby="explore-title">${path.map(([href, h, p], i) => `<li><span class="explore__n" aria-hidden="true">${i + 1}</span><span><a href="${href}">${h}</a><span class="explore__text">${p}</span></span></li>`).join('')}</ol>
    </div>
  </div>
</section>`;
}
