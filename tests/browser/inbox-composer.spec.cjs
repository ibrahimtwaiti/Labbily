const {test,expect}=require('./fixture.cjs');

// A conversation linked to a synthetic CRM contact: header pickers and the details column act on real records.
async function linkedConversation(page,baseURL){
  const origin={Origin:baseURL};
  expect((await page.request.post('/api/auth/login',{headers:origin,
    data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const me=await (await page.request.get('/api/me')).json();
  const headers={...origin,'X-CSRF-Token':me.csrf};
  const added=await page.request.post('/api/contacts',{headers,data:{name:'Stage QA customer',phone:'+966512345678',tags:'Lead'}});
  expect(added.status()).toBe(201);
  const contact=(await added.json()).id;
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  expect((await page.request.post('/api/v2/identities/'+ticket.identity_id+'/crm',{headers,
    data:{customer_id:contact,evidence:'Synthetic fixture identity verified'}})).ok()).toBe(true);
  return {contact,ticket,me};
}
async function contactStage(page,id){
  const items=(await (await page.request.get('/api/v2/crm/contacts?q=Stage%20QA')).json()).items;
  return items.find(c=>c.id===id)?.stage;
}

test('the conversation header changes the linked contact stage and assignee; details edit tags',async({page,baseURL})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const {contact,ticket,me}=await linkedConversation(page,baseURL);
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  const stage=page.locator('#stage-pick');
  await expect(stage.locator('[data-stage-current]')).toHaveText('New');
  await expect(page.locator('.inbox-row.active .stage-pill')).toHaveText('New');
  await stage.locator('summary').click();
  await expect(stage.locator('[data-stage-choice="new"]')).toHaveAttribute('aria-current','true');
  await stage.locator('[data-stage-choice="interested"]').click();
  await expect(stage).not.toHaveAttribute('open','');
  await expect(stage.locator('[data-stage-current]')).toHaveText('Interested');
  await expect.poll(()=>contactStage(page,contact)).toBe('interested');
  await expect(page.locator('.inbox-row.active .stage-pill')).toHaveText('Interested');
  // A second change uses the new revision, so it is not rejected as stale.
  await stage.locator('summary').click();
  await stage.locator('[data-stage-choice="customer"]').click();
  await expect.poll(()=>contactStage(page,contact)).toBe('customer');
  // The list reloads after a stage change; reloading the page before it arrives would cut that read off.
  await expect(page.locator('.inbox-row.active .stage-pill')).toHaveText('Customer');
  await page.reload();
  await expect(page.locator('#stage-pick [data-stage-current]')).toHaveText('Customer');

  const owner=page.locator('#assignee-pick');
  await owner.locator('summary').click();
  await owner.locator('.assign-me').click();
  await expect(owner.locator('[data-owner-name]')).toHaveText(me.name);
  await expect.poll(async()=>(await (await page.request.get('/api/v2/tickets/'+ticket.id)).json()).assignee_id).toBe(me.id);

  // Below 1200px the details column starts closed and opens from the header.
  if(await page.locator('#customer-context').isHidden()) await page.locator('#thread-details').click();
  const tags=page.locator('[data-card=tags]');
  await expect(tags.locator('.tag-chip bdi')).toHaveText(['Lead']);
  await tags.locator('[name=tag]').fill('VIP');
  await tags.locator('[name=tag]').press('Enter');
  await expect(tags.locator('.tag-chip')).toHaveCount(2);
  await tags.locator('[data-tag-remove="Lead"]').click();
  await expect(tags.locator('.tag-chip bdi')).toHaveText(['VIP']);
  const stored=(await (await page.request.get('/api/v2/crm/contacts?q=Stage%20QA')).json()).items.find(c=>c.id===contact);
  expect(stored.tags).toBe('VIP');
  await expect(page.locator('[data-card=contact] .card-link')).toHaveAttribute('href',new RegExp('profile='+contact));
  expect(errors).toEqual([]);
});

test('emoji insert at the caret and a recorded voice note is uploaded and sent as audio',async({page,baseURL})=>{
  await page.addInitScript(()=>{
    // A deterministic recorder: the browser fixture has no microphone.
    // Playwright's Linux WebKit exposes no navigator.mediaDevices (Safari does), so the stub defines it instead of patching it.
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}});
    window.MediaRecorder=class{
      static isTypeSupported(type){return type==='audio/ogg;codecs=opus'}
      constructor(stream,options){this.mimeType=options.mimeType}
      start(){setTimeout(()=>this.ondataavailable?.({data:new Blob([new Uint8Array([0x4f,0x67,0x67,0x53,1,2,3])],{type:'audio/ogg'})}),50)}
      stop(){setTimeout(()=>this.onstop?.(),20)}
    };
  });
  const {ticket}=await linkedConversation(page,baseURL);
  const sent=[];
  // R12.2: the recording goes through the direct upload path: authorise, PUT to storage, scan, then the audio message.
  await page.route('**/api/v2/tickets/*/uploads',async route=>{sent.push(['upload',route.request().postDataJSON()]);
    await route.fulfill({status:201,json:{id:'voice-fixture',url:baseURL+'/storage-fixture/voice',method:'PUT',headers:{'Content-Type':'audio/ogg'},expires_in:300}})});
  await page.route('**/storage-fixture/voice',async route=>{sent.push(['put',route.request().postDataBuffer()]);await route.fulfill({status:200,body:''})});
  await page.route('**/api/v2/uploads/voice-fixture/complete',async route=>{sent.push(['scan']);await route.fulfill({json:{id:'voice-fixture',scan_state:'ready'}})});
  await page.route('**/api/v2/tickets/*/messages',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    sent.push(['message',route.request().postDataJSON(),route.request().headers()['idempotency-key']]);
    await route.fulfill({status:201,json:{id:'voice-message'}});
  });
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  const body=page.locator('#service-composer [name=body]');
  await body.fill('Thanks ');
  await page.locator('.composer-emoji summary').click();
  await page.locator('.emoji-pop [data-emoji-set=gestures]').click();
  await page.locator('.emoji-pop [data-emoji="👍"]').click();
  await expect(body).toHaveValue('Thanks 👍');
  await expect(body).toBeFocused();
  await page.keyboard.press('Escape');
  await body.fill('');

  await page.locator('#voice-record').click();
  const bar=page.locator('.voice-bar');
  await expect(bar).toBeVisible();
  await expect(page.locator('#service-composer [name=body]')).toBeHidden();
  await page.waitForTimeout(300);
  await bar.locator('[data-voice-send]').click();
  await expect(bar).toHaveCount(0);
  await expect.poll(()=>sent.length).toBe(4);
  expect(sent.map(([step])=>step)).toEqual(['upload','put','scan','message']);
  expect(sent[0][1]).toMatchObject({mime_type:'audio/ogg',size_bytes:7,purpose:'reply'});
  expect(sent[0][1].sha256).toMatch(/^[0-9a-f]{64}$/);
  // Playwright's WebKit interception does not expose a Blob request body; the other engines check the Ogg bytes.
  if(test.info().project.name!=='webkit-mobile')expect(sent[1][1].subarray(0,4).toString()).toBe('OggS');
  expect(sent[3][1]).toMatchObject({kind:'audio',attachment_id:'voice-fixture',direction:'out'});
  expect(sent[3][1].body).toMatch(/^Voice note · 0:0\d$/);
  expect(sent[3][2]).toBeTruthy();
  // The recording never shows up as a draft attachment: it was sent as its own message.
  await expect(page.locator('.composer-file')).toHaveCount(0);
  await expect(body).toBeVisible();
});

// Review fixes (P8 phase end): a recording never outlives its conversation, a lost microphone ends the recording
// visibly, voice notes are not offered for team notes, and a "/shortcut" is never sent as typed.
test('voice recording edge cases and the saved-reply shortcut on Enter',async({page,baseURL})=>{
  await page.addInitScript(()=>{
    window.__tracks=0;window.__stopped=0;window.__recorders=[];
    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>{if(window.__denyMic)throw new DOMException('denied','NotAllowedError');window.__tracks++;return {getTracks:()=>[{stop(){window.__stopped++}}]}}}});
    window.MediaRecorder=class{
      static isTypeSupported(type){return type==='audio/ogg;codecs=opus'}
      constructor(stream,options){this.mimeType=options.mimeType;this.state='inactive';window.__recorders.push(this)}
      start(){this.state='recording'}
      stop(){this.state='inactive';setTimeout(()=>this.onstop?.(),10)}
    };
  });
  const {ticket}=await linkedConversation(page,baseURL);
  const uploads=[];
  await page.route('**/api/v2/tickets/*/uploads',route=>{uploads.push(route.request().url());return route.fulfill({status:503,json:{detail:'private_media_storage_not_configured'}})});
  await page.route('**/api/v2/replies',route=>route.fulfill({json:[{id:'thanks',title:'Thanks',body:'Thank you for your message.'}]}));
  const sent=[];
  await page.route('**/api/v2/tickets/*/messages',route=>{if(route.request().method()==='POST'){sent.push(route.request().postDataJSON());return route.fulfill({status:201,json:{id:'m'}})}return route.continue()});
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  const body=page.locator('#service-composer [name=body]');
  await expect(body).toBeVisible();

  // Opening another conversation replaces the composer: the recording is discarded, the tracks stop, nothing is sent.
  await page.locator('#voice-record').click();
  await expect(page.locator('.voice-bar')).toBeVisible();
  await expect(page.locator('[data-mode=note]')).toBeDisabled();
  await page.evaluate(()=>document.querySelector('#service-composer').remove());
  await expect.poll(()=>page.evaluate(()=>window.__tracks>0&&window.__stopped===window.__tracks)).toBe(true);
  await page.waitForTimeout(300);
  expect(uploads).toEqual([]);
  await page.reload();
  await expect(body).toBeVisible();

  // The microphone goes away: the recorder stops on its own, the bar closes and the user is told.
  await page.locator('#voice-record').click();
  await expect(page.locator('.voice-bar')).toBeVisible();
  await page.evaluate(()=>{const r=window.__recorders.at(-1);r.state='inactive';r.onstop()});
  await expect(page.locator('.voice-bar')).toHaveCount(0);
  await expect(page.locator('#toast')).toContainText('microphone is unavailable');
  await expect(body).toBeVisible();
  expect(uploads).toEqual([]);

  // Denied microphone: a message and no recording bar.
  await page.evaluate(()=>{window.__denyMic=true});
  await page.locator('#voice-record').click();
  await expect(page.locator('#toast')).toContainText('Microphone access was not allowed');
  await expect(page.locator('.voice-bar')).toHaveCount(0);

  // A team note cannot carry a voice note.
  await page.locator('[data-mode=note]').click();
  await expect(page.locator('#voice-record')).toBeHidden();
  await page.locator('[data-mode=out]').click();
  await expect(page.locator('#voice-record')).toBeVisible();

  // "/thanks" + Enter inserts the saved reply instead of sending the shortcut.
  await body.fill('/than');
  await body.press('Enter');
  await expect(body).toHaveValue('Thank you for your message.');
  expect(sent).toEqual([]);
});

// IN-05: a draft typed just before leaving the page is saved from pagehide, which only a keepalive request survives.
test('a draft typed just before leaving the page is kept',async({page,baseURL})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const {ticket}=await linkedConversation(page,baseURL);
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  await page.locator('#service-composer [name=body]').fill('Left mid-sentence');
  await page.goto('/app/channels?lang=en');
  await expect(page.locator('#main')).toContainText('QA WhatsApp');
  await expect.poll(async()=>(await (await page.request.get('/api/v2/tickets/'+ticket.id+'/draft')).json()).body).toBe('Left mid-sentence');
  expect(errors).toEqual([]);
});
