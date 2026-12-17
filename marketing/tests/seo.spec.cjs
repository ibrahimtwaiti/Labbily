const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const pages = ['', 'en/'].flatMap(p => fs.readdirSync(path.join(root, p || '.')).filter(f => f.endsWith('.html')).map(f => p + f));
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

test('seo: unique titles and descriptions, lang and dir per language', () => {
  const titles = new Set(), descs = new Set();
  for (const f of pages) {
    const html = read(f);
    const title = html.match(/<title>([^<]+)<\/title>/)[1];
    const desc = html.match(/<meta name="description" content="([^"]+)"/)[1];
    expect(titles.has(title), `duplicate title ${title}`).toBe(false);
    expect(descs.has(desc), `duplicate description in ${f}`).toBe(false);
    titles.add(title); descs.add(desc);
    expect(desc.length, f).toBeGreaterThan(50);
    expect(desc.length, f).toBeLessThan(200);
    expect(html).toMatch(f.startsWith('en/') ? /<html lang="en" dir="ltr">/ : /<html lang="ar" dir="rtl">/);
  }
});

test('seo: preview build is noindex, without canonical or sitemap', () => {
  for (const f of pages) {
    const html = read(f);
    expect(html, f).toContain('<meta name="robots" content="noindex,nofollow"');
    expect(html, f).not.toContain('rel="canonical"');
  }
  expect(fs.readFileSync(path.join(root, 'robots.txt'), 'utf8')).toBe('User-agent: *\nDisallow: /\n');
  expect(fs.existsSync(path.join(root, 'sitemap.xml'))).toBe(false);
});

for (const f of pages) {
  test(`seo: heading order ${f}`, async ({ page }) => {
    await page.goto(f);
    const levels = await page.locator('h1,h2,h3,h4').evaluateAll(hs => hs.map(h => Number(h.tagName[1])));
    expect(levels.filter(l => l === 1).length).toBe(1);
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `${f}: h${levels[i - 1]} → h${levels[i]}`).toBeLessThanOrEqual(1);
  });
}
