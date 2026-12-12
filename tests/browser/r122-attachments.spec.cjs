const crypto=require('node:crypto');
const AxeBuilder=require('@axe-core/playwright').default;
const {test,expect}=require('./fixture.cjs');

// R12.2: the paperclip opens the file picker; each file is authorised, PUT straight to private storage with real XHR
// progress, validated by the server (type, size, SHA-256, runnable content; no malware scan, by owner decision) and then
// waits in the draft until Send. Storage is external, so its three requests are held or answered here; the server side of the same contract is tests/test_attachments_r122.py.

async function signIn(page,baseURL){
  const origin={Origin:baseURL};
  expect((await page.request.post('/api/auth/login',{headers:origin,data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const me=await (await page.request.get('/api/me')).json();
  return {...origin,'X-CSRF-Token':me.csrf};
}
async function whatsappTicket(page,baseURL){
  await signIn(page,baseURL);
  return (await (await page.request.get('/api/v2/tickets')).json())[0];
}
// Two conversations on WhatsApp and one on Messenger from the synthetic inbox fixture.
async function fixtureTickets(page,baseURL){
  const headers=await signIn(page,baseURL);
  expect((await page.request.post('/api/__test__/inbox-fixture',{headers,data:{}})).ok()).toBe(true);
  const byChannel={};
  for(const ticket of await (await page.request.get('/api/v2/tickets')).json()){
    const channel=(await (await page.request.get('/api/v2/tickets/'+ticket.id)).json()).account.channel;
    (byChannel[channel]??=[]).push(ticket);
  }
  return byChannel;
}

// A controllable stand-in for storage and server validation. hold('put'|'scan') keeps the next request open until released.
function storage(page,baseURL){
  const log={grants:[],puts:[],scans:[],deletes:[],messages:[]};
  const gates={put:null,scan:null};
  const failures={scan:[]};
  let n=0, version=100;
  const gate=name=>{let open;const promise=new Promise(resolve=>{open=resolve});gates[name]={promise,open};return open};
  const ready=async()=>{
    await page.route('**/api/v2/tickets/*/uploads',async route=>{
      const id='up-'+(++n);
      log.grants.push({id,ticket:route.request().url().split('/tickets/')[1].split('/')[0],...route.request().postDataJSON()});
      await route.fulfill({status:201,json:{id,url:baseURL+'/storage-fixture/'+id,method:'PUT',headers:{'Content-Type':route.request().postDataJSON().mime_type,'x-amz-checksum-sha256':'fixture'},expires_in:300}});
    });
    await page.route('**/storage-fixture/*',async route=>{
      log.puts.push({id:route.request().url().split('/').pop(),headers:route.request().headers(),bytes:route.request().postDataBuffer()});
      const held=gates.put;gates.put=null;
      if(held)await held.promise;
      await route.fulfill({status:200,body:''}).catch(()=>{});
    });
    await page.route('**/api/v2/uploads/**',async route=>{
      const url=route.request().url(), id=url.split('/uploads/')[1].split('/')[0];
      if(route.request().method()==='DELETE'){log.deletes.push(id);return route.fulfill({json:{ok:true}})}
      log.scans.push(id);
      const held=gates.scan;gates.scan=null;
      if(held)await held.promise;
      const failure=failures.scan.shift();
      if(failure)return route.fulfill({status:failure[0],json:{detail:failure[1]}});
      return route.fulfill({json:{id,scan_state:'ready'}});
    });
    await page.route('**/api/v2/tickets/*/messages',async route=>{
      if(route.request().method()!=='POST')return route.continue();
      log.messages.push({...route.request().postDataJSON(),key:route.request().headers()['idempotency-key']});
      await route.fulfill({status:201,json:{id:'m'+log.messages.length,status:'queued',version:++version}});
    });
  };
  return {log,ready,hold:gate,failures};
}
// On a phone the open conversation covers the list: go back to it first, as a person would.
async function openFromList(page,id){
  const back=page.locator('#back-to-tickets');
  if(await back.isVisible())await back.click();
  await page.locator(`[data-ticket="${id}"]`).first().click();
}
async function attach(page,files){
  const chooser=page.waitForEvent('filechooser');
  await page.locator('#attach-file').click();
  await (await chooser).setFiles(files);
}
const png=size=>Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(size-8,7)]);
// Sizes and percentages are wrapped in Unicode isolates so they read correctly inside Arabic sentences.
const ltr=value=>'\u2066'+value+'\u2069';
const pdf=size=>Buffer.concat([Buffer.from('%PDF-1.7\n'),Buffer.alloc(size-9,32)]);

test('the paperclip opens the picker; a file uploads with real progress, is validated and waits for Send',async({page,baseURL})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const ticket=await whatsappTicket(page,baseURL);
  const fake=storage(page,baseURL);await fake.ready();
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  const composer=page.locator('#service-composer');
  // The old popover is gone: no attachment dropdown, no visible file input, no fixed 2 MB label, no scan button.
  await expect(composer.locator('details.composer-attach, select[name=attachment_id], #attachment-upload')).toHaveCount(0);
  await expect(composer.locator('input[type=file]')).toBeHidden();
  await expect(composer).not.toContainText('2 MB');

  const bytes=pdf(300*1024);
  const releasePut=fake.hold('put');
  await attach(page,{name:'Quote 2026.pdf',mimeType:'application/pdf',buffer:bytes});
  const row=page.locator('.composer-file');
  await expect(row).toHaveAttribute('data-state','uploading');
  await expect(row.locator('.composer-file-name')).toHaveText('Quote 2026.pdf');
  await expect(row.locator('.composer-file-status')).toContainText(/\u2066\d+%\u2069 · \u2066.+\u2069 of \u2066300 KB\u2069 · \u2066.+\u2069 left/);
  await expect(row.locator('progress')).toBeVisible();
  // The browser hashed the real bytes; storage receives exactly those bytes with the authorised headers.
  expect(fake.log.grants).toEqual([{id:'up-1',ticket:ticket.id,mime_type:'application/pdf',size_bytes:bytes.length,purpose:'reply',
    sha256:crypto.createHash('sha256').update(bytes).digest('hex')}]);
  await expect.poll(()=>fake.log.puts.length).toBe(1);
  // Playwright's WebKit interception does not expose a Blob request body; the other engines compare every byte.
  if(test.info().project.name!=='webkit-mobile')expect(fake.log.puts[0].bytes.equals(bytes)).toBe(true);
  expect(fake.log.puts[0].headers['x-amz-checksum-sha256']).toBe('fixture');

  const releaseScan=fake.hold('scan');
  releasePut();
  await expect(row).toHaveAttribute('data-state','checking');
  // Honest wording: the server validates the file; nothing claims a malware scan.
  await expect(row.locator('.composer-file-status')).toHaveText('Checking the file…');
  releaseScan();
  await expect(row).toHaveAttribute('data-state','ready');
  await expect(row.locator('.composer-file-status')).toHaveText('Ready · '+ltr('300 KB'));
  // Ready is not sent: only Send sends.
  expect(fake.log.messages).toEqual([]);

  await composer.locator('[name=body]').fill('Here is the quote');
  await composer.locator('.composer-send').click();
  await expect.poll(()=>fake.log.messages.length).toBe(1);
  expect(fake.log.messages[0]).toMatchObject({body:'Here is the quote',kind:'document',attachment_id:'up-1',direction:'out'});
  await expect(row).toHaveCount(0);
  await expect(composer.locator('[name=body]')).toHaveValue('');
  expect(fake.log.deletes).toEqual([]);
  expect(errors).toEqual([]);
});

test('cancel stops the transfer and deletes the upload; a failed check retries without uploading again',async({page,baseURL})=>{
  const ticket=await whatsappTicket(page,baseURL);
  const fake=storage(page,baseURL);await fake.ready();
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  const releasePut=fake.hold('put');
  await attach(page,{name:'photo.png',mimeType:'image/png',buffer:png(64*1024)});
  const row=page.locator('.composer-file');
  await expect(row).toHaveAttribute('data-state','uploading');
  await row.getByRole('button',{name:'Cancel upload of photo.png'}).click();
  await expect(row).toHaveCount(0);
  await expect.poll(()=>fake.log.deletes).toEqual(['up-1']);
  releasePut();
  expect(fake.log.scans).toEqual([]);

  fake.failures.scan.push([503,'attachment_storage_failed']);
  await attach(page,{name:'contract.pdf',mimeType:'application/pdf',buffer:pdf(4096)});
  await expect(row).toHaveAttribute('data-state','failed');
  await expect(row.locator('.composer-file-status')).toHaveText('The attachment could not be stored. Try again.');
  // A failed file blocks Send instead of silently going without it.
  await page.locator('#service-composer [name=body]').fill('Contract attached');
  await page.locator('#service-composer .composer-send').click();
  await expect(page.locator('#service-composer .error')).toHaveText('Retry or remove the files that could not upload before sending.');
  expect(fake.log.messages).toEqual([]);
  await row.getByRole('button',{name:'Retry contract.pdf'}).click();
  await expect(row).toHaveAttribute('data-state','ready');
  expect(fake.log.puts.map(p=>p.id)).toEqual(['up-1','up-2']);
  expect(fake.log.scans).toEqual(['up-2','up-2']);
});

test('channel limits and formats are checked before any upload, from the server table',async({page,baseURL})=>{
  const ticket=await whatsappTicket(page,baseURL);
  const fake=storage(page,baseURL);await fake.ready();
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  await attach(page,[{name:'large.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(5*1024*1024+1,1)},{name:'archive.zip',mimeType:'application/zip',buffer:Buffer.from('PK')}]);
  const rows=page.locator('.composer-file');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator('.composer-file-status')).toHaveText(`The limit for this type is ${ltr('5 MB')}.`);
  await expect(rows.nth(1).locator('.composer-file-status')).toHaveText('This channel does not accept this file type.');
  await expect(rows.locator('[data-file-retry]')).toHaveCount(0);
  expect(fake.log.grants).toEqual([]);
  // The picker offers only what WhatsApp accepts for a reply, and the internal-note table for notes.
  const accept=()=>page.locator('#service-composer input[type=file]').getAttribute('accept');
  const chooser=page.waitForEvent('filechooser');await page.locator('#attach-file').click();await chooser;
  expect((await accept()).split(',')).toEqual(expect.arrayContaining(['image/jpeg','video/mp4','audio/ogg','application/pdf']));
  expect(await accept()).not.toContain('video/webm');
  await page.locator('[data-mode=note]').click();
  const note=page.waitForEvent('filechooser');await page.locator('#attach-file').click();await note;
  expect(await accept()).toContain('video/webm');
  await rows.nth(0).getByRole('button',{name:'Remove large.jpg'}).click();
  await rows.nth(0).getByRole('button',{name:'Remove archive.zip'}).click();
  await expect(rows).toHaveCount(0);
  expect(fake.log.deletes).toEqual([]);
});

test('several files go out as a queue: text first where the channel has no caption, then one message per file',async({page,baseURL})=>{
  const ticket=await whatsappTicket(page,baseURL);
  const fake=storage(page,baseURL);await fake.ready();
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  await attach(page,[{name:'voice.mp3',mimeType:'audio/mpeg',buffer:Buffer.concat([Buffer.from('ID3'),Buffer.alloc(2045)])},{name:'photo.png',mimeType:'image/png',buffer:png(2048)}]);
  await expect(page.locator('.composer-file[data-state=ready]')).toHaveCount(2);
  await page.locator('#service-composer [name=body]').fill('Two files for you');
  await page.locator('#service-composer .composer-send').click();
  await expect.poll(()=>fake.log.messages.length).toBe(3);
  // WhatsApp audio has no caption, so the text goes first on its own; every message has its own idempotency key.
  // Both files hash and ask for their grants at once, so upload ids follow grant order; each message must carry the
  // upload granted for its own file, sent in tray order.
  const uploadOf=mime=>fake.log.grants.find(g=>g.mime_type===mime).id;
  expect(fake.log.messages.map(({body,kind,attachment_id})=>({body,kind,attachment_id}))).toEqual([
    {body:'Two files for you',kind:'text',attachment_id:undefined},
    {body:'',kind:'audio',attachment_id:uploadOf('audio/mpeg')},
    {body:'',kind:'image',attachment_id:uploadOf('image/png')}]);
  expect(new Set(fake.log.messages.map(m=>m.key)).size).toBe(3);
  expect(fake.log.messages.map(m=>m.version)).toEqual([expect.any(Number),101,102]);
  await expect(page.locator('.composer-file')).toHaveCount(0);

  // Attachment-only: no text needed, the image goes alone.
  await attach(page,{name:'only.png',mimeType:'image/png',buffer:png(1024)});
  await expect(page.locator('.composer-file')).toHaveAttribute('data-state','ready');
  await page.locator('#service-composer .composer-send').click();
  await expect.poll(()=>fake.log.messages.length).toBe(4);
  expect(fake.log.messages[3]).toMatchObject({body:'',kind:'image',attachment_id:'up-3',direction:'out'});
});

test('a team-note file never goes to the customer; drop and paste add files',async({page,baseURL})=>{
  const ticket=await whatsappTicket(page,baseURL);
  const fake=storage(page,baseURL);await fake.ready();
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  await page.locator('[data-mode=note]').click();
  // Paste a screenshot into the text box. Firefox empties the files of a script-made ClipboardEvent's clipboardData
  // (a real paste keeps them), so the same DataTransfer is attached to a plain paste event on every engine.
  await page.locator('#service-composer [name=body]').evaluate(box=>{
    const data=new DataTransfer();data.items.add(new File([new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2])],'image.png',{type:'image/png'}));
    const paste=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(paste,'clipboardData',{value:data});
    box.dispatchEvent(paste);
  });
  const row=page.locator('.composer-file');
  await expect(row).toHaveAttribute('data-state','ready');
  await expect(row.locator('.composer-file-name')).toHaveText('Pasted image 1.png');
  expect(fake.log.grants[0].purpose).toBe('note');
  await page.locator('[data-mode=out]').click();
  await page.locator('#service-composer [name=body]').fill('Sending this out');
  await page.locator('#service-composer .composer-send').click();
  await expect(page.locator('#service-composer .error')).toHaveText('Files added to a team note stay with your team and cannot be sent to the customer.');
  expect(fake.log.messages).toEqual([]);
  await page.locator('[data-mode=note]').click();
  await page.locator('#service-composer .composer-send').click();
  await expect.poll(()=>fake.log.messages.length).toBe(1);
  expect(fake.log.messages[0]).toMatchObject({direction:'note',attachment_id:'up-1',body:'Sending this out'});

  // Drop a document onto the composer.
  await page.locator('#service-composer').evaluate(form=>{
    const data=new DataTransfer();data.items.add(new File(['%PDF-1.7 dropped'],'dropped.pdf',{type:'application/pdf'}));
    form.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));
  });
  await expect(row.locator('.composer-file-name')).toHaveText('dropped.pdf');
});

test('files stay with their conversation, and a channel without media hides the paperclip for replies',async({page,baseURL})=>{
  const tickets=await fixtureTickets(page,baseURL);
  const [first,second]=tickets.whatsapp, messenger=tickets.messenger[0];
  const fake=storage(page,baseURL);await fake.ready();
  await page.goto('/app/inbox?lang=en&ticket='+first.id);
  const releasePut=fake.hold('put');
  await page.locator('#service-composer [name=body]').fill('Draft for the first customer');
  await attach(page,{name:'first.pdf',mimeType:'application/pdf',buffer:pdf(2048)});
  await expect(page.locator('.composer-file')).toHaveAttribute('data-state','uploading');

  // Switching inside the inbox: the second conversation starts with an empty tray, and the upload keeps running for
  // the conversation that started it.
  await openFromList(page,second.id);
  await expect(page.locator(`[data-ticket="${second.id}"]`).first()).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#service-composer [name=body]')).toHaveValue('');
  await expect(page.locator('.composer-file')).toHaveCount(0);
  await expect(page.locator('#service-composer .composer-files')).toBeHidden();
  releasePut();
  await expect.poll(()=>fake.log.scans).toEqual(['up-1']);
  expect(fake.log.grants.map(g=>g.ticket)).toEqual([first.id]);
  await openFromList(page,first.id);
  await expect(page.locator('#service-composer [name=body]')).toHaveValue('Draft for the first customer');
  await expect(page.locator('.composer-file')).toHaveAttribute('data-state','ready');
  await expect(page.locator('.composer-file-name')).toHaveText('first.pdf');
  expect(fake.log.messages).toEqual([]);

  await page.goto('/app/inbox?lang=en&ticket='+messenger.id);
  await expect(page.locator('#attach-file')).toBeHidden();
  await page.locator('[data-mode=note]').click();
  await expect(page.locator('#attach-file')).toBeVisible();
});

// Every state at rest (reduced motion) in both directions and themes: failed, uploading, checking and ready.
for(const [lang,theme] of [['ar','light'],['en','dark']])
test(`the attachment tray passes WCAG 2.2 AA (${lang}, ${theme})`,async({page,baseURL})=>{
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:theme});
  const ticket=await whatsappTicket(page,baseURL);
  const fake=storage(page,baseURL);await fake.ready();
  await page.goto(`/app/inbox?lang=${lang}&ticket=${ticket.id}`);
  await page.evaluate(value=>{document.documentElement.dataset.theme=value},theme);
  fake.failures.scan.push([422,'attachment_active_content_rejected']);
  await attach(page,{name:'rejected.pdf',mimeType:'application/pdf',buffer:pdf(2048)});
  await expect(page.locator('.composer-file[data-state=failed]')).toHaveCount(1);
  await attach(page,{name:'ready.png',mimeType:'image/png',buffer:png(2048)});
  await expect(page.locator('.composer-file[data-state=ready]')).toHaveCount(1);
  const scan=fake.hold('scan');
  await attach(page,{name:'checking.pdf',mimeType:'application/pdf',buffer:pdf(2048)});
  await expect(page.locator('.composer-file[data-state=checking]')).toHaveCount(1);
  const put=fake.hold('put');
  await attach(page,{name:'uploading.pdf',mimeType:'application/pdf',buffer:pdf(2048)});
  await expect(page.locator('.composer-file[data-state=uploading]')).toHaveCount(1);
  const result=await new AxeBuilder({page}).include('#service-composer').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  expect(result.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')).join(', '))).toEqual([]);
  // The tray never pushes the composer wider than its column.
  const box=await page.locator('#service-composer').boundingBox(), files=await page.locator('.composer-files').boundingBox();
  expect(files.x).toBeGreaterThanOrEqual(box.x);expect(files.x+files.width).toBeLessThanOrEqual(box.x+box.width+0.5);
  put();scan();
});

// R12.2 final: the provider verifies this environment's bucket and file validation from the console (no scanner). The response is routed
// here (the test server has no bucket); the server contract itself is covered in tests/test_media_admin_r122.py.
test('provider media verification shows each live check and offers the narrow upload rule', async ({page}) => {
  const verify = {ready: false, upload_origins: ['https://staging.example.test'],
    storage: {configured: true, bucket: 'staging-media', endpoint_host: 'acct.r2.cloudflarestorage.com', reachable: true, write_probe: 'ok', cors: {status: 'missing', missing: ['https://staging.example.test']}},
    validation: {valid_image_accepted: true, executable_rejected: true, script_rejected: true, active_pdf_rejected: true, malware_scan: 'not_performed'},
    limits: {ceiling: 104857600, channels: {whatsapp: {image: {'image/png': 5242880}}}, internal_notes: {}}};
  let corsCalls = 0;
  await page.route('**/api/admin/integrations/media/verify', route => route.fulfill({json: verify}));
  await page.route('**/api/admin/integrations/media/cors', route => { corsCalls++; verify.ready = true; verify.storage.cors = {status: 'ok', missing: []}; return route.fulfill({json: {ok: true}}); });
  await page.goto('/provider/integrations?lang=en');
  await page.locator('[name=email]').fill('ui@example.test');
  await page.locator('[name=password]').fill('ui-only-long-password');
  await page.locator('#login-form [type=submit]').click();
  await page.getByRole('button', {name: 'Verify file storage'}).click();
  const panel = page.locator('#integration-diagnostics-panel');
  await expect(panel.getByText('Uploads are not available yet')).toBeVisible();
  await expect(panel.getByRole('row', {name: /Executable file/})).toContainText('Rejected, as expected');
  await expect(panel.getByRole('row', {name: /PDF with runnable content/})).toContainText('Rejected, as expected');
  // Validation is never presented as a malware scan.
  await expect(panel.getByRole('row', {name: /Malware scanning/})).toContainText('Not used');
  await expect(panel.getByRole('row', {name: /Malware scanning/})).toContainText('This is not a malware scan.');
  await expect(panel.getByRole('row', {name: /Browser upload rule/})).toContainText('Missing one or more origins');
  await panel.getByRole('button', {name: 'Apply the upload rule for these origins'}).click();
  await expect(panel.getByText('Ready for attachments')).toBeVisible();
  expect(corsCalls).toBe(1);
  await expect(panel.getByRole('button', {name: 'Apply the upload rule for these origins'})).toHaveCount(0);
});
