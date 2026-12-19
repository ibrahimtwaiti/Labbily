const {expect}=require('./fixture.cjs');
const {journey}=require('./p13-matrix.cjs');

journey('D10','Admin recovery and restricted operator',async({page,baseURL,lang,ar})=>{
  const login=async(email,password)=>{
    const auth=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email,password}});
    expect(auth.ok()).toBeTruthy();
    return {Origin:baseURL,'X-CSRF-Token':(await (await page.request.get('/api/me')).json()).csrf};
  };
  const provider=await login('ui@example.test','ui-only-long-password');
  const result=await page.request.put('/api/admin/workspaces/ui-service/zernio',{headers:provider,data:{enabled:true}});
  expect(result.ok()).toBeTruthy();
  await page.context().clearCookies();
  const headers=await login('meta@example.test','service-test-password');
  const post=async(path,data={})=>{
    const response=await page.request.post('/api/v2/'+path,{headers,data});
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  const {state}=await post('zernio/start',{channel:'x'});
  const {account}=await post('zernio/complete',{decision:'allow',state});
  await post('zernio/accounts/'+account+'/disconnect');
  await page.goto('/app/channels?lang='+lang);
  const opener=page.locator('[data-simulate=x]');
  await opener.press('Enter');
  const drawer=page.locator('.v3-drawer[open]');
  await expect(drawer).toContainText(ar?'فُصل الحساب':'Disconnected');
  for(const step of ['restart','start','allow','health']){
    await drawer.locator('[data-choice='+step+']').press('Enter');
  }
  await expect(drawer.locator('[data-progress]')).toContainText(ar?'تم التحقق':'checked');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  const admin=await require('playwright').request.newContext({baseURL,storageState:await page.context().storageState()});
  const invite=await post('workspace/invitations',{email:'operator@example.test',role:'sales'});
  await page.context().clearCookies();
  const accept=await page.request.post('/api/auth/invitations/accept',{headers:{Origin:baseURL},
    data:{token:invite.accept_path.split('#')[1],name:'موظف الدعم التجريبي',password:'local-operator-password'}});
  expect(accept.ok()).toBeTruthy();
  const agent=await (await page.request.get('/api/me')).json();
  expect(agent.role).toBe('sales');
  expect(await (await page.request.get('/api/v2/tickets')).json()).toEqual([]);
  const [ticket]=await (await admin.get('/api/v2/tickets')).json();
  const assign=await admin.post('/api/v2/inbox-actions',{headers,data:{action:'assign',assignee_id:agent.id,
    tickets:[{id:ticket.id,version:ticket.version}]}});
  expect(assign.ok()).toBeTruthy();
  await admin.dispose();
  for(const path of ['accounts','zernio/usage','zernio/social/'+account+'/public','followups/library']){
    expect((await page.request.get('/api/v2/'+path)).status()).toBe(403);
  }
  await page.goto('/app/inbox?lang='+lang);
  const row=page.locator('.inbox-row').first();
  await expect(row).toBeVisible();
  if(await page.evaluate(()=>navigator.maxTouchPoints>0))await row.tap();
  else await row.press('Enter');
  const form=page.locator('#service-composer');
  await form.locator('[data-mode=note]').press('Enter');
  await expect(form.locator('[data-mode=note]')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('[data-simulate],[data-usage-open]')).toHaveCount(0);
});

const {test}=require('./fixture.cjs');
for(const lang of ['ar','en'])test('Operator reflow, zoom and compact composer '+lang,async({page,baseURL})=>{
  const login=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},
    data:{email:'service@example.test',password:'service-test-password'}});
  expect(login.ok()).toBeTruthy();
  const csrf=(await (await page.request.get('/api/me')).json()).csrf;
  expect((await page.request.post('/api/__test__/inbox-fixture',{data:{},headers:{Origin:baseURL,'X-CSRF-Token':csrf}})).ok()).toBeTruthy();
  await page.setViewportSize({width:320,height:680});
  await page.goto('/app/inbox?lang='+lang);
  const row=page.locator('.inbox-row').filter({hasText:'Alexandria'});
  await row.press('Enter');
  const field=page.locator('#service-composer [name=body]');
  await page.locator('#service-composer [data-mode=note]').press('Enter');
  const mixed='مسودة @demo +966500000001 https://example.test/thread';
  await field.fill(mixed);
  // A smaller CSS viewport models an open keyboard and a 1440x900 display at 200% zoom.
  for(const [width,height] of [[320,420],[720,450],[320,680]]){
    await page.setViewportSize({width,height});
    await field.scrollIntoViewIfNeeded();
    await expect(field).toBeFocused();
    await expect(field).toBeInViewport({ratio:0.95});
    await expect(field).toHaveValue(mixed);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
});
