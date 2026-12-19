// Run with playwright.qa.config.cjs (desktop, tablet, mobile).
const {test,expect}=require('../browser/fixture.cjs');
const {screens,open}=require('./screens.cjs');

async function contrast(person){
  return person.evaluate(button=>{
    const luminance=color=>{
      const [r,g,b]=color.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/255)
        .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
      return .2126*r+.7152*g+.0722*b;
    };
    let surface=button;
    while(getComputedStyle(surface).backgroundColor==='rgba(0, 0, 0, 0)')surface=surface.parentElement;
    const bg=luminance(getComputedStyle(surface).backgroundColor);
    return Math.min(...['b','small'].map(selector=>{
      const fg=luminance(getComputedStyle(button.querySelector(selector)).color);
      return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
    }));
  });
}

for(const lang of ['ar','en'])for(const theme of ['light','dark']){
  test('Contact contrast, composer focus and conversation details '+lang+' '+theme,async({page},info)=>{
    const capture=async(el,name)=>el.screenshot({animations:'disabled',path:
      'qa-reports/polish/'+[info.project.name,lang,theme,name].join('-')+'.png'});
    await page.emulateMedia({colorScheme:theme,reducedMotion:'reduce'});
    const contact={id:'1',name:lang==='ar'?'سارة':'Sara',email:'person@example.test',phone:'123',tags:'',stage:'new'};
    await page.route('**/api/v2/crm/contacts?*',route=>route.fulfill({json:{items:[contact],next:null}}));
    await open(page,screens.find(s=>s.name==='contacts'),lang);
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    const person=page.locator('.crm-person').first();
    await expect(person.locator('small')).toHaveText(contact.email);
    await person.hover();
    await capture(person,'hover');
    expect(await contrast(person)).toBeGreaterThanOrEqual(4.5);
    await page.mouse.down();
    await capture(person,'pressed');
    expect(await contrast(person)).toBeGreaterThanOrEqual(4.5);
    await page.mouse.move(0,0);
    await page.mouse.up();
    await person.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(person).toBeFocused();
    expect(await contrast(person)).toBeGreaterThanOrEqual(4.5);

    const label=(lang==='en'?'قناة المبيعات ':'Support ')+ 'abcdefgh1234567890'.repeat(7);
    await page.route(/\/api\/v2\/tickets\/[^/?]+$/,async route=>{
      if(route.request().method()!=='GET')return route.continue();
      const response=await route.fetch(),ticket=await response.json();
      ticket.account.label=label;
      ticket.identity.provider_user_id='ID'.repeat(65);
      ticket.identity.name='LongName'.repeat(13);
      ticket.summary='ملخص '+label;
      await route.fulfill({response,json:ticket});
    });
    await page.goto('/app/inbox?lang='+lang);
    await page.locator('.service-ticket').first().click();
    const form=page.locator('#service-composer'),editor=form.locator('textarea[name=body]');
    for(const mode of ['out','note']){
      await form.locator('[data-mode='+mode+']').click();
      await editor.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(editor).toBeFocused();
      await expect(editor).toHaveCSS('border-top-width','0px');
      await expect(form).toHaveCSS('outline-width','1px');
      await expect(form).toHaveCSS('outline-style','solid');
      await capture(form,mode);
      expect(await form.evaluate(el=>getComputedStyle(el).boxShadow)).not.toContain('0px 0px 0px 3px');
      await page.keyboard.press('Tab');
      await expect(form).toHaveCSS('outline-style','none');
    }
    const details=page.locator('#customer-context');
    if(!await details.isVisible())await page.locator('#thread-details').click();
    const channel=details.locator('.field-list .channel-label > span:last-child');
    await expect(channel).toHaveText(label);
    await expect(channel).toHaveCSS('direction',lang==='ar'?'ltr':'rtl');
    expect(await channel.evaluate(el=>el.offsetHeight>parseFloat(getComputedStyle(el).lineHeight))).toBe(true);
    await capture(details.locator('[data-card=contact]'),'fields');
    const overflow=await details.evaluate(panel=>[
      document.documentElement,panel,...panel.querySelectorAll('.context-scroll,.context-head,.field-list,dd,.channel-label,.channel-label > span:last-child')
    ].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.tagName));
    expect(overflow).toEqual([]);
  });
}
