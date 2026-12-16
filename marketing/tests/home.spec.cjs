const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  test(`home ${lang}: headline, one primary action, demo destination`, async ({ page }) => {
    await page.goto(base);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.hero .btn-primary')).toHaveCount(1);
    const primary = page.locator('.hero .btn-primary');
    await expect(primary).toHaveAttribute('href', '#demo');
    await primary.click();
    await expect(page).toHaveURL(/#demo$/);
    await expect(page.locator('#demo-stage')).toBeInViewport();
    const request = page.locator('.hero .btn-secondary');
    await expect(request).toHaveAttribute('href', lang === 'en' ? 'https://www.labbily.com/request?lang=en' : 'https://www.labbily.com/request');
  });

  test(`home ${lang}: reduced motion keeps a complete static demo`, async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto('/' + base);
    await page.locator('#demo').scrollIntoViewIfNeeded();
    await page.waitForTimeout(3500);
    await expect(page.locator('[data-demo]')).toHaveAttribute('data-step', '4');
    const anim = await page.locator('.messages .msg--out').evaluate(e => getComputedStyle(e).animationName);
    expect(anim).toBe('none');
    await ctx.close();
  });

  test(`home ${lang}: axe has no violations`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(base);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(r.violations.map(v => `${v.id} ${v.nodes.length}`)).toEqual([]);
  });

  test(`home ${lang}: language switch opens the matching page`, async ({ page }) => {
    await page.goto(base);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('.site-header [data-lang-switch]').click();
    await expect(page).toHaveURL(lang === 'en' ? /4173\/$/ : /\/en\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', lang === 'en' ? 'ar' : 'en');
  });
}
