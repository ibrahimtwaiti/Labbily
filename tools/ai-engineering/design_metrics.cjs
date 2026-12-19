// Measures the rendered design density of the workspace screens on the disposable browser fixture.
// For each screen, viewport and language: page and section title sizes, body text, control heights,
// topbar height, rail width, card padding, icon sizes, distinct font sizes, and horizontal overflow.
// Usage: node tools/ai-engineering/design_metrics.cjs [--viewports 1440,820,390] [--langs ar,en] [screen ...]
// (needs PW_CHROMIUM_PATH in this container). Prints JSON; never touches hosted environments.
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {chromium} = require('@playwright/test');
const {screens, open} = require('../../tests/qa/screens.cjs');

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf('--' + name); return i < 0 ? fallback : args.splice(i, 2)[1].split(','); };
const viewports = option('viewports', ['1440']).map(Number);
const langs = option('langs', ['ar', 'en']);
const wanted = args;

function measure() {
  const px = value => Math.round(parseFloat(value) * 10) / 10;
  const visible = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const pick = selector => [...document.querySelectorAll(selector)].filter(visible);
  const sizes = (els, prop = 'fontSize') => [...new Set(els.map(el => px(getComputedStyle(el)[prop])))].sort((a, b) => a - b);
  const heights = els => [...new Set(els.map(el => px(el.getBoundingClientRect().height)))].sort((a, b) => a - b);
  const main = document.querySelector('#main') || document.body;
  const text = [...main.querySelectorAll('*')].filter(el => visible(el) &&
    [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()));
  const counts = {};
  for (const el of text) { const s = px(getComputedStyle(el).fontSize); counts[s] = (counts[s] || 0) + 1; }
  const body = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const topbar = pick('.ws-topbar, .app-top')[0];
  const rail = pick('.ws-rail')[0];
  const cards = pick('#main .card, #main .panel, #main .v3-card, #main [class*=card]:not([class*=cards])');
  const pad = cards.map(el => px(getComputedStyle(el).paddingInlineStart)).filter(Boolean);
  return {
    page_title: sizes(pick('#main h1')),
    section_title: sizes(pick('#main h2')),
    body_text: body ? Number(body[0]) : null,
    font_sizes_in_use: Object.keys(counts).length,
    controls: heights(pick('#main button, #main input:not([type=checkbox]):not([type=radio]):not([type=hidden]), #main select, #main .button')),
    icons: [...new Set(pick('#main svg').map(el => px(el.getBoundingClientRect().width)))].sort((a, b) => a - b).slice(0, 8),
    topbar_height: topbar ? px(topbar.getBoundingClientRect().height) : null,
    rail_width: rail ? px(rail.getBoundingClientRect().width) : null,
    card_padding: [...new Set(pad)].sort((a, b) => a - b),
    font_family: getComputedStyle(main).fontFamily,
    horizontal_overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
}

(async () => {
  const server = spawn('python', ['scripts/browser_server.py'], {env: {...process.env, PYTHONPATH: process.cwd(), LABBILY_BROWSER_PORT: '0'}, stdio: ['ignore', 'pipe', 'ignore']});
  const origin = await new Promise((resolve, reject) => {
    createInterface({input: server.stdout}).on('line', line => { const m = /^BROWSER_FIXTURE_PORT=(\d+)$/.exec(line); if (m) resolve('http://127.0.0.1:' + m[1]); });
    server.on('exit', () => reject(new Error('fixture exited')));
  });
  const browser = await chromium.launch({executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox']});
  const results = [];
  try {
    for (const width of viewports) {
      const pages = new Map();
      for (const lang of langs) {
        for (const screen of screens.filter(s => s.user && (!wanted.length || wanted.includes(s.name)))) {
          const key = screen.user.email;
          if (!pages.has(key)) {
            const context = await browser.newContext({baseURL: origin, viewport: {width, height: 1000}, reducedMotion: 'reduce'});
            pages.set(key, await context.newPage());
          }
          const page = pages.get(key);
          await open(page, screen, lang);
          results.push({screen: screen.name, lang, width, ...await page.evaluate(measure)});
        }
      }
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
  console.log(JSON.stringify(results, null, 1));
})().catch(error => { console.error(error); process.exit(1); });
