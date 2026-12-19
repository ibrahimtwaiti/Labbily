const {test,expect}=require('./fixture.cjs');

// P10-R R6: the WhatsApp button builder is a settings page; the phone field is required, optional or off; the embed
// auto-opens once per visit after its delay and follows the page language. Same renderer in the preview and on the site.
const SHOP='https://shop.example.test';
async function signIn(page){
  await page.goto('/login?lang=en');
  await page.locator('[name=email]').fill('service@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app');
}
async function choose(page,label,option){
  await page.getByRole('combobox',{name:new RegExp('^'+label+':')}).click();
  await page.locator('.v3-pop').getByRole('option',{name:option,exact:true}).click();
}
const preview=page=>page.locator('.wa-stage [data-labbily-wa-widget]');

test('the builder page validates, saves the phone field and auto-open, and reopens with them',async({page})=>{
  await signIn(page);
  await page.goto('/app/settings?section=wa-widget&widget=new&lang=en');
  const form=page.locator('#wa-builder');
  await expect(page.getByRole('navigation',{name:'Builder sections'}).getByRole('button')).toHaveText(['Basics','Buttons','Appearance','Behaviour','Texts']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  // Client validation names the missing field; the server refuses a site that is not https.
  await form.getByRole('button',{name:'Create'}).click();
  await expect(form.locator('.error')).toHaveText('Enter an internal name for the button.');
  await expect(form.locator('[name=label]')).toBeFocused();
  const name='Builder page '+Date.now();
  await form.locator('[name=label]').fill(name);
  await form.locator('[name=origins]').fill('http://insecure.example');
  await form.locator('[data-b="0"][data-k=number]').fill('+966 50 000 0003');
  await form.getByRole('button',{name:'Create'}).click();
  await expect(form.locator('.error')).toBeVisible();
  await expect(page).toHaveURL(/widget=new/);
  await form.locator('[name=origins]').fill(SHOP);
  // Behaviour: the jump list brings the group into view; the phone field becomes optional and the preview follows.
  await page.getByRole('navigation',{name:'Builder sections'}).getByRole('button',{name:'Behaviour'}).click();
  await expect(page.locator('#wa-behaviour')).toBeInViewport();
  await choose(page,'Visitor number field','Optional');
  await form.locator('[data-path="behaviour.auto_open_seconds"]').fill('5');
  await page.locator('[data-preview-lang=en]').click();
  await page.locator('[data-preview-open]').click();
  await expect(preview(page).locator('label').first()).toContainText('(optional)');
  await expect(preview(page).locator('input[type=tel]')).not.toHaveAttribute('required','');
  // The preview stays in place while the form scrolls.
  const before=await page.locator('.wa-builder-preview').boundingBox();
  await page.getByRole('navigation',{name:'Builder sections'}).getByRole('button',{name:'Texts'}).click();
  const after=await page.locator('.wa-builder-preview').boundingBox();
  if ((page.viewportSize()?.width||0)>900) expect(Math.abs(after.y-before.y)).toBeLessThanOrEqual(before.height);
  await form.getByRole('button',{name:'Create'}).click();
  await expect(page.locator('.wa-widget-list')).toContainText(name);

  // Reopen from the list: the saved values come back. A fresh load of the edit URL shows the same page.
  await page.locator('.wa-widget-list .card').filter({hasText:name}).getByRole('link',{name:'Edit'}).click();
  await expect(page).toHaveURL(/widget=[0-9a-f]{8}/);
  await page.goto(page.url());
  await expect(page.locator('#wa-builder [name=label]')).toHaveValue(name);
  await expect(page.locator('[data-path="behaviour.phone"]')).toHaveValue('optional');
  await expect(page.locator('[data-path="behaviour.auto_open_seconds"]')).toHaveValue('5');
  await page.goto('/app/settings?section=wa-widget&widget=missing&lang=en');
  await expect(page.locator('#settings-panel')).toContainText('This button does not exist');
});

test('on the site: no phone field when it is off, auto-open once per visit, and the page language',async({page,context,baseURL})=>{
  await signIn(page);
  const config={buttons:[{id:'sales',label:{ar:'المبيعات',en:'Sales'},number:'+966500000004',icon:'whatsapp',message:{en:'Hi {{page_link}}',ar:'مرحبًا {{page_link}}'}}],
    behaviour:{language:'auto',languages:['ar','en'],auto_open_seconds:3,show_on_mobile:true,phone:'off'}};
  const me=await (await page.request.get('/api/me')).json();
  const made=await page.request.post('/api/v2/wa-widgets',{headers:{Origin:baseURL,'X-CSRF-Token':me.csrf},data:{label:'Auto open '+Date.now(),origins:[SHOP],config}});
  expect(made.status()).toBe(201);
  const key=(await made.json()).public_key;
  // The shop page declares UTF-8 as real sites do: under Playwright's routing, WebKit decodes the script with the page's
  // default charset even though the server sends text/javascript; charset=utf-8.
  await context.route(SHOP+'/**',async route=>{
    const url=new URL(route.request().url());
    if(url.pathname.startsWith('/page-'))return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="'+url.pathname.slice(6)+'"><meta charset="utf-8"><body><h1>Shop</h1><script src="'+SHOP+'/static/wa-widget.js" data-labbily-wa-widget="'+key+'" async></script></body></html>'});
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':SHOP,'access-control-allow-headers':'Content-Type','access-control-allow-methods':'GET, POST'}});
    const response=await route.fetch({url:baseURL+url.pathname+url.search,headers:{...route.request().headers(),origin:SHOP}});
    await route.fulfill({response});
  });
  const visit=async lang=>{
    const shop=await context.newPage();
    await shop.clock.install();
    const opened=[];
    await shop.exposeFunction('recordOpen',u=>opened.push(u));
    await shop.addInitScript(()=>{window.open=()=>{const tab={opener:1,close(){},location:{}};Object.defineProperty(tab.location,'href',{set:v=>window.recordOpen(v)});return tab}});
    await shop.goto(SHOP+'/page-'+lang);
    const live=shop.locator('[data-labbily-wa-widget]');
    await expect(live.locator('.launch')).toBeVisible();
    return {shop,live,opened};
  };
  const {shop,live,opened}=await visit('en');
  const panel=live.locator('.panel');
  await expect(panel).toBeHidden();
  await shop.clock.runFor(2500);
  await expect(panel).toBeHidden();                      // not before the delay
  await shop.clock.runFor(1000);
  await expect(panel).toBeVisible();
  await expect(live.locator('h2')).toHaveText('Chat with us on WhatsApp');
  await expect(live.locator('input')).toHaveCount(0);    // phone field off: no number, no consent box
  await live.locator('.primary').click();
  await expect.poll(()=>opened.length).toBe(1);
  expect(opened[0]).toMatch(/^https:\/\/wa\.me\/966500000004\?text=Hi%20https%3A%2F%2Fshop\.example\.test%2Fpage-en$/);
  // Same visit, next page: the window does not open by itself again.
  await shop.goto(SHOP+'/page-en');
  await expect(live.locator('.launch')).toBeVisible();
  await shop.clock.runFor(10000);
  await expect(live.locator('.panel')).toBeHidden();
  // A new visit to an Arabic page opens once again, in Arabic and right to left.
  const ar=await visit('ar');
  await ar.shop.clock.runFor(3500);
  await expect(ar.live.locator('.panel')).toBeVisible();
  await expect(ar.live.locator('h2')).toHaveText('تواصل معنا عبر واتساب');
  await expect(ar.live.locator('[dir=rtl]')).toHaveCount(1);
  // Analytics posts may still be in flight when the test ends; they must not reach a closed context.
  await context.unrouteAll({behavior:'ignoreErrors'});
});

test('Widget reordering and removal keep focus in the affected card',async({page})=>{
 await signIn(page);
 await page.goto('/app/settings?section=wa-widget&widget=new&lang=en');
 await page.locator('[data-add-button]').click();
 const last=page.locator('.wa-button-card').last();
 await last.locator('input').first().fill('الرياض');
 await last.locator('[data-dir="-1"]').click();
 const first=page.locator('.wa-button-card').first();
 await expect(first.locator('input').first()).toHaveValue('الرياض');
 await expect(first.locator('input').first()).toBeFocused();
 await first.locator('[data-remove-button]').click();
 await expect(first.locator('input').first()).toBeFocused();
});
