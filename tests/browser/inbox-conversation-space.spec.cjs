const {test,expect}=require('./fixture.cjs');

// P10.4: the open conversation gives its height to the messages. The composer starts at one line and grows with its text
// (field-sizing where supported, the script fallback elsewhere), the status strip stays one line, the send button keeps
// its size on a phone, and the message area carries the chat background.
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
      return {sendWidth:Math.round(send.width),inside:tools.every(r=>r.left>=form.left-0.5&&r.right<=form.right+0.5),
        overflow:document.documentElement.scrollWidth>innerWidth};
    });
    expect(fit.sendWidth).toBeGreaterThanOrEqual(32);
    expect(fit.inside).toBe(true);
    expect(fit.overflow).toBe(false);
    expect(await page.locator('.service-messages').evaluate(el=>getComputedStyle(el).backgroundImage)).toContain('data:image/svg+xml');
  });
}
