const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

for(const width of [390,820,1440])for(const lang of ['en','ar']){
 test('Review only a saved sequence '+width+' '+lang,async({page,baseURL})=>{
  const ar=lang==='ar',theme=(ar===(width!==820))?'dark':'light';
  await page.setViewportSize({width,height:width===390?844:1000});
  await page.emulateMedia({colorScheme:theme,reducedMotion:width===390?'reduce':'no-preference'});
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
  await page.goto('/app/workflows?lang='+lang);
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await expect(page.locator('html')).toHaveAttribute('dir',ar?'rtl':'ltr');
  await page.locator('#smart-followups').press('Enter');
  const button=k=>page.locator('[data-sequence="'+k+'"]');
  await button('new').click();
  const editor=page.locator('[data-builder]'),messages=editor.locator('textarea');
  const writes=[];
  page.on('request',r=>{
    if(r.method()==='POST'&&!['/suggest','/preview'].some(x=>r.url().endsWith(x)))writes.push(r.url());
  });
  await editor.locator('[data-assist] summary').click();
  await page.route('**/api/v2/followups/suggest',r=>r.fulfill({json:{bad:true}}),{times:1});
  await button('suggest').click();
  await expect(editor.locator('[data-tip]')).toContainText(ar?'يدويًا':'manually');
  await button('suggest').press('Enter');
  await expect(messages).toHaveValue(/customer.first_name/);
  await messages.fill('Hello {{bad}}');
  await button('save').click();
  await expect(messages).toHaveAttribute('aria-invalid','true');
  await messages.fill('Hello {{customer.first_name}}');
  await button('add').click();
  await messages.last().fill(ar?'متابعة ثانية':'Second message');
  await button('up').last().press('Enter');
  await expect(messages.first()).toBeFocused();
  await expect(editor.locator('.actions [role=status]').first()).toContainText('1 / 2');
  await expect(messages.last()).toHaveValue('Hello {{customer.first_name}}');
  if(width===390){
    await button('switch').click();
    await expect(editor.locator('[data-preview]')).toBeFocused();
    await button('switch').click();
    await expect(messages.first()).toBeFocused();
    await button('switch').click();
  }
  await expect(editor.locator('[data-preview]')).toContainText(ar?'ريم':'Sam');
  await button('check').click();
  await expect(editor.locator('[data-policy-result]')).toContainText('2 · ');
  expect(writes).toEqual([]);
  if(width===390)await button('switch').click();
  const drawer=page.locator('dialog.full[open]');
  await editor.locator('[name=title]').focus();
  const metrics=await drawer.evaluate(el=>[el,...el.querySelectorAll('.v3-drawer-body,.v3-drawer-foot,[data-editor],[data-preview]')]
    .filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
  expect(metrics).toEqual([]);
  if(process.env.P13_SCREENSHOTS)await page.screenshot({path:'qa-reports/builder-'+width+lang+'.png'});
  const axe=await new AxeBuilder({page}).include('dialog.full[open]').analyze();
  expect(axe.violations.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([]);
  await expect(button('publish')).toBeDisabled();
  await button('save').click();
  await expect(button('publish')).toBeEnabled();
  await button('publish').click();
  expect(writes.length).toBe(1);
  await page.locator('.v3-confirm [value=ok]').click();
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('[data-results]')).toContainText('v1');
  await page.goto('/app/inbox?lang='+lang+'&ticket='+ticket.id);
  if(width<1000)await page.locator('#thread-details').click();
  await page.locator('[data-enroll]').click();
  await expect(page.locator('[data-run-action=pause]')).toBeVisible();
  expect(writes.filter(url=>url.endsWith('/enroll')).length).toBe(1);
 });
}
