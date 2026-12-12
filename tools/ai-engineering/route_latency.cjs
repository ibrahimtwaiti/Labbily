// In-app route latency on the disposable browser fixture: time from a rail click to the route clearing aria-busy,
// and the layout shift of that navigation. Median of --rounds rounds per route, warm (route chunks cached after
// round one), 1440 px, Arabic. Usage: node tools/ai-engineering/route_latency.cjs [--rounds 5] [route ...]
// Needs PW_CHROMIUM_PATH in this container. Prints JSON; never touches hosted environments.
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {chromium} = require('@playwright/test');

const args = process.argv.slice(2);
const at = args.indexOf('--rounds');
const rounds = at < 0 ? 5 : Number(args.splice(at, 2)[1]);
const routes = args.length ? args : ['overview', 'inbox', 'contacts', 'tasks', 'campaigns', 'reports', 'channels', 'settings'];
const median = values => { const s = [...values].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

(async () => {
  const server = spawn('python', ['scripts/browser_server.py'], {env: {...process.env, PYTHONPATH: process.cwd(), LABBILY_BROWSER_PORT: '0'}, stdio: ['ignore', 'pipe', 'ignore']});
  const origin = await new Promise((resolve, reject) => {
    createInterface({input: server.stdout}).on('line', line => { const m = /^BROWSER_FIXTURE_PORT=(\d+)$/.exec(line); if (m) resolve('http://127.0.0.1:' + m[1]); });
    server.on('exit', () => reject(new Error('fixture exited')));
  });
  const browser = await chromium.launch({executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox']});
  const results = {};
  try {
    const page = await (await browser.newContext({baseURL: origin, viewport: {width: 1440, height: 1000}, reducedMotion: 'reduce'})).newPage();
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({type: 'layout-shift', buffered: true});
    });
    await page.goto('/app/overview?lang=ar');
    await page.locator('[name=email]').fill('service@example.test');
    await page.locator('[name=password]').fill('service-test-password');
    await page.locator('#login-form [type=submit]').click();
    await page.waitForURL(url => !url.pathname.startsWith('/login'));
    await page.waitForSelector('.app-main:not([aria-busy])');
    for (let round = 0; round < rounds; round++) {
      for (const route of routes) {
        const link = page.locator(`#workspace-nav a[href="/app/${route}"]`);
        if (!(await link.isVisible()) && await page.locator('.ws-nav-more:not([open]) > summary').count()) await page.locator('.ws-nav-more > summary').click();
        if (!(await link.isVisible())) continue;
        const before = await page.evaluate(() => window.__cls);
        const started = Date.now();
        await link.click();
        await page.waitForFunction(r => document.querySelector('.app-layout')?.dataset.view === r && !document.querySelector('.app-main[aria-busy], #main[aria-busy]'), route);
        const ms = Date.now() - started;
        const cls = await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(window.__cls)))));
        (results[route] ||= {ms: [], cls: []}).ms.push(ms);
        results[route].cls.push(+(cls - before).toFixed(4));
      }
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
  const summary = Object.fromEntries(Object.entries(results).map(([route, r]) => [route, {
    first_ms: r.ms[0], warm_median_ms: median(r.ms.slice(1).length ? r.ms.slice(1) : r.ms), max_cls: Math.max(...r.cls)}]));
  console.log(JSON.stringify({rounds, viewport: 1440, lang: 'ar', routes: summary}, null, 1));
})().catch(error => { console.error(error); process.exit(1); });
