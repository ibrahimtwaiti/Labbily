// Lighthouse lab audit of authenticated workspace screens on the isolated browser fixture (never production).
// Usage: node scripts/qa/lighthouse.mjs [label] [screen ...]   -> qa-reports/lighthouse/<label>.json and a summary table.
// Compare two revisions only with the same machine, fixture, runs and throttling; lab numbers are not field data.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import lighthouse from 'lighthouse';
const require = createRequire(import.meta.url);
const {chromium} = require('@playwright/test');
const {screens, open} = require('../../tests/qa/screens.cjs');

const label = process.argv[2] || 'current';
const wanted = process.argv.slice(3);
const runs = Number(process.env.LH_RUNS || 3);
const port = 9300 + Math.floor(Math.random() * 500);

const server = spawn('python', ['-m', 'scripts.browser_server'], {env: {...process.env, LABBILY_BROWSER_PORT: '0'}, stdio: ['ignore', 'pipe', 'inherit']});
const origin = await new Promise((resolve, reject) => {
  createInterface({input: server.stdout}).on('line', line => { const m = /^BROWSER_FIXTURE_PORT=(\d+)$/.exec(line); if (m) resolve('http://127.0.0.1:' + m[1]); });
  server.on('exit', () => reject(new Error('fixture exited')));
});
// A persistent context is the browser's default context, so Lighthouse (attached over CDP) shares the signed-in session.
const browser = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'labbily-lh-')), {executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', `--remote-debugging-port=${port}`], baseURL: origin, viewport: {width: 1440, height: 1000}});
const median = values => { const s = [...values].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const results = [];
try {
  const page = browser.pages()[0] || await browser.newPage();
  for (const screen of screens.filter(s => s.user && (!wanted.length || wanted.includes(s.name)))) {
    await open(page, screen, 'en');                       // signs in; Lighthouse reuses the session cookie
    const samples = [];
    const target = origin + screen.path + '?lang=en';
    for (let i = 0; i < runs; i++) {
      const {lhr} = await lighthouse(target, {port, output: 'json', logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices'],
        formFactor: 'desktop', screenEmulation: {mobile: false, width: 1440, height: 1000, deviceScaleFactor: 1, disabled: false}, throttlingMethod: 'simulate', disableStorageReset: true});
      const a = lhr.audits, reqs = a['network-requests'].details?.items || [];
      // Decoded size: the warm session serves assets from cache, so transfer size would read as zero.
      const bytes = type => reqs.filter(r => r.resourceType === type).reduce((n, r) => n + (r.resourceSize || 0), 0);
      if (process.env.LH_DEBUG) console.error(screen.name, lhr.finalDisplayedUrl, reqs.filter(r => r.resourceType === 'Script').map(r => r.url.split('/').pop()).join(' '));
      if (new URL(lhr.finalDisplayedUrl).pathname !== screen.path) throw new Error(`Audited ${lhr.finalDisplayedUrl}, expected ${screen.path}`);
      samples.push({performance: lhr.categories.performance.score * 100, accessibility: lhr.categories.accessibility.score * 100, best_practices: lhr.categories['best-practices'].score * 100,
        lcp_ms: a['largest-contentful-paint'].numericValue, cls: a['cumulative-layout-shift'].numericValue, tbt_ms: a['total-blocking-time'].numericValue,
        ttfb_ms: a['server-response-time'].numericValue, script_requests: reqs.filter(r => r.resourceType === 'Script').length, js_kb: bytes('Script') / 1024, css_kb: bytes('Stylesheet') / 1024, requests: a['network-requests'].details?.items?.length || 0});
    }
    const row = {screen: screen.name};
    for (const key of Object.keys(samples[0])) row[key] = Math.round(median(samples.map(s => s[key])) * 1000) / 1000;
    results.push(row);
  }
} finally {
  await browser.close();
  server.kill();
}
mkdirSync('qa-reports/lighthouse', {recursive: true});
writeFileSync(`qa-reports/lighthouse/${label}.json`, JSON.stringify({label, runs, date: new Date().toISOString(), results}, null, 1));
console.table(results);
