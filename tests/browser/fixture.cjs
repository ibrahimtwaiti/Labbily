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
  }
});
module.exports = {test, expect};
