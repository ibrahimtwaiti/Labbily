// Renders every page in Arabic (root) and English (en/) from src/. No dependencies.
//   node marketing/build.mjs          write pages
//   node marketing/build.mjs --check  fail if committed pages are out of date
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PAGES, context, layout, SITE_ORIGIN, pageUrl } from './src/site.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const check = process.argv.includes('--check');
let stale = 0, written = 0;

for (const page of PAGES) {
  const src = path.join(here, 'src/pages', `${page.id}.mjs`);
  try { await access(src); } catch { continue; } // page not built yet
  const mod = await import(src);
  for (const lang of ['ar', 'en']) {
    const c = context(lang, page);
    const html = layout(c, mod.meta(c), mod.body(c)).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n");
    const out = path.join(here, lang === 'en' ? 'en' : '', page.file);
    if (check) {
      const cur = await readFile(out, 'utf8').catch(() => '');
      if (cur !== html) { stale++; console.error(`stale: ${path.relative(here, out)}`); }
    } else {
      await mkdir(path.dirname(out), { recursive: true });
      await writeFile(out, html);
      written++;
    }
  }
}
// robots.txt and sitemap.xml follow SITE_ORIGIN: preview builds block crawling and ship no sitemap.
const built = [];
for (const page of PAGES) { try { await access(path.join(here, 'src/pages', `${page.id}.mjs`)); built.push(page); } catch {} }
const extras = { 'robots.txt': SITE_ORIGIN ? `User-agent: *\nAllow: /\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n' };
if (SITE_ORIGIN) {
  const urls = built.flatMap(p => ['ar', 'en'].map(lang => `  <url><loc>${pageUrl(lang, p.file)}</loc>${['ar', 'en'].map(l => `<xhtml:link rel="alternate" hreflang="${l}" href="${pageUrl(l, p.file)}"/>`).join('')}</url>`));
  extras['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`;
}
for (const [name, body] of Object.entries(extras)) {
  const out = path.join(here, name);
  if (check) { if ((await readFile(out, 'utf8').catch(() => '')) !== body) { stale++; console.error(`stale: ${name}`); } }
  else { await writeFile(out, body); written++; }
}
if (!SITE_ORIGIN && !check) await import('node:fs/promises').then(fs => fs.rm(path.join(here, 'sitemap.xml'), { force: true }));
if (check && stale) { console.error(`${stale} page(s) out of date: run node marketing/build.mjs`); process.exit(1); }
console.log(check ? 'pages up to date' : `wrote ${written} pages`);
