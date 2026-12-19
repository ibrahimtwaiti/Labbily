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
  await expect(page.locator('[data-table=stages]')).toBeVisible();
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
  await expect(page.locator('[data-table=stages]')).toBeVisible();
  instagram.release();
  // The cancelled read settles on the old route; it must not reach the page that replaced it.
  await expect(page.locator('.app-layout')).toHaveAttribute('data-view', 'reports');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#instagram-connect')).toHaveCount(0);
  expect(await page.evaluate(() => window.unhandled)).toEqual([]);
});

// Rapid navigation across the heavy routes: each route's first read is held, the person moves on before it answers.
// Every superseded read must be aborted (routeReads), its late answer must not paint the page that replaced it
// (routeVersion), and nothing may surface as an unhandled rejection or page error.
const chain = [
  ['/app/inbox', 'inbox', '/api/v2/tickets', '.service-ticket, #service-composer'],
  ['/app/agents', 'agents', '/api/v2/agents', '#agent-new, .agent-board'],
  ['/app/workflows', 'workflows', '/api/v2/workflows', '#flow-search, .flows-page']
];
async function routeLink(page, path) {
  const link = page.locator('#workspace-nav a[href="' + path + '"]');
  if (!(await link.isVisible()) && await page.locator('#sidebar-toggle').getAttribute('aria-expanded') !== 'true') await page.locator('#sidebar-toggle').click();
  if (!(await link.isVisible()) && await page.locator('.ws-nav-more:not([open]) > summary').count()) await page.locator('.ws-nav-more > summary').click();
  return link;
}
function holdRead(page, pathname) {
  let release, started, done;
  const held = new Promise(resolve => { release = resolve; });
  const requested = new Promise(resolve => { started = resolve; });
  const settled = new Promise(resolve => { done = resolve; });
  page.route(url => url.pathname === pathname, async route => {
    started();
    await held;
    await route.continue().catch(() => {});   // the page may have aborted it already
    done();
  });
  return {release, requested, settled};
}

test('rapid navigation through Inbox, Agents and Workflows aborts each superseded read and paints only the last route', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.lifecycle = {unhandled: [], aborted: []};
    addEventListener('unhandledrejection', event => window.lifecycle.unhandled.push(String(event.reason?.name || event.reason)));
    const fetch = window.fetch;
    window.fetch = function (input, init) {
      const signal = init?.signal || (input instanceof Request ? input.signal : null);
      const path = new URL(input instanceof Request ? input.url : String(input), location.href).pathname;
      // The agents list ignores cancellation on the network here, so its late answer really reaches the page.
      if (path === '/api/v2/agents' && init?.signal) return fetch.call(this, input, {...init, signal: undefined});
      signal?.addEventListener('abort', () => window.lifecycle.aborted.push(path), {once: true});
      return fetch.apply(this, arguments);
    };
  });
  await signIn(page);
  await page.goto('/app/reports?lang=en');
  await expect(page.locator('[data-table=stages]')).toBeVisible();
  const holds = chain.map(([, , read]) => holdRead(page, read));
  for (const [index, [path, view]] of chain.entries()) {
    await (await routeLink(page, path)).click();
    await holds[index].requested;
    await expect(page.locator('.app-layout')).toHaveAttribute('data-view', view);
    await expect(page.locator('.app-main[aria-busy]')).toHaveCount(1);
    // Keep the agents route's own root: its late answer must land there, not in the document.
    if (view === 'agents') await page.evaluate(() => { window.agentsRoot = document.querySelector('#main'); });
  }
  await (await routeLink(page, '/app/reports')).click();
  await expect(page.locator('[data-table=stages]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.lifecycle.aborted)).toEqual(expect.arrayContaining(['/api/v2/tickets', '/api/v2/workflows']));
  // Late answers arrive after the person has left; they must not reach the reports page.
  const lateAgents = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v2/agents');
  holds.forEach(hold => hold.release());
  await Promise.all(holds.map(hold => hold.settled));
  expect((await lateAgents).ok()).toBe(true);
  // The read layer (workspaceCache.read with the route signal) already rejected the superseded caller, so the late
  // answer reaches neither the old route's root nor the page; the cancellation is not reported as an error.
  expect(await page.evaluate(() => ({connected: window.agentsRoot.isConnected, painted: !!window.agentsRoot.querySelector('#agent-new, .agent-board')})))
    .toEqual({connected: false, painted: false});
  await expect(page.locator('.app-layout')).toHaveAttribute('data-view', 'reports');
  await expect(page.locator('[data-table=stages]')).toBeVisible();
  for (const [, , , stale] of chain) await expect(page.locator(stale)).toHaveCount(0);
  expect(await page.evaluate(() => window.lifecycle.unhandled)).toEqual([]);
  expect(errors).toEqual([]);
});
