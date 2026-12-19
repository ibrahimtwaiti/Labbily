const {test,expect} = require('./fixture.cjs');

for (const lang of ['ar','en']) {
  test('onboarding progress and goal checklist in '+lang, async ({page, browser, baseURL}) => {
    const arabic=lang==='ar';
    await page.setViewportSize({width:arabic?360:1440,height:900});
    await page.emulateMedia({colorScheme:arabic?'dark':'light'});
    async function signIn(tab) {
      await tab.goto(baseURL+'/app/setup?lang='+lang);
      await tab.locator('#login-form [name=email]').fill('service@example.test');
      await tab.locator('#login-form [name=password]').fill('service-test-password');
      await tab.locator('#login-form button').click();
      await expect(tab.locator('#onboarding-form')).toBeVisible();
    }
    await signIn(page);
    const next=page.locator('#onboarding-next');
    await next.click();
    await expect(page.locator('#onboarding-wizard progress')).toHaveAttribute('value','1');
    await page.locator('[name=country]').fill('Saudi Arabia');
    await next.click();
    await page.locator('[name=activity]').fill('Customer service');
    await page.locator('#onboarding-save').click();
    await expect(page.locator('#toast')).toHaveClass('visible');

    const second=await browser.newContext({baseURL,viewport:{width:390,height:844}});
    try {
      const resumed=await second.newPage();
      await signIn(resumed);
      await expect(resumed.locator('[name=activity]')).toHaveValue('Customer service');
    } finally {await second.close();}
    await next.click();
    await page.locator('[name=team_size][value="2-10"]').check();
    await next.click();
    await page.locator('[name=channels][value=whatsapp]').check();
    await page.locator('[name=channels][value=later]').check();
    await expect(page.locator('[name=channels][value=whatsapp]')).not.toBeChecked();
    await next.click();
    await next.click();
    await expect(page.locator('#onboarding-form [role=alert]')).toBeVisible();
    const goal=arabic?'crm':'ai';
    await page.locator(`[name=goals][value=${goal}]`).check();
    await next.click();
    await page.locator('[name=job_title]').fill('Owner');
    await next.click();
    await expect(page.locator('#edit-onboarding')).toBeVisible();
    // R12 S: the recommended task follows the chosen goal; the completed channel task stays listed as complete.
    await expect(page.locator('.setup-task[data-status=next]')).toHaveCount(1);
    await expect(page.locator('.setup-task[data-status=next]')).toContainText(arabic?'خصّص مراحل جهات الاتصال':'Approve your first knowledge source');
    await expect(page.locator('.setup-task[data-task=channel] .setup-chip')).toHaveText(arabic?'مكتملة':'Complete');
    await expect(page.locator('.setup-profile-state')).toHaveAttribute('data-profile','done');
    await page.reload();
    await expect(page.locator('#edit-onboarding')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
}
