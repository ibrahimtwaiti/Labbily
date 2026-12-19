const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

// P10.9 AU-01 / AI-01: a workflow or an agent is copied into a new draft from its card.
async function signIn(page,baseURL){
 const r=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}});
 expect(r.ok()).toBeTruthy();
 return (await (await page.request.get('/api/me')).json()).csrf;
}

test('en: duplicate a published graph workflow into a draft and open it',async({page,baseURL})=>{
 const csrf=await signIn(page,baseURL),name='Welcome '+Date.now();
 const graph={schema_version:2,nodes:[{id:'t',type:'manual_trigger',config:{},position:{x:40,y:80}},{id:'c',type:'close_conversation',config:{},position:{x:300,y:80}}],edges:[{source:'t',port:'out',target:'c'}]};
 const headers={Origin:baseURL,'X-CSRF-Token':csrf};
 const created=await (await page.request.post('/api/v2/workflows/graph',{headers,data:{name,graph}})).json();
 expect((await page.request.post(`/api/v2/workflows/${created.id}/graph/publish`,{headers,data:{revision:1}})).ok()).toBeTruthy();
 await page.goto('/app/workflows?lang=en');
 const cardOf=title=>page.locator('.flow-card').filter({has:page.getByRole('heading',{name:title,exact:true})});
 const card=cardOf(name);
 await expect(card.locator('.flow-pill')).toHaveText('Active');
 await card.getByRole('button',{name:'Duplicate '+name}).click();
 const dialog=page.locator('dialog[open]');
 await expect(dialog.locator('[name=name]')).toHaveValue(name+' (copy)');
 await expect(dialog.locator('[name=name]')).toBeFocused();
 // Scan the dialog at rest: its entrance fades the title in.
 await dialog.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
 expect((await new AxeBuilder({page}).include('dialog[open]').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
 await dialog.getByRole('button',{name:'Create copy'}).click();
 await expect(page.locator('[name=graph-name]')).toHaveValue(name+' (copy)');
 await expect(page.locator('.graph-node')).toHaveCount(2);
 await expect(dialog).toHaveCount(0);
 await page.goto('/app/workflows?lang=en');
 await expect(cardOf(name+' (copy)').locator('.flow-pill')).toHaveText('Draft');
 await expect(card.locator('.flow-pill')).toHaveText('Active');
});

test('ar: duplicate an agent from its tile at phone width',async({page,baseURL})=>{
 await page.setViewportSize({width:390,height:844});
 const csrf=await signIn(page,baseURL),name='استقبال '+Date.now();
 const r=await page.request.post('/api/v2/agents',{headers:{Origin:baseURL,'X-CSRF-Token':csrf},data:{name,sources:[{title:'ساعات العمل',answer:'من التاسعة إلى الخامسة'}]}});
 expect(r.status()).toBe(201);
 await page.goto('/app/agents?lang=ar');
 const tile=page.locator('.agent-tile').filter({has:page.getByRole('heading',{name,exact:true})});
 await expect(tile.getByRole('button',{name:'إنشاء نسخة من '+name})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
 await tile.getByRole('button',{name:'إنشاء نسخة من '+name}).click();
 const dialog=page.locator('dialog[open]');
 await expect(dialog.locator('[name=name]')).toHaveValue('نسخة من '+name);
 await dialog.locator('[name=name]').fill('مبيعات '+name);
 await dialog.getByRole('button',{name:'إنشاء النسخة'}).click();
 await expect(page.locator('.agent-board h2')).toHaveText('مبيعات '+name);
 await page.goto('/app/agents?lang=ar');
 await expect(page.locator('.agent-tile').filter({hasText:'مبيعات '+name})).toContainText('لم يُنشر بعد');
});
