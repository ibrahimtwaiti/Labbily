// Marketing site QA, independent of the workspace suites. Artefacts go outside Git.
const path = require('path');
const os = require('os');
const out = process.env.MARKETING_QA_OUT || path.join(os.tmpdir(), 'labbily-marketing-qa');
const chromiumPath = process.env.CHROMIUM_PATH || (require('fs').existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
module.exports = {
  testDir: './tests',
  outputDir: path.join(out, 'results'),
  reporter: [['list']],
  fullyParallel: true,
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:4173/', trace: 'off', screenshot: 'off' },
  webServer: [
    { command: 'python3 tests/serve.py --port 4173', url: 'http://127.0.0.1:4173/design-system/', reuseExistingServer: true },
    { command: 'python3 tests/serve.py --port 4174 --base /site/', url: 'http://127.0.0.1:4174/site/design-system/', reuseExistingServer: true },
  ],
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: chromiumPath ? { executablePath: chromiumPath } : {} } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
};
