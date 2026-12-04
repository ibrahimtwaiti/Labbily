const {test}=require('../browser/fixture.cjs');
const {open,screens}=require('./screens.cjs');
const S='/tmp/claude-0/s/176478037654/scratchpad/crm/';
for (const lang of ['ar','en']) for (const scheme of ['light','dark'])
test(`crm ${lang} ${scheme}`,async({page},info)=>{
  await page.emulateMedia({colorScheme:scheme,reducedMotion:'reduce'});
  await open(page,screens.find(s=>s.name==='contacts'),lang);
  const tag=`${info.project.name}-${lang}-${scheme}`;
  for (const [n,p] of [['Noura Saleh','+966500000101'],['Omar Khalid','+966500000102']]) {
    await page.locator('#add-contact').click();
    const d=page.locator('dialog[open]');
    await d.locator('[name=name]').fill(n); await d.locator('[name=phone]').fill(p);
    await d.locator('[type=submit]').click(); await d.waitFor({state:'detached'}).catch(()=>{});
    await page.waitForTimeout(500);
  }
  await page.screenshot({path:S+tag+'-list.png'});
  await page.getByRole('button',{name:lang==='ar'?'لوحة المراحل':'Stage board'}).click();
  await page.waitForTimeout(400); await page.screenshot({path:S+tag+'-board.png'});
  await page.getByRole('button',{name:lang==='ar'?'قائمة':'List',exact:true}).click();
  await page.locator('[data-profile]').first().click();
  await page.waitForTimeout(600); await page.screenshot({path:S+tag+'-profile.png'});
});
