const {test,expect}=require('./fixture.cjs');

for(const lang of ['ar','en'])test('Scoped delay and burst recovery '+lang,async({page,baseURL})=>{
  const ar=lang==='ar';
  await page.emulateMedia({reducedMotion:ar?'reduce':'no-preference'});
  if(ar)await page.setViewportSize({width:390,height:844});
  const login=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},
    data:{email:'service@example.test',password:'service-test-password'}});
  expect(login.ok()).toBeTruthy();
  const [ticket]=await (await page.request.get('/api/v2/tickets')).json();
  const path='/api/v2/tickets/'+ticket.id;
  const source=await (await page.request.get(path)).json();
  let batch=0,reads=0,delayed=true;
  await page.route('**'+path,route=>{
    reads++;
    const messages=Array.from({length:36+batch*3},(_,i)=>({...source.messages[0],id:'fake'+i,body:'Fixture '+i}));
    return route.fulfill({json:{...source,messages,version:100+batch,
      channel_sync:{delayed,last_sync:1767214800},stream_state:{version:100+batch,messages:String(batch)}}});
  });
  await page.addInitScript(()=>{
    window.EventSource=class extends EventTarget{
      constructor(){super();window.feed=this;queueMicrotask(()=>this.onopen())}
      close(){}
    };
  });
  await page.goto('/app/inbox?lang='+lang);
  const row=page.locator('[data-ticket="'+ticket.id+'"]');
  await expect(row).toBeVisible();
  const query=source.identity.name.slice(0,3);
  const search=page.locator('#service-search');
  await search.fill(query);
  await page.waitForResponse(r=>r.url().includes('/api/v2/tickets?'));
  await row.press('Enter');
  const draft=page.locator('#service-composer [name=body]');
  const status=page.locator('#stream-status');
  await expect(status).toContainText(ar?'تأخرت':'delayed');
  await expect(page.locator('.thread-status')).toContainText(ar?'آخر مزامنة':'Last sync');
  await draft.fill('مسودة 42');
  await page.evaluate(()=>document.fonts.ready);
  const box=await draft.boundingBox();
  const position=await row.boundingBox();
  await page.evaluate(()=>{
    const list=document.querySelector('.service-messages');
    list.scrollTop=120;
    const first=[...list.children].find(node=>node.getBoundingClientRect().bottom>list.getBoundingClientRect().top);
    window.anchor={first,top:first.getBoundingClientRect().top};
    window.announcements=0;
    new MutationObserver(()=>announcements++).observe(document.querySelector('#stream-status'),{childList:true});
    feed.onerror();
  });
  await expect(status).toHaveAttribute('data-online','false');
  await expect(draft).toBeFocused();
  await expect(status).toHaveAttribute('data-online','true');
  const before=reads,ms=[];
  for(batch=1;batch<=20;batch++){
    ms.push(await page.evaluate(i=>new Promise(resolve=>{
      const start=performance.now();
      const drawn=()=>{
        if(document.querySelector('[data-message="fake'+(35+3*i)+'"]'))requestAnimationFrame(()=>resolve(performance.now()-start));
        else requestAnimationFrame(drawn);
      };
      for(let j=0;j<6;j++)feed.dispatchEvent(new MessageEvent('update',{data:JSON.stringify({version:100+i,messages:String(i)})}));
      drawn();
    }),batch));
    if(batch===1)await expect(page.locator('.service-messages .message')).toHaveCount(39);
  }
  ms.sort((a,b)=>a-b);
  expect(reads-before).toBe(20);
  expect(await page.evaluate(()=>announcements)).toBe(2);
  const shift=await page.evaluate(()=>anchor.first.isConnected?Math.abs(anchor.first.getBoundingClientRect().top-anchor.top):Infinity);
  console.log({lang,shift,render_ms:[ms[9],ms[18],ms[19]],reads:reads-before});
  expect(shift).toBeLessThanOrEqual(2);
  expect(ms[18]).toBeLessThanOrEqual(1000);
  expect(await row.boundingBox()).toEqual(position);
  expect(await draft.boundingBox()).toEqual(box);
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue('مسودة 42');
  await expect(page.locator('#jump-latest')).toBeVisible();
  delayed=false;
  await page.locator('.thread-status button').press('Enter');
  await expect(status).toContainText(ar?'متصل':'connected');
  const details=page.locator('#thread-details');
  if(await details.getAttribute('aria-pressed')==='false')await details.press('Enter');
  await expect(page.locator('#customer-context')).toBeVisible();
  if(ar)await page.keyboard.press('Escape');
  else await details.press('Enter');
  if(await page.locator('#back-to-tickets').isVisible()){
    await page.locator('#back-to-tickets').press('Enter');
    await expect(search).toHaveValue(query);
    await row.press('Enter');
    await expect(draft).toHaveValue('مسودة 42');
  }
});
