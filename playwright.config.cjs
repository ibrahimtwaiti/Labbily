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
  globalTimeout: 18 * 60 * 1000,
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
