const {test,expect}=require('./fixture.cjs');
for(const lang of ['ar','en']){
 test(`V2 ${lang}: ticket, note, conflict, channels and reports`,async({page},testInfo)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/app/overview?lang='+lang);
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('button[type=submit]').click();
  await page.waitForURL(url=>url.pathname==='/app/overview');
  const tiles=page.locator('[data-widget=volume] .ar-tile');
  await expect(tiles).toHaveCount(4);
  const reportResponse=await page.request.get('/api/v2/reports');
  expect(reportResponse.ok()).toBeTruthy();
  const report=await reportResponse.json();
  const formatted=await page.evaluate(({lang,count})=>new Intl.NumberFormat(lang).format(count),{lang,count:report.tickets});
  await expect(tiles.first().locator('strong')).toHaveText(formatted);
  await expect(page.locator('.overview-header,.recent-activity,.quick-routes')).toHaveCount(0);
  await expect(page.locator('.workspace-summary h1')).toBeVisible();
  await page.locator('.workspace-summary a[href="/app/inbox"]').click();
  await expect(page).toHaveURL(url=>url.pathname==='/app/inbox');
  await expect(page.locator('.service-ticket').first()).toBeVisible();await page.locator('.service-ticket').first().click();
  await expect(page.locator('#service-composer')).toBeVisible();
  const composer=page.locator('#service-composer [name=body]');
  const draft=lang==='ar'?'سأراجع تفاصيل المحادثة\nوأعود إليك بالخطوة التالية.':'I will review the conversation\nand follow up.';
  await composer.fill(draft);
  const toggle=page.locator('#sidebar-toggle');
  // UX reset: the desktop icon rail has no menu toggle; narrower screens still open the menu without losing the draft.
  if(await toggle.isVisible()){
  await toggle.click();
  await expect(composer).toHaveValue(draft);
  // Below 1200px the open rail floats over the toggle: phones close it with Escape, tablets with the rail's own close button.
  if(testInfo.project.name.includes('mobile')){await page.keyboard.press('Escape');await expect(toggle).toHaveAttribute('aria-expanded','false')}
  else if(testInfo.project.name.includes('tablet')){await page.locator('.ws-rail-close').click();await expect(toggle).toHaveAttribute('aria-expanded','false');await expect(toggle).toBeFocused()}
  else await toggle.click();
  }
  await expect(composer).toHaveValue(draft);
  await page.locator('.service-thread-head').scrollIntoViewIfNeeded();
  await testInfo.attach('labbily-inbox-'+lang,{body:await page.screenshot(),contentType:'image/png'});
  const note='Internal QA '+Date.now();await page.locator('#service-composer [data-mode=note]').click();await expect(page.locator('#service-composer')).toHaveClass(/mode-note/);await page.locator('#service-composer [name=body]').fill(note);await page.locator('#service-composer button[type=submit]').click();await expect(page.locator('.service-messages')).toContainText(note);
  await expect(page.locator('.service-messages .note').last()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.locator('#service-composer [data-mode=out]').click();await page.locator('#service-composer [name=body]').fill('Must not send');await page.locator('#service-composer button[type=submit]').click();await expect(page.locator('#service-composer .error')).toBeVisible();
  await page.goto('/app/channels?lang='+lang);await expect(page.locator('[aria-labelledby=apps-channels] .app-card')).toHaveCount(5);await expect(page.locator('#main')).toContainText('QA WhatsApp');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.goto('/app/reports?report=conversations&lang='+lang);
  await page.locator('[data-filter=channel_type]').click();
  await page.locator('[data-value=whatsapp]').click();
  await expect(page).toHaveURL(/channel_type=whatsapp/);
  await expect(page.locator('.ar-body')).not.toHaveAttribute('aria-busy','true');
  await expect(page.locator('.ar-body')).toContainText('WhatsApp');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  expect(errors).toEqual([]);
 });
}

test('the native ticket stream reconciles a missed note after reconnect without moving the reader or replacing the composer', async ({page,baseURL})=>{
 const login=await page.request.post('/api/auth/login',{
  headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}
 });
 expect(login.ok()).toBe(true);
 const me=await (await page.request.get('/api/me')).json();
 const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
 const path='/api/v2/tickets/'+ticket.id;
 let version=ticket.version;
 async function note(body){
  const response=await page.request.post(path+'/messages',{
   headers:{Origin:baseURL,'X-CSRF-Token':me.csrf,'Idempotency-Key':require('node:crypto').randomUUID()},
   data:{direction:'note',body,version}
  });
  expect(response.status()).toBe(201);
  version++;
 }
 for(let i=0;i<12;i++) await note('Earlier note '+i+'\n'+('A line of context for scrolling.\n').repeat(3));
 await page.goto('/app/inbox?lang=en');
 await page.locator('.service-ticket').first().click();
 const stream=page.locator('#stream-status');
 await expect(stream).toHaveAttribute('data-online','true');
 const messages=page.locator('.service-messages');
 const draft=page.locator('#service-composer textarea');
 await draft.fill('Preserve this unsent draft');
 await page.evaluate(()=>{
  const messages=document.querySelector('.service-messages');
  messages.scrollTop=110;
  const firstVisible=[...messages.children].find(node=>node.getBoundingClientRect().bottom>messages.getBoundingClientRect().top);
  window.priorThread={messages,firstVisible,top:firstVisible.getBoundingClientRect().top,draft:document.activeElement};
  window.forcedSource=serviceStream.source;
  serviceStream.source.dispatchEvent(new Event('error'));
 });
 await expect(stream).toHaveAttribute('data-online','false');
 await note('Missed while reconnecting');
 await expect(stream).toHaveAttribute('data-online','true',{timeout:10000});
 await expect(messages.getByText('Missed while reconnecting',{exact:true})).toHaveCount(1,{timeout:10000});
 await expect(draft).toHaveValue('Preserve this unsent draft');
 await expect(draft).toBeFocused();
 expect(await page.evaluate(()=>{
  const {messages,firstVisible,top,draft}=window.priorThread;
  return messages.isConnected && firstVisible.isConnected && draft.isConnected &&
   Math.abs(firstVisible.getBoundingClientRect().top-top)<=2 && window.forcedSource!==serviceStream.source;
 })).toBe(true);
 await page.locator('#service-composer [data-mode=note]').click();
 await draft.fill('A note sent after receiving the new version');
 // Enter sends (P8e-R); Shift+Enter would add a line.
 await draft.press('Enter');
 await expect(messages.getByText('A note sent after receiving the new version',{exact:true})).toHaveCount(1);
 await expect(draft).toHaveValue('');
});

test('channel filtering uses the current ticket list and saves through the inbox API', async ({page,baseURL})=>{
 const login=await page.request.post('/api/auth/login',{
  headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}
 });
 expect(login.ok()).toBe(true);
 await page.goto('/app/inbox?lang=en');
 await expect(page.locator('.service-ticket')).toHaveCount(1);
 await page.locator('.inbox-options summary').first().click();
 const channel=page.locator('.inbox-filters [name=channel]');
 await channel.selectOption('instagram');
 await expect(page.locator('.service-ticket')).toHaveCount(0);
 await page.locator('#save-inbox-view').click();
 await page.locator('#dialog [name=name]').fill('Instagram only');
 await page.locator('#dialog [type=submit]').click();
 await expect(page.locator('#dialog')).toBeHidden();
 const filters=await (await page.request.get('/api/v2/inbox-views')).json();
 expect(filters[0].criteria.channel).toBe('instagram');
 if(!await channel.isVisible()) await page.locator('.inbox-options summary').first().click();
 await expect(channel).toHaveValue('instagram');
 await channel.selectOption('whatsapp');
 await expect(page.locator('.service-ticket')).toHaveCount(1);
});

test('P10.9 IN-03: the campaign filter narrows the list, is saved and comes back with the saved filter', async ({page,baseURL})=>{
 const login=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}});
 expect(login.ok()).toBe(true);
 await page.goto('/app/inbox?lang=en');
 await expect(page.locator('.service-ticket')).toHaveCount(1);
 await page.locator('.inbox-options summary').first().click();
 const campaign=page.locator('.inbox-filters [name=campaign_filter]');
 await expect(campaign).toHaveAccessibleName('Campaign name');
 const narrowed=page.waitForResponse(r=>r.url().includes('/api/v2/tickets?')&&new URL(r.url()).searchParams.get('campaign')==='Spring sale');
 await campaign.fill('Spring sale');
 await narrowed;
 await expect(page.locator('.service-ticket')).toHaveCount(0);
 await page.locator('#save-inbox-view').click();
 await page.locator('#dialog [name=name]').fill('Spring sale');
 await page.locator('#dialog [type=submit]').click();
 await expect(page.locator('#dialog')).toBeHidden();
 const filters=await (await page.request.get('/api/v2/inbox-views')).json();
 expect(filters[0].criteria.campaign).toBe('Spring sale');
 if(!await campaign.isVisible()) await page.locator('.inbox-options summary').first().click();
 await campaign.fill('');
 await expect(page.locator('.service-ticket')).toHaveCount(1);
 await page.locator('.inbox-filters [name=saved_view]').selectOption({label:'Spring sale'});
 await expect(campaign).toHaveValue('Spring sale');
 await expect(page.locator('.service-ticket')).toHaveCount(0);
});

test('failed stream handshakes reuse one authorized snapshot and stop while hidden',async({page,baseURL})=>{
 await page.addInitScript(()=>{
  window.sources=[];
  window.EventSource=class extends EventTarget {
   constructor(){super();window.sources.push(this)}
   close(){this.closed=true}
  };
 });
 const headers={Origin:baseURL};
 const auth=await page.request.post('/api/auth/login',{headers,data:{email:'service@example.test',password:'service-test-password'}});
 expect(auth.ok()).toBeTruthy();
 const me=await (await page.request.get('/api/me')).json();
 const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
 const path='/api/v2/tickets/'+ticket.id;
 let reads=0;
 page.on('request',r=>{if(new URL(r.url()).pathname===path) reads++});
 await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
 const draft=page.locator('#service-composer textarea');
 await draft.fill('Keep this draft');
 expect(reads).toBe(1);
 const saved=await page.request.post(path+'/messages',{
  headers:{...headers,'X-CSRF-Token':me.csrf,'Idempotency-Key':require('node:crypto').randomUUID()},
  data:{direction:'note',body:'Recovered note',version:ticket.version}
 });
 expect(saved.status()).toBe(201);
 await page.evaluate(async()=>{
  await window.sources[0].onerror();
  Object.defineProperty(document,'hidden',{configurable:true,value:true});
  document.dispatchEvent(new Event('visibilitychange'));
 });
 await expect(page.locator('.service-messages').getByText('Recovered note',{exact:true})).toHaveCount(1);
 await expect(draft).toHaveValue('Keep this draft');
 expect(reads).toBe(2);
 expect(await page.evaluate(()=>[serviceStream.source,serviceStream.timer,window.sources[0].closed])).toEqual([null,null,true]);
 expect(await page.evaluate(()=>{
  delete document.hidden;
  for(let i=0;i<20;i++)document.dispatchEvent(new Event('visibilitychange'));
  return window.sources.length;
 })).toBe(2);
});
