// Workspace screens audited by the QA suites (accessibility, visual regression, Lighthouse).
// Synthetic accounts come from scripts/browser_server.py; marketing pages are out of scope.
const tenant = {email: 'service@example.test', password: 'service-test-password'};
const provider = {email: 'ui@example.test', password: 'ui-only-long-password'};
const screens = [
  {name: 'home', path: '/app', user: tenant},
  {name: 'inbox', path: '/app/inbox', user: tenant},
  {name: 'contacts', path: '/app/contacts', user: tenant},
  {name: 'tasks', path: '/app/tasks', user: tenant},
  {name: 'campaigns', path: '/app/campaigns', user: tenant},
  {name: 'workflows', path: '/app/workflows', user: tenant},
  {name: 'agents', path: '/app/agents', user: tenant},
  {name: 'channels', path: '/app/channels', user: tenant},
  {name: 'reports', path: '/app/reports', user: tenant},
  {name: 'settings', path: '/app/settings', user: tenant},
  {name: 'account', path: '/app/account', user: tenant},
  {name: 'member-profile', path: '/app/settings?section=members&member=ui-meta', user: tenant},
  {name: 'billing', path: '/app/billing', user: tenant},
  {name: 'support', path: '/app/support', user: tenant},
  {name: 'provider-tenants', path: '/app/tenants', user: provider},
  {name: 'login', path: '/login', user: null}
];
// Sign in through the real form, then open the screen and wait for the app to settle.
async function open(page, screen, lang) {
  const url = screen.path + (screen.path.includes('?') ? '&' : '?') + 'lang=' + lang;
  await page.goto(url);
  const form = page.locator('#login-form');
  if (screen.user && await form.waitFor({timeout: 5000}).then(() => true, () => false)) {
    await page.locator('#login-form [name=email]').fill(screen.user.email);
    await page.locator('#login-form [name=password]').fill(screen.user.password);
    await page.locator('#login-form button[type=submit]').click();
    await page.waitForURL(u => !u.pathname.startsWith('/login'));
    await page.goto(url);
  }
  await page.waitForLoadState('networkidle');
  await page.locator('.boot-loading, .content-skeleton, .loading[role=status]').first().waitFor({state: 'detached', timeout: 10000}).catch(() => {});
}
module.exports = {screens, open};
