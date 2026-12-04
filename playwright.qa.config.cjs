// QA suites (accessibility and visual regression). Chromium only, so screenshots are comparable;
// cross-browser behaviour stays in playwright.config.cjs. Reports go to qa-reports/ (ignored, CI artifact).
const {defineConfig, devices} = require('@playwright/test');
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const chromium = (device, viewport) => ({...devices[device], viewport, launchOptions: {executablePath, args: ['--no-sandbox', '--font-render-hinting=none']}});
module.exports = defineConfig({
  testDir: 'tests/qa',
  testMatch: /.*\.spec\.cjs$/,
  snapshotPathTemplate: 'tests/visual/__screenshots__/{projectName}/{arg}{ext}',
  workers: Number(process.env.QA_WORKERS || 2),
  timeout: 60000,
  retries: 0,
  reporter: [['line'], ['html', {open: 'never', outputFolder: 'qa-reports/html'}]],
  outputDir: 'qa-reports/results',
  use: {trace: 'off', screenshot: 'off', locale: 'en-GB', timezoneId: 'Asia/Riyadh'},
  projects: [
    {name: 'desktop', use: chromium('Desktop Chrome', {width: 1440, height: 1000})},
    {name: 'tablet', use: chromium('Desktop Chrome', {width: 820, height: 1180})},
    {name: 'mobile', use: {...devices['Pixel 7'], launchOptions: {executablePath, args: ['--no-sandbox', '--font-render-hinting=none']}}}
  ]
});
