const {test, expect} = require('./fixture.cjs');

test('workspace modules load on demand, share downloads and recover after a failed fetch', async ({page, baseURL}) => {
  const login = await page.request.post('/api/auth/login', {
    headers: {Origin: baseURL},
    data: {email:'controls@example.test', password:'service-test-password'}
  });
  expect(login.ok()).toBeTruthy();
  const calendar = /\/static\/calendar\.[0-9a-f]{20}\.js$/;
  await page.goto('/app/tasks?lang=en');
  await expect(page.locator('.cal-cell').first()).toBeVisible();
  await expect(page.locator('script[src*="/calendar."]')).toHaveCount(1);
  await expect(page.locator('script[src*="/agents."]')).toHaveCount(0);
  expect(await page.evaluate(() => Promise.all([loadRouteAssets('tasks'), loadRouteAssets('tasks')])
    .then(() => document.querySelectorAll('script[src*="/calendar."]').length))).toBe(1);

  // Keyboard intent warms only JS, without evaluating code or opening the data endpoint.
  const contacts = page.locator('#workspace-nav a[href="/app/contacts"]');
  if (!await contacts.isVisible()) await page.locator('#sidebar-toggle').press('Enter');
  await expect(contacts).toBeVisible();
  // Some engines immediately discard an unsupported speculative hint. Observe the
  // insertion itself and keep subsequent script execution and API checks separate.
  await page.evaluate(() => {
    window.customerHints = [];
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.matches?.('link[rel=prefetch][href*="/customers."]')) window.customerHints.push(node.href);
      }
    }).observe(document.head, {childList: true});
  });
  const reads = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.includes('/contacts')) reads.push(request.url());
  });
  await contacts.focus();
  await expect(contacts).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.customerHints.length)).toBe(1);
  await expect(page.locator('script[src*="/customers."]')).toHaveCount(0);
  expect(reads).toEqual([]);

  // A fresh shell has no route chunks in its loader map. When the first chunk fails, the calendar chunk still runs
  // (all route scripts are inserted together and run in order). Legacy modules cannot run twice, so the retry
  // reloads the document instead of running components after calendar.
  const components = /\/static\/components\.[0-9a-f]{20}\.js$/;
  const offline = route => route.abort();
  await page.route(components, offline);
  await page.goto('/app/tasks?lang=en');
  await expect(page.locator('#main #retry')).toBeVisible();
  await page.unroute(components, offline);
  await page.evaluate(() => { window.beforeRetry = true; });
  const reloaded = page.waitForEvent('load');
  await page.locator('#main #retry').click();
  await reloaded;
  expect(await page.evaluate(() => window.beforeRetry)).toBeUndefined();
  await expect(page.locator('.cal-cell').first()).toBeVisible();
  await expect(page.locator('script[src*="/calendar."]')).toHaveCount(1);
});

// The second route chunk used to be preloaded before its script element was inserted. WebKit let a script that
// reused a failed preload fire neither load nor error, so the route waited forever without offering a retry.
test('a failed later route chunk shows the retry in every engine and recovers', async ({page, baseURL}) => {
  const login = await page.request.post('/api/auth/login', {
    headers: {Origin: baseURL},
    data: {email:'controls@example.test', password:'service-test-password'}
  });
  expect(login.ok()).toBeTruthy();
  const calendar = /\/static\/calendar\.[0-9a-f]{20}\.js$/;
  const offline = route => route.abort();
  await page.route(calendar, offline);
  await page.goto('/app/tasks?lang=en');
  await expect(page.locator('#main #retry')).toBeVisible({timeout: 5000});
  await expect(page.locator('.cal-cell')).toHaveCount(0);
  await page.unroute(calendar, offline);
  // Calendar is the last chunk, so nothing ran out of order: the retry inserts it again without reloading.
  await page.evaluate(() => { window.beforeRetry = true; });
  await page.locator('#main #retry').click();
  await expect(page.locator('.cal-cell').first()).toBeVisible();
  expect(await page.evaluate(() => window.beforeRetry)).toBe(true);
  await expect(page.locator('script[src*="/calendar."]')).toHaveCount(1);
  await expect(page.locator('script[src*="/components."]')).toHaveCount(1);
});

test('Record modules follow authorized routes and stay out of the initial dashboard',async({page,baseURL})=>{
  const headers={Origin:baseURL};
  await page.request.post('/api/auth/login',{headers,data:{email:'service@example.test',password:'service-test-password'}});
  await page.goto('/app/overview?lang=en');
  await expect(page.locator('.ar-board')).toBeVisible();
  const scripts=page.locator('script[src*="/projects."],script[src*="/provider-records."],script[src*="/workspace-activity."],script[src*="/account-center."]');
  await expect(scripts).toHaveCount(0);
  await page.goto('/app/projects?lang=en');
  await expect(page.locator('.app-main h1')).toBeVisible();
  await expect(page.locator('script[src*="/projects."]')).toHaveCount(1);
  await page.goto('/app/requests?lang=en');
  await expect(page.locator('#main')).not.toHaveAttribute('aria-busy','true');
  await expect(page.locator('script[src*="/provider-records."]')).toHaveCount(0);
  await page.context().clearCookies();
  await page.request.post('/api/auth/login',{headers,data:{email:'ui@example.test',password:'ui-only-long-password'}});
  await page.goto('/provider/requests?lang=en');
  await expect(page.locator('#request-search')).toBeVisible();
  await expect(page.locator('script[src*="/provider-records."]')).toHaveCount(1);
});
