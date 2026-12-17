const { test, expect } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');
const site = () => import(pathToFileURL(path.resolve(__dirname, '../src/site.mjs')).href);

test('documents: empty list renders a not-published line, no links', async () => {
  const { docLinks, context, PAGES } = await site();
  for (const lang of ['ar', 'en']) {
    const html = docLinks(context(lang, PAGES[4]), []);
    expect(html).toContain('data-docs-empty');
    expect(html).not.toContain('<a ');
  }
});

for (const base of ['', 'en/']) {
  test(`about ${base || 'ar'}: footer and documents point to the app in the page language`, async ({ page }) => {
    await page.goto(base + 'about.html');
    const q = base ? '?lang=en' : '';
    for (const scope of ['.site-footer', '#documents']) {
      const hrefs = await page.locator(`${scope} a[href*="/privacy"], ${scope} a[href*="/terms"]`).evaluateAll(as => as.map(a => a.getAttribute('href')));
      expect(hrefs).toEqual([`https://www.labbily.com/privacy${q}`, `https://www.labbily.com/terms${q}`]);
    }
    const footerPages = await page.locator('.site-footer nav').first().locator('a').evaluateAll(as => as.map(a => a.getAttribute('href')));
    expect(footerPages).toEqual(['./', 'features.html', 'channels.html', 'pricing.html', 'about.html']);
    await expect(page.locator('.site-footer [lang]').last()).toHaveAttribute('hreflang', base ? 'ar' : 'en');
    await expect(page.locator('h1')).toHaveCount(1);
  });
}
