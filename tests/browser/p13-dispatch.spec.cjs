const {test,expect}=require('./fixture.cjs');

for(const lang of ['ar','en'])test('Stable stop and receipt timeline '+lang,async({page,baseURL})=>{
  const ar=lang==='ar';
  if(ar)await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:ar?'reduce':'no-preference'});
  const login=async(email,password)=>{
    const r=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email,password}});
    expect(r.ok()).toBeTruthy();
    return {Origin:baseURL,'X-CSRF-Token':(await (await page.request.get('/api/me')).json()).csrf};
  };
  const provider=await login('ui@example.test','ui-only-long-password');
  expect((await page.request.put('/api/admin/workspaces/ui-service/zernio',{headers:provider,data:{enabled:true}})).ok()).toBeTruthy();
  await page.context().clearCookies();
  const headers=await login('meta@example.test','service-test-password');
  const post=async(path,data={},method='POST')=>{
    const r=await page.request.fetch('/api/'+path,{headers,data,method});
    expect(r.ok(),await r.text()).toBeTruthy();
    return r.json();
  };
  const {state}=await post('v2/zernio/start',{channel:'messenger'});
  const {account}=await post('v2/zernio/complete',{state,decision:'allow'});
  await post('v2/zernio/social/'+account+'/sample');
  await post('__test__/drain-events');
  const [ticket]=await (await page.request.get('/api/v2/tickets?channel=messenger')).json();
  await post('v2/identities/'+ticket.identity_id+'/consents',{purpose:'followup_service',source:'fixture'});
  const base='v2/followups/';
  await post(base+'settings',{enabled:true},'PUT');
  const saved=await post(base+'draft',{account,spec:{name:'Care',trigger:'manual',steps:[{delay:60,text:'Hello'}]}});
  await post(base+saved.id+'/publish',{reviewed:true,revision:saved.revision});
  headers['Idempotency-Key']=require('node:crypto').randomUUID();
  const run=await post(base+saved.id+'/enroll',{ticket:ticket.id});
  await page.goto('/app/inbox?lang='+lang+'&ticket='+ticket.id);
  const timeline=page.locator('[data-followup-timeline]');
  const details=page.locator('#thread-details');
  if(await details.getAttribute('aria-pressed')==='false')await details.press('Enter');
  await expect(timeline).toBeVisible();
  await expect(timeline).toContainText('Care');
  await timeline.locator('[data-run-action=pause]').press('Enter');
  await expect(timeline).toContainText(ar?'معلّقة':'Held');
  await timeline.locator('[data-run-action=resume]').press('Enter');
  await expect(timeline.locator('[data-run-action=stop]')).toBeVisible();
  await page.goto('/app/workflows?lang='+lang);
  await page.locator('#smart-followups').press('Enter');
  const list=page.locator('[data-run-list]');
  await list.locator('[data-run-action=stop]').press('Enter');
  await expect(list).toContainText(ar?'توقفت الخطوات':'Future steps stopped');
  await expect(list.locator('[data-run-action]')).toHaveCount(0);
  await list.evaluate(el=>{
    window.changes=0;
    new MutationObserver(()=>changes++).observe(el.querySelector('ol'),{subtree:true,childList:true});
  });
  const refresh=list.locator('button.link-button');
  for(let i=0;i<2;i++){
    const done=page.waitForResponse(r=>r.url().endsWith('/followups/runs'));
    await refresh.press('Enter');await done;
    await expect(list).not.toHaveAttribute('aria-busy','true');
  }
  expect(await page.evaluate(()=>changes)).toBe(0);
  const stopped=await (await page.request.get('/api/'+base+'runs')).json();
  expect(stopped[0]).toMatchObject({id:run.id,state:'stopped'});
  await page.route('**/api/v2/followups/runs',route=>route.fulfill({json:[
    {...stopped[0],state:'paused',outcome:'unknown'},
    {...stopped[0],id:'two',state:'stopped',outcome:'dispatching',reason:'REPLIED'},
    {...stopped[0],id:'three',state:'completed',outcome:'accepted'}
  ]}));
  await refresh.press('Enter');
  await expect(list).toContainText(ar?'غير محسومة':'Uncertain');
  await expect(list).toContainText(ar?'قيد الإرسال':'In flight');
  await expect(list).toContainText(ar?'رد العميل':'Customer replied');
  await expect(list).toContainText(ar?'لم يتأكد التسليم':'delivery unconfirmed');
  await expect(list.locator('[data-run-action=resume]')).toHaveCount(0);
});
