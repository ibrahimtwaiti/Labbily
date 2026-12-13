const {chromium}=require('@playwright/test'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
(async()=>{
 const server=spawn('python',['-m','scripts.browser_server'],{env:{...process.env,LABBILY_BROWSER_PORT:'0'},stdio:['ignore','pipe','ignore']});
 const baseURL=await new Promise((res,rej)=>{createInterface({input:server.stdout}).on('line',l=>{let m=l.match(/^BROWSER_FIXTURE_PORT=(\d+)/);if(m)res('http://127.0.0.1:'+m[1])});server.on('exit',()=>rej(Error('fixture exited')))});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM_PATH,args:['--no-sandbox']});
  const {mkdirSync,writeFileSync}=require('node:fs'),assert=require('node:assert/strict');
  const {screens}=require('../../tests/qa/screens.cjs'),gzip=require('node:zlib').gzipSync;
  const results=[];
  for(const name of ['home','inbox','contacts','tasks','campaigns','reports','channels','settings']){
   const {user,path}=screens.find(s=>s.name===name);
   const context=await browser.newContext({baseURL,reducedMotion:'reduce',viewport:{width:1440,height:1000}});
   if(!(await context.request.post('/api/auth/login',{headers:{Origin:baseURL},data:user})).ok())throw Error('Fixture login failed');
   const page=await context.newPage(),session=await context.newCDPSession(page);
   await session.send('Performance.enable');
   await page.addInitScript(()=>{
    window.long=[];
    new PerformanceObserver(list=>window.long.push(...list.getEntries().map(e=>Math.round(e.duration)))).observe({type:'longtask'});
   });
   const assets=[];
   page.on('response',r=>{if(['stylesheet','script'].includes(r.request().resourceType())&&r.ok())assets.push(r)});
   await page.goto(path+'?lang=en',{waitUntil:'networkidle'});
   await page.waitForSelector('.app-main:not([aria-busy])');
   const metrics=Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
   const sample={name,js:0,css:0,gzip:0,heap:metrics.JSHeapUsedSize,layout:metrics.LayoutDuration,style:metrics.RecalcStyleDuration,
    task:metrics.TaskDuration,long:await page.evaluate(()=>window.long)};
   for(const asset of assets){
    const body=await asset.body();
    sample[asset.request().resourceType()==='script'?'js':'css']+=body.length;
    sample.gzip+=gzip(body,{level:9}).length;
   }
   // Measure retained heap separately, after all timed work and resource reads.
   await session.send('HeapProfiler.collectGarbage');
   sample.retained=(await session.send('Runtime.getHeapUsage')).usedSize;
   results.push(sample);
   await context.close();
  }
  console.log(JSON.stringify(results,null,2));
 }finally{await browser?.close();server.kill()}
})().catch(e=>{console.error(e);process.exit(1)})
