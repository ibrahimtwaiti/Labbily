// P10.7: organization wall-clock time <-> instant, matching Python zoneinfo with fold=0 (the task engine's rule).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../labbily/static/ui-components.js'), 'utf8');
const block = source.slice(source.indexOf('const orgZone='), source.indexOf('function messageBubble'));
const load = new Function('me', 'document', block + ';return {orgZone, zoneWall, wallInstant, orgDay, zoneName};');
const lib = load({timezone: 'America/New_York'}, {documentElement: {lang: 'en'}});
const iso = ms => new Date(ms).toISOString().replace('.000', '');

test('wall time to instant follows zoneinfo fold=0 across daylight saving', () => {
  // Expected values from: datetime.fromisoformat(w).replace(tzinfo=ZoneInfo(zone)).astimezone(UTC)
  const cases = [
    ['America/New_York', '2026-03-08T02:30', '2026-03-08T07:30:00Z'],   // skipped hour: offset before the change
    ['America/New_York', '2026-11-01T01:30', '2026-11-01T05:30:00Z'],   // repeated hour: first occurrence
    ['America/New_York', '2026-07-01T09:00', '2026-07-01T13:00:00Z'],
    ['America/New_York', '2026-12-31T23:30', '2027-01-01T04:30:00Z'],   // crosses the year in UTC
    ['Asia/Riyadh', '2026-12-06T09:00', '2026-12-06T06:00:00Z'],
    ['Asia/Riyadh', '2026-03-01', '2026-02-28T21:00:00Z'],              // a date is the start of that day
    ['Europe/London', '2026-03-29T01:30', '2026-03-29T01:30:00Z'],
    ['Pacific/Auckland', '2026-04-05T02:30', '2026-04-04T13:30:00Z'],
  ];
  for (const [zone, wall, expected] of cases) assert.strictEqual(iso(lib.wallInstant(wall, zone)), expected, zone + ' ' + wall);
});

test('every valid wall time on a transition day round-trips', () => {
  for (const [zone, day] of [['America/New_York', '2026-03-08'], ['America/New_York', '2026-11-01'], ['Europe/London', '2026-10-25'], ['Asia/Kolkata', '2026-06-01']]) {
    for (let h = 0; h < 24; h++) for (const m of ['00', '30']) {
      const wall = `${day}T${String(h).padStart(2, '0')}:${m}`;
      const back = lib.zoneWall(lib.wallInstant(wall, zone), zone);
      if (zone === 'America/New_York' && day === '2026-03-08' && h === 2) assert.strictEqual(back, `${day}T03:${m}`);   // does not exist
      else assert.strictEqual(back, wall, zone + ' ' + wall);
    }
  }
});

test('the organization clock, not the browser, decides the day and the default zone', () => {
  assert.strictEqual(lib.orgZone(), 'America/New_York');
  assert.strictEqual(lib.orgDay(Date.parse('2026-12-07T03:00:00Z') / 1000), '2026-12-06');   // still the 6th in New York
  assert.strictEqual(load(undefined, {documentElement: {lang: 'en'}}).orgZone(), 'Asia/Riyadh');
  assert.match(lib.zoneName('Asia/Riyadh'), /Arabian|Riyadh/);
});
