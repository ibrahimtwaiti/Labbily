const { test, expect } = require('@playwright/test');
const channels = require('../src/channels.json').channels;

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  test(`home ${lang}: headline, one primary action, demo destination`, async ({ page }) => {
    await page.goto(base);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.hero .btn-primary')).toHaveCount(1);
    const primary = page.locator('.hero .btn-primary');
    await expect(primary).toHaveAttribute('href', '#demo');
    await primary.click();
    await expect(page).toHaveURL(/#demo$/);
    await expect(page.locator('#demo-stage')).toBeInViewport();
    const request = page.locator('.hero .btn-secondary');
    await expect(request).toHaveAttribute('href', lang === 'en' ? 'https://www.labbily.com/request?lang=en' : 'https://www.labbily.com/request');
  });

  test(`home ${lang}: reduced motion keeps a complete static demo`, async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.clock.install();
    await page.goto('/' + base);
    await page.locator('#demo').scrollIntoViewIfNeeded();
    await page.clock.runFor(3500); // longer than one autoplay step: nothing may advance under reduced motion
    await expect(page.locator('[data-demo]')).toHaveAttribute('data-step', '4');
    const anim = await page.locator('#demo-stage .pw-bubble--out').evaluate(e => getComputedStyle(e).animationName);
    expect(anim).toBe('none');
    await ctx.close();
  });

  test(`home ${lang}: language switch opens the matching page`, async ({ page }) => {
    await page.goto(base);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('.site-header [data-lang-switch]').click();
    await expect(page).toHaveURL(lang === 'en' ? /4173\/$/ : /\/en\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', lang === 'en' ? 'ar' : 'en');
  });

  test(`home ${lang}: capability grid and channels band say only what is documented`, async ({ page }) => {
    await page.goto(base);
    const caps = page.locator('.caps > .cap');
    await expect(caps).toHaveCount(6);
    // each cell: one heading, a decorative fragment, and a details link to a real features anchor
    for (let i = 0; i < 6; i++) {
      const cap = caps.nth(i);
      await expect(cap.locator('h3')).toHaveCount(1);
      await expect(cap.locator('.pw-mini')).toHaveAttribute('aria-hidden', 'true');
      const href = await cap.locator('.cap__text a').getAttribute('href');
      expect(href).toMatch(/^features\.html(#(inbox|assignment|lifecycle|reports|roles|automation))?$/);
    }
    // channels come from channels.json: built channels and the rest, never a commercial claim
    const ready = channels.filter(ch => ch.code === 'ready').map(ch => ch.name[lang]);
    const other = channels.filter(ch => ch.code !== 'ready').map(ch => ch.name[lang]);
    await expect(page.locator('.channels-band__list > div').nth(0).locator('li')).toHaveText(ready);
    await expect(page.locator('.channels-band__list > div').nth(1).locator('li')).toHaveText(other);
    if (!channels.some(ch => ch.commercial === 'available'))
      await expect(page.locator('.channels-band__note')).toContainText(lang === 'en' ? 'has not been announced' : 'لم تُعلن');
    await page.locator('.channels-band__note a').click();
    await expect(page).toHaveURL(/channels\.html$/);
  });

  test(`home ${lang}: every in-page and local link resolves`, async ({ page, request }) => {
    await page.goto(base);
    const hrefs = await page.locator('main a[href]').evaluateAll(as => as.map(a => a.getAttribute('href')));
    for (const href of new Set(hrefs)) {
      if (/^https?:/.test(href)) continue; // app routes, checked in qa.spec
      const [file, hash] = href.split('#');
      if (file) expect((await request.get(new URL(file, page.url()).href)).status(), href).toBe(200);
      if (hash && !file) await expect(page.locator('#' + hash), href).toHaveCount(1);
    }
  });
}
