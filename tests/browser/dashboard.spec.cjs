const {test,expect}=require('./fixture.cjs');
test('Operational dashboards honor date scope and membership layout',async({page})=>{
 const obsolete=[];
 page.on('request',req=>{if(['/api/v2/reports','/api/v2/tickets'].includes(new URL(req.url()).pathname))obsolete.push(req.url())});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/app/overview?lang=en');
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('button[type=submit]').click();
 const board=page.locator('.ar-board');
 await expect(board.locator('[data-view-key]')).toHaveCount(4);
 await board.locator('[data-period="7"]').click();
 await expect(page).toHaveURL(/start=/);
 for(const [view,key] of [['operations','peak'],['crm','followups'],['automation','usage'],['executive','volume']]){
  await board.locator('[data-view-key='+view+']').click();
  await expect(board.locator('[data-widget='+key+']')).toBeVisible();
  await expect(page).toHaveURL(/start=/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
 expect(obsolete).toEqual([]);
 await board.locator('[data-edit]').click();
 await board.locator('dialog input').first().uncheck();
 await board.locator('[data-save]').click();
 await expect(board.locator('[data-widget=volume]')).toHaveCount(0);
 await page.reload();
 await expect(board.locator('[data-edit]')).toBeVisible();
 await expect(board.locator('[data-widget=volume]')).toHaveCount(0);
 expect(obsolete).toEqual([]);
 await board.locator('[data-edit]').click();
 await board.locator('[data-default]').click();
 await expect(board.locator('[data-widget=volume]')).toBeVisible();
 await board.locator('[data-widget=volume] a').first().click();
 await expect(page.locator('[data-table=conversations]')).toBeVisible();
 await expect(page).toHaveURL(/start=/);
 expect(errors).toEqual([]);
});
