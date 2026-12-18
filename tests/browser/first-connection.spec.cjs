const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
// axe scans at rest: wait for the page's entrance animations (finite, rendered) to finish (QUALITY-AUDIT: animated state is never scanned).
const atRest=page=>page.locator('#main').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity&&a.effect?.target?.checkVisibility?.()!==false).map(a=>a.finished)));

// P15.4 C: the guided first connection (docs/superpowers/specs/2026-12-18-company-first-connection-design.md).
async function signIn(page,lang='en'){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill('meta@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL(/\/app/);
}
const health=(page,edit)=>page.route('**/api/v2/channel-health',async route=>{
  const response=await route.fetch(),data=await response.json();edit(data);await route.fulfill({response,json:data});
});
const setupChannels=(page,channels)=>page.route('**/api/v2/workspace-setup/draft',async route=>{
  if(route.request().method()!=='GET')return route.fallback();
  const response=await route.fetch(),data=await response.json();data.draft.channels=channels;await route.fulfill({response,json:data});
});

for (const lang of ['en','ar']) {
  test('a company without channels is guided from choice to connection in '+lang,async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await signIn(page,lang);
    await health(page,d=>{d.accounts=[]});
    await setupChannels(page,['instagram']);
    await page.goto('/app/channels?lang='+lang);
    const guide=page.locator('.fc');
    await expect(guide.locator('h2')).toHaveText(lang==='en'?'Connect your first channel':'اربط قناتك الأولى');
    await expect(page.locator('.channel-fan, .ch-mine')).toHaveCount(0);
    await expect(guide.locator('.fc-step')).toHaveCount(3);
    await expect(guide.locator('.fc-step').first()).toHaveAttribute('aria-current','step');
    // The channel chosen in the setup checklist comes first and is selected.
    const first=guide.locator('.fc-choice').first();
    await expect(first).toContainText('Instagram');
    await expect(first).toContainText(lang==='en'?'Chosen in setup':'اخترتها في الإعداد');
    await expect(first.locator('input')).toBeChecked();
    await guide.locator('.fc-choice',{hasText:'WhatsApp'}).click();
    await expect(guide.locator('[data-fc-choose]')).toContainText('WhatsApp');
    await guide.locator('.fc-choice').first().click();
    await guide.locator('[data-fc-choose]').click();
    await expect(guide.locator('.fc-step').nth(1)).toHaveAttribute('aria-current','step');
    await expect(guide.locator('#fc-count')).toHaveText(lang==='en'?'1 of 3 complete':'1 من 3 مكتملة');
    // The choice survives a reload.
    await page.reload();
    await expect(guide.locator('[data-fc-connect]')).toContainText('Instagram');
    await guide.locator('[data-fc-connect]').click();
    // The connector opens at its header; on a phone in Arabic its steps can push the button itself below the fold.
    await expect(page.locator('#instagram-connect')).toBeVisible();
    await expect(page.locator('section:has(#instagram-connect) .connector-header')).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

test('after connecting, the test message completes the guide and My channels takes its place',async({page})=>{
  await signIn(page);
  let untested=true;
  await health(page,d=>{if(untested)d.accounts.forEach(a=>a.tested=false)});
  await page.addInitScript(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('labbily.first-connection.'))localStorage.removeItem(k)});
  await page.goto('/app/channels?lang=en');
  await expect(page.locator('.ch-mine')).toBeVisible();
  await expect(page.locator('.fc')).toHaveCount(0);
  // A member who started the guide sees step 3 until a channel has been tried.
  const me=await page.evaluate(async()=>(await (await fetch('/api/me')).json()).id);
  await page.addInitScript(id=>localStorage.setItem('labbily.first-connection.'+id,JSON.stringify({channel:'whatsapp',started:true})),me);
  await page.reload();
  const guide=page.locator('.fc');
  await expect(guide.locator('.fc-step').nth(2)).toHaveAttribute('aria-current','step');
  await expect(guide.locator('#fc-count')).toHaveText('2 of 3 complete');
  await guide.locator('[data-fc-test]').click();
  await expect(guide.locator('h2')).toHaveText('Your channel is ready');
  await expect(guide.locator('.fc-result')).toHaveText(/simulation only/);
  untested=false;
  await guide.locator('[data-fc-finish]').click();
  await expect(page.locator('.ch-mine')).toBeVisible();
  await expect(page.locator('.fc')).toHaveCount(0);
});

test('Home sends a company without channels to the guide',async({page})=>{
  await signIn(page);
  await health(page,d=>{d.accounts=[]});
  await page.goto('/app/overview?lang=en');
  const tile=page.locator('[data-yd=channels]');
  await expect(tile).toContainText('Connect your first channel');
  await tile.click();
  await expect(page.locator('.fc')).toBeVisible();
});

for (const lang of ['en','ar']) {
  test('the guide has no axe violations in '+lang,async({page})=>{
    await signIn(page,lang);
    await health(page,d=>{d.accounts=[]});
    await page.goto('/app/channels?lang='+lang);
    await expect(page.locator('.fc')).toBeVisible();
    await atRest(page);
    const result=await new AxeBuilder({page}).include('.fc').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
    expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target).join(' '))).toEqual([]);
  });
}

// P15 final review: a company offered no channel (Meta hidden, provider off) gets no guide it cannot finish.
test('no guide when the provider offers this company no channel',async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await signIn(page);
  await health(page,d=>{d.accounts=[]});
  await page.route('**/api/v2/accounts',async route=>{
    if(route.request().method()!=='GET')return route.fallback();
    const response=await route.fetch(),data=await response.json();
    data.accounts=[];delete data.simulation;if(data.meta)data.meta.visible=false;
    await route.fulfill({response,json:data});
  });
  await page.goto('/app/channels?lang=en');
  await expect(page.locator('.catalog-hero')).toBeVisible();
  await expect(page.locator('.app-row [data-connect], .app-row [data-simulate]')).toHaveCount(0);
  await expect(page.locator('.fc')).toHaveCount(0);
  expect(errors).toEqual([]);
});
