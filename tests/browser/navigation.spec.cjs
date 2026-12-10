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
  // The approved icon rail (UX reset) has no expand toggle on desktop; phones open the drawer from the top bar.
  const toggle = page.locator('#sidebar-toggle');
  if (!(await link.isVisible()) && await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  // P8d-R: admin pages live in the rail's "More" group.
  if (!(await link.isVisible()) && await page.locator('.ws-nav-more:not([open]) > summary').count()) await page.locator('.ws-nav-more > summary').click();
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
  // The shell survives: the rail on wider screens, the top bar with the menu toggle on phones.
  await expect(page.locator('#workspace-sidebar, .app-top').filter({visible:true}).first()).toBeVisible();
  await openRoute(page,'/app/tasks');
  release();
  await expect(page.locator('.app-layout')).toHaveAttribute('data-view','tasks');
  await page.route('**/api/v2/workflows', route=>route.fulfill({status:403,json:{detail:'Unavailable'}}));
  const workflows = page.locator('#workspace-nav a[href="/app/workflows"]');
  if (!(await workflows.isVisible())) await page.locator('#sidebar-toggle').click();
  await workflows.click();
  // P9-R1: a 403 shows the classified permission alert, not the server's raw text.
  await expect(page.locator('#main [role=alert]')).toContainText('You do not have access');
  await expect(page.locator('#main [role=alert]')).not.toContainText('Unavailable');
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

test('settings siblings keep their layout through history and a failed lazy child', async ({page}) => {
  await signIn(page,tenant,'settings','en');
  const shell = await page.locator('.settings-shell').elementHandle();
  const navigation = await page.locator('.cx-nav').elementHandle();
  const libraryScript = page.locator('script[src*="/template-library."]');
  await expect(libraryScript).toHaveCount(0);
  let documents=0;
  page.on('request', req=>{if(req.isNavigationRequest()) documents++});
  await page.route('**/static/template-library.*.js', route=>route.abort(), {times:1});
  // WhatsApp templates loads the same lazy chunk as the library.
  await page.locator('.settings-tile[href*="section=templates"]').press('Enter');
  await expect(page.locator('#settings-panel #retry')).toBeVisible();
  await page.locator('#retry').press('Enter');
  await expect(page.locator('#settings-panel .tpl-search')).toBeVisible();
  await expect(libraryScript).toHaveCount(1);
  await expect(page.locator('.cx-nav [aria-current=page]')).toHaveAttribute('href',/section=templates/);
  await page.goBack();
  await expect(page.locator('.settings-tile').first()).toBeVisible();
  await page.goForward();
  await expect(page.locator('#settings-panel .tpl-search')).toBeVisible();
  expect(await shell.evaluate(node=>node===document.querySelector('.settings-shell'))).toBe(true);
  expect(await navigation.evaluate(node=>node===document.querySelector('.cx-nav'))).toBe(true);
  expect(documents).toBe(0);
});

test('contact filters survive Back in memory and a superseded debounce sends no read', async ({page}) => {
  await signIn(page,tenant,'contacts','en');
  const search=page.locator('#contact-search');
  const reads=[];
  page.on('request',req=>{
    const url=new URL(req.url());
    if(url.pathname==='/api/v2/crm/contacts') reads.push(url.searchParams.get('q'));
  });
  // Switch in the same task, before the debounce can issue a request for the old outlet.
  await search.evaluate(input=>{
    input.value='Synthetic lookup';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#workspace-nav a[href="/app/tasks"]').click();
  });
  await expect(page.locator('.cal-cell').first()).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue('Synthetic lookup');
  await expect(page.locator('#main:not([aria-busy])')).toBeVisible();
  expect(reads).toEqual(['Synthetic lookup']);
});

test('a changed tenant session discards prior search state before returning to contacts', async ({page, request, baseURL}) => {
  const headers={Origin:baseURL};
  const second={email:'second-tenant@example.test', password:'disposable-only-password'};
  expect((await request.post('/api/auth/login',{headers,data:{email:provider.email,password:provider.password}})).ok()).toBe(true);
  const operator=await (await request.get('/api/me')).json();
  const created=await request.post('/api/admin/tenants',{
    headers:{...headers,'X-CSRF-Token':operator.csrf},
    data:{name:'Second tenant',owner:'Second administrator',...second}
  });
  expect(created.status()).toBe(201);
  await signIn(page,tenant,'contacts','en');
  await page.locator('#contact-search').fill('First tenant search');
  await openRoute(page,'/app/tasks');
  // Replace the cookie independently of this document's in-memory identity.
  expect((await page.request.post('/api/auth/login',{headers,data:second})).ok()).toBe(true);
  await openRoute(page,'/app/contacts');
  await expect(page.locator('.ws-profile-name b')).toHaveText('Second administrator');
  await expect(page.locator('#contact-search')).toHaveValue('');
});

// P8d: shell popovers stay inside the viewport and above the content, in both directions.
for (const language of ['ar', 'en']) {
  test('shell popovers stay on screen in ' + language, async ({page}, info) => {
    await signIn(page, tenant, 'inbox', language);
    const onScreen = async locator => {
      const box = await locator.boundingBox();
      const width = page.viewportSize().width;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      // The element at the panel's centre belongs to the panel, so nothing paints over it.
      const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.profile-menu,.notification-panel')?.className || '', [box.x + box.width / 2, box.y + box.height / 2]);
      expect(top).not.toBe('');
    };
    await page.locator('#notification-bell').click();
    await expect(page.locator('#notification-panel .loading')).toHaveCount(0);
    await onScreen(page.locator('#notification-panel'));
    await page.locator('#notification-bell').click();
    if (info.project.name.includes('mobile')) return;
    if (await page.locator('.app-layout.sidebar-collapsed').count() === 0) await page.locator('#sidebar-toggle').click();
    await expect(page.locator('.app-layout.sidebar-collapsed')).toHaveCount(1);
    await page.locator('.profile-dock summary').click();
    await onScreen(page.locator('.profile-menu'));
  });
}

test('Escape closes the phone navigation drawer and returns focus to the toggle', async ({page}, info) => {
  test.skip(!info.project.name.includes('mobile'), 'phone drawer only');
  await signIn(page, tenant, 'inbox', 'en');
  const toggle = page.locator('#sidebar-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#workspace-nav a').first().focus();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});

// P8d-R: command palette and rail structure.
for (const language of ['ar', 'en']) {
  test('command palette jumps to a page from the keyboard in ' + language, async ({page}) => {
    await signIn(page, tenant, 'inbox', language);
    const marker = await page.evaluate(() => (window.__shellMarker = Math.random()));
    await page.keyboard.press('Control+k');
    const dialog = page.locator('dialog.ws-cmd[open]');
    await expect(dialog).toBeVisible();
    const input = dialog.locator('input');
    await expect(input).toBeFocused();
    await input.fill(language === 'ar' ? 'الحملات' : 'campaign');
    await expect(dialog.locator('[role=option]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/app\/campaigns/);
    await expect(dialog).toHaveCount(0);
    // In-app navigation: the document was not reloaded.
    expect(await page.evaluate(() => window.__shellMarker)).toBe(marker);
    await page.locator('#command-open').click();
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('dialog.ws-cmd [aria-selected=true]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('#command-open')).toBeFocused();
  });
}

test('rail groups daily work first and keeps admin pages under More', async ({page}, info) => {
  await signIn(page, tenant, 'inbox', 'en');
  const toggle = page.locator('#sidebar-toggle');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  const first = await page.locator('#workspace-nav .ws-nav-group').first().locator('a').evaluateAll(links => links.map(link => link.pathname));
  expect(first).toEqual(['/app/overview', '/app/inbox', '/app/contacts', '/app/tasks']);
  const audit = page.locator('#workspace-nav a[href="/app/audit"]');
  await expect(audit).toBeHidden();
  await page.locator('.ws-nav-more > summary').click();
  await expect(audit).toBeVisible();
  await audit.click();
  await expect(page).toHaveURL(/\/app\/audit/);
  // The current page inside More keeps the group open.
  await expect(page.locator('.ws-nav-more')).toHaveAttribute('open', '');
  if (info.project.name.includes('mobile')) {
    // Navigating from the drawer closes it; the scrim also closes it.
    await expect(page.locator('.ws-scrim')).toBeHidden();
    await toggle.click();
    await expect(page.locator('.ws-scrim')).toBeVisible();
    await page.locator('.ws-scrim').click({position: {x: page.viewportSize().width - 8, y: 200}});
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  }
});
