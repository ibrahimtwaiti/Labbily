// Reflow and localisation matrix. 720px equals 1440px at 200% zoom; 320px is the WCAG reflow width.
const { test, expect } = require('@playwright/test');
const PAGES = ['index.html', 'features.html', 'channels.html', 'pricing.html', 'about.html'];
const WIDTHS = [320, 360, 390, 720, 768, 1440];

// Elements allowed to clip by design (single-line previews with ellipsis). R3: names in the conversation list and thread
// head are single-line with an ellipsis in the workspace itself (labbily/static/workspace-controls.css), so they are too.
const ALLOWED = '.inbox-row__text, .pw-row__text, .pw-row__name, .pw-thread__who b, .visually-hidden, .skip';

async function layoutProblems(page) {
  return page.evaluate(allowed => {
    const out = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls horizontally: ${document.documentElement.scrollWidth} > ${vw}`);
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest(allowed) || el.closest('svg')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (r.right > vw + 1 || r.left < -1) out.push(`outside viewport: ${el.tagName}.${el.className} [${Math.round(r.left)}, ${Math.round(r.right)}]`);
      if (cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1 && el.children.length === 0) out.push(`clipped text: ${el.tagName}.${el.className}`);
    }
    return out.slice(0, 8);
  }, ALLOWED);
}

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  for (const file of PAGES) {
    test(`reflow ${lang} ${file}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(base + file);
        await page.evaluate(() => document.fonts.ready);
        expect(await layoutProblems(page), `${lang} ${file} @${width}`).toEqual([]);
      }
    });

    test(`language switch keeps the page: ${lang} ${file}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(base + file);
      await page.locator('.site-header [data-lang-switch]').click();
      const expectFile = file === 'index.html' ? '' : file;
      await expect(page).toHaveURL(new RegExp((lang === 'en' ? '4173/' : '4173/en/') + expectFile.replace('.', '\\.') + '$'));
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'en' ? 'rtl' : 'ltr');
    });
  }

  test(`long text and mixed digits do not break layout: ${lang}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const file of ['index.html', 'features.html', 'channels.html']) {
        await page.goto(base + file);
        await page.evaluate(lang => {
          const long = lang === 'ar'
            ? 'مؤسسةالخدماتاللوجستيةالمتكاملةللتجارةالإلكترونية رقم الطلب 2026-000123456 الساعة 10:42 م (+966 55 000 0000)'
            : 'InternationalLogisticsAndEcommerceServicesCompany order 2026-000123456 at 10:42 pm (+966 55 000 0000)';
          for (const sel of ['h1', '.scene__name', '.thread-head__name', '.inbox-row__name', '.pw-row__name', '.pw-thread__who b', '.channel__name', '.agent__name', '.msg--in', '.chip'])
            document.querySelectorAll(sel).forEach(el => { if (!el.children.length) el.textContent = long; });
        }, lang);
        expect(await layoutProblems(page), `${lang} ${file} @${width}`).toEqual([]);
      }
    }
  });
}

test('role chips stay on one line at narrow widths (regression: "Supervisor" broke mid-word)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('en/');
    for (const chip of await page.locator('.pw-role').all()) {
      const { h, lh } = await chip.evaluate(e => ({ h: e.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(e).lineHeight) || 18 }));
      expect(h, `${await chip.textContent()} @${width}`).toBeLessThan(lh * 2);
    }
  }
});
