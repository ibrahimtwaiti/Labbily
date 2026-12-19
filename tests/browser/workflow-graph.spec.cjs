const {test,expect}=require('./fixture.cjs');

async function signIn(page,lang){
 await page.goto('/app/workflows?lang='+lang);
 await page.locator('[name=email]').fill('service@example.test');
 await page.locator('[name=password]').fill('service-test-password');
 await page.locator('button[type=submit]').click();
 await page.waitForURL(url=>url.pathname==='/app/workflows');
}

for(const lang of ['ar','en']){
 test(`P4b ${lang}: build a graph from a template, edit with keyboard, dry run, publish and roll back`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await signIn(page,lang);
  await page.locator('#new-graph').click();
  await page.locator('dialog [name=name]').fill('Follow-up '+lang);
  await page.locator('dialog [name=template]').selectOption('follow_up');
  await page.locator('dialog button[type=submit]').click();
  const nodes=page.locator('.graph-node');
  await expect(nodes).toHaveCount(5);
  await expect(page.locator('#graph-problems')).toBeHidden();
  // The AI category offers the return-only agent node with its own name in each language.
  await expect(page.locator('[data-add=run_ai_agent]')).toHaveText(lang==='en'?'Run AI agent':'تشغيل وكيل ذكاء اصطناعي');
  // Add a node from the library: it is selected and its inspector opens.
  await page.locator('#graph-search').fill(lang==='en'?'Internal':'ملاحظة');
  await page.locator('[data-add=create_note]').click();
  await expect(nodes).toHaveCount(6);
  const note=page.locator('.graph-node.is-selected');
  await expect(note).toHaveAttribute('data-id','create1');
  await page.locator('#graph-node-form [data-f=text]').fill('Customer replied');
  await page.locator('#graph-node-form [data-f=text]').blur();
  // Link it after the tag node with the keyboard-accessible link control; a loop is refused.
  await page.locator('.graph-node[data-id=tag]').click();
  await page.locator('#graph-node-form [data-link=out]').selectOption('create1');
  await expect(page.locator('#graph-node-form [data-unlink="out|create1"]')).toBeVisible();
  // P9-R6: the link shows as a chip with the translated target name; hovering it lights the edge.
  const chip=page.locator('#graph-node-form .graph-chip[data-target=create1]');
  await expect(chip).toContainText(lang==='en'?'Internal note':'ملاحظة داخلية');
  await chip.hover();await expect(page.locator('#graph-edges path.is-hl')).toHaveCount(1);
  await page.locator('.graph-node[data-id=create1]').click();
  // A loop is refused before it is made: the target is disabled in the picker, with the reason.
  await expect(page.locator('#graph-node-form [data-link=out] option[value=tag]')).toBeDisabled();
  await expect(page.locator('#graph-node-form [data-unlink="out|tag"]')).toHaveCount(0);
  // Undo the link, redo it; arrows move the focused node; copy/paste duplicates it.
  const edges=page.locator('#graph-edges path');
  await expect(edges).toHaveCount(5);
  await page.locator('#graph-undo').click();await expect(edges).toHaveCount(4);
  await page.locator('#graph-redo').click();await expect(edges).toHaveCount(5);
  const nodeBox=page.locator('.graph-node[data-id=create1]');
  const original=await nodeBox.evaluate(el=>el.style.transform);
  await page.locator('#graph-zoom-out').focus();
  await page.keyboard.press(lang==='ar'?'ArrowLeft':'ArrowRight');
  await expect(page.locator('#graph-zoom-in')).toBeFocused();
  await page.keyboard.press('Delete');
  await expect(nodes).toHaveCount(6);
  expect(await nodeBox.evaluate(el=>el.style.transform)).toBe(original);
  await nodeBox.focus();
  const before=await nodeBox.evaluate(el=>el.style.transform);
  await page.keyboard.press('ArrowDown');
  await expect.poll(()=>page.locator('.graph-node[data-id=create1]').evaluate(el=>el.style.transform)).not.toBe(before);
  await page.locator('.graph-node[data-id=create1]').focus();
  await page.keyboard.press('Control+c');await page.keyboard.press('Control+v');
  await expect(nodes).toHaveCount(7);
  await page.keyboard.press('Delete');
  await expect(nodes).toHaveCount(6);
  await expect(page.locator('#graph-save')).toHaveText(lang==='en'?'Saved':'تم الحفظ',{timeout:8000});
  // Dry run: nothing is sent; the reply path is highlighted.
  await page.locator('#graph-test').click();
  const fixture={contact:{first_name:'Sara'},replies:{wait:'yes please'}};
  await page.locator('dialog [name=fixture]').fill(JSON.stringify(fixture));
  await page.locator('dialog button[type=submit]').click();
  await expect(page.locator('#graph-test-result')).toContainText('create1');
  await expect(page.locator('.graph-node[data-id=tag]')).toHaveClass(/on-path/);
  await expect(page.locator('.graph-node[data-id=cold]')).not.toHaveClass(/on-path/);
  // Publish twice, then roll back to version 1 as version 3.
  await page.locator('#graph-publish').click();
  await expect(page.locator('#graph-state')).toContainText('v1');
  await page.locator('.graph-node[data-id=ask]').click();
  await page.locator('#graph-node-form [data-f=text]').fill('Second version');
  await page.locator('#graph-node-form [data-f=text]').blur();
  await expect(page.locator('#graph-save')).toHaveText(lang==='en'?'Saved':'تم الحفظ',{timeout:8000});
  await page.locator('#graph-publish').click();
  await expect(page.locator('#graph-state')).toContainText('v2');
  // P8g: versions live in a drawer opened from the top bar.
  if(await page.locator('#graph-drawer').isHidden()) await page.locator('#graph-show-versions').click();
  await expect(page.locator('#graph-show-versions')).toHaveAttribute('aria-expanded','true');
  await page.locator('#graph-versions [data-rollback="1"]').click();
  await page.locator('dialog.v3-confirm button[value=ok]').click();   // P9-R8: confirmDialog replaces window.confirm
  await expect(page.locator('.graph-workflow #graph-state')).toContainText('v3');
  await page.locator('.graph-node[data-id=ask]').click();
  await expect(page.locator('#graph-node-form [data-f=text]')).not.toHaveValue('Second version');
  expect(errors).toEqual([]);
 });
}

test('P4b: a publish error points at the node, and the run history opens',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await signIn(page,'en');
 await page.locator('#new-graph').click();
 await page.locator('dialog [name=name]').fill('Broken');
 await page.locator('dialog button[type=submit]').click();
 await page.locator('[data-add=send_message]').click();
 await expect(page.locator('#graph-problems')).toContainText('Fill in “Text”',{timeout:8000});
 await expect(page.locator('#graph-problems li[data-code="text_required:send1"] [data-go=send1]')).toBeVisible();
 await page.locator('#graph-publish').click();
 await expect(page.locator('.graph-node[data-id=send1]')).toHaveClass(/has-problem/);
 await expect(page.locator('#graph-runs')).toContainText('No runs yet');
 expect(errors).toEqual([]);
});
