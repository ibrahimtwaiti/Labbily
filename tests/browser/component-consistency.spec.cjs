// R10.6 owner directive: the modernized shared components reach their existing consumers. On representative workspace
// screens every text uses the approved faces, every field, select trigger and search box has the one control height,
// shared dropdowns keep consistent rows, a selected-option check, search, an empty state and labelled blank options.
const {test, expect} = require('./fixture.cjs');

const ROUTES = ['/app/settings?section=organization', '/app/settings?section=members', '/app/settings?section=notifications',
  '/app/settings?section=lead-forms', '/app/inbox', '/app/contacts', '/app/tasks', '/app/campaigns', '/app/workflows', '/app/agents',
  '/app/channels', '/app/settings?section=templates', '/app/settings?section=wa-widget', '/app/settings?section=webhooks'];
const CONTROLS = ".field > input:not([type=hidden],[type=checkbox],[type=radio],[type=color],[type=range],[type=file]), .v3-trigger, .studio-tools input.search, .inbox-search-field, .crm-search";

async function login(page, lang) {
  await page.goto('/login?lang=' + lang);
  await page.locator('[name=email]').fill('meta@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app');
}

for (const lang of ['ar', 'en']) test(`shared controls and faces on representative screens (${lang})`, async ({page}) => {
  test.setTimeout(120000);
  await page.emulateMedia({reducedMotion: 'reduce'});
  await login(page, lang);
  for (const route of ROUTES) {
    await page.goto(route + (route.includes('?') ? '&' : '?') + 'lang=' + lang);
    await expect(page.locator('#main')).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('#main h1').first()).toBeVisible();
    const seen = await page.evaluate(([controls]) => {
      const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('.v3-native'); };
      const faces = new Set();
      for (const el of document.querySelectorAll('#app *')) {
        if (shown(el) && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) faces.add(getComputedStyle(el).fontFamily.split(',')[0].replace(/"/g, '').trim());
      }
      const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--control-default'));
      const off = [...document.querySelectorAll('#app :is(' + controls + ')')].filter(shown)
        .filter(el => Math.abs(el.getBoundingClientRect().height - size) > 1).map(el => (el.id || el.className) + ':' + Math.round(el.getBoundingClientRect().height));
      return {faces: [...faces], off, overflow: document.documentElement.scrollWidth > innerWidth + 1};
    }, [CONTROLS]);
    expect(seen.faces.filter(f => !['Tajawal', 'Inter'].includes(f)), route).toEqual([]);
    expect(seen.off, route).toEqual([]);
    expect(seen.overflow, route).toBe(false);
  }
});

test('shared dropdown: rows, selected check, search, empty state and labelled options', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  await login(page, 'en');
  await page.goto('/app/settings?section=organization&lang=en');
  const trigger = page.locator('#settings-panel .v3-trigger').first();
  await trigger.click();
  const pop = page.locator('.v3-pop.v3-listbox-pop');
  await expect(pop).toBeVisible();
  const rows = await pop.evaluate(p => {
    const opts = [...p.querySelectorAll('.v3-option')];
    const sel = p.querySelector('.v3-option[aria-selected=true]');
    return {heights: [...new Set(opts.map(o => Math.round(o.getBoundingClientRect().height)))], blank: opts.filter(o => !o.textContent.trim()).length,
      check: sel ? getComputedStyle(sel.querySelector('[data-icon=check]')).visibility : 'none', weight: sel && getComputedStyle(sel).fontWeight,
      sheet: p.classList.contains('v3-sheet'), radius: parseFloat(getComputedStyle(p).borderTopLeftRadius), inView: p.getBoundingClientRect().bottom <= innerHeight + .5};
  });
  expect(rows.blank).toBe(0);
  expect(rows.check).toBe('visible');
  expect(rows.weight).toBe('500');
  // R12.1: option rows take the 32px default control height (44px in a touch sheet).
  expect(Math.min(...rows.heights)).toBeGreaterThanOrEqual(rows.sheet ? 44 : 32);
  expect(rows.radius).toBe(rows.sheet ? 14 : 12);   // a phone shows the list as a bottom sheet with the overlay radius
  expect(rows.inView).toBe(true);
  const search = pop.locator('.v3-search input');
  if (await search.count()) {
    await search.fill('zzzz-no-such-option');
    await expect(pop.locator('.v3-empty')).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
