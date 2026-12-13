// Synthetic loopback fixture only. Measure both clients after the POST has completed.
const {chromium}=require('@playwright/test'),{spawn}=require('node:child_process'),{createInterface}=require('node:readline');
(async()=>{
 const server=spawn('python',['-m','scripts.browser_server'],{env:{...process.env,LABBILY_BROWSER_PORT:'0'},stdio:['ignore','pipe','ignore']});
 const baseURL=await new Promise((res,rej)=>{createInterface({input:server.stdout}).on('line',l=>{let m=l.match(/^BROWSER_FIXTURE_PORT=(\d+)/);if(m)res('http://127.0.0.1:'+m[1])});server.on('exit',()=>rej(Error('fixture exited')))});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM_PATH,args:['--no-sandbox']});
  const c=await browser.newContext({baseURL,reducedMotion:'reduce'}),r=c.request;
  await r.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}});
  const me=await (await r.get('/api/me')).json(), t=(await (await r.get('/api/v2/tickets')).json())[0];
  const path='/api/v2/tickets/'+t.id,pages=[await c.newPage(),await c.newPage()];
  let gets=0,streams=0;
  await Promise.all(pages.map(async page=>{
   page.on('request',req=>{let url=new URL(req.url());if(url.pathname===path)gets++;if(url.pathname===path+'/stream')streams++});
   await page.goto('/app/inbox?lang=en&ticket='+t.id);
   await page.waitForSelector('#stream-status[data-online=true]');
   await page.locator('#service-composer textarea').fill('draft stays');
  }));
  console.log('open',gets,streams);
  const samples=[];
  for(let i=0;i<20;i++){
   const body='Realtime test '+i, resp=await r.post(path+'/messages',{headers:{Origin:baseURL,'X-CSRF-Token':me.csrf,'Idempotency-Key':crypto.randomUUID()},data:{direction:'note',body,version:t.version+i}});
   const start=performance.now();
   if(resp.status()!==201)throw Error('HTTP '+resp.status());
   await Promise.all(pages.map(page=>page.locator('.service-messages').getByText(body,{exact:true}).waitFor({state:'visible',timeout:9000})));
   samples.push(Math.round(performance.now()-start));
  }
  for(let page of pages)if(await page.locator('#service-composer textarea').inputValue()!=='draft stays')throw Error('draft');
  samples.sort((a,b)=>a-b);console.log({gets,streams,samples,p95:samples[18]});
 }finally{await browser?.close();server.kill()}
})().catch(e=>{console.error(e);process.exit(1)})
