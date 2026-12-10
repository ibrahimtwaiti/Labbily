const {test,expect}=require('./fixture.cjs');
// ADR-001: one person, two organizations, independent roles, switch from the profile menu.
async function apiSession(browser,baseURL,email,password){
 const context=await browser.newContext({baseURL,extraHTTPHeaders:{Origin:baseURL}});
 expect((await context.request.post('/api/auth/login',{data:{email,password}})).ok()).toBeTruthy();
 const me=await (await context.request.get('/api/me')).json();
 return {context,post:(url,data)=>context.request.post(url,{data,headers:{'X-CSRF-Token':me.csrf}})};
}
test('existing account joins a second organization and switches between them',async({page,browser,baseURL})=>{
 const provider=await apiSession(browser,baseURL,'ui@example.test','ui-only-long-password');
 const created=await provider.post('/api/admin/tenants',{name:'Second Org',owner:'Second Owner',email:'second-owner@example.test',password:'second-owner-password'});
 expect(created.status()).toBe(201);await provider.context.close();
 const owner=await apiSession(browser,baseURL,'second-owner@example.test','second-owner-password');
 const invite=await (await owner.post('/api/v2/workspace/invitations',{email:'controls@example.test',role:'reader'})).json();
 await owner.context.close();
 await page.goto('/login?lang=en');
 await page.locator('[name=email]').fill('controls@example.test');await page.locator('[name=password]').fill('service-test-password');
 await page.locator('#login-form button').click();await page.waitForURL('**/app');
 // On narrow screens the profile menu lives in the collapsible sidebar.
 // The rail renders after sign-in: wait for it before choosing between the visible profile and the phone menu toggle.
const openProfile=async()=>{const summary=page.locator('.profile-dock summary');await page.locator('#workspace-nav a').first().waitFor({state:'attached'});await page.locator('.profile-dock summary, #sidebar-toggle').filter({visible:true}).first().waitFor();if(!await summary.isVisible())await page.locator('#sidebar-toggle').click();await summary.click()};
 const tenant=async()=>(await page.evaluate(()=>fetch('/api/me').then(r=>r.json())));
 const home=await tenant();
 // The invitation for a registered address asks only for that account's current password.
 await page.goto(invite.accept_path.replace('/accept-invite','/accept-invite?lang=en'));
 await expect(page.locator('#invite-form [name=name]')).toHaveCount(0);
 await page.locator('#invite-form [name=password]').fill('wrong-password-value');
 await page.locator('#invite-form [type=submit]').click();
 await expect(page.locator('#invite-form')).toContainText('incorrect');
 await page.locator('#invite-form [name=password]').fill('service-test-password');
 await page.locator('#invite-form [type=submit]').click();await page.waitForURL('**/app');
 const joined=await tenant();expect(joined.role).toBe('reader');expect(joined.tenant_id).not.toBe(home.tenant_id);
 for(const lang of ['ar','en']){
  await page.goto('/app?lang='+lang);
  await expect(page.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
  await openProfile();
  const switcher=page.locator('.workspace-switcher');
  await expect(switcher.locator('[data-switch-workspace]')).toHaveCount(2);
  await expect(switcher.locator('[aria-current=true]')).toContainText('Second Org');
  await page.keyboard.press('Escape');
 }
 // A second tab is told to reload when the organization changes.
 const other=await page.context().newPage();await other.goto('/app?lang=en');
 await expect(other.locator('.app-layout')).toBeVisible();
 // A read the other tab sent with the old session answers 401 before the switch's own response arrives:
 // the tab must still follow the switch instead of falling back to the sign-in page.
 let releaseRead,readHeld;const held=new Promise(resolve=>{releaseRead=resolve});const sent=new Promise(resolve=>{readHeld=resolve});
 // The browser would attach the current cookie on continue, so the held request is sent as it left the tab.
 await other.route('**/api/me',async route=>{const request=route.request(),headers=await request.allHeaders();readHeld();await held;
  const answer=await fetch(request.url(),{headers});await route.fulfill({status:answer.status,contentType:'application/json',body:await answer.text()})},{times:1});
 const staleRead=other.waitForResponse(response=>response.url().endsWith('/api/me')).then(response=>expect(response.status()).toBe(401));
 await other.evaluate(()=>checkVisibleSession());
 await sent;
 await page.route('**/api/auth/switch-workspace',async route=>{const response=await route.fetch();releaseRead();await staleRead;
  // Give a wrong fallback time to land on the sign-in page before this tab announces the new session (the fixed app never leaves).
  await other.waitForURL('**/login**',{timeout:1500}).catch(()=>{});await route.fulfill({response})},{times:1});
 await openProfile();
 await page.locator(`[data-switch-workspace="${home.tenant_id}"]`).click();
 await page.waitForURL('**/app');
 await expect.poll(async()=>(await tenant()).tenant_id).toBe(home.tenant_id);
 expect((await tenant()).role).toBe('admin');
 await expect.poll(()=>other.evaluate(()=>performance.getEntriesByType('navigation')[0]?.type)).toBe('reload');
 await expect(other).toHaveURL(/\/app\?lang=en$/);
 expect((await other.evaluate(()=>fetch('/api/me').then(r=>r.json()))).tenant_id).toBe(home.tenant_id);
});
