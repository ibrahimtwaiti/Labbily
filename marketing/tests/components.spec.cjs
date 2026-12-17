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
    await expect(page.locator('#demo-stage .pw-thread__head .pw-pill:visible')).toHaveText(lang === 'ar' ? 'جديدة' : 'New');
    await expect(page.locator('#demo-stage .pw-thread__head .pw-owner:not(.pw-owner--none)')).toBeHidden();
    await expect(page.locator('#demo-stage .pw-bubble--out')).toBeHidden();
    const next = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    await page.keyboard.press(next);
    await expect(demo).toHaveAttribute('data-step', '2');
    await expect(page.locator('#demo-tab-2')).toBeFocused();
    await expect(page.locator('#demo-stage')).toHaveAttribute('aria-labelledby', 'demo-tab-2');
    // Assignment happens on arrival; the status stays new until the agent acts (labbily/service.py).
    await expect(page.locator('#demo-stage .pw-thread__head .pw-pill:visible')).toHaveText(lang === 'ar' ? 'جديدة' : 'New');
    await expect(page.locator('#demo-stage .pw-thread__head .pw-owner:not(.pw-owner--none)')).toBeVisible();
    await page.keyboard.press('End');
    await expect(demo).toHaveAttribute('data-step', '4');
    await expect(page.locator('#demo-stage .pw-bubble--out')).toBeVisible();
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
  await expect(page.locator('#demo-stage .pw-bubble--out')).toBeVisible();
  await expect(page.locator('.site-nav a').first()).toBeVisible();
  await ctx.close();
});

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  test(`tour ${lang}: module tabs switch the product window by click and keyboard`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base);
    const tabs = page.locator('[data-tour] [role=tab]');
    await expect(tabs).toHaveCount(5);
    await expect(page.locator('#tour-panel-inbox')).toBeVisible();
    await expect(page.locator('#tour-panel-reports')).toBeHidden();
    await page.locator('#tour-tab-reports').click();
    await expect(page.locator('#tour-tab-reports')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#tour-panel-reports')).toBeVisible();
    await expect(page.locator('#tour-panel-inbox')).toBeHidden();
    // roving tabindex: only the selected tab is in the tab order
    await expect(page.locator('[data-tour] [role=tab][tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press(lang === 'ar' ? 'ArrowLeft' : 'ArrowRight');
    await expect(page.locator('#tour-tab-automation')).toBeFocused();
    await expect(page.locator('#tour-panel-automation')).toBeVisible();
    await page.keyboard.press('Home');
    await expect(page.locator('#tour-tab-inbox')).toBeFocused();
    await expect(page.locator('#tour-panel-inbox')).toBeVisible();
    // every panel names what it shows for assistive tech; the window itself is decorative
    for (const id of ['inbox', 'assign', 'customers', 'reports', 'automation'])
      expect((await page.locator(`#tour-panel-${id} .visually-hidden`).textContent()).length).toBeGreaterThan(40);
    await expect(page.locator('#tour-panel-inbox .pw')).toHaveAttribute('aria-hidden', 'true');
  });

  test(`hero ${lang}: assignment card ends visible, at once under reduced motion`, async ({ browser }) => {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const ctx = await browser.newContext({ reducedMotion, viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto('/' + base);
      const float = page.locator('[data-hero-float]');
      if (reducedMotion === 'reduce') expect(await float.evaluate(e => getComputedStyle(e).opacity)).toBe('1');
      await expect.poll(() => float.evaluate(e => getComputedStyle(e).opacity), { timeout: 4000 }).toBe('1');
      await expect(float).toBeInViewport();
      await ctx.close();
    }
  });
}

test('no JS: tour tabs are hidden and the inbox window still shows', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('[data-tour] [role=tablist]')).toBeHidden();
  await expect(page.locator('#tour-panel-inbox .pw')).toBeVisible();
  await expect(page.locator('[data-hero-float]')).toBeVisible();
  await ctx.close();
});

test('journey: each step shows only its own owner state (regression: "Unassigned" stayed visible after assignment)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/en/');
  const stage = page.locator('#demo-stage');
  const unassigned = stage.locator('.pw-owner--none:visible');
  for (const [step, expected] of [[1, 2], [2, 0], [3, 0], [4, 0]]) {
    await page.locator(`#demo-tab-${step}`).click();
    await expect(page.locator('[data-demo]')).toHaveAttribute('data-step', String(step));
    await expect(unassigned, `step ${step}`).toHaveCount(expected); // thread head and list row
  }
});

test('hero: the assignment card never paints before its rise (regression: it flashed until the deferred script ran)', async ({ browser }) => {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const ctx = await browser.newContext({ reducedMotion, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    let release;
    const held = new Promise(r => { release = r; });
    await page.route('**/js/site.js', async route => { await held; await route.continue(); });
    await page.goto('/', { waitUntil: 'commit' });
    const float = page.locator('[data-hero-float]');
    await float.waitFor({ state: 'attached' });
    // site.js is still held: the card must already be hidden, or fully shown when motion is reduced
    expect(await float.evaluate(e => getComputedStyle(e).opacity)).toBe(reducedMotion === 'reduce' ? '1' : '0');
    release();
    await expect.poll(() => float.evaluate(e => getComputedStyle(e).opacity), { timeout: 4000 }).toBe('1');
    await ctx.close();
  }
});
