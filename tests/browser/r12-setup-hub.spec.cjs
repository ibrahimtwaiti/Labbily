// R12 S: the Setup Hub. Progress comes from /v2/workspace-setup (seven real tasks), the setup profile is a separate
// dimension from the onboarding draft, the next task is highlighted once and completed tasks stay discoverable.
const {test,expect}=require('./fixture.cjs');
const AxeBuilder=require('@axe-core/playwright').default;
const tasks=['channel','team','stages','conversation','agent','knowledge','workflow'];
const draft=(over={})=>({draft:{step:0,country:'',activity:'',team_size:'',channels:[],goals:[],revision:0,...over},company:'QA',name:'QA',email:'service@example.test'});

async function signIn(page,lang){
  await page.goto('/app/setup?lang='+lang);
  await page.locator('#login-form [name=email]').fill('service@example.test');
  await page.locator('#login-form [name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await expect(page.locator('.setup-hub')).toBeVisible();
}
// Hold the two reads at a known state; the backend contract (seven booleans, draft payload) is unchanged.
async function fix(page,state,profile){
  await page.route('**/api/v2/workspace-setup',route=>route.fulfill({json:Object.fromEntries(tasks.map(k=>[k,state.includes(k)]))}));
  await page.route('**/api/v2/workspace-setup/draft',route=>route.request().method()==='GET'?route.fulfill({json:profile}):route.continue());
}
async function geometry(page){
  return page.evaluate(()=>{
    const hub=document.querySelector('.setup-hub').getBoundingClientRect(),main=document.querySelector('.setup-hub').parentElement.getBoundingClientRect();
    const rows=[...document.querySelectorAll('.setup-group[data-group=automation] .setup-task')].map(n=>Math.round(n.getBoundingClientRect().top));
    const boxes=[...document.querySelectorAll('.setup-task')].map(n=>n.getBoundingClientRect());
    const overlap=boxes.some((a,i)=>boxes.some((b,j)=>j>i&&a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1));
    const actions=[...document.querySelectorAll('.setup-task-action,#setup-continue')].map(n=>n.getBoundingClientRect().height);
    return {hub:hub.width,centre:Math.abs((hub.left+hub.right)/2-(main.left+main.right)/2),columns:rows.filter(t=>t===rows[0]).length,
      overflow:document.documentElement.scrollWidth>innerWidth,overlap,minAction:Math.min(...actions)};
  });
}

for (const lang of ['ar','en']) {
  const ar=lang==='ar';
  test('setup hub shows real progress, one next task and adapts 390–1920 in '+lang,async({page})=>{
    await fix(page,['channel','team'],draft({step:2}));
    await signIn(page,lang);
    await expect(page.locator('.setup-task')).toHaveCount(7);
    for (const key of tasks) await expect(page.locator('.setup-task[data-task='+key+']')).toHaveCount(1);
    await expect(page.locator('.setup-progress')).toHaveAttribute('value','2');
    await expect(page.locator('.setup-progress')).toHaveAttribute('max','7');
    await expect(page.locator('#setup-count')).toHaveText(ar?'2 من 7 مهام مكتملة':'2 of 7 tasks complete');
    await expect(page.locator('.setup-meter strong')).toHaveText('29%');
    // Without goals the order is the task order: the first unfinished task is stages.
    await expect(page.locator('.setup-task[data-status=next]')).toHaveCount(1);
    await expect(page.locator('.setup-task[data-status=next]')).toHaveAttribute('data-task','stages');
    await expect(page.locator('#setup-continue')).toHaveAttribute('href','/app/settings?section=stages');
    await expect(page.locator('#setup-continue')).toHaveText(ar?'متابعة الإعداد':'Continue setup');
    await expect(page.locator('.setup-task[data-status=done]')).toHaveCount(2);
    await expect(page.locator('.setup-task[data-task=channel] .setup-chip')).toHaveText(ar?'مكتملة':'Complete');
    await expect(page.locator('.setup-task[data-task=channel] .setup-task-action')).toHaveAttribute('href','/app/channels');
    // Completed tasks sit after the unfinished ones of their group.
    await expect(page.locator('.setup-group[data-group=channels] .setup-task').last()).toHaveAttribute('data-task','channel');
    await expect(page.locator('.setup-group[data-group=team] .setup-group-count')).toHaveText('1 / 2');
    // The setup profile is a separate step indicator with its own resume action.
    await expect(page.locator('.setup-profile-state')).toHaveAttribute('data-profile','open');
    await expect(page.locator('.setup-profile-state')).toHaveText(ar?'ملف الإعداد: الخطوة 3 من 6':'Setup profile: step 3 of 6');
    await page.locator('#setup-resume').click();
    await expect(page.locator('#onboarding-wizard input:not([type=hidden])').first()).toBeFocused();

    for (const [w,h,cols] of [[390,844,1],[820,1180,2],[1440,900,3],[1920,1080,3]]) {
      for (const scheme of ['light','dark']) {
        await page.setViewportSize({width:w,height:h});
        await page.emulateMedia({colorScheme:scheme});
        const g=await geometry(page);
        expect(g.overflow,w+' '+scheme+' overflow').toBe(false);
        expect(g.overlap,w+' overlap').toBe(false);
        expect(g.hub,w+' hub width').toBeLessThanOrEqual(1160);
        expect(g.centre,w+' centred').toBeLessThanOrEqual(2);
        expect(g.columns,w+' columns').toBe(cols);
        expect(g.minAction,w+' action target').toBeGreaterThanOrEqual(24);
      }
    }
  });

  test('setup hub follows goals and shows the all-done state in '+lang,async({page})=>{
    await fix(page,['channel','team','stages'],draft({step:6,goals:['ai']}));
    await signIn(page,lang);
    await expect(page.locator('.setup-task[data-status=next]')).toHaveAttribute('data-task','knowledge');
    await expect(page.locator('.setup-profile-state')).toHaveAttribute('data-profile','done');
    await expect(page.locator('#setup-resume')).toHaveCount(0);
    await page.unrouteAll();
    await fix(page,tasks,draft({step:6}));
    await page.reload();
    await expect(page.locator('.setup-all-done')).toBeVisible();
    await expect(page.locator('#setup-review')).toHaveAttribute('href','/app/settings');
    await expect(page.locator('#setup-continue')).toHaveCount(0);
    await expect(page.locator('.setup-task[data-status=next]')).toHaveCount(0);
    await expect(page.locator('.setup-task[data-status=done]')).toHaveCount(7);
    await expect(page.locator('.setup-meter strong')).toHaveText('100%');
  });
}

test('setup hub reflects the real API, keeps keyboard order and passes axe in both themes',async({page})=>{
  await signIn(page,'en');
  const state=await page.evaluate(()=>fetch('/api/v2/workspace-setup').then(r=>r.json()));
  const done=tasks.filter(k=>state[k]).length;
  await expect(page.locator('.setup-progress')).toHaveAttribute('value',String(done));
  await expect(page.locator('.setup-task[data-status=done]')).toHaveCount(done);
  await expect(page.locator('.setup-task[data-status=next]')).toHaveCount(done<7?1:0);
  const first=page.locator('#setup-continue,#setup-review').first();
  await first.focus();
  await expect(first).toBeFocused();
  for (const scheme of ['light','dark']) {
    await page.emulateMedia({colorScheme:scheme,reducedMotion:'reduce'});
    const result=await new AxeBuilder({page}).include('.setup-hub').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
    expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')).join(', '))).toEqual([]);
  }
});
