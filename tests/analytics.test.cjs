const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const load = (file) => {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, require);
  return exports;
};
const m = load('lib/features/analytics/analyticsModel.ts');

test('quick periods end today (UTC) and count today as one of their days', () => {
  const now = new Date('2026-11-16T23:30:00+01:00'); // 22:30 UTC, still the 16th
  assert.deepEqual(m.presetRange(7, now), { from: '2026-11-10', to: '2026-11-16' });
  assert.deepEqual(m.presetRange(1, now), { from: '2026-11-16', to: '2026-11-16' });
  assert.equal(m.rangeDays(m.presetRange(30, now)), 30);
  assert.equal(m.rangeDays(m.presetRange(365, now)), 365);
});

test('custom periods are refused before the server would answer 400', () => {
  assert.equal(m.rangeError({ from: '2026-11-01', to: '2026-11-30' }), null);
  assert.match(m.rangeError({ from: '2026-11-30', to: '2026-11-01' }), /précéder/);
  assert.match(m.rangeError({ from: '', to: '2026-11-01' }), /Choisissez/);
  assert.match(m.rangeError({ from: '2026-02-30', to: '2026-03-01' }), /Choisissez/);
  // 366 jours inclus passent (limite serveur), 367 non.
  assert.equal(m.rangeError({ from: '2025-11-16', to: '2026-11-16' }), null);
  assert.match(m.rangeError({ from: '2025-11-15', to: '2026-11-16' }), /366/);
});

test('server periods are shown with their last included day, not the exclusive bound', () => {
  const label = m.periodLabel({ from: '2026-10-18T00:00:00.000Z', to: '2026-11-17T00:00:00.000Z' });
  assert.match(label, /^du 18 oct\. 2026 au 16 nov\. 2026$/);
});

test('an empty population is a dash, never 0 %', () => {
  assert.equal(m.formatRate(null), '—');
  assert.equal(m.formatRating(null), '—');
  assert.equal(m.share(3, 0), null);
  assert.match(m.formatRate(12.345), /^12,3\s%$/);
  assert.equal(m.formatRating(4.25), '4,3');
});

test('volumes compare in percent, rates compare in points', () => {
  assert.deepEqual(m.countTrend(120, 100), { label: '+20,0 %', direction: 'up' });
  assert.deepEqual(m.countTrend(80, 100), { label: '−20,0 %', direction: 'down' });
  assert.deepEqual(m.countTrend(5, 0), { label: 'nouveau', direction: 'up' });
  assert.deepEqual(m.countTrend(0, 0), { label: 'stable', direction: 'flat' });
  assert.equal(m.countTrend(5, null), null);
  assert.deepEqual(m.rateTrend(42.5, 40), { label: '+2,5 pt', direction: 'up' });
  assert.equal(m.rateTrend(null, 40), null);
  assert.equal(m.rateTrend(40, null), null);
});

test('payout ages read as minutes, hours or days', () => {
  assert.equal(m.formatAge(59), '0 min');
  assert.equal(m.formatAge(45 * 60), '45 min');
  assert.equal(m.formatAge(3 * 3600 + 5 * 60), '3 h 05');
  assert.equal(m.formatAge(2 * 86400 + 4 * 3600), '2 j 4 h');
  assert.equal(m.formatAge(null), '—');
});

test('labels cover every server value and CSV cells are escaped', () => {
  for (const reason of ['inappropriate_behavior', 'harassment', 'safety_concern', 'fraud', 'other']) assert.ok(m.REPORT_REASON_LABEL[reason]);
  for (const status of ['pending', 'under_review', 'resolved', 'dismissed']) assert.ok(m.REPORT_STATUS_LABEL[status]);
  for (const status of ['upcoming', 'ongoing', 'completed', 'cancelled']) assert.ok(m.TRIP_STATUS_LABEL[status]);
  for (const status of ['succeeded', 'failed', 'cancelled', 'pending', 'initiated']) assert.ok(m.PAYMENT_STATUS_LABEL[status]);
  for (const status of ['pending', 'available', 'reversed']) assert.ok(m.REFERRAL_STATUS_LABEL[status]);
  assert.equal(m.operatorLabel('unknown'), 'Non communiqué');
  assert.equal(m.csvLine(['Gombe → "Lemba"', 3, null]), '"Gombe → ""Lemba""","3",""');
  assert.equal(m.driverName({ firstName: null, lastName: null, driverId: 'abcdef12-0000' }), 'Conducteur abcdef12');
});
