const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const runtime = require('react/jsx-runtime');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, resolve = require, timers = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const result = {};
  new Function('require', 'exports', 'setTimeout', 'clearTimeout', code)(resolve, result, timers.setTimeout, timers.clearTimeout);
  return result;
}
const api = load('lib/features/trips/tripsApi.ts', name => {
  if (name === '../api/baseApi') return { baseApi: { injectEndpoints: config => config.endpoints({ query: x => x, mutation: x => x }) } };
  if (name.endsWith('/toList')) return { listProvidesTags: () => [], unwrapList: (value, key) => Array.isArray(value) ? value : value[key] };
  throw new Error(name);
}).tripsApi;
const insights = load('lib/features/admin/insights.ts');

for (const lifecycleStatus of ['upcoming', 'ongoing', 'completed', 'cancelled', 'expired']) {
  test(`API sends ${lifecycleStatus} and search to the server alongside pagination`, () => {
    assert.deepEqual(api.getTripsPage.query({ page: 3, limit: 50, search: '  Gombe  ', lifecycleStatus }), {
      url: '/admin/trips', params: { page: 3, limit: 50, search: 'Gombe', lifecycleStatus },
    });
  });
}
test('all states omit the restriction and preserve the server total even on an empty page', () => {
  assert.deepEqual(api.getTripsPage.query({ lifecycleStatus: 'all', search: ' ' }).params, {
    page: 1, limit: 50, search: undefined, lifecycleStatus: undefined,
  });
  assert.deepEqual(api.getTripsPage.transformResponse({ trips: [], total: 105 }), { trips: [], total: 105 });
  // No custom cache key can merge different statuses/pages into a shared list.
  assert.equal(api.getTripsPage.serializeQueryArgs, undefined);
  assert.equal(api.getTripsPage.merge, undefined);
});

// React renderer with deterministic hook state/effect timers. It exercises the
// page's actual controls without a browser, API mutations or production data.
function fixture() {
  const slots = [], effects = [], timers = new Map(), controls = new Map(), requests = [];
  let cursor = 0, effectCursor = 0, timerId = 0, pagination;
  let response = { currentData: { trips: [], total: 100 }, isFetching: false };
  const react = {
    ...React,
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useEffect(fn, deps) {
      const i = effectCursor++, previous = effects[i];
      if (!previous || deps.some((value, j) => value !== previous.deps[j])) {
        previous?.cleanup?.();
        effects[i] = { deps, pending: fn };
      }
    },
  };
  const clock = { setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id) };
  const filters = load('lib/features/trips/useTripListFilters.ts', name => name === 'react' ? react : require(name), clock);
  const capture = factory => (type, props, key) => {
    if (props?.id) controls.set(props.id, props);
    return factory(type, props, key);
  };
  const mutation = () => [() => { throw new Error('Unexpected mutation'); }, { isLoading: false }];
  const page = load('app/(admin)/rides/page.tsx', name => {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { ...runtime, jsx: capture(runtime.jsx), jsxs: capture(runtime.jsxs) };
    if (name === 'next/navigation') return {};
    if (name === 'lucide-react') return { Download: () => null, Info: () => null };
    if (name.endsWith('/insights')) return insights;
    if (name.endsWith('/useTripListFilters')) return filters;
    if (name.endsWith('/tripsApi')) return {
      useGetTripsPageQuery: args => { requests.push(args); return response; },
      useDeactivateAdminTripMutation: mutation, useDeleteAdminTripMutation: mutation, useUpdateAdminTripMutation: mutation,
    };
    if (name.endsWith('/exportApi')) return { useExportAdminXlsMutation: mutation };
    if (name.endsWith('/Pagination')) return { Pagination: props => { pagination = props; return null; } };
    if (name.endsWith('/Skeleton')) return { SkeletonList: () => React.createElement('span', null, 'LOADING_TRIPS') };
    if (name.endsWith('/apiErrors')) return { getApiErrorStatus: error => error?.status, getApiErrorMessage: (_error, fallback) => fallback };
    if (name.endsWith('/Feedback') || name.endsWith('/downloadBlob')) return {};
    if (name.endsWith('/OngoingTripsMap')) return { OngoingTripsMap: () => null };
    if (name.endsWith('/TripStatement')) return { default: () => null };
    if (name.endsWith('.css')) return { default: {} };
    throw new Error(name);
  });
  const render = () => {
    cursor = 0; effectCursor = 0; controls.clear();
    const html = renderToStaticMarkup(React.createElement(page.RidesPage));
    for (const effect of effects) if (effect?.pending) {
      effect.cleanup = effect.pending(); effect.pending = undefined;
    }
    return html;
  };
  render();
  return {
    render, requests,
    query: () => requests.at(-1),
    control: id => controls.get(id),
    pagination: () => pagination,
    response: next => { response = next; },
    change: (id, value) => { controls.get(id).onChange({ target: { value } }); return render(); },
    flush: () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } return render(); },
    unmount: () => { for (const effect of effects) effect?.cleanup?.(); },
    timers,
  };
}

test('changing status from a later page resets pagination in the same render', () => {
  const f = fixture();
  // Only the test environment supplies scrollTo; no navigation is performed.
  const previous = global.window;
  global.window = { scrollTo() {} };
  try {
    f.pagination().onChange(4); f.render();
    assert.equal(f.query().page, 4);
    for (const status of ['completed', 'cancelled', 'ongoing', 'expired', 'upcoming', 'all']) {
      f.change('trips-status', status);
      assert.deepEqual(f.query(), { page: 1, limit: 50, search: '', lifecycleStatus: status });
    }
  } finally { global.window = previous; f.unmount(); }
});

test('search is debounced, cancels obsolete timers, and preserves the latest status', () => {
  const f = fixture();
  assert.equal(f.control('trips-search').maxLength, 160);
  f.change('trips-search', 'Go');
  f.change('trips-search', 'Gombe');
  assert.equal(f.query().search, '');
  assert.equal(f.timers.size, 1);
  assert.equal(f.pagination().disabled, true);
  f.change('trips-status', 'completed');
  assert.deepEqual(f.query(), { page: 1, limit: 50, search: 'Gombe', lifecycleStatus: 'completed' });
  assert.equal(f.timers.size, 0);
  f.change('trips-search', 'Limete'); f.flush();
  assert.deepEqual(f.query(), { page: 1, limit: 50, search: 'Limete', lifecycleStatus: 'completed' });
  f.change('trips-search', 'Cancelled by unmount'); f.unmount();
  assert.equal(f.timers.size, 0);
});

const trip = { id: 'synthetic-trip', status: 'completed', departureLocation: 'Origin outside first page', arrivalLocation: 'Destination', departureDate: '2026-01-01T10:00:00Z', createdAt: '2026-01-01T09:00:00Z', availableSeats: 1, pricePerSeat: 1000 };
test('server results are not filtered again and the filtered total drives pagination', () => {
  const f = fixture();
  f.change('trips-status', 'completed');
  f.change('trips-search', trip.id); f.flush();
  f.response({ currentData: { trips: [trip], total: 101 }, isFetching: false });
  const html = f.render();
  assert.match(html, /Origin outside first page/);
  assert.match(html, /101 trajets correspondants/);
  assert.equal(f.pagination().total, 101);
  assert.equal(f.pagination().pageCount, 1);
  assert.match(html, /Exporter tous les trajets/);
  f.unmount();
});

test('loading another state never shows cached rows from the previous state', () => {
  const f = fixture();
  f.response({ currentData: undefined, data: { trips: [trip], total: 101 }, isFetching: true });
  const html = f.change('trips-status', 'cancelled');
  assert.match(html, /LOADING_TRIPS/);
  assert.doesNotMatch(html, /Origin outside first page|Aucun trajet/);
  assert.equal(f.pagination().disabled, true);
  f.response({ error: { status: 403 }, isFetching: false });
  assert.match(f.render(), /droits admin/);
  f.unmount();
});

test('expiry display agrees with the server rule at two hours and preserves terminal/ongoing states', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const boundary = new Date('2026-12-01T10:00:00Z');
  assert.equal(insights.getTripLifecycleStatus({ ...trip, status: 'upcoming', departureDate: boundary.toISOString() }, now), 'upcoming');
  assert.equal(insights.getTripLifecycleStatus({ ...trip, status: 'upcoming', departureDate: new Date(+boundary - 1).toISOString() }, now), 'expired');
  for (const status of ['ongoing', 'completed', 'cancelled']) {
    assert.equal(insights.getTripLifecycleStatus({ ...trip, status }, now), status);
  }
});
