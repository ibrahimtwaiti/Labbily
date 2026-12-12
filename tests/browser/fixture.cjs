const {test: base, expect} = require('@playwright/test');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {createInterface} = require('node:readline');
const {setTimeout: delay} = require('node:timers/promises');
const path = require('node:path');

// Every scenario exercises the real login limits and application on its own DB.
const test = base.extend({
  baseURL: async ({}, use) => {
    const child = spawn('python', ['-m', 'scripts.browser_server'], {
      cwd: path.resolve(__dirname, '../..'),
      env: {...process.env, LABBILY_BROWSER_PORT: '0'},
      stdio: ['ignore', 'pipe', 'inherit']
    });
    const exited = once(child, 'close');
    const lines = createInterface({input: child.stdout});
    const deadline = Date.now() + 20000;
    let origin;
    lines.on('line', line => {
      const match = /^BROWSER_FIXTURE_PORT=(\d+)$/.exec(line);
      if (match) origin = 'http://127.0.0.1:' + match[1];
    });
    try {
      let healthy = false;
      while (!healthy && Date.now() < deadline) {
        if (child.exitCode !== null || child.signalCode) throw Error('Browser fixture exited during startup');
        if (origin) {
          try { healthy = (await fetch(origin + '/api/health')).ok } catch {}
        }
        if (!healthy) await delay(50);
      }
      if (!healthy) throw Error('Isolated browser fixture did not become ready');
      await use(origin);
    } finally {
      lines.close();
      child.kill();
      await exited;
    }
  },
  // brand.css sets html{scroll-behavior:smooth}. In WebKit, a reveal animation (focus, scrollIntoView, route scrollTo)
  // keeps running through Playwright's own scrolling, so the page moved under the pointer between press and release
  // and the click landed on another element. Tests scroll instantly unless they opt in with test.use({smoothScroll:true}).
  // Inline style through CSSOM is allowed by the CSP; the init script runs in every document before the app.
  smoothScroll: [false, {option: true}],
  page: async ({page, smoothScroll}, use) => {
    if (!smoothScroll) await page.addInitScript(() => {
      // WebKit can run init scripts before the root element exists.
      const instant = () => document.documentElement && (document.documentElement.style.scrollBehavior = 'auto');
      if (!instant()) new MutationObserver((_, observer) => { if (instant()) observer.disconnect(); }).observe(document, {childList: true});
    });
    // A document navigation cancels the reads of a workspace route still rendering. The app handles that, but WebKit
    // logs the cancelled fetch as "Fetch API cannot load ... due to access control checks." and Playwright reports
    // that console error as a pageerror. Let the current route finish (aria-busy cleared) before navigating; a route
    // a test holds on purpose is left after five seconds, as before.
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      await page.waitForFunction(() => !document.querySelector('.app-main[aria-busy], #main[aria-busy]'), null, {timeout: 5000}).catch(() => {});
      return goto(url, options);
    };
    await use(page);
  }
});
module.exports = {test, expect};
