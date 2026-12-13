const {chromium}=require('@playwright/test'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
(async()=>{
 const server=spawn('python',['-m','scripts.browser_server'],{env:{...process.env,LABBILY_BROWSER_PORT:'0'},stdio:['ignore','pipe','ignore']});
 const baseURL=await new Promise((res,rej)=>{createInterface({input:server.stdout}).on('line',l=>{let m=l.match(/^BROWSER_FIXTURE_PORT=(\d+)/);if(m)res('http://127.0.0.1:'+m[1])});server.on('exit',()=>rej(Error('fixture exited')))});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM_PATH,args:['--no-sandbox']});
  const {mkdirSync,writeFileSync}=require('node:fs'),assert=require('node:assert/strict');
  const {screens}=require('../../tests/qa/screens.cjs');
  const [label,...names]=process.argv.slice(2);
  assert(/^[\w-]+$/.test(label));
  const root='qa-reports/p12/'+label;
  mkdirSync(root,{recursive:true});
  const pilot={gallery:'[name=search]',contacts:'#contact-search',inbox:'#service-search',settings:'#settings-search',library:'.lib-search input'};
  const results=[];
  for(const lang of ['ar','en'])for(const theme of ['light','dark']){
   const c=await browser.newContext({baseURL,colorScheme:theme,reducedMotion:'reduce',hasTouch:true});
   let user;
   const page=await c.newPage();
   page.setDefaultTimeout(12000);
   for(const name of names.length?names:Object.keys(pilot)){
    const screen=screens.find(s=>s.name===name)||{user:screens[0].user,path:({gallery:'/__test__/components',library:'/app/settings?section=library'})[name]};
    assert(screen.path);
    if(user!==screen.user){
     user=screen.user;
     assert((await c.request.post('/api/auth/login',{headers:{Origin:baseURL},data:user})).ok());
    }
    const url=new URL(screen.path,baseURL);
    url.searchParams.set('lang',lang);
    await page.setViewportSize({width:1440,height:950});
    await page.goto(url.href,{waitUntil:'networkidle'});
    const target=page.locator(pilot[name]||'.app-main').first();
    await target.waitFor({state:'visible'});
    await page.evaluate(()=>document.fonts.ready);
    for(const width of [1440,768,390,1920]){
     const id=[name,lang,theme,width].join('-');
     await page.setViewportSize({width,height:width===390?844:950});
     if(pilot[name]){
      await target.tap();
      assert(await target.evaluate(el=>el===document.activeElement),id);
     }
     await page.screenshot({path:root+'/'+id+'.png',animations:'disabled'});
     const sample=await target.evaluate(el=>{
      const doc=document.documentElement,style=getComputedStyle(el),rect=el.getBoundingClientRect();
      const lum=color=>color.match(/[\d.]+/g).slice(0,3).reduce((s,v,i)=>{
       const c=v/255;
       return s+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
      },0);
      let bg=el;
      while(bg.parentElement&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
      const a=lum(getComputedStyle(bg).backgroundColor),b=lum(style.color);
      return {theme:doc.dataset.theme,dir:doc.dir,overflow:doc.scrollWidth-innerWidth,
       height:rect.height,width:rect.width,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),
       rings:[el,el.parentElement].map(e=>[getComputedStyle(e).outlineWidth,getComputedStyle(e).boxShadow]),
       css:performance.getEntriesByType('resource').filter(r=>r.name.endsWith('.css')).reduce((s,e)=>s+e.decodedBodySize,0)};
     });
     results.push({id,...sample});
     assert.equal(sample.theme,theme,id);
     assert.equal(sample.dir,lang==='ar'?'rtl':'ltr',id);
     assert(sample.overflow<=1,id+' overflow '+sample.overflow);
     if(pilot[name]){
      assert(sample.contrast>=4.5,id+' contrast');
      if(!label.endsWith('-before')){
       assert(sample.height>=(name==='gallery'?40:44),id+' touch');
       assert.deepEqual(sample.rings[0],['2px','none'],id+' focus');
       assert.equal(sample.rings[1][1],'none',id+' shadow');
      }
     }
    }
   }
   await c.close();
  }
  writeFileSync(root+'/samples.json',JSON.stringify(results,null,2));
  console.log(results.length,'samples',Math.min(...results.map(r=>r.contrast)),'min contrast');
 }finally{await browser?.close();server.kill()}
})().catch(e=>{console.error(e);process.exit(1)})
