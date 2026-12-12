// Date and time picker metrics on the disposable component gallery: popover size, day cell, time option and column
// sizes, and whether the popover stays inside the viewport, for the date-time, date and time pickers.
// Usage: node tools/ai-engineering/picker_metrics.cjs [--viewports 1440x1000,820x1180,390x844] [--langs ar,en]
// Needs PW_CHROMIUM_PATH in this container. Prints JSON; never touches hosted environments.
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {chromium} = require('@playwright/test');

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args.splice(i, 2)[1].split(','); };
const viewports = option('viewports', ['1440x1000', '820x1180', '390x844']).map(v => v.split('x').map(Number));
const langs = option('langs', ['ar', 'en']);
const fields = ['due', 'end', 'at'];

(async () => {
  const server = spawn('python', ['scripts/browser_server.py'], {env: {...process.env, PYTHONPATH: process.cwd(), LABBILY_BROWSER_PORT: '0'}, stdio: ['ignore', 'pipe', 'ignore']});
  const origin = await new Promise((resolve, reject) => {
    createInterface({input: server.stdout}).on('line', line => { const m = /^BROWSER_FIXTURE_PORT=(\d+)$/.exec(line); if (m) resolve('http://127.0.0.1:' + m[1]); });
    server.on('exit', () => reject(new Error('fixture exited')));
  });
  const browser = await chromium.launch({executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox']});
  const results = [];
  try {
    for (const [width, height] of viewports) {
      const context = await browser.newContext({baseURL: origin, viewport: {width, height}, reducedMotion: 'reduce'});
      const page = await context.newPage();
      for (const lang of langs) {
        await page.goto('/__test__/components?lang=' + lang);
        for (const name of fields) {
          const trigger = page.locator('.v3-date').filter({has: page.locator(`[name=${name}]`)}).locator('.v3-trigger');
          await trigger.scrollIntoViewIfNeeded();
          await trigger.click();
          const pop = page.locator('.v3-pop[role=dialog]');
          await pop.waitFor();
          const row = await pop.evaluate(el => {
            const box = e => e ? e.getBoundingClientRect() : null, r = box(el);
            const day = box(el.querySelector('.v3-day')), opt = box(el.querySelector('.v3-col [role=option]')), col = box(el.querySelector('.v3-col'));
            const round = n => n == null ? null : Math.round(n * 10) / 10;
            return {pop_w: round(r.width), pop_h: round(r.height), day: round(day?.height), option: round(opt?.height), column_h: round(col?.height),
              footer_h: round(box(el.querySelector('footer'))?.height), sheet: el.classList.contains('v3-sheet'),
              inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
              scrolls: el.scrollHeight > el.clientHeight + 1 || [...el.querySelectorAll('.v3-dt-body')].some(b => b.scrollHeight > b.clientHeight + 1)};
          });
          results.push({lang, viewport: `${width}x${height}`, field: name, ...row});
          await page.keyboard.press('Escape');
          await pop.waitFor({state: 'detached'});
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
  console.log(JSON.stringify(results, null, 1));
})().catch(error => { console.error(error); process.exit(1); });
