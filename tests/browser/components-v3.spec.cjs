// P9-R4 Shared Components V3: the custom controls are keyboard and screen-reader usable, keep the native control
// as the source of truth (form data, change events), follow the page direction and the organization's calendar.
const {test, expect} = require('./fixture.cjs');

async function openGallery(page, lang) {
  await page.goto('/__test__/components?lang=' + lang);
  await expect(page.locator('#gallery-v3 .v3-trigger')).toHaveCount(6);
}
const v3 = page => page.locator('#gallery-v3');

for (const lang of ['ar', 'en']) {
  test(`select, search and multi-select by keyboard in ${lang}`, async ({page}) => {
    await openGallery(page, lang);
    const channel = v3(page).locator('.v3-select').filter({has: page.locator('[name=channel]')}).locator('.v3-trigger');
    await expect(channel).toHaveAttribute('aria-haspopup', 'listbox');
    await expect(channel).toHaveAttribute('aria-label', lang === 'ar' ? /^القناة: / : /^Channel: /);
    await channel.focus();
    await page.keyboard.press('ArrowDown');
    await expect(channel).toHaveAttribute('aria-expanded', 'true');
    const list = page.locator('.v3-pop [role=listbox]');
    await expect(list).toBeFocused();
    await expect(list.locator('[role=option] .channel-badge[data-channel=whatsapp]')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(channel).toHaveAttribute('aria-expanded', 'false');
    await expect(channel).toBeFocused();
    await expect(v3(page).locator('[name=channel]')).toHaveValue('whatsapp');
    await expect(page.locator('#v3-result')).toHaveText('channel=whatsapp');
    await expect(channel.locator('.channel-badge[data-channel=whatsapp]')).toHaveCount(1);
    // Escape closes without changing the value.
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(page.locator('.v3-pop')).toHaveCount(0);
    await expect(v3(page).locator('[name=channel]')).toHaveValue('whatsapp');
    // Setting the native value from code updates the custom control.
    await v3(page).locator('[name=channel]').selectOption('instagram');
    await expect(channel).toContainText(lang === 'ar' ? 'إنستغرام' : 'Instagram');

    // Searchable, grouped, with avatars, a description and a disabled option.
    const employee = v3(page).locator('.v3-select').filter({has: page.locator('[name=employee]')}).locator('.v3-trigger');
    await employee.click();
    const search = page.locator('.v3-pop input[role=combobox]');
    await expect(search).toBeFocused();
    await expect(page.locator('.v3-pop [role=group]')).toHaveCount(2);
    await expect(page.locator('.v3-pop [role=option][aria-disabled=true]')).toHaveCount(1);
    await search.fill('hud');
    await expect(page.locator('.v3-pop [role=option]:not([hidden])')).toHaveCount(1);
    await expect(search).toHaveAttribute('aria-activedescendant', /.+/);
    await page.keyboard.press('Enter');
    await expect(v3(page).locator('[name=employee]')).toHaveValue('e3');
    await employee.click();
    await page.locator('.v3-pop input[role=combobox]').fill('zzzz');
    await expect(page.locator('.v3-pop .v3-empty')).toBeVisible();
    await page.keyboard.press('Escape');

    // Multi-select stays open and toggles; the form receives every chosen value.
    const tags = v3(page).locator('.v3-select').filter({has: page.locator('[name=tags]')}).locator('.v3-trigger');
    await tags.click();
    await expect(page.locator('.v3-pop [role=listbox]')).toHaveAttribute('aria-multiselectable', 'true');
    await page.locator('.v3-pop [role=option]').nth(0).click();
    await page.locator('.v3-pop [role=option]').nth(2).click();
    await expect(page.locator('.v3-pop')).toHaveCount(1);
    await page.keyboard.press('Escape');
    expect(await v3(page).locator('[name=tags]').evaluate(s => [...s.selectedOptions].map(o => o.value))).toEqual(['vip', 'late']);
    await expect(tags.locator('.v3-chip')).toHaveCount(2);
    // The native control is out of the tab order and hidden from assistive technology.
    await expect(v3(page).locator('select[name=tags]')).toHaveAttribute('aria-hidden', 'true');
    await expect(v3(page).locator('select[name=tags]')).toHaveAttribute('tabindex', '-1');
  });

  test(`date and time picker in ${lang}`, async ({page}) => {
    await openGallery(page, lang);
    const due = v3(page).locator('[name=due]');
    const trigger = v3(page).locator('.v3-date').filter({has: page.locator('[name=due]')}).locator('.v3-trigger');
    await expect(trigger).toContainText('2026');
    await expect(trigger).toContainText(lang === 'ar' ? 'م' : 'pm');
    await trigger.click();
    const dialog = page.locator('.v3-pop[role=dialog]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.v3-month')).toHaveText(lang === 'ar' ? /ديسمبر 2026/ : /December 2026/);
    // The whole calendar and the time columns fit the popover: nothing scrolls sideways or sits outside it.
    const fit = await dialog.evaluate(pop => {
      const box = pop.getBoundingClientRect(), inside = el => { const r = el.getBoundingClientRect(); return r.left >= box.left - 1 && r.right <= box.right + 1; };
      const body = pop.querySelector('.v3-dt-body');
      return {scroll: body.scrollWidth - body.clientWidth, grid: inside(pop.querySelector('.v3-grid')), time: inside(pop.querySelector('.v3-time'))};
    });
    expect(fit).toEqual({scroll: 0, grid: true, time: true});
    // Gregorian, Latin digits, week starting Saturday in Arabic and Monday in English.
    await expect(dialog.locator('thead th').first()).toHaveAttribute('abbr', lang === 'ar' ? 'السبت' : 'Monday');
    await expect(dialog.locator('.v3-day.selected')).toHaveText('10');
    await expect(dialog.locator('.v3-day.selected')).toBeFocused();
    await expect(dialog.locator('[data-col=p] [role=option][aria-selected=true]')).toHaveText(lang === 'ar' ? 'م' : 'PM');
    // Arrow keys move by day (reading direction aware) and by week.
    await page.keyboard.press('ArrowDown');
    await expect(dialog.locator('.v3-day[data-day="17"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await dialog.locator('[data-col=h] [role=option][data-v="9"]').click();
    await dialog.locator('[data-col=m] [role=option][data-v="5"]').click();
    await dialog.locator('[data-col=p] [role=option][data-v="0"]').click();
    await expect(dialog.locator('.v3-summary')).toContainText('17');
    // Cancel keeps the old value.
    await dialog.locator('[data-act=cancel]').click();
    await expect(due).toHaveValue('2026-12-10T15:30');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await dialog.locator('.v3-day[data-day="17"]').click();
    await dialog.locator('[data-col=h] [role=option][data-v="9"]').click();
    await dialog.locator('[data-col=m] [role=option][data-v="5"]').click();
    await dialog.locator('[data-col=p] [role=option][data-v="0"]').click();
    await dialog.locator('[data-act=apply]').click();
    await expect(due).toHaveValue('2026-12-17T09:05');
    await expect(page.locator('#v3-result')).toHaveText('due=2026-12-17T09:05');
    await expect(trigger).toContainText(lang === 'ar' ? 'ص' : 'am');

    // Days outside min/max are unavailable; Escape closes.
    const end = v3(page).locator('.v3-date').filter({has: page.locator('[name=end]')}).locator('.v3-trigger');
    await end.click();
    // "Today" jumps to the organization's current day, marked with aria-current.
    await page.locator('.v3-pop[role=dialog] .v3-today').click();
    await expect(page.locator('.v3-pop[role=dialog] .v3-day[aria-current=date]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.v3-pop')).toHaveCount(0);

    // Time only.
    const at = v3(page).locator('[name=at]');
    await v3(page).locator('.v3-date').filter({has: page.locator('[name=at]')}).locator('.v3-trigger').click();
    await page.locator('.v3-pop [data-col=h] [role=option][data-v="12"]').click();
    await page.locator('.v3-pop [data-col=m] [role=option][data-v="0"]').click();
    await page.locator('.v3-pop [data-col=p] [role=option][data-v="1"]').click();
    await page.locator('.v3-pop [data-act=apply]').click();
    await expect(at).toHaveValue('12:00');
  });
}

test('min and max make days unavailable', async ({page}) => {
  await openGallery(page, 'en');
  const end = v3(page).locator('[name=end]');
  await end.evaluate(el => { el.value = '2026-12-10'; });
  await v3(page).locator('.v3-date').filter({has: page.locator('[name=end]')}).locator('.v3-trigger').click();
  const dialog = page.locator('.v3-pop[role=dialog]');
  await expect(dialog.locator('.v3-day[data-day="2"]')).toBeDisabled();
  await expect(dialog.locator('.v3-day[data-day="3"]')).toBeEnabled();
  await dialog.locator('.v3-nav[data-step="1"]').click();
  await expect(dialog.locator('.v3-day[data-day="21"]')).toBeDisabled();
  await page.keyboard.press('Escape');
});

test('confirmation dialog, drawer with unsaved changes, and menu', async ({page}) => {
  await openGallery(page, 'ar');
  await page.locator('#v3-confirm').click();
  const confirm = page.locator('dialog.v3-confirm[open]');
  await expect(confirm).toHaveAttribute('role', 'alertdialog');
  await expect(confirm.locator('button[value=cancel]')).toBeFocused();   // destructive: the safe choice has focus
  await page.keyboard.press('Escape');
  await expect(page.locator('#v3-result')).toHaveText('confirm=false');
  await expect(page.locator('#v3-confirm')).toBeFocused();
  await page.locator('#v3-confirm').click();
  await page.locator('dialog.v3-confirm[open] button[value=ok]').click();
  await expect(page.locator('#v3-result')).toHaveText('confirm=true');

  await page.locator('#v3-drawer').click();
  const drawer = page.locator('dialog.v3-drawer[open]');
  await expect(drawer.locator('[name=title]')).toBeFocused();
  await drawer.locator('[name=title]').fill('Call the customer');
  await page.keyboard.press('Escape');
  // Unsaved changes: ask first; "keep editing" keeps the drawer and the text.
  const guard = page.locator('dialog.v3-confirm[open]');
  await expect(guard).toBeVisible();
  await guard.locator('button[value=cancel]').click();
  await expect(drawer.locator('[name=title]')).toHaveValue('Call the customer');
  // A select inside the drawer is enhanced too and its popover opens inside the dialog's top layer.
  await drawer.locator('.v3-trigger').click();
  await page.locator('.v3-pop [role=option]').nth(1).click();
  await drawer.locator('[type=submit]').click();
  await expect(page.locator('#v3-result')).toHaveText('saved=Call the customer/high');
  await expect(page.locator('dialog.v3-drawer')).toHaveCount(0, {timeout: 2000});

  await page.locator('#v3-menu').click();
  const menu = page.locator('.v3-menu[role=menu]');
  await expect(menu.locator('[role=menuitem]').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#v3-result')).toHaveText('menu=duplicate');
  await expect(page.locator('#v3-menu')).toBeFocused();
});

test('popovers stay inside the viewport on phones', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await openGallery(page, 'ar');
  await v3(page).locator('.v3-date').filter({has: page.locator('[name=due]')}).locator('.v3-trigger').click();
  await page.locator('.v3-pop').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  const box = await page.locator('.v3-pop').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(391);
  expect(box.y + box.height).toBeLessThanOrEqual(845);
  await expect(page.locator('.v3-pop')).toHaveClass(/v3-sheet/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
