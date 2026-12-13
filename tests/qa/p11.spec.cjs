// Synthetic evidence only. No reference media and no baseline updates.
const {test,expect}=require('../browser/fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
const {screens,open}=require('./screens.cjs');
const fs=require('node:fs');
const path=require('node:path');
const reports=['lifecycle','users','messages','conversations','responses','campaigns'];
const views=['executive','operations','crm','automation'];
for(const theme of ['light','dark'])for(const lang of ['ar','en']){
 test('P11 responsive evidence '+lang+' '+theme,async({page},info)=>{
  test.setTimeout(180000);
  const directory=path.resolve('qa-reports','p11',info.project.name+'-'+lang+'-'+theme);
  fs.mkdirSync(directory,{recursive:true});
  const results=[],errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.emulateMedia({colorScheme:theme,reducedMotion:'reduce'});
  await open(page,screens.find(s=>s.name==='reports'),lang);
  async function capture(name){
   await expect(page.locator('.ar-root')).not.toHaveAttribute('aria-busy','true');
   await page.evaluate(async()=>{
    // Warm skipped layout at every section before capturing the entire document.
    for(const el of document.querySelectorAll('.ar-root [data-widget],.ar-root [data-table]')){
     el.scrollIntoView({behavior:'instant',block:'center'});
     await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    scrollTo({top:0,behavior:'instant'});
    await document.fonts.ready;
   });
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   await page.screenshot({fullPage:true,animations:'disabled',path:path.join(directory,name+'.png')});
   const audit=await new AxeBuilder({page}).include('.ar-root')
    .withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
   results.push({name,overflow,violations:audit.violations.map(v=>({id:v.id,impact:v.impact,
    targets:v.nodes.slice(0,3).map(n=>n.target)}))});
   fs.writeFileSync(path.join(directory,'checks.json'),JSON.stringify(results,null,1));
  }
  for(const id of reports){
   if(id!=='lifecycle')await page.locator('[data-report='+id+']').click();
   await expect(page.locator('[data-report='+id+']')).toHaveAttribute('aria-current','page');
   await expect(page.locator('.ar-root [data-table]').first()).toBeVisible();
   await capture(id);
   if(id==='lifecycle'){
    await page.locator('[data-dates]').click();
    await page.screenshot({path:path.join(directory,'calendar.png')});
    await page.locator('[data-cancel]').click();
   }
  }
  await page.goto('/app/overview?lang='+lang);
  for(const view of views){
   const tab=page.locator('[data-view-key='+view+']');
   if(view!=='executive')await tab.click();
   await expect(tab).toHaveAttribute('aria-pressed','true');
   await capture(view);
   if(page.viewportSize().width<=720){
    const periods=page.locator('.ar-board [data-period]');
    await expect(periods).toHaveCount(3);
    const stamp=await page.locator('.ar-board .ar-filter+.ar-row>small').boundingBox();
    const tops=await periods.evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().top));
    expect(tops[0]).toBeGreaterThanOrEqual(stamp.y+stamp.height);
    expect(new Set(tops).size).toBe(1);
   }
  }
  expect(errors).toEqual([]);
  expect(results.filter(r=>r.overflow>1||r.violations.some(v=>['critical','serious'].includes(v.impact)))).toEqual([]);
 });
}
