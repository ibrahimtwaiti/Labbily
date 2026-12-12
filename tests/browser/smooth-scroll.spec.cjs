// Real smooth scrolling (brand.css html{scroll-behavior:smooth}). The shared fixture scrolls instantly by default for
// pointer stability in WebKit; these scenarios opt back in, so the product behaviour stays covered in every engine.
const {test, expect} = require('./fixture.cjs');

test.use({smoothScroll: true});

async function signIn(page, path) {
  await page.goto(path + '?lang=en');
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('button[type=submit]').click();
  await page.waitForURL(url => url.pathname === path);
  await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
}
// The link is reached the way a person does: the topbar toggle opens the rail on tablets and phones.
async function routeLink(page, path) {
  const link = page.locator('#workspace-nav a[href="' + path + '"]');
  if (!(await link.isVisible()) && await page.locator('#sidebar-toggle').getAttribute('aria-expanded') !== 'true') await page.locator('#sidebar-toggle').click();
  if (!(await link.isVisible()) && await page.locator('.ws-nav-more:not([open]) > summary').count()) await page.locator('.ws-nav-more > summary').click();
  return link;
}
const scrollY = page => page.evaluate(() => scrollY);

test('with smooth scrolling on, an in-app route change returns to the top and focuses the new page', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await signIn(page, '/app/reports');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('smooth');
  // Reports is taller than the viewport in every project; start from its end.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeGreaterThan(200);
  const link = await routeLink(page, '/app/channels');
  // The new route first paints a short skeleton; a tall body keeps the document scrollable through the change, so
  // reaching the top proves the route's own scrollTo(0,0) ran (the page cannot just shrink under the reader).
  await page.evaluate(() => { document.body.style.minHeight = '400vh'; scrollTo({top: document.documentElement.scrollHeight, behavior: 'instant'}); });
  await expect.poll(() => scrollY(page)).toBeGreaterThan(200);
  // Keyboard activation: no pointer travel, so the check is about the route's own scrolling, not Playwright's.
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.app-layout')).toHaveAttribute('data-view', 'channels');
  await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeGreaterThan(200);
  await expect.poll(() => scrollY(page)).toBe(0);
  await expect(page.locator('#main')).toBeFocused();
  expect(errors).toEqual([]);
});

test('reduced motion turns smooth scrolling off for the whole workspace', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await signIn(page, '/app/reports');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
  // A programmatic scroll without an explicit behaviour lands at once (no animation frames needed).
  // The page is given room to scroll so the target is reachable whatever the report's height.
  expect(await page.evaluate(() => { const room = document.createElement('div'); room.style.blockSize = '2000px'; document.querySelector('#main').append(room); scrollTo(0, 300); return scrollY; })).toBe(300);
});
