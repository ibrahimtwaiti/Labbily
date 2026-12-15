const {test,expect}=require('./fixture.cjs');

function gate(){
  let release;
  const waiting=new Promise(resolve=>{release=resolve});
  return {waiting,release};
}
async function expectIndicator(element){
  await expect(element).toBeVisible();
  await expect(element).toHaveAttribute('role','status');
  const before=await element.evaluate(el=>{
    const style=getComputedStyle(el,'::before');
    return [style.backgroundImage,style.borderTopStyle,style.borderRadius];
  });
  expect(before).toEqual(['none','solid','50%']);
}

test('provider sees one branded indicator through initial load and concurrent refresh',async({page})=>{
  const startup=gate();
  await page.route('**/api/catalog?*',async route=>{await startup.waiting;await route.continue()});
  await page.goto('/login?lang=ar');
  await expect(page.locator('.boot-loading')).toBeVisible();
  await expect(page.locator('.boot-label')).toHaveCSS('font-family',/Tajawal/);
  startup.release();
  await page.locator('[name=email]').fill('ui@example.test');
  await page.locator('[name=password]').fill('ui-only-long-password');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/app');
  const integration=gate();
  await page.route('**/api/admin/integrations',async route=>{await integration.waiting;await route.continue()});
  await page.goto('/app/integrations?lang=ar');
  await expect(page.locator('.app-main [data-loading=table] .sk-row')).toHaveCount(7);
  await expect(page.locator('.request-activity:visible')).toHaveCount(0);
  integration.release();
  const refresh=page.locator('#integration-refresh');
  await expect(refresh).toBeVisible();
  const first=gate(),last=gate();
  // Keep interception installed while both requests are in flight.
  const bothStarted=gate(),started=new Set();
  await page.route(/\/api\/admin\/(integrations|tenants)$/,async route=>{
    const resource=route.request().url().split('/').pop();
    started.add(resource);
    if(started.size===2)bothStarted.release();
    await (resource==='integrations'?first:last).waiting;
    await route.continue();
  });
  await refresh.click();
  await bothStarted.waiting;
  const chip=page.locator('.request-activity');
  await expectIndicator(chip);
  const received=page.waitForResponse(response=>response.url().endsWith('/api/admin/integrations'));
  first.release();
  await received;
  await expect(chip).toBeVisible();
  last.release();
  await expect(chip).toHaveCount(0);
});

test('standalone authorization clears its branded loader on failure',async({page})=>{
  const pending=gate();
  await page.route('**/api/me',async route=>{await pending.waiting;await route.fulfill({status:401,json:{}})});
  await page.goto('/api/v2/oauth/instagram/callback');
  await expectIndicator(page.locator('#oauth-status'));
  pending.release();
  await expect(page.locator('#oauth-status')).toContainText('Sign in again');
  await expect(page.locator('.loading')).toHaveCount(0);
});

for(const lang of ['ar','en'])test('startup alignment, type, motion and failure recovery '+lang,async({page},info)=>{
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:lang==='ar'?'dark':'light'});
  const hold=gate();
  await page.route('**/api/catalog?*',async route=>{await hold.waiting;await route.abort()},{times:1});
  await page.goto('/login?lang='+lang);
  const boot=page.locator('.boot-loading');
  await expect(boot).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  const face=lang==='ar'?'Tajawal':'Inter';
  await expect(boot.locator('.boot-label')).toHaveCSS('font-family',new RegExp(face));
  expect(await page.evaluate(f=>document.fonts.check('500 13px "'+f+'"'),face)).toBe(true);
  const logo=boot.locator('.boot-logo');
  await expect(logo).toHaveCSS('background-image',new RegExp('logos/on-'+(lang==='ar'?'dark':'light')+'.svg'));
  const box=await logo.boundingBox(),label=await boot.locator('.boot-label').boundingBox();
  const {width,height}=page.viewportSize();
  expect(Math.abs(box.x+box.width/2-width/2)).toBeLessThan(2);
  expect(Math.abs((box.y+label.y+label.height-height)/2)).toBeLessThan(2);
  expect(await boot.locator('.boot-track').evaluate(el=>getComputedStyle(el,'::before').animationName)).toBe('none');
  const still=await page.screenshot();
  await info.attach('startup-'+lang,{body:still,contentType:'image/png'});
  // Compare the same reduced-motion frame in each engine without cross-OS font baselines.
  expect((await page.screenshot()).equals(still)).toBe(true);
  hold.release();
  await page.locator('#reload').click();
  await expect(page.locator('#login-form')).toBeVisible();
  await expect(boot).toHaveCount(0);
});

test('slow content gets one shaped status, fast replacement leaves no placeholder',async({page,baseURL},info)=>{
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},
    data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const [view,url,shape] of [
    ['inbox','**/api/v2/tickets?*','.sk-person'],['contacts','**/api/v2/crm/contacts?*','.sk-row'],
    ['tasks','**/api/tasks?*','.sk-calendar'],['reports','**/api/v2/analytics/lifecycle/summary','.sk-chart'],
    ['overview','**/api/v2/dashboard/summary','.sk-metric'],
    ['settings','**/api/v2/workspace/organization','.sk-field']
  ]){
    const hold=gate(),requested=gate();
    await page.route(url,async route=>{requested.release();await hold.waiting;await route.continue()},{times:1});
    await page.goto('/app/'+view+'?lang=en'+(view==='settings'?'&section=organization':''));
    await requested.waiting;
    const pending=page.locator('#main .content-skeleton');
    await expect(pending).toHaveCount(1);
    await expect(pending).toHaveAttribute('role','status');
    await expect(pending.locator(shape).first()).toBeVisible();
    expect(await pending.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThan(2);
    await info.attach(view,{body:await page.screenshot(),contentType:'image/png'});
    hold.release();
    await expect(pending).toHaveCount(0);
    await expect(page.locator('#main:not([aria-busy])')).toBeVisible();
    await expect(page.locator('#retry')).toHaveCount(0);
  }
});

test('a stalled read reaches retry and fast work never mounts an overlay',async({page})=>{
  await page.addInitScript(()=>{
    const timeout=AbortSignal.timeout.bind(AbortSignal);
    // Expire the first read deterministically, without waiting thirty seconds or changing writes.
    AbortSignal.timeout=ms=>{
      if(ms!==30000)return timeout(ms);
      AbortSignal.timeout=timeout;
      return AbortSignal.abort(new DOMException('Timed out','TimeoutError'));
    };
  });
  await page.goto('/login?lang=en');
  await expect(page.locator('#main')).toContainText('Loading timed out');
  await page.locator('#reload').click();
  await expect(page.locator('#login-form')).toBeVisible();
  expect(await page.evaluate(async()=>{
    const host=document.querySelector('#main');
    const observer=new MutationObserver(()=>{});
    observer.observe(host,{childList:true});
    await loadingLayer(host,'builder',()=>Promise.resolve());
    const count=observer.takeRecords().length;
    observer.disconnect();
    return count;
  })).toBe(0);
});
