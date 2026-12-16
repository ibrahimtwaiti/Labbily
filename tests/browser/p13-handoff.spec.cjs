const {test,expect}=require('./fixture.cjs');

for(const lang of ["ar","en"])test("Local assistant handoff "+lang,async({page,baseURL})=>{
  const login=async(email,password)=>{
    const result=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email,password}});
    expect(result.ok()).toBeTruthy();
    const csrf=(await (await page.request.get('/api/me')).json()).csrf;
    return {Origin:baseURL,'X-CSRF-Token':csrf};
  };
  const provider=await login('ui@example.test','ui-only-long-password');
  const flag=await page.request.put('/api/admin/workspaces/ui-service/zernio',{headers:provider,data:{enabled:true}});
  expect(flag.ok()).toBeTruthy();
  await page.context().clearCookies();
  const headers=await login('meta@example.test','service-test-password');
  const post=async(path,data={})=>{
    const result=await page.request.post('/api/'+path,{headers,data});
    expect(result.ok()).toBeTruthy();
    return result.json();
  };
  const {state}=await post('v2/zernio/start',{channel:'messenger'});
  const {account}=await post('v2/zernio/complete',{state,decision:'allow'});
  await post('v2/zernio/social/'+account+'/sample');
  await post('__test__/drain-events');
  const tickets=await (await page.request.get('/api/v2/tickets?channel=messenger')).json();
  const item=tickets.find(t=>t.name==='@demo');
  await post('v2/identities/'+item.identity_id+'/consents',{purpose:'conversation_automation',source:'fixture'});
  const detail=async()=> (await page.request.get('/api/v2/tickets/'+item.id)).json();
  const snapshot=await detail();
  const ar=lang==='ar';
  await page.emulateMedia({reducedMotion:ar?'reduce':'no-preference'});
  if(ar)await page.setViewportSize({width:390,height:844});
  let finish,started;
  const held=new Promise(resolve=>finish=resolve);
  const requested=new Promise(resolve=>started=resolve);
  let count=0,sends=0;
  page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/messages'))sends++});
  await page.route('**/tickets/'+item.id+'/copilot',async route=>{
    if(route.request().method()==='GET')return route.fulfill({json:[{id:'demo',name:'FAQ'}]});
    count++;
    if(count===3){started();await held}
    return route.fulfill({json:{revision:snapshot.version,answer:count===3?'Stale answer':'FAQ draft',sent:false}});
  });
  await page.goto('/app/inbox?lang='+lang+'&ticket='+item.id);
  const body=page.locator('#service-composer [name=body]');
  const panel=page.locator('.copilot');
  async function preview(){
    await panel.locator('summary').press('Enter');
    await panel.locator('#generate-copy').press('Enter');
  }
  await body.fill('Member draft');
  await preview();
  await expect(panel.locator('output')).toContainText(ar?'غير مرسل':'Unsent');
  await panel.getByRole('button',{name:ar?'تجاهل الاقتراح':'Discard suggestion'}).press('Enter');
  await expect(body).toHaveValue('Member draft');
  await preview();
  await panel.getByRole('button',{name:ar?'استخدام في المسودة':'Use in draft'}).press('Enter');
  await expect(body).toHaveValue('FAQ draft');
  await body.fill('Edited safely');
  await preview();
  await requested;
  await post('v2/inbox-actions',{action:'take',tickets:[{id:item.id,version:snapshot.version}]});
  await body.focus();
  finish();
  await expect(panel.locator('output')).toContainText(ar?'تغيّرت':'changed');
  await expect(page.locator('#ticket-automation')).toHaveText(ar?'موظف مسؤول':'Staff in control',{timeout:10000});
  await expect(body).toBeFocused();
  await expect(body).toHaveValue('Edited safely');
  expect((await detail()).assignee_id).toBe('ui-meta');
  expect(sends).toBe(0);
  expect(count).toBe(3);
});
