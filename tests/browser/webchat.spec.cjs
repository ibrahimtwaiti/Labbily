const {test,expect}=require('./fixture.cjs');
// CH-08: an admin creates a website chat widget, a visitor on an allowed https site writes, and the team reply reaches the visitor.
// The customer site and the Labbily host are both served through Playwright routing so no real network is used.
const SITE='https://shop.labbily-fixture.test',HOST='https://app.labbily-fixture.test';
for(const lang of ['en','ar'])test('website chat widget round trip in '+lang,async({page,context,baseURL})=>{
 await page.goto('/app/settings?section=webchat&lang='+lang);
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('#login-form button[type=submit]').click();
 await page.locator('#new-webchat').click();
 const label='Shop '+lang+' '+test.info().project.name;
 await page.locator('dialog [name=label]').fill(label);
 await page.locator('dialog [name=origins]').fill(SITE);
 await page.locator('dialog [name=greeting]').fill(lang==='en'?'Hello! How can we help?':'أهلًا! كيف نساعدك؟');
 await page.locator('dialog button[type=submit]').click();
 const card=page.locator('.card',{hasText:label});
 await expect(card).toBeVisible();
 const snippet=await card.locator('[data-snippet]').inputValue();
 const key=snippet.match(/data-labbily-widget="([^"]+)"/)[1];
 expect(snippet).toContain('/static/webchat.js');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();

 const visitor=await context.browser().newPage();
 await visitor.route(SITE+'/**',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="${lang}"><body><h1>Shop</h1><script src="${HOST}/static/webchat.js" data-labbily-widget="${key}" async></script></body></html>`}));
 await visitor.route(HOST+'/**',async route=>{const url=new URL(route.request().url());route.fulfill({response:await route.fetch({url:baseURL+url.pathname+url.search})})});
 await visitor.goto(SITE+'/');
 const widget=visitor.locator('[data-labbily-webchat]');
 const launch=widget.locator('.launch');
 await expect(launch).toBeVisible();
 await launch.click();
 await expect(widget.locator('.panel')).toBeVisible();
 await expect(widget.locator('[dir]').first()).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
 await expect(widget.locator('textarea')).toBeFocused();
 const question='Delivery to Jeddah? '+lang;
 await widget.locator('textarea').fill(question);
 await widget.locator('textarea').press('Enter');
 await expect(widget.locator('.msg.visitor')).toHaveText(/Delivery to Jeddah/);

 const call=(url,method='POST',data={})=>page.evaluate(async([url,method,data])=>{const csrf=(await (await fetch('/api/me')).json()).csrf;const r=await fetch(url,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':csrf,'Idempotency-Key':'webchat-browser-'+Math.random().toString(36).slice(2,12)},body:method==='GET'?undefined:JSON.stringify(data)});return [r.status,await r.json()]},[url,method,data]);
 expect((await call('/api/__test__/drain-events'))[0]).toBe(200);
 const tickets=(await page.evaluate(async()=>(await fetch('/api/v2/tickets')).json()));
 const ticket=tickets.find(t=>t.channel==='webchat'&&t.last_message===question)||tickets.find(t=>t.channel==='webchat');
 expect(ticket).toBeTruthy();
 const detail=await page.evaluate(async id=>(await fetch('/api/v2/tickets/'+id)).json(),ticket.id);
 const sent=await call('/api/v2/tickets/'+ticket.id+'/messages','POST',{direction:'out',body:'Yes, two days.',version:detail.version});
 expect(sent[0]).toBe(201);
 await expect(widget.locator('.msg.team',{hasText:'Yes, two days.'})).toBeVisible({timeout:12000});
 await expect(widget.locator('.msg.visitor')).toHaveCount(1);
 await visitor.keyboard.press('Escape');
 await expect(widget.locator('.panel')).toBeHidden();
 await expect(launch).toBeFocused();
 await visitor.close();
});
