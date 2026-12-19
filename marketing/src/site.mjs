// Shared components for the Labbily marketing site. Every page is rendered from
// these functions by build.mjs, so header, footer, language switch and demo exist once.
export const APP_ORIGIN = 'https://www.labbily.com'; // documented production origin (docs/BRAND_VERIFICATION_AR.md)
// Public origin of this marketing site. Unset until the owner confirms a domain: pages are then
// noindex and carry no canonical, absolute hreflang or sitemap. Set at build time, e.g.
// LABBILY_MARKETING_ORIGIN=https://example.com node marketing/build.mjs
export const SITE_ORIGIN = (process.env.LABBILY_MARKETING_ORIGIN || '').replace(/\/+$/, '');
if (SITE_ORIGIN && !/^https:\/\/[a-z0-9.-]+(?::\d+)?(\/[\w./-]*)?$/i.test(SITE_ORIGIN)) throw new Error('LABBILY_MARKETING_ORIGIN must be an https origin');
/** Absolute URL of a page in a language (only with SITE_ORIGIN). */
export const pageUrl = (lang, file) => `${SITE_ORIGIN}/${lang === 'en' ? 'en/' : ''}${file === 'index.html' ? '' : file}`;

export const PAGES = [
  { id: 'home', file: 'index.html', ar: 'الرئيسية', en: 'Home' },
  { id: 'features', file: 'features.html', ar: 'المزايا', en: 'Features' },
  { id: 'channels', file: 'channels.html', ar: 'القنوات', en: 'Channels' },
  { id: 'pricing', file: 'pricing.html', ar: 'الباقات', en: 'Plans' },
  { id: 'about', file: 'about.html', ar: 'عن لبيلي', en: 'About' },
];

// Published documents are served by the Labbily app (content managed in the provider console).
// Empty this list if a document is withdrawn; pages then say it is not published.
export const DOCS = [
  { path: '/privacy', ar: 'سياسة الخصوصية', en: 'Privacy policy' },
  { path: '/terms', ar: 'شروط الاستخدام', en: 'Terms of use' },
];

/** Document links, or an explicit "not published" line when the list is empty. */
export function docLinks(c, docs = DOCS) {
  if (!docs.length) return `<li data-docs-empty>${t(c.lang, 'لم تُنشر الوثائق بعد.', 'Documents are not published yet.')}</li>`;
  return docs.map(d => `<li><a href="${c.app(d.path)}">${esc(d[c.lang])}</a></li>`).join('');
}

export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const t = (lang, ar, en) => (lang === 'en' ? en : ar);

/** Context for one rendered page: language, relative root and helpers. */
export function context(lang, page) {
  const root = lang === 'en' ? '../' : '';
  return {
    lang, page, root,
    dir: lang === 'en' ? 'ltr' : 'rtl',
    asset: p => `${root}assets/${p}`,
    href: file => (file === 'index.html' ? './' : file), // same-language page, relative
    other: lang === 'en' ? `../${page.file === 'index.html' ? '' : page.file}` : `en/${page.file === 'index.html' ? '' : page.file}`,
    app: path => `${APP_ORIGIN}${path}${lang === 'en' ? (path.includes('?') ? '&' : '?') + 'lang=en' : ''}`,
  };
}

export const icon = (c, id, cls = '') => `<svg class="icon ${cls}" aria-hidden="true" focusable="false"><use href="${c.asset('brand/icons.svg')}#${id}"></use></svg>`;

export function header(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const items = PAGES.filter(p => p.id !== 'home').map(p =>
    `<li><a href="${c.href(p.file)}"${p.id === c.page.id ? ' aria-current="page"' : ''}>${esc(p[c.lang])}</a></li>`).join('');
  const otherLabel = c.lang === 'en' ? 'العربية' : 'English';
  const otherLang = c.lang === 'en' ? 'ar' : 'en';
  // WCAG 2.2.2: like the skip link, shown only when focused; no visible control in the design
  const motion = c.page.id === 'home'
    ? `\n<button type="button" class="skip skip--motion" data-motion-toggle aria-pressed="false" hidden><span data-label-pause>${L('إيقاف الحركة', 'Pause motion')}</span><span data-label-play hidden>${L('تشغيل الحركة', 'Play motion')}</span></button>`
    : '';
  return `<a class="skip" href="#main">${L('انتقل إلى المحتوى', 'Skip to content')}</a>${motion}
<header class="site-header" data-header>
  <div class="wrap site-header__bar">
    <a class="brand" href="${c.href('index.html')}" aria-label="${L('لبيلي، الصفحة الرئيسية', 'Labbily home')}"><img src="${c.asset('brand/on-light.svg')}" alt="" width="104" height="32"></a>
    <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-menu" data-menu-toggle>
      <span class="menu-toggle__bars" aria-hidden="true"></span><span class="menu-toggle__label">${L('القائمة', 'Menu')}</span>
    </button>
    <div class="site-menu" id="site-menu" data-menu>
      <nav aria-label="${L('الرئيسية', 'Main')}"><ul class="site-nav">${items}</ul></nav>
      <div class="site-menu__end">
        <a class="lang-switch" href="${c.other}" hreflang="${otherLang}" lang="${otherLang}" data-lang-switch>${otherLabel}</a>
        <a class="btn btn-secondary btn-small" href="${c.app('/request')}">${L('اطلب الوصول', 'Request access')}</a>
      </div>
    </div>
  </div>
</header>`;
}

export function footer(c) {
  const L = (ar, en) => t(c.lang, ar, en);
  const nav = PAGES.map(p => `<li><a href="${c.href(p.file)}">${esc(p[c.lang])}</a></li>`).join('');
  return `<footer class="site-footer">
  <div class="wrap site-footer__grid">
    <div class="site-footer__brand">
      <img src="${c.asset('brand/on-dark.svg')}" alt="Labbily" width="104" height="32">
      <p>${L('منصة لإدارة محادثات العملاء ومتابعتها داخل الفريق.', 'A platform for managing and following up customer conversations as a team.')}</p>
    </div>
    <nav aria-label="${L('صفحات الموقع', 'Site pages')}"><h2 class="site-footer__title">${L('الموقع', 'Site')}</h2><ul>${nav}</ul></nav>
    <nav aria-label="${L('الوثائق', 'Documents')}"><h2 class="site-footer__title">${L('الوثائق', 'Documents')}</h2><ul>${docLinks(c)}</ul></nav>
    <nav aria-label="${L('تطبيق لبيلي', 'Labbily app')}"><h2 class="site-footer__title">${L('التطبيق', 'App')}</h2><ul>
      <li><a href="${c.app('/request')}">${L('اطلب الوصول', 'Request access')}</a></li>
      <li><a href="${c.app('/login')}">${L('تسجيل الدخول', 'Sign in')}</a></li>
    </ul></nav>
  </div>
  <div class="wrap site-footer__base"><p><bdi dir="ltr" lang="en">© 2026 Labbily</bdi></p><a class="lang-switch lang-switch--dark" href="${c.other}" hreflang="${c.lang === 'en' ? 'ar' : 'en'}" lang="${c.lang === 'en' ? 'ar' : 'en'}">${c.lang === 'en' ? 'العربية' : 'English'}</a></div>
</footer>`;
}

/** Full document. meta: {title, description}. main: page body HTML. */
export function layout(c, meta, main) {
  return `<!doctype html>
<html lang="${c.lang}" dir="${c.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(meta.title)}</title>
<meta name="description" content="${esc(meta.description)}">
${SITE_ORIGIN ? `<link rel="canonical" href="${pageUrl(c.lang, c.page.file)}">
<link rel="alternate" hreflang="ar" href="${pageUrl('ar', c.page.file)}">
<link rel="alternate" hreflang="en" href="${pageUrl('en', c.page.file)}">
<link rel="alternate" hreflang="x-default" href="${pageUrl('ar', c.page.file)}">` : '<meta name="robots" content="noindex,nofollow" data-preview-robots>'}
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(meta.title)}">
<meta property="og:description" content="${esc(meta.description)}">
${SITE_ORIGIN ? `<meta property="og:url" content="${pageUrl(c.lang, c.page.file)}">
<meta property="og:image" content="${SITE_ORIGIN}/assets/brand/open-graph.png">` : ''}
<meta property="og:locale" content="${c.lang === 'en' ? 'en_US' : 'ar_SA'}">
<meta name="theme-color" content="#FFFFFF">
<link rel="icon" href="${c.asset('brand/favicon.svg')}" type="image/svg+xml">
<link rel="preload" href="${c.asset(c.lang === 'en' ? 'fonts/Inter-latin.woff2' : 'fonts/Tajawal-700.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${c.asset('css/tokens.css')}">
<link rel="stylesheet" href="${c.asset('css/base.css')}">
<link rel="stylesheet" href="${c.asset('css/site.css')}">
<link rel="stylesheet" href="${c.asset('css/product.css')}">
<script>document.documentElement.classList.add('js')</script>
<script src="${c.asset('js/site.js')}" defer></script>
</head>
<body data-page="${c.page.id}">
${header(c)}
<main id="main" tabindex="-1">
${main}
</main>
${footer(c)}
</body>
</html>
`;
}

/** Closing call to action, shared by pages. demoHref: where "watch the demo" points. */
export function ctaBand(c, { title, text, demoHref }) {
  const L = (ar, en) => t(c.lang, ar, en);
  return `<section class="section band--night cta-band cta-band--night" aria-labelledby="cta-title">
  <div class="wrap cta-band__inner">
    <h2 id="cta-title">${title}</h2>
    <p class="lede">${text}</p>
    <div class="ctas"><a class="btn btn-signal" href="${c.app('/request')}">${L('اطلب الوصول', 'Request access')}</a><a class="btn btn-on-night" href="${demoHref}">${L('تابع رحلة محادثة', 'Follow a conversation')}</a></div>
  </div>
</section>`;
}

/** Page opening for inner pages: one h1, a lede and optional in-page links. */
export function pageHead(c, { title, lede, links = [] }) {
  const nav = links.length ? `<nav class="page-head__nav" aria-label="${t(c.lang, 'في هذه الصفحة', 'On this page')}"><ul>${links.map(([href, label]) => `<li><a href="${href}">${esc(label)}</a></li>`).join('')}</ul></nav>` : '';
  return `<section class="page-head"><div class="wrap page-head__inner"><h1>${title}</h1><p class="lede">${lede}</p>${nav}</div></section>`;
}
