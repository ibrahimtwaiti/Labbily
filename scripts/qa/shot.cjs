// Quick screenshots of signed-in workspace screens for design review (P9-R).
// Usage: node scripts/qa/shot.cjs <origin> <path> [--w 1440,390] [--lang ar,en] [--theme light,dark]
//        [--email service@example.test --password service-test-password] [--click selector] [--out qa-reports/shots]
//        [--post /api/__test__/inbox-fixture]  (POST once after sign-in, then reload)
// Output files: <out>/<name>-<lang>-<theme>-<width>.png. Prints one line per file and any horizontal overflow.
const {chromium} = require('@playwright/test');
const {mkdirSync} = require('node:fs');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const [origin, path] = args;
const widths = opt('w', '1440').split(',').map(Number);
const langs = opt('lang', 'ar').split(',');
const themes = opt('theme', 'light').split(',');
const out = opt('out', 'qa-reports/shots');
const click = opt('click', '');
const name = opt('name', path.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home');
mkdirSync(out, {recursive: true});
(async () => {
  const browser = await chromium.launch({executablePath: process.env.PW_CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox']}).catch(() => chromium.launch({args: ['--no-sandbox']}));
  let storageState;  // sign in once per run: the fixture enforces the real login rate limit
  for (const theme of themes) for (const lang of langs) for (const width of widths) {
    const context = await browser.newContext({viewport: {width, height: width < 600 ? 844 : 1000}, colorScheme: theme, deviceScaleFactor: 1, storageState});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(origin + path + (path.includes('?') ? '&' : '?') + 'lang=' + lang);
    if (await page.locator('#login-form').waitFor({timeout: 4000}).then(() => true, () => false)) {
      await page.locator('[name=email]').fill(opt('email', 'service@example.test'));
      await page.locator('[name=password]').fill(opt('password', 'service-test-password'));
      await page.locator('#login-form [type=submit]').click();
      await page.waitForURL(u => !/login/.test(String(u)), {timeout: 8000}).catch(() => {});
      await page.waitForLoadState('networkidle');
      storageState = await context.storageState();
    }
    if (opt('post', '') && !globalThis.posted) {
      globalThis.posted = true;
      await page.evaluate(async url => { const me = await (await fetch('/api/me')).json(); await fetch(url, {method: 'POST', headers: {'X-CSRF-Token': me.csrf, 'Content-Type': 'application/json'}, body: '{}'}); }, opt('post', ''));
      await page.reload();
    }
    await page.evaluate(t => { try { localStorage.setItem('labbily.appearance', t); document.documentElement.dataset.theme = t; } catch {} }, theme);
    if (click) { await page.locator(click).first().click(); }
    await page.locator('.service-ticket, main').first().waitFor().catch(() => {});
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const file = `${out}/${name}-${lang}-${theme}-${width}.png`;
    await page.screenshot({path: file, fullPage: opt('full', '') === '1'});
    console.log(file, overflow > 1 ? `OVERFLOW ${overflow}px` : 'ok', errors.length ? 'ERRORS ' + errors.slice(0, 3).join(' | ') : '');
    await context.close();
  }
  await browser.close();
})();
