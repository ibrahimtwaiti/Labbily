const {test, expect} = require('./fixture.cjs');

async function signIn(page, role, lang) {
  const provider = role === 'provider';
  await page.goto((provider ? '/provider/login' : '/login') + '?lang=' + lang);
  const form = page.locator('#login-form');
  await form.locator('[name=email]').fill(provider ? 'ui@example.test' : 'service@example.test');
  await form.locator('[name=password]').fill(provider ? 'ui-only-long-password' : 'service-test-password');
  await form.getByRole('button').click();
  await page.waitForURL(url => url.pathname === (provider ? '/provider' : '/app'));
}

async function inspectMenu(page) {
  // The URL and document direction can change before the authenticated shell mounts.
  // Wait for the bound control before deciding whether this viewport needs the drawer.
  const toggle = page.locator('#sidebar-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', /^(true|false)$/);
  // UX reset: the desktop icon rail is always open and has no toggle.
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  // P8d-R: admin pages live in the rail's "More" group.
  const more = page.locator('.ws-nav-more:not([open]) > summary');
  if (await more.count()) await more.click();
  const links = page.locator('#workspace-nav a');
  await expect(links.first()).toBeVisible();
  const items = await links.evaluateAll(nodes => nodes.map(link => ({
    name: link.getAttribute('aria-label'),
    destination: link.pathname,
    symbol: link.querySelector('svg[aria-hidden=true] use')?.getAttribute('href')?.split('#')[1],
    height: link.getBoundingClientRect().height,
  })));
  expect(items.length).toBeGreaterThan(5);
  for (const item of items) {
    expect(item.name).toBeTruthy();
    expect(item.symbol).toBeTruthy();
    if (page.viewportSize().width <= 760) expect(item.height).toBeGreaterThanOrEqual(44);
  }
  expect(new Set(items.map(item => item.destination)).size).toEqual(items.length);
  expect(new Set(items.map(item => item.symbol)).size).toEqual(items.length);
  return links;
}

for (const lang of ['ar','en']) {
  test('contact directory, customer filter and settings semantics in ' + lang, async ({page}) => {
    await signIn(page,'tenant',lang);
    await expect(page.locator('html')).toHaveAttribute('dir',lang === 'ar' ? 'rtl' : 'ltr');
    const menu = await inspectMenu(page);
    const contacts = menu.filter({has: page.locator('svg[data-icon=contacts]')});
    await contacts.click();
    const customers = page.locator('#contact-customers');
    await expect(customers).toHaveAccessibleName(lang === 'ar' ? 'العملاء الحاليون' : 'Current customers');
    await customers.click();
    await expect(customers).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('[name=stage]')).toHaveValue('customer');
    await page.locator('#contacts-board').click();
    await expect(page.locator('#contacts-board')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('.stage-board section')).toHaveCount(1);
    await customers.click();
    await expect(customers).toHaveAttribute('aria-pressed','false');
    await expect(page.locator('.stage-board section')).not.toHaveCount(1);
    const links = await inspectMenu(page);
    await links.filter({has: page.locator('svg[data-icon=settings]')}).click();
    const tiles = page.locator('.settings-tile');
    await expect(tiles).toHaveCount(25);   // P10-R R3 audit log, plan and channels; R4 lead forms and Meta catalogue; rollout R02 privacy; R11 My account
    await expect(tiles.filter({has:page.locator('[data-icon="ai-assistant"]')})).toHaveAttribute('href',/section=ai-costs/);
    const symbols = await tiles.evaluateAll(nodes => nodes.map(n => n.querySelector('.tile-icon svg')?.dataset.icon));
    expect(symbols.every(Boolean)).toBeTruthy();
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBeTruthy();
  });
  test('provider navigation groups and menu symbols in ' + lang, async ({page}) => {
    await signIn(page,'provider',lang);
    await expect(page.locator('html')).toHaveAttribute('dir',lang === 'ar' ? 'rtl' : 'ltr');
    const links = await inspectMenu(page);
    expect(await links.evaluateAll(nodes => nodes.every(n => n.pathname.startsWith('/provider/')))).toBeTruthy();
    await links.filter({has: page.locator('svg[data-icon=dashboard]')}).click();
    await expect(page.locator('#main h1')).toHaveText(lang==='ar'?'مركز إدارة المنصة':'Provider console');
    await expect(page.locator('.provider-section-card')).toHaveCount(8);
    await expect(page.locator('#main .service-kpis > div')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBeTruthy();
  });
}

async function inspectTheme(page, actionSelector) {
  return page.locator(actionSelector).first().evaluate(action => {
    const body = getComputedStyle(document.body);
    const color = key => body.getPropertyValue('--' + key).trim();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', {willReadFrequently:true});
    function luminance(value) {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const channels = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
        .map(byte => {
          const channel = byte / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    }
    function contrast(a, b) {
      const values = [luminance(a), luminance(b)].sort((a, b) => b - a);
      return (values[0] + 0.05) / (values[1] + 0.05);
    }
    const style = getComputedStyle(action);
    return {
      canvas: color('canvas'),
      text: Math.min(...['canvas', 'panel', 'panel-alt', 'raised'].map(surface => contrast(color('text'), color(surface)))),
      muted: Math.min(...['canvas', 'panel', 'panel-alt', 'raised'].map(surface => contrast(color('secondary'), color(surface)))),
      action: contrast(style.color, style.backgroundColor),
      focus: Math.min(...['canvas', 'panel', 'panel-alt', 'raised'].map(surface => contrast(color('focus-ring'), color(surface)))),
      featureFocus: contrast(color('focus-on-feature'), color('sidebar')),
      status: Math.min(...['success', 'warning', 'danger'].map(state => contrast(color(state + '-text'), color(state + '-surface'))))
    };
  });
}

for (const lang of ['ar', 'en']) {
  test('design system themes, direction and responsive foundations in ' + lang, async ({page, browserName}, testInfo) => {
    await page.emulateMedia({colorScheme:'light', reducedMotion:'reduce'});
    const loadedFonts = new Set();
    page.on('response', response => {
      if (response.ok() && response.url().endsWith('.woff2')) loadedFonts.add(response.url());
    });
    await page.goto('/?lang=' + lang);
    const hero = page.locator('.conversation-hero');
    await expect(hero).toBeVisible();
    const html = page.locator('html');
    await expect(html).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    const font = lang === 'ar' ? 'Tajawal' : 'Inter';
    await expect(hero.locator('h1')).toHaveCSS('font-family', new RegExp(font));
    await page.evaluate(() => document.fonts.ready);
    expect([...loadedFonts].some(url => url.includes(lang === 'ar' ? 'Tajawal-' : '/Inter.'))).toBeTruthy();

    const heroAction = '.conversation-hero .actions .button';
    const arrow = page.locator(heroAction + ' [data-icon=arrow]');
    await expect(arrow).toHaveCSS('transform', lang === 'ar' ? 'none' : 'matrix(-1, 0, 0, 1, 0, 0)');
    await expect(hero).toHaveCSS('animation-name', 'none');
    expect(await hero.evaluate(el => getComputedStyle(el, '::after').animationName)).toBe('none');
    await expect(page.locator(heroAction)).toHaveCSS('transition-duration', '0s');
    const showcaseTab = hero.locator('.showcase-tab').first();
    await page.keyboard.press('Tab');
    await showcaseTab.focus();
    await expect(showcaseTab).toHaveCSS('outline-width', '3px');

    async function compareThemes(selector) {
      const light = await inspectTheme(page, selector);
      const toggle = page.locator('.theme-control').first();
      await expect(toggle.locator('[data-icon=moon]')).toBeVisible();
      await toggle.click();
      await expect(html).toHaveAttribute('data-theme', 'dark');
      await expect(toggle.locator('[data-icon=sun]')).toBeVisible();
      const dark = await inspectTheme(page, selector);
      for (const theme of [light, dark]) {
        for (const value of [theme.text, theme.muted, theme.action, theme.status]) expect(value).toBeGreaterThanOrEqual(4.5);
        for (const value of [theme.focus, theme.featureFocus]) expect(value).toBeGreaterThanOrEqual(3);
      }
      expect(light.canvas).not.toBe(dark.canvas);
      await toggle.click();
      return light.canvas;
    }

    async function sweep() {
      for (const width of [360, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({width, height:900});
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), width + 'px').toBeLessThanOrEqual(1);
        const icon = page.locator('.theme-control [data-icon=moon]').first();
        await expect(icon).toBeVisible();
        await expect.poll(() => icon.evaluate(el => el.getBBox().width)).toBeGreaterThan(0);
      }
    }

    const marketingCanvas = await compareThemes(heroAction);
    await sweep();
    if (browserName === 'chromium') {
      await page.setViewportSize({width:lang === 'ar' ? 390 : 1440, height:900});
      await testInfo.attach('marketing-' + lang, {body:await page.screenshot(), contentType:'image/png'});
    }
    await page.route('**/api/brand.css', async route => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        body: (await response.text()) + ':root { --brand: #ffffff; --accent: #0b0f14; }'
      });
    });
    await page.reload();
    await expect(hero).toBeVisible();
    expect((await inspectTheme(page, heroAction)).action).toBeGreaterThanOrEqual(4.5);
    await page.unroute('**/api/brand.css');

    await signIn(page, 'tenant', lang);
    await page.goto('/app/contacts?lang=' + lang);
    await expect(page.locator('#contact-customers')).toBeVisible();
    const workspaceAction = '#main .page-heading .button:not(.light,.outline), #main .page-heading button:not(.light,.outline)';
    const workspaceCanvas = await compareThemes(workspaceAction);
    expect(workspaceCanvas).not.toBe(marketingCanvas);
    await sweep();
    await page.locator('#add-contact').click();
    const dialog = page.locator('dialog[open]');
    const number = dialog.locator('input[type=tel]');
    await number.fill('+966500000001');
    await expect(number).toHaveCSS('direction', 'ltr');
    await expect(number).toHaveValue('+966500000001');
    await expect(dialog).toHaveCSS('animation-name', 'none');
    await page.keyboard.press('Escape');

    await page.route('**/*.woff2', route => route.abort());
    await page.goto('/?lang=' + lang);
    await expect(hero.locator('h1')).toBeVisible();
    expect(await hero.locator('h1').evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(0);
  });
}
