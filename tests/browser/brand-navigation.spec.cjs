// P9-R3: inside the workspace the rail logo goes to the unified inbox with soft navigation: same document,
// same tab, same session; never the marketing site. The provider console logo goes to its own overview.
const {test, expect} = require('./fixture.cjs');

async function signIn(page, path, email, password) {
  await page.goto(path);
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill(password);
  await page.locator('#login-form [type=submit]').click();
  await expect(page.locator('.ws-rail')).toBeAttached();
}
// The rail is a drawer on phones and floats below 1200px; open it the way a person would.
async function revealLogo(page) {
  const logo = page.locator('.ws-rail-head .ws-home-link');
  const toggle = page.locator('#sidebar-toggle');
  // isVisible() is instantaneous: wait until the layout shows one of the two before choosing (CI raced the first paint).
  await expect(logo.or(toggle).filter({visible: true}).first()).toBeVisible();
  if (!(await logo.isVisible())) await toggle.click();
  await expect(logo).toBeVisible();
  return logo;
}

for (const language of ['ar', 'en']) {
  test(`workspace logo opens the inbox without a reload in ${language}`, async ({page, context}) => {
    await signIn(page, '/app/contacts?lang=' + language, 'service@example.test', 'service-test-password');
    await expect(page).toHaveURL(/\/app\/contacts/);
    await page.evaluate(() => { window.__sameDocument = true; });
    const logo = await revealLogo(page);
    await expect(logo).toHaveAttribute('href', '/app/inbox');
    await expect(logo).toHaveAttribute('aria-label', language === 'ar' ? 'Labbily — صندوق المحادثات' : 'Labbily — Inbox');
    await expect(logo).not.toHaveAttribute('target', /./);
    const pages = context.pages().length;
    await logo.click();
    await expect(page).toHaveURL(/\/app\/inbox/);
    await expect(page.locator('.service-ticket').first()).toBeVisible();
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    expect(context.pages().length).toBe(pages);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    // Back returns to the previous workspace page, still in the same document.
    await page.goBack();
    await expect(page).toHaveURL(/\/app\/contacts/);
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
  });
}

test('the collapsed rail logo also opens the inbox', async ({page}, info) => {
  test.skip(!info.project.name.includes('desktop'), 'the collapsed rail is a desktop layout');
  await signIn(page, '/app/contacts?lang=en', 'service@example.test', 'service-test-password');
  if (await page.locator('.app-layout.sidebar-collapsed').count() === 0) await page.locator('#sidebar-toggle').click();
  await expect(page.locator('.app-layout.sidebar-collapsed')).toHaveCount(1);
  await page.evaluate(() => { window.__sameDocument = true; });
  const logo = page.locator('.ws-rail-head .ws-home-link');
  // R12.1: one mark per theme (light-ink twin on the dark rail); the light theme shows the dark-ink symbol.
  await expect(logo.locator('img.brand-symbol.on-light')).toBeVisible();
  await expect(logo.locator('img.brand-symbol.on-dark')).toBeHidden();
  await logo.click();
  await expect(page).toHaveURL(/\/app\/inbox/);
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

test('provider console logo stays inside the console', async ({page}) => {
  await signIn(page, '/provider/integrations?lang=en', 'ui@example.test', 'ui-only-long-password');
  await page.evaluate(() => { window.__sameDocument = true; });
  const logo = await revealLogo(page);
  await expect(logo).toHaveAttribute('href', '/provider');
  await logo.click();
  await expect(page).toHaveURL(/\/provider\/?(\?.*)?$/);
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

test('the light rail keeps readable contrast in both themes', async ({page}, info) => {
  test.skip(!info.project.name.includes('desktop'), 'rail colours, desktop layout');
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({colorScheme: scheme});
    if (scheme === 'light') await signIn(page, '/app/contacts?lang=en', 'service@example.test', 'service-test-password');
    else await page.reload();
    const rail = await page.locator('.ws-rail').evaluate(el => getComputedStyle(el).backgroundColor);
    const lum = rail.match(/\d+/g).slice(0, 3).map(Number).reduce((a, b) => a + b, 0) / 3;
    expect(scheme === 'light' ? lum > 230 : lum < 60, `${scheme} rail ${rail}`).toBe(true);
    // The approved icon rail (UX reset) shows the brand symbol; the wordmark drawn for the other background never shows.
    // R12.1: the symbol in the ink of the theme (the dark-ink mark vanished on the dark rail); the other twin never shows.
    await expect(page.locator(`.ws-home-link img.brand-symbol.on-${scheme}`)).toBeVisible();
    await expect(page.locator(`.ws-home-link img.brand-symbol.on-${scheme === 'light' ? 'dark' : 'light'}`)).toBeHidden();
    await expect(page.locator(`.ws-home-link img.wordmark.on-${scheme === 'light' ? 'dark' : 'light'}`)).toBeHidden();
  }
});
