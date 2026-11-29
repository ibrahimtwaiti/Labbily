const {test, expect} = require('@playwright/test');

async function signIn(page, role, lang) {
  const provider = role === 'provider';
  await page.goto((provider ? '/provider/login' : '/login') + '?lang=' + lang);
  const form = page.locator('#login-form');
  await form.locator('[name=email]').fill(provider ? 'ui@example.test' : 'service@example.test');
  await form.locator('[name=password]').fill(provider ? 'ui-only-long-password' : 'service-test-password');
  await form.getByRole('button').click();
  await page.waitForURL(url => url.pathname === (provider ? '/provider' : '/app'));
}

async function inspectMenu(page) {
  const toggle = page.locator('#sidebar-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  const links = page.locator('#workspace-nav a');
  const items = await links.evaluateAll(nodes => nodes.map(link => ({
    name: link.getAttribute('aria-label'),
    destination: link.pathname,
    symbol: link.querySelector('svg[aria-hidden=true] use')?.getAttribute('href')?.split('#')[1],
    height: link.getBoundingClientRect().height,
  })));
  expect(items.length).toBeGreaterThan(5);
  for (const item of items) {
    expect(item.name).toBeTruthy();
    expect(item.symbol).toBeTruthy();
    if (page.viewportSize().width <= 760) expect(item.height).toBeGreaterThanOrEqual(44);
  }
  expect(new Set(items.map(item => item.destination)).size).toEqual(items.length);
  expect(new Set(items.map(item => item.symbol)).size).toEqual(items.length);
  return links;
}

for (const lang of ['ar','en']) {
  test('contact directory, customer filter and settings semantics in ' + lang, async ({page}) => {
    await signIn(page,'tenant',lang);
    await expect(page.locator('html')).toHaveAttribute('dir',lang === 'ar' ? 'rtl' : 'ltr');
    const menu = await inspectMenu(page);
    const contacts = menu.filter({has: page.locator('svg[data-icon=contacts]')});
    await contacts.click();
    const customers = page.locator('#contact-customers');
    await expect(customers).toHaveAccessibleName(lang === 'ar' ? 'العملاء الحاليون' : 'Current customers');
    await customers.click();
    await expect(customers).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('[name=stage]')).toHaveValue('customer');
    await page.locator('#contacts-board').click();
    await expect(page.locator('#contacts-board')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.stage-board section')).toHaveCount(1);
    await customers.click();
    await expect(customers).toHaveAttribute('aria-pressed','false');
    await expect(page.locator('.stage-board section')).not.toHaveCount(1);
    const links = await inspectMenu(page);
    await links.filter({has: page.locator('svg[data-icon=settings]')}).click();
    const tiles = page.locator('.settings-tile');
    await expect(tiles).toHaveCount(11);
    const symbols = await tiles.evaluateAll(nodes => nodes.map(n => n.querySelector('.tile-icon svg')?.dataset.icon));
    expect(symbols.every(Boolean)).toBeTruthy();
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBeTruthy();
  });
  test('provider navigation groups and menu symbols in ' + lang, async ({page}) => {
    await signIn(page,'provider',lang);
    await expect(page.locator('html')).toHaveAttribute('dir',lang === 'ar' ? 'rtl' : 'ltr');
    const links = await inspectMenu(page);
    expect(await links.evaluateAll(nodes => nodes.every(n => n.pathname.startsWith('/provider/')))).toBeTruthy();
    await links.filter({has: page.locator('svg[data-icon=dashboard]')}).click();
    await expect(page.locator('.workspace-summary h1')).toBeVisible();
    await expect(page.locator('dl.workspace-metrics dt')).toHaveCount(4);
    await expect(page.locator('dl.workspace-metrics dd')).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBeTruthy();
  });
}
