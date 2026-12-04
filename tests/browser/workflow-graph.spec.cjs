const {test,expect}=require('./fixture.cjs');

test('P4a: a graph workflow lists its runs, shows steps and cancels an active run',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/app/workflows?lang=en');
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('button[type=submit]').click();
 await page.waitForURL(url=>url.pathname==='/app/workflows');
 const csrf=(await (await page.request.get('/api/me')).json()).csrf;
 const headers={'X-CSRF-Token':csrf,Origin:new URL(page.url()).origin};
 const graph={schema_version:2,nodes:[{id:'t',type:'manual_trigger',config:{}},{id:'send',type:'send_message',config:{text:'Hello'}}],edges:[{source:'t',target:'send'}]};
 const created=await (await page.request.post('/api/v2/workflows/graph',{data:{name:'Graph runs',graph},headers})).json();
 expect((await page.request.post('/api/v2/workflows/'+created.id+'/graph/publish',{data:{revision:1},headers})).ok()).toBeTruthy();
 // The browser fixture runs no background worker, so the run stays queued at its trigger step.
 expect((await page.request.post('/api/v2/workflows/'+created.id+'/graph/run',{data:{},headers:{...headers,'Idempotency-Key':'browser-graph-run-0001'}})).ok()).toBeTruthy();
 await page.reload();
 await page.locator('tr',{hasText:'Graph runs'}).locator('[data-flow]').click();
 await expect(page.locator('.graph-workflow h1')).toHaveText('Graph runs');
 await expect(page.locator('#graph-runs tbody tr')).toHaveCount(1);
 await expect(page.locator('#graph-runs tbody tr').first()).toContainText('Queued');
 await page.locator('#graph-runs [data-run]').first().click();
 await expect(page.locator('#graph-run-detail tbody tr')).toHaveCount(1);
 await expect(page.locator('#graph-run-detail')).toContainText('Ready');
 page.once('dialog',d=>d.accept());
 await page.locator('#cancel-run').click();
 await expect(page.locator('#graph-runs tbody tr').first()).toContainText('Cancelled');
 await page.locator('#flow-back').click();
 await expect(page.locator('#flow-list')).toBeVisible();
 expect(errors).toEqual([]);
});
