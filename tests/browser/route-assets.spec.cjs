const {test, expect} = require('@playwright/test');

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
  if (!await contacts.isVisible()) await page.locator('#sidebar-toggle').click();
  const reads = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.includes('/contacts')) reads.push(request.url());
  });
  await contacts.focus();
  await expect(page.locator('link[rel=prefetch][href*="/customers."]')).toHaveCount(1);
  await expect(page.locator('script[src*="/customers."]')).toHaveCount(0);
  expect(reads).toEqual([]);

  // A fresh shell has no calendar in its loader map. Abort one fetch and use the real route retry.
  await page.route(calendar, route => route.abort(), {times: 1});
  await page.goto('/app/tasks?lang=en');
  await expect(page.locator('#main #retry')).toBeVisible();
  await page.locator('#main #retry').click();
  await expect(page.locator('.cal-cell').first()).toBeVisible();
  await expect(page.locator('script[src*="/calendar."]')).toHaveCount(1);
});
