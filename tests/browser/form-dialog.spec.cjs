// P10.5: the shared form dialog (every legacy modal()) has the V3 structure, fields at the density token, a bottom
// sheet on phones, an unsaved-changes guard on Cancel, × and Escape, and returns focus to its opener.
const {test, expect} = require('./fixture.cjs');

for (const lang of ['ar', 'en']) {
  test('shared form dialog structure, guard and focus in ' + lang, async ({page, baseURL}, info) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.emulateMedia({reducedMotion: 'reduce'});
    expect((await page.request.post('/api/auth/login', {headers: {Origin: baseURL},
      data: {email: 'service@example.test', password: 'service-test-password'}})).ok()).toBe(true);
    await page.goto('/app/contacts?lang=' + lang);
    const opener = page.locator('#add-contact');
    await opener.click();
    const dialog = page.locator('#dialog[open]');
    await expect(dialog).toHaveClass(/v3-form-dialog/);
    await expect(dialog.locator('.v3-form-head h2')).toHaveText(lang === 'ar' ? 'عميل جديد' : 'New contact');
    // Cancel comes before the primary action in the footer.
    await expect(dialog.locator('.v3-form-foot button')).toHaveText(lang === 'ar' ? ['إلغاء', 'حفظ التغييرات'] : ['Cancel', 'Save changes']);
    const name = dialog.locator('[name=name]');
    await expect(name).toBeFocused();
    const token = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--control-default').trim());
    expect(Math.round((await name.boundingBox()).height)).toBe(parseFloat(token));
    if (info.project.name.includes('mobile')) {
      const box = await dialog.boundingBox();
      expect(Math.round(box.y + box.height)).toBe(page.viewportSize().height);
    }

    // Unchanged: Cancel closes at once and focus returns to the opener.
    await dialog.locator('#cancel-dialog').click();
    await expect(page.locator('#dialog')).not.toHaveAttribute('open', '');
    await expect(opener).toBeFocused();
    await expect(page.locator('#dialog')).not.toHaveClass(/v3-form-dialog/);

    // Changed: Escape asks; "Keep editing" keeps the input, "Discard" closes.
    await opener.click();
    await name.fill('Draft customer');
    await page.keyboard.press('Escape');
    const ask = page.locator('dialog.v3-confirm[open]');
    await expect(ask).toHaveAttribute('role', 'alertdialog');
    await ask.locator('button[value=cancel]').click();
    await expect(dialog).toBeVisible();
    await expect(name).toHaveValue('Draft customer');
    await dialog.locator('#close-dialog').click();
    await ask.locator('button[value=ok]').click();
    await expect(page.locator('#dialog')).not.toHaveAttribute('open', '');
    await expect(opener).toBeFocused();
    expect(errors).toEqual([]);
  });
}
