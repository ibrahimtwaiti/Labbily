const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

const SHOP='https://shop.example.test';
async function signIn(page,lang){
 await page.goto('/app/settings?section=wa-widget&lang='+lang);
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('button[type=submit]').click();
 await page.waitForURL(url=>url.pathname==='/app/settings');
}
const launcher=page=>page.locator('.wa-stage [data-labbily-wa-widget]').locator('.launch');

test('P9-R7/P10-R R6: build a WhatsApp button on its own page with a live preview, then a visitor leaves a number and is sent to WhatsApp',async({page,baseURL,context})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await signIn(page,'ar');
 await page.locator('#new-wa-widget').click();
 // The builder is a page in Settings, not a drawer: its URL can be reloaded and shared.
 await expect(page).toHaveURL(/section=wa-widget.*widget=new/);
 const drawer=page.locator('#wa-builder');
 await expect(drawer).toBeVisible();
 await expect(page.locator('.wa-jump button')).toHaveCount(5);
 // The preview is the real embed code in preview mode, rendered inside the builder.
 await expect(launcher(page)).toBeVisible();
 await drawer.locator('[name=label]').fill('Shop');
 await drawer.locator('[name=origins]').fill(SHOP);
 await drawer.locator('[data-b="0"][data-k=number]').fill('+966 50 000 0001');
 await drawer.locator('[data-add-button]').click();
 await drawer.locator('[data-b="1"][data-k="label.ar"]').fill('الدعم');
 await drawer.locator('[data-b="1"][data-k="label.en"]').fill('Support');
 await drawer.locator('[data-b="1"][data-k=number]').fill('+966500000002');
 await drawer.locator('[data-path="texts.ar.title"]').fill('مرحبًا بك في المتجر');
 const shadow=page.locator('.wa-stage [data-labbily-wa-widget]');
 // Each edit re-renders the preview after a short debounce; the new title shows that the last render has landed.
 await expect(shadow.locator('h2')).toHaveText('مرحبًا بك في المتجر');
 await drawer.locator('[data-preview-open]').click();
 // Scan the panel at rest, not while its entrance animation is still fading it in.
 await shadow.evaluate(h=>Promise.all(h.shadowRoot.getAnimations().map(a=>a.finished)));
 // WCAG 2.2 AA on the builder and the widget it previews (axe reaches into open shadow roots).
 const axe=await new AxeBuilder({page}).include('.wa-page').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
 expect(axe.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')).join(', '))).toEqual([]);
 await expect(shadow.locator('.choice')).toHaveCount(2);
 await shadow.locator('.choice').nth(1).click();
 await expect(shadow.locator('.note')).toBeVisible();          // preview says nothing is sent
 await shadow.locator('input[type=tel]').fill('0500');
 await shadow.locator('.primary').click();
 await expect(shadow.locator('.error')).toContainText('رمز الدولة');
 // English preview follows the language switch.
 await drawer.locator('[data-preview-lang=en]').click();
 await expect(launcher(page)).toHaveAttribute('aria-label','Open WhatsApp window');
 await drawer.locator('[data-device=mobile]').click();
 await expect(page.locator('.wa-stage.mobile')).toBeVisible();
 await drawer.locator('button[type=submit]').click();
 await expect(drawer).toBeHidden();
 await expect(page).toHaveURL(url=>!url.searchParams.has('widget'));
 const snippet=await page.locator('[data-snippet]').inputValue();
 expect(snippet).toContain('data-labbily-wa-widget="lbwa_');
 const key=/data-labbily-wa-widget="([^"]+)"/.exec(snippet)[1];

 // A customer's site: the page, the script and the API are served under the shop's https origin and forwarded.
 await context.route(SHOP+'/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname==='/product')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><body><h1>Shoes</h1><script src="'+SHOP+'/static/wa-widget.js" data-labbily-wa-widget="'+key+'" async></script></body></html>'});
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':SHOP,'access-control-allow-headers':'Content-Type','access-control-allow-methods':'GET, POST'}});
  const response=await route.fetch({url:baseURL+url.pathname+url.search,headers:{...route.request().headers(),origin:SHOP}});
  await route.fulfill({response});
 });
 const shop=await context.newPage();
 const opened=[];
 await shop.exposeFunction('recordOpen',u=>opened.push(u));
 await shop.addInitScript(()=>{window.open=()=>{const tab={opener:1,close(){},location:{}};Object.defineProperty(tab.location,'href',{set:v=>window.recordOpen(v)});return tab}});
 await shop.goto(SHOP+'/product?color=red&token=secret');
 const live=shop.locator('[data-labbily-wa-widget]');
 await live.locator('.launch').click();
 await live.locator('.choice').first().click();
 await live.locator('input[type=tel]').fill('+44 7700 900123');
 await live.locator('.primary').click();
 await expect(live.locator('.error')).toContainText('Agree');
 await live.locator('input[type=checkbox]').check();
 await live.locator('.primary').click();
 await expect.poll(()=>opened.length).toBe(1);
 expect(opened[0]).toMatch(/^https:\/\/wa\.me\/966500000001\?text=/);
 expect(decodeURIComponent(opened[0])).toContain(SHOP+'/product?color=red');
 expect(opened[0]).not.toContain('secret');

 // Analytics count the visit; the contact is in the CRM.
 await page.reload();
 await expect(page.locator('.wa-widget-stats').first()).toContainText('1');
 await page.locator('[data-wa-stats]').first().click();
 await expect(page.locator('.wa-leads li')).toHaveCount(1);
 await expect(page.locator('.wa-leads li')).toContainText('+447700900123');
 expect(errors).toEqual([]);
});
