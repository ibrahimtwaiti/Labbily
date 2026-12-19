// Inbox conversation layout metrics on the disposable browser fixture: thread header, status row, message region and
// composer heights, the message region's share of the viewport, and how the message box grows (empty, 3 lines,
// 30 lines). Usage: node tools/ai-engineering/inbox_metrics.cjs [--viewports 1440x1000,390x844] [--langs ar,en]
// Needs PW_CHROMIUM_PATH in this container. Prints JSON; never touches hosted environments.
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {chromium} = require('@playwright/test');

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args.splice(i, 2)[1].split(','); };
const viewports = option('viewports', ['1440x1000', '390x844']).map(v => v.split('x').map(Number));
const langs = option('langs', ['ar', 'en']);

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
      const login = await page.request.post('/api/auth/login', {headers: {Origin: origin}, data: {email: 'service@example.test', password: 'service-test-password'}});
      if (!login.ok()) throw new Error('login failed');
      const ticket = (await (await page.request.get('/api/v2/tickets')).json())[0];
      for (const lang of langs) {
        await page.goto(`/app/inbox?lang=${lang}&ticket=${ticket.id}`);
        await page.waitForSelector('.app-main:not([aria-busy]) #service-composer textarea');
        const box = page.locator('#service-composer textarea[name=body]');
        const h = sel => page.evaluate(s => { const el = document.querySelector(s); if (!el || !el.getClientRects().length) return 0; return Math.round(el.getBoundingClientRect().height * 10) / 10; }, sel);
        const row = {lang, viewport: `${width}x${height}`};
        row.thread_header = await h('.service-thread-head');
        row.status_row = await h('.thread-status');
        row.messages = await h('.service-messages');
        row.composer_wrap = await h('.composer-wrap');
        row.composer_empty = await h('#service-composer');
        row.hint_visible = await page.evaluate(() => { const el = document.querySelector('.composer-hint'); if (!el) return false; const r = el.getBoundingClientRect(); return r.height > 2 && getComputedStyle(el).display !== 'none'; });
        row.messages_share = Math.round(row.messages / height * 1000) / 10;
        await box.fill('one\ntwo\nthree');
        row.textarea_3_lines = await h('#service-composer textarea[name=body]');
        await box.fill(Array.from({length: 30}, (_, i) => 'line ' + i).join('\n'));
        row.textarea_30_lines = await h('#service-composer textarea[name=body]');
        await box.fill('');
        row.textarea_cleared = await h('#service-composer textarea[name=body]');
        results.push(row);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
  console.log(JSON.stringify(results, null, 1));
})().catch(error => { console.error(error); process.exit(1); });
