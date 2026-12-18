// P10.5: the team-note mention is a searchable people picker (avatar, role line), clearable, keyboard usable and
// placed inside the viewport, in both directions. Regression: the field used to collapse to a sliver in the flex row.
const {test, expect} = require('./fixture.cjs');

async function openNote(page, baseURL, lang) {
  expect((await page.request.post('/api/auth/login', {headers: {Origin: baseURL},
    data: {email: 'service@example.test', password: 'service-test-password'}})).ok()).toBe(true);
  const ticket = (await (await page.request.get('/api/v2/tickets')).json())[0];
  await page.goto('/app/inbox?lang=' + lang + '&ticket=' + ticket.id);
  await page.locator('#service-composer [data-mode=note]').click();
  const mention = page.locator('#service-composer .composer-mention');
  // P15.1: the mention row is on demand; the team tool opens it and reports its state.
  const toggle = page.locator('#service-composer #mention-toggle');
  await expect(mention).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(mention).toBeVisible();
  return mention.locator('.v3-trigger');
}

for (const lang of ['ar', 'en']) {
  test('mention people picker: search, keyboard, clear and placement in ' + lang, async ({page, baseURL}) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const trigger = await openNote(page, baseURL, lang);
    const native = page.locator('#service-composer [name=mention_id]');
    // Readable width, a placeholder instead of a "—" row, and nothing to clear yet.
    expect((await trigger.boundingBox()).width).toBeGreaterThanOrEqual(160);
    await expect(trigger.locator('.v3-placeholder')).toHaveText(lang === 'ar' ? 'اختر زميلًا (اختياري)' : 'Choose a teammate (optional)');
    await expect(trigger.locator('.v3-clear')).toHaveCount(0);
    await expect(trigger).not.toHaveAttribute('aria-keyshortcuts', /./);

    // Keyboard: open, search by name, pick; focus returns to the trigger.
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const pop = page.locator('.v3-pop');
    const search = pop.locator('input[type=search]');
    await expect(search).toBeFocused();
    await expect(pop.locator('[role=option]').filter({hasText: '—'})).toHaveCount(0);
    const meta = pop.locator('[role=option]').filter({hasText: 'Meta QA'});
    await expect(meta.locator('.v3-avatar')).toHaveText('M');
    await expect(meta.locator('small')).toHaveText(lang === 'ar' ? 'مدير الشركة' : 'Company administrator');
    await pop.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));  // measure the sheet at rest
    const box = await pop.boundingBox(), view = page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height);
    await search.fill('meta');
    await expect(pop.locator('[role=option]:not([hidden])')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await expect(native).toHaveValue('ui-meta');
    await expect(trigger.locator('.v3-value')).toHaveText('Meta QA');
    await expect(trigger).toHaveAttribute('aria-keyshortcuts', 'Delete');

    // Delete clears back to "nobody".
    await page.keyboard.press('Delete');
    await expect(native).toHaveValue('');
    await expect(trigger.locator('.v3-placeholder')).toBeVisible();

    // Escape and an outside click close without changing the value.
    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await trigger.click();
    // Tap somewhere really outside: on a phone the open sheet covers the composer's text field.
    await page.locator('#service-thread .service-messages').click({position: {x: 8, y: 8}});
    await expect(pop).toHaveCount(0);
    await expect(native).toHaveValue('');

    // Pointer: pick, then the clear button.
    await trigger.click();
    await pop.locator('[role=option]').filter({hasText: 'Controls QA'}).click();
    await expect(native).toHaveValue('ui-controls');
    await trigger.locator('.v3-clear').click();
    await expect(native).toHaveValue('');
    await expect(pop).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
