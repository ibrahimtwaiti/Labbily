const {test,expect}=require('./fixture.cjs');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
// WS-12: a member files a ticket with a screenshot, the provider desk answers, the member sees the update.
async function signIn(page,email,password,url){
 await page.goto(url);
 await page.locator('[name=email]').fill(email);await page.locator('[name=password]').fill(password);
 await page.locator('form button[type=submit], #login-form button').first().click();
}
test('support ticket round trip between workspace and provider desk',async({page,browser,baseURL})=>{
 const shot=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'support-')),'screen.png');
 // 1x1 PNG generated for the test only.
 fs.writeFileSync(shot,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==','base64'));
 await signIn(page,'controls@example.test','service-test-password','/login?lang=en');await page.waitForURL('**/app');
 await page.goto('/app/support?lang=en');
 await expect(page.locator('main h1')).toHaveText('Help and support');
 await expect(page.locator('a[href^="/faq"]')).toBeVisible();
 await page.locator('#new-support-ticket').click();
 const dialog=page.locator('#dialog');
 await dialog.locator('[name=kind]').selectOption('problem');
 await dialog.locator('[name=subject]').fill('Reports do not load');
 await dialog.locator('[name=body]').fill('The reports page shows an error after the update.');
 await dialog.locator('[name=screens]').setInputFiles(shot);
 await dialog.locator('[type=submit]').click();
 await expect(page.locator('#support-detail h2')).toHaveText('Reports do not load');
 await expect(page.locator('#support-detail .support-files img')).toHaveCount(1);
 await expect.poll(()=>page.locator('#support-detail .support-files img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
 const desk=await browser.newContext({baseURL});const staff=await desk.newPage();
 await signIn(staff,'ui@example.test','ui-only-long-password','/provider/support?lang=en');await staff.waitForURL('**/provider/support?lang=en');
 await staff.locator('[data-support-ticket]').first().click();
 await staff.locator('#support-reply [name=body]').fill('Fixed in the next release. Please confirm.');
 await staff.locator('#support-reply [type=submit]').click();
 await expect(staff.locator('#support-detail .support-thread .message')).toHaveCount(2);
 await staff.locator('#support-status').selectOption('resolved');
 await expect(staff.locator('#support-detail .status')).toHaveText('Resolved');
 await desk.close();
 for(const lang of ['ar','en']){
  await page.goto('/app/support?lang='+lang);
  await expect(page.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
  await page.locator('[data-support-ticket]').first().click();
  await expect(page.locator('#support-detail .support-thread')).toContainText('Labbily');
  await expect(page.locator('#support-reopen')).toBeVisible();
 }
 await page.locator('#support-close').click();
 await expect(page.locator('#support-detail .status')).toHaveText('Closed');
 await expect(page.locator('#support-reply')).toHaveCount(0);
});

test('A late response cannot replace the active support thread',async({page})=>{
 const items=['one','two'].map(id=>({id,subject:id,status:'closed',kind:'problem',reference:id,requester:'Test'}));
 let release;
 const paused=new Promise(resolve=>{release=resolve});
 await page.route('**/api/v2/support/tickets',r=>r.fulfill({json:items}));
 await page.route('**/api/v2/support/tickets/*',async r=>{
  const ticket=items.find(t=>r.request().url().endsWith('/'+t.id));
  if(ticket.id==='one')await paused;
  await r.fulfill({json:{ticket,messages:[]}});
 });
 await signIn(page,'service@example.test','service-test-password','/app/support?lang=en');
 const first=page.locator('[data-support-ticket=one]'),second=page.locator('[data-support-ticket=two]');
 const waiting=page.waitForRequest('**/tickets/one');
 await first.click();
 await waiting;
 await first.press('ArrowDown');
 await expect(second).toBeFocused();
 await second.press('Enter');
 const title=page.locator('#support-detail h2');
 await expect(title).toHaveText('two');
 const done=page.waitForResponse('**/tickets/one');
 release();
 await (await done).finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 await expect(title).toHaveText('two');
});
