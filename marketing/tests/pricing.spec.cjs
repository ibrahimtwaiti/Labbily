const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const pages = ['', 'en/'].flatMap(p => fs.readdirSync(path.join(root, p || '.')).filter(f => f.endsWith('.html')).map(f => p + f));

for (const base of ['', 'en/']) {
  test(`pricing ${base || 'ar'}: price absent state and live destinations only`, async ({ page }) => {
    await page.goto(base + 'pricing.html');
    await expect(page.locator('[data-price-state="unpublished"]')).toBeVisible();
    const cta = page.locator('.quote__panel .btn-primary');
    await expect(cta).toHaveAttribute('href', base ? 'https://www.labbily.com/request?lang=en' : 'https://www.labbily.com/request');
    const steps = await page.locator('.explore__steps a').evaluateAll(as => as.map(a => a.getAttribute('href')));
    expect(steps).toEqual(['./#story', 'features.html', 'channels.html']);
    await page.locator('.explore__steps a').first().click();
    await expect(page).toHaveURL(/\/#story$/);
    await expect(page.locator('#story .story__stage')).toBeVisible();
  });
}

test('site: no forms, inputs, dead buttons or empty links', () => {
  for (const f of pages) {
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    expect(html, f).not.toMatch(/<form|<input|<textarea|<select/i);
    expect(html, f).not.toMatch(/href="(#|javascript:[^"]*)?"/i);
    for (const b of html.match(/<button[^>]*>/g) || []) expect(b, `${f}: ${b}`).toMatch(/data-menu-toggle|data-motion-toggle|data-case-to|cn-node__btn/) // OC3-C08: channel buttons show what each channel does;
  }
});
