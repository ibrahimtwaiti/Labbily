const {test, expect} = require('./fixture.cjs');

async function signIn(page) {
  await page.goto('/login?lang=en');
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/app');
}
// The channels route asks for Instagram discovery last; holding it keeps the route rendering.
async function holdInstagram(page) {
  let release, started;
  const held = new Promise(resolve => { release = resolve; });
  const requested = new Promise(resolve => { started = resolve; });
  await page.route('**/api/v2/meta/instagram', async route => { started(); await held; await route.continue().catch(() => {}); });
  return {release, requested};
}

test('a document navigation waits for the rendering route, so its reads are not cancelled', async ({page}) => {
  const errors = [], outcome = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfinished', request => { if (request.url().endsWith('/api/v2/meta/instagram')) outcome.push('finished'); });
  page.on('requestfailed', request => { if (request.url().endsWith('/api/v2/meta/instagram')) outcome.push('failed'); });
  await signIn(page);
  const instagram = await holdInstagram(page);
  await page.goto('/app/channels?lang=en');
  await instagram.requested;
  await expect(page.locator('.app-main[aria-busy]')).toHaveCount(1);
  setTimeout(instagram.release, 300);
  await page.goto('/app/reports?lang=en');
  await expect(page.locator('.service-kpis')).toBeVisible();
  expect(outcome).toEqual(['finished']);
  expect(errors).toEqual([]);
});

test('leaving a route in the app cancels its reads without unhandled rejections or stale sections', async ({page}) => {
  await page.addInitScript(() => {
    window.unhandled = [];
    addEventListener('unhandledrejection', event => window.unhandled.push(String(event.reason?.name || event.reason)));
  });
  await signIn(page);
  const instagram = await holdInstagram(page);
  await page.goto('/app/channels?lang=en');
  await instagram.requested;
  const reports = page.locator('#workspace-nav a[href="/app/reports"]');
  if (!await reports.isVisible()) await page.locator('#sidebar-toggle').click();
  if (!await reports.isVisible() && await page.locator('.ws-nav-more:not([open]) > summary').count()) await page.locator('.ws-nav-more > summary').click();
  await reports.click();
  await expect(page.locator('.service-kpis')).toBeVisible();
  instagram.release();
  // The cancelled read settles on the old route; it must not reach the page that replaced it.
  await expect(page.locator('.app-layout')).toHaveAttribute('data-view', 'reports');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#instagram-connect')).toHaveCount(0);
  expect(await page.evaluate(() => window.unhandled)).toEqual([]);
});
