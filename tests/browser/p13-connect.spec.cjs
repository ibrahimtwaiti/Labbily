const {expect}=require('./fixture.cjs');
const {journey}=require('./p13-matrix.cjs');

journey('D01 D02','simulated X consent, safe resume and revoke',async({page,baseURL,lang,ar})=>{
  const login=async(email,password)=>{
    const result=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email,password}});
    expect(result.ok()).toBeTruthy();
    return (await (await page.request.get('/api/me')).json()).csrf;
  };
  const csrf=await login('ui@example.test','ui-only-long-password');
  const configured=await page.request.put('/api/admin/workspaces/ui-service/zernio',{
    headers:{Origin:baseURL,'X-CSRF-Token':csrf},data:{enabled:true}});
  expect(configured.ok()).toBeTruthy();
  await page.context().clearCookies();
  await login('meta@example.test','service-test-password');
  await page.goto('/app/channels?lang='+lang);
  const open=page.locator('[data-simulate=x]');
  await page.locator('.channel-apps header input').fill('Twitter');
  await open.press('Enter');
  const drawer=page.locator('dialog[open].v3-drawer');
  const choose=name=>drawer.locator('[data-choice='+name+']');
  await drawer.locator('[data-stage] summary').press('Enter');
  await expect(drawer.locator('[data-stage] details')).toContainText(ar?'الرصيد':'funding');
  await choose('start').click();
  await expect(drawer.locator('[role=alert]')).not.toBeEmpty();
  await expect(drawer.locator('.v3-trigger')).toBeFocused();
  await drawer.locator('.v3-trigger').click();
  await page.getByRole('option',{name:lang==='ar'?'صندوق الوارد المشترك':'Shared inbox'}).click();
  await choose('start').click();
  await expect(choose('back')).toBeVisible();
  if(process.env.P13_SCREENSHOTS)await drawer.screenshot({path:'qa-reports/wizard-'+lang+'.png',animations:'disabled'});
  await choose('back').click();
  await expect(drawer.locator('select')).toHaveValue('all');
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await open.press('Enter');
  await expect(drawer.locator('select')).toHaveValue('all');
  await choose('start').click();
  await choose('deny').click();
  await expect(drawer.locator('[data-progress]')).toContainText(lang==='ar'?'رُفض':'declined');
  await choose('start').click();
  await page.route('**/api/v2/zernio/complete',route=>route.fulfill({
    status:402,json:{detail:'insufficient_balance'}}),{times:1});
  await choose('allow').press('Enter');
  await expect(drawer.locator('[data-progress]')).toContainText(ar?'الرصيد':'balance');
  await expect(choose('health')).toHaveCount(0);
  await choose('start').click();
  let release,started;
  const pending=new Promise(resolve=>started=resolve),held=new Promise(resolve=>release=resolve);
  await page.route('**/api/v2/zernio/complete',async route=>{
    started();await held;await route.continue();
  },{times:1});
  let completions=0;
  page.on('request',r=>{if(r.url().endsWith('/zernio/complete'))completions++});
  await choose('allow').evaluate(b=>{b.click();b.click()});
  await pending;
  await expect(choose('health')).toHaveCount(0);
  await expect(choose('allow')).toBeDisabled();
  release();
  await expect(choose('health')).toBeVisible();
  expect(completions).toBe(1);
  await expect(drawer).toContainText(lang==='ar'?'محاكاة':'simulation');
  expect(await drawer.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await choose('disconnect').click();
  await expect(choose('restart')).toBeVisible();
});
