const {test,expect}=require('./fixture.cjs');

// The service provider decides which companies see Meta direct and Zernio. Hiding Meta removes new Meta connections
// only; existing accounts keep working (server tests: tests/test_channel_visibility.py).
const login=async(page,baseURL,email,password)=>{
  const result=await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email,password}});
  expect(result.ok()).toBeTruthy();
  return (await (await page.request.get('/api/me')).json()).csrf;
};
const provider=(page,baseURL)=>login(page,baseURL,'ui@example.test','ui-only-long-password');

test('the provider limits Meta direct to selected companies or none',async({page,baseURL})=>{
  const csrf=await provider(page,baseURL);
  try {
    await page.goto('/provider/integrations?lang=en');
    const card=page.locator('section.visibility-card');
    await expect(card.getByRole('heading',{name:'Channel visibility'})).toBeVisible();
    const meta=card.locator('[data-visibility=meta]'),zernio=card.locator('[data-visibility=zernio]');
    await expect(meta).toContainText('Direct Meta connection');
    await expect(zernio).toContainText('Provider channels via Zernio');
    await expect(meta.locator('.channel-logo').first()).toBeVisible();
    await expect(meta.getByRole('button',{name:'All companies'})).toHaveAttribute('aria-pressed','true');
    await expect(meta.locator('.visibility-tenants')).toHaveCount(0);

    await meta.getByRole('button',{name:'Selected companies'}).click();
    await meta.getByRole('checkbox',{name:'Service QA'}).check();
    await card.getByRole('button',{name:'Save visibility'}).click();
    await expect(page.locator('#toast')).toContainText('Visibility saved');
    await page.reload();
    await expect(meta.getByRole('button',{name:'Selected companies'})).toHaveAttribute('aria-pressed','true');
    await expect(meta.getByRole('checkbox',{name:'Service QA'})).toBeChecked();

    await meta.getByRole('button',{name:'No companies'}).click();
    await card.getByRole('button',{name:'Save visibility'}).click();
    await expect(page.locator('#toast')).toContainText('Visibility saved');

    // The company keeps its WhatsApp account but gets no new Meta connection actions.
    await page.context().clearCookies();
    await login(page,baseURL,'meta@example.test','service-test-password');
    await page.goto('/app/channels?lang=en');
    await expect(page.locator('.app-row[data-app=whatsapp] [data-linked=whatsapp]')).toBeVisible();
    await expect(page.locator('[data-connect]')).toHaveCount(0);
  } finally {
    await page.context().clearCookies();
    const again=await provider(page,baseURL);
    const reset=await page.request.put('/api/admin/channel-visibility',{headers:{Origin:baseURL,'X-CSRF-Token':again},data:{meta:{mode:'all',tenants:[]}}});
    expect(reset.ok()).toBeTruthy();
  }
});

test('Zernio cannot be changed where the simulation is not allowed',async({page,baseURL})=>{
  await provider(page,baseURL);
  await page.route('**/api/admin/channel-visibility',async route=>{
    if(route.request().method()!=='GET')return route.fallback();
    const response=await route.fetch(),data=await response.json();
    await route.fulfill({response,json:{...data,zernio:{...data.zernio,available:false}}});
  });
  await page.goto('/provider/integrations?lang=en');
  const zernio=page.locator('section.visibility-card [data-visibility=zernio]');
  await expect(zernio).toContainText('Available in the local simulation only');
  for (const name of ['All companies','Selected companies','No companies'])
    await expect(zernio.getByRole('button',{name})).toBeDisabled();
});
