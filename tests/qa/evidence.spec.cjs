// P8 visual evidence: the same screens and journeys captured on two revisions (before/after).
// Not an assertion suite: scripts/qa/evidence.sh runs it on the reference and on the candidate,
// then builds a side-by-side index. Journey steps are tolerant so the old markup can be captured too.
const {test} = require('../browser/fixture.cjs');
const {screens, open} = require('./screens.cjs');
const label = process.env.EVIDENCE_LABEL || 'after';
const dir = require('node:path').join(__dirname, '../../qa-reports/evidence', label);
const pick = ['home', 'inbox', 'contacts', 'tasks', 'workflows', 'agents', 'campaigns', 'reports', 'settings', 'channels'];
const journeys = {
  inbox: async page => { await page.locator('[data-ticket], .service-ticket').first().click({timeout: 4000}); await page.waitForTimeout(500); },
  contacts: async page => { await page.locator('[data-profile]').first().click({timeout: 4000}); await page.waitForTimeout(500); },
  workflows: async page => { await page.locator('#new-graph-flow, #new-flow').first().click({timeout: 4000}); await page.waitForTimeout(700); },
  agents: async page => { await page.locator('[data-agent], .agent-item').first().click({timeout: 4000}); await page.waitForTimeout(500); }
};
for (const scheme of ['light', 'dark']) for (const lang of ['ar', 'en']) for (const name of pick) {
  test(`evidence ${name} ${lang} ${scheme}`, async ({page}, info) => {
    test.skip(info.project.name === 'tablet' && scheme === 'dark', 'tablet captured in light only');
    await page.emulateMedia({colorScheme: scheme, reducedMotion: 'reduce'});
    await open(page, screens.find(s => s.name === name), lang);
    const base = `${dir}/${name}-${lang}-${scheme}-${info.project.name}`;
    await page.screenshot({path: base + '.png'});
    if (journeys[name]) { await journeys[name](page).catch(() => {}); await page.screenshot({path: base + '-open.png'}); }
  });
}
