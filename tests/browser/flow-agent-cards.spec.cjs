const {test,expect}=require('./fixture.cjs');

// P10-R R7: workflow and agent cards. Titles wrap to two lines before they are clipped, the status chip stays compact
// beside the title, "Open" is the primary action and "Duplicate" the secondary one, at every width and in both languages.
const LONG='Follow up every new enquiry from the spring catalogue campaign with a reminder and a sales handover before the weekend';
async function seed(page,baseURL){
  const r=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}});
  expect(r.ok()).toBeTruthy();
  const headers={Origin:baseURL,'X-CSRF-Token':(await (await page.request.get('/api/me')).json()).csrf};
  const stamp=Date.now(),names={long:LONG+' '+stamp,live:'Live '+stamp,agent:LONG.replace('Follow up','Answer')+' '+stamp};
  const graph={schema_version:2,nodes:[{id:'t',type:'manual_trigger',config:{},position:{x:40,y:80}},{id:'c',type:'close_conversation',config:{},position:{x:300,y:80}}],edges:[{source:'t',port:'out',target:'c'}]};
  for (const name of [names.long,names.live]) {
    const made=await (await page.request.post('/api/v2/workflows/graph',{headers,data:{name,graph}})).json();
    if (name===names.live) expect((await page.request.post(`/api/v2/workflows/${made.id}/graph/publish`,{headers,data:{revision:1}})).ok()).toBeTruthy();
  }
  expect((await page.request.post('/api/v2/agents',{headers,data:{name:names.agent,sources:[{title:'Hours',answer:'Nine to five'}]}})).ok()).toBeTruthy();
  return names;
}
// Lines of a clamped title, the chip beside it without overlap, nothing wider than its card, Open after Duplicate.
const measure=(card,title)=>card.evaluate((el,sel)=>{
  const h=el.querySelector(sel),chip=el.querySelector('.flow-pill'),box=r=>r.getBoundingClientRect();
  const line=parseFloat(getComputedStyle(h).lineHeight),a=box(h),b=box(chip);
  const buttons=[...el.querySelectorAll('button')];
  return {lines:Math.round(a.height/line),clipped:h.scrollHeight>h.clientHeight+1,overlap:!(a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1),
    wide:[...el.querySelectorAll('*')].some(n=>box(n).right>box(el).right+1||box(n).left<box(el).left-1),
    primaryLast:buttons.at(-1).classList.contains('light')===false&&buttons.slice(0,-1).every(b=>b.classList.contains('light'))};
},title);

for (const lang of ['en','ar']) for (const width of [390,820,1440]) test(`cards at ${width}px in ${lang}`,async({page,baseURL})=>{
  await page.setViewportSize({width,height:900});
  const names=await seed(page,baseURL);
  await page.goto('/app/workflows?lang='+lang);
  const long=page.locator('.flow-card').filter({has:page.getByRole('heading',{name:names.long})});
  await expect(long).toBeVisible();
  expect(await measure(long,'h2')).toEqual({lines:2,clipped:true,overlap:false,wide:false,primaryLast:true});
  await expect(long.locator('h2')).toHaveAttribute('title',names.long);    // the full name stays available
  const live=page.locator('.flow-card').filter({has:page.getByRole('heading',{name:names.live,exact:true})});
  expect((await measure(live,'h2')).lines).toBe(1);
  await expect(live.locator('.flow-pill')).toHaveAttribute('data-active','1');
  await expect(live.locator('dd')).toHaveText('1');                        // revision
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);

  await page.goto('/app/agents?lang='+lang);
  const agent=page.locator('.agent-tile').filter({has:page.getByRole('heading',{name:names.agent})});
  await expect(agent).toBeVisible();
  expect(await measure(agent,'h3')).toEqual({lines:2,clipped:true,overlap:false,wide:false,primaryLast:true});
});

test('filter by status, open the editor and duplicate from the card',async({page,baseURL})=>{
  const names=await seed(page,baseURL);
  await page.goto('/app/workflows?lang=en');
  await page.getByRole('group',{name:'Status'}).getByRole('button',{name:'Active'}).click();
  await expect(page.locator('.flow-card').filter({hasText:names.long})).toHaveCount(0);
  const live=page.locator('.flow-card').filter({has:page.getByRole('heading',{name:names.live,exact:true})});
  await expect(live).toBeVisible();
  await live.getByRole('button',{name:'Duplicate '+names.live}).click();
  await expect(page.locator('dialog[open] [name=name]')).toHaveValue(names.live+' (copy)');
  await page.keyboard.press('Escape');
  await live.getByRole('button',{name:'Open editor'}).click();
  await expect(page.locator('.graph-workflow')).toBeVisible();
});
