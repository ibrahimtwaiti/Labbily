// QA.md matrix items not covered elsewhere: links, resources, console, sub-path, order, back.
const { test, expect } = require('@playwright/test');
const PAGES = ['index.html', 'features.html', 'channels.html', 'pricing.html', 'about.html'];
const ALL = [...PAGES, ...PAGES.map(p => 'en/' + p)];

for (const [label, origin] of [['root', 'http://127.0.0.1:4173/'], ['sub-path', 'http://127.0.0.1:4174/site/']]) {
  test(`links and resources (${label}): every internal link and anchor resolves, nothing is missing`, async ({ page, request }) => {
    const seen = new Set();
    const problems = [];
    page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    page.on('pageerror', e => problems.push(`pageerror: ${e.message}`));
    page.on('response', r => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    page.on('request', r => { if (!r.url().startsWith(origin.replace(/site\/$/, '')) && !r.url().startsWith('data:')) problems.push(`external request ${r.url()}`); });
    for (const f of ALL) {
      await page.goto(origin + f);
      await page.waitForLoadState('networkidle');
      const links = await page.locator('a[href]').evaluateAll(as => as.map(a => ({ href: a.href, raw: a.getAttribute('href') })));
      for (const { href, raw } of links) {
        if (href.startsWith('https://www.labbily.com/')) continue; // app routes: verified in code, live check is integration
        expect(href.startsWith(origin), `${f}: ${raw} leaves the site root ${origin}`).toBe(true);
        const [url, hash] = href.split('#');
        if (!seen.has(url)) { seen.add(url); const r = await request.get(url); if (r.status() !== 200) problems.push(`${f}: ${raw} → ${r.status()}`); }
        if (hash) {
          const html = await (await request.get(url)).text();
          if (!html.includes(`id="${hash}"`)) problems.push(`${f}: missing anchor #${hash} in ${url}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
}

test('sub-path server exposes only marketing/', async ({ request }) => {
  for (const p of ['../AGENTS.md', '../labbily/main.py', '../package.json']) {
    const r = await request.get('http://127.0.0.1:4174/site/' + p);
    expect(r.status(), p).toBe(404);
  }
  expect((await request.get('http://127.0.0.1:4174/AGENTS.md')).status()).toBe(404);
});

for (const base of ['', 'en/']) {
  test(`order ${base || 'ar'}: skip link is first and moves focus to main`, async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit does not tab to links by default');
    await page.goto(base);
    await page.keyboard.press('Tab');
    await expect(page.locator('.skip[href="#main"]')).toBeFocused();
    await expect(page.locator('.skip[href="#main"]')).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
    await page.keyboard.press('Tab');
    const first = await page.evaluate(() => document.activeElement.closest('main') !== null);
    expect(first).toBe(true);
  });

  test(`back ${base || 'ar'}: browser back returns from an inner page and from #story`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base);
    await page.locator('.site-nav a[href="features.html"]').click();
    await expect(page).toHaveURL(/features\.html$/);
    await page.goBack();
    await expect(page.locator('body')).toHaveAttribute('data-page', 'home');
    await page.locator('.cta-band a[href="#story"]').click();
    await expect(page).toHaveURL(/#story$/);
    await page.goBack();
    await expect(page).not.toHaveURL(/#story$/);
  });
}
