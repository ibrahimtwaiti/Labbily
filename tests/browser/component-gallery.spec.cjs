const {test, expect} = require('./fixture.cjs');

for (const lang of ['ar','en']) {
  test('component gallery interactions in ' + lang, async ({page}) => {
    await page.emulateMedia({colorScheme:'light'});
    await page.setViewportSize({width:390,height:844});
    await page.goto('/__test__/components?lang='+lang);
    const html=page.locator('html');
    await expect(html).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('#disabled-example')).toBeDisabled();
    await expect(page.locator('#gallery-loading [role=status]')).toBeVisible();
    await expect(page.locator('#gallery-cards .empty')).toBeVisible();
    await expect(page.locator('.message')).toHaveCount(3);
    expect(await page.locator('.message').first().evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(125);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);

    const trigger=page.locator('#open-form');
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog=page.locator('#dialog[open]');
    await expect(dialog.locator('[name=title]')).toBeFocused();
    await dialog.locator('[name=title]').fill('A');
    await dialog.locator('[type=submit]').click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(dialog.locator('[type=submit]')).toBeEnabled();
    // P10.5: closing with unsaved input asks first; discarding closes and returns focus to the opener.
    await page.keyboard.press('Escape');
    await page.locator('dialog.v3-confirm[open] button[value=ok]').click();
    await expect(page.locator('#dialog')).not.toHaveAttribute('open','');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await dialog.locator('[name=title]').fill('Demo');
    await dialog.locator('[type=submit]').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#toast')).toHaveClass('visible');

    const first=page.locator('#gallery-view-0');
    const second=page.locator('#gallery-view-1');
    await first.focus();
    await page.keyboard.press(lang==='ar'?'ArrowLeft':'ArrowRight');
    await expect(second).toBeFocused();
    await page.keyboard.press('Space');
    await expect(second).toHaveAttribute('aria-pressed','true');
    const summary=page.locator('#gallery-cards summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#menu-action')).toBeVisible();

    const expand=page.locator('.expand-sheet');
    // With html{scroll-behavior:smooth}, a focus change starts a reveal animation that WebKit keeps running through
    // Playwright's own scrolling, so the page moved under the pointer and the click landed on the table. Scroll
    // instantly here (CSSOM, allowed by the CSP) and focus first, so nothing moves between press and release.
    await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto'});
    await expand.focus();
    await expand.click();
    await expect(page.locator('.sheet-dialog[open] tbody tr')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(expand).toBeFocused();
    const search=page.locator('[name=search]');
    await search.fill('No matching record');
    await expect(page.locator('tbody tr')).toBeHidden();
    await search.clear();
    await expect(page.locator('tbody tr')).toBeVisible();
    const table=page.locator('.data-sheet');
    const light=await table.evaluate(el=>getComputedStyle(el).backgroundColor);
    await page.locator('.theme-control').click();
    await expect(html).toHaveAttribute('data-theme','dark');
    await expect.poll(()=>table.evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(light);
    const field=page.locator('[name=day]');
    // Design System V2: dark fields sit on the panel colour; disabled controls use the disabled token.
    // The tokens are resolved in the page, so a palette change keeps the rule (field = --panel, disabled = --disabled).
    const token=name=>page.evaluate(n=>{const probe=document.createElement('i');probe.style.setProperty('background-color','var('+n+')');
      document.querySelector('.app-main').append(probe);const value=getComputedStyle(probe).backgroundColor;probe.remove();return value},name);
    const [panel,disabled]=[await token('--panel'),await token('--disabled')];
    expect(panel).not.toBe(light);
    await expect(field).toHaveCSS('background-color',panel);
    await expect(page.locator('#disabled-example')).toHaveCSS('background-color',disabled);
    for (const width of [360,768,1440]) {
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  });
}

// P9-R1: alerts separate the cause (setup, connection, permission) and never show a raw code or English inside Arabic.
for (const lang of ['ar','en']) {
  test('feedback alerts are classified, translated and word-free in their art in ' + lang, async ({page}) => {
    await page.goto('/__test__/components?lang='+lang);
    const alerts=page.locator('#gallery-alerts .ui-alert');
    await expect(alerts).toHaveCount(5);
    await expect(alerts.nth(0)).toHaveAttribute('data-tone','warning');
    await expect(alerts.nth(0).locator('strong')).toHaveText(lang==='ar'?'القناة غير مُعدّة':'Channel not set up');
    await expect(alerts.nth(1).locator('strong')).toHaveText(lang==='ar'?'انقطع الاتصال':'Connection lost');
    await expect(alerts.nth(2).locator('strong')).toHaveText(lang==='ar'?'لا تملك الصلاحية':'You do not have access');
    await expect(alerts.nth(0)).toHaveAttribute('role','alert');
    await expect(alerts.nth(3)).toHaveAttribute('role','status');
    const text=await page.locator('#gallery-alerts').innerText();
    expect(text).not.toMatch(/[a-z]+_[a-z_]+/);
    if (lang==='ar') expect(text).not.toMatch(/Connection|interrupted|Failed/i);
    // The glyph is inline, has no text node and is hidden from assistive technology.
    expect(await page.locator('#gallery-alerts .fb-glyph').evaluateAll(list=>list.every(svg=>!svg.querySelector('text')&&svg.getAttribute('aria-hidden')==='true'))).toBe(true);
    const box=await alerts.nth(0).locator('.fb-glyph').boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(18);
    expect(box.width).toBeLessThanOrEqual(24);
  });
}
