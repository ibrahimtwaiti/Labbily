const {test,expect}=require('./fixture.cjs');

// P10.4: the open conversation gives its height to the messages. The composer starts at one line and grows with its text
// (field-sizing where supported, the script fallback elsewhere), the status strip stays one line, the send button keeps
// its size on a phone, and the open conversation carries the chat background.
async function openConversation(page,baseURL,lang){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},
    data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await page.goto(`/app/inbox?lang=${lang}&ticket=${ticket.id}`);
  const box=page.locator('#service-composer textarea[name=body]');
  await expect(box).toBeVisible();
  return box;
}
const height=locator=>locator.evaluate(el=>el.getBoundingClientRect().height);

for(const lang of ['ar','en']){
  test(`composer grows with its text and returns to one line (${lang})`,async({page,baseURL})=>{
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const box=await openConversation(page,baseURL,lang);
    const empty=await height(box);
    expect(empty).toBeLessThanOrEqual(48);
    // One line of text: the whole composer stays inside the 56-76 px guideline on a mouse-driven screen.
    await box.fill('Hello');
    const form=await height(page.locator('#service-composer'));
    if(await page.evaluate(()=>matchMedia('(pointer: fine)').matches)) expect(form).toBeLessThanOrEqual(76);
    await box.fill('');
    await expect(box).toHaveAttribute('aria-describedby','composer-hint');
    await expect(page.locator('#composer-hint')).toHaveClass(/visually-hidden/);
    await box.fill('one\ntwo\nthree');
    await expect.poll(()=>height(box)).toBeGreaterThan(empty+20);
    await box.fill(Array.from({length:30},(_,i)=>'line '+i).join('\n'));
    await expect.poll(()=>height(box)).toBe(220);
    // Clearing goes through the value setter too (sending a message resets the field this way).
    await box.evaluate(el=>{el.value='';});
    await expect.poll(()=>height(box)).toBe(empty);
    expect(errors).toEqual([]);
  });

  test(`status strip stays one line and the composer fits the viewport (${lang})`,async({page,baseURL})=>{
    await openConversation(page,baseURL,lang);
    const strip=page.locator('.thread-status');
    await expect(strip).toHaveAttribute('role','group');
    const lines=await strip.evaluate(el=>{
      const tops=new Set([...el.children].filter(c=>c.getClientRects().length).map(c=>Math.round(c.getBoundingClientRect().top)));
      return {rows:tops.size,overflowX:getComputedStyle(el).overflowX};
    });
    expect(lines).toEqual({rows:1,overflowX:'auto'});
    const fit=await page.evaluate(()=>{
      const form=document.querySelector('#service-composer').getBoundingClientRect();
      const send=document.querySelector('#service-composer .composer-send').getBoundingClientRect();
      const tools=[...document.querySelectorAll('.composer-tools > :not(.composer-spacer)')].map(e=>e.getBoundingClientRect());
      const targets=[...document.querySelectorAll('.composer-tools :is(.ws-icon-button,.composer-modes button,.composer-send)')].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
      return {sendWidth:Math.round(send.width),inside:tools.every(r=>r.left>=form.left-0.5&&r.right<=form.right+0.5),
        toolRows:new Set([...document.querySelectorAll('.composer-tools > :not(.composer-spacer,.composer-send)')].map(e=>Math.round(e.getBoundingClientRect().top/4))).size,
        smallest:Math.round(Math.min(...targets.flatMap(r=>[r.width,r.height]))),coarse:matchMedia('(pointer: coarse)').matches,
        overflow:document.documentElement.scrollWidth>innerWidth};
    });
    expect(fit.sendWidth).toBeGreaterThanOrEqual(32);
    // Touch screens keep full-size targets (40 px) for every tool, not just a fit inside the row.
    expect(fit.smallest).toBeGreaterThanOrEqual(fit.coarse?40:28);
    // The tools stay on one row (a wrapped row would push the composer up).
    expect(fit.toolRows).toBe(1);
    expect(fit.inside).toBe(true);
    expect(fit.overflow).toBe(false);
    // R01: the chat background is painted on the open thread, so it continues behind the composer.
    expect(await page.locator('.service-thread').evaluate(el=>getComputedStyle(el).backgroundImage)).toContain('data:image/svg+xml');
  });
}

// Messages written through the API as the signed-in member (notes need no channel delivery).
async function note(page,ticketId,body){
  const origin=new URL(page.url()).origin;
  const me=await (await page.request.get('/api/me')).json();
  const {version}=await (await page.request.get('/api/v2/tickets/'+ticketId)).json();
  const r=await page.request.post('/api/v2/tickets/'+ticketId+'/messages',{headers:{Origin:origin,'X-CSRF-Token':me.csrf,'Idempotency-Key':crypto.randomUUID()},
    data:{direction:'note',body,version}});
  expect(r.status()).toBe(201);
}

// The bubble clock and the list row, read independently, against the organization's timezone.
const clock=(seconds,zone)=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit'}).format(new Date(seconds*1000));
async function expectOrganizationTimes(page,{first,second,zone,firstAt,secondAt}){
  await expect(first.locator('time')).toHaveAttribute('datetime',new Date(firstAt*1000).toISOString());
  await expect(first.locator('time')).toHaveText(clock(firstAt,zone));
  await expect(second.locator('time')).toHaveAttribute('datetime',new Date(secondAt*1000).toISOString());
  await expect(second.locator('time')).toHaveText(clock(secondAt,zone));
  const row=page.locator('.inbox-row.active time');
  await expect(row).toHaveAttribute('datetime',new Date(secondAt*1000).toISOString());
  await expect(row).toHaveText(clock(secondAt,zone));
}

test.describe('in a browser far from the organization',()=>{
test.use({timezoneId:'America/New_York'});
test('bubbles group consecutive notes, name their author and show the organization time',async({page,baseURL})=>{
  const box=await openConversation(page,baseURL,'en');
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await note(page,ticket.id,'First note');
  await note(page,ticket.id,'Second note');
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  await expect(box).toBeVisible();
  const first=page.locator('.message.note',{hasText:'First note'}), second=page.locator('.message.note',{hasText:'Second note'});
  await expect(first.locator('.message-sender')).toContainText('Internal note');
  await expect(first).not.toHaveClass(/continued/);
  await expect(second).toHaveClass(/continued/);
  await expect(second.locator('.message-sender')).toBeHidden();
  await expect(first.locator('time')).toHaveText(/^\d{1,2}:\d{2}$/);
  await expect(first.locator('time')).toHaveAttribute('title',/2\d{3}/);
  // Times and the list follow the organization's timezone (Asia/Riyadh in the fixture), not the browser's.
  // Each bubble shows its own time; the list row shows the conversation's latest activity, which is the second note.
  const zone=(await (await page.request.get('/api/me')).json()).timezone;
  const detail=await (await page.request.get('/api/v2/tickets/'+ticket.id)).json();
  const notes=detail.messages.filter(m=>m.direction==='note');
  const [firstNote,secondNote]=notes.slice(-2);
  expect([firstNote.body,secondNote.body]).toEqual(['First note','Second note']);
  expect(secondNote.created_at).toBeGreaterThanOrEqual(firstNote.created_at);
  expect(detail.updated_at).toBe(secondNote.created_at);
  await expectOrganizationTimes(page,{first,second,zone,firstAt:firstNote.occurred_at,secondAt:secondNote.occurred_at});
  // The customer message keeps its reply action as a labelled button.
  await expect(page.locator('.message.in [data-reply]').first()).toHaveAttribute('aria-label','Reply to this message');
});

// Two notes one second either side of a minute boundary: the bubbles show different minutes and the list shows the later
// one. The server stamps both the note and the conversation's updated_at with the same second, so the responses are
// rewritten the same way (checked against the real API in the test above).
test('notes that straddle a minute show their own minutes and the list shows the latest',async({page,baseURL})=>{
  const box=await openConversation(page,baseURL,'en');
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await note(page,ticket.id,'First note');
  await note(page,ticket.id,'Second note');
  const zone=(await (await page.request.get('/api/me')).json()).timezone;
  const day=s=>new Intl.DateTimeFormat('en-CA',{timeZone:zone}).format(new Date(s*1000));
  const now=Math.floor(Date.now()/1000);
  let boundary=Math.floor(now/60)*60-120;                     // today in the organization's timezone
  if(day(boundary-1)!==day(now)) boundary+=240;
  const firstAt=boundary-1, secondAt=boundary+1;
  expect(clock(firstAt,zone)).not.toBe(clock(secondAt,zone));
  await page.route(/\/api\/v2\/tickets\/[^/?]+$/,async route=>{
    const response=await route.fetch();const json=await response.json();
    for(const m of json.messages){
      if(m.body==='First note'){m.occurred_at=m.created_at=firstAt}
      if(m.body==='Second note'){m.occurred_at=m.created_at=secondAt}
    }
    json.updated_at=secondAt;
    await route.fulfill({response,json});
  });
  await page.route(/\/api\/v2\/tickets(\?.*)?$/,async route=>{
    const response=await route.fetch();const json=await response.json();
    for(const t of json) if(t.id===ticket.id) t.updated_at=secondAt;
    await route.fulfill({response,json});
  });
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  await expect(box).toBeVisible();
  const first=page.locator('.message.note',{hasText:'First note'}), second=page.locator('.message.note',{hasText:'Second note'});
  await expect(second).toHaveClass(/continued/);
  await expectOrganizationTimes(page,{first,second,zone,firstAt,secondAt});
});
});

test('a message that arrives while scrolled up offers a jump instead of moving the reader',async({page,baseURL})=>{
  await openConversation(page,baseURL,'en');
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  for(let i=0;i<14;i++) await note(page,ticket.id,'Earlier note '+i+'\nwith a second line');
  await page.goto('/app/inbox?lang=en&ticket='+ticket.id);
  const messages=page.locator('.service-messages');
  await expect(messages.locator('.message',{hasText:'Earlier note 13'})).toBeVisible();
  // The live stream's first snapshot settles the thread before the reader scrolls up.
  await expect(page.locator('#stream-status')).toHaveAttribute('data-online','true');
  await messages.evaluate(el=>{el.scrollTop=0});
  await note(page,ticket.id,'Arrived while reading');
  // The live stream brings the message in; no manual refresh.
  await expect(messages.locator('.message',{hasText:'Arrived while reading'})).toHaveCount(1);
  const jump=page.locator('#jump-latest');
  await expect(jump).toBeVisible();
  expect(await messages.evaluate(el=>el.scrollTop)).toBe(0);
  await jump.click();
  await expect(jump).toBeHidden();
  await expect.poll(()=>messages.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(2);
  await expect(page.locator('#service-composer textarea[name=body]')).toBeFocused();
});

test('opening a conversation shows its skeleton, one status, until it arrives',async({page,baseURL})=>{
  await openConversation(page,baseURL,'en');
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  let release;const held=new Promise(r=>{release=r});
  await page.route('**/api/v2/tickets/'+ticket.id,async route=>{await held;await route.continue()});
  const back=page.locator('#back-to-tickets');
  if(await back.isVisible()) await back.click();
  await page.locator(`[data-ticket="${ticket.id}"]`).click();
  const skeleton=page.locator('.thread-skeleton[role=status]');
  await expect(skeleton).toBeVisible();
  await expect(page.locator('#service-thread [role=status]')).toHaveCount(1);
  await expect(page.locator('.request-activity')).toBeHidden();
  release();
  await expect(skeleton).toHaveCount(0);
  await expect(page.locator('#service-composer')).toBeVisible();
});

// Delivery states and media are rendered from the ticket payload; the fixture channel has no credentials to send,
// so the synthetic replies are added to the response the page receives.
async function withSyntheticReplies(page){
  await page.route(/\/api\/v2\/tickets\/[^/?]+$/,async route=>{
    const response=await route.fetch();const ticket=await response.json();
    const first=ticket.messages[0], at=first.occurred_at;
    const reply=(id,status,extra={})=>({...first,id,direction:'out',status,body:extra.body||'Reply '+status,occurred_at:at+60,author_id:null,agent_result:null,reply_to_id:null,kind:'text',...extra});
    ticket.messages.push(reply('r-read','read'),reply('r-delivered','delivered'),reply('r-queued','queued'),reply('r-failed','failed'),
      reply('r-photo','delivered',{kind:'image',body:'Receipt',attachment:{id:'att-1',mime_type:'image/png',size_bytes:4096}}),
      reply('r-template','sent',{kind:'template',body:'Appointment reminder'}));
    await route.fulfill({response,json:ticket});
  });
}

for(const lang of ['ar','en'])
test(`replies show delivery ticks with their names and media as a chip (${lang})`,async({page,baseURL})=>{
  await withSyntheticReplies(page);
  await openConversation(page,baseURL,lang);
  const names={ar:{read:'مقروء',delivered:'تم التسليم',queued:'في طابور الإرسال',failed:'فشل'},en:{read:'Read',delivered:'Delivered',queued:'Queued',failed:'Failed'}}[lang];
  for(const [state,name] of Object.entries(names)){
    const mark=page.locator(`[data-message="r-${state}"] .message-state`);
    await expect(mark).toHaveAttribute('role','img');
    await expect(mark).toHaveAttribute('aria-label',name);
  }
  expect(await page.locator('[data-message="r-read"] .message-state').evaluate(el=>getComputedStyle(el).color))
    .not.toBe(await page.locator('[data-message="r-delivered"] .message-state').evaluate(el=>getComputedStyle(el).color));
  const photo=page.locator('[data-message="r-photo"] .message-media');
  await expect(photo).toHaveAttribute('data-download-media','att-1');
  await expect(photo).toContainText(lang==='ar'?'صورة':'Image');
  await expect(photo).toContainText('4 KB');
  await expect(page.locator('[data-message="r-template"] .message-media')).toContainText(lang==='ar'?'قالب واتساب':'WhatsApp template');
  // Downloading asks the server for a short-lived link for this attachment only.
  const asked=page.waitForRequest(r=>r.url().endsWith('/api/v2/attachments/att-1/download'));
  await page.route('**/api/v2/attachments/att-1/download',route=>route.fulfill({json:{url:'about:blank'}}));
  await photo.click();
  await asked;
});

// A webhook that arrives late can put an earlier day after a later one (the thread is in arrival order). Each
// separator still needs its own row: with the date as the only key, every live re-render added another separator.
test('a late message from an earlier day keeps one separator per day change across live updates',async({page,baseURL})=>{
  const day=864e2, now=Math.floor(Date.now()/1000);
  await page.route(/\/api\/v2\/tickets\/[^/?]+$/,async route=>{
    const response=await route.fetch();const ticket=await response.json();
    const first=ticket.messages[0];
    const at=(id,occurred,body)=>({...first,id,body,direction:'in',occurred_at:occurred,created_at:now-60,agent_result:null,reply_to_id:null,kind:'text'});
    ticket.messages.unshift(at('d2',now-2*day,'Two days ago'),at('d1',now-day,'Yesterday'),at('d2-late',now-2*day+30,'Two days ago, delivered late'));
    await route.fulfill({response,json:ticket});
  });
  await openConversation(page,baseURL,'en');
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await expect(page.locator('#stream-status')).toHaveAttribute('data-online','true');
  const thread=page.locator('.service-messages');
  for(const body of ['Live update one','Live update two','Live update three']){
    await note(page,ticket.id,body);
    await expect(thread.locator('.message',{hasText:body})).toHaveCount(1);
  }
  const rows=await thread.evaluate(el=>[...el.children].map(c=>({key:c.dataset.message,sep:c.classList.contains('day-sep')})));
  expect(new Set(rows.map(r=>r.key)).size).toBe(rows.length);
  // two days ago | yesterday | two days ago (late) | today
  expect(rows.filter(r=>r.sep).length).toBe(4);
});
