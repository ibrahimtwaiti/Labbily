const {test,expect}=require('./fixture.cjs');

// P10.8: one template engine behind the inbox sender, the settings library and the interactive builder.
// Pointing at a template previews it without choosing it; values are escaped; what Meta would refuse blocks sending.
async function signIn(page,baseURL){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const csrf=(await (await page.request.get('/api/me')).json()).csrf;
  expect((await page.request.post('/api/__test__/template-fixture',{headers:{Origin:baseURL,'X-CSRF-Token':csrf},data:{}})).ok()).toBe(true);
}
const noOverflow=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);

test('inbox sender: library, peek preview, values from the conversation, escaped preview, stars and send',async({page,baseURL})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await signIn(page,baseURL);
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await page.goto(`/app/inbox?lang=en&ticket=${ticket.id}`);
  await page.locator('#template-reply').click();
  const drawer=page.getByRole('dialog',{name:'Send a template or interactive message'});
  await expect(drawer).toBeVisible();
  const picks=drawer.locator('.tpl-pick');
  await expect(picks).toHaveCount(3);
  await drawer.getByRole('searchbox').fill('visit');
  await expect(picks).toHaveCount(1);
  await drawer.getByRole('searchbox').fill('');
  await drawer.locator('[data-filter=MARKETING]').click();
  await expect(picks).toHaveCount(1);
  await drawer.locator('[data-filter=all]').click();

  // Choose the named template; the customer's name fills itself, the rest is asked for.
  await picks.filter({hasText:'order_update'}).click();
  const phone=drawer.locator('.tpl-phone');
  await expect(drawer.locator('[data-var="body.customer_name"]')).not.toHaveValue('');
  await expect(drawer.locator('.tpl-problems li')).not.toHaveCount(0);
  // Keyboard focus on another template previews it without choosing it; leaving the list restores the choice.
  await picks.filter({hasText:'spring_sale'}).focus();
  await expect(phone).toHaveAttribute('data-peek','true');
  await expect(phone).toContainText('The spring sale starts today.');
  await drawer.locator('[data-var="body.order_id"]').focus();
  await expect(phone).toHaveAttribute('data-peek','false');
  await expect(phone).toContainText('Track order');
  await expect(phone).toContainText('Call us');
  await expect(phone).toContainText('Reply STOP to opt out');

  // Values are text: markup typed into a value is shown, never rendered.
  await drawer.locator('[data-var="body.order_id"]').fill('<img src=x onerror=alert(1)>');
  await expect(phone.locator('img')).toHaveCount(0);
  await expect(phone).toContainText('<img src=x onerror=alert(1)>');
  for(const [key,value] of [['body.order_id','A-1042'],['body.ship_day','Sunday'],['header.order_id','A-1042'],['button.1','A-1042']])
    await drawer.locator(`[data-var="${key}"]`).fill(value);
  await expect(drawer.locator('.tpl-problems li')).toHaveCount(0);
  await expect(phone).toContainText('ships on Sunday');

  // Stars persist per member.
  const star=drawer.locator('.tpl-star').first();
  await star.click();
  await expect(drawer.locator('.tpl-star').first()).toHaveAttribute('aria-pressed','true');
  expect((await (await page.request.get('/api/v2/template-favorites')).json()).length).toBe(1);
  expect(await noOverflow(page)).toBe(true);

  const sent=page.waitForResponse(r=>r.url().endsWith(`/api/v2/tickets/${ticket.id}/messages`)&&r.request().method()==='POST');
  await drawer.getByRole('button',{name:'Send',exact:true}).click();
  const response=await sent;
  expect(response.status()).toBeLessThan(300);
  const body=response.request().postDataJSON();
  expect(body.parameters).toEqual({customer_name:expect.any(String),order_id:'A-1042',ship_day:'Sunday'});
  expect(body.header_parameters).toEqual({order_id:'A-1042'});
  expect(body.button_parameters).toEqual({'1':'A-1042'});
  await expect(drawer).toBeHidden();
  expect(errors).toEqual([]);
});

test('interactive builder: reply buttons and a list inside the window, with Meta limits as you type',async({page,baseURL})=>{
  await signIn(page,baseURL);
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await page.goto(`/app/inbox?lang=en&ticket=${ticket.id}`);
  await page.locator('#template-reply').click();
  const drawer=page.getByRole('dialog',{name:'Send a template or interactive message'});
  await drawer.locator('label').filter({hasText:'Buttons or list'}).click();
  await expect(drawer.locator('.tpl-library')).toBeHidden();
  await drawer.getByLabel('Message',{exact:true}).fill('Which time suits you?');
  await drawer.getByLabel('Button 1',{exact:true}).fill('Morning');
  await drawer.getByLabel('Button 2',{exact:true}).fill('Morning');
  await expect(drawer.locator('.tpl-problems')).toContainText('different title');
  await drawer.getByLabel('Button 2',{exact:true}).fill('Evening');
  await expect(drawer.locator('.tpl-problems li')).toHaveCount(0);
  await expect(drawer.locator('.tpl-phone .tpl-buttons li')).toHaveCount(2);

  await drawer.locator('label').filter({hasText:'List of options'}).click();
  await drawer.getByLabel('Button that opens the list').fill('Branches');
  await drawer.getByLabel('Option 1',{exact:true}).fill('Olaya');
  await expect(drawer.locator('.tpl-problems')).toContainText('Name each section');
  await drawer.getByLabel('Section name').fill('Riyadh');
  await drawer.getByRole('button',{name:'Add option'}).click();
  await drawer.getByLabel('Option 2',{exact:true}).fill('Malqa');
  await expect(drawer.locator('.tpl-problems li')).toHaveCount(0);
  await expect(drawer.locator('.tpl-phone .tpl-list li')).toHaveCount(2);

  const sent=page.waitForResponse(r=>r.url().endsWith(`/api/v2/tickets/${ticket.id}/messages`)&&r.request().method()==='POST');
  await drawer.getByRole('button',{name:'Send',exact:true}).click();
  expect((await sent).status()).toBeLessThan(300);
  const stored=(await (await page.request.get(`/api/v2/tickets/${ticket.id}`)).json()).messages.at(-1);
  expect(stored.kind).toBe('interactive');
});

for(const lang of ['ar','en']){
  test(`settings library: filters, hover and focus preview, starter to draft with buttons (${lang})`,async({page,baseURL})=>{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await signIn(page,baseURL);
    await page.goto(`/app/settings?section=templates&lang=${lang}`);
    const cards=page.locator('.tpl-card');
    await expect(cards).toHaveCount(60);                       // 3 synced + 57 starters (31 + 13 scenarios in ar and en)
    await page.locator('[data-kind=synced]').click();
    await expect(cards).toHaveCount(3);
    await page.locator('[data-f=vars]').selectOption('3+');
    await expect(cards).toHaveCount(1);
    await page.locator('[data-f=vars]').selectOption('');
    const phone=page.locator('.tpl-lib-stage .tpl-phone');
    await cards.filter({hasText:'order_update'}).locator('.tpl-card-main').hover();
    await expect(phone).toContainText('Track order');
    await cards.filter({hasText:'visit_reminder'}).locator('.tpl-card-main').focus();
    await expect(phone).toContainText('Your visit is on');
    // A chosen synced template says when Meta's list was last read.
    await cards.filter({hasText:'order_update'}).locator('.tpl-card-main').click();
    await expect(page.locator('.tpl-lib-stage .tpl-hint')).toContainText(lang==='ar'?'آخر مزامنة':'Last sync');

    await page.locator('[data-kind=starter]').click();
    await page.locator('[data-f=industry]').selectOption('property');
    // Three Arabic starters and two scenarios in Arabic and English (owner feedback F03d).
    await expect(cards).toHaveCount(7);
    await page.locator('[data-key="starter:viewing_confirmation"]').click();
    await page.locator('.tpl-actions [data-act=use]').click();
    const editor=page.locator('dialog.v3-drawer[open]');
    await editor.locator('[data-d=name]').fill('qa_viewing_'+lang);
    await editor.locator('[data-add-button]').click();
    await editor.locator('[data-b="0.type"]').selectOption('URL');
    await editor.locator('[data-b="0.text"]').fill('Directions');
    await editor.locator('[data-b="0.url"]').fill('http://insecure.example');
    await expect(editor.locator('.tpl-problems li')).not.toHaveCount(0);
    await editor.locator('[data-b="0.url"]').fill('https://example.com/map');
    await expect(editor.locator('.tpl-problems li')).toHaveCount(0);
    await expect(editor.locator('.tpl-phone')).toContainText('Directions');
    // Saving reloads the library. Hold that reload so the person switches to Drafts first: the late render keeps their choice.
    let release;const held=new Promise(r=>release=r);
    await page.route('**/api/v2/workspace/template-drafts',async route=>{if(route.request().method()==='GET'){await held;await route.continue()}else await route.continue()});
    await editor.locator('[type=submit]').click();
    await expect(editor).toBeHidden();
    await page.locator('[data-kind=draft]').click();
    const reloaded=page.waitForResponse(r=>r.url().endsWith('/api/v2/workspace/template-drafts')&&r.request().method()==='GET');
    release();await reloaded;
    await expect(page.locator('[data-kind=draft]')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('[data-kind=draft]')).toBeFocused();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('qa_viewing_'+lang);
    expect(await noOverflow(page)).toBe(true);
    expect(errors).toEqual([]);
  });
}

// After a click repaints the list, engines refresh hover under the resting pointer with a pointerover at the same
// coordinates (WebKit does it a frame or more later). That is not the user pointing: it must not take the preview
// from keyboard focus. A pointer that really moves still previews what it points at.
async function restingHover(page,x,y){
  await page.evaluate(([x,y])=>document.elementFromPoint(x,y).dispatchEvent(new PointerEvent('pointerover',{bubbles:true,clientX:x,clientY:y,pointerType:'mouse'})),[x,y]);
}
async function center(locator){const b=await locator.boundingBox();return [Math.round(b.x+b.width/2),Math.round(b.y+b.height/2)]}

test('a pointer resting on the chosen template does not take the preview from keyboard focus',async({page,baseURL})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await signIn(page,baseURL);
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await page.goto(`/app/inbox?lang=en&ticket=${ticket.id}`);
  await page.locator('#template-reply').click();
  const drawer=page.getByRole('dialog',{name:'Send a template or interactive message'});
  const picks=drawer.locator('.tpl-pick'), phone=drawer.locator('.tpl-phone');
  await expect(picks).toHaveCount(3);
  const order=picks.filter({hasText:'order_update'});
  await order.scrollIntoViewIfNeeded();
  const [x,y]=await center(order);
  await page.mouse.click(x,y);
  await expect(order).toHaveAttribute('aria-pressed','true');
  await picks.filter({hasText:'spring_sale'}).focus();
  await expect(phone).toHaveAttribute('data-peek','true');
  await restingHover(page,x,y);
  await expect(phone).toHaveAttribute('data-peek','true');
  await expect(phone).toContainText('The spring sale starts today.');
  const visit=picks.filter({hasText:'visit_reminder'});
  await visit.scrollIntoViewIfNeeded();
  await page.mouse.move(...await center(visit));
  await expect(phone).toContainText('Your visit is on');

  await page.goto('/app/settings?section=templates&lang=en');
  const cards=page.locator('.tpl-card'), stage=page.locator('.tpl-lib-stage .tpl-phone');
  await expect(cards).toHaveCount(60);   // 3 synced + 57 starters
  await page.locator('[data-kind=synced]').click();
  await expect(cards).toHaveCount(3);
  const main=cards.filter({hasText:'order_update'}).locator('.tpl-card-main');
  await main.scrollIntoViewIfNeeded();
  const [cx,cy]=await center(main);
  await page.mouse.click(cx,cy);
  await expect(stage).toContainText('Track order');
  await cards.filter({hasText:'visit_reminder'}).locator('.tpl-card-main').focus();
  await expect(stage).toContainText('Your visit is on');
  await restingHover(page,cx,cy);
  await expect(stage).toContainText('Your visit is on');
  expect(errors).toEqual([]);
});
