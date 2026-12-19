const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

test('tokens: Arabic and English samples render with brand fonts', async ({ page }) => {
  await page.goto('design-system/');
  await page.evaluate(() => document.fonts.ready);
  const fam = await page.evaluate(() => ({
    ar: getComputedStyle(document.querySelector('h1')).fontFamily,
    en: getComputedStyle(document.querySelector('[lang=en] h2')).fontFamily,
    loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family),
  }));
  expect(fam.ar).toMatch(/^Tajawal/);
  expect(fam.en).toMatch(/^Inter/);
  expect(fam.loaded).toEqual(expect.arrayContaining(['Tajawal', 'Inter']));
});

test('tokens: contrast passes axe', async ({ page }) => {
  await page.goto('design-system/');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map(v => v.id)).toEqual([]);
});

test('tokens: focus ring is visible on keyboard focus', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit does not tab to links by default');
  await page.goto('design-system/');
  await page.keyboard.press('Tab');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.activeElement).boxShadow)).toContain('rgb(47, 91, 255)');
});

test('tokens: reduced motion zeroes durations', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/design-system/');
  const d = await page.evaluate(() => getComputedStyle(document.querySelector('.motion-sample')).transitionDuration);
  expect(d).toMatch(/^0s/);
  await ctx.close();
});

test('tokens R2: product-mirror samples render and pass axe', async ({ page }) => {
  await page.goto('design-system/');
  await expect(page.locator('.pw-pill')).toHaveCount(6);
  const r = await new AxeBuilder({ page }).include('[aria-labelledby="ds-product"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map(v => v.id)).toEqual([]);
  // stage meaning is carried by text, not colour alone
  for (const pill of await page.locator('.pw-pill').all()) expect((await pill.textContent()).trim().length).toBeGreaterThan(1);
});
