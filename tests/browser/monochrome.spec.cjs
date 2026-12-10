const {test,expect}=require('./fixture.cjs');

// R06 owner directive: one monochrome system for general controls in light and dark, from the central tokens; meaning
// keeps its colour (stages, tags, channels, states, chat canvas, analytics), and nothing greys the page with a filter.
const THEMES={
  light:{canvas:'rgb(255, 255, 255)',action:'rgb(23, 23, 23)',onAction:'rgb(255, 255, 255)',selected:'rgb(245, 245, 245)',text:'rgb(23, 23, 23)',focus:'#171717',stage:'#2f56d6',tag:'rgb(234, 240, 255)'},
  dark:{canvas:'rgb(10, 10, 10)',action:'rgb(255, 255, 255)',onAction:'rgb(23, 23, 23)',selected:'rgb(38, 38, 38)',text:'rgb(250, 250, 250)',focus:'#FAFAFA',stage:'#8fa8ff',tag:'rgb(30, 43, 77)'},
};
async function signIn(page,baseURL){
  expect((await page.request.post('/api/auth/login',{headers:{Origin:baseURL},data:{email:'service@example.test',password:'service-test-password'}})).ok()).toBe(true);
}
async function useTheme(page,theme){
  if ((await page.locator('html').getAttribute('data-theme'))!==theme) await page.locator('.theme-control:visible').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
}
// Blue or teal (hue 160-260°, clearly saturated) on a general control: what the monochrome system replaced.
const tinted=`(c)=>{const m=c.match(/[\\d.]+/g);if(!m||m.length<3||(m[3]!==undefined&&+m[3]===0))return false;
  const [r,g,b]=m.slice(0,3).map(v=>v/255),max=Math.max(r,g,b),min=Math.min(r,g,b),l=(max+min)/2,d=max-min;
  if(d<0.12)return false;const s=d/(1-Math.abs(2*l-1));let h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360;
  return s>0.35&&h>=160&&h<=260}`;

for (const theme of ['light','dark']) test(`monochrome controls with protected colours (${theme})`,async({page,baseURL})=>{
  const want=THEMES[theme];
  await page.emulateMedia({reducedMotion:'reduce',colorScheme:theme});
  await page.setViewportSize({width:1440,height:900});
  await signIn(page,baseURL);
  await page.goto('/app/settings?section=organization&lang=en');
  await expect(page.locator('#settings-panel .cx-btn').first()).toBeVisible();
  await useTheme(page,theme);
  const seen=await page.evaluate(()=>{
    const panel=document.querySelector('#settings-panel'),cs=el=>getComputedStyle(el);
    const add=html=>{const box=document.createElement('div');box.innerHTML=html;panel.append(box);return box};
    const primary=add('<button type="button" class="cx-btn cx-primary">Save</button>').firstChild;
    const stage=add('<div class="crm crm"><span class="stage-pill" data-stage="new">New</span></div>').querySelector('.stage-pill');
    const tag=add('<div class="settings-content"><span class="tag-chip" data-color="blue">VIP</span></div>').querySelector('.tag-chip');
    const badge=add('<span class="channel-badge" data-channel="whatsapp"></span>').firstChild;
    const toast=document.querySelector('#toast');toast.textContent='Saved';toast.classList.add('visible');
    const active=document.querySelector('.ws-nav-link.active, .cx-row[aria-current=page], .cx-nav [aria-current=page]');
    const out={
      canvas:cs(document.body).backgroundColor,
      filters:[document.documentElement,document.body,document.querySelector('.app-layout')].map(e=>cs(e).filter),
      primary:[cs(primary).backgroundColor,cs(primary).color],
      toast:[cs(toast).backgroundColor,cs(toast).color],
      active:active?[cs(active).backgroundColor,cs(active).color]:null,
      focus:cs(primary).getPropertyValue('--focus-ring').trim(),
      stage:cs(stage).getPropertyValue('--stage-color').trim().toLowerCase(),
      tag:cs(tag).backgroundColor,
      channel:cs(badge).getPropertyValue('--ch').trim().toLowerCase(),
    };
    toast.classList.remove('visible');
    return out;
  });
  expect(seen.canvas).toBe(want.canvas);
  expect(seen.filters).toEqual(['none','none','none']);
  expect(seen.primary).toEqual([want.action,want.onAction]);
  expect(seen.toast).toEqual([want.action,want.onAction]);
  expect(seen.active).toEqual([want.selected,want.text]);
  expect(seen.focus.toUpperCase()).toBe(want.focus.toUpperCase());
  // Protected: the configured stage colour, a customer tag colour and the channel's brand colour.
  expect(seen.stage).toBe(want.stage);
  expect(seen.tag).toBe(want.tag);
  expect(seen.channel).toBe('#1faa53');

  // General controls on the main modules carry no blue or teal; meaning-carrying elements are exempt.
  for (const path of ['/app/settings?section=organization','/app/inbox','/app/contacts','/app/tasks','/app/workflows','/app/reports']){
    await page.goto(path+(path.includes('?')?'&':'?')+'lang=en');
    await expect(page.locator('.app-main').first()).toBeVisible();
    await expect(page.locator('[aria-busy=true]')).toHaveCount(0);
    const hits=await page.evaluate(src=>{
      const tinted=eval(src);
      const exempt='.channel-badge,.channel-pill,.stage-pill,.stage-dot,.tag-chip,.status,[data-tone],[data-stage],[data-channel],[data-sector],.flag,.lib-card,.tpl-phone,.chart,svg,progress,.dot,.state-art,.graph-node,.node-icon';
      return [...document.querySelectorAll('.app-layout :is(button, a, input, select, textarea, [role=tab], [role=option], summary)')]
        .filter(el=>el.checkVisibility?.()&&!el.closest(exempt))
        .flatMap(el=>{const c=getComputedStyle(el);
          return ['color','backgroundColor','borderTopColor'].filter(k=>tinted(c[k])).map(k=>(el.className||el.tagName)+' '+k+' '+c[k])})
        .slice(0,8);
    },tinted);
    expect(hits,path).toEqual([]);
  }
});
