// Keep the original producer journeys. P13_MATRIX replays the same tasks with
// matching fixtures, changing just the motion preference within each pair.
const {test,expect}=require('./fixture.cjs');
const paired=process.env.P13_MATRIX==='1';
function journey(ids,title,run){
  for(const lang of ['ar','en']){
    const variants=paired?[[360,800],[768,1024],[1440,900]]:[null];
    for(const size of variants)for(const motion of paired?['no-preference','reduce']:[null]){
      const ar=lang==='ar';
      const theme=ar?'dark':'light';
      const name=[ids,title,lang,...(paired?[size.join('x'),theme,motion]:[])].join(' ');
      test(name,async({page,baseURL},info)=>{
        const [width,height]=size||[390,844];
        if(size||ar)await page.setViewportSize({width,height});
        await page.emulateMedia({reducedMotion:motion||(ar?'reduce':'no-preference'),...(paired?{colorScheme:theme}:{})});
        await run({page,baseURL,lang,ar,info});
        if(paired){
          const state=await page.evaluate(()=>({
            rtl:document.documentElement.dir==='rtl',theme:document.documentElement.dataset.theme,
            reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
            overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth
          }));
          expect(state.rtl).toBe(ar);
          expect(state.reduced).toBe(motion==='reduce');
          expect(state.theme).toBe(theme);
          expect(state.overflow).toBeLessThanOrEqual(1);
        }
      });
    }
  }
}
module.exports={journey};
