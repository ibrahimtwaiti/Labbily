const { test, expect } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.resolve(__dirname, '../src/pages/channels.mjs')).href);
const site = () => import(pathToFileURL(path.resolve(__dirname, '../src/site.mjs')).href);

test('channels data: no channel is marked commercially available without an announcement', async () => {
  const { data } = await load();
  expect(data.channels.length).toBeGreaterThan(0);
  for (const ch of data.channels) {
    expect(['not_announced', 'available']).toContain(ch.commercial);
    expect(['ready', 'blocked', 'not_messaging']).toContain(ch.code);
    expect(ch.text.ar && ch.text.en).toBeTruthy();
  }
  expect(data.channels.filter(ch => ch.commercial === 'available')).toEqual([]);
  expect(data.channels.map(c => c.id)).not.toContain('x'); // re-verify after P13
});

test('channels render: empty list shows the empty state, never a card', async () => {
  const { channelList } = await load();
  const { context, PAGES } = await site();
  for (const lang of ['ar', 'en']) {
    const html = channelList(context(lang, PAGES[2]), []);
    expect(html).toContain('data-channels-empty');
    expect(html).not.toContain('class="channel"');
  }
});

test('channels render: an announced channel removes the notice and says Available', async () => {
  const { channelList, data } = await load();
  const { context, PAGES } = await site();
  const html = channelList(context('en', PAGES[2]), [{ ...data.channels[0], commercial: 'available' }]);
  expect(html).not.toContain('class="notice"');
  expect(html).toContain('>Available<');
});

for (const base of ['', 'en/']) {
  test(`channels page ${base || 'ar'}: notice, no logos, statuses`, async ({ page }) => {
    await page.goto(base + 'channels.html');
    await expect(page.locator('.notice')).toBeVisible();
    await expect(page.locator('.channel')).toHaveCount(6);
    await expect(page.locator('.channels img')).toHaveCount(0);
    await expect(page.locator('[data-channel="snapchat"]')).toContainText(base ? 'No messaging' : 'لا تدعم المراسلة');
    await expect(page.locator('h1')).toHaveCount(1);
  });
}
