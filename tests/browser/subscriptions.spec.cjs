const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
// P15.3 B step 2 subscriptions table (docs/superpowers/specs/2026-12-19-provider-subscriptions-design.md). API rules: tests/test_subscriptions_table.py.
const seed=async(page,baseURL)=>{
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'ui@example.test',password:'ui-only-long-password'}})).ok()).toBeTruthy();
  const csrf=(await (await page.request.get('/api/me')).json()).csrf;
  const headers={Origin:baseURL,'X-CSRF-Token':csrf};
  const plan=async data=>{const r=await page.request.post('/api/admin/commerce/plans',{headers,data:{currency:'SAR',...data}});expect(r.ok()).toBeTruthy();return (await r.json()).id};
  await plan({name:'Solo seat',monthly_amount_minor:9900,message_limit:2000,limits:{seats:1,channels:1,meta_accounts:1}});
  await plan({name:'Team growth',monthly_amount_minor:29900,yearly_monthly_minor:23900,message_limit:10000,limits:{seats:10,channels:5}});
};
const openSubs=async(page,lang='en')=>{await page.goto('/provider/commerce?lang='+lang);await page.locator('[data-pl-tab=subs]').click();await expect(page.locator('#sb-rows tr').first()).toBeVisible()};

test('the provider assigns a yearly plan, is blocked from a plan below usage, and filters the table',async({page,baseURL})=>{
  await seed(page,baseURL);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await openSubs(page);
  const row=page.locator('#sb-rows tr').filter({hasText:'ui-service'});
  await row.locator('[data-sb-change]').click();
  const dialog=page.locator('dialog[open]');
  await dialog.locator('.sb-opt').filter({hasText:'Team growth'}).click();
  await dialog.locator('#sb-cycle .sb-seg-opt').filter({hasText:'Yearly'}).click();
  await expect(dialog.locator('#sb-price')).toContainText('2,868 SAR a year');
  await expect(dialog.locator('#sb-block')).toBeHidden();
  await dialog.locator('button[type=submit]').click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  // The re-render keeps the Subscriptions tab open.
  await expect(page.locator('[data-pl-tab=subs]')).toHaveAttribute('aria-pressed','true');
  await expect(row).toContainText('Team growth');await expect(row).toContainText('yearly');
  await row.locator('[data-sb-change]').click();
  await expect(dialog.locator('.sb-opt').filter({hasText:'Team growth'})).toContainText('Current');
  await dialog.locator('.sb-opt').filter({hasText:'Solo seat'}).click();
  await expect(dialog.locator('#sb-block')).toBeVisible();
  await expect(dialog.locator('#sb-block')).toContainText('Seats');
  await expect(dialog.locator('button[type=submit]')).toBeDisabled();
  // No yearly price on this plan: the yearly choice is off and the cycle falls back to monthly.
  await expect(dialog.locator('[name=billing_cycle][value=yearly]')).toBeDisabled();
  await expect(dialog.locator('[name=billing_cycle][value=monthly]')).toBeChecked();
  expect((await new AxeBuilder({page}).include('dialog[open]').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await page.locator('dialog.v3-confirm[open]').getByRole('button',{name:'Discard'}).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.locator('[data-sb-tab=none]').click();
  await expect(page.locator('#sb-rows')).not.toContainText('ui-service');
  await page.locator('[data-sb-tab=all]').click();
  await page.locator('#sb-search').fill('no-such-company');
  await expect(page.locator('#sb-rows')).toContainText('No matching companies');
  await page.locator('#sb-search').fill('ui-serv');
  await expect(page.locator('#sb-rows tr')).toHaveCount(1);
  await page.locator('#sb-search').fill('');
  await page.locator('#sb-plan').selectOption('Team growth');
  await expect(page.locator('#sb-rows tr')).toHaveCount(1);
  // The company name opens its sandbox billing below the table.
  await row.locator('[data-sb-company]').click();
  await expect(page.locator('#provider-billing-snapshot')).toBeVisible();
  expect(errors).toEqual([]);
});

for(const lang of ['ar','en'])test('subscriptions table passes axe and fits the page in '+lang,async({page,baseURL})=>{
  await seed(page,baseURL);
  await openSubs(page,lang);
  expect((await new AxeBuilder({page}).include('#main').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
