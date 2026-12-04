// Visual regression: one screenshot per screen x language x colour scheme x project viewport.
// Baselines are not committed. Create them from the reference revision with scripts/qa/visual-baseline.sh,
// then run this suite on the candidate. Never refresh baselines to hide an unintended change.
const {test, expect} = require('../browser/fixture.cjs');
const {screens, open} = require('./screens.cjs');

for (const scheme of ['light', 'dark']) for (const lang of ['ar', 'en']) for (const screen of screens) {
  test(`visual ${screen.name} ${lang} ${scheme}`, async ({page}) => {
    await page.emulateMedia({colorScheme: scheme, reducedMotion: 'reduce'});
    await open(page, screen, lang);
    await expect(page).toHaveScreenshot(`${screen.name}-${lang}-${scheme}.png`, {
      fullPage: false, animations: 'disabled', caret: 'hide',
      // Timestamps and generated identifiers change on every run.
      mask: [page.locator('time, .micro, [data-relative-time], .service-ticket small')],
      maxDiffPixelRatio: 0.01, threshold: 0.1
    });
  });
}
