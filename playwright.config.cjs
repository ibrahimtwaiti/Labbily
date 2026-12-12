const {defineConfig, devices} = require('@playwright/test');

const projects = [
  ['chromium-desktop', 'Desktop Chrome', 1440, 1000],
  ['firefox-tablet', 'Desktop Firefox', 820, 1180],
  ['webkit-mobile', 'iPhone 13', 390, 844]
];
module.exports = defineConfig({
  testDir: 'tests/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  // Whole-suite budget per project (one worker). WebKit took 17-18 min on slower CI runners at 214 tests (P10-R) and
  // 24.4 min of test time at 286 tests (R10, QUALITY-AUDIT row 20); the 30 s per-test timeout still bounds any hang.
  globalTimeout: 32 * 60 * 1000,
  retries: 0,
  reporter: [['list'], ['html', {open:'never'}]],
  use: {trace:'retain-on-failure', screenshot:'only-on-failure'},
  projects: projects.map(([name, device, width, height]) => ({
    name, use: {
      ...devices[device],
      viewport: {width, height},
      // PW_CHROMIUM_PATH: a local Chromium when the pinned build is not installed (cloud containers); unset in CI.
      launchOptions: {args: name.startsWith('chromium') ? ['--no-sandbox'] : [], executablePath: name.startsWith('chromium') ? process.env.PW_CHROMIUM_PATH || undefined : undefined}
    }
  }))
});
