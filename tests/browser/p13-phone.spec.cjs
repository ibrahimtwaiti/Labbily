const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
for(const lang of ['ar','en'])test('Hosted phone simulation, expiry and single takeover '+lang,async({page,baseURL})=>{
  const ar=lang==='ar';
  await page.setViewportSize({width:ar?390:1440,height:900});
  await page.emulateMedia({colorScheme:ar?'dark':'light',reducedMotion:ar?'reduce':'no-preference'});
  const login=async(email,password)=>{
    const result=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email,password}});
    expect(result.ok()).toBeTruthy();
    const csrf=(await (await page.request.get('/api/me')).json()).csrf;
    return {Origin:baseURL,'X-CSRF-Token':csrf};
  };
  const provider=await login('ui@example.test','ui-only-long-password');
  const flag=await page.request.put('/api/admin/workspaces/ui-service/zernio',{headers:provider,data:{enabled:true}});
  expect(flag.ok()).toBeTruthy();
  await page.context().clearCookies();
  const headers=await login('meta@example.test','service-test-password');
  const post=async(path,data={})=>{
    const result=await page.request.post('/api/'+path,{headers,data});
    expect(result.ok()).toBeTruthy();
    return result.json();
  };
  const {state}=await post('v2/zernio/start',{channel:'whatsapp'});
  const {account}=await post('v2/zernio/complete',{state,decision:'allow'});
  await page.goto('/app/channels?lang='+lang);
  await page.locator('.channel-apps header input').fill('WhatsApp');
  await page.locator('[data-simulate=whatsapp]').click();
  await page.locator('[data-business-phone]').press('Enter');
  const root=page.locator('[data-phone]'),status=root.locator('[role=status]');
  const button=k=>root.locator('[data-phone-action="'+k+'"]');
  await button('coexistence').waitFor();
  await root.locator('summary').click();
  await expect(root).toContainText(ar?'المجموعات':'groups');
  await button('coexistence').click();
  await button('cancel').click();
  await expect(button('coexistence')).toBeFocused();
  await page.route('**/phone/*/start',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,json:{...await response.json(),expires_in:.3}});
  },{times:1});
  await root.evaluate(el=>{
    window.expired=0;
    const target=el.querySelector('[role=status]');
    new MutationObserver(()=>{if(/expired|انتهت/.test(target.textContent))window.expired++}).observe(target,{childList:true});
  });
  await button('coexistence').click();
  await expect(button('refresh')).toBeFocused();
  expect(await page.evaluate(()=>window.expired)).toBe(1);
  await button('refresh').press('Enter');
  await expect(button('allow')).toBeFocused();
  await expect(root.locator('[name=history]')).not.toBeChecked();
  await button('allow').click();
  await button('activate').click();
  await expect(root.locator('[data-history]')).toContainText(ar?'لم تتم':'declined');
  for(const key of ['incoming','phone_reply','phone_reply']){
    await button(key).click();
    await expect(status).toContainText(ar?'للمعالجة':'Queued');
    await post('__test__/drain-events');
    await button('reload').click();
    await expect(status).toBeEmpty();
  }
  const rows=root.locator('[data-owners] p');
  await expect(rows).toHaveCount(2);
  await expect(root.locator('[data-owners]')).toContainText(ar?'تحكّم خارجي':'External control');
  expect(await rows.evaluateAll(nodes=>nodes.flatMap(n=>n.getAnimations()).length)).toBe(0);
  const axe=await new AxeBuilder({page}).include('[data-phone]').analyze();
  expect(axe.violations.map(x=>x.id)).toEqual([]);
  // Closed dialogs can remain in the DOM during their exit transition.
  const confirm=async name=>{
    const dialog=page.getByRole('alertdialog');
    await expect(dialog).toHaveAccessibleName(name);
    await dialog.locator('[value=ok]').click();
    await expect(dialog).toHaveCount(0);
  };
  await button('resume').press('Enter');
  await confirm(ar?'استعادة التحكم':'Resume control');
  await expect(button('resume')).toHaveCount(0);
  await button('disconnect').click();
  await confirm(ar?'محاكاة فصل الهاتف':'Simulate phone disconnect');
  await expect(root.locator('[data-phone-health]')).toContainText(ar?'فُصل':'Disconnected');
  await button('coexistence').click();await button('allow').click();await button('activate').click();
  await expect(root.locator('[data-phone-health]')).toContainText(ar?'متصلان':'connected');
  expect(await root.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  const result=await (await page.request.get('/api/v2/zernio/phone/'+account)).json();
  expect(result).toMatchObject({mode:'coexistence',active:true,grant:4});
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-business-phone]')).toBeFocused();
});
