const {test,expect} = require('./fixture.cjs');

for (const lang of ['ar','en']) {
  test(`marketing surfaces, walkthrough and keyboard in ${lang}`, async ({page}) => {
    const arabic = lang==='ar';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({colorScheme:'light',reducedMotion:'reduce'});
    await page.setViewportSize({width:360,height:820});
    await page.goto('/?lang='+lang);
    const hero = page.locator('.conversation-hero');
    await expect(hero.getByRole('heading',{level:1})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir',arabic?'rtl':'ltr');
    const menu = page.locator('#menu-toggle');
    await menu.click();
    await expect(page.locator('#public-nav .mobile-signin')).toBeVisible();
    await page.locator('#public-nav a').first().focus();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();

    const api = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname.startsWith('/api/')) api.push(request.url());
    });
    await hero.locator('.hero-secondary').click();
    const demo = page.locator('#product-demo');
    await expect(demo).toBeFocused();
    await expect(page).toHaveURL(/#product-demo$/);
    const steps = demo.locator('.journey-tabs button');
    await steps.first().focus();
    await page.keyboard.press(arabic?'ArrowLeft':'ArrowRight');
    await expect(steps.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(steps.nth(1)).toHaveAttribute('aria-pressed','true');
    await expect(demo.locator('h3')).toHaveText(arabic?'رجوع إلى سياسة التوصيل المعتمدة':'Look up the approved delivery policy');
    await demo.locator('#journey-play').click();
    await expect(steps.nth(2)).toHaveAttribute('aria-pressed','true');
    await steps.last().click();
    await expect(demo.locator('h3')).toHaveText(arabic?'نتيجة الحالة التجريبية':'Example outcome');
    await demo.locator('#journey-reset').click();
    await expect(steps.first()).toHaveAttribute('aria-pressed','true');
    expect(api).toEqual([]);

    const bento = page.locator('#benefits .marketing-bento');
    await expect(bento.locator('.benefit')).toHaveCount(8);
    await expect(bento.locator('[data-status=planned]')).toBeVisible();
    for (const width of [360,390,768,1024,1440]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}px`).toBeTruthy();
    }
    await page.locator('.theme-control').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await bento.locator('a[href="/services/ai-agents"]').click();
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('main [data-status=limited]').first()).toBeVisible();
    await expect(page.locator('main a[href="/request?service=ai-agents"]').first()).toBeVisible();
    for (const path of ['/platform','/pricing','/faq','/how-it-works','/about','/privacy','/terms']) {
      const response = await page.goto(path+'?lang='+lang);
      expect(response.ok(),path).toBe(true);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('header #public-nav a[href="/pricing"]')).toBeVisible();
      await expect(page.locator('footer [href="/privacy"]')).toBeVisible();
      if (!arabic) expect(await page.locator('main').innerText(),path).not.toMatch(/[\u0600-\u06ff]/);
    }
    await page.goto('/faq?lang='+lang);
    const question = page.locator('.faq summary').last();
    await question.focus();
    await page.keyboard.press('Enter');
    await expect(question.locator('..')).toHaveAttribute('open','');
    expect(errors).toEqual([]);
  });
}

test('walkthrough plays, pauses offscreen and restarts without a business API', async ({page}) => {
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.clock.install();
  await page.goto('/?lang=en');
  const player = page.locator('.journey-player');
  const advance = player.locator('#journey-play');
  const selected = player.locator('.journey-tabs [aria-pressed=true]');
  await advance.scrollIntoViewIfNeeded();
  await advance.click();
  await expect(advance).toHaveText('Pause');
  await page.clock.runFor(2750);
  await expect(selected).toHaveText('Knowledge');
  await page.evaluate(() => window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
  await page.clock.runFor(3000);
  await expect(selected).toHaveText('Knowledge');
  await advance.scrollIntoViewIfNeeded();
  await page.clock.runFor(3000);
  await expect(selected).toHaveText('Draft');
  await advance.click();
  await page.clock.runFor(3000);
  await expect(selected).toHaveText('Draft');
  await player.locator('#journey-step-6').click();
  await expect(advance).toHaveText('Replay walkthrough');
  await advance.click();
  await expect(selected).toHaveText('Receive');
});

test('pricing discloses the provider plan policy and recovers from an unavailable list', async ({page}) => {
  let failed = true, signup = false;
  await page.route('**/api/public/plans',route => {
    if (failed) return route.fulfill({status:503,json:{detail:'unavailable'}});
    return route.fulfill({json:{signup_enabled:signup, payment_collection_enabled:false, plans:[
      {name:'Trial workflow',currency:'SAR',monthly_amount_minor:12345,limits:{seats:3,channels:2},message_limit:200}
    ]}});
  });
  await page.goto('/pricing?lang=en');
  await expect(page.locator('main a[href="/request"]')).toBeVisible();
  await expect(page.locator('#published-plans [role=alert]')).toBeVisible();
  failed = false;
  await page.locator('#retry-plans').click();
  await expect(page.locator('#published-plans')).toContainText('Trial workflow');
  await expect(page.locator('.plan-price')).toContainText('123.45');
  await expect(page.locator('#published-plans a[href="/signup"]')).toHaveCount(0);
  signup = true;
  await page.reload();
  await expect(page.locator('#published-plans a[href="/signup"]')).toBeVisible();
});
