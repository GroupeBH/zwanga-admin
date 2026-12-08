const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const runtime = require('react/jsx-runtime');
const { renderToStaticMarkup } = require('react-dom/server');

function load(file, resolve = require, clock = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const result = {};
  new Function('require', 'exports', 'setTimeout', 'clearTimeout', code)(resolve, result, clock.setTimeout, clock.clearTimeout);
  return result;
}
const filters = load('lib/features/bookings/bookingListFilters.ts');
const api = load('lib/features/bookings/bookingsApi.ts', name => {
  if (name === '../api/baseApi') return { baseApi: { injectEndpoints: config => config.endpoints({ query: x => x, mutation: x => x }) } };
  if (name === './bookingListFilters') return filters;
  if (name.endsWith('/toList')) return { listProvidesTags() {}, unwrapList: (v, key) => v[key] };
  throw Error(name);
}).bookingsApi.getAllBookings;

test('list sends a normalized server search and separates cached filters/pages', () => {
  const args = { page: 2, limit: 50, status: 'pending', search: '  Alice  ' };
  assert.deepEqual(api.query(args), { url: '/admin/bookings', params: { page: 2, limit: 50, status: 'pending', search: 'Alice' } });
  assert.deepEqual(api.query({ status: 'all', search: ' ' }).params, { page: 1, limit: 100 });
  const key = queryArgs => api.serializeQueryArgs({ queryArgs });
  for (const change of [{ page: 1 }, { limit: 10 }, { status: 'accepted' }, { search: 'Bob' }]) {
    const next = { ...args, ...change };
    assert.notEqual(key(next), key(args));
    assert.equal(api.forceRefetch({ currentArg: next, previousArg: args }), true);
  }
  assert.equal(key(args), key({ ...args, search: 'Alice' }));
  assert.equal(api.transformResponse({ bookings: [], total: 55, page: 3, limit: 50 }).total, 55);
});

function fixture(url = {}) {
  let cursor = 0, effectCursor = 0, timerId = 0, table, pagination, exportButton;
  const slots = [], effects = [], timers = new Map(), controls = new Map(), queries = [], exports = [];
  let response = { currentData: { bookings: [], total: 0 }, isFetching: false, isLoading: false };
  const react = { ...React, useMemo: fn => fn(),
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
    },
    useEffect(fn, deps) {
      const i = effectCursor++, previous = effects[i];
      if (!previous || deps.some((v, j) => v !== previous.deps[j])) {
        previous?.cleanup?.(); effects[i] = { deps, pending: fn };
      }
    },
  };
  const clock = { setTimeout: fn => { timers.set(++timerId, fn); return timerId; }, clearTimeout: id => timers.delete(id) };
  const capture = factory => (type, props, key) => {
    if (props?.id) controls.set(props.id, props);
    if (type === 'button' && Array.isArray(props?.children) && props.children.includes('Exporter XLS')) exportButton = props;
    return factory(type, props, key);
  };
  const mutation = () => [() => { throw Error('Unexpected business mutation'); }, { isLoading: false }];
  const page = load('app/(admin)/bookings/page.tsx', name => {
    if (name === 'react') return react;
    if (name === 'react/jsx-runtime') return { ...runtime, jsx: capture(runtime.jsx), jsxs: capture(runtime.jsxs) };
    if (name === 'lucide-react') return { Download: () => null, Info: () => null };
    if (name.endsWith('/bookingListFilters')) return filters;
    if (name.endsWith('/useUrlState')) return { useUrlState: (key, fallback) => react.useState(url[key] ?? fallback) };
    if (name.endsWith('/bookingsApi')) return {
      useGetAllBookingsQuery: (args, options) => { queries.push({ args, options }); return response; },
      useAcceptBookingMutation: mutation, useRejectBookingMutation: mutation, useCancelBookingMutation: mutation, useBulkUpdateBookingStatusMutation: mutation,
    };
    if (name.endsWith('/exportApi')) return { useExportAdminXlsMutation: () => [args => ({ unwrap: async () => { exports.push(args); return new Blob(['xls']); } }), { isLoading: false }] };
    if (name.endsWith('/Pagination')) return { Pagination: props => { pagination = props; return null; } };
    if (name.endsWith('/DataTable')) return {
      BulkBar: () => null,
      DataTable: props => { table = props; return React.createElement('div', null, props.rows.map(row => React.createElement('div', { key: row.id }, props.columns[0].cell(row)))); },
    };
    if (name.endsWith('/downloadBlob')) return { downloadBlob() {}, datedExportName: () => 'test.xls' };
    if (name.endsWith('/apiErrors')) return { getApiErrorMessage: (_e, fallback) => fallback };
    if (name.endsWith('/Feedback') || name.endsWith('/runBulk')) return {};
    if (name.endsWith('.css')) return { default: {} };
    throw Error(name);
  }, clock);
  const render = () => {
    cursor = 0; effectCursor = 0; controls.clear();
    const html = renderToStaticMarkup(React.createElement(page.default));
    for (const effect of effects) if (effect?.pending) { effect.cleanup = effect.pending(); effect.pending = undefined; }
    return html;
  };
  render();
  return {
    render, queries, exports, timers,
    query: () => queries.at(-1), table: () => table, pagination: () => pagination,
    response: value => { response = value; },
    change: (id, value) => { controls.get(id).onChange({ target: { value } }); return render(); },
    control: id => controls.get(id),
    flush: () => { for (const [id, fn] of [...timers]) { timers.delete(id); fn(); } return render(); },
    export: () => exportButton.onClick(),
    unmount: () => effects.forEach(effect => effect?.cleanup?.()),
  };
}

test('a server match with no phone (or a removed passenger) renders without client-side filtering or crash', () => {
  const f = fixture({ q: 'Alice' });
  f.response({ currentData: { bookings: [
    { id: 'one', status: 'pending', passenger: { firstName: 'Alice', lastName: 'Test', phone: null } },
    { id: 'two', status: 'pending', passenger: null },
    { id: 'three', status: 'pending', passenger: { firstName: null, lastName: null } },
  ], total: 55 } });
  const html = f.render();
  assert.match(html, /Alice Test/); assert.match(html, /Passager supprimé/);
  assert.equal(f.table().rows.length, 3); assert.equal(f.pagination().total, 55);
  assert.doesNotMatch(html, /page affichée|undefined|null/);
  f.unmount();
});

test('typing debounces requests, resets a later page/selection, and cancels obsolete timers', () => {
  const f = fixture({ page: 4, statut: 'pending' });
  f.table().onSelectedChange(new Set(['old'])); f.render();
  assert.equal(f.table().selected.size, 1);
  f.change('bookings-search', 'Ali'); f.change('bookings-search', 'Alice');
  assert.equal(f.query().options.skip, true);
  assert.equal(f.query().args.page, 1);
  assert.equal(f.table().selected.size, 0);
  assert.equal(f.table().loading, true); assert.equal(f.pagination().disabled, true);
  assert.equal(f.timers.size, 1); assert.equal(f.control('bookings-search').maxLength, 160);
  f.change('bookings-status', 'accepted'); f.flush();
  assert.deepEqual(f.query(), { args: { page: 1, limit: 50, status: 'accepted', search: 'Alice' }, options: { skip: false } });
  f.change('bookings-search', 'obsolete'); f.unmount(); assert.equal(f.timers.size, 0);
});

test('loading a new search does not show previous cached rows, and clearing restores the unfiltered query', () => {
  const f = fixture({ q: 'Alice' });
  f.response({ data: { bookings: [{ id: 'stale', passenger: { firstName: 'Old' } }] }, currentData: undefined, isFetching: true });
  f.change('bookings-search', 'Bob'); f.flush();
  assert.deepEqual(f.table().rows, []); assert.equal(f.table().loading, true);
  f.change('bookings-search', ''); f.flush();
  assert.equal(f.query().args.search, ''); assert.equal(f.query().args.page, 1);
  f.unmount();
});

test('export retains search and status but never the page or page size, including during debounce', async () => {
  const f = fixture({ page: 3, statut: 'accepted', q: 'Alice' });
  await f.export();
  assert.deepEqual(f.exports[0], { url: '/admin/bookings/export', params: { status: 'accepted', search: 'Alice' } });
  f.change('bookings-search', '  Bob  '); await f.export();
  assert.deepEqual(f.exports[1].params, filters.bookingListFilters('accepted', 'Bob'));
  assert.equal(Object.hasOwn(f.exports[1].params, 'page'), false);
  assert.equal(Object.hasOwn(f.exports[1].params, 'limit'), false);
  f.unmount();
});

test('a bookmarked filtered later page is preserved until the search is changed', () => {
  const f = fixture({ q: 'Alice', page: 2, statut: 'pending' });
  assert.deepEqual(f.query().args, { page: 2, limit: 50, status: 'pending', search: 'Alice' });
  assert.equal(f.timers.size, 0); f.unmount();
});
