const {test, expect} = require('./fixture.cjs');
// R12.1 desktop navigation. Root causes found by measurement on the R12 rail: the 1px rail rule sat inside the 48px
// width, so 36px items overflowed a 35px content box and the profile button sat on a second axis; the active
// indicator was placed outside the navigation's horizontal clip box and never showed; item spacing differed per group
// (1, 4 and 0px); the More icon was 19px; labels were native title tooltips only (slow, never on keyboard focus).

async function login(page) {
  await page.goto('/login?lang=en');
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app**');
}

const railGeometry = page => page.evaluate(() => {
  const rail = document.querySelector('.ws-rail'), nav = document.querySelector('#workspace-nav');
  const rect = el => el.getBoundingClientRect();
  const controls = [...rail.querySelectorAll('.ws-rail-head .ws-home-link, .ws-nav-group > .ws-nav-link, .ws-nav-more > summary, .ws-nav-more[open] > .ws-nav-link, .ws-rail-tools :is(.ws-search, .theme-control, .ws-icon-button), .profile-dock summary')]
    .filter(el => rect(el).width > 0);
  const icons = [...rail.querySelectorAll('.ws-nav-link > .ui-icon, .ws-nav-more > summary > .ui-icon, .ws-rail-tools .ui-icon')].filter(el => rect(el).width > 0);
  const active = rail.querySelector('.ws-nav-link.active');
  let indicator = null;
  if (active) {
    const before = getComputedStyle(active, '::before'), r = rect(active), inset = parseFloat(before.insetInlineStart), width = parseFloat(before.width);
    const rtl = document.documentElement.dir === 'rtl';
    const start = rtl ? r.right - inset - width : r.left + inset;
    const n = rect(nav);
    indicator = {visible: before.content !== 'none' && start >= n.left - 0.01 && start + width <= n.right + 0.01, start, width, background: before.backgroundColor};
  }
  // Items of one column in DOM order: gaps between neighbours inside the same group.
  const gaps = [];
  for (const group of rail.querySelectorAll('.ws-nav-group, .ws-nav-more[open], .ws-rail-tools')) {
    const items = [...group.querySelectorAll(':scope > .ws-nav-link, :scope > summary, :scope > :is(.ws-search, .theme-control), :scope > .notification-anchor > .ws-icon-button')].filter(el => rect(el).width > 0);
    for (let i = 1; i < items.length; i++) gaps.push(Math.round((rect(items[i]).top - rect(items[i - 1]).bottom) * 10) / 10);
  }
  return {
    rail: rect(rail).width,
    centres: controls.map(el => Math.round((rect(el).left + rect(el).width / 2) * 10) / 10),
    sizes: controls.filter(el => !el.matches('.ws-home-link')).map(el => [Math.round(rect(el).width), Math.round(rect(el).height)]),
    iconSizes: [...new Set(icons.map(el => `${Math.round(rect(el).width)}x${Math.round(rect(el).height)}`))],
    iconCentres: icons.map(el => Math.round((rect(el).left + rect(el).width / 2) * 10) / 10),
    navClip: nav.scrollWidth - nav.clientWidth, navScrollbar: nav.offsetWidth - nav.clientWidth - parseFloat(getComputedStyle(nav).borderInlineStartWidth || 0) * 2,
    gaps: [...new Set(gaps)], indicator,
    titles: [...rail.querySelectorAll('[title]')].filter(el => el.checkVisibility()).length,
    logo: rect([...rail.querySelectorAll('.ws-rail-head .ws-home-link img')].find(el => el.checkVisibility()) || rail.querySelector('.ws-rail-head .ws-home-link')),
    headBottom: rect(rail.querySelector('.ws-rail-head')).bottom,
    symbols: [...rail.querySelectorAll('.ws-rail-head img.brand-symbol')].filter(el => el.checkVisibility()).map(el => el.getAttribute('src')),
  };
});

for (const lang of ['en', 'ar']) for (const theme of ['light', 'dark']) {
  test(`desktop rail: one icon axis, one item size, visible active indicator (${lang}, ${theme})`, async ({page}, info) => {
    test.skip(info.project.name !== 'chromium-desktop', 'desktop fine-pointer geometry');
    await login(page);
    await page.emulateMedia({colorScheme: theme});
    for (const [width, height] of [[1440, 900], [1280, 640], [1920, 1080]]) {
      await page.setViewportSize({width, height});
      for (const route of ['/app/inbox', '/app/settings?section=organization']) {
        await page.goto(`${route}${route.includes('?') ? '&' : '?'}lang=${lang}`);
        await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
        await expect(page.locator('.ws-rail .ws-nav-link.active')).toBeVisible();
        const g = await railGeometry(page);
        const where = `${lang} ${theme} ${width}x${height} ${route}`;
        expect(g.rail, where).toBe(44);
        // Every control (logo, links, More, search, notifications, theme, profile) sits on one vertical axis.
        expect(Math.max(...g.centres) - Math.min(...g.centres), `${where} axis ${g.centres}`).toBeLessThanOrEqual(0.5);
        expect(Math.max(...g.iconCentres) - Math.min(...g.iconCentres), where).toBeLessThanOrEqual(0.5);
        expect(new Set(g.sizes.map(s => s.join('x'))), where).toEqual(new Set(['32x32']));
        expect(g.iconSizes, where).toEqual(['18x18']);
        // Nothing is clipped sideways and no scrollbar narrows the rail.
        expect(g.navClip, where).toBe(0);
        expect(g.navScrollbar, where).toBeLessThanOrEqual(0);
        // One rhythm: the same gap between neighbouring items in every group.
        expect(g.gaps, where).toEqual([2]);
        expect(g.indicator.visible, `${where} ${JSON.stringify(g.indicator)}`).toBe(true);
        // The logo is a mark of the icon scale, not wider than an item.
        expect(g.logo.width, where).toBeLessThanOrEqual(32);
        expect(g.logo.height, where).toBeLessThanOrEqual(24);
        // One mark, in the ink of the theme (the dark-ink symbol vanished on the dark rail).
        expect(g.symbols, where).toEqual([theme === 'dark' ? '/static/labbily/logos/symbol-on-dark.svg' : '/static/labbily/logos/symbol.svg']);
        // Labels come from the accessible tooltip, not a second native title tooltip.
        expect(g.titles, where).toBe(0);
        if (route.includes('settings')) {
          // The rail head and the settings menu head end on the same line.
          const side = await page.locator('.cx-side-head').boundingBox();
          expect(Math.abs(side.y + side.height - g.headBottom), where).toBeLessThanOrEqual(0.5);
        }
      }
    }
  });
}

test('rail tooltips show on hover and keyboard focus, beside the rail, and close with Escape (en, ar)', async ({page}, info) => {
  test.skip(info.project.name !== 'chromium-desktop', 'desktop fine-pointer behaviour');
  await login(page);
  await page.setViewportSize({width: 1440, height: 900});
  for (const lang of ['en', 'ar']) {
    await page.goto(`/app/inbox?lang=${lang}`);
    const link = page.locator('.ws-rail .ws-nav-link[data-nav=contacts]');
    const name = await link.getAttribute('aria-label');
    const tip = page.locator('.ws-tip[role=tooltip]');
    await link.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(name);
    const [l, t, rail] = await Promise.all([link.boundingBox(), tip.boundingBox(), page.locator('.ws-rail').boundingBox()]);
    // Beside the rail on the reading-end side, centred on the item.
    if (lang === 'en') expect(t.x).toBeGreaterThanOrEqual(rail.x + rail.width);
    else expect(t.x + t.width).toBeLessThanOrEqual(rail.x);
    expect(Math.abs((t.y + t.height / 2) - (l.y + l.height / 2))).toBeLessThanOrEqual(1);
    // Hoverable (WCAG 1.4.13): moving onto the tooltip keeps it.
    await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, {steps: 4});
    await expect(tip).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
    // Keyboard focus shows it too, and it follows focus.
    await page.mouse.move(700, 450);
    await link.focus();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(name);
    await page.keyboard.press('Tab');
    await expect(tip).not.toHaveText(name);
    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
    // An open menu is not covered: hovering the summary that opened it shows no tooltip.
    const profile = page.locator('.ws-rail .profile-dock summary');
    await profile.click();
    await expect(page.locator('.ws-rail .profile-dock details')).toHaveAttribute('open', '');
    await page.mouse.move(700, 450);
    await profile.hover();
    await expect(tip).toBeHidden();
    await page.keyboard.press('Escape');
  }
});
