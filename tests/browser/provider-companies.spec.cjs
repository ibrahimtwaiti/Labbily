const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
// axe scans at rest: wait for the page's entrance animations (finite, rendered) to finish (QUALITY-AUDIT: animated state is never scanned).
const atRest=page=>page.locator('#main').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity&&a.effect?.target?.checkVisibility?.()!==false).map(a=>a.finished)));

// Provider companies page (docs/superpowers/specs/2026-12-18-provider-companies-design.md). Aggregates: tests/test_provider_companies.py.
const signIn=async(page,baseURL)=>{
  const result=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'ui@example.test',password:'ui-only-long-password'}});
  expect(result.ok()).toBeTruthy();
};

for (const lang of ['en','ar']) {
  test('companies list renders summary, status tabs and rows in '+lang,async({page,baseURL})=>{
    await signIn(page,baseURL);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto('/provider/tenants?lang='+lang);
    await expect(page.locator('.pc-sum')).toHaveCount(4);
    await expect(page.locator('[data-pc-tab]')).toHaveCount(5);
    await expect(page.locator('[data-pc-tab="all"]')).toHaveAttribute('aria-pressed','true');
    const row=page.locator('#pc-rows tr').filter({hasText:'Service QA'});
    await expect(row).toBeVisible();
    await expect(row.locator('svg.pc-spark')).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

test('search, status tabs and plan filter narrow the list',async({page,baseURL})=>{
  await signIn(page,baseURL);
  await page.goto('/provider/tenants?lang=en');
  const rows=page.locator('#pc-rows tr');
  await expect(rows.filter({hasText:'Service QA'})).toBeVisible();
  await page.getByRole('searchbox',{name:'Search by company name or ID'}).fill('no-such-company');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveText('No matching companies');
  await expect(page.locator('#pc-foot')).toContainText('Showing 0 of');
  await page.getByRole('searchbox',{name:'Search by company name or ID'}).fill('ui-serv');
  await expect(rows.filter({hasText:'Service QA'})).toBeVisible();
  await page.locator('[data-pc-tab="suspended"]').click();
  await expect(page.locator('[data-pc-tab="suspended"]')).toHaveAttribute('aria-pressed','true');
  await expect(rows.filter({hasText:'Service QA'})).toHaveCount(0);
  await page.locator('[data-pc-tab="all"]').click();
  await page.getByRole('combobox',{name:/^Plan/}).click();
  await page.getByRole('option',{name:'No subscription'}).click();
  await expect(page.locator('#pc-plan')).toHaveValue('-');
  await expect(rows.filter({hasText:'Service QA'})).toBeVisible();
});

test('a row opens the company page with header, figures and tabs',async({page,baseURL})=>{
  await signIn(page,baseURL);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/provider/tenants?lang=en');
  await page.locator('#pc-rows tr').filter({hasText:'Service QA'}).locator('td').first().click();
  await expect(page).toHaveURL(/company=ui-service/);
  await expect(page.getByRole('heading',{level:1})).toContainText('Service QA');
  await expect(page.locator('.pc-figures > div')).toHaveCount(4);
  const tabs=page.getByRole('tablist',{name:'Company sections'});
  await expect(tabs.getByRole('tab')).toHaveCount(6);
  await expect(tabs.getByRole('tab',{name:'Overview'})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#pc-panel')).toContainText('WhatsApp');
  await tabs.getByRole('tab',{name:'Overview'}).focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab',{name:'Users and roles'})).toBeFocused();
  await expect(tabs.getByRole('tab',{name:'Users and roles'})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#pc-panel')).toContainText('service@example.test');
  await page.getByRole('button',{name:'Manage users'}).click();
  await expect(page.getByRole('dialog')).toContainText('service@example.test');
  await page.getByRole('dialog').getByRole('button',{name:'Close'}).click();
  await tabs.getByRole('tab',{name:'Subscription and usage'}).click();
  await expect(page).toHaveURL(/tab=subscription/);
  await page.reload();
  await expect(page.getByRole('tablist',{name:'Company sections'}).getByRole('tab',{name:'Subscription and usage'})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#pc-panel progress')).not.toHaveCount(0);
  await tabs.getByRole('tab',{name:'AI'}).click();
  await expect(page.locator('#pc-panel').getByRole('link',{name:'AI limits'})).toHaveAttribute('href',/agentpolicy\?.*workspace=ui-service/);
  await page.getByRole('link',{name:'All companies'}).click();
  await expect(page.locator('.pc-summary')).toBeVisible();
  expect(errors).toEqual([]);
});

test('an unknown company shows an error instead of a broken page',async({page,baseURL})=>{
  await signIn(page,baseURL);
  const response=page.waitForResponse(r=>r.url().includes('/api/admin/companies/missing'));
  await page.goto('/provider/tenants?lang=en&company=missing');
  expect((await response).status()).toBe(404);
  await expect(page.locator('.pc-head')).toHaveCount(0);
});

for (const lang of ['en','ar']) {
  test('companies list and company page have no axe violations in '+lang,async({page,baseURL})=>{
    await signIn(page,baseURL);
    for (const path of ['/provider/tenants?lang='+lang,'/provider/tenants?lang='+lang+'&company=ui-service']) {
      await page.goto(path);
      await expect(page.locator('.pc-page')).toBeVisible();
      await atRest(page);
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
      expect(result.violations.map(v=>v.id+': '+v.nodes.length)).toEqual([]);
    }
  });
}

test('a slow users response does not replace a section opened after it',async({page,baseURL})=>{
  await signIn(page,baseURL);
  let release;const held=new Promise(resolve=>{release=resolve});
  await page.route(/\/api\/admin\/workspaces\/ui-service\/members$/,async route=>{await held;await route.continue()});
  await page.goto('/provider/tenants?lang=en&company=ui-service');
  const tabs=page.getByRole('tablist',{name:'Company sections'});
  const members=page.waitForResponse(r=>r.url().endsWith('/members'));
  await tabs.getByRole('tab',{name:'Users and roles'}).click();
  await tabs.getByRole('tab',{name:'Subscription and usage'}).click();
  release();await members;
  await page.waitForTimeout(200);
  await expect(page.locator('#pc-panel')).toContainText('Subscription and limits');
  await expect(page.locator('#pc-panel')).not.toContainText('Users and roles');
});
