// axe on every built page in both languages, after motion settles (reduced motion).
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const pages = ['', 'en/'].flatMap(p => fs.readdirSync(path.join(root, p || '.')).filter(f => f.endsWith('.html')).map(f => p + f));

for (const f of pages) {
  for (const width of [390, 1440]) {
    test(`axe ${f} @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(f);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(r.violations.map(v => `${v.id} [${v.impact}] ${v.nodes.length}: ${v.nodes[0].target}`)).toEqual([]);
    });
  }
}
