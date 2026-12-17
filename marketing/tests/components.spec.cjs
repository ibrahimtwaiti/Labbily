const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const pages = () => ['', 'en/'].flatMap(p => fs.readdirSync(path.join(root, p || '.')).filter(f => f.endsWith('.html')).map(f => p + f));

test('build: committed pages match src (components rendered once)', () => {
  execFileSync('node', [path.join(root, 'build.mjs'), '--check'], { stdio: 'pipe' });
});

test('build: every page has exactly one header, nav, main and footer', () => {
  for (const f of pages()) {
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    for (const tag of ['<header class="site-header"', '<main id="main"', '<footer class="site-footer"', 'data-menu-toggle'])
      expect(html.split(tag).length - 1, `${f} ${tag}`).toBe(1);
  }
});

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';

  test(`menu ${lang}: mobile menu opens, closes on Escape and returns focus`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(base);
    const toggle = page.locator('[data-menu-toggle]');
    const menu = page.locator('[data-menu]');
    await expect(menu).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(menu).toBeVisible();
    await expect(page.locator('.site-nav a').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();
    await toggle.click();
    await page.mouse.click(200, 700);
    await expect(menu).toBeHidden();
  });

  test(`menu ${lang}: desktop shows navigation without toggle`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base);
    await expect(page.locator('[data-menu-toggle]')).toBeHidden();
    await expect(page.locator('.site-nav')).toBeVisible();
  });

  test(`demo ${lang}: tabs switch with click and arrow keys`, async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(base);
    const demo = page.locator('[data-demo]');
    await expect(demo).toHaveAttribute('data-step', '4'); // reduced motion: final state
    await page.locator('#demo-tab-1').click();
    await expect(demo).toHaveAttribute('data-step', '1');
    await expect(page.locator('.thread-head .chip:visible')).toHaveText(lang === 'ar' ? 'جديدة' : 'New');
    await expect(page.locator('.inbox__panel .owner')).toBeHidden();
    await expect(page.locator('.messages .msg--out')).toBeHidden();
    const next = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.press(next);
    await expect(demo).toHaveAttribute('data-step', '2');
    await expect(page.locator('#demo-tab-2')).toBeFocused();
    await expect(page.locator('#demo-stage')).toHaveAttribute('aria-labelledby', 'demo-tab-2');
    // Assignment happens on arrival; the status stays new until the agent acts (labbily/service.py).
    await expect(page.locator('.thread-head .chip:visible')).toHaveText(lang === 'ar' ? 'جديدة' : 'New');
    await expect(page.locator('.inbox__panel .owner')).toBeVisible();
    await page.keyboard.press('End');
    await expect(demo).toHaveAttribute('data-step', '4');
    await expect(page.locator('.messages .msg--out')).toBeVisible();
    await expect(page.locator('[data-demo-status]')).not.toBeEmpty();
    await expect(page.locator('[data-demo-play]')).toBeHidden(); // no autoplay control under reduced motion
  });
}

test('demo: plays one pass when seen and can be paused', async ({ page }) => {
  await page.goto('');
  const demo = page.locator('[data-demo]');
  await expect(demo).toHaveAttribute('data-step', '1');
  await page.locator('#demo').scrollIntoViewIfNeeded();
  await expect(demo).toHaveAttribute('data-step', '2', { timeout: 6000 });
  const play = page.locator('[data-demo-play]');
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
  const step = await demo.getAttribute('data-step');
  await page.waitForTimeout(3200);
  await expect(demo).toHaveAttribute('data-step', step);
});

test('no JS: demo shows the final state and nav is reachable', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('[data-demo]')).toHaveAttribute('data-step', '4');
  await expect(page.locator('.messages .msg--out')).toBeVisible();
  await expect(page.locator('.site-nav a').first()).toBeVisible();
  await ctx.close();
});
