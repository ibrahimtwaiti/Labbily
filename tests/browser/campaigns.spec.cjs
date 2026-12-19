const {test,expect}=require('./fixture.cjs');
// CA-02..CA-06: launch with an approved template to a consented segment, then follow delivery from durable rows.
for(const lang of ['en','ar'])test('campaign launch and report in '+lang,async({page})=>{
 await page.goto('/app/campaigns?lang='+lang);
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('#login-form button[type=submit]').click();
 await expect(page.locator('#new-campaign')).toBeVisible();
 const call=(url,data={})=>page.evaluate(async([url,data])=>{const csrf=(await (await fetch('/api/me')).json()).csrf;const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(data)});return [r.status,await r.json()]},[url,data]);
 expect((await call('/api/__test__/campaign-fixture'))[0]).toBe(200);
 const segment=await call('/api/v2/crm/segments',{name:'Campaign '+lang+' '+test.info().project.name,filters:{q:'Campaign'}});
 expect(segment[0]).toBe(201);
 const name='Spring '+lang+' '+test.info().project.name;
 expect((await call('/api/v2/campaigns',{name,channel:'whatsapp',segment_id:segment[1].id,body:'Spring'}))[0]).toBe(201);
 await page.reload();
 const row=page.locator('#campaign-list tr',{hasText:name});
 await row.locator('[data-launch]').click();
 await expect(page.locator('dialog [name=template0]')).toBeVisible();
 await expect(page.locator('dialog [data-params="0"] input')).toHaveValue('{{contact.name}}');
 await expect(page.locator('dialog [data-params="0"]')).toContainText('spring offer is ready');
 await page.locator('dialog button[type=submit]').click();
 await page.locator('dialog.v3-confirm button[value=ok]').click();   // P9-R8: confirmDialog replaces window.confirm
 await expect(page.locator('#campaign-list tr',{hasText:name})).toContainText(lang==='en'?'Sending':'قيد الإرسال');
 expect((await call('/api/__test__/drain-campaigns'))[0]).toBe(200);
 await page.locator('#campaign-list tr',{hasText:name}).locator('[data-report]').click();
 await expect(page.locator('#campaign-report-title')).toBeFocused();
 await expect(page.locator('.page-heading')).toContainText(lang==='en'?'Completed':'اكتملت');
 await expect(page.locator('main')).toContainText(lang==='en'?'No marketing consent':'لا توجد موافقة تسويقية');
 await expect(page.locator('main table').last()).toContainText('Campaign Amal');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 await page.locator('#campaign-back').click();
 await expect(page.locator('#campaign-list')).toBeVisible();
});

// IN-12: start a conversation from the inbox, then the same contact opens the existing one.
test('new conversation opens once per contact and number',async({page})=>{
 await page.goto('/app/inbox?lang=en');
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('#login-form button[type=submit]').click();
 await expect(page.locator('#new-conversation')).toBeVisible();
 expect(await page.evaluate(async()=>{const csrf=(await (await fetch('/api/me')).json()).csrf;return (await fetch('/api/__test__/campaign-fixture',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:'{}'})).status})).toBe(200);
 for(const expected of ['Send an approved template first','Opened the existing conversation']){
  if(await page.locator('#back-to-tickets').isVisible())await page.locator('#back-to-tickets').click();   // mobile shows one pane
  await page.locator('#new-conversation').click();
  await page.locator('#conversation-contact-search').fill('Campaign Badr');
  await page.locator('#conversation-contacts label',{hasText:'Campaign Badr'}).locator('input').check();
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('body')).toContainText(expected);
  await expect(page).toHaveURL(/ticket=/);
  await expect(page.locator('#service-thread')).toContainText('Campaign Badr');
 }
});
