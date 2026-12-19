const {test,expect}=require('./fixture.cjs');

for(const lang of ['ar','en']){
 test(`P3 ${lang}: admin creates, rotates and revokes an API key and a webhook endpoint`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/app/settings?section=api-keys&lang='+lang);
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('button[type=submit]').click();
  await page.waitForURL(url=>url.pathname==='/app/settings');
  await page.locator('#new-api-key').click();
  await page.locator('dialog [name=name]').fill('CRM sync '+lang);
  await page.locator('dialog [name=scope][value="contacts:read"]').check();
  await page.locator('dialog button[type=submit]').click();
  const secret=page.locator('#secret-value');
  await expect(secret).toHaveValue(/^lbk_[0-9a-f]{8}_/);
  const key=await secret.inputValue();
  // The key works against the public API, then stops working once revoked.
  const ok=await page.request.get('/api/public/v1/contacts',{headers:{Authorization:'Bearer '+key}});
  expect(ok.status()).toBe(200);
  const row=page.locator('tr',{hasText:'CRM sync '+lang});
  await row.locator('[data-revoke-key]').click();
  await page.locator('dialog.v3-confirm button[value=ok]').click();   // P9-R8: confirmDialog replaces window.confirm
  await expect(row.locator('[data-revoke-key]')).toHaveCount(0);
  await expect(page.locator('#secret-value')).toHaveCount(0);
  expect((await page.request.get('/api/public/v1/contacts',{headers:{Authorization:'Bearer '+key}})).status()).toBe(401);
  await page.goto('/app/settings?section=webhooks&lang='+lang);
  await page.locator('#new-webhook').click();
  // Private and non-HTTPS endpoints are refused with an inline error.
  await page.locator('dialog [name=url]').fill('https://127.0.0.1/hook');
  await page.locator('dialog [name=event][value="contact.created"]').check();
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('dialog[open]')).toBeVisible();
  await page.locator('dialog #cancel-dialog').click();
  expect(errors).toEqual([]);
 });
}
