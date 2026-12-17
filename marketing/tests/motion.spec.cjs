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
    await page.clock.runFor(1700); // 3 it is opened; the AI agent reads it (OC2-C04)
    await expect(s).toHaveAttribute('data-view', 'a');
    await expect(page.locator('.pw--live [data-row="a"]')).toHaveClass(/is-sel/);
    await expect(part(page, 'a', '.pw-ai')).toBeVisible();
    await expect(page.locator('.ev--ai[data-part="a"]')).toBeVisible();
    // "Unassigned" must not stay visible once the agent owns it (R2 regression)
    await expect(part(page, 'a', '.pw-thread__head .pw-pick--none')).toBeHidden();
    await expect(part(page, 'a', '.pw-thread__head .pw-pick--ai')).toBeVisible();
    await page.clock.runFor(1800); // 4 the agent writes
    await expect(part(page, 'a', '.pw-typing--ai')).toBeVisible();
    await expect(part(page, 'a', '.pw-ai')).toBeHidden();
    await page.clock.runFor(2000 + 2400); // 6 automatic reply from an approved answer
    await expect(part(page, 'a', '.pw-msg--ai')).toBeVisible();
    await expect(part(page, 'a', '.pw-typing--ai')).toBeHidden();
    await page.clock.runFor(1800); // 7 read, the customer answers, and the stage moves
    await expect(part(page, 'a', '.pw-state[data-state="read"]')).toBeVisible();
    await expect(page.locator('.ev--stage[data-part="a"]')).toBeVisible();
    await page.clock.runFor(2200); // 8 a smart follow-up is scheduled, in the thread, the panel and the event
    await expect(part(page, 'a', '.pw-sys--follow')).toBeVisible();
    await expect(page.locator('.ev--follow[data-part="a"]')).toBeVisible();
    await page.clock.runFor(3400); // 9 resolved
    await expect(s).toHaveAttribute('data-beat', '9');
    await expect(count).toHaveText('12');
    await page.clock.runFor(2800); // next conversation, B; A stays open until B is opened
    await expect(s).toHaveAttribute('data-scn', 'b');
    await expect(s).toHaveAttribute('data-view', 'a');
    await expect(page.locator('.ev--follow')).toBeHidden();
    await page.clock.runFor(3600); // B 3: opened, the agent reads it
    await expect(s).toHaveAttribute('data-view', 'b');
    await expect(part(page, 'b', '')).toHaveCount(2); // thread and details of B, those of A hidden
    await expect(part(page, 'a', '.pw-msgs')).toBeHidden();
    await page.clock.runFor(1800); // B 4: the customer asked for a person, so the agent hands over
    await expect(part(page, 'b', '.pw-sys--handover')).toBeVisible();
    await expect(page.locator('.ev--handover[data-part="b"]')).toBeVisible();
    await expect(part(page, 'b', '.pw-thread__head .pw-pick--ai')).toBeHidden();
    await page.clock.runFor(2000 + 2400 + 1800 + 2200); // B 8: the teammate replied; a task is shown
    await expect(page.locator('.ev--task[data-part="b"]')).toBeVisible();
    await page.clock.runFor(12000);
    await expect(s).toHaveAttribute('data-scn', 'a');
    expect(await page.evaluate(() => window.__noReload)).toBe(true);
  });
}

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';
  for (const vp of [DESKTOP, { width: 390, height: 844 }]) {
    test(`hero ${lang} ${vp.width}: no motion control in the design, the loop runs on its own`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto(base);
      await expect(stage(page)).toHaveAttribute('data-mode', 'autoplay');
      await expect(page.locator('.hero button, .motion-toggle')).toHaveCount(0);
      // the only motion control is the keyboard one beside the skip link: off screen until focused
      await expect(page.locator('[data-motion-toggle]')).toHaveCount(1);
      await expect(page.locator('[data-motion-toggle]')).not.toBeInViewport();
    });
  }
}

test('hero: WCAG 2.2.2 keyboard control beside the skip link pauses everything, and the choice is remembered', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(DESKTOP);
  await page.goto('en/');
  const s = stage(page);
  await toLoopStart(page);
  await page.clock.runFor(5500);
  await expect(s).toHaveAttribute('data-beat', '4');
  const btn = page.locator('[data-motion-toggle]');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip').first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(btn).toBeFocused();
  await expect(btn).toBeInViewport(); // shown while it has focus, like the skip link
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Space');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect(btn).toContainText('Play motion');
  await expect(s).toHaveAttribute('data-mode', 'paused');
  await expect(page.locator('html')).toHaveClass(/motion-paused/);
  expect(await page.locator('.hero__light i').first().evaluate(e => getComputedStyle(e).animationPlayState)).toBe('paused');
  await page.clock.runFor(30000);
  await expect(s).toHaveAttribute('data-beat', '4');
  await page.keyboard.press('Space');
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
  await page.clock.runFor(1950); // the remaining time of beat 4 (5400 -> 7400), not a restart
  await expect(s).toHaveAttribute('data-beat', '5');
  // a pause is remembered on the next visit, and released the same way
  await btn.focus();
  await page.keyboard.press('Space');
  await page.reload();
  await expect(stage(page)).toHaveAttribute('data-mode', 'paused');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await btn.focus();
  await page.keyboard.press('Space');
  await expect(stage(page)).toHaveAttribute('data-mode', 'autoplay');
  expect(await page.evaluate(() => localStorage.getItem('labbily-motion'))).toBeNull();
});

test('hero: hovering, moving the mouse, clicking and the end of a cycle never stop the loop', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(DESKTOP);
  await page.goto('en/');
  const s = stage(page);
  await toLoopStart(page);
  const box = await s.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 3);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator('.hero h1').click();
  await page.clock.runFor(5500);
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
  await expect(s).toHaveAttribute('data-beat', '4');
  // through two cycle ends (A -> B -> A) with the pointer resting on the stage
  await page.clock.runFor(14500);
  await expect(s).toHaveAttribute('data-scn', 'b');
  await page.clock.runFor(20000);
  await expect(s).toHaveAttribute('data-scn', 'a');
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
});

test('hero: starts with the first visible pixel and stops only when fully out of view', async ({ page }) => {
  await page.clock.install();
  await page.setViewportSize(DESKTOP);
  await page.goto('');
  const s = stage(page);
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
  // instant: the page scrolls smoothly, and a second smooth scroll would start from mid-animation
  await s.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().bottom - 12, behavior: 'instant' })); // 12 px still on screen
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
  await page.evaluate(() => window.scrollBy({ top: 40, behavior: 'instant' })); // fully out
  await expect(s).toHaveAttribute('data-mode', 'offscreen');
  await page.evaluate(() => window.scrollBy({ top: -40, behavior: 'instant' })); // back by a few pixels
  await expect(s).toHaveAttribute('data-mode', 'autoplay');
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
  test(`hero ${lang}: reduced motion shows one complete, still state and no motion control`, async ({ browser }) => {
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
  const shown = await pills.evaluateAll(els => els.filter(e => getComputedStyle(e).display !== 'none' && getComputedStyle(e).opacity !== '0').length);
  expect(shown).toBe(1);
  // OC2: the larger scenes rest on a complete frame: an AI outcome, a sent follow-up step, a finished run, one channel event
  await page.locator('#ai-agents').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-ai]')).toHaveAttribute('data-step', '2');
  await expect(page.locator('.ai-lane[data-c="0"] .ai-out')).toHaveCSS('opacity', '1');
  await expect(page.locator('[data-fu]')).toHaveAttribute('data-step', '3');
  await page.locator('#automation').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-wf] .wf-n.is-done')).not.toHaveCount(0);
  await page.locator('.channels-band').scrollIntoViewIfNeeded();
  await expect(page.locator('.cn__events li.is-on')).toHaveCount(1);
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

test('scenes: run from the first visible pixel, stop only fully out of view or in a hidden tab, then resume', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('');
  const tile = page.locator('.bento__tile--a');
  await tile.evaluate(el => window.scrollBy({ top: el.getBoundingClientRect().top - innerHeight + 12, behavior: 'instant' })); // 12 px on screen
  await expect(tile).toHaveClass(/is-live/);
  const hide = h => page.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await hide(true);
  await expect(tile).not.toHaveClass(/is-live/);
  await hide(false);
  await expect(tile).toHaveClass(/is-live/);
  await page.locator('.channels-band').hover(); // pointer over a scene does not stop it
  await expect(page.locator('.channels-band')).toHaveClass(/is-live/);
});

test('loops: every looping animation ends where it starts, or the difference cannot be seen at the loop point', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto('');
  const jumps = await page.evaluate(() => document.getAnimations()
    .filter(a => a.effect.getComputedTiming().iterations === Infinity && a.effect.getComputedTiming().direction === 'normal')
    .flatMap(a => {
      const k = a.effect.getKeyframes();
      const f = k.find(x => x.computedOffset === 0), l = [...k].reverse().find(x => x.computedOffset === 1);
      if (!f || !l) return [];
      return Object.keys(f).filter(p => !['offset', 'computedOffset', 'easing', 'composite'].includes(p) && p in l && f[p] !== l[p]).map(p => `${a.animationName}:${p}`);
    }));
  // each allowed difference is invisible when the cycle restarts:
  const HIDDEN = {
    'sc-beam:transform': 'the light is outside its clipped link at both ends',
    'sc-in-5:transform': 'opacity is 0 at both ends',
    'sc-ping:transform': 'opacity is 0 at both ends',
    'sc-check:backgroundColor': 'its task card (sc-in-5, same 5 s) is at opacity 0',
    'sc-check:boxShadow': 'its task card (sc-in-5, same 5 s) is at opacity 0',
    'sc-strike:backgroundSize': 'its task card (sc-in-5, same 5 s) is at opacity 0',
    'wf-beam:strokeDashoffset': 'the offset moves by exactly one dash period (14 + 400)',
    'ev-spin:transform': 'a full turn of the agent spinner: 0deg and 360deg are the same angle',
    'cn-beam:strokeDashoffset': 'the offset moves by exactly one dash period (16 + 100)',
    'beam-turn:--beam-a': '0deg and 360deg are the same angle (listed by Firefox and WebKit only)',
    'sc-arrive:backgroundColor': 'opacity is 0 at both ends (listed by Firefox and WebKit only)',
  };
  expect([...new Set(jumps)].filter(j => !HIDDEN[j])).toEqual([]);
});
