const {test,expect}=require('./fixture.cjs');

// UX reset rollout R02: every settings destination uses the approved shell (icon rail + contextual settings menu, no
// horizontal section tabs) with the General page's geometry. Form pages are centred at 720px in the content width,
// lists of settings at up to 1040px; catalogs, builders, reports and the library use the content width.
// This list is the route coverage matrix (destination, layout); it mirrors settingsGroups in workspace-settings.js.
const ROUTES=[
  ['/app/settings','home','list'],
  ['/app/settings?section=organization','organization','form'],['/app/settings?section=members','members','wide'],
  ['/app/settings?section=teams','teams','list'],['/app/settings?section=access','access','list'],
  ['/app/settings?section=hours','hours','form'],['/app/privacy','privacy','list'],['/app/audit','audit','wide'],
  ['/app/settings?section=stages','stages','list'],['/app/settings?section=fields','fields','list'],
  ['/app/settings?section=tags','tags','list'],['/app/settings?section=lead-forms','lead-forms','list'],
  ['/app/settings?section=replies','replies','list'],['/app/settings?section=notifications','notifications','form'],
  ['/app/settings?section=templates','templates','wide'],['/app/settings?section=library','library','wide'],
  ['/app/settings?section=wa-widget','wa-widget','wide'],['/app/billing','billing','list'],
  ['/app/settings?section=costs','costs','list'],['/app/settings?section=ai-costs','ai-costs','list'],
  ['/app/channels','channels','wide'],['/app/settings?section=api-keys','api-keys','list'],
  ['/app/settings?section=webhooks','webhooks','list'],['/app/settings?section=webchat','webchat','list'],
  ['/app/metadata','metadata','wide']];

async function signIn(page,email='controls@example.test'){
  await page.goto('/login?lang=en');
  await page.locator('[name=email]').fill(email);
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app**');
}
const settled=page=>page.waitForFunction(()=>document.querySelector('#settings-panel')?.childElementCount&&!document.querySelector('[aria-busy]'));
const geometry=page=>page.evaluate(()=>{
  const r=s=>{const el=document.querySelector(s);if(!el||!el.getClientRects().length)return null;const b=el.getBoundingClientRect();return {x:b.x,w:b.width,right:b.right}};
  const content=document.querySelector('.cx-content'),cs=getComputedStyle(content),c=content.getBoundingClientRect();
  return {overflow:document.documentElement.scrollWidth-innerWidth,rail:r('.ws-rail'),side:r('.cx-side'),panel:r('#settings-panel'),
    inner:{x:c.x+parseFloat(cs.paddingLeft),right:c.right-parseFloat(cs.paddingRight)},
    layout:document.querySelector('.cx-shell')?.dataset.layout,section:document.querySelector('.cx-shell')?.dataset.section,
    tabs:document.querySelectorAll('#settings-navigation,.settings-tabs,.settings-crumbs').length,
    current:document.querySelector('.cx-nav [aria-current=page]')?.getAttribute('href')||'',
    pilot:document.querySelector('.app-layout').hasAttribute('data-pilot'),alert:[...document.querySelectorAll('#main [role=alert]')].filter(a=>a.textContent.trim()&&a.getClientRects().length).map(a=>a.textContent.trim().slice(0,80))};
});

test('R02: every settings destination is in the settings menu with its layout, no tabs, no overflow (1440)',async({page})=>{
  test.setTimeout(180000);
  await page.setViewportSize({width:1440,height:900});
  await signIn(page);
  const matrix=[];
  for (const [url,key,layout] of ROUTES) {
    await page.goto(url+(url.includes('?')?'&':'?')+'lang=en');
    await settled(page);
    const g=await geometry(page);
    matrix.push([key,g.layout,g.panel&&Math.round(g.panel.w)]);
    expect.soft(g.pilot,key).toBe(true);
    expect.soft(g.section,key).toBe(key);
    expect.soft(g.layout,key).toBe(layout);
    expect.soft(g.tabs,key).toBe(0);
    expect.soft(g.alert,key).toEqual([]);
    expect.soft(g.overflow,key).toBeLessThanOrEqual(1);
    expect.soft(g.rail.w,key).toBe(44);   // R12.1: rail 44, menu 184-192
    expect.soft(g.side&&g.side.w,key).toBeGreaterThanOrEqual(184);expect.soft(g.side&&g.side.w,key).toBeLessThanOrEqual(192);
    expect.soft(g.side&&g.side.w,key).toBeLessThanOrEqual(216);
    if (key!=='home') expect.soft(g.current,key).toContain(key==='privacy'||key==='audit'||key==='billing'||key==='channels'||key==='metadata'?'/app/'+key:'section='+key);
    const left=g.panel.x-g.inner.x,right=g.inner.right-g.panel.right;
    if (layout==='wide') expect.soft(g.panel.w,key).toBeGreaterThanOrEqual(g.inner.right-g.inner.x-2);
    else {
      expect.soft(g.panel.w,key).toBeLessThanOrEqual(layout==='form'?760:1040);
      expect.soft(Math.abs(left-right),key+' centred').toBeLessThanOrEqual(16);
    }
  }
  test.info().annotations.push({type:'route matrix',description:JSON.stringify(matrix)});
});

for (const lang of ['ar','en']) for (const width of [390,768,1440,1920]) test(`R02: form and list pages centre in the content width at ${width}px (${lang})`,async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width,height:900});
  await signIn(page);
  for (const [section,max] of [['hours',760],['notifications',760],['tags',1040],['api-keys',1040]]) {
    await page.goto('/app/settings?section='+section+'&lang='+lang);
    await settled(page);
    const g=await geometry(page);
    expect(g.overflow,section).toBeLessThanOrEqual(1);
    expect(g.panel.w,section).toBeLessThanOrEqual(max);
    const left=g.panel.x-g.inner.x,right=g.inner.right-g.panel.right;
    expect(Math.abs(left-right),section).toBeLessThanOrEqual(16);
    if (width<=760) {
      // Phones: one column, the menu opens over the page from its button.
      expect(g.side).toBeNull();
      const cols=await page.evaluate(()=>{const f=document.querySelector('#settings-panel .agent-form');return f?getComputedStyle(f).gridTemplateColumns.split(' ').length:1});
      expect(cols,section).toBe(1);
    }
  }
  if (width<1024) {
    await page.locator('[data-cx-open]').click();
    await expect(page.locator('#settings-sidebar')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-cx-open]')).toBeFocused();
  }
});

test('R02: a settings form keeps unsaved edits behind a confirmation and saves through the same flow',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page);
  await page.goto('/app/settings?section=hours&lang=en');
  await settled(page);
  const form=page.locator('#settings-panel form');
  await expect(form).toHaveCSS('border-radius','12px');
  // R12 D: the shared control height, 34 px with a mouse and the 44 px touch target on a coarse pointer.
  const control=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--control-default').trim());
  expect(control).toBe(await page.evaluate(()=>matchMedia('(pointer: coarse)').matches)?'44px':'32px');
  await expect(form.locator('button[type=submit]')).toHaveCSS('min-height',control);
  await form.locator('input[type=checkbox]').first().click();
  await page.locator('#settings-sidebar a[href*="section=teams"]').click();
  await expect(page.getByRole('alertdialog',{name:'You have unsaved changes'})).toBeVisible();
  await page.getByRole('button',{name:'Stay on this page'}).click();
  await expect(page).toHaveURL(/section=hours/);
});

test('R02: a role without workspace settings (provider console) keeps its audit page without the settings menu',async({page})=>{
  await page.goto('/provider/audit?lang=en');
  await page.locator('[name=email]').fill('ui@example.test');
  await page.locator('[name=password]').fill('ui-only-long-password');
  await page.locator('#login-form [type=submit]').click();
  await expect(page.locator('.app-main:not([aria-busy])')).toBeVisible();
  await expect(page.locator('#main [role=alert]')).toHaveCount(0);
  await expect(page.locator('#settings-sidebar')).toHaveCount(0);
});

// U6: the dialog and toast layers sit outside #app; they use the approved tokens and Tajawal/Inter like the shell.
test('dialog and toast layers use the approved tokens and fonts',async({page})=>{
  await signIn(page);
  for(const lang of ['ar','en']){
    await page.goto(`/app/settings?section=tags&lang=${lang}`);await settled(page);
    const f=await page.evaluate(()=>['#dialog','#toast','.cx-title h1'].map(s=>{const c=getComputedStyle(document.querySelector(s));
      return [c.fontFamily.split(',')[0].replace(/"/g,'').trim(),c.getPropertyValue('--action').trim().toLowerCase()]}));
    expect(f[0]).toEqual(f[2]);expect(f[1]).toEqual(f[2]);
    expect(f[2][0]).toBe(lang==='ar'?'Tajawal':'Inter');
  }
});

// U2: the lead-form wizard is a form page (R12: 620-680px, centred, stepper visible); the forms list keeps the list width.
test('lead form wizard is a centred form page and the list is not',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page);
  await page.goto('/app/settings?section=lead-forms');await settled(page);
  const id=await page.evaluate(async()=>{const r=await fetch('/api/v2/lead-forms',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrf},body:JSON.stringify({name:'Parity '+Math.random()})});return (await r.json()).id});
  await page.goto('/app/settings?section=lead-forms&form='+id+'&step=1');await settled(page);
  await expect(page.locator('.lf-stepper')).toBeVisible();
  let g=await geometry(page);
  expect(g.layout).toBe('form');
  expect(g.panel.w).toBeGreaterThanOrEqual(620);expect(g.panel.w).toBeLessThanOrEqual(680);   // R12 D form stack
  expect(Math.abs((g.panel.x-g.inner.x)-(g.inner.right-g.panel.right))).toBeLessThanOrEqual(16);
  await page.locator('.lf-back a').click();await expect(page.locator('.lf-toolbar')).toBeVisible();
  g=await geometry(page);expect(g.layout).toBe('list');expect(g.panel.w).toBeGreaterThan(760);
});

// U4: the WhatsApp button builder uses the content width with a 320-380px sticky preview beside the settings column.
test('widget builder: settings column and a sticky 320-380px preview',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page);
  await page.goto('/app/settings?section=wa-widget&widget=new');await settled(page);
  await expect(page.locator('.wa-builder-preview')).toBeVisible();
  const g=await page.evaluate(()=>{const p=document.querySelector('.wa-builder-preview'),b=p.getBoundingClientRect(),f=document.querySelector('#wa-builder').getBoundingClientRect();
    return {w:b.width,pos:getComputedStyle(p).position,form:f.width,layout:document.querySelector('.cx-shell').dataset.layout}});
  expect(g.layout).toBe('wide');expect(g.pos).toBe('sticky');
  expect(g.w).toBeGreaterThanOrEqual(320);expect(g.w).toBeLessThanOrEqual(380);expect(g.form).toBeGreaterThan(g.w);
});
