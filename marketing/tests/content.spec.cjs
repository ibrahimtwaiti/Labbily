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
  /الذكاء الاصطناعي|\bAI\b|chatbot|روبوت/i,                                 // AI agent (C13 withheld)
];

for (const f of pages) {
  test(`content guard: ${f}`, () => {
    const t = text(f);
    for (const re of banned) expect(t, `${f} matches ${re}`).not.toMatch(re);
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    const scenes = (html.match(/class="(?:frame|scene)"/g) || []).length;
    const captions = (html.match(/class="frame__caption"/g) || []).length;
    expect(captions, `${f}: every product scene carries the simulation label`).toBeGreaterThanOrEqual(scenes);
  });
}

test('features: in-page links resolve in both languages', async ({ page }) => {
  for (const base of ['', 'en/']) {
    await page.goto(base + 'features.html');
    const ids = await page.locator('.page-head__nav a').evaluateAll(as => as.map(a => a.getAttribute('href')));
    expect(ids.length).toBe(6);
    for (const id of ids) await expect(page.locator(id)).toHaveCount(1);
    await expect(page.locator('.site-nav a[aria-current="page"]')).toHaveAttribute('href', 'features.html');
  }
});
