// Definition from AGENTS.md (bilingual conversation, CRM and automation SaaS).
// No company facts, contacts or legal text are invented here; see P14.10 evidence.
import { t, pageHead, docLinks, ctaBand } from '../site.mjs';

export const meta = c => ({
  title: t(c.lang, 'عن لبيلي | لبيلي', 'About | Labbily'),
  description: t(c.lang, 'لبيلي منصة عربية أولًا لإدارة محادثات العملاء ومتابعتها داخل الفريق، مع روابط الوثائق المنشورة.', 'Labbily is an Arabic-first platform for managing and following up customer conversations as a team, with links to its published documents.'),
});

export function body(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const principles = [
    [L('نصف ما بُني فقط', 'We describe only what is built'), L('كل ميزة في هذا الموقع موجودة في المنصة اليوم. ما لم يُؤكد بعد لا نذكره.', 'Every feature on this site exists in the platform today. What is not confirmed yet is left out.')],
    [L('المشاهد محاكاة معلنة', 'Scenes are labelled simulations'), L('واجهات المنتج هنا مبنية ببيانات مصطنعة، ولا تأتي من حساب أي عميل.', 'Product screens here use sample data and never come from a customer account.')],
    [L('القنوات بحالتها الفعلية', 'Channels at their actual status'), L('نفصل ما بُني في المنصة عما أُعلنت إتاحته تجاريًا.', 'We separate what is built from what is commercially announced.')],
  ];
  return `${pageHead(c, {
    title: L('عن لبيلي', 'About Labbily'),
    lede: L('لبيلي منصة عربية أولًا، بواجهة إنجليزية أيضًا، تساعد فرق خدمة العملاء والمبيعات على استقبال محادثات العملاء في صندوق وارد مشترك، وإسنادها، ومتابعة كل عميل حتى إغلاق طلبه.', 'Labbily is an Arabic-first platform, with an English interface too, that helps customer service and sales teams receive customer conversations in a shared inbox, assign them, and follow each customer through to resolution.'),
  })}
<section class="section section--flush-top" aria-labelledby="principles-title">
  <div class="wrap feature__grid feature__grid--text">
    <div class="feature__copy"><h2 id="principles-title">${L('كيف نكتب هذا الموقع', 'How we write this site')}</h2></div>
    <dl class="roles roles--wide">${principles.map(([h, p]) => `<div><dt>${h}</dt><dd>${p}</dd></div>`).join('')}</dl>
  </div>
</section>
<section class="section section--mist section--tight" aria-labelledby="docs-title" id="documents">
  <div class="wrap feature__grid feature__grid--text">
    <div class="feature__copy">
      <h2 id="docs-title">${L('الوثائق', 'Documents')}</h2>
      <p>${L('تُنشر سياسة الخصوصية وشروط الاستخدام في تطبيق لبيلي، وتفتح بالصيغة المعتمدة حاليًا هناك.', 'The privacy policy and terms of use are published in the Labbily app and open in their current approved version there.')}</p>
    </div>
    <ul class="doc-list">${docLinks(c)}</ul>
  </div>
</section>
${ctaBand(c, {
  title: L('تحدث إلى فريق لبيلي', 'Talk to the Labbily team'),
  text: L('نموذج الطلب في تطبيق لبيلي هو طريق التواصل المعتمد حاليًا.', 'The request form in the Labbily app is the current way to get in touch.'),
  demoHref: './#story',
})}`;
}
