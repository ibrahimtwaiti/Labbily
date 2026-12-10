const {test,expect}=require('./fixture.cjs');

// UX reset rollout R01 (owner-observed): the area around and below the rounded composer is the conversation canvas,
// not a white strip. The composer itself stays white (light) and the dark theme keeps a dark canvas with no beige.
const BEIGE='rgb(239, 234, 226)',WHITE='rgb(255, 255, 255)';
async function openConversation(page,baseURL,lang){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},
    data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
  const ticket=(await (await page.request.get('/api/v2/tickets')).json())[0];
  await page.goto(`/app/inbox?lang=${lang}&ticket=${ticket.id}`);
  await expect(page.locator('#service-composer textarea[name=body]')).toBeVisible();
}
// The colour a person sees at a point: the first element under it with a background colour or image.
const probe=page=>page.evaluate(()=>{
  const seen=(x,y)=>{
    for(let el=document.elementFromPoint(x,y);el;el=el.parentElement){
      const cs=getComputedStyle(el);
      if(cs.backgroundColor!=='rgba(0, 0, 0, 0)'||cs.backgroundImage!=='none')return {color:cs.backgroundColor,pattern:cs.backgroundImage.includes('svg'),cls:el.className};
    }
    return null;
  };
  const wrap=document.querySelector('.composer-wrap').getBoundingClientRect(),c=document.querySelector('#service-composer').getBoundingClientRect();
  const cy=c.top+c.height/2;
  return {composer:getComputedStyle(document.querySelector('#service-composer')).backgroundColor,
    wrap:getComputedStyle(document.querySelector('.composer-wrap')).backgroundColor,
    // Gutters beside the composer, the strip below it, and the messages just above it.
    start:seen(Math.min(c.left,c.right)-3,cy),end:seen(Math.max(c.left,c.right)+3,cy),
    below:seen(c.left+c.width/2,Math.min(wrap.bottom-2,c.bottom+3)),above:seen(c.left+c.width/2,c.top-12),
    bottomGap:wrap.bottom-c.bottom,overflow:document.documentElement.scrollWidth-innerWidth};
});

for (const theme of ['light','dark']) for (const [lang,width] of [['ar',1440],['en',1440],['ar',390]]) {
  test(`R01: the composer sits on the conversation canvas (${theme}, ${lang}, ${width}px)`,async({page,baseURL})=>{
    await page.emulateMedia({colorScheme:theme});
    await page.setViewportSize({width,height:900});
    await openConversation(page,baseURL,lang);
    const details=page.locator('#thread-details');
    const states=width>760&&await details.isVisible()?['closed','open']:['as shown'];
    for (const state of states) {
      if (state!=='as shown') {
        const open=await page.locator('#customer-context').isVisible();
        if ((state==='open')!==open) await details.click();
        await expect(page.locator('#customer-context')).toBeVisible({visible:state==='open'});
      }
      for (const focus of [false,true]) {
        if (focus) await page.locator('#service-composer textarea[name=body]').focus(); else await page.locator('.service-thread-head').click({position:{x:4,y:4}});
        for (const text of ['','Line\n'.repeat(6)]) {
          await page.locator('#service-composer textarea[name=body]').fill(text);
          const g=await probe(page);
          const label=`${state} focus=${focus} lines=${text.split('\n').length}`;
          expect(g.overflow,label).toBeLessThanOrEqual(1);
          expect(g.wrap,label).toBe('rgba(0, 0, 0, 0)');
          for (const k of ['start','end','below','above']) {
            if (theme==='light') expect(g[k]?.color,`${k} ${label}`).toBe(BEIGE);
            else expect(g[k]?.color,`${k} ${label}`).not.toBe(BEIGE);
            expect(g[k]?.pattern,`${k} pattern ${label}`).toBe(true);
          }
          if (theme==='light') expect(g.composer,label).toBe(WHITE);
          else expect(g.composer,label).not.toBe(WHITE);
        }
      }
    }
  });
}

// R04 (owner-observed): no unused band below the inbox. The thread and the conversation list reach the bottom of the
// viewport, the composer sits at the bottom of the thread, and the page itself does not scroll (each pane scrolls alone).
for (const [width,height] of [[1440,900],[820,1180],[390,844]]) test(`R04: the inbox fills the viewport at ${width}px`,async({page,baseURL})=>{
  await page.setViewportSize({width,height});
  await openConversation(page,baseURL,'ar');
  const m=await page.evaluate(()=>{
    const bottom=s=>{const el=document.querySelector(s);if(!el||!el.getClientRects().length)return null;return el.getBoundingClientRect().bottom};
    return {vh:innerHeight,thread:bottom('#service-thread'),list:bottom('.service-list'),wrap:bottom('.composer-wrap'),
      composer:bottom('#service-composer'),pageScroll:document.documentElement.scrollHeight-innerHeight,
      messages:getComputedStyle(document.querySelector('.service-messages')).overflowY};
  });
  expect(m.vh-m.thread).toBeLessThanOrEqual(1);
  if(m.list!==null)expect(m.vh-m.list).toBeLessThanOrEqual(1);
  expect(m.vh-m.wrap).toBeLessThanOrEqual(1);
  expect(m.wrap-m.composer).toBeLessThanOrEqual(16);
  expect(m.pageScroll).toBeLessThanOrEqual(0);
  expect(['auto','scroll']).toContain(m.messages);
});
