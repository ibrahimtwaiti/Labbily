const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

// Provider home (docs/superpowers/specs/2026-12-18-provider-dashboard-design.md). Aggregates: tests/test_provider_dashboard.py.
const signIn=async(page,baseURL)=>{
  const result=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'ui@example.test',password:'ui-only-long-password'}});
  expect(result.ok()).toBeTruthy();
};

for (const lang of ['en','ar']) {
  test('provider home shows attention, figures, trend and companies in '+lang,async({page,baseURL})=>{
    await signIn(page,baseURL);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto('/provider/overview?lang='+lang);
    const home=page.locator('.pd-home');
    await expect(home).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
    await expect(home.locator('.pd-attn')).toHaveCount(5);
    await expect(home.locator('[data-kpi]')).toHaveCount(4);
    await expect(home.locator('[data-kpi] svg.pd-spark')).toHaveCount(4);
    await expect(home.locator('.pd-trend svg.pd-chart')).toBeVisible();
    await expect(home.locator('.pd-ring li')).toHaveCount(4);
    await expect(home.locator('.pd-companies tbody tr').filter({hasText:'Service QA'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

test('the period switch refetches and the attention items open their pages',async({page,baseURL})=>{
  await signIn(page,baseURL);
  await page.goto('/provider/overview?lang=en');
  const period=page.getByRole('group',{name:'Period'});
  await expect(period.getByRole('button',{name:'30 days'})).toHaveAttribute('aria-pressed','true');
  const request=page.waitForRequest(r=>r.url().includes('/api/admin/dashboard?days=7'));
  await period.getByRole('button',{name:'7 days'}).click();
  await request;
  await expect(page.getByRole('group',{name:'Period'}).getByRole('button',{name:'7 days'})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('group',{name:'Period'}).getByRole('button',{name:'7 days'})).toBeFocused();
  await page.reload();
  await expect(page.getByRole('group',{name:'Period'}).getByRole('button',{name:'7 days'})).toHaveAttribute('aria-pressed','true');
  await page.locator('.pd-attn[data-attention=operations]').click();
  await expect(page).toHaveURL(/\/provider\/operations/);
});

test('provider menu is grouped and the home passes axe',async({page,baseURL})=>{
  await signIn(page,baseURL);
  await page.goto('/provider/overview?lang=en');
  await expect(page.locator('.pd-home')).toBeVisible();
  const groups=await page.locator('#workspace-nav .ws-nav-group').evaluateAll(nodes=>nodes.map(group=>
    [...group.querySelectorAll('a')].map(link=>link.dataset.nav)));
  expect(groups).toEqual([['overview'],['tenants','requests','support','projects'],['integrations','metadata','agentpolicy'],['commerce'],['operations','privacyops','audit','content']]);
  await expect(page.locator('.ws-nav-more')).toHaveCount(0);
  const result=await new AxeBuilder({page}).include('#main').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target).join(' | '))).toEqual([]);
});
