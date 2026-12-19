const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;

// P10-R R4: Lead Forms under Settings → Contacts. The wizard keeps its step on the server, so a reload resumes it;
// a sample is captured before activation without creating a contact; activation is refused until mapping is valid.
// The wizard's selects are the shared V3 combobox: open it by its label and pick the option by name.
async function choose(page,label,option){
  await page.getByRole('combobox',{name:new RegExp('^'+label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+':')}).click();
  await page.locator('.v3-pop').getByRole('option',{name:option,exact:true}).click();
}
async function signIn(page,lang='en'){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill('controls@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app');
}

test('a lead form is built in five resumable steps and activated after a real sample',async({page})=>{
  await signIn(page);
  await page.goto('/app/settings?lang=en');
  await page.getByRole('searchbox',{name:'Search settings'}).fill('lead');
  await page.locator('.settings-tile:visible[href*="section=lead-forms"]').click();
  // UX reset R02: the title sits in the settings frame and the Contacts group of the settings tree marks the page.
  await expect(page.locator('.cx-head h1')).toHaveText('Lead forms');
  await expect(page.locator('.cx-nav [aria-current=page]')).toHaveAttribute('href',/section=lead-forms/);
  const name='Spring offer '+Date.now();
  await page.getByRole('button',{name:'Create form'}).click();
  await page.locator('#dialog [name=name]').fill(name);
  await page.locator('#dialog [type=submit]').click();
  await expect(page.locator('.lf-head h2')).toHaveText(name);
  const stepper=page.getByRole('list',{name:'Setup steps'});
  await expect(stepper.locator('[aria-current=step]')).toContainText('Settings');

  // Step 1: policy and allowed site. An http site is refused with a readable message.
  await page.locator('[name=origins]').fill('http://shop.example.test');
  await page.getByRole('button',{name:'Save and continue'}).click();
  await expect(page.locator('#lf-form .error')).toContainText('https');
  await page.locator('[name=origins]').fill('https://shop.example.test');
  await expect(page.locator('[name=existing][value=fill_empty]')).toBeChecked();
  await page.getByRole('button',{name:'Save and continue'}).click();
  await expect(stepper.locator('[aria-current=step]')).toContainText('Integration');

  // Step 2: the URL, snippets and the waiting state; a reload resumes on this step.
  const url=await page.locator('#lf-url').inputValue();
  expect(url).toMatch(/\/api\/public\/lead-forms\/lbf_/);
  await expect(page.locator('[data-lf-snippet=html]')).toHaveValue(new RegExp('action="'+url.replace(/[.?*+^$()[\]{}|\\/]/g,'\\$&')));
  await expect(page.locator('.lf-sample')).toContainText('Waiting for the first submission');
  // A fresh load of the step URL proves the server keeps the step. Not page.reload(): Playwright's WebKit asserts when
  // a page reloaded from a pushState entry is left (QUALITY-AUDIT, WebKit pushState reload).
  await page.goto(page.url());
  await expect(stepper.locator('[aria-current=step]')).toContainText('Integration');
  const sent=await page.request.post(url,{headers:{Origin:'https://shop.example.test'},data:{full_name:'Sample Person',mobile:'+966500000777',interest:'Ready'}});
  expect(sent.status()).toBe(202);
  await page.getByRole('button',{name:'Check again'}).click();
  await expect(page.locator('.lf-sample')).toContainText('Sample received');
  await expect(page.locator('.lf-sample tbody tr')).toHaveCount(3);
  await page.getByRole('button',{name:'Save and continue'}).click();

  // Step 3: map fields. Without a phone mapping the step lists the problem and activation stays blocked.
  await expect(stepper.locator('[aria-current=step]')).toContainText('Field mapping');
  await expect(page.locator('.lf-problems')).toContainText('Map a field to Phone');
  await choose(page,'Target for full_name','Name');
  await choose(page,'Target for mobile','Phone');
  await page.getByLabel('Required: mobile').check();
  await choose(page,'Target for interest','Stage');
  await page.getByRole('button',{name:'Save and continue'}).click();

  // Step 4: answers to stages.
  await expect(stepper.locator('[aria-current=step]')).toContainText('Answer mapping');
  await expect(page.locator('.lf-answers input').first()).toHaveValue('Ready');
  await choose(page,'Stage for Ready','Customer');
  await choose(page,'Default stage','New');
  await page.getByRole('button',{name:'Save and continue'}).click();

  // Step 5: the transformed sample and activation.
  await expect(stepper.locator('[aria-current=step]')).toContainText('Review and activate');
  const preview=page.locator('.lf-review').first();
  await expect(preview).toContainText('Sample Person');
  await expect(preview).toContainText('+966500000777');
  await expect(preview).toContainText('Customer');
  await page.getByRole('button',{name:'Activate form'}).click();
  await expect(page.locator('.lf-head .status')).toHaveText('Active');
  const lead=await page.request.post(url,{headers:{Origin:'https://shop.example.test'},data:{full_name:'Real Lead',mobile:'+966500000778',interest:'Ready'}});
  expect(lead.status()).toBe(201);
  await page.reload();
  await expect(page.locator('.lf-review').last()).toContainText('New contact');

  // The list shows the form, its count and status; search narrows it.
  await page.getByRole('link',{name:'All forms'}).click();
  const item=page.locator('.lf-item').filter({hasText:name});
  await expect(item).toContainText('Active');
  await expect(item.locator('dd').first()).toHaveText('1');
  await page.locator('#lf-search').fill('no such form');
  await expect(item).toBeHidden();
  await expect(page.locator('.lf-none')).toBeVisible();
});

test('the Meta catalogue and ads page moved from the rail to Integrations',async({page})=>{
  await signIn(page);
  await page.goto('/app/settings?lang=en');
  await expect(page.locator('#workspace-nav [data-nav=metadata]')).toHaveCount(0);
  const tile=page.locator('.settings-tile[href*="/app/metadata"]');
  await expect(tile).toBeVisible();
  await expect(tile.locator('xpath=ancestor::section[1]')).toContainText('Integrations and developers');
  await tile.click();
  await expect(page).toHaveURL(/\/app\/metadata/);
});

for (const lang of ['ar','en']) for (const width of [390,1440]) test(`lead forms fit and pass axe at ${width}px in ${lang}`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await signIn(page,lang);
  await page.goto('/app/settings?section=lead-forms&lang='+lang);
  await expect(page.locator('.lf-page')).toBeVisible();
  const created=await page.evaluate(async()=>{const r=await fetch('/api/v2/lead-forms',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrf},body:JSON.stringify({name:'Layout '+Math.random()})});return (await r.json()).id});
  for (const step of [1,2]) {
    await page.goto('/app/settings?section=lead-forms&form='+created+'&step='+step+'&lang='+lang);
    await expect(page.locator('.lf-stepper')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  const result=await new AxeBuilder({page}).include('.lf-page').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')).join(', '))).toEqual([]);
});
