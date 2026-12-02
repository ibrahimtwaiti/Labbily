const {test, expect} = require('./fixture.cjs');

const tenant = {email:'service@example.test', password:'service-test-password', portal:'/app'};
const provider = {email:'ui@example.test', password:'ui-only-long-password', portal:'/provider'};

async function signIn(page, account, path, language) {
  await page.goto(account.portal + '/' + path + '?lang=' + language);
  await page.locator('[name=email]').fill(account.email);
  await page.locator('[name=password]').fill(account.password);
  await page.locator('#login-form [type=submit]').click();
  await expect(page).toHaveURL(new RegExp(account.portal + '/' + path + '\\?lang=' + language + '$'));
  await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
}

async function openRoute(page, path) {
  const link = page.locator('#workspace-nav a[href="' + path + '"]');
  if (!(await link.isVisible())) await page.locator('#sidebar-toggle').click();
  await link.click();
  await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
  await expect(page.locator('#main [role=alert]:visible')).toHaveCount(0);
}

for (const [name, account, lang] of [['tenant', tenant, 'ar'], ['provider', provider, 'en']]) {
  test(name + ' retains shell across authorized routes, Back and Forward', async ({page, browserName}) => {
    test.setTimeout(100000);
    await signIn(page, account, 'overview', lang);
    let documents = 0;
    const catalogRoutes = [];
    page.on('request', request => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++;
      if (new URL(request.url()).pathname === '/api/catalog') catalogRoutes.push(new URL(page.url()).pathname);
    });
    await page.evaluate(() => {
      window.shellNodes = ['.app-top','#workspace-sidebar','.profile-dock','#workspace-nav'].map(selector=>document.querySelector(selector));
      window.unexpectedActivity = 0;
      new MutationObserver(records => {
        for (const record of records)
          for (const node of record.addedNodes)
            if (node.nodeType === 1 && (node.matches('.request-activity') || node.querySelector('.request-activity'))) window.unexpectedActivity++;
      }).observe(document.body,{childList:true,subtree:true});
    });
    const routes = await page.locator('#workspace-nav a').evaluateAll(links=>links.map(link=>link.pathname).filter(path=>!path.endsWith('/overview')));
    expect(routes.length).toBeGreaterThan(5);
    for (const path of routes) {
      await openRoute(page,path);
      await expect(page.locator('#workspace-nav [aria-current=page]')).toHaveAttribute('href',path);
      expect(await page.evaluate(()=>shellNodes.every(node=>node.isConnected))).toBe(true);
    }
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(routes.at(-2)+'$'));
    await page.goForward();
    await expect(page).toHaveURL(new RegExp(routes.at(-1)+'$'));
    expect(await page.evaluate(()=>shellNodes.every(node=>node.isConnected))).toBe(true);
    expect(await page.evaluate(()=>unexpectedActivity)).toBe(0);
    expect(documents).toBe(0);
    // Entering the content editor, including Forward, reads its editable catalog.
    expect(catalogRoutes.filter(route => name !== 'provider' || route !== '/provider/content')).toEqual([]);
    // The pinned Linux WebKit port crashes on this combined sequence even on plain HTML.
    // All engines exercise a real manual refresh separately below.
    if (browserName !== 'webkit') {
      const response = await page.reload();
      expect(response.ok()).toBe(true);
      await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
      await expect(page.locator('#workspace-nav [aria-current=page]')).toHaveAttribute('href',routes.at(-1));
    }
  });

  test(name + ' manually refreshes an internally selected workspace route', async ({page}) => {
    await signIn(page, account, 'overview', lang);
    const destination = account.portal + (name === 'tenant' ? '/contacts' : '/content');
    await openRoute(page, destination);
    const response = await page.reload();
    expect(response.ok()).toBe(true);
    await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
    await expect(page.locator('#main [role=alert]:visible')).toHaveCount(0);
    await expect(page.locator('#workspace-nav [aria-current=page]')).toHaveAttribute('href',destination);
    await expect(page.locator(name === 'tenant' ? '#contact-search' : '.content-form[data-key="about"]')).toBeVisible();
  });
}

test('slow routes can be superseded and permission failures stay in the route', async ({page}) => {
  await signIn(page,tenant,'overview','en');
  let release, started;
  const waiting = new Promise(resolve=>{release=resolve});
  const requested = new Promise(resolve=>{started=resolve});
  await page.route('**/static/customers.*.js', async route => {started(); await waiting; await route.continue().catch(()=>{})});
  const contacts = page.locator('#workspace-nav a[href="/app/contacts"]');
  if (!(await contacts.isVisible())) await page.locator('#sidebar-toggle').click();
  await contacts.focus();
  await contacts.press('Enter'); await requested;
  await expect(page.locator('#main .route-pending')).toBeVisible();
  await expect(page.locator('.app-top')).toBeVisible();
  await openRoute(page,'/app/tasks');
  release();
  await expect(page.locator('.app-layout')).toHaveAttribute('data-view','tasks');
  await page.route('**/api/v2/workflows', route=>route.fulfill({status:403,json:{detail:'Unavailable'}}));
  const workflows = page.locator('#workspace-nav a[href="/app/workflows"]');
  if (!(await workflows.isVisible())) await page.locator('#sidebar-toggle').click();
  await workflows.click();
  await expect(page.locator('#main [role=alert]')).toContainText('Unavailable');
  await page.unroute('**/api/v2/workflows');
  await page.locator('#retry').click();
  await expect(page.locator('#new-flow')).toBeVisible();
  const response=await page.goto('/provider/overview?lang=en');
  expect(response.status()).toBe(403);
  await expect(page.locator('#workspace-sidebar')).toHaveCount(0);
});

test('revoking an active session clears the private outlet on the next navigation', async ({page}) => {
  await signIn(page,tenant,'contacts','en');
  await expect(page.locator('#contact-search')).toBeVisible();
  // Invalidate this disposable session independently of the client-side logout handler.
  const identity = await (await page.request.get('/api/me')).json();
  const logout = await page.request.post('/api/auth/logout', {
    headers: {Origin: new URL(page.url()).origin, 'X-CSRF-Token': identity.csrf},
    data: {}
  });
  expect(logout.ok()).toBe(true);
  const tasks = page.locator('#workspace-nav a[href="/app/tasks"]');
  if (!(await tasks.isVisible())) await page.locator('#sidebar-toggle').click();
  await tasks.click();
  await expect(page.locator('#login-form')).toBeVisible();
  await expect(page.locator('#workspace-sidebar, #contact-search')).toHaveCount(0);
});
