// OC2 owner corrections: scenes driven by measured layout (docs/blueprint/v1.0/P14/R3/OWNER-CORRECTIONS-2.md).
// C02 lifecycle: the customer card stays inside its scene at every step, in RTL and LTR, on desktop and phone and after
// a resize, and the stage pill on the card names the column it rests in.
const { test, expect } = require('@playwright/test');

const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const life = page => page.locator('[data-life]').first();
/** Fake timers only move with runFor: real time spent waiting for CSS transitions must not add steps. */
const pause = async page => page.clock.pauseAt(await page.evaluate(() => Date.now() + 10));

/** Card, root and slot rects, the pill shown and the column under the card's centre, once the move has finished. */
async function atRest(page) {
  await life(page).evaluate(async root => {
    const card = root.querySelector('.sc-life__card');
    await Promise.all(card.getAnimations().map(a => a.finished.catch(() => {})));
  });
  return life(page).evaluate(root => {
    const card = root.querySelector('.sc-life__card');
    const scene = root.closest('.sc');
    const r = card.getBoundingClientRect(), s = scene.getBoundingClientRect(), o = root.getBoundingClientRect();
    const cols = [...root.querySelectorAll('.sc-life__col')];
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const under = cols.findIndex(col => { const b = col.getBoundingClientRect(); return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom; });
    const shown = [...card.querySelectorAll('.pw-pill')].filter(p => getComputedStyle(p).display !== 'none').map(p => p.dataset.s);
    return {
      inside: r.left >= s.left - 0.5 && r.right <= s.right + 0.5 && r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5
        && r.left >= o.left - 0.5 && r.right <= o.right + 0.5,
      under, shown, stage: card.dataset.stage, step: root.dataset.step, opacity: getComputedStyle(card).opacity,
    };
  });
}

for (const lang of ['ar', 'en']) {
  for (const [name, size] of Object.entries(SIZES)) {
    test(`lifecycle ${lang} ${name}: the card stays in its scene and the pill matches its column`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.clock.install();
      await page.goto(lang === 'en' ? 'en/' : '');
      await pause(page);
      await life(page).scrollIntoViewIfNeeded();
      await page.clock.runFor(20);
      await expect(life(page)).toHaveAttribute('data-step', '0');
      const seen = [];
      // two full cycles: 4 columns, the fade-out, and back to the first column
      for (let i = 0; i < 10; i++) {
        const at = await atRest(page);
        expect(at.inside, `step ${at.step} inside`).toBe(true);
        if (at.step !== '4') {
          expect(at.under, `card over column ${at.step}`).toBe(Number(at.step));
          expect(at.shown).toEqual([at.step]);
          expect(at.stage).toBe(at.step);
          seen.push(at.step);
        }
        await page.clock.runFor(at.step === '4' ? 700 : 2300);
      }
      expect(new Set(seen)).toEqual(new Set(['0', '1', '2', '3']));
      // mid-move: still inside the scene, and the pill has not jumped ahead of the card
      await page.clock.runFor(2300);
      const mid = await life(page).evaluate(root => {
        const card = root.querySelector('.sc-life__card'), s = root.closest('.sc').getBoundingClientRect();
        const r = card.getBoundingClientRect();
        return { inside: r.left >= s.left - 0.5 && r.right <= s.right + 0.5, stage: card.dataset.stage, step: root.dataset.step };
      });
      expect(mid.inside).toBe(true);
      expect(Number(mid.stage)).toBe(Number(mid.step) - 1);
    });
  }

  test(`lifecycle ${lang}: a resize re-measures the columns`, async ({ page }) => {
    await page.setViewportSize(SIZES.desktop);
    await page.clock.install();
    await page.goto(lang === 'en' ? 'en/' : '');
    await pause(page);
    await life(page).scrollIntoViewIfNeeded();
    await page.clock.runFor(2300 * 3);
    await page.setViewportSize(SIZES.phone);
    await life(page).scrollIntoViewIfNeeded();
    await expect.poll(async () => (await atRest(page)).inside).toBe(true);
    const at = await atRest(page);
    expect(at.under).toBe(Number(at.step));
  });
}

test('lifecycle: reduced motion rests the card in the first column', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('');
  await life(page).scrollIntoViewIfNeeded();
  const at = await atRest(page);
  expect(at.inside).toBe(true);
  expect(at.under).toBe(0);
  expect(at.shown).toEqual(['0']);
});

// OC2-C04: a question button shows its case at once and the loop carries on from there; nothing stops on click.
test('AI agents: a question button jumps to its case and the scene keeps playing', async ({ page }) => {
  await page.setViewportSize(SIZES.desktop);
  await page.clock.install();
  await page.goto('en/');
  await pause(page);
  const con = page.locator('[data-ai]');
  await con.scrollIntoViewIfNeeded();
  await expect(page.locator('#ai-agents')).toHaveClass(/is-live/);
  await page.clock.runFor(20);
  const hand = page.locator('[data-case-to="2"]');
  await hand.click();
  await expect(con).toHaveAttribute('data-step', '8');
  await expect(hand).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-case-to="0"]')).toHaveAttribute('aria-pressed', 'false');
  await page.clock.runFor(1200 + 1500);
  await expect(con).toHaveAttribute('data-step', '10');
  await expect(page.locator('.ai-lane--handover .ai-out')).toBeVisible();
  await page.clock.runFor(2600 + 900);
  await expect(con).toHaveAttribute('data-step', '0'); // wraps to the first case, never stops
});

// OC2-C03: the canvas lays out without overlapping nodes, every wire is drawn, and the four runs alternate.
for (const lang of ['ar', 'en']) {
  for (const [name, size] of Object.entries(SIZES)) {
    test(`workflow ${lang} ${name}: nodes do not overlap, wires join them, runs alternate`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.clock.install();
      await page.goto(lang === 'en' ? 'en/' : '');
      await pause(page);
      const wf = page.locator('[data-wf]');
      await wf.scrollIntoViewIfNeeded();
      await expect(page.locator('#automation')).toHaveClass(/is-live/);
      await page.clock.runFor(20);
      await expect(wf).toHaveAttribute('data-run', '0');
      const geo = await wf.evaluate(el => {
        const c = el.querySelector('.wf__canvas').getBoundingClientRect();
        const boxes = [...el.querySelectorAll('.wf-n')].map(n => n.getBoundingClientRect());
        const overlap = [];
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b, j) => {
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap.push([i + 1, i + j + 2]);
        }));
        const outside = boxes.filter(b => b.left < c.left - 1 || b.right > c.right + 1 || b.top < c.top - 1 || b.bottom > c.bottom + 1).length;
        const undrawn = [...el.querySelectorAll('.wf__base path')].filter(p => !(p.getAttribute('d') || '').startsWith('M')).length;
        return { overlap, outside, undrawn };
      });
      expect(geo).toEqual({ overlap: [], outside: 0, undrawn: 0 });
      const runs = new Set();
      for (let i = 0; i < 26; i++) { runs.add(await wf.getAttribute('data-run')); await page.clock.runFor(2200); }
      expect([...runs].sort()).toEqual(['0', '1', '2', '3']);
      // never more than one node running at a time
      for (let i = 0; i < 6; i++) { expect(await wf.locator('.wf-n.is-run').count()).toBeLessThanOrEqual(1); await page.clock.runFor(1250); }
    });
  }
}

// OC2-C05: the channel network keeps every channel inside its ring and lights one event at a time.
for (const [name, size] of Object.entries(SIZES)) {
  test(`channel network ${name}: channels stay apart and inside the scene, one event at a time`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.clock.install();
    await page.goto('channels.html');
    await pause(page);
    const net = page.locator('[data-net]');
    await net.scrollIntoViewIfNeeded();
    await expect(page.locator('.cn-page')).toHaveClass(/is-live/);
    await page.clock.runFor(20);
    const geo = await net.evaluate(el => {
      const vw = document.documentElement.clientWidth;
      const marks = [...el.querySelectorAll('.cn-node .ch-badge')].map(b => b.getBoundingClientRect());
      let clash = 0;
      marks.forEach((a, i) => marks.slice(i + 1).forEach(b => { if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) clash++; }));
      return { clash, outside: marks.filter(r => r.left < 0 || r.right > vw).length };
    });
    expect(geo).toEqual({ clash: 0, outside: 0 });
    for (let i = 0; i < 3; i++) {
      await expect(net.locator('.cn__events li.is-on')).toHaveCount(1);
      await expect(net.locator('.cn__beam path.is-on')).toHaveCount(1);
      await expect(net.locator('.cn__dest li.is-on')).toHaveCount(1);
      await page.clock.runFor(2000);
    }
  });
}
