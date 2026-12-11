const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

// UX reset pilot (docs/blueprint/v1.0/P10-R/UX-RESET): Settings > Organization > General and the template library
// use a 48px icon rail (R12 D) beside a contextual settings menu. These tests prove geometry and behaviour, not taste.
async function signIn(page,baseURL,{templates=false}={}){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  if(templates){
    const csrf=(await (await page.request.get('/api/me')).json()).csrf;
    expect((await page.request.post('/api/__test__/template-fixture',{headers:{Origin:baseURL,'X-CSRF-Token':csrf},data:{}})).ok()).toBe(true);
  }
}
const ready=page=>page.waitForFunction(()=>document.querySelector('#settings-panel')?.childElementCount&&!document.querySelector('[aria-busy]'));
const shell=page=>page.evaluate(()=>{
  const box=s=>{const el=document.querySelector(s);if(!el||!el.getClientRects().length)return null;const r=el.getBoundingClientRect();return {x:r.x,w:r.width,right:r.right}};
  return {overflow:document.documentElement.scrollWidth-innerWidth,rail:box('.ws-rail'),side:box('.cx-side'),content:box('.cx-content'),stack:box('.cx-stack'),
    topbar:box('.ws-topbar'),tabs:document.querySelectorAll('#settings-navigation').length,pilot:document.querySelector('.app-layout').hasAttribute('data-pilot')};
});

for (const lang of ['ar','en']) test(`General: rail, settings menu and a centred stack at 1440 and 1920 (${lang})`,async({page,baseURL})=>{
  await signIn(page,baseURL);
  for (const width of [1440,1920]) {
    await page.setViewportSize({width,height:900});
    await page.goto(`/app/settings?section=organization&lang=${lang}`);
    await ready(page);
    const g=await shell(page);
    expect(g.pilot).toBe(true);
    expect(g.overflow).toBeLessThanOrEqual(1);
    expect(g.rail.w).toBeGreaterThanOrEqual(48);expect(g.rail.w).toBeLessThanOrEqual(52);
    expect(g.side.w).toBeGreaterThanOrEqual(192);expect(g.side.w).toBeLessThanOrEqual(216);
    expect(g.topbar).toBeNull();
    expect(g.tabs).toBe(0);
    // R12 D: the stack is 620-680px and centred in the content beside the menu (free space differs by at most 16px).
    expect(g.stack.w).toBeGreaterThanOrEqual(620);expect(g.stack.w).toBeLessThanOrEqual(680);
    expect(Math.abs((g.stack.x-g.content.x)-(g.content.right-g.stack.right))).toBeLessThanOrEqual(16);
    // Reading order: rail at the reading start, then the menu, then the content.
    if(lang==='ar'){expect(g.rail.x).toBeGreaterThan(g.side.x);expect(g.side.x).toBeGreaterThan(g.content.x)}
    else{expect(g.rail.x).toBeLessThan(g.side.x);expect(g.side.x).toBeLessThan(g.content.x)}
  }
  // Three sections: profile, contact and location, danger zone. Paired fields share a row.
  await expect(page.locator('.cx-card h2')).toHaveText(lang==='ar'?['ملف المؤسسة','التواصل والموقع','منطقة الخطر']:['Organization profile','Contact and location','Danger zone']);
  const y=async n=>Math.round((await page.locator(`#org-${n}`).locator('xpath=ancestor::div[contains(@class,"cx-field")]').boundingBox()).y);
  expect(await y('industry')).toBe(await y('team_size'));
  expect(await y('website')).toBe(Math.round((await page.locator('.cx-phone').locator('xpath=..').boundingBox()).y));
  // The settings menu is a tree from the real registry, General current; search, notifications and theme live in the rail.
  const menu=page.locator('#settings-sidebar');
  await expect(menu.locator('[aria-current=page]')).toHaveAttribute('href',/section=organization/);
  // Seven groups: R11 added "My account" (profile and preferences) ahead of the six organization groups.
  await expect(menu.locator('.cx-toggle')).toHaveCount(7);
  await expect(page.locator('.ws-rail-tools #command-open')).toBeVisible();
  await expect(page.locator('.ws-rail-tools #notification-bell')).toBeVisible();
  await expect(page.locator('.ws-rail-tools [data-theme-toggle]')).toBeVisible();
  // D3, amended by owner feedback F05: the pilot uses Tajawal for Arabic and Inter, and the browser has loaded them.
  const font=await page.evaluate(async lang=>{await document.fonts.ready;const f=getComputedStyle(document.querySelector('.cx-title h1')).fontFamily;
    return {f,arabic:[...document.fonts].some(x=>x.family.replace(/"/g,'')==='Tajawal'&&x.status==='loaded'),inter:document.fonts.check('600 22px Inter','Organization')}},lang);
  expect(font.f.split(',')[0].replace(/"/g,'').trim()).toBe(lang==='ar'?'Tajawal':'Inter');
  expect(lang==='ar'?font.arabic:font.inter).toBe(true);
});

test('General at 390 and 768: one column, menu as an overlay, no horizontal scroll',async({page,baseURL})=>{
  await signIn(page,baseURL);
  for (const width of [390,768]) {
    await page.setViewportSize({width,height:900});
    await page.goto('/app/settings?section=organization&lang=ar');
    await ready(page);
    const g=await shell(page);
    expect(g.overflow).toBeLessThanOrEqual(1);
    expect(g.side).toBeNull();
    const x=async n=>Math.round((await page.locator(`#org-${n}`).locator('xpath=ancestor::div[contains(@class,"cx-field")]').boundingBox()).y);
    if(width===390) expect(await x('team_size')).toBeGreaterThan(await x('industry'));
    // The menu opens over the page, Escape closes it and focus returns to the button.
    const open=page.locator('[data-cx-open]');
    await open.click();
    await expect(page.locator('#settings-sidebar')).toBeVisible();
    await expect(page.locator('#settings-sidebar [aria-current=page]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#settings-sidebar')).toBeHidden();
    await expect(open).toBeFocused();
  }
});

test('General saves the profile, keeps it after reload and shows field errors',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=organization&lang=en');
  await ready(page);
  const save=page.locator('#org-form [type=submit]'), state=page.locator('.cx-state');
  await expect(save).toBeDisabled();
  await page.locator('#org-name').fill('Pilot Clinic');
  await page.locator('#org-industry').selectOption('health');
  await page.locator('#org-team_size').selectOption('11-50');
  await page.locator('#org-country').selectOption('AE');
  await expect(page.locator('#org-phone_code')).toHaveValue('AE');
  await page.locator('#org-phone_local').fill('050 123 4567');
  await page.locator('#org-website').fill('clinic.example');
  await expect(state).toHaveText('You have unsaved changes.');
  await save.click();
  await expect(state).toHaveText('Organization settings saved.');
  await expect(save).toBeDisabled();
  await expect(page.locator('#org-website')).toHaveValue('https://clinic.example');
  await page.reload();
  await ready(page);
  await expect(page.locator('#org-name')).toHaveValue('Pilot Clinic');
  await expect(page.locator('#org-industry')).toHaveValue('health');
  await expect(page.locator('#org-team_size')).toHaveValue('11-50');
  await expect(page.locator('#org-country')).toHaveValue('AE');
  await expect(page.locator('#org-phone_code')).toHaveValue('AE');
  await expect(page.locator('#org-phone_local')).toHaveValue('501234567');
  const stored=await (await page.request.get('/api/v2/workspace/organization')).json();
  expect([stored.industry,stored.team_size,stored.country,stored.phone,stored.website]).toEqual(['health','11-50','AE','+971501234567','https://clinic.example']);
  // A refused value is shown on its field, nothing else changes, and Discard restores the saved values.
  await page.locator('#org-website').fill('javascript:alert(1)');
  await save.click();
  await expect(page.locator('#org-website')).toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#org-website-error')).toBeVisible();
  await expect(page.locator('#org-website')).toBeFocused();
  expect((await (await page.request.get('/api/v2/workspace/organization')).json()).website).toBe('https://clinic.example');
  await page.locator('[data-org-cancel]').click();
  await expect(page.locator('#org-website')).toHaveValue('https://clinic.example');
  await expect(save).toBeDisabled();
  // The danger zone sends the owner to the existing password-confirmed deletion request; nothing deletes here.
  await expect(page.locator('.cx-danger a')).toHaveAttribute('href',/\/app\/privacy/);
  await expect(page.locator('.cx-danger button')).toHaveCount(0);
});

test('unsaved General edits are guarded from the rail and the settings menu',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=organization&lang=en');
  await ready(page);
  await page.locator('#org-website').fill('example.org');
  await page.locator('#workspace-nav a[href="/app/inbox"]').click();
  const confirm=page.getByRole('alertdialog',{name:'You have unsaved changes'});
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button',{name:'Stay on this page'}).click();
  await expect(page).toHaveURL(/section=organization/);
  await expect(page.locator('#org-website')).toHaveValue('example.org');
  // Groups open and close, and the open group is kept on the next pilot page.
  const whatsapp=page.locator('#settings-sidebar .cx-toggle',{hasText:'WhatsApp manager'});
  await expect(whatsapp).toHaveAttribute('aria-expanded','false');
  await whatsapp.click();
  await expect(whatsapp).toHaveAttribute('aria-expanded','true');
  await page.locator('#settings-sidebar a[href*="section=library"]').click();
  await page.getByRole('alertdialog',{name:'You have unsaved changes'}).getByRole('button',{name:'Leave without saving'}).click();
  await expect(page).toHaveURL(/section=library/);
  await expect(page.locator('#settings-sidebar [aria-current=page]')).toHaveAttribute('href',/section=library/);
  await expect(page.locator('#settings-sidebar .cx-toggle',{hasText:'WhatsApp manager'})).toHaveAttribute('aria-expanded','true');
  // The menu collapses with a real control and comes back from the header.
  await page.locator('[data-cx-close]').click();
  await expect(page.locator('#settings-sidebar')).toBeHidden();
  await page.locator('[data-cx-open]').click();
  await expect(page.locator('#settings-sidebar')).toBeVisible();
});

test('rollout (R02): every other settings page uses the same rail and settings menu, without tabs',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=organization&lang=en');
  await ready(page);
  await page.locator('#settings-sidebar a[href*="section=members"]').click();
  await expect(page).toHaveURL(/section=members/);
  await ready(page);
  const g=await shell(page);
  expect(g.pilot).toBe(true);
  expect(g.tabs).toBe(0);
  expect(g.topbar).toBeNull();
  expect(g.rail.w).toBeGreaterThanOrEqual(48);expect(g.rail.w).toBeLessThanOrEqual(52);
  expect(g.side.w).toBeGreaterThanOrEqual(192);expect(g.side.w).toBeLessThanOrEqual(216);
  await expect(page.locator('.ws-rail-tools #command-open')).toBeVisible();
  await expect(page.locator('#settings-sidebar [aria-current=page]')).toHaveText('Members');
});

// --- Template library -----------------------------------------------------------------------------------------
const cardState=(page,keys)=>page.evaluate(keys=>keys.map(key=>{
  const card=document.querySelector(`.lib-card[data-key="${key}"]`),r=card.getBoundingClientRect();
  return {w:r.width,h:r.height,x:r.x,y:r.y,marks:[...card.querySelectorAll('.lib-preview mark.tpl-var')].map(m=>m.textContent)};
}),keys);

// R12 regression: with the denser grid many previews reach the 240px reservation cap; a message taller than the cap
// scrolls inside its preview, so showing the meanings never grows a card (CI failure on d7d92a7, WebKit).
test('regression: previews at the 240px cap keep every card still when their meanings show',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await page.goto('/app/settings?section=library&lang=en');
  await ready(page);
  await expect(page.locator('.lib-card').first()).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  const capped=await page.evaluate(()=>[...document.querySelectorAll('.lib-card')].filter(c=>c.querySelector('.lib-preview')?.style.getPropertyValue('--lib-fit')==='240px'&&c.querySelector('mark[data-meaning]')).map(c=>c.dataset.key));
  expect(capped.length).toBeGreaterThan(0);
  const boxes=()=>page.evaluate(()=>[...document.querySelectorAll('.lib-card')].map(c=>{const r=c.getBoundingClientRect(),p=c.querySelector('.lib-preview').getBoundingClientRect();return [Math.round(r.y+scrollY),Math.round(r.height),Math.round(p.height)]}));
  const before=await boxes();
  for (const key of capped) {
    // Show the meanings through the card's own keyboard path (focus), one card at a time.
    await page.locator(`.lib-card[data-key="${key}"] .lib-preview`).focus();
    await expect(page.locator(`.lib-card[data-key="${key}"]`)).toHaveAttribute('data-shown','true');
    expect(await boxes(),key).toEqual(before);
    for (const [,,preview] of before) expect(preview).toBeLessThanOrEqual(240);
  }
});

// R12 regression: after the grid width changes, the reservations are refitted at once, not on a later animation frame
// (headless WebKit paints no frame until something scrolls, so the refit landed mid-interaction and moved rows by 20px).
test('regression: after the grid width changes, showing the meanings still moves nothing',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await page.goto('/app/settings?section=library&lang=en');
  await ready(page);
  await expect(page.locator('.lib-card').first()).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  const grid=page.locator('.lib-cards');
  await expect(grid).not.toHaveAttribute('aria-busy','true');
  const fitted=await grid.getAttribute('data-fit-width');
  await page.setViewportSize({width:1366,height:900});
  // The refit for the new width has run (the grid records it) and nothing is pending.
  await expect(grid).not.toHaveAttribute('data-fit-width',fitted);
  await expect(grid).not.toHaveAttribute('aria-busy','true');
  const keys=await page.evaluate(()=>[...document.querySelectorAll('.lib-card')].filter(c=>c.querySelector('mark[data-meaning]')).map(c=>c.dataset.key));
  const boxes=()=>page.evaluate(()=>[...document.querySelectorAll('.lib-card')].map(c=>{const r=c.getBoundingClientRect();return [Math.round(r.y+scrollY),Math.round(r.height)]}));
  const before=await boxes();
  for (const key of keys.slice(0,12)) {
    await page.locator(`.lib-card[data-key="${key}"] .lib-preview`).focus();
    await expect(page.locator(`.lib-card[data-key="${key}"]`)).toHaveAttribute('data-shown','true');
    expect(await boxes(),key).toEqual(before);
  }
});

test('regression: the variables of one card change inside that card only, nothing moves, no preview pane',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await page.goto('/app/settings?section=library&lang=en');
  await ready(page);
  await expect(page.locator('.lib-card').first()).toBeVisible();
  // The rejected version had a separate preview column that followed the pointer.
  await expect(page.locator('.tpl-lib-stage, .tpl-stage, .tpl-phone')).toHaveCount(0);
  const keys=['starter:course_registration','starter:class_reminder'];
  const before=await cardState(page,keys), scroll=await page.evaluate(()=>scrollY);
  expect(before[0].marks).toEqual(['{{1}}','{{2}}','{{3}}']);
  await page.locator(`.lib-card[data-key="${keys[0]}"] .lib-preview`).hover();
  const hovered=await cardState(page,keys);
  expect(hovered[0].marks.some(m=>m.startsWith('{{'))).toBe(false);
  expect(hovered[0].marks).toHaveLength(3);
  expect(hovered[1].marks).toEqual(before[1].marks);
  for (const i of [0,1]) for (const k of ['w','h','x','y']) expect(Math.abs(hovered[i][k]-before[i][k])).toBeLessThanOrEqual(1);
  expect(await page.evaluate(()=>scrollY)).toBe(scroll);
  await expect(page.locator(`.lib-card[data-key="${keys[0]}"] mark.tpl-var`).first()).toHaveCSS('color','rgb(20, 108, 46)');
  // Leaving restores the placeholders.
  await page.mouse.move(2,890);
  expect((await cardState(page,keys))[0].marks).toEqual(before[0].marks);
  // Keyboard focus inside the card does the same; leaving the card restores it.
  await page.locator(`.lib-card[data-key="${keys[1]}"] [data-card-act]`).focus();
  const focused=await cardState(page,keys);
  expect(focused[1].marks.some(m=>m.startsWith('{{'))).toBe(false);
  expect(focused[0].marks).toEqual(before[0].marks);
  await page.locator('[data-f=query]').focus();
  expect((await cardState(page,keys))[1].marks).toEqual(before[1].marks);
  // Touch has its own toggle: tests/browser/pilot-corrections.spec.cjs (F03c).
  // Named variables show the Labbily field they stand for; the stored body is untouched.
  const named=await page.evaluate(()=>{const m=[...document.querySelectorAll('.lib-card mark.tpl-var[data-kind=label]')][0];return m&&{token:m.dataset.token,meaning:m.dataset.meaning}});
  if(named) expect(named.meaning).not.toContain('{{');
});

test('library: sectors with real counts, filters, favorites and a draft from a card',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await page.goto('/app/settings?section=library&lang=en');
  await ready(page);
  const cards=page.locator('.lib-card'), count=page.locator('.lib-count');
  await page.locator('[data-f=kind]').selectOption('all');
  const total=await cards.count();
  // Every sector count equals the cards that sector shows (owner feedback F03a: the list is sectors, not Meta categories).
  const sectors=page.locator('.lib-cat');
  await expect(sectors.first()).toContainText(String(total));
  for (const sector of ['health','property']) {
    const button=page.locator(`.lib-cat[data-sector=${sector}]`), n=Number(await button.locator('small').textContent());
    expect(n).toBeGreaterThan(0);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed','true');
    await expect(cards).toHaveCount(n);
    expect(new Set(await cards.evaluateAll(els=>els.map(e=>e.dataset.sector)))).toEqual(new Set([sector]));
  }
  await page.locator('.lib-cat[data-sector=""]').click();
  await expect(cards).toHaveCount(total);
  // Search and clear: clearing returns to the opening view, the starters.
  await page.locator('[data-f=query]').fill('zz-no-such-template');
  await expect(cards).toHaveCount(0);
  await expect(page.locator('.lib-none')).toContainText('No matching templates');
  await page.locator('[data-clear]').click();
  const starters=await page.evaluate(()=>document.querySelectorAll('.lib-card[data-source=starter]').length);
  await expect(cards).toHaveCount(starters);
  await expect(count).toHaveText(`${starters} of ${total} templates`);
  // A favourite is stored and survives a reload; the favorites filter shows it.
  const key='starter:class_reminder', star=page.locator(`.lib-card[data-key="${key}"] [data-star]`);
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed','true');
  await page.reload();await ready(page);
  await expect(page.locator(`.lib-card[data-key="${key}"] [data-star]`)).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-starred]').click();
  await expect(cards).toHaveCount(1);
  await page.locator('[data-starred]').click();
  await page.locator('[data-f=kind]').selectOption('all');
  // Use template opens the existing draft editor; saving creates a local draft (nothing is sent or published).
  await page.locator(`.lib-card[data-key="starter:viewing_confirmation"] [data-card-act=use]`).click();
  const editor=page.locator('dialog.v3-drawer[open]');
  await editor.locator('[data-d=name]').fill('pilot_viewing');
  await editor.locator('[type=submit]').click();
  await expect(editor).toBeHidden();
  await expect(page.locator('.lib-card[data-source=draft]').filter({hasText:'pilot_viewing'})).toHaveCount(1);
  await page.locator('[data-f=kind]').selectOption('draft');
  await expect(page.locator('.lib-card[data-source=draft]').filter({hasText:'pilot_viewing'})).toHaveCount(1);
  await expect(page.locator('.lib-card[data-source=draft] [data-card-act=edit]').first()).toHaveText('Edit draft');
});

for (const lang of ['ar','en']) test(`library layout at 390, 768, 1440 and 1920 (${lang})`,async({page,baseURL})=>{
  await signIn(page,baseURL,{templates:true});
  for (const [width,columns] of [[390,1],[768,null],[1440,3],[1920,3]]) {
    await page.setViewportSize({width,height:900});
    await page.goto(`/app/settings?section=library&lang=${lang}`);
    await ready(page);
    await expect(page.locator('.lib-card').first()).toBeVisible();
    const g=await page.evaluate(()=>{
      const cards=[...document.querySelectorAll('.lib-card')].slice(0,6).map(c=>{const r=c.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:r.width,h:r.height}});
      const cat=document.querySelector('.lib-cat-list').getBoundingClientRect();
      return {overflow:document.documentElement.scrollWidth-innerWidth,cards,cols:new Set(cards.filter(c=>c.y===cards[0].y).map(c=>c.x)).size,catW:cat.width,
        toggle:getComputedStyle(document.querySelector('.lib-cats-toggle')).display};
    });
    expect(g.overflow).toBeLessThanOrEqual(1);
    if (columns) expect(g.cols).toBe(columns);
    for (const c of g.cards) expect(c.w).toBeGreaterThanOrEqual(Math.min(280,width-40));
    // Cards in a row share one height.
    const row=g.cards.filter(c=>c.y===g.cards[0].y);
    expect(Math.max(...row.map(c=>c.h))-Math.min(...row.map(c=>c.h))).toBeLessThanOrEqual(1);
    if (width>=1440) { expect(g.catW).toBeGreaterThanOrEqual(160); expect(g.catW).toBeLessThanOrEqual(184); expect(g.toggle).toBe('none'); }
    if (width===390) {
      // Narrow: categories are a menu behind a button.
      const toggle=page.locator('.lib-cats-toggle');
      await expect(toggle).toBeVisible();
      await expect(page.locator('.lib-cat-list')).toBeHidden();
      await toggle.click();
      await expect(page.locator('.lib-cat-list')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.lib-cat-list')).toBeHidden();
      await expect(toggle).toBeFocused();
    }
  }
});

for (const theme of ['light','dark']) test(`pilot pages pass WCAG 2.2 AA at rest (${theme})`,async({page,baseURL})=>{
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:theme});
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  for (const section of ['organization','library']) {
    await page.goto(`/app/settings?section=${section}&lang=ar`);
    await ready(page);
    if ((await page.locator('html').getAttribute('data-theme'))!==theme) await page.locator('[data-theme-toggle]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    const result=await new AxeBuilder({page}).include('.app-layout').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
    expect(result.violations.map(v=>section+' '+v.id+': '+v.nodes.map(n=>n.target.join(' ')).slice(0,3).join(' | '))).toEqual([]);
  }
});
