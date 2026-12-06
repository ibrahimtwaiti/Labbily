// Entrance animations of the shared drawer, the phone sheet and the WhatsApp widget panel: with motion they run the
// declared keyframes and end visible, opaque and in place; with reduced motion they do not animate at all. In both
// cases keyboard focus moves inside and Escape returns it to the control that opened the surface.
const {test, expect} = require('./fixture.cjs');

// Resolves when every animation on the element (or in its shadow root) has finished; rejects if one is cancelled,
// which would mean the node was replaced while it was entering.
const settled = locator => locator.evaluate(el => Promise.all((el.shadowRoot || el).getAnimations({subtree: true}).map(a => a.finished)));
const atRest = locator => locator.evaluate(el => {
  const style = getComputedStyle(el);
  return {opacity: style.opacity, translate: style.translate, transform: style.transform};
});
const animationName = locator => locator.evaluate(el => getComputedStyle(el).animationName);
// With motion, keyframes must be declared and take time (a 0s duration would be no animation at all).
async function expectMotion(locator, motion) {
  if (motion === 'reduce') return expect.poll(() => animationName(locator)).toBe('none');
  await expect.poll(() => animationName(locator)).not.toBe('none');
  expect(await locator.evaluate(el => parseFloat(getComputedStyle(el).animationDuration))).toBeGreaterThan(0);
}

for (const motion of ['no-preference', 'reduce']) {
  test(`drawer and phone sheet enter, take focus and give it back (motion: ${motion})`, async ({page}) => {
    await page.emulateMedia({reducedMotion: motion});
    await page.goto('/__test__/components?lang=ar');
    await expect(page.locator('#gallery-v3 .v3-trigger')).toHaveCount(6);

    await page.locator('#v3-drawer').click();
    const drawer = page.locator('dialog.v3-drawer[open]');
    // Which keyframes run depends on the layer (motion.css dialog-arrive, the side drawer or the phone sheet); what
    // matters is that one runs with motion and none with reduced motion.
    await expectMotion(drawer, motion);
    await settled(drawer);
    expect(await atRest(drawer)).toEqual({opacity: '1', translate: 'none', transform: 'none'});
    await expect(drawer.locator('[name=title]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.v3-drawer[open]')).toHaveCount(0);
    await expect(page.locator('#v3-drawer')).toBeFocused();

    // Popovers become bottom sheets on phones (every project checks the phone layout here).
    await page.setViewportSize({width: 390, height: 844});
    const trigger = page.locator('#gallery-v3 .v3-date').filter({has: page.locator('[name=due]')}).locator('.v3-trigger');
    await trigger.click();
    const sheet = page.locator('.v3-pop[data-open]');
    await expect(sheet).toHaveClass(/v3-sheet/);
    await expect.poll(() => animationName(sheet)).toBe(motion === 'reduce' ? 'none' : 'v3-sheet');
    await expectMotion(sheet, motion);
    await settled(sheet);
    expect((await atRest(sheet)).opacity).toBe('1');
    expect(await sheet.evaluate(el => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('.v3-pop[data-open]')).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test(`the WhatsApp widget panel enters, takes focus and gives it back (motion: ${motion})`, async ({page}) => {
    await page.emulateMedia({reducedMotion: motion});
    await page.goto('/app/settings?section=wa-widget&lang=en');
    await page.locator('[name=email]').fill('service@example.test');
    await page.locator('[name=password]').fill('service-test-password');
    await page.locator('button[type=submit]').click();
    await page.waitForURL(url => url.pathname === '/app/settings');
    await page.locator('#new-wa-widget').click();
    const widget = page.locator('.wa-stage [data-labbily-wa-widget]');
    const launch = widget.locator('.launch');
    await launch.click();
    const panel = widget.locator('.panel');
    await expect(panel).toBeVisible();
    await expect.poll(() => animationName(panel)).toBe(motion === 'reduce' ? 'none' : 'pop');
    await expectMotion(panel, motion);
    await settled(widget);
    expect(await atRest(panel)).toEqual({opacity: '1', translate: 'none', transform: 'none'});
    // One button: the panel opens on the phone field.
    await expect(panel.locator('input[type=tel]')).toBeFocused();
    // Escape closes the panel only: the builder drawer around the preview stays open.
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(page.locator('dialog.v3-drawer[open]')).toBeVisible();
    await expect(launch).toBeFocused();
    await expect(launch).toHaveAttribute('aria-expanded', 'false');
    // With the panel closed the widget leaves Escape alone: it now closes the builder drawer as usual.
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog.v3-drawer[open]')).toHaveCount(0);
  });
}
