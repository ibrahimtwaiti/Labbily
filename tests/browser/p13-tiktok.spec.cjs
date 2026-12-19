const {expect}=require('./fixture.cjs');
const {journey}=require('./p13-matrix.cjs');

journey('D04 D08','TikTok final reply and public separation',async({page,baseURL,lang,ar})=>{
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
  const {state}=await post('v2/zernio/start',{channel:'tiktok'});
  const {account}=await post('v2/zernio/complete',{state,decision:'allow'});
  const path='v2/zernio/social/'+account+'/';
  await post(path+'sample');
  await post(path+'sample');
  await post('__test__/drain-events');
  await page.goto('/app/channels?lang='+lang);
  await page.locator('[data-simulate=tiktok]').press('Enter');
  const drawer=page.locator('.v3-drawer[open]');
  const surface=key=>drawer.locator('[data-surface='+key+']').press('Enter');
  const card=drawer.getByRole('article',{name:/@demo/});
  await surface('dm');
  const target=await card.getByRole('link').getAttribute('href');
  await surface('public');
  await expect(card).toContainText('Public demo');
  await expect(card).not.toContainText('Private demo');
  for(const name of (ar?['إخفاء التعليق','إظهار التعليق']:['Hide comment','Unhide comment'])){
    await card.getByRole('button',{name,exact:true}).press('Enter');
    const modal=page.getByRole('alertdialog');
    await expect(modal).toContainText('@demo');
    await modal.locator('[value=ok]').press('Enter');
  }
  const preview=card.getByRole('button',{name:/Preview|معاينة|تأكيد|Confirm/});
  await card.getByRole('textbox').fill('Public');
  await preview.press('Enter');
  await expect(preview).toContainText(ar?'تأكيد':'Confirm');
  await card.getByRole('textbox').fill('Edited');
  await expect(preview).not.toContainText(ar?'تأكيد':'Confirm');
  const tid=new URL(target,baseURL).searchParams.get('ticket'),endpoint='/api/v2/tickets/'+tid;
  const queue=async()=>{
    const ticket=await (await page.request.get(endpoint)).json();
    const sent=await page.request.post(endpoint+'/messages',{headers:{...headers,'Idempotency-Key':crypto.randomUUID()},
      data:{version:ticket.version,body:'Other operator',direction:'out'}});
    expect(sent.ok()).toBeTruthy();
  };
  for(let i=0;i<9;i++)await queue();
  await page.goto(target);
  const form=page.locator('#service-composer'), field=form.locator('[name=body]'), send=form.locator('.composer-send');
  const meter=form.locator('[data-tiktok]');
  await expect(meter).toContainText('1/10');
  const height=await meter.evaluate(m=>m.offsetHeight);
  await field.fill('Private reply');
  await form.locator('[data-mode=note]').click();
  await expect(field).toHaveValue('');
  await field.fill('Secret');
  await form.locator('[data-mode=out]').click();
  await expect(field).toHaveValue('Private reply');
  const requests=[];
  page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith(endpoint+'/messages'))requests.push(r.postDataJSON().body)});
  if(ar)await page.route('**'+endpoint+'/messages',async route=>{await queue();await route.continue()},{times:1});
  await send.click();
  await expect(meter).toContainText('0/10');
  await expect(send).toBeDisabled();
  await expect(field).toHaveValue(ar?'Private reply':'');
  expect(await meter.evaluate(m=>m.offsetHeight)).toBe(height);
  expect(requests).toEqual(['Private reply']);
  await form.locator('[data-mode=note]').click();
  await expect(field).toHaveValue('Secret');
  await form.locator('[data-mode=out]').click();
  // Simulate server snapshots for a window closing while the operator writes and later reopening.
  await page.route('**'+endpoint,async route=>{
    // WebKit can reuse a closed loopback socket after waiting for expiry.
    // Only the read-only fixture can retry ECONNRESET. Never retry messages.
    expect(route.request().method()).toBe('GET');
    const response=await route.fetch({maxRetries:1});
    expect(response.ok()).toBeTruthy();
    const ticket=await response.json();
    ticket.social={...ticket.social,remaining:10,state:'eligible',deadline:Math.floor(Date.now()/1000)+4};
    await route.fulfill({response,json:ticket});
  });
  await page.reload();
  await expect(meter).toContainText('10/10');
  await field.fill('Retain me');
  await meter.evaluate(m=>{
    window.changes=0;
    new MutationObserver(()=>window.changes++).observe(m,{childList:true});
  });
  await expect(meter).toContainText(ar?'انتهت':'expired',{timeout:7000});
  await expect(send).toBeDisabled();
  expect(await page.evaluate(()=>window.changes)).toBe(1);
  await expect(field).toHaveValue('Retain me');
  await page.reload();
  await expect(send).toBeEnabled();
  expect(requests).toEqual(['Private reply']);
});
