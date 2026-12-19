const {test,expect}=require('./fixture.cjs');

test('sandbox reply and internal note never share a draft',async({page,baseURL})=>{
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
  const {state}=await post('v2/zernio/start',{channel:'whatsapp'});
  const {account}=await post('v2/zernio/complete',{state,decision:'allow'});
  const sandbox='v2/zernio/sandbox/'+account;
  await post(sandbox,{consent:true});
  await post(sandbox+'/simulate-reply');
  await post('__test__/drain-events');
  const rows=await (await page.request.get('/api/v2/tickets')).json();
  const ticket=rows.find(r=>r.name==='Sandbox • 0123');
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  const form=page.locator('#service-composer'), body=form.locator('[name=body]');
  await expect(form).toContainText('WhatsApp sandbox');
  await expect(form).toContainText('0123');
  await expect(form.locator('#attach-file')).toBeHidden();
  await body.fill('Public-safe response');
  await form.locator('[data-mode=note]').click();
  await expect(body).toHaveValue('');
  await body.fill('Confidential team note');
  await form.locator('[data-mode=out]').click();
  await expect(body).toHaveValue('Public-safe response');
  const data=[];
  page.on('request',req=>{if(req.method()==='POST'&&req.url().endsWith('/messages'))data.push(req.postDataJSON())});
  await form.locator('.composer-send').evaluate(el=>{el.click();el.click()});
  await expect(page.locator('.message-state[data-state=queued]')).toHaveCount(1);
  expect(data).toHaveLength(1);
  expect(data[0].body).toBe('Public-safe response');
  await form.locator('[data-mode=note]').click();
  await expect(body).toHaveValue('Confidential team note');
});
