const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

// R05: Settings > WhatsApp templates uses the approved Template Library component (one card, one in-card preview, one
// set of actions) and has no external preview panel. Every card stays readable at phone, tablet, laptop and wide widths,
// in Arabic and English, and keeps its size when hovered, focused or showing variable meanings.
async function signIn(page,baseURL){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const csrf=(await (await page.request.get('/api/me')).json()).csrf;
  expect((await page.request.post('/api/__test__/template-fixture',{headers:{Origin:baseURL,'X-CSRF-Token':csrf},data:{}})).ok()).toBe(true);
}
const geometry=page=>page.evaluate(()=>{
  const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}};
  const cards=[...document.querySelectorAll('.lib-card')];
  return {
    overflow:document.documentElement.scrollWidth-innerWidth,
    list:box(document.querySelector('.lib-cards')),
    external:document.querySelectorAll('.tpl-lib-stage, .tpl-workspace, #settings-panel aside').length,
    cards:cards.map(c=>({...box(c),titleSize:parseFloat(getComputedStyle(c.querySelector('.lib-card-title')).fontSize),
      preview:!!c.querySelector('.lib-preview .tpl-bubble'),vars:c.querySelectorAll('.lib-preview mark.tpl-var').length})),
  };
});
// The computed look of the first starter card: the same on both pages means one shared component and stylesheet.
const look=page=>page.evaluate(()=>{
  const card=document.querySelector('.lib-card[data-source=starter]'),cs=s=>getComputedStyle(card.querySelector(s));
  return {radius:getComputedStyle(card).borderRadius,preview:cs('.lib-preview').backgroundColor,bubble:cs('.tpl-bubble').backgroundColor,
    action:cs('.lib-use').backgroundColor,actionText:cs('.lib-use').color,title:cs('.lib-card-title').fontFamily,mark:cs('mark.tpl-var').backgroundColor};
});

for (const lang of ['ar','en']) for (const width of [390,768,1440,1920]) {
  test(`templates page: shared cards with in-card previews at ${width}px in ${lang}`,async({page,baseURL})=>{
    await page.setViewportSize({width,height:900});
    await signIn(page,baseURL);
    await page.goto(`/app/settings?section=templates&lang=${lang}`);
    await expect(page.locator('.lib-card').first()).toBeVisible();
    const g=await geometry(page);
    expect(g.overflow).toBeLessThanOrEqual(1);
    expect(g.external).toBe(0);
    expect(g.cards.length).toBeGreaterThan(30);
    const minimum=Math.min(240,g.list.w-2);
    for (const c of g.cards) {
      expect(c.w).toBeGreaterThanOrEqual(minimum);
      expect(c.titleSize).toBeGreaterThanOrEqual(13);
      expect(c.preview).toBe(true);
    }
    expect(g.cards.filter(c=>c.vars>0).length).toBeGreaterThan(20);
    // The space of the old preview panel goes to the cards: wide pages show several cards per row.
    if (g.list.w>=800) expect(new Set(g.cards.slice(0,6).map(c=>Math.round(c.y))).size).toBeLessThan(6);
  });
}

test('templates page and template library render the same card system',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=library&lang=en');
  await expect(page.locator('.lib-card[data-source=starter]').first()).toBeVisible();
  const library=await look(page);
  await page.goto('/app/settings?section=templates&lang=en');
  await expect(page.locator('.lib-card[data-source=starter]').first()).toBeVisible();
  expect(await look(page)).toEqual(library);
  // Synced Meta templates keep their status; a template in another language stays listed ("Other").
  await page.locator('[data-f=kind]').selectOption('synced');
  const synced=page.locator('.lib-card[data-source=synced]');
  await expect(synced).toHaveCount(3);
  await expect(synced.first().locator('.lib-chips .status')).toBeVisible();
});

test('a card keeps its size when hovered, focused and showing variable meanings',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=templates&lang=en');
  const card=page.locator('.lib-card[data-source=starter]').filter({has:page.locator('mark.tpl-var')}).first();
  await card.scrollIntoViewIfNeeded();
  const rest=await card.boundingBox();
  await card.locator('.lib-preview').hover();
  await expect(card).toHaveAttribute('data-shown','true');
  expect(await card.boundingBox()).toEqual(rest);
  await page.mouse.move(0,0);
  await card.locator('.lib-use').focus();
  await expect(card).toHaveAttribute('data-shown','true');
  expect(await card.boundingBox()).toEqual(rest);
});

test('filters, clear, counts, empty state and the card action',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=templates&lang=en');
  const cards=page.locator('.lib-card'), count=page.locator('.lib-count');
  await expect(cards.first()).toBeVisible();
  const total=await cards.count();
  await expect(count).toHaveText(`${total} of ${total} templates`);
  const clear=page.locator('.lib-summary [data-clear]');
  await expect(clear).toBeHidden();
  await page.locator('[data-f=category]').selectOption('MARKETING');
  const marketing=await cards.count();
  expect(marketing).toBeGreaterThan(0);
  expect(marketing).toBeLessThan(total);
  await expect(count).toHaveText(`${marketing} of ${total} templates`);
  await expect(clear).toBeVisible();
  await page.getByRole('searchbox').fill('zz-no-such-template');
  await expect(cards).toHaveCount(0);
  await expect(page.locator('.lib-cards .lib-none')).toContainText('No matching templates');
  await clear.click();
  await expect(cards).toHaveCount(total);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page.locator('[data-f=category]')).toHaveValue('');
  await expect(clear).toBeHidden();
  // The values filter of the management page.
  await page.locator('[data-f=vars]').selectOption('3+');
  expect(await cards.count()).toBeLessThan(total);
  await clear.click();

  const starter=page.locator('.lib-card[data-key="starter:viewing_confirmation"]');
  await starter.getByRole('button',{name:/Use template/}).click();
  const editor=page.getByRole('dialog');
  await expect(editor).toBeVisible();
  await expect(editor.locator('[data-d=body]')).toHaveValue(/\{\{1\}\}/);
});

for (const theme of ['light','dark']) test(`the templates page passes WCAG 2.2 AA at rest (${theme}, ar)`,async({page,baseURL})=>{
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:theme});
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=templates&lang=ar');
  await expect(page.locator('.lib-card').first()).toBeVisible();
  if ((await page.locator('html').getAttribute('data-theme'))!==theme) await page.locator('.theme-control').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  const result=await new AxeBuilder({page}).include('#settings-panel').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(result.violations.map(v=>v.id+': '+v.nodes.length)).toEqual([]);
});
