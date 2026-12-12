const {test, expect} = require('./fixture.cjs');
// R12.3: floating layers. Root cause measured before the fix: workspace menus built on <details> were placed by CSS
// inside their pane. The inbox list pane is 248-264px wide and its stacking context sits below the navigation rail, so
// the quick filters menu (wider than the pane, anchored to the end of a 32px button) slid under the rail at 1280-1440px
// in both directions: elementFromPoint at two of its corners returned the rail's .ws-nav-link. The shared layer in
// ui-components.js promotes open panels to the top layer and places them (flip, shift, clamp, rail-aware).

async function login(page, lang) {
  await page.goto('/login?lang=' + lang);
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app**');
}

// The panel at rest: wait for its opening animation, then measure it against the viewport, the rail and hit tests.
async function geometry(locator, {anchor} = {}) {
  // Settled: promoted to the floating layer (or a phone sheet / V3 popover, which the CSS places itself).
  await expect.poll(() => locator.evaluate(el => el.classList.contains('ws-floating') || el.classList.contains('v3-pop') || getComputedStyle(el).position === 'fixed')).toBe(true);
  // Only animations of rendered elements: Firefox keeps a pending CSS animation at frame 0 on content of a closed
  // nested <details>, which never paints and never finishes.
  await locator.evaluate(el => Promise.all(el.getAnimations({subtree: true}).filter(a => a.effect?.target?.checkVisibility?.() !== false).map(a => a.finished.catch(() => {}))));
  return locator.evaluate((el, anchorSelector) => {
    const box = el.getBoundingClientRect(), rail = document.querySelector('.app-layout .ws-rail');
    const railBox = rail && rail.getBoundingClientRect();
    // Hit points sit inside the rounded corners (radius + 2px), where the panel really paints.
    const inset = Math.max(3, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0) + 2, points = [[box.left + inset, box.top + inset], [box.right - inset, box.top + inset], [box.left + inset, box.bottom - inset],
      [box.right - inset, box.bottom - inset], [box.left + box.width / 2, box.top + box.height / 2]];
    const covered = points.map(([x, y]) => document.elementFromPoint(x, y)).filter(hit => !el.contains(hit)).map(hit => (hit?.className || hit?.tagName || 'none').toString().slice(0, 40));
    const a = anchorSelector && document.querySelector(anchorSelector)?.getBoundingClientRect();
    const railVisible = railBox && railBox.width > 0 && railBox.width < innerWidth / 3 && getComputedStyle(rail).visibility !== 'hidden';
    const overRail = !!(railVisible && !rail.contains(el) && !rail.contains(document.querySelector(anchorSelector)) && box.right > railBox.left + .5 && box.left < railBox.right - .5);
    // Text that does not fit is cut: any descendant whose content is wider or taller than its box.
    const cut = [...el.querySelectorAll('b, small, span, h3, button')].filter(n => n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).overflowX === 'hidden').length;
    return {box: {left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height},
      inViewport: box.left >= -.5 && box.top >= -.5 && box.right <= innerWidth + .5 && box.bottom <= innerHeight + .5,
      covered, overRail, cut, pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      gapToAnchor: a ? Math.min(Math.abs(box.top - a.bottom), Math.abs(a.top - box.bottom), Math.abs(box.left - a.right), Math.abs(a.left - box.right)) : 0};
  }, anchor || null);
}

function expectVisible(g, label) {
  expect(g.inViewport, label + ' inside the viewport').toBe(true);
  expect(g.covered, label + ' not covered ' + JSON.stringify(g.box)).toEqual([]);
  expect(g.overRail, label + ' clear of the rail').toBe(false);
  expect(g.pageOverflow, label + ' no horizontal page overflow').toBe(false);
  expect(g.cut, label + ' no cut text').toBe(0);
}

const sizes = [['desktop', 1440, 900], ['laptop', 1280, 800], ['tablet', 820, 1180], ['mobile', 390, 844]];
for (const [device, width, height] of sizes) for (const lang of ['ar', 'en']) {
  const theme = lang === 'ar' ? 'light' : 'dark';
  const open = async page => {
    await page.setViewportSize({width, height});
    await page.emulateMedia({colorScheme: theme});
    await login(page, lang);
    await page.goto(`/app/inbox?lang=${lang}`);
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
  };
  test(`inbox quick filters stay fully visible and compact (${device} ${width}, ${lang}, ${theme})`, async ({page}) => {
    await open(page);
    const quick = page.locator('.inbox-quick');
    await quick.locator('summary').click();
    const menu = quick.locator('.drop-menu');
    await expect(menu).toBeVisible();
    const g = await geometry(menu, {anchor: '.inbox-quick > summary'});
    expectVisible(g, 'quick filters');
    // Compact design: 260-280px wide (never wider than the space beside the rail), and still attached to its button.
    expect(g.box.width).toBeGreaterThanOrEqual(Math.min(260, width - 16));
    expect(g.box.width).toBeLessThanOrEqual(280);
    expect(g.gapToAnchor).toBeLessThanOrEqual(8);
    const type = await menu.evaluate(el => ({heading: getComputedStyle(el.querySelector('h3')).fontSize, label: getComputedStyle(el.querySelector('b')).fontSize,
      description: getComputedStyle(el.querySelector('small')).fontSize, padding: getComputedStyle(el).paddingTop,
      rows: [...el.querySelectorAll('[data-quick]')].map(row => Math.round(row.getBoundingClientRect().height))}));
    expect(type).toMatchObject({heading: '13px', label: '13px', description: '12px', padding: '10px'});
    for (const row of type.rows) expect(row).toBeGreaterThanOrEqual(36);
    // Filters still work: a switch toggles, the menu stays open, Escape closes and returns focus to the button.
    const first = menu.locator('[data-quick]').first();
    await first.click();
    await expect(first).toHaveAttribute('aria-checked', 'true');
    await expect(menu).toBeVisible();
    await first.click();
    await expect(first).toHaveAttribute('aria-checked', 'false');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(quick.locator('summary')).toBeFocused();
  });
  // A separate test: in Linux WebKit the first click after the switch toggles and Escape is sometimes dropped by the engine
  // (pointer and mouse events arrive, no click; reproduced at the same rate before R12.3, see QUALITY-AUDIT).
  test(`inbox view and account menus stay fully visible (${device} ${width}, ${lang}, ${theme})`, async ({page}) => {
    await open(page);
    // The view menu at the start of the inbox bar.
    const view = page.locator('#view-drop');
    await view.locator('summary').click();
    expectVisible(await geometry(view.locator('.drop-menu'), {anchor: '#view-drop > summary'}), 'view menu');
    await view.locator('summary').click();
    await expect(view.locator('.drop-menu')).toBeHidden();
    // The account menu beside the rail (desktop) or inside the navigation drawer (phone).
    if (await page.locator('#sidebar-toggle').isVisible()) await page.locator('#sidebar-toggle').click();
    await page.locator('.profile-dock summary').click();
    expectVisible(await geometry(page.locator('.profile-dock .profile-menu')), 'account menu');
  });
}

test('the quick filters menu follows its button on resize and scroll', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await login(page, 'en');
  await page.goto('/app/inbox?lang=en');
  const quick = page.locator('.inbox-quick');
  await quick.locator('summary').click();
  const menu = quick.locator('.drop-menu');
  expectVisible(await geometry(menu, {anchor: '.inbox-quick > summary'}), 'before resize');
  for (const [w, h] of [[1100, 700], [900, 600], [1440, 520]]) {
    await page.setViewportSize({width: w, height: h});
    const g = await geometry(menu, {anchor: '.inbox-quick > summary'});
    expectVisible(g, `after resize to ${w}x${h}`);
    expect(g.gapToAnchor, `attached at ${w}x${h}`).toBeLessThanOrEqual(8);
  }
  // A scroll anywhere outside the panel re-places it against the moved anchor.
  await page.evaluate(() => { const bar = document.querySelector('.inbox-viewbar'); bar.style.marginTop = '40px'; document.dispatchEvent(new Event('scroll')); });
  const g = await geometry(menu, {anchor: '.inbox-quick > summary'});
  expect(g.gapToAnchor).toBeLessThanOrEqual(8);
});

test('viewport edges: a menu near the far edge flips and clamps, in both directions', async ({page}) => {
  for (const lang of ['ar', 'en']) {
    await page.setViewportSize({width: 1280, height: 640});
    if (lang === 'ar') await login(page, lang);
    await page.goto(`/app/inbox?lang=${lang}`);
    await expect(page.locator('.inbox-viewbar')).toBeVisible();
    // A details menu anchored at the bottom inline-end corner of the inbox: it must open upwards and stay inside.
    await page.evaluate(() => {
      const host = document.querySelector('.inbox-viewbar');
      const probe = document.createElement('details');
      probe.className = 'inbox-drop r123-edge';
      probe.innerHTML = '<summary>Edge</summary><div class="drop-menu"><button type="button">One</button><button type="button">Two</button><button type="button">Three</button></div>';
      probe.style.position = 'fixed'; probe.style.insetBlockEnd = '4px'; probe.style.insetInlineEnd = '4px';
      host.append(probe);
    });
    await page.locator('.r123-edge > summary').click();
    const panel = page.locator('.r123-edge .drop-menu');
    const g = await geometry(panel, {anchor: '.r123-edge > summary'});
    expectVisible(g, `edge menu ${lang}`);
    expect(await panel.getAttribute('data-side')).toBe('top');
  }
});

test('nested menus and modal dialogs: the floating layer sits above the dialog and keeps focus and Escape', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 800});
  await login(page, 'ar');
  await page.goto('/app/inbox?lang=ar');
  await expect(page.locator('.inbox-viewbar')).toBeVisible();
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.className = 'v3-dialog r123-dialog';
    dialog.innerHTML = '<p>Dialog</p><details class="inbox-drop r123-outer"><summary>Outer</summary><div class="drop-menu"><button type="button">A</button>'
      + '<details class="inbox-drop r123-inner"><summary>Inner</summary><div class="drop-menu"><button type="button">B</button></div></details></div></details>';
    document.querySelector('.app-layout').append(dialog);
    dialog.showModal();
  });
  await page.locator('.r123-outer > summary').click();
  expectVisible(await geometry(page.locator('.r123-outer > .drop-menu'), {anchor: '.r123-outer > summary'}), 'outer menu in dialog');
  await page.locator('.r123-inner > summary').click();
  expectVisible(await geometry(page.locator('.r123-inner > .drop-menu'), {anchor: '.r123-inner > summary'}), 'nested menu');
  // Interaction still reaches the nested item, and closing the outer menu releases both layers.
  await page.locator('.r123-inner .drop-menu button').click();
  await page.locator('.r123-outer > summary').click();
  await expect(page.locator('.r123-outer > .drop-menu')).toBeHidden();
  await expect(page.locator('.r123-inner > .drop-menu')).toBeHidden();
  await expect(page.locator('.ws-floating')).toHaveCount(0);
  await expect(page.locator('.r123-dialog')).toBeVisible();
});

test('shared select popovers keep clear of the rail', async ({page}) => {
  for (const lang of ['ar', 'en']) {
    await page.setViewportSize({width: 1280, height: 800});
    if (lang === 'ar') await login(page, lang);
    await page.goto(`/app/settings?section=organization&lang=${lang}`);
    await page.locator('#settings-panel .v3-trigger').first().click();
    const pop = page.locator('.v3-pop.v3-listbox-pop');
    await expect(pop).toBeVisible();
    expectVisible(await geometry(pop), `select ${lang}`);
    await page.keyboard.press('Escape');
    await expect(pop).toHaveCount(0);
  }
});
