const {test,expect}=require('./fixture.cjs');

// UX reset pilot corrections (docs/blueprint/v1.0/P10-R/UX-RESET/PILOT-OWNER-FEEDBACK.md, F01-F05).
async function signIn(page,baseURL,{templates=false}={}){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const headers={Origin:baseURL,'X-CSRF-Token':(await (await page.request.get('/api/me')).json()).csrf};
  if(templates) expect((await page.request.post('/api/__test__/template-fixture',{headers,data:{}})).ok()).toBe(true);
  return headers;
}
const settled=page=>page.waitForFunction(()=>document.querySelector('.app-main')?.childElementCount&&!document.querySelector('[aria-busy]'));
// Every visible select trigger names its value: no blank trigger, no placeholder for a select that has a real choice.
const blankTriggers=page=>page.evaluate(()=>[...document.querySelectorAll('.app-main .v3-select')].filter(w=>w.getClientRects().length)
  .map(w=>({name:w.querySelector('select')?.name,text:w.querySelector('.v3-trigger').textContent.trim()})).filter(t=>!t.text));

// F02: the workflow status filter. A hidden backing <select> with empty option labels was turned into a visible
// "Choose…" control whose menu listed three blank rows.
for (const lang of ['ar','en']) test(`F02: workflows show one labelled status filter and no blank select (${lang})`,async({page,baseURL})=>{
  const headers=await signIn(page,baseURL);
  const stamp=Date.now(),graph={schema_version:2,nodes:[{id:'t',type:'manual_trigger',config:{},position:{x:40,y:80}},{id:'c',type:'close_conversation',config:{},position:{x:300,y:80}}],edges:[{source:'t',port:'out',target:'c'}]};
  const live=await (await page.request.post('/api/v2/workflows/graph',{headers,data:{name:'Live '+stamp,graph}})).json();
  expect((await page.request.post(`/api/v2/workflows/${live.id}/graph/publish`,{headers,data:{revision:1}})).ok()).toBeTruthy();
  expect((await page.request.post('/api/v2/workflows/graph',{headers,data:{name:'Draft '+stamp,graph}})).ok()).toBeTruthy();
  await page.goto('/app/workflows?lang='+lang);
  await settled(page);
  await expect(page.locator('.flows-toolbar .v3-select')).toHaveCount(0);
  await expect(page.locator('.flows-toolbar')).not.toContainText(lang==='ar'?'اختر':'Choose');
  const group=page.getByRole('group',{name:lang==='ar'?'الحالة':'Status'});
  await expect(group.getByRole('button',{name:lang==='ar'?'الكل':'All'})).toHaveAttribute('aria-pressed','true');
  const cards=page.locator('.flow-card');
  await expect(cards.filter({hasText:'Draft '+stamp})).toHaveCount(1);
  await group.getByRole('button',{name:lang==='ar'?'نشط':'Active'}).click();
  await expect(cards.filter({hasText:'Draft '+stamp})).toHaveCount(0);
  await expect(cards.filter({hasText:'Live '+stamp})).toHaveCount(1);
  await group.getByRole('button',{name:lang==='ar'?'الكل':'All'}).click();
  await expect(cards.filter({hasText:'Draft '+stamp})).toHaveCount(1);
  expect(await blankTriggers(page)).toEqual([]);
});

test('F02: shared select options render readable text in other consumers (light and dark)',async({page,baseURL})=>{
  await signIn(page,baseURL,{templates:true});
  for (const theme of ['light','dark']) {
    await page.emulateMedia({colorScheme:theme});
    for (const url of ['/app/settings?section=organization&lang=ar','/app/settings?section=library&lang=en','/app/contacts?lang=ar']) {
      await page.goto(url);
      await settled(page);
      expect(await blankTriggers(page),url).toEqual([]);
      const trigger=page.locator('.app-main .v3-select:visible .v3-trigger').first();
      if(!await trigger.count()) continue;
      await trigger.click();
      const rows=await page.evaluate(()=>[...document.querySelectorAll('.v3-listbox-pop .v3-option')].map(o=>{
        const s=o.querySelector('.v3-option-text span'),c=getComputedStyle(s);
        return {text:s.textContent.trim(),visible:c.opacity!=='0'&&c.visibility!=='hidden'&&c.color!==getComputedStyle(o).backgroundColor};
      }));
      expect(rows.length,url).toBeGreaterThan(0);
      expect(rows.filter(r=>!r.text||!r.visible),url).toEqual([]);
      await page.keyboard.press('Escape');
    }
  }
});

// F01: the dialling code is a country picker with bundled flags, keyed by ISO code.
const codeTrigger=page=>page.locator('.cx-phone .v3-trigger');
async function resetProfile(page,headers,patch={}){
  const org=await (await page.request.get('/api/v2/workspace/organization')).json();
  const body={name:org.name,timezone:org.timezone,industry:org.industry,team_size:org.team_size,website:org.website,country:'',phone:'',...patch};
  expect((await page.request.put('/api/v2/workspace/organization',{headers,data:body})).ok()).toBe(true);
}
test('F01: no country and no number shows a neutral code, never an arbitrary one',async({page,baseURL})=>{
  const headers=await signIn(page,baseURL);
  await resetProfile(page,headers);
  await page.goto('/app/settings?section=organization&lang=ar');
  await settled(page);
  const org=await (await page.request.get('/api/v2/workspace/organization')).json();
  const expected=org.suggested.country?'+'+Object.fromEntries(org.options.countries)[org.suggested.country]:'الرمز';
  await expect(codeTrigger(page).locator('.v3-value')).toHaveText(expected);
  if(!org.suggested.country) await expect(codeTrigger(page).locator('.v3-flag')).toHaveCount(0);
});
for (const lang of ['ar','en']) test(`F01: flags in the value and every option, search by name or code, shared codes distinct (${lang})`,async({page,baseURL})=>{
  const headers=await signIn(page,baseURL);
  await resetProfile(page,headers,{country:'SA'});
  await page.goto('/app/settings?section=organization&lang='+lang);
  await settled(page);
  await expect(page.locator('#org-phone_code')).toHaveValue('SA');
  await expect(codeTrigger(page).locator('.v3-value')).toHaveText('+966');
  await expect(codeTrigger(page).locator('img.v3-flag')).toHaveAttribute('src','/static/labbily/flags/sa.svg');
  // The organization's country moves the code while nothing was typed: Yemen gives +967.
  await page.locator('#org-country').selectOption('YE');
  await expect(page.locator('#org-phone_code')).toHaveValue('YE');
  await expect(codeTrigger(page).locator('.v3-value')).toHaveText('+967');
  await codeTrigger(page).click();
  const pop=page.locator('.v3-listbox-pop');
  const rows=await pop.locator('.v3-option').evaluateAll(els=>els.map(e=>({flag:!!e.querySelector('img.v3-flag'),text:e.textContent.trim()})));
  expect(rows.slice(1).every(r=>r.flag&&/\+\d+/.test(r.text))).toBe(true);
  const search=pop.locator('input[type=search]');
  await search.fill('966');
  await expect(pop.locator('.v3-option:not([hidden])')).toHaveCount(1);
  await expect(pop.locator('.v3-option:not([hidden])')).toContainText('+966');
  // The other language's name finds the country too.
  await search.fill(lang==='ar'?'Saudi':'السعودية');
  await expect(pop.locator('.v3-option:not([hidden])')).toHaveCount(1);
  // +1 is shared: the United States and Canada are two rows with their own flags.
  await search.fill('+1');
  const shared=await pop.locator('.v3-option:not([hidden]) img.v3-flag').evaluateAll(els=>els.map(e=>e.getAttribute('src')));
  expect(shared).toEqual(expect.arrayContaining(['/static/labbily/flags/us.svg','/static/labbily/flags/ca.svg']));
  await pop.locator('.v3-option:not([hidden])').filter({has:page.locator('img[src$="/ca.svg"]')}).click();
  await expect(page.locator('#org-phone_code')).toHaveValue('CA');
  await expect(codeTrigger(page).locator('img.v3-flag')).toHaveAttribute('src','/static/labbily/flags/ca.svg');
  // A code chosen by hand stays when the country changes, and the country is not reset by the code.
  await page.locator('#org-country').selectOption('SA');
  await expect(page.locator('#org-phone_code')).toHaveValue('CA');
  await expect(page.locator('#org-country')).toHaveValue('SA');
  // Too short a number is refused on its field; a valid one is saved in E.164 and comes back after a reload.
  await page.locator('#org-phone_local').fill('12');
  await page.locator('#org-form [type=submit]').click();
  await expect(page.locator('#org-phone_local')).toHaveAttribute('aria-invalid','true');
  await page.locator('#org-phone_local').fill('416 555 0100');
  await page.locator('#org-form [type=submit]').click();
  await expect(page.locator('#org-form')).toHaveAttribute('data-state','saved');
  expect((await (await page.request.get('/api/v2/workspace/organization')).json()).phone).toBe('+14165550100');
  await page.reload();
  await settled(page);
  await expect(page.locator('#org-phone_local')).toHaveValue('4165550100');
  await expect(codeTrigger(page).locator('.v3-value')).toHaveText('+1');
  await expect(page.locator('#org-country')).toHaveValue('SA');
  // R03: the chosen country of a shared code is stored, so Canada (not the United States) comes back, in both languages.
  expect((await (await page.request.get('/api/v2/workspace/organization')).json()).phone_country).toBe('CA');
  for (const other of [lang,lang==='ar'?'en':'ar']) {
    await page.goto('/app/settings?section=organization&lang='+other);
    await settled(page);
    await expect(page.locator('#org-phone_code')).toHaveValue('CA');
    await expect(codeTrigger(page).locator('img.v3-flag')).toHaveAttribute('src','/static/labbily/flags/ca.svg');
    // The closed field shows the flag and the prefix, left to right in both languages.
    expect(await codeTrigger(page).evaluate(el=>getComputedStyle(el).direction)).toBe('ltr');
  }
});

test('R03: a number saved before phone countries were stored, on a shared code, shows no guessed country and is kept',async({page,baseURL})=>{
  const headers=await signIn(page,baseURL);
  await resetProfile(page,headers,{country:'SA',phone:'+15551234567'});
  await page.goto('/app/settings?section=organization&lang=en');
  await settled(page);
  await expect(page.locator('#org-phone_code')).toHaveValue('');
  await expect(codeTrigger(page).locator('.v3-flag')).toHaveCount(0);
  await expect(page.locator('#org-phone_local-help')).toContainText('+1 is shared by several countries');
  await page.locator('#org-website').fill('example.org');
  await page.locator('#org-form [type=submit]').click();
  await expect(page.locator('#org-form')).toHaveAttribute('data-state','saved');
  const org=await (await page.request.get('/api/v2/workspace/organization')).json();
  expect([org.phone,org.phone_country,org.website]).toEqual(['+15551234567','','https://example.org']);
});

// F03: the template library.
const library=async(page,lang='en')=>{await page.goto('/app/settings?section=library&lang='+lang);await page.waitForFunction(()=>document.querySelector('.lib-card')&&!document.querySelector('[aria-busy]'))};
const marks=(page,key)=>page.locator(`.lib-card[data-key="${key}"] .lib-preview mark.tpl-var`).allTextContents();
const box=(page,key)=>page.locator(`.lib-card[data-key="${key}"]`).evaluate(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]});

test('F03a: sector, Meta category and language are independent filters with matching counts',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await library(page);
  const cards=page.locator('.lib-card'), count=page.locator('.lib-count');
  const sectorOf=()=>cards.evaluateAll(els=>[...new Set(els.map(e=>e.dataset.sector))]);
  const health=page.locator('.lib-cat[data-sector=health]');
  const n=Number(await health.locator('small').textContent());
  await health.click();
  await expect(cards).toHaveCount(n);
  expect(await sectorOf()).toEqual(['health']);
  await expect(count).toContainText(`${n} of`);
  // Sector and Meta category combine; the sector counts follow the category.
  await page.locator('[data-f=category]').selectOption('MARKETING');
  await expect(cards).toHaveCount(0);
  await page.locator('.lib-cat[data-sector=store]').click();
  const marketing=Number(await page.locator('.lib-cat[data-sector=store] small').textContent());
  await expect(cards).toHaveCount(marketing);
  expect(marketing).toBeGreaterThanOrEqual(3);
  expect(new Set(await cards.locator('.lib-metacat').allTextContents())).toEqual(new Set(['Marketing']));
  // Language: English starters only, with their own chip.
  await page.locator('[data-f=language]').selectOption('en');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.lib-lang')).toHaveText('EN');
  await expect(page.locator('[data-f=language] option')).toHaveText(['All languages','Arabic','English']);
  // Active filters are chips; removing one widens the list, clear returns to the opening view.
  await expect(page.locator('.lib-active-chip')).toHaveCount(3);
  await page.locator('.lib-active-chip',{hasText:'English'}).click();
  await expect(cards).toHaveCount(marketing);
  await page.locator('[data-clear]').click();
  await expect(page.locator('.lib-active-chip')).toHaveCount(0);
  const all=Number(await page.locator('.lib-cat[data-sector=""] small').textContent());
  await expect(cards).toHaveCount(all);
  await expect(count).toHaveText(new RegExp(`^${all} of`));
});

test('F03b/d: card metadata, a white bubble with its buttons inside, no visible variable link, bilingual starters',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await library(page,'ar');
  await expect(page.locator('.lib-card')).toHaveCount(57);
  await expect(page.locator('.lib-cards')).not.toContainText('إظهار معنى المتغيرات');
  await expect(page.locator('.lib-preview-note, .lib-reveal')).toHaveCount(0);
  for (const key of ['starter:appointment_reminder_confirm','starter:appointment_reminder_confirm_en']) {
    const card=page.locator(`.lib-card[data-key="${key}"]`);
    await expect(card.locator('.lib-sector')).toHaveText('الرعاية الصحية');
    await expect(card.locator('.lib-metacat')).toHaveText('خدمي');
    await expect(card.locator('.lib-lang')).toHaveText(key.endsWith('_en')?'EN':'AR');
    await expect(card.locator('.status')).toHaveCount(0);
    // The two quick replies are rows inside the white message box, which sits on the warm canvas.
    await expect(card.locator('.tpl-preview .tpl-buttons li')).toHaveCount(2);
    await expect(card.locator('.lib-preview')).toHaveCSS('background-color','rgb(239, 234, 226)');
    await expect(card.locator('.lib-preview .tpl-preview')).toHaveCSS('background-color','rgb(255, 255, 255)');
    await expect(card.locator('.lib-use')).toHaveCSS('background-color','rgb(32, 32, 32)');
    await expect(card.locator('.lib-use')).toHaveText('استخدم النموذج');
  }
  // Use as draft keeps the starter's quick replies and footer; nothing is sent.
  await page.locator('[data-f=kind]').selectOption('all');
  await page.locator('.lib-card[data-key="starter:results_available_private_en"] [data-card-act=use]').click();
  const editor=page.locator('dialog.v3-drawer[open]');
  await expect(editor.locator('[data-d=name]')).toHaveValue('results_available_private_en');
  await expect(editor.locator('[data-d=footer]')).toHaveValue('We do not share health information on WhatsApp.');
  await editor.locator('[data-d=name]').fill('pilot_results');
  await editor.locator('[type=submit]').click();
  await expect(editor).toBeHidden();
  // The library reloads after the save with the filters as they were; only then narrow to drafts.
  await expect(page.locator('.lib-card[data-source=draft]').filter({hasText:'pilot_results'})).toHaveCount(1);
  await page.locator('[data-f=kind]').selectOption('draft');
  await expect(page.locator('.lib-card[data-source=draft]').filter({hasText:'pilot_results'})).toHaveCount(1);
});

test('F03c: hover and focus show what each variable means in that card only, with a fallback, without moving',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await library(page,'en');
  const ar='starter:appointment_reminder_confirm', en='starter:appointment_reminder_confirm_en';
  await page.locator('.lib-cat[data-sector=health]').click();
  await page.locator(`.lib-card[data-key="${ar}"]`).scrollIntoViewIfNeeded();
  const restAr=await marks(page,ar), restEn=await marks(page,en), before=[await box(page,ar),await box(page,en)];
  expect(restAr).toEqual(['{{1}}','{{2}}','{{3}}','{{4}}','{{5}}']);
  await expect(page.locator(`.lib-card[data-key="${ar}"] mark.tpl-var`).first()).toHaveCSS('background-color','rgb(253, 239, 200)');
  // The class is intentionally transient. Observe it while the animation runs,
  // even if the layout assertions below take longer than the 280 ms pulse.
  const preview=page.locator(`.lib-card[data-key="${ar}"] .tpl-preview`);
  await preview.evaluate(el=>{
    el.addEventListener('animationstart',event=>{
      if(event.target===el&&event.animationName==='lib-pulse'&&el.classList.contains('lib-pulse'))el.dataset.pulseStarted='yes';
    });
    el.addEventListener('animationend',event=>{
      if(event.target===el&&event.animationName==='lib-pulse')el.dataset.pulseEnded='yes';
    });
  });
  await page.locator(`.lib-card[data-key="${ar}"] .lib-preview`).hover();
  // Meanings come from the template's own metadata, in its own language; no sample name or date.
  expect(await marks(page,ar)).toEqual(['اسم العميل','اسم الطبيب','تاريخ الموعد','وقت الموعد','اسم الفرع']);
  expect(await marks(page,en)).toEqual(restEn);
  const after=[await box(page,ar),await box(page,en)];
  for (const i of [0,1]) for (const k of [0,1,2,3]) expect(Math.abs(after[i][k]-before[i][k])).toBeLessThanOrEqual(1);
  await expect(preview).toHaveAttribute('data-pulse-started','yes');
  await expect(preview).toHaveAttribute('data-pulse-ended','yes');
  await expect(preview).not.toHaveClass(/lib-pulse/);
  await page.mouse.move(2,890);
  expect(await marks(page,ar)).toEqual(restAr);
  await page.locator(`.lib-card[data-key="${en}"] .lib-preview`).focus();
  expect(await marks(page,en)).toEqual(['Customer name','Doctor name','Appointment date','Appointment time','Branch name']);
  // A synced template whose numbered variables say nothing about themselves: an honest "Variable n".
  await page.locator('.lib-cat[data-sector=""]').click();
  await page.locator('[data-f=kind]').selectOption('synced');
  const synced=page.locator('.lib-card').filter({hasText:'visit_reminder'});
  await synced.locator('.lib-preview').hover();
  await expect(synced.locator('mark.tpl-var')).toHaveText(['Variable 1','Variable 2']);
  // Named variables read their Labbily field; others keep their own name.
  const named=page.locator('.lib-card').filter({hasText:'order_update'});
  await named.locator('.lib-preview').hover();
  await expect(named.locator('.tpl-body mark.tpl-var').first()).toHaveText('Customer name');
});

test('F03c: reduced motion shows the meanings without the pulse',async({page,baseURL})=>{
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL,{templates:true});
  await library(page,'en');
  const card=page.locator('.lib-card[data-key="starter:visit_follow_up_en"]');
  await page.locator('.lib-cat[data-sector=health]').click();
  await card.locator('.lib-preview').hover();
  await expect(card.locator('mark.tpl-var').first()).toHaveText('Customer name');
  expect(await card.locator('.tpl-preview').evaluate(el=>el.getAnimations().length)).toBe(0);
});

test('F03c: on touch a small button shows the meanings; the card actions still work',async({browser,browserName,baseURL})=>{
  // A touch screen ((hover: none)) needs isMobile, which Playwright offers for Chromium and WebKit only.
  test.skip(browserName==='firefox','no touch-screen emulation in Playwright Firefox; Chromium and WebKit run this');
  const context=await browser.newContext({baseURL,hasTouch:true,isMobile:true,viewport:{width:390,height:844}});
  const page=await context.newPage();
  await signIn(page,baseURL,{templates:true});
  await library(page,'en');
  const card=page.locator('.lib-card[data-key="starter:delivery_scheduled_en"]');
  await card.scrollIntoViewIfNeeded();
  const toggle=card.locator('.lib-meaning');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAccessibleName(/Show what the variables mean/);
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  await expect(card.locator('mark.tpl-var').first()).toHaveText('Customer name');
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-pressed','false');
  await card.locator('[data-card-act=use]').tap();
  await expect(page.locator('dialog.v3-drawer[open]')).toBeVisible();
  await context.close();
});

// F04/F05: the inbox: true white surfaces around a warm conversation canvas in the light theme, Tajawal for Arabic.
for (const theme of ['light','dark']) test(`F04/F05: inbox surfaces, canvas and Arabic face (${theme})`,async({page,baseURL})=>{
  await page.emulateMedia({colorScheme:theme});
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await page.goto(`/app/inbox?lang=ar&ticket=${ticket.id}`);
  await expect(page.locator('#service-composer textarea[name=body]')).toBeVisible();
  await expect(page.locator('.service-messages .message').first()).toBeVisible();
  const g=await page.evaluate(async()=>{
    await document.fonts.ready;
    const bg=s=>{const el=document.querySelector(s);return el&&getComputedStyle(el).backgroundColor};
    const heading=document.querySelector('.inbox h1, .inbox h2, .inbox-row-name, .service-thread-head strong');
    // R01: the canvas and motif are painted on the open thread, behind the messages and the composer alike.
    return {canvas:bg('.service-thread'),pattern:getComputedStyle(document.querySelector('.service-thread')).backgroundImage.startsWith('url("data:image/svg+xml'),
      incoming:bg('.service-messages .message.in'),list:bg('#service-list')||bg('.inbox-list'),
      font:getComputedStyle(document.querySelector('#service-composer textarea')).fontFamily.split(',')[0].replace(/"/g,'').trim(),
      tajawal:[...document.fonts].some(f=>f.family.replace(/"/g,'')==='Tajawal'&&f.status==='loaded'),overflow:document.documentElement.scrollWidth-innerWidth,
      line:heading?getComputedStyle(heading).lineHeight:''};
  });
  expect(g.pattern).toBe(true);
  expect(g.font).toBe('Tajawal');
  expect(g.tajawal).toBe(true);
  expect(g.overflow).toBeLessThanOrEqual(1);
  if (theme==='light') {
    expect(g.canvas).toBe('rgb(239, 234, 226)');
    expect(g.incoming).toBe('rgb(255, 255, 255)');
  } else {
    // The dark theme keeps its own canvas and bubbles.
    expect(g.canvas).not.toBe('rgb(239, 234, 226)');
    expect(g.incoming).not.toBe('rgb(255, 255, 255)');
  }
});

test('F04: light pilot and inbox surfaces are true white; the marketing site uses Tajawal',async({page,baseURL})=>{
  await page.emulateMedia({colorScheme:'light'});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=organization&lang=ar');
  await settled(page);
  for (const s of ['.cx-shell','.cx-card','.cx-side']) expect(await page.locator(s).first().evaluate(el=>getComputedStyle(el).backgroundColor),s).toBe('rgb(255, 255, 255)');
  await page.goto('/?lang=ar');
  await expect(page.locator('.conversation-hero h1')).toHaveCSS('font-family',/Tajawal/);
});
