// Renders every page in Arabic (root) and English (en/) from src/. No dependencies.
//   node marketing/build.mjs          write pages
//   node marketing/build.mjs --check  fail if committed pages are out of date
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PAGES, context, layout } from './src/site.mjs';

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
if (check && stale) { console.error(`${stale} page(s) out of date: run node marketing/build.mjs`); process.exit(1); }
console.log(check ? 'pages up to date' : `wrote ${written} pages`);
