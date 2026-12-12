const {test,expect}=require('./fixture.cjs');

// R07 owner directive: in the five-step Lead Forms wizard the step number, the title and the "Needs review" badge are
// separate boxes that never overlap each other or another step, with long Arabic titles and several steps to review,
// on phones, tablets and desktops in Arabic and English. Steps share the width evenly where all five are labelled.
async function signIn(page,lang){
  await page.goto('/login?lang='+lang);
  await page.locator('[name=email]').fill('controls@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app');
}
const LONG_AR=['إعدادات النموذج ومصدر العملاء المحتملين','ربط الحساب والصفحة ونموذج الإعلان المحدد','مطابقة الحقول مع بيانات جهة الاتصال المخصصة','مطابقة الإجابات مع المراحل والوسوم والحقول','المراجعة النهائية والتفعيل وإرسال العينة'];

for (const lang of ['ar','en']) for (const [width,height] of [[390,844],[820,1180],[1440,900]])
test(`lead form steps never overlap at ${width}px in ${lang}`,async({page})=>{
  await page.setViewportSize({width,height});
  await page.emulateMedia({reducedMotion:'reduce'});
  await signIn(page,lang);
  await page.goto('/app/settings?section=lead-forms&lang='+lang);
  await expect(page.locator('.lf-page')).toBeVisible();
  const id=await page.evaluate(async()=>{const r=await fetch('/api/v2/lead-forms',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':me.csrf},body:JSON.stringify({name:'Stepper '+Math.random()})});return (await r.json()).id});
  // Every step reached and three of them reporting problems: the case the owner saw (steps 2 and 4 among them).
  await page.route(/\/api\/v2\/lead-forms\/[^/?]+$/,async route=>{
    if (route.request().method()!=='GET') return route.continue();
    const res=await route.fetch(),body=await res.json();
    body.step=5;body.problems=[...(body.problems||[]),{step:2,field:'source',message:'x'},{step:3,field:'map',message:'x'},{step:4,field:'answers',message:'x'}];
    await route.fulfill({response:res,json:body});
  });
  await page.goto('/app/settings?section=lead-forms&form='+id+'&step=2&lang='+lang);
  const steps=page.locator('.lf-stepper > li');
  await expect(steps).toHaveCount(5);
  for (const n of [1,2,3]) await expect(steps.nth(n)).toHaveAttribute('data-review','true');
  await expect(page.locator('.lf-stepper [aria-current=step] .lf-review')).toBeVisible();

  const check=async label=>{
    const r=await page.evaluate(()=>{
      const box=el=>{const b=el.getBoundingClientRect();return {l:b.left,r:b.right,t:b.top,b:b.bottom,w:b.width,h:b.height}};
      // Visible boxes only: the phone layout folds the other steps' texts into a 1px visually hidden box (kept for screen
      // readers), whose clipped children still report their own size.
      const shown=el=>{if(!el)return false;for(let a=el;a&&!a.matches('.lf-stepper');a=a.parentElement){const b=a.getBoundingClientRect();if(b.width<=1||b.height<=1)return false}return true};
      return [...document.querySelectorAll('.lf-stepper > li')].map(li=>({li:box(li),current:li.hasAttribute('aria-current'),
        parts:['.lf-num','.lf-label','.lf-review'].map(s=>li.querySelector(s)).filter(shown).map(el=>({name:el.className,...box(el)}))}));
    });
    const hit=(a,b)=>Math.min(a.r,b.r)-Math.max(a.l,b.l)>0.5&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>0.5;
    const problems=[];
    r.forEach((s,i)=>{
      for (const p of s.parts) if (p.l<s.li.l-0.5||p.r>s.li.r+0.5) problems.push(`step ${i+1} ${p.name} leaves its step`);
      s.parts.forEach((a,x)=>s.parts.slice(x+1).forEach(b=>{if(hit(a,b))problems.push(`step ${i+1}: ${a.name} covers ${b.name}`)}));
      const title=s.parts.find(p=>p.name==='lf-label'),badge=s.parts.find(p=>p.name==='lf-review');
      if (title&&badge&&badge.t<title.b-0.5) problems.push(`step ${i+1}: badge is not below the title`);
      r.slice(i+1).forEach((o,j)=>{if(hit(s.li,o.li))problems.push(`steps ${i+1} and ${i+j+2} overlap`);
        for (const a of s.parts) for (const b of o.parts) if (hit(a,b)) problems.push(`step ${i+1} ${a.name} covers step ${i+j+2} ${b.name}`)});
    });
    if (width>760) {const w=r.map(s=>s.li.w);if(Math.max(...w)-Math.min(...w)>1)problems.push('steps are not evenly distributed: '+w.join(', '))}
    expect(problems,label).toEqual([]);
  };
  await check('shipped titles');
  if (lang==='ar') {
    await page.evaluate(titles=>document.querySelectorAll('.lf-stepper .lf-label').forEach((el,i)=>{el.textContent=titles[i]}),LONG_AR);
    await check('long Arabic titles');
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  // Navigation is unchanged: a reached step is a link to that step.
  await page.locator('.lf-stepper > li').nth(3).locator('a.lf-step').click();
  await expect(page).toHaveURL(/step=4/);
  await expect(page.locator('.lf-stepper [aria-current=step]')).toHaveCount(1);
  await expect(page.locator('.lf-stepper > li').nth(3)).toHaveAttribute('aria-current','step');
});
