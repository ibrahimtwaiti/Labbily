// Local lab measurement, not field data. Three mobile runs per URL, median reported.
// node marketing/tests/lighthouse.mjs [label]   (needs CHROME_PATH or /opt/pw-browsers/chromium)
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import lighthouse from 'lighthouse';
import * as chromeLauncher from 'chrome-launcher';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.env.MARKETING_QA_OUT || path.join(os.tmpdir(), 'labbily-marketing-qa');
const label = process.argv[2] || 'local';
const urls = ['', 'en/', 'features.html', 'channels.html'];
const server = spawn('python3', [path.join(here, 'serve.py'), '--port', '4180'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));
const chrome = await chromeLauncher.launch({ chromePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium', chromeFlags: ['--headless=new', '--no-sandbox'] });
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const rows = [];
try {
  for (const u of urls) {
    const runs = [];
    for (let i = 0; i < 3; i++) {
      const r = await lighthouse(`http://127.0.0.1:4180/${u}`, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'], formFactor: 'mobile' });
      const l = r.lhr;
      runs.push({ perf: l.categories.performance.score * 100, a11y: l.categories.accessibility.score * 100, bp: l.categories['best-practices'].score * 100, seo: l.categories.seo.score * 100,
        lcp: l.audits['largest-contentful-paint'].numericValue, cls: l.audits['cumulative-layout-shift'].numericValue, tbt: l.audits['total-blocking-time'].numericValue, fcp: l.audits['first-contentful-paint'].numericValue,
        bytes: l.audits['total-byte-weight'].numericValue, version: l.lighthouseVersion, seoFails: l.categories.seo.auditRefs.filter(a => a.weight && l.audits[a.id].score === 0).map(a => a.id) });
    }
    const m = k => median(runs.map(r => r[k]));
    rows.push({ url: '/' + u, perf: m('perf'), a11y: m('a11y'), bp: m('bp'), seo: m('seo'), lcp_ms: Math.round(m('lcp')), cls: +m('cls').toFixed(3), tbt_ms: Math.round(m('tbt')), fcp_ms: Math.round(m('fcp')), kb: Math.round(m('bytes') / 1024), seo_fails: runs[0].seoFails.join(','), lighthouse: runs[0].version });
  }
} finally { await chrome.kill(); server.kill(); }
console.table(rows);
await mkdir(out, { recursive: true });
await writeFile(path.join(out, `lighthouse-${label}.json`), JSON.stringify(rows, null, 2));
