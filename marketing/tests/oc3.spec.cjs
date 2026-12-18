// Owner corrections 3 (docs/blueprint/v1.0/P14/R3/OWNER-CORRECTIONS-3.md): C07 Snapchat, C08 flow network, C09 seams.
const { test, expect } = require('@playwright/test');
const data = require('../src/channels.json');

const SIZES = [{ width: 1440, height: 900 }, { width: 768, height: 1024 }, { width: 375, height: 812 }, { width: 320, height: 640 }];
const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

for (const lang of ['ar', 'en']) {
  const base = lang === 'en' ? 'en/' : '';

  test(`C07 ${lang}: Snapchat keeps its own colours and says only what it does`, async ({ page }) => {
    await page.goto(`${base}channels.html`);
    const node = page.locator('.cn-node[data-ch="snapchat"]');
    const mark = node.locator('.ch-badge');
    await mark.scrollIntoViewIfNeeded();
    // identity: official yellow, full strength, no filter; status is a separate dot
    await expect(mark).toHaveCSS('background-color', 'rgb(255, 252, 0)');
    expect(await mark.evaluate(e => [getComputedStyle(e).filter, getComputedStyle(e).opacity, getComputedStyle(e.closest('.cn-node')).opacity])).toEqual(['none', '1', '1']);
    const sizes = await page.locator('.cn-node .ch-badge').evaluateAll(es => [...new Set(es.map(e => Math.round(e.getBoundingClientRect().width)))]);
    expect(sizes).toHaveLength(1);
    // the label reads like every other channel
    const [snap, wa] = await Promise.all(['snapchat', 'whatsapp'].map(id => page.locator(`.cn-node[data-ch="${id}"] .cn-node__name`).evaluate(e => getComputedStyle(e).color)));
    expect(snap).toBe(wa);
    // function: the description and where it lands come from channels.json; never an inbox or messages claim
    const ch = data.channels.find(c => c.id === 'snapchat');
    await node.locator('button').focus();
    const info = page.locator('#cn-d-snapchat');
    await expect(info).toBeVisible();
    await expect(info).toContainText(ch.text[lang]);
    await expect(info.locator('.cn-info__to li')).toHaveText([data.destinations.referral[lang]]);
    await expect(page.locator('.cn__base path[data-ch="snapchat"]')).toHaveClass(/cn-path--referral/);
  });

  test(`C08 ${lang}: every channel is reachable by hover, keyboard, click and touch`, async ({ page }) => {
    await page.goto(`${base}channels.html`);
    const net = page.locator('[data-net]');
    await net.scrollIntoViewIfNeeded();
    const btn = id => page.locator(`.cn-node__btn[data-ch="${id}"]`);
    // hover previews and never stops the loop
    await btn('telegram').hover();
    await expect(page.locator('#cn-d-telegram')).toBeVisible();
    await expect(page.locator('.cn-node[data-ch="telegram"]')).toHaveClass(/is-on/);
    // keyboard: Tab reaches a channel and announces its description
    await btn('x').focus();
    await expect(page.locator('#cn-d-x')).toBeVisible();
    expect(await btn('x').getAttribute('aria-describedby')).toBe('cn-d-x');
    // click (or tap) continues the loop from that channel, lights its route and where it lands
    await btn('googlebusiness').click();
    await expect(btn('googlebusiness')).toHaveAttribute('aria-pressed', 'true');
    await expect(net).toHaveAttribute('data-to', 'reviews');
    await expect(page.locator('.cn__beam path[data-ch="googlebusiness"]')).toHaveClass(/is-on/);
    await expect(page.locator('.cn__out path[data-to="reviews"]')).toHaveClass(/is-on/);
    await expect(page.locator('.cn__dest li[data-to="reviews"]')).toHaveClass(/is-on/);
  });
}

for (const size of SIZES) {
  test(`C08 ${size.width}px: no circle, paths drawn from every mark into the core, nothing overlaps or overflows`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('channels.html');
    await page.locator('[data-net]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll('.cn__base path')].every(p => p.getAttribute('d') !== 'M0 0'));
    const r = await page.evaluate(() => {
      const box = e => e.getBoundingClientRect().toJSON();
      const stage = box(document.querySelector('.cn__stage'));
      return {
        nodes: [...document.querySelectorAll('.cn-node__btn')].map(box),
        dests: [...document.querySelectorAll('.cn__dest li')].map(box),
        core: box(document.querySelector('.cn__core')),
        stage,
        lengths: [...document.querySelectorAll('.cn__base path')].map(p => p.getTotalLength()),
        hscroll: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(r.hscroll).toBeLessThanOrEqual(0);
    expect(r.lengths.every(l => l > 8)).toBe(true);
    const items = [...r.nodes, ...r.dests, r.core];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) expect(overlap(items[i], items[j]), `${i}/${j}`).toBe(false);
    for (const b of items) { expect(b.left).toBeGreaterThanOrEqual(r.stage.left - 1); expect(b.right).toBeLessThanOrEqual(r.stage.right + 1); }
  });
}

test('C08: reduced motion rests on a complete frame, the active route fully lit', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('channels.html');
  await page.locator('[data-net]').scrollIntoViewIfNeeded();
  const beam = page.locator('.cn__beam path.is-on');
  await expect(beam).toHaveCount(1);
  await expect(beam).toHaveCSS('stroke-dasharray', 'none');
  await expect(page.locator('.cn-info.is-on')).toHaveCount(1);
  await ctx.close();
});

// C09: decode a screenshot in the page and measure each band boundary down the page edges: no row-to-row jump
// (a visible line) and no sudden change of slope (a Mach band). Thresholds are in summed 8-bit RGB.
for (const pg of ['', 'features.html', 'channels.html', 'pricing.html', 'about.html', 'en/', 'en/pricing.html']) {
  test(`C09 ${pg || 'home'}: every band boundary is continuous`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(pg);
    const ys = await page.evaluate(() => [...document.querySelectorAll('main>*:not(:first-child), .site-footer')].map(e => Math.round(e.getBoundingClientRect().top + scrollY)));
    for (const y of ys) {
      await page.evaluate(y => scrollTo(0, y - 400), y);
      const top = await page.evaluate(y => y - scrollY, y);
      const png = await page.screenshot({ clip: { x: 0, y: top - 100, width: 1280, height: 200 } });
      const worst = await page.evaluate(async b64 => {
        const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
        const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        let step = 0, kink = 0;
        for (const x of [6, img.width - 6]) {
          const d = g.getImageData(x, 0, 1, img.height).data, col = [];
          for (let i = 0; i < img.height; i++) col.push(d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]);
          const sl = col.slice(0, -4).map((v, i) => (col[i + 4] - v) / 4);
          for (let i = 0; i + 1 < col.length; i++) step = Math.max(step, Math.abs(col[i + 1] - col[i]));
          for (let i = 0; i + 4 < sl.length; i++) kink = Math.max(kink, Math.abs(sl[i + 4] - sl[i]));
        }
        return { step, kink };
      }, png.toString('base64'));
      expect(worst.step, `line at ${y}px`).toBeLessThan(24);
      expect(worst.kink, `bend at ${y}px`).toBeLessThan(8);
    }
  });
}

// Owner review: a phone in "desktop site" mode lays out at about 980px, between the 900px nav break and
// the old 1100px viewport rule. That rule hid the hero window's details panel while the container query
// still kept its column, so a quarter of the window stayed empty.
for (const width of [980, 1024, 1099]) {
  test(`hero window at ${width}px shows the details panel in its fourth column`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('');
    const r = await page.locator('.stage .pw').evaluate(pw => {
      const cols = getComputedStyle(pw).gridTemplateColumns.split(' ');
      const shown = [...pw.querySelectorAll('.pw-details')].filter(d => getComputedStyle(d).display !== 'none' && d.getBoundingClientRect().width > 100);
      return { cols: cols.length, last: parseFloat(cols[cols.length - 1]), shown: shown.length };
    });
    expect(r.cols).toBe(4);
    expect(r.shown).toBe(1);
  });
}
