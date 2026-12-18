const {defineConfig, devices} = require('@playwright/test');

// Each CI matrix job runs one project. Separate files have isolated databases and ephemeral ports.
// Two workers in the CI matrix for the slower engines; test files are isolated (own database and port).
const webkitWorkers = process.env.GITHUB_JOB === 'browser-project' ? 2 : 1;
const projects = [
  ['chromium-desktop', 'Desktop Chrome', 1440, 1000],
  ['firefox-tablet', 'Desktop Firefox', 820, 1180],
  ['webkit-mobile', 'iPhone 13', 390, 844]
];
module.exports = defineConfig({
  testDir: 'tests/browser',
  fullyParallel: false,
  workers: webkitWorkers,
  timeout: 30000,
  // At 353 cases a single WebKit worker exhausted this budget on two runners; at 382 (P15) a single Firefox worker did too.
  // Keep tests within each file serial and preserve the original time limits.
  // P15: 411 chromium cases met 32 minutes on a slow runner; 36 stays inside the job's 38-minute limit. Per-test limits unchanged.
  globalTimeout: 36 * 60 * 1000,
  retries: 0,
  reporter: [['list'], ['html', {open:'never'}]],
  use: {trace:'retain-on-failure', screenshot:'only-on-failure'},
  projects: projects.map(([name, device, width, height]) => ({
    name,
    workers: name === 'chromium-desktop' ? 1 : webkitWorkers,
    use: {
      ...devices[device],
      viewport: {width, height},
      // PW_CHROMIUM_PATH: a local Chromium when the pinned build is not installed (cloud containers); unset in CI.
      launchOptions: {args: name.startsWith('chromium') ? ['--no-sandbox'] : [], executablePath: name.startsWith('chromium') ? process.env.PW_CHROMIUM_PATH || undefined : undefined}
    }
  }))
});
