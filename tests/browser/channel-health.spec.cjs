const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
// axe scans at rest: wait for the page's entrance animations (finite, rendered) to finish (QUALITY-AUDIT: animated state is never scanned).
const atRest=page=>page.locator('#main').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity&&a.effect?.target?.checkVisibility?.()!==false).map(a=>a.finished)));

// P15.4 A: "My channels", the reconnect alert and the channel notification (docs/superpowers/specs/2026-12-18-company-channel-health-design.md).
// States come from tests/test_channel_health.py; here the real response is extended with a broken and a quiet account.
async function signIn(page,lang='en'){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill('meta@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL(/\/app/);
}
const day=86400,now=()=>Math.floor(Date.now()/1000);
const extra=()=>[
  {id:'ui-ig-broken',channel:'instagram',label:'@labbily.shop',source:'meta',status:'broken',last_inbound_at:now()-3*day,last_outbound_at:now()-3*day,week:[4,3,5,0,0,0,0],week_total:12},
  {id:'ui-tg-quiet',channel:'telegram',label:'Labbily bot',source:'zernio',status:'quiet',last_inbound_at:now()-3*day,last_outbound_at:null,week:[6,5,7,0,0,0,0],week_total:18}];
// Rewrites GET /api/v2/channel-health; edit(data) changes the JSON before the page reads it.
const health=(page,edit)=>page.route('**/api/v2/channel-health',async route=>{
  const response=await route.fetch(),data=await response.json();edit(data);
  data.summary={ok:0,quiet:0,broken:0,pending:0};for(const a of data.accounts)data.summary[a.status]++;
  await route.fulfill({response,json:data});
});
const withProblems=data=>{data.accounts=[...data.accounts,...extra()]};

for (const lang of ['en','ar']) {
  test('My channels shows each account with its state in '+lang,async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await signIn(page,lang);
    await health(page,withProblems);
    await page.goto('/app/channels?lang='+lang);
    const section=page.locator('.ch-mine');
    await expect(section.locator('h2')).toHaveText(lang==='en'?'My channels':'قنواتي');
    await expect(section.locator('.ch-card')).toHaveCount(3);
    await expect(page.locator('.channel-fan')).toHaveCount(0);
    const broken=section.locator('[data-ch-account=ui-ig-broken]');
    await expect(broken).toHaveAttribute('data-status','broken');
    await expect(broken.locator('[data-ch-reconnect]')).toBeVisible();
    await expect(broken.locator('[data-ch-test]')).toHaveCount(0);
    await expect(section.locator('[data-ch-account=ui-tg-quiet] .pc-pill')).toHaveText(lang==='en'?'Unusually quiet':'هادئة على غير العادة');
    await expect(section.locator('.ch-card svg.ch-spark')).toHaveCount(3);
    await expect(page.locator('.app-row[data-app=whatsapp]')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

test('reconnect opens the channel connector and the test message stays in the simulation',async({page})=>{
  await signIn(page);
  await health(page,withProblems);
  await page.goto('/app/channels?lang=en');
  const working=page.locator('.ch-card[data-status=ok]').first();
  await working.locator('[data-ch-test]').click();
  await expect(working.locator('.ch-result')).toHaveText(/simulation only/);
  await page.locator('[data-ch-account=ui-ig-broken] [data-ch-reconnect]').click();
  await expect(page.locator('#instagram-connect')).toBeInViewport();
  await expect(page.locator('.catalog-hero')).toBeHidden();
});

test('the alert on Home returns only for a new failure and the notification opens the card',async({page})=>{
  await signIn(page);
  let accounts=[extra()[0]];
  await page.route('**/api/v2/channel-health',async route=>{
    const response=await route.fetch(),data=await response.json();data.accounts=[...data.accounts,...accounts];
    await route.fulfill({response,json:data});
  });
  await page.goto('/app/overview?lang=en');
  const alert=page.locator('.ch-alert');
  await expect(alert).toContainText('@labbily.shop');
  await alert.getByRole('button',{name:'Dismiss alert'}).click();
  await expect(alert).toHaveCount(0);
  const checked=page.waitForResponse('**/api/v2/channel-health');
  await page.reload();
  await checked;
  await expect(page.locator('#main')).not.toHaveAttribute('aria-busy','true');
  await expect(alert).toHaveCount(0);
  accounts=[...extra()].map(a=>({...a,status:'broken'}));
  await page.goto('/app/inbox?lang=en');
  await expect(alert).toContainText('2 channels need reconnection');
  // The inbox shares the screen height with the alert instead of running below it.
  expect(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight)).toBeLessThanOrEqual(1);
  await alert.getByRole('link',{name:'Reconnect'}).click();
  await expect(page).toHaveURL(/\/app\/channels\?account=ui-ig-broken/);
  await expect(page.locator('[data-ch-account=ui-ig-broken]')).toBeFocused();

  await page.route('**/api/v2/notifications?limit=30',route=>route.fulfill({json:{unread:1,items:[{id:'n-ch',title:'Channel needs reauthorization: Labbily bot',entity_id:'ui-tg-quiet',read:0,created_at:new Date().toISOString(),kind:'channel',silent:0}]}}));
  await page.route('**/api/v2/notifications/n-ch/read',route=>route.fulfill({json:{ok:true}}));
  await page.goto('/app/overview?lang=en');
  await page.locator('#notification-bell').click();
  await page.locator('[data-channel-account=ui-tg-quiet]').click();
  await expect(page).toHaveURL(/\/app\/channels\?account=ui-tg-quiet/);
  await expect(page.locator('[data-ch-account=ui-tg-quiet]')).toBeFocused();
});

for (const lang of ['en','ar']) {
  test('My channels and the alert have no axe violations in '+lang,async({page})=>{
    await signIn(page,lang);
    await health(page,withProblems);
    for (const path of ['/app/channels','/app/overview']) {
      await page.goto(path+'?lang='+lang);
      await expect(page.locator(path.endsWith('channels')?'.ch-mine':'.ch-alert')).toBeVisible();
      await atRest(page);
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
      expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target).join(' '))).toEqual([]);
    }
  });
}

// P15 final review: while Meta is hidden, "Reconnect" on a Meta account must not open the provider's simulated connect.
test('reconnect on a Meta account never falls back to the provider simulation',async({page})=>{
  await signIn(page);
  await health(page,withProblems);
  await page.route('**/api/v2/accounts',async route=>{
    if(route.request().method()!=='GET')return route.fallback();
    const response=await route.fetch(),data=await response.json();if(data.meta)data.meta.visible=false;
    await route.fulfill({response,json:data});
  });
  await page.goto('/app/channels?lang=en');
  // This fixture has no provider simulation, so give the Instagram row the provider's button and watch whether it is used.
  await page.locator('.app-row[data-app=instagram]').evaluate(row=>{const b=document.createElement('button');b.type='button';
    b.dataset.simulate='instagram';b.addEventListener('click',()=>{window.__simulated=true});row.append(b)});
  await expect(page.locator('.app-row[data-app=instagram] [data-connect]')).toHaveCount(0);
  await page.locator('[data-ch-account=ui-ig-broken] [data-ch-reconnect]').click();
  // Nothing Meta can do here while hidden: the member lands on the accounts list, where the account still is.
  await expect(page.locator('#account-search')).toBeVisible();
  expect(await page.evaluate(()=>window.__simulated===true)).toBe(false);
});

// CI webkit-mobile: a read cut short by navigation can resolve without a body; Home and Channels must not throw.
test('an empty channel-health answer renders nothing and throws nothing',async({page})=>{
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await signIn(page);
  await page.route('**/api/v2/channel-health',route=>route.fulfill({status:200,json:{}}));
  await page.goto('/app/overview?lang=en');
  await expect(page.locator('[data-yd=tasks]')).toBeVisible();
  await expect(page.locator('[data-yd=channels]')).toHaveCount(0);
  await page.goto('/app/channels?lang=en');
  await expect(page.locator('.catalog-hero')).toBeVisible();
  await expect(page.locator('.fc, .ch-alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});
