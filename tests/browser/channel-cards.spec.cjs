const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
// axe scans at rest: wait for the page's entrance animations (finite, rendered) to finish (QUALITY-AUDIT: animated state is never scanned).
const atRest=page=>page.locator('#main').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity&&a.effect?.target?.checkVisibility?.()!==false).map(a=>a.finished)));

// P13 owner review: one row per channel in framed groups (Messaging, Reviews, Site tools, Integrations), each with a
// colour logo, provider chips (Meta direct, Zernio), a state chip and its actions; a fan of channel cards above them.
// Unavailable services say so and offer no action. Meta hidden by the service provider removes new-connection actions only.
async function signIn(page,email='meta@example.test',lang='en'){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL(/\/(app|provider)/);
}
const group=(page,id)=>page.locator('section[aria-labelledby=apps-'+id+'] .app-row');
const row=(page,key)=>page.locator('.app-row[data-app='+key+']');
// Rewrites GET /api/v2/accounts; edit(data) changes the JSON before the page reads it.
const accounts=(page,edit)=>page.route('**/api/v2/accounts',async route=>{
  if(route.request().method()!=='GET')return route.fallback();
  const response=await route.fetch(),data=await response.json();edit(data);await route.fulfill({response,json:data});
});
// P15.4: with channel health, the hero is "My channels" (A) or the guided first connection (C). Without that response the
// page falls back to the fan, which these tests cover.
const noHealth=page=>page.route('**/api/v2/channel-health',route=>route.fulfill({status:503,json:{detail:'unavailable'}}));
const clipped=page=>page.locator('.app-row').evaluateAll(rows=>rows.filter(c=>c.scrollWidth>c.clientWidth+1||[...c.querySelectorAll('h4,p,.status,button,a')].some(e=>e.scrollWidth>e.clientWidth+1)).map(c=>c.dataset.app));

test('rows are grouped, branded and show connected, attention, blocked and unavailable states',async({page})=>{
  await signIn(page);
  // The fixture tenant has one WhatsApp account. Add an Instagram account whose authorization expired (attention) and
  // a disconnected Messenger Page, which does not count, while Meta's Page signup is closed (blocked); TikTok and Snapchat are ineligible on the server (unavailable).
  await accounts(page,data=>{
    const wa=data.accounts.find(a=>a.channel==='whatsapp');delete data.simulation;
    data.accounts=[...data.accounts.filter(a=>a.channel!=='messenger'),{...wa,id:'ui-ig-expired',channel:'instagram',label:'@labbily.expired',token_health:'expired'},
      {...wa,id:'ui-fb-gone',channel:'messenger',label:'Disconnected Page',state:'disconnected'}];
  });
  await page.route('**/api/v2/meta/pages',async route=>{const response=await route.fetch();await route.fulfill({response,json:{...await response.json(),signup_available:false}})});
  await page.goto('/app/channels?lang=en');
  await expect(page.getByRole('heading',{name:'Messaging channels'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Site tools'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Integrations'})).toBeVisible();
  const channels=group(page,'channels');
  await expect(channels).toHaveCount(5);
  for (const key of ['whatsapp','messenger','instagram','tiktok','snapchat'])
    await expect(row(page,key).locator('.app-row-logo .channel-logo')).toHaveCount(1);
  await expect(row(page,'whatsapp')).toHaveAttribute('data-state','connected');
  await expect(row(page,'whatsapp').locator('.status')).toHaveText(/Connected · \d+/);
  await expect(row(page,'whatsapp').getByRole('button',{name:'Manage connection'})).toBeVisible();
  await expect(row(page,'whatsapp').locator('[data-provider=meta]')).toHaveText('Meta direct');
  await expect(row(page,'instagram')).toHaveAttribute('data-state','attention');
  await expect(row(page,'instagram').locator('.status')).toHaveText('Needs attention');
  await expect(row(page,'messenger')).toHaveAttribute('data-state','blocked');
  await expect(row(page,'messenger').locator('.status')).toHaveText('Waiting for provider setup');
  await expect(row(page,'messenger').getByRole('button',{name:'Set up connection'})).toBeVisible();
  for (const key of ['tiktok','snapchat']) {
    await expect(row(page,key)).toHaveAttribute('data-state','unavailable');
    await expect(row(page,key).locator('.status')).toHaveText('Not available');
    await expect(row(page,key).locator('button, a')).toHaveCount(0);
  }
  await expect(group(page,'site').filter({hasText:'Lead forms'}).getByRole('link',{name:'Manage forms'})).toHaveAttribute('href',/section=lead-forms/);
  await expect(group(page,'integrations').filter({hasText:'Meta catalogue and ads'}).getByRole('link',{name:'Open'})).toHaveAttribute('href',/\/app\/metadata/);

  // The logo sits beside the title, and nothing in a row is clipped.
  const beside=await page.locator('.app-row').evaluateAll(rows=>rows.filter(c=>{
    const logo=c.querySelector('.app-row-logo').getBoundingClientRect(),title=c.querySelector('h4').getBoundingClientRect();
    return !(title.top<logo.bottom&&title.bottom>logo.top);
  }).map(c=>c.dataset.app));
  expect(beside).toEqual([]);
  expect(await clipped(page)).toEqual([]);

  // Search narrows the rows and hides empty groups; a tab keeps only its group; the connect action opens the setup panel.
  await page.locator('#app-search').fill('Instagram');
  await expect(page.locator('.app-row:visible')).toHaveCount(1);
  await expect(page.locator('.app-group:visible')).toHaveCount(1);
  await page.locator('#app-search').fill('');
  await page.locator('#apps-tab-site').click();
  await expect(page.locator('.app-group:visible')).toHaveCount(1);
  await expect(page.locator('#apps-tab-site')).toHaveAttribute('aria-pressed','true');
  await page.locator('#apps-tab-all').click();
  await row(page,'instagram').locator('[data-connect]').click();
  await expect(page.locator('#instagram-connect')).toBeInViewport();
  await expect(page.locator('.catalog-hero')).toBeHidden();
});

test('the fan leads with WhatsApp and opens the same panel as its row',async({page})=>{
  await signIn(page);
  await noHealth(page);
  await page.goto('/app/channels?lang=en');
  const fan=page.locator('.channel-fan');
  await expect(fan).toHaveAttribute('role','group');
  const whatsapp=fan.locator('.fan-card[data-fan=whatsapp]');
  await expect(whatsapp).toHaveAttribute('data-i','0');
  await expect(whatsapp).toHaveAttribute('data-state','connected');
  expect(await fan.locator('.fan-card').count()).toBeLessThanOrEqual(7);
  await expect(page.locator('.catalog-summary [data-tone=success]')).toContainText('1 connected');
  await whatsapp.click();
  await expect(page.locator('#meta-prepare')).toBeInViewport();
});

test('hidden Meta keeps existing accounts and removes new Meta connections',async({page})=>{
  await signIn(page);
  await accounts(page,data=>{delete data.simulation;data.meta={visible:false}});
  await page.goto('/app/channels?lang=en');
  await expect(row(page,'whatsapp').locator('[data-linked=whatsapp]')).toHaveText('Accounts · 1');
  await expect(row(page,'whatsapp').locator('[data-connect]')).toHaveCount(0);
  await expect(row(page,'whatsapp').locator('.status')).toHaveText(/Connected · 1/);
  for (const key of ['instagram','messenger']) {
    await expect(row(page,key).locator('[data-connect]')).toHaveCount(0);
    await expect(row(page,key)).toHaveAttribute('data-state','unavailable');
  }
  await expect(page.locator('.fan-card[data-fan=instagram]')).toHaveCount(0);
});

test('hiding the direct Meta connection keeps WhatsApp and Instagram offered through Zernio',async({page})=>{
  await signIn(page);
  await noHealth(page);
  await accounts(page,data=>{data.meta={visible:false};data.simulation={linked:[],...data.simulation,channels:['whatsapp','instagram','messenger','x']}});
  await page.goto('/app/channels?lang=en');
  for (const key of ['instagram','messenger']) {
    await expect(row(page,key).locator('.app-row-via [data-provider]')).toHaveText(['Zernio']);
    await expect(row(page,key).locator('[data-connect]')).toHaveCount(0);
    await expect(row(page,key).locator('[data-simulate='+key+']')).toHaveText('Set up connection');
  }
  // WhatsApp keeps its existing direct account and still offers the provider connection.
  await expect(row(page,'whatsapp').locator('.app-row-via [data-provider]')).toHaveText(['Meta direct','Zernio']);
  await expect(row(page,'whatsapp').locator('[data-connect]')).toHaveCount(0);
  await expect(row(page,'whatsapp').locator('[data-simulate=whatsapp]')).toBeVisible();
  await expect(page.locator('.fan-card[data-fan=instagram]')).toHaveCount(1);
});

test('a channel offered by Meta and Zernio is one row with both providers',async({page})=>{
  await signIn(page);
  await accounts(page,data=>{data.simulation={linked:[],...data.simulation,channels:['whatsapp','x','telegram','googlebusiness']}});
  await page.goto('/app/channels?lang=en');
  await expect(row(page,'whatsapp')).toHaveCount(1);
  await expect(row(page,'whatsapp').locator('.app-row-via [data-provider]')).toHaveText(['Meta direct','Zernio']);
  await expect(row(page,'whatsapp').locator('[data-connect]')).toHaveText('Meta · Manage connection');
  await expect(row(page,'whatsapp').locator('[data-simulate=whatsapp]')).toHaveText(/^Zernio · /);
  await expect(row(page,'x').locator('.app-row-via [data-provider]')).toHaveText(['Zernio']);
  await expect(row(page,'x').locator('[data-simulate=x]')).toHaveText('Set up connection');
  await expect(group(page,'reviews')).toHaveCount(1);
});

test('reduced motion lays the fan out without rotation',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await signIn(page);
  await noHealth(page);
  await page.goto('/app/channels?lang=en');
  await expect(page.locator('.fan-card').first()).toBeVisible();
  const transforms=await page.locator('.fan-card').evaluateAll(cards=>cards.map(c=>getComputedStyle(c).transform));
  expect(transforms.length).toBeGreaterThan(0);
  // matrix(a,b,c,d,tx,ty): no rotation when b and c are 0.
  expect(transforms.filter(t=>t!=='none'&&!/^matrix\(1, 0, 0, 1,/.test(t))).toEqual([]);
});

// Role boundaries (sales and reader get 403 on the accounts API) are in tests/test_channel_cards.py.
for (const lang of ['ar','en']) for (const width of [390,820,1440]) test(`channel rows fit at ${width}px in ${lang}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await signIn(page,'meta@example.test',lang);
  await page.goto('/app/channels?lang='+lang);
  await expect(page.locator('.app-row').first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  expect(await clipped(page)).toEqual([]);
  if (width===1440) {
    await atRest(page);
    const result=await new AxeBuilder({page}).include('.channel-apps').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
    expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')).join(', '))).toEqual([]);
  }
});

for(const lang of ['en','ar']) test('routing validation preserves inputs and explains hours in '+lang,async({page})=>{
  await signIn(page,'service@example.test',lang);
  await page.goto('/app/channels?lang='+lang);
  await page.locator('#channel-accounts').click();
  await page.locator('#service-hours').click();
  const dialog=page.locator('dialog[open]');
  await dialog.locator('[name=start_hour]').fill('16');
  await dialog.locator('[name=end_hour]').fill('15');
  await dialog.locator('button[type=submit]').click();
  await expect(dialog.locator('.error')).toHaveText(lang==='en'?'Choose an end hour after the start hour.':'اختر ساعة انتهاء تلي ساعة البدء.');
  await expect(dialog.locator('[name=start_hour]')).toHaveValue('16');
});
