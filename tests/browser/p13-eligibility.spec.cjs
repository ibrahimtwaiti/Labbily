const {test,expect}=require('./fixture.cjs');

for(const lang of ['ar','en'])test('Only the latest policy result is announced '+lang,async({page,baseURL})=>{
  const ar=lang==='ar';
  if(ar)await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:ar?'reduce':'no-preference'});
  const login=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},
    data:{email:'service@example.test',password:'service-test-password'}});
  expect(login.ok()).toBeTruthy();
  await page.goto('/app/workflows?lang='+lang);
  const button=page.locator('#smart-followups');
  await button.press('Enter');
  const panel=page.locator('[data-followup-policy]');
  const check=panel.locator('[data-check-policy]');
  const status=panel.locator('[data-decision]');
  await check.press('Enter');
  await expect(status).toContainText(ar?'متوقفة':'disabled');
  let release,start,writes=0;
  const held=new Promise(r=>release=r),pending=new Promise(r=>start=r);
  let reason='ELIGIBLE';
  await page.route('**/api/v2/followups/preview',async route=>{
    const decision=reason;
    if(decision==='ELIGIBLE'){start();await held}
    const json={reason:decision,zone:'Asia/Riyadh',next_at:decision==='QUIET_HOURS'?1900000000:null};
    await route.fulfill({json});
  });
  page.on('request',request=>{if(request.method()==='POST'&&!request.url().endsWith('/preview'))writes++});
  await check.press('Enter');
  await pending;
  const delay=panel.locator('input[name=delay]');
  await delay.fill('45');
  const expectReason=async(code,copy)=>{
    reason=code;
    await check.press('Enter');
    await expect(status).toContainText(copy);
  };
  await expectReason('HUMAN_CONTROL',ar?'موظف':'Human control');
  const response=page.waitForResponse(r=>r.url().endsWith('/followups/preview'));
  release();
  await response;
  await expect(status).toContainText(ar?'موظف':'Human control');
  await expectReason('CONSENT_REQUIRED',ar?'موافقة':'consent');
  await expectReason('QUIET_HOURS','Asia/Riyadh');
  await expectReason('TEMPLATE_UNAPPROVED',ar?'القالب':'template');
  await expectReason('OPT_OUT',ar?'الاشتراك':'Opted out');
  await expectReason('X_MANUAL_ONLY',ar?'يدويًا':'manual');
  await expect(check).toBeFocused();
  await expect(delay).toHaveValue('45');
  expect(writes).toBe(0);
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();
});
