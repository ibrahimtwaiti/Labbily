// P9-R5: task drawer with details, rich text and mentions, recurrence, reminders; day view; edit scopes.
const {test, expect} = require('./fixture.cjs');

async function openTasks(page, lang = 'en') {
  await page.goto('/app/tasks?lang=' + lang);
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form [type=submit]').click();
  await expect(page.locator('#add-task')).toBeVisible();
}

test('create a recurring call with rich text, a mention and reminders, then edit this and following', async ({page}) => {
  await openTasks(page);
  await page.locator('#add-task').click();
  const drawer = page.locator('dialog.v3-drawer[open]');
  // R10.3: Details, Scheduling, Team and the honest Google Calendar state, in that order. R11: a new task has no sync
  // switch yet (sync is per saved task and off by default), and nothing claims a connection.
  await expect(drawer.locator('h3')).toHaveText(['Details', 'Scheduling', 'Team', 'Google Calendar']);
  await expect(drawer.locator('.task-section').last()).toContainText('Save the task first');
  await expect(drawer.locator('[data-calendar-sync]')).toHaveCount(0);
  await drawer.locator('[name=title]').fill('Weekly check-in');
  await drawer.locator('[name=kind]').selectOption('call');
  const editor = drawer.locator('.rich-area');
  await editor.click();
  await page.keyboard.type('Agenda ');
  await drawer.locator('[data-cmd=bold]').click();
  await page.keyboard.type('pricing');
  await drawer.locator('[data-cmd=bold]').click();
  await page.keyboard.type(' for @Serv');
  await page.locator('.v3-menu [role=menuitem]').first().click();
  await expect(editor.locator('.mention')).toHaveText('@Service QA');
  // P9-R8: the link tool uses the shared prompt dialog (no window.prompt) and links the selected word.
  await editor.evaluate(el => { const b = el.querySelector('b,strong'); const r = document.createRange(); r.selectNodeContents(b); getSelection().removeAllRanges(); getSelection().addRange(r); });
  await drawer.locator('[data-cmd=createLink]').click();
  const linkDialog = page.locator('dialog.v3-confirm');
  await linkDialog.locator('input').fill('https://example.com/pricing');
  await linkDialog.locator('input').press('Enter');
  await expect(editor.locator('a[href="https://example.com/pricing"]')).toHaveText('pricing');
  await drawer.locator('[name=due_at]').fill('2027-03-01T10:00');
  await drawer.locator('[name=duration_minutes]').selectOption('30');
  // Reminders sit behind an explicit on/off switch.
  await expect(drawer.locator('[data-reminders]')).toBeHidden();
  await drawer.locator('[name=remind]').check();
  await drawer.locator('[name=reminders]').selectOption(['15', '1440']);
  await drawer.locator('[name=repeat]').selectOption('custom');
  await drawer.locator('[name=freq]').selectOption('weekly');
  await drawer.locator('.chip-check', {hasText: 'Mon'}).click();
  await drawer.locator('.chip-check', {hasText: 'Wed'}).click();
  await drawer.locator('[name=end]').selectOption('count');
  await drawer.locator('[name=end_count]').fill('4');
  // The drawer states plainly that uploads are not enabled here.
  await expect(drawer.locator('.task-note', {hasText: 'Attachments'})).toContainText('not enabled');
  await drawer.locator('[type=submit]').click();
  await expect(drawer).toHaveCount(0);
  await page.locator('[data-mode=list]').click();
  const rows = page.locator('#cal-body tbody tr', {hasText: 'Weekly check-in'});
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('Call');

  // Open the second occurrence: the body was sanitized and kept, reminders and the rule come back.
  await rows.nth(1).locator('button').click();
  const edit = page.locator('dialog.v3-drawer[open]');
  await expect(edit.locator('.rich-area b, .rich-area strong')).toHaveText('pricing');
  await expect(edit.locator('.task-scope')).toBeVisible();
  await expect(edit.locator('[name=remind]')).toBeChecked();
  expect(await edit.locator('[name=reminders]').evaluate(s => [...s.selectedOptions].map(o => o.value))).toEqual(['15', '1440']);
  await edit.locator('[name=title]').fill('Pricing check-in');
  await edit.locator('.task-scope .chip-check', {hasText: 'This and following'}).click();
  await edit.locator('[type=submit]').click();
  await expect(edit).toHaveCount(0);
  await expect(page.locator('#cal-body tbody tr', {hasText: 'Weekly check-in'})).toHaveCount(1);
  await expect(page.locator('#cal-body tbody tr', {hasText: 'Pricing check-in'})).toHaveCount(3);

  // Delete following with a confirmation.
  await page.locator('#cal-body tbody tr', {hasText: 'Pricing check-in'}).nth(1).locator('button').click();
  const del = page.locator('dialog.v3-drawer[open]');
  await del.locator('.task-scope .chip-check', {hasText: 'This and following'}).click();
  await del.locator('#task-delete').click();
  await page.locator('dialog.v3-confirm[open] button[value=ok]').click();
  await expect(page.locator('#cal-body tbody tr', {hasText: 'Pricing check-in'})).toHaveCount(1);
});

test('day view, unsaved changes guard and Arabic labels', async ({page}) => {
  await openTasks(page, 'ar');
  await page.locator('[data-mode=day]').click();
  await expect(page.locator('.cal-grid.day .cal-hour')).toHaveCount(24);
  await page.locator('#add-task').click();
  const drawer = page.locator('dialog.v3-drawer[open]');
  await expect(drawer.locator('h3').first()).toHaveText('التفاصيل');
  await drawer.locator('[name=title]').fill('مسودة');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.v3-confirm[open]')).toContainText('تجاهل التغييرات');
  await page.locator('dialog.v3-confirm[open] button[value=ok]').click();
  await expect(page.locator('dialog.v3-drawer')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
