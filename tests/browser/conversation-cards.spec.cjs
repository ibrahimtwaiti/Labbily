// P9-R2: conversation cards keep three independent zones with dense, long and mixed-language data,
// and show the real channel of each conversation (from the API) as a badge on the avatar.
const {test, expect} = require('./fixture.cjs');

async function openDenseInbox(page, language) {
  await page.goto('/app/inbox?lang=' + language);
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form [type=submit]').click();
  await expect(page.locator('.service-ticket').first()).toBeVisible();
  await page.evaluate(async () => {
    const me = await (await fetch('/api/me')).json();
    const response = await fetch('/api/__test__/inbox-fixture', {method: 'POST', headers: {'X-CSRF-Token': me.csrf, 'Content-Type': 'application/json'}, body: '{}'});
    if (!response.ok) throw Error('fixture ' + response.status);
  });
  await page.reload();
  await expect(page.locator('.service-ticket')).toHaveCount(13);
}

const overlap = (a, b) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

for (const language of ['ar', 'en']) {
  test(`cards never overlap and show the real channel in ${language}`, async ({page}, info) => {
    await openDenseInbox(page, language);
    const tickets = await page.evaluate(async () => (await fetch('/api/v2/tickets?limit=200')).json());
    const channelOf = Object.fromEntries(tickets.map(t => [t.id, t.channel]));
    expect(new Set(tickets.map(t => t.channel)).size).toBeGreaterThanOrEqual(6);
    const widths = info.project.name.includes('mobile') ? [390, 320] : [1440, 1280, 820];
    for (const width of widths) {
      await page.setViewportSize({width, height: 900});
      const rows = page.locator('.service-ticket');
      const count = await rows.count();
      for (let i = 0; i < count; i++) {
        const row = rows.nth(i);
        await row.scrollIntoViewIfNeeded();
        const [box, avatar, main, side, badge] = await Promise.all(['', ' .inbox-avatar', ' .inbox-row-main', ' .inbox-row-side', ' .inbox-avatar > .channel-badge']
          .map(s => (s ? row.locator(s.trim()) : row).boundingBox()));
        // The three zones sit side by side, and every zone stays inside the card.
        expect(overlap(avatar, main), `avatar/main row ${i} at ${width}`).toBe(false);
        expect(overlap(main, side), `main/side row ${i} at ${width}`).toBe(false);
        for (const zone of [avatar, main, side]) {
          expect(zone.x).toBeGreaterThanOrEqual(box.x - 1);
          expect(zone.x + zone.width).toBeLessThanOrEqual(box.x + box.width + 1);
          expect(zone.y + zone.height).toBeLessThanOrEqual(box.y + box.height + 1);
        }
        // Name, preview and stage do not overflow their zone (long text ellipsizes or wraps).
        expect(await row.locator('.inbox-row-main').evaluate(el => [...el.children].filter(c => c.getBoundingClientRect().width > 0).every(c => c.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1 && c.getBoundingClientRect().left >= el.getBoundingClientRect().left - 1))).toBe(true);
        // The badge is the conversation's channel from the backend, pinned over the avatar's lower edge.
        const id = await row.getAttribute('data-ticket');
        await expect(row.locator('.inbox-avatar > .channel-badge')).toHaveAttribute('data-channel', channelOf[id]);
        expect(overlap(badge, avatar)).toBe(true);
        expect(badge.y + badge.height).toBeGreaterThan(avatar.y + avatar.height - 4);
        expect(badge.width).toBeGreaterThanOrEqual(16);
        expect(badge.width).toBeLessThanOrEqual(22);
      }
      // Consecutive cards never overlap vertically (layout offsets, independent of scrolling).
      expect(await rows.evaluateAll(list => list.every((r, i) => !i || list[i - 1].offsetTop + list[i - 1].offsetHeight <= r.offsetTop + 1))).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      expect(await page.locator('.inbox-rows').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    // Accessible channel name, translated.
    const whatsapp = page.locator('.inbox-avatar > .channel-badge[data-channel=whatsapp]').first();
    await expect(whatsapp).toHaveAttribute('role', 'img');
    await expect(whatsapp).toHaveAttribute('aria-label', new RegExp(language === 'ar' ? '^واتساب' : '^WhatsApp'));
    await expect(page.locator('.inbox-avatar > .channel-badge[data-channel=instagram]').first()).toHaveAttribute('aria-label', new RegExp(language === 'ar' ? '^إنستغرام' : '^Instagram'));
  });
}

// R12 regression: opening a conversation marks it read and removes its unread count; no row may change size for that,
// whichever row is opened (CI failure on d7d92a7: the side stack, not the text, set the height of most rows).
for (const lang of ['ar', 'en']) test(`opening any conversation keeps its row size (${lang})`, async ({page}) => {
  test.skip(page.viewportSize().width < 1024, 'tablets and phones open the thread in place of the list');
  test.setTimeout(120000);
  await openDenseInbox(page, lang);
  const changed = [];
  for (let i = 0; i < 13; i++) {
    const row = page.locator('.service-ticket').nth(i);
    await row.scrollIntoViewIfNeeded();
    const main = () => page.locator('.service-ticket').nth(i).locator('.inbox-row-main').evaluate(el => el.getBoundingClientRect().width);
    const before = await row.boundingBox(), unread = await row.locator('.unread-count').count(), textWidth = await main();
    await row.click();
    await expect(page.locator('.service-ticket.active')).toHaveCount(1);
    // The outcome of opening: the active row is read (its count is gone once the list re-renders).
    if (unread) await expect(page.locator('.service-ticket.active .unread-count')).toHaveCount(0);
    const after = await page.locator('.service-ticket.active').boundingBox();
    // The text column keeps its exact width too: a wider side column re-wraps the flags only on some data.
    const after2 = await main();
    if (Math.abs(after.height - before.height) > 1 || Math.abs(after.width - before.width) > 1 || Math.abs(after2 - textWidth) > 0.5) changed.push([i, Math.round(before.height), Math.round(after.height), +textWidth.toFixed(2), +after2.toFixed(2)]);
  }
  expect(changed).toEqual([]);
});

test('selecting a card changes its look, not its size, and states are marked', async ({page}) => {
  // Below 1024px the inbox is master-detail (P8e): selecting opens the thread in place of the list.
  test.skip(page.viewportSize().width < 1024, 'tablets and phones open the thread in place of the list');
  await openDenseInbox(page, 'ar');
  const row = page.locator('.service-ticket').nth(3);
  const before = await row.boundingBox();
  await row.click();
  await expect(page.locator('.service-ticket.active')).toHaveCount(1);
  // Opening marks the ticket read, so the list re-renders the selected row once more; measure the
  // row that settles rather than a node the refresh may be replacing (null box under load).
  const sameSize = async () => { const box = await page.locator('.service-ticket.active').boundingBox();
    return !!box && Math.abs(box.width - before.width) <= 1 && Math.abs(box.height - before.height) <= 1; };
  await expect.poll(sameSize).toBe(true);
  // Unread, unassigned, needs-a-person, snoozed and AI/assigned states come from ticket data.
  await expect(page.locator('.service-ticket[data-state~=unread]').first()).toBeVisible();
  await expect(page.locator('.service-ticket[data-state~=assigned]').first()).toBeVisible();
  await expect(page.locator('.service-ticket[data-state~=human] .row-flag.human')).not.toHaveCount(0);
  await expect(page.locator('.service-ticket[data-state~=snoozed] .row-flag.snoozed')).toHaveCount(1);
  await expect(page.locator('.service-ticket .unread-count', {hasText: '99+'})).toHaveCount(1);
});
