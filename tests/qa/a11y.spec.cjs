// WCAG 2.2 AA automated checks (axe-core) for each workspace screen in Arabic/English and light/dark.
// Automated checks are a floor, not proof of conformance: keyboard and screen-reader journeys stay in tests/browser.
const fs = require('node:fs');
const path = require('node:path');
const AxeBuilder = require('@axe-core/playwright').default;
const {test, expect} = require('../browser/fixture.cjs');
const {screens, open} = require('./screens.cjs');

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const blocking = new Set(['critical', 'serious']);
const report = path.resolve(__dirname, '../../qa-reports/a11y');

for (const scheme of ['light', 'dark']) for (const lang of ['ar', 'en']) for (const screen of screens) {
  test(`axe ${screen.name} ${lang} ${scheme}`, async ({page}, info) => {
    await page.emulateMedia({colorScheme: scheme, reducedMotion: 'reduce'});
    await open(page, screen, lang);
    const result = await new AxeBuilder({page}).withTags(tags).analyze();
    const found = result.violations.map(v => ({id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map(n => n.target.join(' '))}));
    fs.mkdirSync(report, {recursive: true});
    fs.writeFileSync(path.join(report, `${info.project.name}-${screen.name}-${lang}-${scheme}.json`), JSON.stringify(found, null, 1));
    expect(found.filter(v => blocking.has(v.impact)), JSON.stringify(found, null, 1)).toEqual([]);
  });
}
