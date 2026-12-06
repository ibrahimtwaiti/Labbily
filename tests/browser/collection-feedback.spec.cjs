const {test, expect} = require('./fixture.cjs');

async function openWorkspace(page, route) {
  await page.goto('/login?lang=en');
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button[type=submit]').click();
  await page.waitForURL(url => url.pathname === '/app');
  await page.goto('/app/' + route + '?lang=en');
}

test('scrolling the contact directory appends one cursor page and keeps keyboard paging available', async ({page}) => {
  const cursors = [];
  const makeContacts = (offset, size) => Array.from({length:size}, (_, index) => ({
    id:'fixture-' + (index + offset), name:'Fixture ' + (index + offset), stage:'new',
    phone:'', email:'', tags:'', marketing_consent:false
  }));
  let nextPage;
  const delay = new Promise(resolve => {nextPage = resolve});
  await page.route(url => url.pathname === '/api/v2/crm/contacts', async route => {
    const cursor = new URL(route.request().url()).searchParams.get('before');
    cursors.push(cursor);
    if (cursor === 'second') await delay;
    const pages = {
      first:{items:makeContacts(0,35),next:'second'},
      second:{items:makeContacts(35,35),next:'third'},
      third:{items:makeContacts(70,1),next:null}
    };
    await route.fulfill({json:pages[cursor || 'first']});
  });
  await openWorkspace(page, 'contacts');
  const more = page.locator('#more-contacts');
  const rows = page.locator('#contacts-table [data-profile]');
  await expect(rows).toHaveCount(35);
  expect(cursors).toEqual([null]);
  await more.scrollIntoViewIfNeeded();
  try {
    await expect.poll(() => cursors.slice()).toEqual([null, 'second']);
    await expect(more).toBeDisabled();
  } finally {
    nextPage();
  }
  await expect(rows).toHaveCount(70);
  await more.evaluate(button => button.focus({preventScroll:true}));
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(71);
  expect(cursors).toEqual([null, 'second', 'third']);
  await expect(more).toBeHidden();
});

test('unread count rolls back when a pending read receipt fails and disappears on confirmation', async ({page}) => {
  await page.route(url => url.pathname === '/api/v2/tickets', async route => {
    const response = await route.fetch();
    const tickets = await response.json();
    await route.fulfill({response, json:tickets.map(ticket => ({...ticket, unread_count:3}))});
  });
  let attempt = 0;
  let release;
  const pending = new Promise(resolve => {release = resolve});
  await page.route(/\/api\/v2\/tickets\/[^/]+\/seen$/, async route => {
    if (++attempt === 1) {
      await pending;
      return route.fulfill({status:503, json:{detail:'Offline fixture'}});
    }
    await route.continue();
  });
  await openWorkspace(page, 'inbox');
  const first = page.locator('.service-ticket').first();
  const badge = first.locator('.unread-count');
  await expect(badge).toHaveText('3');
  await first.click();
  try {
    await expect.poll(() => attempt).toBe(1);
    await expect(badge).toBeHidden();
  } finally {
    release();
  }
  await expect(badge).toHaveCount(1);
  await expect.poll(() => badge.evaluate(el => el.hidden)).toBe(false);
  const back = page.locator('#back-to-tickets');
  if (await back.isVisible()) await back.click();
  await first.click();
  await expect(badge).toHaveCount(0);
  // Reopening the same synchronized ticket reads its detail, without writing a third marker.
  if (await back.isVisible()) await back.click();
  const detail=page.waitForResponse(r=>r.request().method()==='GET' && /\/api\/v2\/tickets\/[^/]+$/.test(r.url()));
  await first.click();
  await detail;
  await expect(page.locator('#stream-status')).toHaveAttribute('data-online','true');
  expect(attempt).toBe(2);
});

test('contact search keeps the workspace during local loading and retries a failed read', async ({page}) => {
  let fail=false;
  let release;
  const hold=new Promise(resolve=>{release=resolve});
  await page.route(url=>url.pathname==='/api/v2/crm/contacts',async route=>{
    if (!fail) return route.fulfill({json:{items:[],next:null}});
    await hold;
    return route.fulfill({status:503,json:{detail:'Temporary failure'}});
  });
  await openWorkspace(page,'contacts');
  const sidebar=await page.locator('#workspace-nav').elementHandle();
  fail=true;
  await page.locator('#contact-search').fill('Example');
  try {
    await expect(page.locator('#contact-feedback [role=status]')).toBeVisible();
    await expect(page.locator('#contacts-table')).toHaveAttribute('aria-busy','true');
  } finally {
    release();
  }
  // P9-R1: a passing 503 is explained in the interface language; the raw server sentence is not shown.
  await expect(page.locator('#contact-feedback [role=alert]')).toContainText('temporarily unavailable');
  await expect(page.locator('#contact-feedback [role=alert]')).not.toContainText('Temporary failure');
  fail=false;
  await page.locator('#contacts-retry').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#contact-feedback')).toBeEmpty();
  await expect(page.locator('#contacts-table')).toBeFocused();
  expect(await sidebar.evaluate(node=>node.isConnected)).toBeTruthy();
});
