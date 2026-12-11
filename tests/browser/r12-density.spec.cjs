const fs = require('node:fs');
const path = require('node:path');
const {test, expect} = require('./fixture.cjs');
// R12 D / R12.1: workspace density at 100% zoom. The same seeded data is measured at 1440x900 and 1920x1080; the numbers are
// written to qa-reports/ (ignored) for the before/after table in ROLLOUT-REPORT §R12, and the compact bounds are asserted.
const LABEL = process.env.R12_LABEL || 'current';

async function login(page, email, path) {
  await page.goto('/login?lang=en');
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app**');
  if (path) await page.goto(path);
}
const box = (page, selector) => page.evaluate(s => {const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height)}}, selector);
const style = (page, selector, prop) => page.evaluate(([s, p]) => {const el = document.querySelector(s); return el ? getComputedStyle(el)[p] : null}, [selector, prop]);

async function measure(page, width, height) {
  await page.setViewportSize({width, height});
  const m = {};
  // Inbox: rail, list, thread, details; rows and how many are fully visible; composer; text sizes.
  await page.goto('/app/inbox?lang=en');
  await expect(page.locator('.service-ticket')).toHaveCount(13);
  await page.locator('.service-ticket').first().click();
  await expect(page.locator('.customer-context, .inbox-thread, .thread').first()).toBeVisible();
  Object.assign(m, await page.evaluate(() => {
    const w = s => {const el = document.querySelector(s); return el ? Math.round(el.getBoundingClientRect().width) : null};
    const list = document.querySelector('.inbox-list .service-tickets, .inbox-list ul, #service-tickets') || document.querySelector('.inbox-list');
    const lb = list.getBoundingClientRect();
    const rows = [...document.querySelectorAll('.service-ticket')];
    const visible = rows.filter(r => {const b = r.getBoundingClientRect(); return b.top >= lb.top - 1 && b.bottom <= Math.min(lb.bottom, innerHeight) + 1}).length;
    const composer = document.querySelector('.composer, form.reply, #reply-form, .service-composer');
    const bubble = document.querySelector('.message p, .bubble, .msg-text, .message');
    const panes = [...document.querySelector('.inbox').children].filter(c => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 0);
    const thread = panes[1];
    return {rail: w('.ws-rail'), inboxList: w('.inbox-list'), inboxThread: thread ? Math.round(thread.getBoundingClientRect().width) : null, inboxDetails: w('.customer-context'),
      convRow: Math.round(rows[0].getBoundingClientRect().height), visibleRows: visible,
      composerH: composer ? Math.round(composer.getBoundingClientRect().height) : null,
      rowName: getComputedStyle(document.querySelector('.inbox-row-name')).fontSize, messageText: bubble ? getComputedStyle(bubble).fontSize : null,
      inboxBottomGap: Math.round(innerHeight - document.querySelector('.inbox').getBoundingClientRect().bottom),
      inboxOverflow: document.documentElement.scrollWidth > innerWidth + 1};
  }));
  // Settings › General: tree, centred stack, controls, card padding, heading and label sizes.
  await page.goto('/app/settings?section=organization&lang=en');
  await expect(page.locator('.cx-card').first()).toBeVisible();
  Object.assign(m, await page.evaluate(() => {
    const q = s => document.querySelector(s), r = s => q(s)?.getBoundingClientRect();
    const cs = (s, p) => q(s) ? getComputedStyle(q(s))[p] : null;
    return {tree: Math.round(r('.cx-side').width), stack: Math.round(r('#settings-panel').width), contentPad: cs('.cx-content', 'paddingTop'),
      control: Math.round(r('.cx-field input').height), button: Math.round(r('.cx-btn').height), cardPad: cs('.cx-card', 'paddingTop'),
      treeRow: Math.round(r('.cx-row').height), pageTitle: cs('.cx-title h1', 'fontSize'), cardTitle: cs('.cx-card h2', 'fontSize'),
      label: cs('.cx-field > label', 'fontSize'), body: cs('.cx-field input', 'fontSize'), settingsOverflow: document.documentElement.scrollWidth > innerWidth + 1};
  }));
  // Contacts table rows and the task drawer width.
  await page.goto('/app/contacts?lang=en');
  await page.locator('table tbody tr, .contact-row, .crm-row').first().waitFor({timeout: 10000}).catch(() => {});
  m.tableRow = (await box(page, 'table tbody tr'))?.h ?? null;
  await page.goto('/app/tasks?lang=en');
  await page.locator('#add-task').click();
  await page.locator('dialog[open]').first().waitFor();
  // Resting geometry: measured after the drawer's opening animation has finished.
  await page.locator('dialog[open]').first().evaluate(d => Promise.all(d.getAnimations({subtree: true}).map(a => a.finished)));
  m.taskDrawer = (await box(page, 'dialog[open]'))?.w ?? null;
  m.drawerControl = await page.evaluate(() => Math.round(document.querySelector('dialog[open] input:not([type=checkbox]):not([type=hidden])')?.getBoundingClientRect().height || 0));
  await page.keyboard.press('Escape');
  // Account popover.
  await page.locator('.profile-dock summary').click();
  m.accountMenu = (await box(page, '.profile-menu'))?.w ?? null;
  m.bodyFont = await style(page, 'body', 'fontSize');
  return m;
}

test('R12 density geometry at 1440x900 and 1920x1080 (en, light)', async ({page}, info) => {
  test.skip(info.project.name !== 'chromium-desktop', 'geometry is measured on the desktop engine');
  await login(page, 'service@example.test', '/app/inbox?lang=en');
  await expect(page.locator('.service-ticket').first()).toBeVisible();
  await page.evaluate(async () => {
    const me = await (await fetch('/api/me')).json();
    const response = await fetch('/api/__test__/inbox-fixture', {method: 'POST', headers: {'X-CSRF-Token': me.csrf, 'Content-Type': 'application/json'}, body: '{}'});
    if (!response.ok) throw Error('fixture ' + response.status);
  });
  const out = {};
  for (const [w, h] of [[1440, 900], [1920, 1080]]) out[`${w}x${h}`] = await measure(page, w, h);
  fs.mkdirSync(path.resolve(__dirname, '../../qa-reports'), {recursive: true});
  fs.writeFileSync(path.resolve(__dirname, `../../qa-reports/r12-geometry-${LABEL}.json`), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
  for (const [size, m] of Object.entries(out)) {
    const px = v => parseFloat(v);
    // R12.1 compact density (owner targets): rail 44, settings menu 184-192, controls 30-32, inbox list 248 and details
    // 264, conversation row 78-80, table row 40-42, task drawer 480, page title 18, body 12-13.
    expect(m.rail, size).toBe(44);
    expect(m.tree).toBeGreaterThanOrEqual(184); expect(m.tree).toBeLessThanOrEqual(192);
    expect(m.stack).toBeGreaterThanOrEqual(600); expect(m.stack).toBeLessThanOrEqual(640);
    expect(m.control).toBeGreaterThanOrEqual(30); expect(m.control).toBeLessThanOrEqual(32);
    expect(m.button).toBeLessThanOrEqual(32); expect(m.treeRow).toBeLessThanOrEqual(30);
    expect(m.inboxList).toBe(248); expect(m.inboxDetails).toBe(264);
    expect(m.convRow).toBeGreaterThanOrEqual(78); expect(m.convRow).toBeLessThanOrEqual(80);
    expect(m.tableRow).toBeGreaterThanOrEqual(40); expect(m.tableRow).toBeLessThanOrEqual(42);
    expect(m.taskDrawer).toBe(480); expect(m.accountMenu).toBeLessThanOrEqual(296);
    // Legibility floor: message text 13-14px, body 12-13px, labels 12px+, page title 18px.
    expect(px(m.messageText)).toBeGreaterThanOrEqual(13); expect(px(m.body)).toBeGreaterThanOrEqual(12); expect(px(m.body)).toBeLessThanOrEqual(13);
    expect(px(m.label)).toBeGreaterThanOrEqual(12); expect(px(m.pageTitle)).toBe(18);
    // The inbox still ends at the viewport bottom and nothing scrolls sideways.
    expect(m.inboxBottomGap).toBe(0); expect(m.inboxOverflow || m.settingsOverflow).toBe(false);
  }
  expect(out['1440x900'].visibleRows).toBeGreaterThanOrEqual(8);
});
