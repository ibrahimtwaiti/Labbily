const {test,expect}=require('./fixture.cjs');

for(const lang of ['ar','en']){
  test(`contacts empty state and search contrast in ${lang}`,async({page},testInfo)=>{
    await page.goto('/login?lang='+lang);
    await page.locator('[name=email]').fill('service@example.test');
    await page.locator('[name=password]').fill('service-test-password');
    await page.locator('button[type=submit]').click();
    await page.waitForURL('**/app');
    await page.route('**/api/v2/crm/contacts?*',route=>route.fulfill({json:{items:[],next:null}}));
    await page.goto('/app/contacts?lang='+lang);
    const card=page.locator('#contacts-table > .empty');
    await expect(card.locator('h3')).toHaveText(lang==='ar'?'لا توجد جهات اتصال':'No contacts');
    const icon=card.locator('svg.state-art');
    await expect(icon).toHaveAttribute('data-scene','people');
    await expect(icon).toHaveCSS('width','88px');
    await expect(card).toHaveCSS('background-color','rgb(255, 255, 255)');
    const contrast=async (selector,background)=>page.evaluate(({selector,background})=>{
      const luminance=value=>{
        const [r,g,b]=value.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/255)
          .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
        return .2126*r+.7152*g+.0722*b;
      };
      const a=luminance(getComputedStyle(document.querySelector(selector)).color);
      const b=luminance(getComputedStyle(document.querySelector(background)).backgroundColor);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    },{selector,background});
    for(const selector of ['#contacts-table h3','#contacts-table p']){
      expect(await contrast(selector,'#contacts-table .empty')).toBeGreaterThanOrEqual(4.5);
    }
    const exportSelector='.crm-head #export-csv';
    await expect(page.locator(exportSelector)).toBeVisible();
    expect(await contrast(exportSelector,exportSelector)).toBeGreaterThanOrEqual(4.5);
    if(testInfo.project.name==='webkit-mobile'){
      await page.locator(exportSelector).focus();
      await page.keyboard.press('Shift');
    }else{
      await page.locator('#contact-search').focus();
      await page.keyboard.press('Tab');
      await expect(page.locator('#contact-customers')).toBeFocused();
      // P8f: import and export sit in the page header, before the toolbar.
      await page.locator('#import-csv').focus();
      await page.keyboard.press('Tab');
    }
    await expect(page.locator(exportSelector)).toBeFocused();
    await expect(page.locator(exportSelector)).toHaveCSS('outline-style','solid');
    if(lang==='ar')await testInfo.attach('contacts-empty',{body:await page.screenshot(),contentType:'image/png'});
    await page.locator('#contact-search').fill('999');
    await expect(card.locator('h3')).toHaveText(lang==='ar'?'لا توجد نتائج مطابقة':'No matching contacts');
    await expect(card.locator('svg.state-art')).toHaveAttribute('data-scene','search');
    await page.locator('#contact-search').fill('');
    await expect(card.locator('h3')).toHaveText(lang==='ar'?'لا توجد جهات اتصال':'No contacts');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    expect(await card.locator('svg.state-art').evaluate(el=>el.querySelector('text')===null&&el.getAttribute('aria-hidden')==='true')).toBe(true);
  });
}

test('Kanban uses readable theme colors and opens an authorized conversation from the profile',async({page,baseURL})=>{
  const origin={Origin:baseURL};
  expect((await page.request.post('/api/auth/login',{headers:origin,
    data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const me=await (await page.request.get('/api/me')).json();
  const headers={...origin,'X-CSRF-Token':me.csrf};
  const added=await page.request.post('/api/contacts',{headers,
    data:{name:'Linked customer',phone:'+966511234567',tags:'Priority'}});
  expect(added.status()).toBe(201);
  const contact=(await added.json()).id;
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  expect((await page.request.post('/api/v2/identities/'+ticket.identity_id+'/crm',{headers,
    data:{customer_id:contact,evidence:'Test fixture identity verified'}})).ok()).toBe(true);
  await page.goto('/app/contacts?lang=en');
  await page.locator('#contacts-board').click();
  const card=page.locator('.contact-tile').filter({hasText:'Linked customer'});
  await expect(card).toContainText('Priority');
  for(const theme of ['light','dark']){
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    await expect.poll(()=>card.evaluate(button=>{
      function lum(color){
        const channels=color.match(/[\d.]+/g).slice(0,3).map(Number).map(value=>value/255)
          .map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4);
        return .2126*channels[0]+.7152*channels[1]+.0722*channels[2];
      }
      const surface=lum(getComputedStyle(button).backgroundColor);
      return Math.min(...['b','small'].map(selector=>{
        const text=lum(getComputedStyle(button.querySelector(selector)).color);
        return (Math.max(text,surface)+.05)/(Math.min(text,surface)+.05);
      }));
    })).toBeGreaterThanOrEqual(4.5);
  }
  await card.click();
  const dialog=page.locator('#dialog');
  await dialog.locator('[name=stage]').selectOption('interested');
  await dialog.locator('button[type=submit]').click();
  const moved=page.locator('.stage-board section[aria-label="Interested"]').locator('.contact-tile');
  await expect(moved).toHaveText(/Linked customer/);
  await moved.click();
  await dialog.locator('details.contact-activity summary').first().click();
  await dialog.locator('#crm-conversations a').click();
  await expect(page).toHaveURL(new RegExp('ticket='+ticket.id));
  await expect(page.locator('.service-messages .message')).toBeVisible();
  await page.locator('.thread-more summary').click();
  await page.locator('#ticket-manage').click();
  await dialog.locator('[name=assignee_id]').selectOption({label:'Controls QA'});
  await dialog.locator('button[type=submit]').click();
  await expect(page.locator('#assignee-pick [data-owner-name]')).toHaveText('Controls QA');
  await page.goBack();
  await expect(moved).toBeVisible();
});
