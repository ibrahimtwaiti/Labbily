const {test,expect}=require('./fixture.cjs');

// UX reset rollout (R02, superseding P10-R R3 tabs): the overview is grouped and searchable; every section sits in the
// contextual settings menu beside the icon rail (no horizontal section tabs); deep links and history keep working;
// unsaved edits ask before leaving.
async function signIn(page,lang='en'){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill('controls@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app');
}

test('the overview is grouped and searchable, and a section sits in the settings menu without tabs',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await signIn(page);
  await page.goto('/app/settings?lang=en');
  const tiles=page.locator('.settings-tile:visible');
  await expect(tiles.first()).toBeVisible();
  const total=await tiles.count();
  expect(total).toBeGreaterThan(15);
  const search=page.getByRole('searchbox',{name:'Search settings'});
  await search.fill('tag');
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first()).toHaveAttribute('href',/section=tags/);
  await search.fill('zzz-nothing');
  await expect(tiles).toHaveCount(0);
  await expect(page.getByRole('status').filter({hasText:'No setting matches'})).toBeVisible();
  await search.fill('');
  await expect(tiles).toHaveCount(total);

  // Keyboard: the first tile of the Contacts group opens its section.
  await page.locator('.settings-tile[href*="section=stages"]').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/section=stages/);
  await expect(page.locator('.cx-head h1')).toHaveText('Contact stages');
  await expect(page.locator('#settings-navigation, .settings-tabs, .settings-crumbs')).toHaveCount(0);
  const menu=page.getByRole('navigation',{name:'Settings menu'});
  const group=menu.locator('.cx-group').filter({has:page.locator('button',{hasText:'Contacts'})});
  await expect(group.locator('button')).toHaveAttribute('aria-expanded','true');
  await expect(group.locator('.cx-sub a')).toHaveText(['Contact stages','Custom contact fields','Tags','Lead forms']);
  await expect(menu.locator('[aria-current=page]')).toHaveText('Contact stages');
  await group.getByRole('link',{name:'Tags'}).click();
  await expect(page).toHaveURL(/section=tags/);
  await expect(menu.locator('[aria-current=page]')).toHaveText('Tags');
  await page.goBack();
  await expect(menu.locator('[aria-current=page]')).toHaveText('Contact stages');
  await page.locator('.cx-back').click();
  await expect(page.locator('.settings-tile').first()).toBeVisible();
  await expect(page.locator('.cx-back')).toBeHidden();
  await expect(menu.locator('[aria-current=page]')).toHaveText('Home');
});

test('leaving a section with unsaved edits asks first',async({page})=>{
  await signIn(page);
  await page.goto('/app/settings?section=organization&lang=en');
  const form=page.locator('#settings-panel form').first();
  await expect(form).toBeVisible();
  await form.locator('input:not([type=hidden])').first().fill('Unsaved name');
  // UX pilot: Organization / General navigates through the settings menu beside the rail.
  // Below 1024px the menu opens from its button in the page header.
  const menu=page.getByRole('navigation',{name:'Settings menu'});
  const members=async()=>{if(!(await menu.isVisible()))await page.locator('[data-cx-open]').click();await menu.getByRole('link',{name:'Members'}).click()};
  await members();
  const confirm=page.getByRole('alertdialog',{name:'You have unsaved changes'});
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button',{name:'Stay on this page'}).click();
  await expect(page).toHaveURL(/section=organization/);
  await members();
  await page.getByRole('alertdialog',{name:'You have unsaved changes'}).getByRole('button',{name:'Leave without saving'}).click();
  await expect(page).toHaveURL(/section=members/);
});

for (const lang of ['ar','en']) for (const width of [390,768,1440]) test(`settings fit at ${width}px in ${lang}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await signIn(page,lang);
  for (const section of ['','tags','templates']) {
    await page.goto('/app/settings?lang='+lang+(section?'&section='+section:''));
    await expect(page.locator('.cx-head h1')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  // WhatsApp templates is a wide page: it uses the content width beside the settings menu.
  const {panel,content}=await page.evaluate(()=>{
    const main=document.querySelector('.cx-content'),style=getComputedStyle(main);
    return {panel:document.querySelector('#settings-panel').getBoundingClientRect().width,
            content:main.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd)};
  });
  expect(panel).toBeGreaterThanOrEqual(content-2);
});
