const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

// P10-R R5: channels, site tools and integrations in three groups; one card shape with the brand mark beside the
// title, a state chip and a stable action row. Unavailable services say so and offer no connect action.
async function signIn(page,email='meta@example.test',lang='en'){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL(/\/(app|provider)/);
}
const group=(page,id)=>page.locator('section[aria-labelledby=apps-'+id+'] .app-card');

test('cards are grouped, branded and show connected, attention, blocked and unavailable states',async({page})=>{
  await signIn(page);
  // The fixture tenant has one WhatsApp account. Add an Instagram account whose authorization expired (attention) and
  // a disconnected Messenger Page, which does not count, while Meta's Page signup is closed (blocked); TikTok and Snapchat are ineligible on the server (unavailable).
  await page.route('**/api/v2/accounts',async route=>{
    const response=await route.fetch(),data=await response.json(),wa=data.accounts.find(a=>a.channel==='whatsapp');
    data.accounts=[...data.accounts.filter(a=>a.channel!=='messenger'),{...wa,id:'ui-ig-expired',channel:'instagram',label:'@labbily.expired',token_health:'expired'},
      {...wa,id:'ui-fb-gone',channel:'messenger',label:'Disconnected Page',state:'disconnected'}];
    await route.fulfill({response,json:data});
  });
  await page.route('**/api/v2/meta/pages',async route=>{const response=await route.fetch();await route.fulfill({response,json:{...await response.json(),signup_available:false}})});
  await page.goto('/app/channels?lang=en');
  await expect(page.getByRole('heading',{name:'Messaging channels'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Site tools'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Integrations'})).toBeVisible();
  const channels=group(page,'channels');
  await expect(channels).toHaveCount(5);
  for (const key of ['whatsapp','messenger','instagram','tiktok','snapchat']) {
    const card=channels.and(page.locator('[data-app='+key+']'));
    await expect(card.locator('.app-card-head .channel-badge[data-channel='+key+']')).toHaveCount(1);
  }
  const card=key=>page.locator('.app-card[data-app='+key+']');
  await expect(card('whatsapp')).toHaveAttribute('data-state','connected');
  await expect(card('whatsapp').locator('.status')).toHaveText(/Connected · \d+/);
  await expect(card('whatsapp').getByRole('button',{name:'Manage connection'})).toBeVisible();
  await expect(card('instagram')).toHaveAttribute('data-state','attention');
  await expect(card('instagram').locator('.status')).toHaveText('Needs attention');
  await expect(card('messenger')).toHaveAttribute('data-state','blocked');
  await expect(card('messenger').locator('.status')).toHaveText('Waiting for provider setup');
  await expect(card('messenger').getByRole('button',{name:'Set up connection'})).toBeVisible();
  for (const key of ['tiktok','snapchat']) {
    await expect(card(key)).toHaveAttribute('data-state','unavailable');
    await expect(card(key).locator('.status')).toHaveText('Not available');
    await expect(card(key).locator('button, a')).toHaveCount(0);
  }
  await expect(group(page,'site').filter({hasText:'Lead forms'}).getByRole('link',{name:'Manage forms'})).toHaveAttribute('href',/section=lead-forms/);
  await expect(group(page,'integrations').filter({hasText:'Meta catalogue and ads'}).getByRole('link',{name:'Open'})).toHaveAttribute('href',/\/app\/metadata/);

  // The mark sits beside the title, and nothing in a card is clipped.
  const geometry=await page.locator('.app-card').evaluateAll(cards=>cards.map(c=>{
    const mark=c.querySelector('.app-card-head > :first-child').getBoundingClientRect(),title=c.querySelector('h4').getBoundingClientRect();
    return {app:c.dataset.app,beside:Math.abs((mark.top+mark.bottom)/2-(title.top+title.bottom)/2)<mark.height,clipped:c.scrollWidth>c.clientWidth+1||[...c.querySelectorAll('h4,p,.status,button,a')].some(e=>e.scrollWidth>e.clientWidth+1)};
  }));
  expect(geometry.filter(g=>!g.beside||g.clipped)).toEqual([]);

  // Search narrows the cards and hides empty groups; the connect action opens the setup panel.
  await page.locator('#app-search').fill('Instagram');
  await expect(page.locator('.app-card:visible')).toHaveCount(1);
  await expect(page.locator('.app-group:visible')).toHaveCount(1);
  await card('instagram').locator('[data-connect]').click();
  await expect(page.locator('#instagram-connect')).toBeInViewport();
  await expect(page.locator('.connector-header .channel-badge[data-channel=instagram]')).toBeVisible();
});

// Role boundaries (sales and reader get 403 on the accounts API) are in tests/test_channel_cards.py.
for (const lang of ['ar','en']) for (const width of [390,820,1440]) test(`channel cards fit at ${width}px in ${lang}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await signIn(page,'meta@example.test',lang);
  await page.goto('/app/channels?lang='+lang);
  await expect(page.locator('.app-card').first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  const clipped=await page.locator('.app-card').evaluateAll(cards=>cards.filter(c=>c.scrollWidth>c.clientWidth+1||[...c.querySelectorAll('h4,p,.status,button,a')].some(e=>e.scrollWidth>e.clientWidth+1)).map(c=>c.dataset.app));
  expect(clipped).toEqual([]);
  if (width===1440) {
    const result=await new AxeBuilder({page}).include('.app-groups').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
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
