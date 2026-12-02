/* Run from either revision with this harness. Both revisions use the same synthetic seed. */
'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const {spawn, execFileSync} = require('node:child_process');
const {parseArgs} = require('node:util');
const {chromium} = require('playwright');
const {setTimeout: sleep} = require('node:timers/promises');

const {values: options} = parseArgs({options: {
  repo: {type:'string', default:'.'}, port:{type:'string',default:'21941'},
  rounds:{type:'string',default:'3'}, output:{type:'string'}, providerPortal:{type:'boolean',default:false}
}});
const repo = path.resolve(options.repo);
const port = Number(options.port);
const rounds = Number(options.rounds);
if (!Number.isInteger(port) || port < 1024 || port > 65535 ||
    !Number.isInteger(rounds) || rounds < 1 || rounds > 30 || !options.output)
  throw new Error('Expected --repo <checkout> --output <json> [--port 21941] [--rounds 3]');
const origin = 'http://127.0.0.1:' + port;
const screens = [
  {name:'desktop', size:{width:1440,height:1000}, lang:'en'},
  {name:'phone', size:{width:390,height:844}, lang:'ar'}
];
const roles = [
  {name:'tenant', email:'service@example.test', password:'service-test-password',
   routes:['contacts','tasks'], ready:['#contacts-table > *','.cal-cell']},
  {name:'provider', email:'ui@example.test', password:'ui-only-long-password',
   routes:['tenants','operations'], ready:['#add-tenant','#main .stats, #refresh-provider-health']}
];
const percentile = (values, fraction) => {
  if (!values.length) return null;
  return [...values].sort((a,b)=>a-b)[Math.ceil(values.length*fraction)-1];
};

function observeDocument() {
  const metrics = {lcp:0, cls:0, longTasks:0, maxInteraction:0, bootLoader:false, activityIndicator:false};
  let windowStart = 0, lastShift = 0, windowSum = 0;
  function watch(type, observe, options = {}) {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) return;
    new PerformanceObserver(list=>list.getEntries().forEach(observe))
      .observe({type, buffered:true, ...options});
  }
  watch('largest-contentful-paint', e=>{metrics.lcp=e.startTime});
  watch('longtask', ()=>{metrics.longTasks++});
  watch('layout-shift', e=>{
    if (e.hadRecentInput) return;
    if (e.startTime-lastShift >= 1000 || e.startTime-windowStart >= 5000) {
      windowStart=e.startTime; windowSum=0;
    }
    lastShift=e.startTime; windowSum+=e.value; metrics.cls=Math.max(metrics.cls,windowSum);
  });
  watch('event', e=>{
    if(e.interactionId) metrics.maxInteraction=Math.max(metrics.maxInteraction,e.duration);
  }, {durationThreshold:16});
  const now=()=>performance.timeOrigin+performance.now();
  const pendingKey='labbily.synthetic.nav';
  let scheduled=false;
  function check() {
    const indicator=document.querySelector('body > .request-activity');
    if(indicator && indicator.getClientRects().length) metrics.activityIndicator=true;
    if(document.querySelector('#app > #main > .loading')) metrics.bootLoader=true;
    const raw=sessionStorage.getItem(pendingKey);
    if(!raw || scheduled) return;
    const nav=JSON.parse(raw);
    if(location.pathname!==nav.path || !document.querySelector(nav.ready)) return;
    scheduled=true;
    requestAnimationFrame(()=>{
      scheduled=false;
      if(location.pathname===nav.path && document.querySelector(nav.ready)) {
        window.__completedNavigation={route:nav.route, ms:now()-nav.start};
        sessionStorage.removeItem(pendingKey);
      }
    });
  }
  new MutationObserver(check).observe(document,{subtree:true,childList:true});
  document.addEventListener('click', e=>{
    if(!window.__nextRoute || !e.target.closest('a')) return;
    sessionStorage.setItem(pendingKey,JSON.stringify({...window.__nextRoute,start:now()}));
    window.__nextRoute=null;
    window.__completedNavigation=null;
  },true);
  window.__documentMetrics=metrics;
}

// Measure a committed internal note reaching an already authenticated native EventSource.
// The fixture has no sender/worker process. Its short-lived database accepts only synthetic rows.
async function measureStream(page) {
  return page.evaluate(async () => {
    const tickets = await (await fetch('/api/v2/tickets')).json();
    const identity = await (await fetch('/api/me')).json();
    const path = '/api/v2/tickets/' + encodeURIComponent(tickets[0].id);
    const stream = new EventSource(path + '/stream');
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('No changed ticket event in 15 seconds')), 15000);
        let initialVersion, acknowledged, observed;
        const finish = () => {
          if (acknowledged !== undefined && observed !== undefined)
            resolve(Math.max(0, observed - acknowledged));
        };
        stream.onerror = () => reject(new Error('Ticket stream unavailable'));
        stream.addEventListener('update', async event => {
          try {
            const {version} = JSON.parse(event.data);
            if (initialVersion === undefined) {
              initialVersion = version;
              const response = await fetch(path + '/messages', {
                method:'POST', credentials:'same-origin',
                headers:{'Content-Type':'application/json','X-CSRF-Token':identity.csrf,
                  'Idempotency-Key':crypto.randomUUID()},
                body:JSON.stringify({body:'Synthetic latency check', direction:'note', version})
              });
              if (!response.ok) throw new Error('Internal note rejected with HTTP '+response.status);
              acknowledged = performance.now();
            } else if (version > initialVersion) {
              observed = performance.now();
            }
            finish();
          } catch (err) {reject(err)}
        });
      });
    } finally {clearTimeout(timer);stream.close()}
  });
}

async function runJourney(browser, screen, role) {
  const context=await browser.newContext({viewport:screen.size,locale:screen.lang});
  try {
    const auth=await context.request.post(origin+'/api/auth/login',{
      headers:{Origin:origin},data:{email:role.email,password:role.password}
    });
    if(auth.status()!==200) throw new Error('Synthetic fixture login failed');
    await context.addInitScript(observeDocument);
    const page=await context.newPage();
    const browserErrors=[];
    page.on('pageerror',e=>browserErrors.push(e.message));
    const requests=[];
    page.on('request',req=>{requests.push(req)});
    const base = role.name === 'provider' && options.providerPortal ? '/provider/' : '/app/';
    await page.goto(origin+base+role.routes[0]+'?lang='+screen.lang);
    await page.locator(role.ready[0]).first().waitFor();
    await page.evaluate(()=>document.fonts.ready);
    // Allow first paint observers and startup data to settle before internal navigation.
    await page.waitForTimeout(250);
    const cold=await page.evaluate(()=>{
      const timing=performance.getEntriesByType('navigation')[0];
      const scripts=performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname.endsWith('.js'));
      return {ttfbMs:timing.responseStart-timing.requestStart,
        jsBytes:scripts.reduce((n,e)=>n+e.decodedBodySize,0),scripts:scripts.length,
        ...window.__documentMetrics};
    });
    const counters=async()=> (await context.request.get(origin+'/__bench__/counters')).json();
    const cacheCounters=()=>page.evaluate(()=>window.workspaceDataMetrics?.() ?? null);
    const devtools = await context.newCDPSession(page);
    await devtools.send('Performance.enable');
    const browserCounters = async () => {
      const {metrics} = await devtools.send('Performance.getMetrics');
      return Object.fromEntries(metrics.map(({name,value}) => [name,value]));
    };
    const browserBefore = await browserCounters();
    const before=await counters();
    const cacheBefore=await cacheCounters();
    const transitions=[];
    for (const index of [1,0,1,0]) {
      const route=role.routes[index],ready=role.ready[index];
      const link=page.locator('#workspace-nav a[href$="/'+route+'"]');
      const toggle=page.locator('#sidebar-toggle');
      if(screen.name==='phone' && await toggle.getAttribute('aria-expanded')!=='true')
        await toggle.click();
      await link.scrollIntoViewIfNeeded();
      const offset=requests.length;
      const targetPath = new URL(await link.getAttribute('href'), origin).pathname;
      await page.evaluate(({route,ready,path})=>{
        window.__oldSidebar=document.querySelector('#workspace-sidebar');
        window.__oldHeader=document.querySelector('.topbar') || document.querySelector('header');
        window.__documentMetrics.activityIndicator=false;
        window.__documentMetrics.bootLoader=false;
        window.__nextRoute={route,ready,path};
        window.__completedNavigation=null;
      },{route,ready,path:targetPath});
      await link.click();
      await page.waitForFunction(target=>window.__completedNavigation?.route===target, route,{timeout:15000});
      await page.waitForTimeout(150);
      const sample=await page.evaluate(()=>{
        const header=document.querySelector('.topbar') || document.querySelector('header');
        return {ms:window.__completedNavigation.ms,
          sameSidebar:window.__oldSidebar===document.querySelector('#workspace-sidebar'),
          sameHeader:window.__oldHeader===header,
          documentMetrics: {...window.__documentMetrics}};
      });
      const activity=requests.slice(offset);
      const api=activity.filter(r=>new URL(r.url()).pathname.startsWith('/api/'));
      const apiTtfb=[],apiMs=[];
      for(const req of api){
        const t=req.timing();
        if(t.responseStart>=t.requestStart && t.requestStart>=0) apiTtfb.push(t.responseStart-t.requestStart);
        if(t.responseEnd>=t.requestStart && t.requestStart>=0) apiMs.push(t.responseEnd-t.requestStart);
      }
      const documents=activity.filter(r=>r.isNavigationRequest()&&r.resourceType()==='document').length;
      transitions.push({...sample,route,documents, requests:activity.length, apiRequests:api.length,apiTtfb,apiMs,
        activityIndicator:sample.documentMetrics.activityIndicator,
        external:activity.filter(r=>new URL(r.url()).origin!==origin).length,
        startupLoading:sample.documentMetrics.bootLoader});
    }
    const after=await counters();
    const browserAfter = await browserCounters();
    const cacheAfter=await cacheCounters();
    const cacheDelta=cacheAfter && cacheBefore ? Object.fromEntries(Object.keys(cacheAfter).map(k=>[k,cacheAfter[k]-cacheBefore[k]])) : null;
    const streamMs=role.name==='tenant' ? await measureStream(page) : null;
    if(browserErrors.length) throw new Error('Browser exception: '+browserErrors[0]);
    return {screen:screen.name,role:role.name,cold,transitions,cacheDelta,streamMs,
      browserTaskMs:(browserAfter.TaskDuration-browserBefore.TaskDuration)*1000,
      browserHeapBytes:browserAfter.JSHeapUsedSize,
      sql:after.sql-before.sql,serverCpuMs:after.cpu_ms-before.cpu_ms,peakRssKiB:after.peak_rss_kib};
  } finally {await context.close()}
}

function productFingerprint() {
  const treeHash=crypto.createHash('sha256');
  function fingerprint(folder) {
    for(const entry of fs.readdirSync(path.join(repo, folder),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
      const file=path.join(folder,entry.name);
      if(entry.isDirectory() && entry.name!=='__pycache__') fingerprint(file);
      if(entry.isFile() && !file.endsWith('.pyc')) {
        treeHash.update(file).update('\0').update(crypto.createHash('sha256').update(fs.readFileSync(path.join(repo,file))).digest());
      }
    }
  }
  fingerprint('labbily');
  return treeHash.digest('hex');
}

async function main(){
  const testedTree=productFingerprint();
  const env={PATH:process.env.PATH,LANG:'C.UTF-8',LABBILY_BROWSER_PORT:String(port)};
  const helper=path.join(__dirname,'benchmark_navigation_server.py');
  const server=spawn('python',[helper],{cwd:repo,env,stdio:['ignore','ignore','inherit']});
  let browser;
  try{
    for(let i=0;;i++){
      if(server.exitCode!==null) throw new Error('Disposable server failed');
      if(i>=100) throw new Error('Disposable server did not become ready');
      try {if((await fetch(origin+'/__bench__/counters')).ok)break}catch{}
      await sleep(100);
    }
    browser=await chromium.launch({args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
    const journeys=[];
    for(let i=0;i<rounds;i++) for(const screen of screens) for(const role of roles)
      journeys.push(await runJourney(browser,screen,role));
    if (productFingerprint() !== testedTree) throw new Error('Application files changed during measurement');
    const report={productTreeSha256:testedTree,commit:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),
      chromium:browser.version(),rounds,providerEntry:options.providerPortal ? '/provider' : '/app',journeys};
    fs.writeFileSync(options.output,JSON.stringify(report,null,2)+'\n');
    const steps=journeys.flatMap(j=>j.transitions);
    console.log(JSON.stringify({rounds,journeys:journeys.length,steps:steps.length,
      reloads:steps.reduce((n,s)=>n+s.documents,0),routeP75Ms:percentile(steps.map(s=>s.ms),.75)}));
  } finally{try{if(browser)await browser.close()}finally{server.kill('SIGTERM')}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
