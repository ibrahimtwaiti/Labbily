const {test, expect} = require('./fixture.cjs');
// R12 N: the phone drawer is an expanded navigation (full-width rows, icon then full label), the desktop and tablet
// shell is an intentional icon rail. Root cause of the owner's screenshot: the pilot icon-rail sizing (a 40/44px
// centred box per link) also applied inside the opened phone drawer, so labels were cut to a few letters.

async function signIn(page, lang, path = '/app/settings?section=organization') {
  await page.goto('/login?lang=' + lang);
  await page.locator('[name=email]').fill('controls@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app**');
  await page.goto(path + (path.includes('?') ? '&' : '?') + 'lang=' + lang);
  await page.locator('#workspace-nav a').first().waitFor({state: 'attached'});
}

// Geometry of the navigation as the user sees it: rows, labels, icons, active marker, scrollers.
const drawerGeometry = page => page.evaluate(() => {
  const rail = document.querySelector('.ws-rail'), body = document.querySelector('#workspace-nav');
  const box = el => el.getBoundingClientRect();
  const r = box(rail);
  const links = [...rail.querySelectorAll('#workspace-nav .ws-nav-link')].filter(a => a.offsetParent);
  const rows = links.map(a => {
    const text = a.querySelector('.ws-nav-text'), icon = a.querySelector('.ui-icon'), t = text && box(text), i = icon && box(icon), b = box(a);
    return {label: text?.textContent.trim(), width: b.width, height: b.height, textShown: !!t && t.width > 0,
      clipped: !!text && text.scrollWidth > text.clientWidth + 1, overlap: !!(t && i) && !(t.right <= i.left + 1 || t.left >= i.right - 1),
      iconAtStart: !!(t && i) && (document.dir === 'rtl' ? i.left > t.left : i.left < t.left)};
  });
  const active = rail.querySelector('.ws-nav-link.active');
  const scrollers = [...rail.querySelectorAll('*')].filter(el => {const s = getComputedStyle(el); return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1});
  const foot = rail.querySelector('.profile-dock summary');
  return {rail: {w: r.width, left: r.left, right: r.right}, bodyWidth: box(body).width, rows, activeWidth: active ? box(active).width : 0,
    scrollers: scrollers.length, footVisible: !!foot && box(foot).bottom <= innerHeight + 1 && box(foot).height > 0,
    overflow: document.documentElement.scrollWidth > innerWidth + 1};
});

for (const lang of ['ar', 'en']) {
  test(`phone drawer rows show full labels at 320–430 (${lang})`, async ({page, baseURL}) => {
    await page.setViewportSize({width: 390, height: 844});
    await signIn(page, lang);
    for (const [width, height] of [[320, 640], [360, 640], [390, 844], [430, 932]]) {
      await page.setViewportSize({width, height});
      await page.locator('#sidebar-toggle').click();
      await expect(page.locator('.app-layout')).toHaveClass(/drawer-open/);
      const g = await drawerGeometry(page);
      expect(g.rows.length).toBeGreaterThan(4);
      for (const row of g.rows) {
        // A row spans the drawer body, shows its whole label beside the icon at the reading start, and is a touch target.
        expect(row.width, `${row.label} at ${width}`).toBeGreaterThanOrEqual(g.bodyWidth - 2);
        expect(row.height).toBeGreaterThanOrEqual(44);
        expect(row.textShown && !row.clipped && !row.overlap && row.iconAtStart, `${row.label} at ${width}: ${JSON.stringify(row)}`).toBe(true);
      }
      expect(g.activeWidth).toBeGreaterThanOrEqual(g.bodyWidth - 2);
      expect(g.rail.w, `drawer width at ${width}`).toBeLessThanOrEqual(Math.min(360, width - 16) + 1);
      expect(g.rail.w).toBeGreaterThanOrEqual(Math.min(280, width - 40));
      expect(g.scrollers).toBeLessThanOrEqual(1);
      expect(g.footVisible).toBe(true);
      expect(g.overflow).toBe(false);
      expect(await page.evaluate(() => document.documentElement.classList.contains('ws-nav-locked'))).toBe(true);
      // Escape closes and returns focus to the menu button.
      await page.keyboard.press('Escape');
      await expect(page.locator('.app-layout')).not.toHaveClass(/drawer-open/);
      await expect(page.locator('#sidebar-toggle')).toBeFocused();
    }
    // A route click inside the drawer navigates and closes it.
    await page.locator('#sidebar-toggle').click();
    await page.locator('#workspace-nav a[href^="/app/tasks"]').first().click();
    await page.waitForURL('**/app/tasks**');
    await expect(page.locator('.app-layout')).not.toHaveClass(/drawer-open/);
  });
}

test('desktop and tablet keep an icon rail with names; resizing reconciles the drawer', async ({page, baseURL}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await signIn(page, 'ar');
  for (const [width, height] of [[768, 1024], [820, 1180], [1024, 768], [1280, 800], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({width, height});
    const g = await page.evaluate(() => {
      const rail = document.querySelector('.ws-rail').getBoundingClientRect();
      const links = [...document.querySelectorAll('#workspace-nav .ws-nav-link')].filter(a => a.offsetParent);
      const named = links.every(a => (a.getAttribute('aria-label') || a.title || a.textContent).trim().length > 1);
      const centred = links.every(a => {const b = a.getBoundingClientRect(); return Math.abs((b.left + b.right) / 2 - (rail.left + rail.right) / 2) <= 2});
      const content = document.querySelector('.cx-content, .app-main').getBoundingClientRect();
      return {w: rail.width, named, centred, links: links.length, overlap: document.dir === 'rtl' ? content.right > rail.left + 1 : content.left < rail.right - 1,
        overflow: document.documentElement.scrollWidth > innerWidth + 1};
    });
    expect(g.w, `rail at ${width}`).toBeGreaterThanOrEqual(44);
    expect(g.w).toBeLessThanOrEqual(56);
    expect(g.links).toBeGreaterThan(4);
    expect(g.named && g.centred && !g.overlap && !g.overflow, `${width}: ${JSON.stringify(g)}`).toBe(true);
  }
  // Open the phone drawer, then widen: no stale drawer, scrim or scroll lock remains.
  await page.setViewportSize({width: 390, height: 844});
  await page.locator('#sidebar-toggle').click();
  await expect(page.locator('.app-layout')).toHaveClass(/drawer-open/);
  await page.setViewportSize({width: 1280, height: 800});
  await expect(page.locator('.app-layout')).not.toHaveClass(/drawer-open/);
  await expect(page.locator('.ws-scrim')).toBeHidden();
  expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).not.toBe('hidden');
  expect(await page.evaluate(() => document.documentElement.classList.contains('ws-nav-locked'))).toBe(false);
});
