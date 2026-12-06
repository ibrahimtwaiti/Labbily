// Drives the profiled fixture through the QA screens and summarises database work per screen open.
// Usage: node tools/ai-engineering/request_profile_drive.cjs [screen ...]  (needs PW_CHROMIUM_PATH in this container)
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('@playwright/test');
const {screens, open} = require('../../tests/qa/screens.cjs');

(async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ltees-profile-')), 'requests.jsonl');
  const server = spawn('python', ['tools/ai-engineering/request_profile.py'], {
    env: {...process.env, LABBILY_BROWSER_PORT: '0', LTEES_PROFILE_OUT: out}, stdio: ['ignore', 'pipe', 'ignore']});
  const origin = await new Promise((resolve, reject) => {
    createInterface({input: server.stdout}).on('line', line => { const m = /^BROWSER_FIXTURE_PORT=(\d+)$/.exec(line); if (m) resolve('http://127.0.0.1:' + m[1]); });
    server.on('exit', () => reject(new Error('fixture exited')));
  });
  const browser = await chromium.launch({executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox']});
  const wanted = process.argv.slice(2);
  const contexts = new Map();  // one signed-in session per user: repeated sign-ins hit the login rate limit
  try {
    for (const screen of screens.filter(s => s.user && (!wanted.length || wanted.includes(s.name)))) {
      if (!contexts.has(screen.user.email)) {
        const context = await browser.newContext({baseURL: origin, viewport: {width: 1440, height: 1000}});
        contexts.set(screen.user.email, await context.newPage());
      }
      const page = contexts.get(screen.user.email);
      await open(page, screen, 'en');                      // signs in on first use only
      await page.request.get('/__mark__/start-' + screen.name);
      await page.goto(screen.path + '?lang=en');           // the measured cold screen open in a signed-in session
      await page.waitForLoadState('networkidle');
      await page.request.get('/__mark__/end-' + screen.name);
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
  const rows = fs.readFileSync(out, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const summary = [];
  let current = null;
  for (const row of rows) {
    const mark = /^\/__mark__\/(start|end)-(.+)$/.exec(row.path);
    if (mark) { current = mark[1] === 'start' ? {screen: mark[2], api: 0, connections: 0, statements: 0, max_conn: 0, ms: 0} : (summary.push(current), null); continue; }
    if (!current || !row.path.startsWith('/api/')) continue;
    current.api += 1; current.connections += row.connections; current.statements += row.statements;
    current.max_conn = Math.max(current.max_conn, row.connections); current.ms += row.ms;
  }
  const api = rows.filter(r => r.path.startsWith('/api/'));
  const top = Object.values(api.reduce((acc, r) => { const k = r.method + ' ' + r.path.replace(/[0-9a-f-]{8,}/g, '{id}');
    acc[k] = acc[k] || {endpoint: k, calls: 0, connections: 0, statements: 0}; acc[k].calls++; acc[k].connections += r.connections; acc[k].statements += r.statements; return acc; }, {}))
    .sort((a, b) => b.connections / b.calls - a.connections / a.calls).slice(0, 12);
  console.log(JSON.stringify({screens: summary, heaviest_endpoints_by_connections_per_call: top}, null, 1));
})().catch(error => { console.error(error); process.exit(1); });
