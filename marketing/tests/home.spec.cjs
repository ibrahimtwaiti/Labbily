const { test, expect } = require('@playwright/test');
const channels = require('../src/channels.json').channels;

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  test(`home ${lang}: headline, one primary action, and the closing band leads into the story`, async ({ page }) => {
    await page.goto(base);
    await expect(page.locator('h1')).toHaveCount(1);
    const primary = page.locator('.hero .btn-hero');
    await expect(primary).toHaveCount(1);
    await expect(primary).toHaveAttribute('href', lang === 'en' ? 'https://www.labbily.com/request?lang=en' : 'https://www.labbily.com/request');
    const follow = page.locator('.cta-band a[href="#story"]');
    await expect(follow).toHaveCount(1);
    await follow.click();
    await expect(page).toHaveURL(/#story$/);
    await expect(page.locator('#story .story__stage')).toBeInViewport();
    await expect(page.locator('.cta-band .btn-ink')).toHaveAttribute('href', await primary.getAttribute('href'));
  });

  test(`home ${lang}: language switch opens the matching page`, async ({ page }) => {
    await page.goto(base);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('.site-header [data-lang-switch]').click();
    await expect(page).toHaveURL(lang === 'en' ? /4173\/$/ : /\/en\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', lang === 'en' ? 'ar' : 'en');
  });

  test(`home ${lang}: feature scenes and channels band say only what is documented`, async ({ page }) => {
    await page.goto(base);
    const tiles = page.locator('.bento > .bento__tile');
    await expect(tiles).toHaveCount(7);
    // each tile: one heading, a decorative scene, and a details link to a real features anchor
    for (let i = 0; i < 7; i++) {
      const tile = tiles.nth(i);
      await expect(tile.locator('h3')).toHaveCount(1);
      await expect(tile.locator('.sc')).toHaveAttribute('aria-hidden', 'true');
      const href = await tile.locator('.bento__text a').getAttribute('href');
      expect(href).toMatch(/^features\.html(#(inbox|assignment|lifecycle|reports|roles|automation))?$/);
    }
    // a beam per built channel, none for the rest
    await expect(page.locator('.beams__glow path')).toHaveCount(channels.filter(ch => ch.code === 'ready').length);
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
