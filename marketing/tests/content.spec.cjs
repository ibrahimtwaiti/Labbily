// Content guard: the site must not publish claims withheld in P14.02 (C13–C16).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const pages = ['', 'en/'].flatMap(p => fs.readdirSync(path.join(root, p || '.')).filter(f => f.endsWith('.html')).map(f => p + f));
const text = f => fs.readFileSync(path.join(root, f), 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');

const banned = [
  /\$\s?\d|\d\s?(?:SAR|USD|ر\.س|ريال)|ريال|per month|شهريًا|\/mo\b/i, // prices
  /free trial|تجربة مجانية|sign up free|سجّل مجانًا/i,                     // trial or self sign-up
  /testimonial|شهادات العملاء|trusted by|يثق بنا|عملاؤنا/i,                   // social proof
  /\d+\s?%|\d+x\b|\d+k\+/i,                                                // statistics
  /chatbot|روبوت|ChatGPT|\bGPT\b/i,                                         // AI agents are shown as P13 built them (OC2-C04), never as a chatbot
];

for (const f of pages) {
  test(`content guard: ${f}`, () => {
    const t = text(f);
    for (const re of banned) expect(t, `${f} matches ${re}`).not.toMatch(re);
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    // every product window, in a figure or the module tour, carries the simulation label
    const blocks = [...(html.match(/<figure[\s\S]*?<\/figure>/g) || []), ...(html.match(/<div class="tour" data-tour>[\s\S]*?class="frame__caption"/g) || [])];
    for (const b of blocks) if (/class="pw"/.test(b)) expect(b, `${f}: product scene without the simulation label`).toContain('class="frame__caption"');
    const windows = (html.match(/<div class="pw"/g) || []).length;
    const inBlocks = blocks.reduce((n, b) => n + (b.match(/<div class="pw"/g) || []).length, 0);
    expect(inBlocks, `${f}: a product window outside a labelled scene`).toBe(windows);
  });
}

test('features: in-page links resolve in both languages', async ({ page }) => {
  for (const base of ['', 'en/']) {
    await page.goto(base + 'features.html');
    const ids = await page.locator('.page-head__nav a').evaluateAll(as => as.map(a => a.getAttribute('href')));
    expect(ids.length).toBe(8);
    for (const id of ids) await expect(page.locator(id)).toHaveCount(1);
    await expect(page.locator('.site-nav a[aria-current="page"]')).toHaveAttribute('href', 'features.html');
  }
});

for (const base of ['', 'en/']) {
  test(`features ${base || 'ar'}: each area shows its product screen with a text alternative`, async ({ page }) => {
    await page.goto(base + 'features.html');
    for (const id of ['inbox', 'assignment', 'lifecycle', 'reports', 'automation']) {
      const fig = page.locator(`#${id} figure.fx__stage`);
      await expect(fig).toHaveCount(1);
      // OC2-C03: automation is the workflow canvas; the other areas show the product window
      if (id === 'automation') await expect(fig.locator('.wf-n')).toHaveCount(10);
      else await expect(fig.locator('.pw')).toHaveAttribute('aria-hidden', 'true');
      expect((await fig.locator('.visually-hidden').textContent()).length, id).toBeGreaterThan(40);
      await expect(fig.locator('.frame__caption')).toBeVisible();
    }
    // widget wording stays within C22: hand-offs, never sends or sales
    await expect(page.locator('#widget')).toContainText(base ? 'hand-offs' : 'تحويلات');
    await page.locator('#widget a[href="channels.html"]').click();
    await expect(page).toHaveURL(/channels\.html$/);
  });
}
