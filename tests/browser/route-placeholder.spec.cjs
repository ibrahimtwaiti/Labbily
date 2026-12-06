// P10.6: while a route loads, its heading already has the final page-title size and position, and a skeleton shaped
// like the content appears below it only if loading takes longer than a moment. Regression: the placeholder used to
// be a bare <h1> that took the marketing size (36–65px) and then jumped to the 22px workspace title.
const {test, expect} = require('./fixture.cjs');

for (const lang of ['ar', 'en']) {
  test('route placeholder keeps the final heading size and position in ' + lang, async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.goto('/app/overview?lang=' + lang);
    await page.locator('[name=email]').fill('service@example.test');
    await page.locator('[name=password]').fill('service-test-password');
    await page.locator('#login-form [type=submit]').click();
    await expect(page.locator('.app-main:not([aria-busy]) .page-heading h1')).toBeVisible();
    let release, started;
    const waiting = new Promise(resolve => { release = resolve; });
    const requested = new Promise(resolve => { started = resolve; });
    await page.route('**/static/customers.*.js', async route => { started(); await waiting; await route.continue().catch(() => {}); });
    const link = page.locator('#workspace-nav a[href="/app/contacts"]');
    if (!(await link.isVisible())) await page.locator('#sidebar-toggle').click();
    await link.click();
    await requested;
    const title = page.locator('#main h1');
    await expect(title).toHaveText(lang === 'ar' ? 'جهات الاتصال' : 'Contacts');
    await expect(title).toHaveCSS('font-size', '22px');
    const skeleton = page.locator('#main .route-pending');
    await expect(skeleton).toBeVisible();
    await expect(skeleton).toHaveAttribute('role', 'status');
    await expect(page.locator('#main [role=status]')).toHaveCount(1);
    const pending = await title.boundingBox();
    release();
    await expect(page.locator('.app-main:not([aria-busy]) .page-heading h1')).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    const loaded = await page.locator('#main .page-heading h1').boundingBox();
    expect(Math.abs(loaded.y - pending.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(loaded.x + loaded.width - (pending.x + pending.width))).toBeLessThanOrEqual(lang === 'ar' ? 1 : 1000);
    expect(Math.abs(loaded.x - pending.x)).toBeLessThanOrEqual(lang === 'en' ? 1 : 1000);
  });
}

// P10.6: Channels renders in several network steps and is then reorganised; it is composed off-screen, so neither a
// fresh load nor in-app navigation shifts the layout (Lighthouse measured CLS 0.297 before).
test('channels screen loads without layout shift', async ({page}) => {
  await page.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; })
      .observe({type: 'layout-shift', buffered: true});
  });
  await page.goto('/app/overview?lang=ar');
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form [type=submit]').click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
  const settled = async () => {
    await expect(page.locator('.app-main:not([aria-busy]) .channel-directory')).toBeVisible();
    return page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(window.__cls)))));
  };
  await page.goto('/app/channels?lang=ar');
  expect(await settled()).toBeLessThan(0.05);
  await page.goto('/app/overview?lang=ar');
  await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
  const before = await page.evaluate(() => window.__cls);
  const link = page.locator('#workspace-nav a[href="/app/channels"]');
  // Same order as navigation.spec openRoute: phones open the rail first, then the "More" group.
  if (!(await link.isVisible()) && await page.locator('#sidebar-toggle').getAttribute('aria-expanded') !== 'true') await page.locator('#sidebar-toggle').click();
  if (!(await link.isVisible()) && await page.locator('.ws-nav-more:not([open]) > summary').count()) await page.locator('.ws-nav-more > summary').click();
  await link.click();
  expect((await settled()) - before).toBeLessThan(0.05);
});
