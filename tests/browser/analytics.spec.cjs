const {test,expect}=require('./fixture.cjs');
const reports=['lifecycle','users','messages','conversations','responses','campaigns'];
async function login(page,lang){
 await page.goto('/app/reports?lang='+lang);
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('button[type=submit]').click();
 await expect(page.locator('.ar-root [data-table=stages]')).toBeVisible();
}
for(const lang of ['ar','en'])test('Analytics journeys '+lang,async({page},info)=>{
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await login(page,lang);
 const root=page.locator('.ar-root'),popup=root.locator('dialog');
 await expect(root.locator('nav a')).toHaveCount(6);
 await expect(page.locator('.service-kpis')).toBeVisible();
 const help=root.locator('.ar-help button').first();
 await help.focus();
 await expect(root.locator('[role=tooltip]').first()).toBeVisible();
 await help.press('Escape');
 await root.locator('[data-dates]').click();
 await expect(popup.locator('.ar-month')).toHaveCount(2);
 await popup.locator('[data-preset="7"]').click();
 await popup.locator('[data-cancel]').click();
 expect(page.url()).not.toContain('start=');
 await root.locator('[data-dates]').click();
 await popup.locator('[data-preset="90"]').click();
 await popup.locator('[data-apply]').click();
 await expect(page).toHaveURL(/start=/);
 await expect(root.locator('.ar-body')).not.toHaveAttribute('aria-busy','true');
 await root.locator('[data-filter=channel_type]').click();
 await popup.locator('input').fill('xxxxxxxxxxxx');
 await expect(popup.locator('[data-value]')).toHaveCount(1);
 await popup.locator('input').fill('');
 await popup.locator('[data-value=whatsapp]').click();
 await expect(page).toHaveURL(/channel_type=whatsapp/);
 await root.locator('[data-clear]').click();
 await expect(page).not.toHaveURL(/channel_type/);
 await root.locator('[data-grouping]').selectOption('month');
 await expect(page).toHaveURL(/grouping=month/);
 const download=page.waitForEvent('download');
 await root.locator('header [data-export]').click();
 expect((await download).suggestedFilename()).toBe('lifecycle-stages.csv');
 for(const id of reports){
  if(id!=='lifecycle')await root.locator('[data-report='+id+']').click();
  await expect(root.locator('[aria-current=page]')).toHaveAttribute('data-report',id);
  await expect(root.locator('[data-table]').first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  if(['conversations','messages','campaigns'].includes(id)){
   const chart=root.locator('.ar-plot input:visible').first();
   await chart.focus();
   await chart.press('Home');
   await expect(chart).toHaveValue('0');
   await chart.press('ArrowRight');
   await expect(chart).toHaveValue('1');
  }
  if(id==='messages'||id==='campaigns'){
   await root.locator('.ar-tabs:visible').last().locator('button').last().click();
   await expect(root.locator('.ar-tabs:visible').last().locator('button').last()).toHaveAttribute('aria-pressed','true');
  }
  await info.attach(id+'-'+lang,{body:await page.screenshot({fullPage:true}),contentType:'image/png'});
 }
 await root.locator('[data-table=recipients] select').selectOption('30');
 await expect(root.locator('[data-table=campaigns] select')).toHaveValue('10');
 await page.goBack();
 await expect(root.locator('[data-table=responses]')).toBeVisible();
 await page.goForward();
 await expect(root.locator('[data-table=campaigns]')).toBeVisible();
 expect(errors).toEqual([]);
});
