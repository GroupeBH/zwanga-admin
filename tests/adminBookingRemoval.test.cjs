const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, resolve) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function('require', 'exports', code)(resolve, exports); return exports;
}
function fixture({ confirmed = true, failure = false } = {}) {
  const calls = [], prompts = [], notices = [];
  let finish;
  const pending = new Promise((resolve, reject) => { finish = () => failure ? reject(Error('boarded')) : resolve({}); });
  const component = load('app/(admin)/trips/RemoveTripBooking.tsx', name => {
    if (name === 'react') return { useRef: value => ({ current: value }) };
    if (name.endsWith('/bookingsApi')) return { useCancelBookingMutation: () => [id => { calls.push(id); return { unwrap: () => pending }; }, { isLoading: false }] };
    if (name.endsWith('/Feedback')) return { confirmAction: async value => { prompts.push(value); return confirmed; }, notify: (...args) => notices.push(args) };
    if (name.endsWith('/apiErrors')) return { getApiErrorMessage: e => e.message };
    if (name.endsWith('.css')) return {};
    return require(name);
  }).default;
  return { calls, prompts, notices, finish, component };
}
test('removal explains history and both notifications, guards double clicks before confirmation and while saving', async () => {
  const f = fixture(), button = f.component({ bookingId: 'booking', passengerName: 'Alice', canCancel: true });
  assert.equal(button.props['aria-label'], 'Retirer la réservation de Alice');
  button.props.onClick(); button.props.onClick(); await new Promise(setImmediate);
  assert.equal(f.prompts.length, 1); assert.deepEqual(f.calls, ['booking']);
  assert.match(f.prompts[0].message, /conducteur et le passager/);
  assert.match(f.prompts[0].message, /historique/);
  button.props.onClick(); assert.equal(f.calls.length, 1);
  f.finish(); await new Promise(setImmediate); assert.equal(f.notices[0][1], 'success');
});
test('declining the confirmation performs no mutation and unavailable removals have no button', async () => {
  const f = fixture({ confirmed: false });
  assert.equal(f.component({ canCancel: false }).type, 'small');
  f.component({ bookingId: 'b', passengerName: 'Alice', canCancel: true }).props.onClick();
  await new Promise(setImmediate); assert.equal(f.calls.length, 0);
});
test('a concurrent boarding rejection is displayed without claiming success', async () => {
  const f = fixture({ failure: true });
  f.component({ bookingId: 'b', passengerName: 'Alice', canCancel: true }).props.onClick();
  await new Promise(setImmediate); f.finish(); await new Promise(setImmediate);
  assert.deepEqual(f.notices, [['boarded', 'error']]);
});
test('uses the admin endpoint and invalidates trip details even when the response is lost', () => {
  const endpoints = load('lib/features/bookings/bookingsApi.ts', name => {
    if (name === '../api/baseApi') return { baseApi: { injectEndpoints: c => c.endpoints({ query: v => v, mutation: v => v }) } };
    if (name.endsWith('/toList')) return {};
    if (name === './bookingListFilters') return {};
    throw Error(name);
  }).bookingsApi;
  assert.deepEqual(endpoints.cancelBooking.query('booking'), { url: '/admin/bookings/booking/cancel', method: 'PUT' });
  assert.ok(endpoints.cancelBooking.invalidatesTags(undefined, Error('lost'), 'booking').includes('Rides'));
});
