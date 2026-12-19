const {test,expect}=require('./fixture.cjs');
async function signIn(page){
 await page.goto('/login?lang=en');
 await page.locator('[name=email]').fill('controls@example.test');await page.locator('[name=password]').fill('service-test-password');
 await page.locator('#login-form button').click();await page.waitForURL('**/app');
}
test('member invitation link is issued once, accepted once and audited',async({page,browser,baseURL})=>{
 await signIn(page);
 await page.goto('/app/settings?section=members&lang=en');
 await page.locator('#invite-member').click();
 const dialog=page.locator('#dialog');
 await dialog.locator('[name=email]').fill('browser-invitee@example.test');await dialog.locator('[name=role]').selectOption('sales');
 await dialog.locator('[type=submit]').click();
 const link=page.locator('#invite-link');await expect(link).toBeVisible();
 const url=await link.inputValue();expect(url).toMatch(/\/accept-invite#[A-Za-z0-9_-]{32,}$/);
 await expect(page.locator('[data-invite-revoke]')).toHaveCount(1);
 for(const lang of ['ar','en']){
  const guest=await browser.newContext({baseURL});const visitor=await guest.newPage();
  await visitor.goto(url.replace('/accept-invite','/accept-invite?lang='+lang));
  await expect(visitor.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
  await expect(visitor.locator('#invite-form')).toBeVisible();
  // The bearer token is removed from the address bar as soon as the page reads it.
  expect(new URL(visitor.url()).hash).toBe('');
  if(lang==='ar'){await expect(visitor.locator('#invite-form')).toContainText('browser-invitee@example.test');await guest.close();continue}
  await visitor.locator('[name=name]').fill('Browser Invitee');await visitor.locator('[name=password]').fill('browser-invitee-password');
  await visitor.locator('#invite-form [type=submit]').click();await visitor.waitForURL('**/app');
  const me=await visitor.evaluate(()=>fetch('/api/me').then(r=>r.json()));expect(me.role).toBe('sales');
  await guest.close();
 }
 const replay=await browser.newContext({baseURL});const again=await replay.newPage();
 await again.goto(url);await expect(again.locator('[role=alert]')).toBeVisible();await expect(again.locator('#invite-form')).toHaveCount(0);await replay.close();
 await page.goto('/app/audit?lang=en');
 await page.locator('#audit-filters [name=action]').fill('invitation');await page.locator('#audit-filters [type=submit]').click();
 await expect(page.locator('table')).toContainText('invitation.accepted');await expect(page.locator('table')).toContainText('invitation.created');
 await expect(page.locator('table')).not.toContainText('auth.login');
});
