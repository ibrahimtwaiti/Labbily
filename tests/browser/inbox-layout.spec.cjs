// P8e: the open conversation keeps a readable width, the list header actions are never clipped,
// and reply links render as links.
const {test, expect} = require('./fixture.cjs');

async function signIn(page, language) {
  await page.goto('/app/inbox?lang=' + language);
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form [type=submit]').click();
  await expect(page.locator('.service-ticket').first()).toBeVisible();
}

for (const language of ['ar', 'en']) for (const width of [1440, 820]) {
  test(`inbox layout at ${width}px in ${language}`, async ({page}, info) => {
    test.skip(info.project.name.includes('mobile'), 'desktop and tablet widths');
    await page.setViewportSize({width, height: 1000});
    await signIn(page, language);
    const action = page.locator('#new-conversation');
    const list = page.locator('.service-list');
    const [a, l] = [await action.boundingBox(), await list.boundingBox()];
    expect(a.x).toBeGreaterThanOrEqual(l.x - 1);
    expect(a.x + a.width).toBeLessThanOrEqual(l.x + l.width + 1);
    expect(await action.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    await page.locator('.service-ticket').first().click();
    await expect(page.locator('#service-composer')).toBeVisible();
    expect((await page.locator('#service-thread').boundingBox()).width).toBeGreaterThanOrEqual(450);
    const reply = page.locator('[data-reply]').first();
    expect(await reply.evaluate(el => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    if (width < 1100) {
      await page.locator('#back-to-tickets').click();
      await expect(page.locator('.service-list')).toBeVisible();
    }
  });
}

// P8l: per-item colours reach CSS without style attributes (the CSP refuses them), and the inbox places its icon rail without animating it.
test('inbox and CRM colours respect the CSP and the rail does not shift on load', async ({page}, info) => {
  test.skip(info.project.name.includes('mobile'), 'the desktop rail');
  const violations = [];
  page.on('console', message => { if (/Content Security Policy/.test(message.text())) violations.push(message.text()); });
  await signIn(page, 'en');
  await page.addInitScript(() => { window.__shifts = 0; new PerformanceObserver(list => { for (const e of list.getEntries()) window.__shifts += e.value; }).observe({type: 'layout-shift', buffered: true}); });
  await page.reload();
  await expect(page.locator('.service-ticket').first()).toBeVisible();
  await expect(page.locator('.app-layout')).toHaveClass(/sidebar-collapsed/);
  await expect(page.locator('.app-layout')).toHaveAttribute('data-rail-ready', '1');
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__shifts)).toBeLessThan(0.02);
  const avatar = page.locator('.inbox-avatar').first();
  expect(await avatar.evaluate(el => el.style.getPropertyValue('--hue'))).toBe(await avatar.getAttribute('data-hue'));
  expect(await avatar.getAttribute('style')).not.toContain('--hue:NaN');
  await page.goto('/app/contacts?lang=en');
  await expect(page.locator('#contact-search')).toBeVisible();
  const staged = page.locator('[data-stage-n]');
  if (await staged.count()) expect(await staged.first().evaluate(el => el.style.getPropertyValue('--stage-n'))).toBe(await staged.first().getAttribute('data-stage-n'));
  expect(violations).toEqual([]);
});
