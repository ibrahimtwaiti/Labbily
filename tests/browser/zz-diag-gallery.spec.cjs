const {test, expect} = require('./fixture.cjs');

for (const lang of ['ar','en']) {
  test('component gallery interactions in ' + lang, async ({page}) => {
    await page.addInitScript(() => {
      const log = window.__diag = [];
      const d = el => !el ? 'null' : (el.id ? '#'+el.id : '') + (el.className && typeof el.className === 'string' ? '.'+el.className.trim().split(/\s+/).join('.') : '') || el.tagName;
      const t0 = performance.now();
      const add = (...a) => log.push(Math.round(performance.now()-t0)+' '+a.join(' '));
      for (const type of ['pointerdown','mousedown','mouseup','pointerup','click','touchstart','touchend'])
        document.addEventListener(type, e => add(type, d(e.target), d(e.target.closest?.('button,summary,a,dialog')), Math.round(e.clientX)+','+Math.round(e.clientY), 'y='+Math.round(scrollY)), true);
      document.addEventListener('close', e => add('close-event', d(e.target), new Error().stack.split('\n').length), true);
      document.addEventListener('cancel', e => add('cancel-event', d(e.target)), true);
      document.addEventListener('toggle', e => add('toggle', d(e.target), e.newState), true);
      const sm = HTMLDialogElement.prototype.showModal, cl = HTMLDialogElement.prototype.close;
      HTMLDialogElement.prototype.showModal = function () { add('showModal', d(this)); try { return sm.call(this); } catch (e) { add('showModal-threw', e.name, e.message); throw e; } };
      HTMLDialogElement.prototype.close = function (...a) { add('close()', d(this), (new Error().stack||'').split('\n').slice(1,3).join(' | ')); return cl.apply(this, a); };
      addEventListener('scroll', e => add('scroll', d(e.target === document ? document.documentElement : e.target), Math.round(scrollY), 'vv', Math.round(visualViewport.offsetTop), Math.round(visualViewport.height), visualViewport.scale), true);
      document.addEventListener('focusin', e => add('focusin', d(e.target), Math.round(scrollY)), true);
      document.addEventListener('focusout', e => add('focusout', d(e.target), Math.round(scrollY)), true);
      addEventListener('error', e => add('error', e.message, e.filename, e.lineno));
      addEventListener('unhandledrejection', e => add('rejection', String(e.reason)));
    });
    await page.emulateMedia({colorScheme:'light'});
    await page.setViewportSize({width:390,height:844});
    await page.goto('/__test__/components?lang='+lang);
    const html=page.locator('html');
    await expect(html).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('#disabled-example')).toBeDisabled();
    await expect(page.locator('#gallery-loading [role=status]')).toBeVisible();
    await expect(page.locator('#gallery-cards .empty')).toBeVisible();
    await expect(page.locator('.message')).toHaveCount(3);
    expect(await page.locator('.message').first().evaluate(el=>el.getBoundingClientRect().height)).toBeLessThan(125);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);

    const trigger=page.locator('#open-form');
    await trigger.focus();
    await page.keyboard.press('Enter');
    const dialog=page.locator('#dialog[open]');
    await expect(dialog.locator('[name=title]')).toBeFocused();
    await dialog.locator('[name=title]').fill('A');
    await dialog.locator('[type=submit]').click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(dialog.locator('[type=submit]')).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await dialog.locator('[name=title]').fill('Demo');
    await dialog.locator('[type=submit]').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#toast')).toHaveClass('visible');

    const first=page.locator('#gallery-view-0');
    const second=page.locator('#gallery-view-1');
    await first.focus();
    await page.keyboard.press(lang==='ar'?'ArrowLeft':'ArrowRight');
    await expect(second).toBeFocused();
    await page.keyboard.press('Space');
    await expect(second).toHaveAttribute('aria-pressed','true');
    const summary=page.locator('#gallery-cards summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#menu-action')).toBeVisible();

    const expand=page.locator('.expand-sheet');
    // With html{scroll-behavior:smooth}, a focus change starts a reveal animation that WebKit keeps running through
    // Playwright's own scrolling, so the page moved under the pointer and the click landed on the table. Scroll
    // instantly here (CSSOM, allowed by the CSP) and focus first, so nothing moves between press and release.
    await page.evaluate(()=>{document.documentElement.style.scrollBehavior='auto'});
    await expand.focus();
    const before = await page.evaluate(() => { const b = document.querySelector('.expand-sheet').getBoundingClientRect(); const h = document.elementFromPoint(b.x+b.width/2, b.y+b.height/2); return {rect:[b.x,b.y,b.width,b.height].map(Math.round), hit: h && (h.outerHTML||'').slice(0,80), scrollY, fonts: document.fonts.status, active: document.activeElement?.outerHTML.slice(0,60)}; });
    await expand.click();
    try {
      await expect(page.locator('.sheet-dialog[open] tbody tr')).toBeVisible();
    } catch (error) {
      const state = await page.evaluate(() => ({log: window.__diag, dialogs: [...document.querySelectorAll('dialog')].map(x => x.className+'|open='+x.open+'|'+x.isConnected), sheets: document.querySelectorAll('.sheet-dialog').length,
        tableParent: document.querySelector('.table-scroll')?.parentElement?.className, active: document.activeElement?.outerHTML.slice(0,80), scrollY, fonts: document.fonts.status,
        rect: (() => { const b = document.querySelector('.expand-sheet').getBoundingClientRect(); return [b.x,b.y,b.width,b.height].map(Math.round); })()}));
      console.log('DIAG-FAIL ' + JSON.stringify({before, state}, null, 1));
      throw error;
    }
    await page.keyboard.press('Escape');
    await expect(expand).toBeFocused();
    const search=page.locator('[name=search]');
    await search.fill('No matching record');
    await expect(page.locator('tbody tr')).toBeHidden();
    await search.clear();
    await expect(page.locator('tbody tr')).toBeVisible();
    const table=page.locator('.data-sheet');
    const light=await table.evaluate(el=>getComputedStyle(el).backgroundColor);
    await page.locator('.theme-control').click();
    await expect(html).toHaveAttribute('data-theme','dark');
    await expect.poll(()=>table.evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(light);
    const field=page.locator('[name=day]');
    // Design System V2: dark fields sit on the panel colour; disabled controls use the disabled token.
    await expect(field).toHaveCSS('background-color','rgb(21, 27, 45)');
    await expect(page.locator('#disabled-example')).toHaveCSS('background-color','rgb(34, 42, 63)');
    for (const width of [360,768,1440]) {
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  });
}

// P9-R1: alerts separate the cause (setup, connection, permission) and never show a raw code or English inside Arabic.
for (const lang of ['ar','en']) {
  test('feedback alerts are classified, translated and word-free in their art in ' + lang, async ({page}) => {
    await page.goto('/__test__/components?lang='+lang);
    const alerts=page.locator('#gallery-alerts .ui-alert');
    await expect(alerts).toHaveCount(5);
    await expect(alerts.nth(0)).toHaveAttribute('data-tone','warning');
    await expect(alerts.nth(0).locator('strong')).toHaveText(lang==='ar'?'القناة غير مُعدّة':'Channel not set up');
    await expect(alerts.nth(1).locator('strong')).toHaveText(lang==='ar'?'انقطع الاتصال':'Connection lost');
    await expect(alerts.nth(2).locator('strong')).toHaveText(lang==='ar'?'لا تملك الصلاحية':'You do not have access');
    await expect(alerts.nth(0)).toHaveAttribute('role','alert');
    await expect(alerts.nth(3)).toHaveAttribute('role','status');
    const text=await page.locator('#gallery-alerts').innerText();
    expect(text).not.toMatch(/[a-z]+_[a-z_]+/);
    if (lang==='ar') expect(text).not.toMatch(/Connection|interrupted|Failed/i);
    // The glyph is inline, has no text node and is hidden from assistive technology.
    expect(await page.locator('#gallery-alerts .fb-glyph').evaluateAll(list=>list.every(svg=>!svg.querySelector('text')&&svg.getAttribute('aria-hidden')==='true'))).toBe(true);
    const box=await alerts.nth(0).locator('.fb-glyph').boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(18);
    expect(box.width).toBeLessThanOrEqual(24);
  });
}
