const {test,expect}=require('./fixture.cjs');
async function signIn(page){
 await page.goto('/login?lang=en');
 await page.locator('[name=email]').fill('controls@example.test');await page.locator('[name=password]').fill('service-test-password');
 await page.locator('#login-form button').click();await page.waitForURL('**/app');
}
test('teams route conversations, channels can be restricted and tags are managed',async({page})=>{
 await signIn(page);
 const dialog=page.locator('#dialog');
 await page.goto('/app/settings?section=teams&lang=en');
 await page.locator('#add-team').click();
 await dialog.locator('[name=name]').fill('Front desk');await dialog.locator('[name=routing]').selectOption('round_robin');
 await dialog.locator('[name=member]').first().check();await dialog.locator('[type=submit]').click();
 const row=page.locator('#settings-panel tr').filter({hasText:'Front desk'});
 await expect(row).toContainText('Round robin');
 await row.locator('[data-presence]').click();await dialog.locator('[name=available]').first().uncheck();await dialog.locator('[type=submit]').click();
 await expect(page.locator('#settings-panel tr').filter({hasText:'Front desk'})).toContainText('away');
 await page.goto('/app/settings?section=access&lang=en');
 const channel=page.locator('#settings-panel tr').filter({hasText:'QA WhatsApp'});
 await expect(channel).toContainText('All inbox members');
 await channel.locator('[data-access]').click();await dialog.locator('[name=team]').first().check();await dialog.locator('[type=submit]').click();
 await expect(page.locator('#settings-panel tr').filter({hasText:'QA WhatsApp'})).toContainText('Front desk');
 await page.goto('/app/settings?section=tags&lang=en');
 await page.locator('#new-tag').click();await dialog.locator('[name=name]').fill('Priority');await dialog.locator('[name=color]').selectOption('amber');await dialog.locator('[type=submit]').click();
 await expect(page.locator('.tag-chip',{hasText:'Priority'})).toBeVisible();
 await page.locator('#new-tag').click();await dialog.locator('[name=name]').fill('priority');await dialog.locator('[type=submit]').click();
 await expect(dialog.locator('.error')).not.toBeEmpty();
});
test('notification bell opens from the header and password reset stays uniform',async({page,browser,baseURL})=>{
 await signIn(page);
 const bell=page.locator('#notification-bell');
 await expect(bell).toHaveAttribute('aria-expanded','false');
 await bell.click();await expect(page.locator('#notification-panel')).toBeVisible();
 await expect(bell).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('Escape');await expect(page.locator('#notification-panel')).toBeHidden();await expect(bell).toBeFocused();
 for(const lang of ['ar','en']){
  const guest=await browser.newContext({baseURL});const visitor=await guest.newPage();
  await visitor.goto('/login?lang='+lang);await visitor.locator('a[href^="/reset-password"]').click();
  await expect(visitor.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
  await visitor.locator('#reset-request [name=email]').fill('nobody@example.test');await visitor.locator('#reset-request [type=submit]').click();
  await expect(visitor.locator('#reset-status')).not.toBeEmpty();
  await visitor.goto('about:blank');await visitor.goto('/reset-password?lang='+lang+'#'+'x'.repeat(43));
  await expect(visitor.locator('#reset-form')).toBeVisible();expect(new URL(visitor.url()).hash).toBe('');
  await visitor.locator('[name=password]').fill('a-new-password-long-enough');await visitor.locator('#reset-form [type=submit]').click();
  await expect(visitor.locator('#reset-form .error')).not.toBeEmpty();
  await guest.close();
 }
});
