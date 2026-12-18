const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => { throw new Error('Unexpected dependency: ' + name); }, exports);
  return exports;
}

const growth = load('lib/features/stores/storeGrowth.ts');
const metric = (overrides = {}) => ({
  metric: 'google.device_installs', label: 'Nouvelles installations', kind: 'flow', description: '',
  current: 120, previous: 100, observedDays: 30, previousObservedDays: 30, expectedDays: 30,
  latest: null, daily: [], ...overrides,
});

test('a period sum is compared only when both periods have as many published days', () => {
  assert.deepEqual(growth.growthTrend(metric()), { label: '+20 %', direction: 'up' });
  // Le store n'a pas encore publié les derniers jours : l'écart ne mesurerait que ce retard.
  assert.equal(growth.growthTrend(metric({ observedDays: 27 })), null);
  assert.equal(growth.growthTrend(metric({ previous: null })), null);
  assert.deepEqual(growth.growthTrend(metric({ current: 0, previous: 0 })), { label: 'stable', direction: 'flat' });
  assert.deepEqual(growth.growthTrend(metric({ previous: 0 })), { label: 'nouveau', direction: 'up' });
  // Un stock compare ses dernières valeurs, quelle que soit la couverture.
  assert.deepEqual(growth.growthTrend(metric({ kind: 'level', current: 90, previous: 100, observedDays: 3 })), { label: '−10 %', direction: 'down' });
});

test('rates move in points and the headline of a stock is its latest known value', () => {
  assert.deepEqual(growth.pointsTrend(20, 10), { label: '+10 pt', direction: 'up' });
  assert.equal(growth.pointsTrend(null, 10), null);
  assert.deepEqual(growth.headlineValue(metric({ kind: 'level', current: 120, latest: { date: '2026-12-16', value: 125 } })), { value: 125, date: '2026-12-16' });
  assert.deepEqual(growth.headlineValue(metric()), { value: 120, date: null });
  assert.equal(growth.coverageLabel(metric({ observedDays: 12 })), '12 / 30 jours publiés');
  assert.equal(growth.coverageLabel(metric({ observedDays: 0 })), 'Aucun jour publié');
  assert.equal(growth.coverageLabel(metric()), '');
});

test('ratings are listed from five stars down, as shares of the period reviews', () => {
  assert.deepEqual(growth.ratingBreakdown({ 1: 1, 2: 0, 3: 1, 4: 0, 5: 2 }).map(r => [r.star, r.count, r.percent]),
    [[5, 2, 50], [4, 0, 0], [3, 1, 25], [2, 0, 0], [1, 1, 25]]);
  assert.ok(growth.ratingBreakdown({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }).every(r => r.percent === 0));
  assert.equal(growth.formatRating(4.36), '4,4');
  assert.equal(growth.formatRating(null), '—');
  assert.equal(growth.formatGrowthCount(null), '—');
});

test('each store keeps its own acquisition path, never added to the other', () => {
  assert.deepEqual(growth.GROWTH_LAYOUT.google.funnel, ['google.store_visitors', 'google.store_acquisitions']);
  assert.deepEqual(growth.GROWTH_LAYOUT.apple.funnel, ['apple.impressions', 'apple.product_page_views', 'apple.first_time_downloads']);
  assert.equal(growth.GROWTH_LAYOUT.google.headline, 'google.installed_base');
});
