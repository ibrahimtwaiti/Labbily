const {test, expect} = require('./fixture.cjs');

test.use({smoothScroll:true});
for (const lang of ['ar','en']) for (const motion of ['no-preference','reduce']) {
  test(`P13 intake keyboard baseline ${lang} ${motion}`, async ({page,baseURL})=>{
    await page.emulateMedia({reducedMotion:motion});
    const login = async email => {
      const response = await page.request.post('/api/auth/login', {
        headers:{Origin:baseURL}, data:{email,password:'service-test-password'}
      });
      expect(response.ok()).toBeTruthy();
    };
    await login('meta@example.test');
    await page.goto('/app/channels?lang='+lang);
    const trigger = page.locator('[data-connect=whatsapp]');
    const search = page.locator('.channel-apps header input');
    await expect(trigger).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
    const term = lang==='ar'?'واتساب':'WhatsApp';
    await search.fill(term);
    const back = page.locator('.connector-header button:visible');
    for(let i=0;i<2;i++){
      await trigger.press('Enter');
      await expect(back).toHaveCount(1);
      await back.press('Enter');
      await expect(trigger).toBeFocused();
      await expect(search).toHaveValue(term);
    }
    await page.context().clearCookies();
    await login('service@example.test');
    await page.goto('/app/inbox?lang='+lang);
    const row = page.locator('.inbox-row').first();
    await expect(row).toBeVisible();
    await page.evaluate(()=>document.fonts.ready);
    const bounds = () => row.evaluate(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return [x+scrollX,y+scrollY,width,height].map(Math.round);
    });
    const initial = await bounds();
    await row.press('Enter');
    const body = page.locator('#service-composer [name=body]');
    await expect(body).toBeVisible();
    await body.fill('QA');
    const emoji = page.locator('.composer-emoji summary');
    for(let i=0;i<3;i++) await emoji.press('Enter');
    await expect(page.locator('.composer-emoji')).toHaveAttribute('open','');
    await expect(body).toHaveValue('QA');
    console.log(JSON.stringify({lang,motion,viewport:page.viewportSize(),initial,selected:await bounds(),
      focus:await emoji.evaluate(el=>el===document.activeElement),
      theme:await page.locator('html').getAttribute('data-theme')}));
  });
}
