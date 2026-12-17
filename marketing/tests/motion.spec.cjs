// R3 motion: the hero's timed scenario, the scroll-driven story, pointer effects and scenes that run only in view.
// States (docs/blueprint/v1.0/P14/R3/DECISIONS.md): hero autoplay | paused | offscreen | reduced-motion;
// story scroll-controlled | manual | offscreen | reduced-motion. A scene has one driver: timer or scroll, never both.
const { test, expect } = require('@playwright/test');

const DESKTOP = { width: 1440, height: 900 };
const stage = page => page.locator('[data-live]');
const part = (page, id, sel) => page.locator(`.pw--live [data-part="${id}"]${sel ? ' ' + sel : ''}`);

/** Scroll so that `frac` of story step n sits on the reading line (half the viewport on desktop). */
async function toStep(page, n, frac = 0.7) {
  await page.locator('#story-' + n).evaluate((el, frac) => {
    const r = el.getBoundingClientRect();
    window.scrollBy({ top: r.top + r.height * frac - innerHeight / 2, behavior: 'instant' });
  }, frac);
}
/** The script continues from the baked frame (A, beat 8): A resolves, B plays, and A starts again at beat 0 after 26.2 s. */
async function toLoopStart(page) {
  await expect(page.locator('[data-live]')).toHaveAttribute('data-mode', 'autoplay');
  await page.clock.runFor(26200);
  await expect(page.locator('[data-live]')).toHaveAttribute('data-scn', 'a');
  await expect(page.locator('[data-live]')).toHaveAttribute('data-beat', '0');
}
const storyPos = page => page.locator('[data-story]').evaluate(s => parseFloat(s.style.getPropertyValue('--pos')) || 0);

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';

  test(`hero ${lang}: one action, to the request page; the old demo button is gone`, async ({ page }) => {
    await page.goto(base);
    const links = page.locator('.hero a');
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute('href', lang === 'en' ? 'https://www.labbily.com/request?lang=en' : 'https://www.labbily.com/request');
    await expect(page.locator('main a[href="#demo"], #demo')).toHaveCount(0);
    await expect(page.locator('.hero')).not.toContainText(lang === 'en' ? 'See how Labbily works' : 'شاهد كيف تعمل');
    // the window is decorative and described once in words
    await expect(page.locator('.stage .pw')).toHaveAttribute('aria-hidden', 'true');
    expect((await page.locator('.stage .visually-hidden').textContent()).length).toBeGreaterThan(120);
  });

  test(`hero ${lang}: plays the connected scenario without a click and loops without reloading`, async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize(DESKTOP);
    await page.goto(base);
    const s = stage(page);
    await expect(s).toHaveAttribute('data-mode', 'autoplay');
    await expect(s).toHaveAttribute('data-beat', '8'); // continues from the baked frame
    await page.evaluate(() => { window.__noReload = true; });
    await toLoopStart(page);
    const count = page.locator('.pw--live .pw-count');
    await expect(count).toHaveText('12');

    await page.clock.runFor(400); // 1 a message arrives: a notification, not yet in the list
    await expect(s).toHaveAttribute('data-beat', '1');
    await expect(page.locator('.ev--msg[data-part="a"]')).toBeVisible();
    await expect(page.locator('.pw--live [data-row="a"]')).toBeHidden();
    await page.clock.runFor(1500); // 2 it lands in the list and the count rises
    await expect(page.locator('.pw--live [data-row="a"]')).toBeVisible();
    await expect(count).toHaveText('13');
    await page.clock.runFor(1700); // 3 it is opened, still unassigned
    await expect(s).toHaveAttribute('data-view', 'a');
    await expect(page.locator('.pw--live [data-row="a"]')).toHaveClass(/is-sel/);
    await expect(part(page, 'a', '.pw-thread__head .pw-pick--none')).toBeVisible();
    await page.clock.runFor(1800); // 4 assigned: "Unassigned" must not stay visible (R2 regression)
    await expect(part(page, 'a', '.pw-thread__head .pw-pick--none')).toBeHidden();
    await expect(part(page, 'a', '.pw-thread__head .pw-pick:not(.pw-pick--none)')).toBeVisible();
    await expect(page.locator('.ev--assign[data-part="a"]')).toBeVisible();
    await page.clock.runFor(2000); // 5 typing
    await expect(part(page, 'a', '.pw-typing')).toBeVisible();
    await page.clock.runFor(2400); // 6 sent
    await expect(part(page, 'a', '.pw-msg--out')).toBeVisible();
    await expect(part(page, 'a', '.pw-typing')).toBeHidden();
    await page.clock.runFor(1800); // 7 read, and the stage moves
    await expect(part(page, 'a', '.pw-state[data-state="read"]')).toBeVisible();
    await expect(page.locator('.ev--stage[data-part="a"]')).toBeVisible();
    await page.clock.runFor(2200); // 8 shown elsewhere: the follow-up task
    await expect(page.locator('.ev--task')).toBeVisible();
    await page.clock.runFor(3400); // 9 resolved
    await expect(s).toHaveAttribute('data-beat', '9');
    await expect(count).toHaveText('12');
    await page.clock.runFor(2800); // next conversation, B; A stays open until B is opened
    await expect(s).toHaveAttribute('data-scn', 'b');
    await expect(s).toHaveAttribute('data-view', 'a');
    await expect(page.locator('.ev--task')).toBeHidden();
    await page.clock.runFor(3600);
    await expect(s).toHaveAttribute('data-view', 'b');
    await expect(part(page, 'b', '')).toHaveCount(2); // thread and details of B, those of A hidden
    await expect(part(page, 'a', '.pw-msgs')).toBeHidden();
    await page.clock.runFor(20000);
    await expect(s).toHaveAttribute('data-scn', 'a');
    expect(await page.evaluate(() => window.__noReload)).toBe(true);
  });
}

test('hero: pause and resume hold the scene, and also pause ambient motion', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(DESKTOP);
  await page.goto('en/');
  const s = stage(page);
  await toLoopStart(page);
  await page.clock.runFor(5500);
  await expect(s).toHaveAttribute('data-beat', '4');
  const btn = page.locator('[data-motion-toggle]');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  // keyboard: the control follows the call to action in the tab order
  await page.locator('.hero .btn-hero').focus();
  await page.keyboard.press('Tab');
  await expect(btn).toBeFocused();
  await page.keyboard.press('Space');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect(btn).toContainText('Play motion');
  await expect(s).toHaveAttribute('data-mode', 'paused');
  await expect(page.locator('html')).toHaveClass(/motion-paused/);
  expect(await page.locator('.hero__light i').first().evaluate(e => getComputedStyle(e).animationPlayState)).toBe('paused');
  await page.clock.runFor(30000);
  await expect(s).toHaveAttribute('data-beat', '4');
  await btn.click();
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
  await page.clock.runFor(1950); // the remaining time of beat 4 (5400 -> 7400), not a restart
  await expect(s).toHaveAttribute('data-beat', '5');
});

test('hero: stops off screen and in a hidden tab, and resumes where it was', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(DESKTOP);
  await page.goto('');
  const s = stage(page);
  await toLoopStart(page);
  await page.clock.runFor(2000);
  await expect(s).toHaveAttribute('data-beat', '2');
  await page.locator('.gov').scrollIntoViewIfNeeded();
  await expect(s).toHaveAttribute('data-mode', 'offscreen');
  await page.clock.runFor(30000);
  await expect(s).toHaveAttribute('data-beat', '2');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(s).toHaveAttribute('data-mode', 'offscreen');
  await page.clock.runFor(30000);
  await expect(s).toHaveAttribute('data-beat', '2');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
  await page.clock.runFor(1700);
  await expect(s).toHaveAttribute('data-beat', '3');
});

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  test(`hero ${lang}: reduced motion shows one complete, still state and no control`, async ({ browser }) => {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: DESKTOP });
    const page = await ctx.newPage();
    await page.clock.install();
    await page.goto('/' + base);
    const s = stage(page);
    await expect(s).toHaveAttribute('data-mode', 'reduced-motion');
    await page.clock.runFor(30000);
    await expect(s).toHaveAttribute('data-beat', '8');
    await expect(page.locator('[data-motion-toggle]')).toBeHidden();
    await expect(part(page, 'a', '.pw-msg--out')).toBeVisible();
    await expect(part(page, 'b', '.pw-msgs')).toBeHidden();
    await expect(page.locator('.stage__events .ev:visible')).toHaveCount(2); // stage moved, task created
    expect(await part(page, 'a', '.pw-msg--out').evaluate(e => getComputedStyle(e).animationName)).toBe('none');
    expect(await page.locator('.stage__tilt').evaluate(e => getComputedStyle(e).transform)).toBe('none');
    await ctx.close();
  });
}

test('hero: the static state is coherent before the script runs (no flash of other states)', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: DESKTOP });
  const page = await ctx.newPage();
  let release;
  const held = new Promise(r => { release = r; });
  await page.route('**/js/site.js', async route => { await held; await route.continue(); });
  await page.goto('/', { waitUntil: 'commit' });
  await page.locator('.stage__events').waitFor({ state: 'attached' });
  await expect(page.locator('.pw--live .pw-thread:visible')).toHaveCount(1);
  await expect(page.locator('.stage__events .ev:visible')).toHaveCount(2);
  await expect(page.locator('.stage__events [data-part="b"]:visible')).toHaveCount(0);
  release();
  await expect(stage(page)).toHaveAttribute('data-mode', 'autoplay');
  // the loop continues from that frame instead of jumping back to beat 0 (review finding: a visible jump on start)
  await expect(stage(page)).toHaveAttribute('data-scn', 'a');
  await expect(stage(page)).toHaveAttribute('data-beat', '8');
  await expect(page.locator('.stage__events .ev:visible')).toHaveCount(2);
  await ctx.close();
});

test('hero: turning on reduced motion mid-scenario settles on the complete state (regression: it froze mid-beat)', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(DESKTOP);
  await page.goto('');
  const s = stage(page);
  await toLoopStart(page);
  await page.clock.runFor(7500); // beat 5: typing, no reply yet
  await expect(part(page, 'a', '.pw-typing')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(s).toHaveAttribute('data-mode', 'reduced-motion');
  await expect(s).toHaveAttribute('data-beat', '8');
  await expect(part(page, 'a', '.pw-typing')).toBeHidden();
  await expect(part(page, 'a', '.pw-msg--out')).toBeVisible();
  await expect(page.locator('.stage__events .ev:visible')).toHaveCount(2);
  await page.clock.runFor(30000);
  await expect(s).toHaveAttribute('data-beat', '8');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
});

test('scenes: under reduced motion every scene still shows its content (regression: stage pills were invisible)', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: DESKTOP });
  const page = await ctx.newPage();
  await page.goto('/');
  const pills = page.locator('.sc-life__pills .pw-pill');
  await pills.first().scrollIntoViewIfNeeded();
  const shown = await pills.evaluateAll(els => els.filter(e => getComputedStyle(e).opacity !== '0').length);
  expect(shown).toBe(1);
  for (const sel of ['.sc-inbox__rows li', '.sc-lane', '.sc-flow__node', '.sc-notes .pw-msg--note', '.sc-tasks__card']) {
    expect(await page.locator(sel).first().evaluate(e => getComputedStyle(e).opacity), sel).not.toBe('0');
  }
  await ctx.close();
});

test('no JS: hero and story show settled states, navigation still works', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('[data-motion-toggle]')).toBeHidden();
  await expect(part(page, 'a', '.pw-msg--out')).toBeVisible();
  await expect(page.locator('.pw--story .pw-msg--note')).toHaveCount(1);
  await expect(page.locator('.pw--story .pw-view--inbox')).toHaveClass(/is-on/);
  await expect(page.locator('.story__step')).toHaveCount(6);
  await expect(page.locator('.site-nav a').first()).toBeAttached();
  await ctx.close();
});

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  test(`story ${lang}: the scroll moves the scene forward and back, step by step`, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(base);
    const story = page.locator('[data-story]');
    const link = n => page.locator(`[data-story-to="${n}"]`);
    const note = page.locator('.pw--story .pw-msg--note');
    await toStep(page, 3);
    await expect(story).toHaveAttribute('data-mode', 'scroll-controlled');
    await expect.poll(() => storyPos(page)).toBeGreaterThan(3.5);
    await expect(link(3)).toHaveAttribute('aria-current', 'step');
    await expect(note).toBeVisible();
    await expect(page.locator('.story__stage')).toHaveAttribute('data-focus', 'thread');
    // forward to reports: the view changes and the numbers count up to their values
    await toStep(page, 6, 0.9);
    await expect.poll(() => storyPos(page)).toBeGreaterThan(6.7);
    await expect(page.locator('.pw-view--reports')).toHaveClass(/is-on/);
    await expect(page.locator('.pw-view--reports .pw-kpi b').first()).toHaveText('18');
    // back up: the earlier state returns, nothing is stuck
    await toStep(page, 2);
    await expect.poll(() => storyPos(page)).toBeLessThan(3);
    await expect(page.locator('.pw-view--reports')).not.toHaveClass(/is-on/);
    await expect(page.locator('.pw--story .pw-pop')).toBeVisible();
    await expect(note).toBeHidden();
    await expect(link(2)).toHaveAttribute('aria-current', 'step');
    await expect(link(3)).not.toHaveAttribute('aria-current', 'step');
    await toStep(page, 1, 0.05);
    await expect.poll(() => storyPos(page)).toBeLessThan(1.15);
    await expect(page.locator('.pw--story [data-row="a"]')).toBeHidden();
    await expect(page.locator('.pw--story .pw-count')).toHaveText('12');
    // the story has no timer: nothing moves while the reader stays still
    const still = await storyPos(page);
    await page.waitForTimeout(1200);
    expect(await storyPos(page)).toBe(still);
  });
}

test('story: a step link jumps there by keyboard (manual), then the scroll drives again', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('en/');
  await toStep(page, 1);
  const story = page.locator('[data-story]');
  const five = page.locator('[data-story-to="5"]');
  await five.focus();
  await page.keyboard.press('Enter');
  await expect(story).toHaveAttribute('data-mode', 'manual');
  await expect.poll(() => storyPos(page)).toBeGreaterThan(5);
  await expect(page.locator('.pw-view--flow')).toHaveClass(/is-on/);
  await expect(page.locator('#story-5')).toBeFocused();
  await expect(story).toHaveAttribute('data-mode', 'scroll-controlled');
  await expect(five).toHaveAttribute('aria-current', 'step');
  await expect(stage(page)).toHaveAttribute('data-mode', 'offscreen'); // the hero's timer is not running meanwhile
});

test('story: reduced motion shows each step complete (no partial frames)', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: DESKTOP });
  const page = await ctx.newPage();
  await page.goto('/');
  await toStep(page, 3, 0.2);
  await expect(page.locator('[data-story]')).toHaveAttribute('data-mode', 'reduced-motion');
  await expect.poll(() => storyPos(page)).toBe(3.95);
  await expect(page.locator('.pw--story .pw-msg--out')).toBeVisible();
  await ctx.close();
});

test('pointer: light and tilt follow a mouse and settle when it leaves', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('en/');
  const hero = page.locator('.hero');
  await page.mouse.move(1100, 500);
  await page.mouse.move(1120, 520);
  await expect(hero).toHaveClass(/is-tracking/);
  await expect.poll(() => hero.evaluate(h => h.style.getPropertyValue('--mx'))).not.toBe('');
  // the headline never moves with the pointer
  const before = await page.locator('.hero h1').boundingBox();
  await page.mouse.move(300, 300);
  expect(await page.locator('.hero h1').boundingBox()).toEqual(before);
  await page.mouse.move(700, 20); // over the header: the pointer has left the hero
  await expect(hero).not.toHaveClass(/is-tracking/);
  await expect.poll(() => hero.evaluate(h => h.style.getPropertyValue('--mx'))).toBe('');
});

test('touch: no pointer effects on a touch screen', async ({ browser, browserName }) => {
  // Firefox has no isMobile emulation; touch input alone is what the product checks (pointerType).
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browserName !== 'firefox' });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.touchscreen.tap(200, 700);
  await page.waitForTimeout(300);
  expect(await page.locator('.hero').evaluate(h => h.style.getPropertyValue('--mx'))).toBe('');
  expect(await page.locator('.hero .btn-hero').evaluate(b => b.style.getPropertyValue('--bx'))).toBe('');
  await ctx.close();
});

test('scenes: a feature scene runs only while it is on screen', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('');
  const tile = page.locator('.bento__tile--a');
  await expect(tile).not.toHaveClass(/is-live/);
  await tile.scrollIntoViewIfNeeded();
  await expect(tile).toHaveClass(/is-live/);
  expect(await tile.locator('.sc-odo span').first().evaluate(e => getComputedStyle(e).animationPlayState)).toBe('running');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(tile).not.toHaveClass(/is-live/);
  expect(await tile.locator('.sc-odo span').first().evaluate(e => getComputedStyle(e).animationPlayState)).toBe('paused');
});
