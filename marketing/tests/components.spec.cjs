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

}

// R3: the live hero, the scroll story and the scenes are covered in motion.spec.cjs.
