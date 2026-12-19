const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
const atRest=page=>page.locator('#main').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity&&a.effect?.target?.checkVisibility?.()!==false).map(a=>a.finished)));
// P15.3 B plans catalogue (docs/superpowers/specs/2026-12-19-provider-plan-catalogue-design.md). API rules: tests/test_plan_catalogue.py.
const signIn=async(page,baseURL)=>{
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'ui@example.test',password:'ui-only-long-password'}})).ok()).toBeTruthy();
  return (await (await page.request.get('/api/me')).json()).csrf;
};

test('the provider builds a plan with the live preview, sees yearly prices, archives and restores it',async({page,baseURL})=>{
  await signIn(page,baseURL);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const name='Catalogue '+test.info().project.name;
  await page.goto('/provider/commerce?lang=en');
  await page.locator('#new-plan').click();
  const dialog=page.locator('dialog[open]');
  await dialog.locator('[name=name]').fill(name);
  await dialog.locator('[name=description]').fill('For a full sales team');
  await dialog.locator('[name=monthly]').fill('299');
  await dialog.locator('[name=yearly]').fill('239');
  await expect(dialog.locator('#pl-saving')).toHaveText('Yearly saving 20%');
  await dialog.locator('#pl-feature').fill('WhatsApp campaigns');await dialog.locator('#pl-feature').press('Enter');
  await dialog.locator('#pl-feature').fill('AI agent');await dialog.locator('#pl-feature-add').click();
  await expect(dialog.locator('#pl-chips li')).toHaveCount(2);
  await dialog.getByRole('button',{name:'Remove AI agent'}).click();
  await expect(dialog.locator('#pl-chips li')).toHaveCount(1);
  await dialog.locator('[name=currency]').selectOption('USD');
  await expect(dialog.locator('#pl-preview .pl-price small')).toContainText('$');
  await dialog.locator('[name=featured]').check();
  await expect(dialog.locator('#pl-preview .pl-pop')).toContainText(name);
  await expect(dialog.locator('#pl-preview .pl-price b')).toHaveText('239');
  await dialog.locator('button[type=submit]').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  const card=page.locator('.pl-grid .pl-card',{hasText:name});
  await expect(card).toHaveClass(/pl-pop/);
  await expect(card.locator('.pl-features li')).toHaveText(['WhatsApp campaigns']);
  await expect(card.locator('.pl-price b')).toHaveText('239');
  await expect(card.locator('.pl-billed')).toContainText('2,868');
  await expect(card.locator('.pl-price small')).toContainText('$');
  await page.locator('[data-period=month]').click();
  await expect(card.locator('.pl-price b')).toHaveText('299');
  await expect(card.locator('.pl-price s')).toHaveCount(0);
  await card.locator('[data-plan-archive]').click();
  await page.getByRole('button',{name:'Archive',exact:true}).last().click();
  await expect(page.locator('.pl-archived li',{hasText:name})).toBeVisible();
  await expect(page.locator('.pl-grid .pl-card',{hasText:name})).toHaveCount(0);
  await page.locator('.pl-archived li',{hasText:name}).locator('[data-plan-restore]').click();
  await expect(page.locator('.pl-grid .pl-card',{hasText:name})).toBeVisible();
  expect(errors).toEqual([]);
});

for (const lang of ['ar','en']) {
  test('plans catalogue and editor pass axe and keep page width in '+lang,async({page,baseURL})=>{
    const csrf=await signIn(page,baseURL);
    await page.request.post('/api/admin/commerce/plans',{headers:{Origin:baseURL,'X-CSRF-Token':csrf},data:{name:'Axe '+lang+' '+test.info().project.name,currency:'SAR',monthly_amount_minor:9900,yearly_monthly_minor:7900,message_limit:100,features:['Unified inbox']}});
    await page.goto('/provider/commerce?lang='+lang);
    await expect(page.locator('.pl-card').first()).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
    await atRest(page);
    expect((await new AxeBuilder({page}).include('#main').analyze()).violations).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    await page.locator('[data-plan-edit]').first().click();
    await expect(page.locator('dialog[open] #pl-preview .pl-card')).toBeVisible();
    await page.locator('dialog[open]').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished)));
    expect((await new AxeBuilder({page}).include('dialog[open]').analyze()).violations).toEqual([]);
  });
}
