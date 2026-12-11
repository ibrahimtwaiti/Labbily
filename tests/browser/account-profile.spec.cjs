const {test, expect} = require('./fixture.cjs');
// R11: avatar menu, My account, a member's profile and Google Calendar (Apps → Profile → Task), with honest states.
// No Google account is reachable here: the OAuth start is stopped at Google's address and checked, never completed,
// so no screen may claim "Connected".

async function signIn(page, lang = 'en', path = '/app') {
  await page.goto('/login?lang=' + lang);
  await page.locator('[name=email]').fill('controls@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app**');
  if (path !== '/app') await page.goto(path + (path.includes('?') ? '&' : '?') + 'lang=' + lang);
}
async function openProfileMenu(page) {
  const summary = page.locator('.profile-dock summary');
  await page.locator('#workspace-nav a').first().waitFor({state: 'attached'});
  await page.locator('.profile-dock summary, #sidebar-toggle').filter({visible: true}).first().waitFor();
  if (!await summary.isVisible()) await page.locator('#sidebar-toggle').click();
  await summary.click();
  await expect(page.locator('.profile-menu')).toBeVisible();
}
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
async function configureGoogleClient(playwright, baseURL) {
  // The provider enters a test OAuth client in the provider console; the values never reach the browser.
  const provider = await playwright.request.newContext({baseURL, extraHTTPHeaders: {Origin: baseURL}});
  expect((await provider.post('/api/auth/login', {data: {email: 'ui@example.test', password: 'ui-only-long-password'}})).ok()).toBeTruthy();
  const csrf = (await (await provider.get('/api/me')).json()).csrf;
  const saved = await provider.put('/api/admin/integrations/configuration', {headers: {'X-CSRF-Token': csrf},
    data: {values: {GOOGLE_CALENDAR_CLIENT_ID: 'browser-test.apps.googleusercontent.com', GOOGLE_CALENDAR_CLIENT_SECRET: 'browser-test-client-value'}}});
  expect(saved.ok()).toBeTruthy();
  await provider.dispose();
}

for (const lang of ['ar', 'en']) {
  test('avatar menu: identity, availability, organization, appearance, language and keyboard in ' + lang, async ({page}) => {
    await signIn(page, lang);
    await openProfileMenu(page);
    const menu = page.locator('.profile-menu');
    await expect(menu.locator('.pm-who')).toContainText('Controls QA');
    await expect(menu.locator('.pm-who')).toContainText('controls@example.test');
    await expect(menu.locator('.pf-presence')).toHaveAttribute('data-presence', 'on');
    await expect(menu.locator('.pm-org-name')).toHaveText('Service QA');
    await expect(menu.locator('.pm-org a[href*="section=organization"]')).toHaveCount(1);
    await expect(menu.locator('.pm-lang b')).toHaveText(lang === 'ar' ? 'العربية' : 'English');
    await expect(menu.locator('#logout')).toBeVisible();
    await expect(menu.locator('.pm-site')).toHaveAttribute('href', '/');
    // Inside the viewport (a bottom sheet on phones).
    const box = await menu.boundingBox(), width = page.viewportSize().width, height = page.viewportSize().height;
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
    // Availability is real and persisted.
    const accepting = menu.locator('#pm-accepting');
    await expect(accepting).toBeChecked();
    const saved = page.waitForResponse(r => r.url().endsWith('/api/v2/me/availability') && r.request().method() === 'PUT');
    await accepting.click();
    expect((await saved).ok()).toBeTruthy();
    await expect(menu.locator('.pf-presence')).toHaveAttribute('data-presence', 'off');
    // Appearance: dark persists across a reload; "system" clears the saved choice.
    await menu.locator('[name=pm-theme][value=dark]').check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await openProfileMenu(page);
    await expect(page.locator('#pm-accepting')).not.toBeChecked();
    await expect(page.locator('[name=pm-theme][value=dark]')).toBeChecked();
    await page.locator('[name=pm-theme][value=system]').check();
    expect(await page.evaluate(() => localStorage.getItem('labbily.appearance'))).toBeNull();
    await page.locator('#pm-accepting').click();
    await expect(page.locator('.profile-menu .pf-presence')).toHaveAttribute('data-presence', 'on');
    // Escape closes and returns focus to the avatar; a click outside closes too.
    await page.locator('[name=pm-theme][value=light]').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('.profile-menu')).toBeHidden();
    await expect(page.locator('.profile-dock summary')).toBeFocused();
    await openProfileMenu(page);
    await page.mouse.click(page.viewportSize().width - 20, 12);
    await expect(page.locator('.profile-menu')).toBeHidden();
  });
}

test('My account: one centred stack, details persist, email read-only, password reveal, honest calendar', async ({page}) => {
  await signIn(page, 'en', '/app/account');
  const stack = page.locator('.pf-stack[data-profile=self]');
  await expect(stack).toBeVisible();
  await expect(page.locator('.cx-nav [aria-current=page]')).toContainText('Profile and preferences');
  for (const id of ['#pf-details', '#pf-availability', '#calendar', '#pf-notifications', '#pf-security']) await expect(stack.locator(id)).toBeVisible();
  await expect(stack.locator('#pf-email')).toHaveAttribute('readonly', '');
  // The platform has no Google client here: unavailable, never "Connected", and nothing to click.
  await expect(stack.locator('[data-calendar-status]')).toHaveAttribute('data-calendar-status', 'unavailable');
  await expect(stack.locator('#calendar [data-calendar-connect]')).toHaveCount(0);
  // Details: name, job title and a phone with its country; saved and read back.
  await stack.locator('#pf-name').fill('Controls Lead');
  await stack.locator('#pf-job_title').fill('Support lead');
  await page.evaluate(() => { const s = document.querySelector('#pf-phone_code'); s.value = 'SA'; s.dispatchEvent(new Event('change', {bubbles: true})); });
  await stack.locator('#pf-phone_local').fill('501234567');
  const save = stack.locator('#pf-form [type=submit]');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(stack.locator('#pf-form')).toHaveAttribute('data-state', 'saved');
  const profile = await page.evaluate(() => fetch('/api/v2/me/profile').then(r => r.json()));
  expect([profile.name, profile.job_title, profile.phone, profile.phone_country]).toEqual(['Controls Lead', 'Support lead', '+966501234567', 'SA']);
  await page.reload();
  await expect(page.locator('#pf-name')).toHaveValue('Controls Lead');
  await expect(page.locator('#pf-phone_local')).toHaveValue('501234567');
  // Password: show/hide is a real toggle with a state.
  const reveal = page.locator('[data-reveal=pf-new_password]');
  await page.locator('#pf-new_password').fill('a-new-password-value');
  await reveal.click();
  await expect(page.locator('#pf-new_password')).toHaveAttribute('type', 'text');
  await expect(reveal).toHaveAttribute('aria-pressed', 'true');
  await reveal.click();
  await expect(page.locator('#pf-new_password')).toHaveAttribute('type', 'password');
  expect(await noOverflow(page)).toBe(true);
  // The centred stack keeps the approved width.
  const width = (await stack.boundingBox()).width;
  expect(width).toBeLessThanOrEqual(760);
});

test('Google Calendar: Apps → Profile → Task with real states and a PKCE OAuth start', async ({page, playwright, baseURL}) => {
  await configureGoogleClient(playwright, baseURL);
  await signIn(page, 'en', '/app/channels');
  const card = page.locator('.app-card[data-app=google_calendar]');
  await expect(card).toHaveAttribute('data-state', 'available');
  await card.locator('[data-gcal-toggle=on]').click();
  await expect(page.locator('.app-card[data-app=google_calendar]')).toHaveAttribute('data-state', 'installed');
  await expect(page.locator('.app-card[data-app=google_calendar]')).toContainText('0 connected');
  // Profile: enabled, not connected; Connect starts Google's consent with PKCE and no secret in the address.
  await page.goto('/app/account?lang=en');
  const calendar = page.locator('#calendar');
  await expect(calendar.locator('[data-calendar-status]')).toHaveAttribute('data-calendar-status', 'available');
  let authorization;
  await page.route('https://accounts.google.com/**', route => { authorization = new URL(route.request().url()); return route.fulfill({status: 200, contentType: 'text/html', body: '<p>stopped</p>'}); });
  await calendar.locator('[data-calendar-connect]').click();
  await expect.poll(() => authorization?.pathname).toBe('/o/oauth2/v2/auth');
  const q = authorization.searchParams;
  expect(q.get('client_id')).toBe('browser-test.apps.googleusercontent.com');
  expect(q.get('code_challenge_method')).toBe('S256');
  expect(q.get('access_type')).toBe('offline');
  expect(q.get('scope').split(' ')).toContain('https://www.googleapis.com/auth/calendar.events.owned');
  expect(q.get('redirect_uri')).toBe(baseURL + '/api/v2/oauth/google-calendar/callback');
  expect(authorization.href).not.toContain('browser-test-client-value');
  // Task drawer: the saved task explains that the calendar must be connected first; no switch, no fabricated sync.
  await page.goto('/app/tasks?lang=en');
  const csrf = await page.evaluate(() => fetch('/api/me').then(r => r.json()).then(m => m.csrf));
  const created = await page.evaluate(async csrf => (await fetch('/api/tasks', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf},
    body: JSON.stringify({title: 'Calendar check', due_at: new Date(Date.now() + 86400000).toISOString(), duration_minutes: 30})})).json(), csrf);
  const detail = await page.evaluate(id => fetch('/api/tasks/' + id).then(r => r.json()), created.id);
  expect(detail.calendar).toMatchObject({platform: 'available', enabled: true, target_is_me: true, target_connected: false, sync: false, can_toggle: false});
  await page.goto('/app/tasks?lang=en');
  await page.locator('[data-mode=list]').click();
  await page.locator('[data-task="' + created.id + '"]').first().click();
  const drawer = page.locator('dialog.v3-drawer[open]');
  await expect(drawer.locator('.task-section').last()).toContainText('Connect your Google Calendar from your account first');
  await expect(drawer.locator('.task-section').last().locator('a[href*="/app/account"]')).toHaveCount(1);
  await expect(drawer.locator('[data-calendar-sync]')).toHaveCount(0);
  // A direct request cannot turn sync on without the assignee's connection.
  const refused = await page.evaluate(async ([id, csrf]) => (await fetch('/api/v2/tasks/' + id + '/calendar', {method: 'PUT', headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf}, body: '{"sync":true}'})).status, [created.id, csrf]);
  expect(refused).toBe(409);
  await expect(page.locator('body')).not.toContainText(/\bConnected\b/);
});

test('member profile: admin edits limit, teams and login state; the same cards, safe calendar status', async ({page}) => {
  await signIn(page, 'en', '/app/settings?section=members');
  await page.locator('a[data-member-profile]', {hasText: 'Meta QA'}).click();
  const stack = page.locator('.pf-stack[data-profile=member]');
  await expect(stack).toBeVisible();
  await expect(page.locator('.cx-head h1')).toHaveText('Meta QA');
  for (const id of ['#pf-details', '#pf-availability', '#pf-channels', '#pf-teams', '#calendar']) await expect(stack.locator(id)).toBeVisible();
  // A member's own notification and password cards are never shown to an admin.
  await expect(stack.locator('#pf-security, #pf-notifications')).toHaveCount(0);
  await expect(stack.locator('#calendar')).toContainText('Admins see the connection status only');
  await stack.locator('#pf-conversation_limit').fill('5');
  await page.evaluate(() => { const s = document.querySelector('#pf-accept_on_login'); s.value = 'on'; s.dispatchEvent(new Event('change', {bubbles: true})); });
  await stack.locator('#pf-form [type=submit]').click();
  await expect(stack.locator('#pf-form')).toHaveAttribute('data-state', 'saved');
  await page.reload();
  await expect(page.locator('#pf-conversation_limit')).toHaveValue('5');
  await expect(page.locator('#pf-accept_on_login')).toHaveValue('on');
  await page.locator('.pf-back').click();
  await expect(page.locator('a[data-member-profile]').first()).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
});

test('account and member pages fit 1920 and 390 wide in Arabic', async ({page}, info) => {
  test.skip(!info.project.name.startsWith('chromium'), 'one engine is enough for the extra widths');
  await signIn(page, 'ar', '/app/account');
  for (const width of [1920, 390]) {
    await page.setViewportSize({width, height: 900});
    await expect(page.locator('.pf-stack')).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
  }
});
