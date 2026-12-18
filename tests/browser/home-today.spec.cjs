const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
// axe scans at rest: wait for the page's entrance animations (finite, rendered) to finish (QUALITY-AUDIT: animated state is never scanned).
const atRest=page=>page.locator('#main').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity&&a.effect?.target?.checkVisibility?.()!==false).map(a=>a.finished)));

// P15.4 B: "Your day" on the company Home (docs/superpowers/specs/2026-12-18-company-home-today-design.md).
// Counts and scope: tests/test_home_today.py.
async function signIn(page,lang='en'){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill('meta@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL(/\/app/);
}
const today=(page,edit)=>page.route('**/api/v2/home/today',async route=>{
  const response=await route.fetch(),data=await response.json();edit(data);await route.fulfill({response,json:data});
});

for (const lang of ['en','ar']) {
  test('Your day shows the name, date, team and four own tiles in '+lang,async({page})=>{
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await signIn(page,lang);
    await today(page,d=>{d.conversations={waiting:5,oldest_at:Math.floor(Date.now()/1000)-2520};d.tasks={today:3,overdue:1,next_at:new Date(Date.now()+3600e3).toISOString().slice(0,19)+'Z'};d.notifications={unread:2};d.team={available:6,total:9}});
    await page.goto('/app/overview?lang='+lang);
    const day=page.locator('.yd');
    await expect(day.locator('#yd-name')).toHaveText('Meta QA');
    await expect(day.locator('.yd-tile')).toHaveCount(4);
    await expect(day.locator('[data-yd=conversations] .yd-value')).toHaveText('5');
    await expect(day.locator('[data-yd=conversations] .yd-sub')).toContainText(lang==='en'?'42 minutes ago':'42');
    await expect(day.locator('[data-yd=tasks] .pc-bad')).toContainText('1');
    await expect(day.locator('.yd-team')).toContainText(lang==='en'?'6 of 9 members available now':'6 من 9');
    await expect(day.locator('[data-yd=channels] .yd-logo')).not.toHaveCount(0);
    await expect(day).not.toContainText(lang==='en'?'Good':'مساء');
    // The P11 dashboard still follows the strip.
    await expect(page.locator('.ar-board')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    expect(errors).toEqual([]);
  });
}

test('tiles open their pages and the notifications panel',async({page})=>{
  await signIn(page);
  await page.goto('/app/overview?lang=en');
  await page.locator('[data-yd=notifications]').click();
  await expect(page.locator('#notification-panel')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('[data-yd=tasks]').click();
  await expect(page).toHaveURL(/\/app\/tasks/);
  await page.goto('/app/overview?lang=en');
  await page.locator('[data-yd=conversations]').click();
  await expect(page).toHaveURL(/\/app\/inbox/);
  await page.goto('/app/overview?lang=en');
  await page.locator('[data-yd=channels]').click();
  await expect(page).toHaveURL(/\/app\/channels/);
});

test('Your day has no axe violations at 390px in ar',async({page})=>{
  await page.setViewportSize({width:390,height:900});
  await signIn(page,'ar');
  await page.goto('/app/overview?lang=ar');
  await expect(page.locator('.yd-tile').first()).toBeVisible();
  await atRest(page);
  const result=await new AxeBuilder({page}).include('.yd').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target).join(' '))).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
});

// P15 final review: Your day and the channel alert share one channel-health request.
test('Home asks for channel health once',async({page})=>{
  await signIn(page);
  await page.waitForLoadState('networkidle');   // the landing page after sign-in has its own reads (WebKit was still loading them)
  let calls=0;page.on('request',r=>{if(r.url().includes('/api/v2/channel-health'))calls++});
  await page.goto('/app/overview?lang=en');
  await expect(page.locator('[data-yd=channels]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(calls).toBe(1);
});
