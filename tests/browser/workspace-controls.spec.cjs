const {test,expect}=require('./fixture.cjs');
test('workspace settings, campaign pictures and two-axis workflow editing',async({page})=>{
 await page.goto('/login?lang=en');
 await page.locator('[name=email]').fill('controls@example.test');await page.locator('[name=password]').fill('service-test-password');await page.locator('#login-form button').click();await page.waitForURL('**/app');
 await expect(page.locator('#workspace-nav [href="/app/opportunities"]')).toHaveCount(0);
 await page.goto('/app/settings?section=library&lang=en');
 // P10.8: the shared library opens on the starters (31 Arabic + 13 bilingual scenarios); a sector, then a starter becomes a draft.
 await expect(page.locator('.lib-card')).toHaveCount(57);
 // Narrow screens keep the sectors behind a menu button.
 if(!(await page.locator('.lib-cat-list').isVisible()))await page.locator('.lib-cats-toggle').click();
 await page.locator('.lib-cat[data-sector=property]').click();await expect(page.locator('.lib-card')).toHaveCount(7);
 await page.locator('[data-key="starter:viewing_confirmation"] [data-card-act=use]').click();
 const draftEditor=page.locator('dialog.v3-drawer[open]');await draftEditor.locator('[data-d=name]').fill('qa_viewing');await draftEditor.locator('[type=submit]').click();await expect(draftEditor).toBeHidden();
 // The save closes the drawer first, then reloads the library with the person's source and filters as they are.
 await expect(page.locator('.lib-cat[data-sector=property]')).toHaveAttribute('aria-pressed','true');await expect(page.locator('.lib-card')).toHaveCount(7);
 // UX pilot: the library's sibling sections are in the settings menu beside the rail.
 if(!(await page.locator('#settings-sidebar').isVisible()))await page.locator('[data-cx-open]').click();
 await page.locator('#settings-sidebar a[href*="section=templates"]').click();await expect(page.locator('#settings-panel')).toContainText('qa_viewing');
 await page.goto('/app/settings?section=fields&lang=en');await page.locator('#new-field').click();await page.locator('#dialog [name=name]').fill('Area');await page.locator('#dialog [type=submit]').click();await expect(page.locator('#settings-panel td').first()).toHaveText('Area');
 await page.goto('/app/campaigns?lang=en');await page.locator('#new-campaign').click();
 const dialog=page.locator('#dialog');await dialog.locator('[name=name]').fill('Image campaign');
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=30;c.height=20;return c.toDataURL().split(',')[1]});
 await dialog.locator('[type=file]').setInputFiles({name:'campaign.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await expect(dialog.locator('.campaign-picture img')).toBeVisible();await dialog.locator('[type=submit]').click();
 await expect(page.locator('.campaign-thumb')).toBeVisible();await page.reload();
 await page.locator('tr').filter({hasText:'Image campaign'}).locator('[data-campaign]').click();
 await expect(dialog.locator('.campaign-picture img')).toBeVisible();await dialog.locator('#remove-picture').click();await dialog.locator('[name=body]').fill('Text version');await dialog.locator('[type=submit]').click();await expect(page.locator('.campaign-thumb')).toHaveCount(0);
 await expect(page.locator('#campaign-list tr').filter({hasText:'Image campaign'}).locator('[data-campaign]')).toBeVisible();
 await page.goto('/app/workflows?lang=en');await page.locator('#flow-templates').click();await page.locator('[data-template="3"]').click();
 for(const id of ['zoom-in','zoom-out','zoom-reset','flow-undo','flow-redo']){
  const control=page.locator('#'+id);await expect(control).toHaveAttribute('aria-label');await expect(control.locator('svg.ui-icon use')).toHaveAttribute('href',/sprite\.svg#/);
 }
 for(const id of ['move-up-0','drag-step-0','move-down-0']){
  const control=page.locator('#'+id);await expect(control).toHaveAttribute('aria-label');await expect(control.locator('svg.ui-icon use')).toHaveAttribute('href',/sprite\.svg#/);
 }
 const viewport=page.locator('.flow-scroll');await viewport.scrollIntoViewIfNeeded();
 const initial=await viewport.evaluate(el=>[el.scrollLeft,el.scrollTop]);
 const [x,y]=await viewport.evaluate(v=>{const r=v.getBoundingClientRect();for(let y=r.top+30;y<Math.min(r.bottom,innerHeight)-30;y+=12){for(let x=r.left+12;x<Math.min(r.right,innerWidth)-12;x+=12){if(document.elementFromPoint(x,y)?.matches('.flow-world'))return [x,y]}}throw Error('Canvas background not accessible')});
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+55,y+43,{steps:5});await page.mouse.up();
 const moved=await viewport.evaluate(el=>[el.scrollLeft,el.scrollTop]);expect(Math.abs(moved[0]-initial[0])).toBeGreaterThan(10);expect(Math.abs(moved[1]-initial[1])).toBeGreaterThan(10);
 await page.locator('#zoom-reset').click();
 const step=page.locator('.flow-node');await step.nth(1).scrollIntoViewIfNeeded();
 await page.locator('#drag-step-0').dragTo(step.nth(1).locator('summary'));
 await expect(step.first().locator('summary strong')).toHaveText('Add tag');
 await page.locator('#flow-undo').click();await expect(step.first().locator('summary strong')).toHaveText('Ask and await reply');
 await page.locator('#move-down-0').focus();await page.keyboard.press('Enter');
 await expect(step.nth(1).locator('summary')).toBeFocused();await expect(step.first().locator('summary strong')).toHaveText('Add tag');
});

