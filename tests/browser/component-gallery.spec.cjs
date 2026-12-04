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
    await page.keyboard.press('Escape');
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
    await expect(field).toHaveCSS('background-color','rgb(21, 27, 45)');
    await expect(page.locator('#disabled-example')).toHaveCSS('background-color','rgb(34, 42, 63)');
    for (const width of [360,768,1440]) {
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  });
}
