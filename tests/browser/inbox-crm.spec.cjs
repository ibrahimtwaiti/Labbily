const {test,expect}=require('./fixture.cjs');

async function signIn(page,lang){
 await page.goto('/app/inbox?lang='+lang);
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('button[type=submit]').click();
 await page.waitForURL(url=>url.pathname==='/app/inbox');
}

for(const lang of ['ar','en']){
 test(`P2 ${lang}: server draft with quote survives reload, quote jumps, bulk archive`,async({page},testInfo)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await signIn(page,lang);
  await page.locator('.service-ticket').first().click();
  const messages=page.locator('.service-messages');
  await expect(messages).toContainText('Hello, I need an appointment');
  await messages.locator('[data-reply]').first().click();
  await expect(page.locator('#reply-target')).toBeVisible();
  await page.locator('#service-composer [data-mode=note]').click();
  const saved=page.waitForResponse(r=>r.url().endsWith('/draft')&&r.request().method()==='PUT');
  await page.locator('#service-composer [name=body]').fill('Draft kept on the server');
  expect((await saved).ok()).toBeTruthy();
  await page.reload();
  await expect(page.locator('.service-ticket .draft-flag').first()).toBeVisible();
  await page.locator('.service-ticket').first().click();
  await expect(page.locator('#service-composer [name=body]')).toHaveValue('Draft kept on the server');
  await expect(page.locator('#reply-target')).toBeVisible();
  await page.locator('#service-composer button[type=submit]').click();
  const quote=messages.locator('.message-quote').last();
  await expect(quote).toContainText('Hello, I need an appointment');
  await expect(page.locator('#reply-target')).toBeHidden();
  await quote.click();
  await expect(messages.locator('.message-highlight')).toHaveCount(1);
  // Bulk archive with the per-item report, then the archived view.
  // Below 1024px the inbox is master-detail (phones and tablets): go back to the list first.
  if(await page.locator('#back-to-tickets').isVisible()) await page.locator('#back-to-tickets').click();
  await page.locator('.inbox-options > summary').click();
  await page.locator('#inbox-bulk').click();
  await page.locator('dialog [data-bulk-all]').check();
  await page.locator('dialog [name=action]').selectOption('archive');
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('dialog')).toBeHidden();
  // The list re-renders after the action without the archived conversation; reopen the filter panel if it closed.
  await expect(page.locator('.service-ticket')).toHaveCount(0);
  if(!await page.locator('[name=scope]').isVisible()) await page.locator('.inbox-options > summary').click();
  await page.locator('[name=scope]').selectOption('archived');
  await expect(page.locator('.service-ticket')).toHaveCount(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  expect(errors).toEqual([]);
 });
}

test('P2: stage board drag moves a contact; notes stay internal',async({page},testInfo)=>{
 test.skip(testInfo.project.name.includes('mobile'),'Drag and drop is a pointer journey; the profile stage select covers touch.');
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await signIn(page,'en');
 await page.goto('/app/contacts?lang=en');
 await page.locator('#add-contact').click();
 await page.locator('dialog [name=name]').fill('Board Customer');
 await page.locator('dialog [name=phone]').fill('+966500000099');
 await page.locator('dialog button[type=submit]').click();
 await expect(page.locator('dialog')).toBeHidden();
 await page.locator('#contacts-board').click();
 const tile=page.locator('.contact-tile',{hasText:'Board Customer'});
 await expect(page.locator('[data-stage-drop=new]')).toContainText('Board Customer');
 const moved=page.waitForResponse(r=>r.url().endsWith('/stage')&&r.request().method()==='PUT');
 await tile.dragTo(page.locator('[data-stage-drop=customer]'));
 expect((await moved).ok()).toBeTruthy();
 await expect(page.locator('[data-stage-drop=customer]')).toContainText('Board Customer');
 // The tile is not a <button> (Firefox drags no buttons); Enter still opens the profile.
 await page.locator('.contact-tile',{hasText:'Board Customer'}).focus();
 await page.keyboard.press('Enter');
 await page.locator('dialog summary',{hasText:'Internal notes'}).click();
 await page.locator('dialog [data-note-body]').fill('Prefers a call after 5 pm');
 await page.locator('dialog [data-note-save]').click();
 await expect(page.locator('dialog .contact-notes')).toContainText('Prefers a call after 5 pm');
 expect(errors).toEqual([]);
});
