const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, resolve = require) {
  const result = {};
  const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', source)(resolve, result); return result;
}
const model = load('lib/features/trips/tripMapModel.ts');
const now = Date.parse('2026-12-09T12:00:00Z');
const trip = { status: 'ongoing', positionStatus: 'fresh', currentPosition: { lat: -4.32, lng: 15.32 }, lastLocationUpdateAt: new Date(now).toISOString() };
test('a fresh GPS fix is shown, but stale, future, ended, missing and invalid positions are hidden', () => {
  assert.equal(model.isLivePosition(trip, now, 90), true);
  assert.equal(model.isLivePosition(trip, now + 90001, 90), false);
  assert.equal(model.isLivePosition(trip, now - 5001, 90), false);
  for (const change of [{ status: 'completed' }, { positionStatus: 'stale' }, { currentPosition: null }, { currentPosition: { lat: 0, lng: 0 } }, { currentPosition: { lat: 91, lng: 15 } }]) {
    assert.equal(model.isLivePosition({ ...trip, ...change }, now, 90), false);
  }
});
test('live snapshots stop being displayed on disconnect, failed refresh or a 15-second stall', () => {
  assert.equal(model.isLiveSnapshot(now, now + 14999, true, false), true);
  for (const args of [[now, now + 15000, true, false], [now, now, false, false], [now, now, true, true], [undefined, now, true, false]]) assert.equal(model.isLiveSnapshot(...args), false);
});
test('vehicle types have distinct fixed icons and unknown values cannot inject HTML', () => {
  assert.equal(new Set(model.VEHICLE_TYPES.map(type => model.vehicleSvg(type.value))).size, 3);
  assert.equal(model.vehicleLabel('motorcycle_3_wheels'), 'Tricycle');
  assert.equal(model.vehicleSvg('<img src=x onerror=alert(1)>'), model.vehicleSvg(null));
  assert.ok(!model.vehicleSvg('<script>').includes('<script>'));
});
test('map queries are independent from pagination and road calculation is separate from GPS polling', () => {
  const api = load('lib/features/trips/tripMapApi.ts', name => {
    if (name === '../api/baseApi') return { baseApi: { injectEndpoints: config => config.endpoints({ query: value => value }) } };
    throw Error(name);
  }).tripMapApi;
  assert.equal(api.getOngoingTripMap.query(), '/admin/trip-map/ongoing');
  assert.equal(api.getTripMap.query('id'), '/admin/trip-map/id');
  assert.equal(api.getTripMapRoute.query('id'), '/admin/trip-map/id/route');
  assert.equal(api.getOngoingTripMap.keepUnusedDataFor, 0);
});
