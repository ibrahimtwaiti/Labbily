const {test,expect}=require('./fixture.cjs');
// P10.7: the organization's timezone, not the browser's, decides how task times are shown and entered.
test.use({timezoneId:'America/New_York'});

test('organization timezone setting drives the tasks screen',async({page,baseURL})=>{
 expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
 const me=async()=>(await page.request.get('/api/me')).json();
 const put=async timezone=>{
  const {csrf}=await me(),{name}=await (await page.request.get('/api/v2/workspace/organization')).json();
  const r=await page.request.put('/api/v2/workspace/organization',{data:{name,timezone},headers:{'X-CSRF-Token':csrf,Origin:baseURL}});
  expect(r.status()).toBe(200);
 };
 await page.goto('/app/settings?section=organization&lang=en');
 const original=(await me()).timezone;
 try{
  const zone=page.locator('[name=timezone]');
  await expect(zone).toHaveValue(original);
  await zone.selectOption('Asia/Tokyo');
  await page.locator('#org-form [type=submit]').click();
  await expect(page.locator('.toast, [role=status]').filter({hasText:'Organization settings saved'}).first()).toBeVisible();
  expect((await me()).timezone).toBe('Asia/Tokyo');
  await page.goto('/app/tasks?lang=en');
  await expect(page.getByText(/Times in the organization's timezone: Japan/)).toBeVisible();
  // An unknown zone is refused and changes nothing.
  const {csrf}=await me();
  const bad=await page.request.put('/api/v2/workspace/organization',{data:{name:'Service',timezone:'Mars/Olympus'},headers:{'X-CSRF-Token':csrf,Origin:baseURL}});
  expect(bad.status()).toBe(422);
  expect((await me()).timezone).toBe('Asia/Tokyo');
 }finally{if((await me()).timezone!==original)await put(original);}
});
