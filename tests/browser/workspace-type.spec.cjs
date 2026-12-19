// P10.2–3: the workspace uses the compact type and density system, and it stays separate from the
// marketing site. Families, the type scale, control heights and the density tokens are checked on a
// real signed-in screen; font downloads prove each surface fetches only its own files.
const {test, expect} = require('./fixture.cjs');

const SCALE = [11, 12, 13, 14, 16, 18, 20];  // R12.1 workspace scale (--fs-2xs … --fs-3xl); 0 is the hidden-text idiom, not a size

async function signIn(page, language) {
  await page.goto('/app/contacts?lang=' + language);
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form [type=submit]').click();
  await page.waitForURL(url => !url.pathname.startsWith('/login'));
  await expect(page.locator('#main .page-heading h1')).toBeVisible();
}

for (const language of ['ar', 'en']) {
  test('workspace typography and density in ' + language, async ({page}, info) => {
    const fonts = new Set();
    page.on('response', response => { if (response.ok() && response.url().endsWith('.woff2')) fonts.add(response.url()); });
    await page.emulateMedia({reducedMotion: 'reduce'});
    await signIn(page, language);
    await page.evaluate(() => document.fonts.ready);
    const title = page.locator('#main .page-heading h1');
    // UX reset rollout (owner-approved D3/F05): Tajawal for Arabic and Inter for Latin across the workspace.
    await expect(title).toHaveCSS('font-family', language === 'ar' ? /^"?Tajawal\b/ : /^"?Inter\b/);
    await expect(title).toHaveCSS('font-size', '18px');
    const used = [...fonts].map(url => url.split('/').pop());
    expect(used.some(name => name.startsWith(language === 'ar' ? 'Tajawal-' : 'Inter.'))).toBe(true);
    // The startup status preloads only its own language's face. Workspace content stays on Tajawal.
    expect(used.filter(name => /^IBMPlexSansArabic/.test(name))).toEqual([]);

    const measured = await page.evaluate(() => {
      const root = document.querySelector('#main');
      const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const text = [...root.querySelectorAll('*')].filter(el => visible(el) && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
      const style = getComputedStyle(document.body);
      return {
        sizes: [...new Set(text.map(el => parseFloat(getComputedStyle(el).fontSize)))],
        buttons: [...root.querySelectorAll('.page-heading button, .page-heading .button')].filter(visible).map(el => el.getBoundingClientRect().height),
        topbar: style.getPropertyValue('--topbar').trim(),
        control: style.getPropertyValue('--control-small').trim(),
        overflow: document.documentElement.scrollWidth > innerWidth + 1
      };
    });
    // Every text size on the screen comes from the scale (display numbers of 24px and above excepted).
    expect(measured.sizes.filter(size => size > 0 && size < 24 && !SCALE.includes(size))).toEqual([]);
    expect(measured.topbar).toBe('48px');
    const touch = info.project.name.includes('mobile');
    expect(measured.control).toBe(touch ? '40px' : '30px');   // R12.1: 30px compact, 32px default on desktop
    for (const height of measured.buttons) expect(height).toBeGreaterThanOrEqual(touch ? 40 : 30);
    expect(measured.overflow).toBe(false);
  });
}

test('the marketing site uses the shared Arabic face', async ({page}) => {
  const fonts = new Set();
  page.on('response', response => { if (response.ok() && response.url().endsWith('.woff2')) fonts.add(response.url()); });
  await page.goto('/?lang=ar');
  await expect(page.locator('.conversation-hero h1')).toHaveCSS('font-family', /Tajawal/);
  await page.evaluate(() => document.fonts.ready);
  expect([...fonts].filter(url => /NotoSansArabic-Variable|PlusJakartaSans-Variable/.test(url))).toEqual([]);
});
