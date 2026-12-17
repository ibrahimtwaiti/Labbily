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
    // OC3: the closing band is on the night stage; its primary action is the solid signal button, as in the hero
    await expect(page.locator('.cta-band .btn-signal')).toHaveAttribute('href', await primary.getAttribute('href'));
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
    // OC2-C05: the network shows every channel in channels.json once, styled by its status; the path type comes from
    // what the channel carries, so a channel without private messages never draws a private path to the inbox
    await expect(page.locator('.cn-node')).toHaveCount(channels.length);
    for (const ch of channels) {
      await expect(page.locator(`.cn-node[data-ch="${ch.id}"]`)).toHaveClass(new RegExp(`cn-node--${ch.code}`));
      const kind = ch.private ? 'private' : ch.public ? 'public' : 'referral';
      await expect(page.locator(`.cn__base path[data-ch="${ch.id}"]`)).toHaveClass(new RegExp(`(^| )cn-path--${kind}( |$)`)); // OC3: plus state classes (is-hot)
    }
    const events = channels.flatMap(ch => ch.events.map(e => ({ ch: ch.id, to: e.to })));
    const shown = await page.locator('.cn__events li').evaluateAll(ls => ls.map(l => ({ ch: l.dataset.ch, to: l.dataset.to })));
    expect(shown).toEqual(events);
    expect((await page.locator('.channels-band__net .visually-hidden').textContent()).length).toBeGreaterThan(200);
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
