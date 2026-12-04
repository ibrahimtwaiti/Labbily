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
 const openProfile=async()=>{const summary=page.locator('.profile-dock summary');if(!await summary.isVisible())await page.locator('#sidebar-toggle').click();await summary.click()};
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
 await openProfile();
 await page.locator(`[data-switch-workspace="${home.tenant_id}"]`).click();
 await page.waitForURL('**/app');
 await expect.poll(async()=>(await tenant()).tenant_id).toBe(home.tenant_id);
 expect((await tenant()).role).toBe('admin');
 await expect.poll(()=>other.evaluate(()=>performance.getEntriesByType('navigation')[0]?.type)).toBe('reload');
});
