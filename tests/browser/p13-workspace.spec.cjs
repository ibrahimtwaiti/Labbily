const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

for(const [width,lang,theme] of [[390,'ar','dark'],[768,'en','light'],[1440,'ar','light'],[1920,'en','dark']]){
 test('Channel usage, keyboard and private draft '+width,async({page,baseURL})=>{
  const ar=lang==='ar',compact=width<1000;
  await page.setViewportSize({width,height:compact?844:1000});
  await page.emulateMedia({colorScheme:theme,reducedMotion:compact?'reduce':'no-preference'});
  const login=async(email,password)=>{
    const result=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email,password}});
    expect(result.ok()).toBeTruthy();
    return {Origin:baseURL,'X-CSRF-Token':(await (await page.request.get('/api/me')).json()).csrf};
  };
  const provider=await login('ui@example.test','ui-only-long-password');
  if(width===1920){
    await page.goto('/provider/integrations?workspace=ui-service&lang=en');
    const toggle=page.locator('[data-simulation-toggle]');
    await toggle.press('Enter');
    await page.getByRole('alertdialog').getByRole('button',{name:'Enable Zernio simulation'}).press('Enter');
    await expect(toggle).toBeFocused();
    await expect(toggle).toContainText('Pause');
  }else{
    const result=await page.request.put('/api/admin/workspaces/ui-service/zernio',{headers:provider,data:{enabled:true}});
    expect(result.ok()).toBeTruthy();
  }
  await page.context().clearCookies();
  const headers=await login('meta@example.test','service-test-password');
  const post=async(path,data={})=>{
    const result=await page.request.post('/api/'+path,{headers,data});
    expect(result.ok()).toBeTruthy();
    return result.json();
  };
  const {state}=await post('v2/zernio/start',{channel:'x'});
  const {account}=await post('v2/zernio/complete',{state,decision:'allow'});
  await post('v2/zernio/social/'+account+'/sample');
  await post('__test__/drain-events');
  await page.goto('/app/channels?lang='+lang);
  const search=page.locator('.channel-apps header input');
  await search.fill(ar?'تويتر':'Twitter');
  const trigger=page.locator('[data-simulate=x]');
  await trigger.press('Enter');
  const drawer=page.locator('.v3-drawer[open]');
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await expect(page.locator('html')).toHaveAttribute('dir',ar?'rtl':'ltr');
  await drawer.locator('[data-usage] summary').press('Enter');
  await expect(drawer.locator('[data-usage]')).toContainText(ar?'عناصر خاصة 1':'Private items 1');
  await expect(drawer.locator('[data-usage]')).toContainText(ar?'عناصر علنية 1':'Public items 1');
  await expect(drawer).toContainText(ar?'الرصيد':'funding');
  await page.evaluate(()=>document.fonts.ready);
  // Keyboard interaction above runs during entry. Check contrast only at the final opacity.
  await drawer.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
  await expect(drawer).toHaveCSS('opacity','1');
  const stats=await drawer.evaluate(el=>[el.scrollWidth-el.clientWidth,getComputedStyle(el).animationDuration,getComputedStyle(el).transitionDuration]);
  expect(stats[0]).toBeLessThanOrEqual(1);
  if(process.env.P13_SCREENSHOTS)await page.screenshot({path:'qa-reports/usage-'+width+'.png'});
  const axe=await new AxeBuilder({page}).include('dialog[open].v3-drawer').withRules(['color-contrast','button-name','label','aria-valid-attr-value']).analyze();
  expect(axe.violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])])).toEqual([]);
  await drawer.locator('[data-choice=health]').press('Enter');
  await expect(drawer.locator('[data-progress]')).toContainText(ar?'تم التحقق':'checked');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(search).toHaveValue(ar?'تويتر':'Twitter');
  await page.goto('/app/inbox?lang='+lang);
  const sheet=page.locator('.inbox-options');
  await sheet.locator('summary').first().press('Enter');
  const filter=sheet.locator('[name=channel]');
  const response=page.waitForResponse(r=>r.url().includes('/api/v2/tickets?')&&r.url().includes('channel=x'));
  await filter.selectOption('x',{force:true});
  await response;
  await sheet.locator('[data-sheet-close]').press('Enter');
  const row=page.locator('.inbox-row').filter({hasText:'@demo'});
  await expect(row).toHaveCount(1);
  const box=()=>row.evaluate(el=>[el.offsetWidth,el.offsetHeight]);
  const initial=await box();
  await row.press('Enter');
  const form=page.locator('#service-composer'),body=form.locator('[name=body]');
  await expect(form).toContainText('X (Twitter)');
  await expect(page.locator('#ticket-automation')).toHaveText(ar?'الرد بواسطة موظف فقط':'Human replies only');
  await expect(page.locator('.message-sender bdi').first()).toHaveText('@demo');
  if(width===390||width===1440){
    const owner=page.locator('#assignee-pick');
    await owner.locator('summary').click();
    await owner.locator('.assign-me').click();
    await expect(owner.locator('[data-owner-name]')).toHaveText('Meta QA');
    if(await page.locator('#customer-context').isHidden())await page.locator('#thread-details').press('Enter');
    await expect(page.locator('#customer-context')).toContainText(ar?'رسالة خاصة':'Private message');
    if(compact){
      await page.keyboard.press('Escape');
      await expect(page.locator('#thread-details')).toBeFocused();
    }
  }
  await body.fill('Hi @demo مرحبًا');
  await form.locator('[data-mode=note]').click();
  await expect(body).toHaveValue('');
  await body.fill('Team only');
  if(process.env.P13_SCREENSHOTS)await page.screenshot({path:'qa-reports/draft-'+width+'.png'});
  if(await page.locator('#back-to-tickets').isVisible()){
    await page.locator('#back-to-tickets').press('Enter');
    await expect(row).toBeFocused();
    await expect(filter).toHaveValue('x');
    await row.press('Enter');
    await expect(body).toHaveValue('Team only');
  }else expect(await box()).toEqual(initial);
  await form.locator('[data-mode=out]').click();
  await expect(body).toHaveValue('Hi @demo مرحبًا');
  console.log(JSON.stringify({width,theme,lang,stats,initial}));
  await form.locator('.composer-send').click();
  await expect(body).toHaveValue('');
  await expect(page.locator('.service-messages')).not.toContainText('Team only');
 });
}
