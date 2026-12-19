// R10 owner directive: the shared components themselves (fields, selects, dropdowns, drawer, rich text, date/time picker)
// render in the approved faces and weights, at consistent sizes, with one visible focus ring, in both directions, both
// themes and on phone/tablet/desktop; the task drawer and the picker keep scheduling, timezone and contact behaviour.
const {test, expect} = require('./fixture.cjs');

// The browser runs in New York; the organization keeps Asia/Riyadh: times must follow the organization (DST included).
test.use({timezoneId: 'America/New_York'});

async function login(page, lang) {
  await page.goto('/login?lang=' + lang);
  await page.locator('[name=email]').fill('meta@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app');
}
async function useTheme(page, theme) {
  if ((await page.locator('html').getAttribute('data-theme')) !== theme) await page.locator('.theme-control:visible').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}
async function openDrawer(page, lang, theme = 'light') {
  await page.emulateMedia({reducedMotion: 'reduce', colorScheme: theme});
  await login(page, lang);
  await page.goto('/app/tasks?lang=' + lang);
  await useTheme(page, theme);
  await page.locator('#add-task').click();
  const drawer = page.locator('dialog.v3-drawer[open]');
  await expect(drawer.locator('.rich-area')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return drawer;
}
// WCAG relative luminance contrast of two computed rgb() colours (evaluated in the page).
const CONTRAST = `(a,b)=>{const L=c=>{const [r,g,b_]=c.match(/[\\d.]+/g).slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b_};const x=L(a),y=L(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}`;

for (const lang of ['ar', 'en']) for (const theme of ['light', 'dark']) {
  test(`task drawer: faces, weights, sizes, focus and fixed header/footer (${lang}, ${theme})`, async ({page}, info) => {
    const touch = info.project.name.includes('mobile');
    const drawer = await openDrawer(page, lang, theme);
    const face = lang === 'ar' ? 'Tajawal' : 'Inter';
    const m = await page.evaluate(([contrast]) => {
      const ratio = eval(contrast), d = document.querySelector('dialog.v3-drawer[open]'), cs = el => getComputedStyle(el);
      const first = el => cs(el).fontFamily.split(',')[0].replace(/"/g, '').trim();
      const pick = s => d.querySelector(s);
      const controls = [...d.querySelectorAll('.field > input:not([type=hidden]), .v3-trigger')].filter(el => el.getBoundingClientRect().height && !el.closest('[hidden]'));
      const surface = cs(d).backgroundColor;
      return {
        loaded: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '') + ' ' + f.weight),
        faces: ['input[name=title]', 'label.field', '.v3-trigger', 'h2', 'h3', '[type=submit]', '.rich-area', '.rich-tool'].map(s => first(pick(s))),
        weights: {input: cs(pick('input[name=title]')).fontWeight, trigger: cs(pick('.v3-trigger')).fontWeight, label: cs(pick('label.field')).fontWeight,
          submit: cs(pick('[type=submit]')).fontWeight, h2: cs(pick('h2')).fontWeight, h3: cs(pick('h3')).fontWeight, body: cs(pick('.rich-area')).fontWeight},
        heights: controls.map(el => Math.round(el.getBoundingClientRect().height)),
        radii: controls.map(el => parseFloat(cs(el).borderTopLeftRadius)),
        edges: controls.map(el => ratio(cs(el).borderTopColor, surface)),
        surfaces: [...new Set(controls.map(el => cs(el).backgroundColor))], surface,
        width: d.getBoundingClientRect().width
      };
    }, [CONTRAST]);
    // R10.1: the approved faces are loaded and used inside the drawer (a portaled layer), at 400/500/700.
    expect(m.loaded).toEqual(expect.arrayContaining(lang === 'ar' ? ['Tajawal 400', 'Tajawal 500', 'Tajawal 700'] : ['Inter 100 900']));
    expect(m.loaded.filter(f => /Noto|Jakarta|IBM Plex/.test(f))).toEqual([]);
    expect(m.faces).toEqual(Array(8).fill(face));
    expect(m.weights).toEqual({input: '400', trigger: '400', label: '500', submit: '500', h2: '700', h3: '700', body: '400'});
    // R12.1: one control height (32px desktop, 44px touch), 8-10px corners, theme surface, a boundary of 3:1 or more.
    for (const h of m.heights) touch ? expect(h).toBeGreaterThanOrEqual(44) : expect(h).toBe(32);
    for (const r of m.radii) { expect(r).toBeGreaterThanOrEqual(8); expect(r).toBeLessThanOrEqual(10); }
    for (const c of m.edges) expect(c).toBeGreaterThanOrEqual(3);
    expect(m.surfaces).toEqual([m.surface]);

    // One focus ring on a field and on a custom trigger: 2px, drawn over the border, 3:1 or more, no second ring.
    const ring = () => page.evaluate(([contrast]) => {
      const el = document.activeElement, c = getComputedStyle(el), bg = getComputedStyle(document.querySelector('dialog.v3-drawer[open]')).backgroundColor;
      return {cls: el.className, match: el.matches(':focus-visible'), style: c.outlineStyle, width: parseFloat(c.outlineWidth), offset: parseFloat(c.outlineOffset), shadow: c.boxShadow, contrast: eval(contrast)(c.outlineColor, bg)};
    }, [CONTRAST]);
    await drawer.locator('[name=title]').focus();
    const field = await ring();
    await page.keyboard.press('Shift+Tab');            // back to the priority select's trigger
    const select = await ring();
    expect(select.cls).toContain('v3-trigger');
    for (const r of [field, select]) {
      expect(r.match).toBe(true);
      expect(r.style).toBe('solid');
      expect(r.width).toBe(2);
      expect(r.offset).toBeLessThanOrEqual(0);
      expect(r.shadow).toBe('none');
      expect(r.contrast).toBeGreaterThanOrEqual(3);
    }

    // R12 D: 480-520px beside the page on wide screens, full width on phones; header and footer stay put while the body scrolls.
    const vw = page.viewportSize().width;
    if (vw > 760) { expect(m.width).toBeGreaterThanOrEqual(480); expect(m.width).toBeLessThanOrEqual(520); } else expect(Math.round(m.width)).toBe(vw);
    const head = await drawer.locator('.v3-drawer-head').boundingBox(), foot = await drawer.locator('.v3-drawer-foot').boundingBox();
    // Only the body scrolls: the dialog itself never does (on phones the sheet is capped at 92% of the screen).
    const scroll = await drawer.evaluate(d => { const body = d.querySelector('.v3-drawer-body'); const r = {dialog: d.scrollHeight - d.clientHeight, body: body.scrollHeight - body.clientHeight}; body.scrollTop = body.scrollHeight; return r; });
    expect(scroll.dialog).toBeLessThanOrEqual(1);
    if (page.viewportSize().height < 1000) expect(scroll.body).toBeGreaterThan(0);
    expect(await drawer.locator('.v3-drawer-head').boundingBox()).toEqual(head);
    expect(await drawer.locator('.v3-drawer-foot').boundingBox()).toEqual(foot);
    expect(foot.y + foot.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
    await expect(drawer.locator('[type=submit]')).toBeInViewport();
    // Sections in the requested order; type and priority share one row; the Google Calendar state is honest.
    await expect(drawer.locator('h3')).toHaveText(lang === 'ar' ? ['التفاصيل', 'الموعد', 'الفريق', 'تقويم Google'] : ['Details', 'Scheduling', 'Team', 'Google Calendar']);
    if (vw > 480) {
      const [k, p] = [await drawer.locator('[name=kind]').locator('xpath=ancestor::label[1]').boundingBox(), await drawer.locator('[name=priority]').locator('xpath=ancestor::label[1]').boundingBox()];
      expect(Math.abs(k.y - p.y)).toBeLessThan(1);
      expect(Math.abs(k.width - p.width)).toBeLessThan(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}

for (const lang of ['ar', 'en']) {
  test(`date and time picker: geometry, cancel, apply and organization time (${lang})`, async ({page}, info) => {
    const drawer = await openDrawer(page, lang);
    const due = drawer.locator('[name=due_at]');
    await due.fill('2027-03-10T09:00');
    const trigger = drawer.locator('.v3-date', {has: page.locator('[name=due_at]')}).locator('.v3-trigger');
    await trigger.click();
    const pop = page.locator('.v3-pop.v3-dt');
    await expect(pop).toBeVisible();
    const g = await page.evaluate(() => {
      const box = el => { const r = el.getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height}; };
      const p = document.querySelector('.v3-pop.v3-dt'), cs = getComputedStyle(p);
      const days = [...p.querySelectorAll('.v3-day')].map(box);
      let overlap = 0;
      for (let i = 0; i < days.length; i++) for (let j = i + 1; j < days.length; j++) {
        const a = days[i], b = days[j];
        if (a.x < b.x + b.w - .5 && b.x < a.x + a.w - .5 && a.y < b.y + b.h - .5 && b.y < a.y + a.h - .5) overlap++;
      }
      const cols = [...p.querySelectorAll('.v3-col:not(.v3-period)')];
      return {pop: box(p), trigger: box(document.querySelector('.v3-date .v3-trigger')), cal: p.querySelector('.v3-cal') && box(p.querySelector('.v3-cal')),
        time: box(p.querySelector('.v3-time')), overlap, sheet: p.classList.contains('v3-sheet'), radius: parseFloat(cs.borderTopLeftRadius), shadow: cs.boxShadow,
        scrolls: cols.map(c => c.scrollHeight > c.clientHeight), selected: getComputedStyle(p.querySelector('.v3-day.selected')).backgroundColor,
        action: getComputedStyle(document.body).getPropertyValue('--action').trim(), vw: innerWidth, vh: innerHeight, zone: p.querySelector('.v3-zone')?.textContent.trim(),
        weekdays: [...p.querySelectorAll('.v3-grid th')].map(th => th.textContent.trim()), headBg: getComputedStyle(p.querySelector('.v3-grid th')).backgroundColor,
        timeBg: getComputedStyle(p.querySelector('.v3-col [role=option].selected')).backgroundColor};
    });
    // Inside the viewport, never over its own trigger, calendar on the reading-start side, independent hour/minute columns.
    expect(g.pop.x).toBeGreaterThanOrEqual(0);
    expect(g.pop.y).toBeGreaterThanOrEqual(0);
    expect(g.pop.x + g.pop.w).toBeLessThanOrEqual(g.vw + .5);
    expect(g.pop.y + g.pop.h).toBeLessThanOrEqual(g.vh + .5);
    expect(g.overlap).toBe(0);
    expect(g.scrolls).toEqual([true, true]);
    expect(g.zone).toBeTruthy();
    // Readable localized weekdays on the popover surface; selected time solid like the selected day.
    if (lang === 'en') expect(g.weekdays).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    else expect(g.weekdays).toHaveLength(7);
    expect(g.headBg).toBe('rgba(0, 0, 0, 0)');
    expect(g.timeBg).toBe(g.selected);
    expect(g.selected).toBe(g.action === '#FFFFFF' ? 'rgb(255, 255, 255)' : 'rgb(23, 23, 23)');
    if (!g.sheet) {
      const t = g.trigger;
      expect(g.pop.y >= t.y + t.h || g.pop.y + g.pop.h <= t.y).toBe(true);
      expect(g.radius).toBeGreaterThanOrEqual(12);
      expect(g.radius).toBeLessThanOrEqual(16);
      expect(g.shadow).not.toBe('none');
      if (lang === 'ar') expect(g.cal.x).toBeGreaterThan(g.time.x); else expect(g.cal.x).toBeLessThan(g.time.x);
    }

    // Cancel restores the original value.
    await pop.locator('.v3-day[data-day="20"]').click();
    await pop.locator('[data-act=cancel]').click();
    await expect(pop).toHaveCount(0);
    await expect(due).toHaveValue('2027-03-10T09:00');

    // Apply commits: 15 March 2027 (after the US clock change) at 3:30 PM on the organization's clock.
    await trigger.click();
    await pop.locator('.v3-day[data-day="15"]').click();
    await pop.locator('[data-col=h] [data-v="3"]').click();
    await pop.locator('[data-col=m] [data-v="30"]').click();
    await pop.locator('[data-col=p] [data-v="1"]').click();
    await pop.locator('[data-act=apply]').click();
    await expect(due).toHaveValue('2027-03-15T15:30');
    await drawer.locator('[name=title]').fill('Picker check ' + lang);
    await drawer.locator('[type=submit]').click();
    await expect(drawer).toHaveCount(0);
    // The stored instant is that wall time in the organization's zone, whatever the browser's zone.
    const stored = await page.evaluate(async title => {
      const rows = await (await fetch('/api/tasks?scope=team')).json();
      const task = rows.find(r => r.title === title);
      const f = new Intl.DateTimeFormat('en-CA', {timeZone: me.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
      const p = Object.fromEntries(f.formatToParts(new Date(task.due_at)).map(x => [x.type, x.value]));
      return {id: task.id, wall: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`, zone: me.timezone, browser: Intl.DateTimeFormat().resolvedOptions().timeZone};
    }, 'Picker check ' + lang);
    expect(stored.browser).toBe('America/New_York');
    expect(stored.zone).not.toBe('America/New_York');
    expect(stored.wall).toBe('2027-03-15T15:30');
  });
}

test('picker near the bottom of a short screen flips above its trigger and stays on screen', async ({page}, info) => {
  test.skip(info.project.name.includes('mobile'), 'phones use the bottom sheet, covered above');
  await page.setViewportSize({width: 1280, height: 620});
  const drawer = await openDrawer(page, 'en');
  const trigger = drawer.locator('.v3-date', {has: page.locator('[name=due_at]')}).locator('.v3-trigger');
  // Bring the date field to the lower edge of the drawer body.
  await trigger.evaluate(el => { const body = el.closest('.v3-drawer-body'); body.scrollTop = Math.max(0, el.offsetTop - body.clientHeight + 120); });
  await trigger.click();
  const pop = page.locator('.v3-pop.v3-dt');
  await expect(pop).toBeVisible();
  const [p, t] = [await pop.boundingBox(), await trigger.boundingBox()];
  expect(p.y).toBeGreaterThanOrEqual(0);
  expect(p.y + p.height).toBeLessThanOrEqual(620.5);
  expect(p.y + p.height <= t.y || p.y >= t.y + t.height).toBe(true);
  await expect(pop.locator('[data-act=apply]')).toBeInViewport();
});

test('contact search and selection, reminders switch and reopening keep the values', async ({page}) => {
  const drawer = await openDrawer(page, 'en');
  const name = 'Rania R10 ' + Math.random().toString(36).slice(2, 7);
  const phone = '+9665' + String(Math.floor(1e7 + Math.random() * 8e7));
  const created = await page.evaluate(async ([name, phone]) => (await fetch('/api/contacts', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSRF-Token': me.csrf}, body: JSON.stringify({name, phone})})).status, [name, phone]);
  expect(created).toBe(201);
  await page.keyboard.press('Escape');
  await page.locator('#add-task').click();
  const d = page.locator('dialog.v3-drawer[open]');
  await d.locator('[name=title]').fill('Contact check');
  const contact = d.locator('[name=contact_id]').locator('xpath=..').locator('.v3-trigger');
  await contact.click();
  const list = page.locator('.v3-pop .v3-search input');
  await list.fill(phone.slice(-6));
  const option = page.locator('.v3-pop .v3-option:not([hidden])');
  await expect(option).toHaveCount(1);
  await expect(option).toContainText(name);
  await option.click();
  await expect(contact).toContainText(name);
  await expect(d.locator('[data-reminders]')).toBeHidden();
  await d.locator('[name=remind]').check();
  await d.locator('[name=reminders]').selectOption(['30']);
  await d.locator('[type=submit]').click();
  await expect(d).toHaveCount(0);
  await page.locator('[data-mode=list]').click();
  await page.locator('#cal-body tbody tr', {hasText: 'Contact check'}).locator('button').first().click();
  const edit = page.locator('dialog.v3-drawer[open]');
  await expect(edit.locator('[name=contact_id]').locator('xpath=..').locator('.v3-trigger')).toContainText(name);
  await expect(edit.locator('[name=remind]')).toBeChecked();
  // Switching reminders off saves none; clearing the contact unlinks it.
  await edit.locator('[name=remind]').uncheck();
  await edit.locator('[name=contact_id]').selectOption('');
  await edit.locator('[type=submit]').click();
  await expect(edit).toHaveCount(0);
  const task = await page.evaluate(async () => {
    const row = (await (await fetch('/api/tasks?scope=team')).json()).find(r => r.title === 'Contact check');
    return (await fetch('/api/tasks/' + row.id)).json();
  });
  expect(task.reminders).toEqual([]);
  expect(task.contact_id).toBe(null);
});
