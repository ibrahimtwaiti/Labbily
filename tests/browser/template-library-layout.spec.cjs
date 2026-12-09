const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

// P10-R R2: every filtered template renders as a readable card with an inline preview, at phone, tablet, laptop and
// wide widths, in Arabic and English. The collapse this guards against: the sender's `.tpl-stage {grid-area:stage}`
// matched the library preview and squeezed the card column to 0-52 px (P10-R/INTAKE.md).
async function signIn(page,baseURL){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const csrf=(await (await page.request.get('/api/me')).json()).csrf;
  expect((await page.request.post('/api/__test__/template-fixture',{headers:{Origin:baseURL,'X-CSRF-Token':csrf},data:{}})).ok()).toBe(true);
}
const geometry=page=>page.evaluate(()=>{
  const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom}};
  const cards=[...document.querySelectorAll('.tpl-card')];
  return {
    overflow:document.documentElement.scrollWidth-innerWidth,
    body:box(document.querySelector('.tpl-lib-body')),
    cards:cards.map(c=>({...box(c),main:box(c.querySelector('.tpl-card-main')),titleSize:parseFloat(getComputedStyle(c.querySelector('.tpl-card-title')).fontSize),
      preview:!!c.querySelector('.tpl-card-preview .tpl-bubble'),vars:c.querySelectorAll('.tpl-card-preview mark.tpl-var').length})),
    stage:box(document.querySelector('.tpl-lib-stage')),
  };
});

for (const lang of ['ar','en']) for (const width of [390,768,1440,1920]) {
  test(`cards stay readable with inline previews at ${width}px in ${lang}`,async({page,baseURL})=>{
    await page.setViewportSize({width,height:900});
    await signIn(page,baseURL);
    await page.goto(`/app/settings?section=templates&lang=${lang}`);
    await expect(page.locator('.tpl-card').first()).toBeVisible();
    const g=await geometry(page);
    expect(g.overflow).toBeLessThanOrEqual(1);
    expect(g.cards.length).toBeGreaterThan(30);
    // Every card is at least 240 px wide (or the whole column on a phone) and its title is legible.
    const minimum=Math.min(240,g.body.w-2);
    for (const c of g.cards) {
      expect(c.w).toBeGreaterThanOrEqual(minimum);
      expect(c.main.w).toBeGreaterThan(Math.min(200,c.w-2));
      expect(c.titleSize).toBeGreaterThanOrEqual(13);
      expect(c.preview).toBe(true);
    }
    // Starters show their variables highlighted in the inline preview.
    expect(g.cards.filter(c=>c.vars>0).length).toBeGreaterThan(20);
    // Wide enough for two cards: they share rows instead of one long column.
    if (g.body.w>=800) expect(new Set(g.cards.slice(0,6).map(c=>Math.round(c.y))).size).toBeLessThan(6);
    // From 1440 px the preview panel sits beside the cards, at the top, not after them.
    if (width>=1440) {
      expect(g.stage.y).toBeLessThan(g.cards[0].bottom);
      expect(g.stage.w).toBeGreaterThanOrEqual(260);
    }
  });
}

test('filters, clear, counts, empty state, stars and the card action',async({page,baseURL})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=templates&lang=en');
  const cards=page.locator('.tpl-card'), count=page.locator('.tpl-count');
  await expect(cards.first()).toBeVisible();
  const total=await cards.count();
  await expect(count).toHaveText(`${total} of ${total} templates`);
  const clear=page.getByRole('button',{name:'Clear filters'});
  await expect(clear).toBeHidden();
  await page.locator('[data-f=category]').selectOption('MARKETING');
  const marketing=await cards.count();
  expect(marketing).toBeGreaterThan(0);
  expect(marketing).toBeLessThan(total);
  await expect(count).toHaveText(`${marketing} of ${total} templates`);
  await expect(clear).toBeVisible();
  await page.getByRole('searchbox').fill('zz-no-such-template');
  await expect(cards).toHaveCount(0);
  await expect(page.locator('.tpl-cards .tpl-none')).toContainText('No matching templates');
  await clear.click();
  await expect(cards).toHaveCount(total);
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await expect(page.locator('[data-f=category]')).toHaveValue('');
  await expect(clear).toBeHidden();

  // The card's own action opens the same draft editor as the preview panel.
  const starter=cards.filter({has:page.locator('[data-key="starter:viewing_confirmation"]')});
  await starter.getByRole('button',{name:/Use as a draft/}).click();
  const editor=page.getByRole('dialog');
  await expect(editor).toBeVisible();
  await expect(editor.locator('[data-d=body]')).toHaveValue(/\{\{1\}\}/);
});

for (const theme of ['light','dark']) test(`the library passes WCAG 2.2 AA at rest (${theme}, ar)`,async({page,baseURL})=>{
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:theme});
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=templates&lang=ar');
  await expect(page.locator('.tpl-card').first()).toBeVisible();
  if ((await page.locator('html').getAttribute('data-theme'))!==theme) await page.locator('.theme-control').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
  await page.locator('.tpl-card-main').first().click();
  const result=await new AxeBuilder({page}).include('.tpl-workspace').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(result.violations.map(v=>v.id+': '+v.nodes.length)).toEqual([]);
});
