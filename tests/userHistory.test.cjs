const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks, expose = '') {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code + expose)(name => {
    if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
const nodes = tree => tree == null || typeof tree === 'boolean' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];

test('user details request the summary and each history uses its bounded endpoint', () => {
  const builder = { query: value => value, mutation: value => value };
  const api = load('lib/features/users/usersApi.ts', {
    '../api/baseApi': { baseApi: { injectEndpoints: config => config.endpoints(builder) } },
    '@/lib/utils/toList': { listProvidesTags() {}, unwrapList() {} },
  }).usersApi;
  assert.equal(api.getUserDetails.query('u1'), '/admin/users/u1/details?view=summary');
  for (const kind of ['trips', 'bookings-passenger', 'bookings-driver', 'payments', 'requests']) {
    assert.deepEqual(api.getUserHistory.query({ userId: 'u1', kind, before: 'cursor-2' }), {
      url: `/admin/users/u1/history/${kind}`, params: { limit: 25, before: 'cursor-2' },
    });
    assert.ok(api.getUserHistory.providesTags(null, null, { userId: 'u1' }).some(tag => tag.type === 'Users' && tag.id === 'u1'));
  }
});

test('history controls use server totals, preserve cursors, and expose retry without a full-history fallback', () => {
  let state, args, retried = 0;
  let query = { currentData: { data: [{ id: 'row-1' }], total: 501, nextCursor: 'next' }, isFetching: false };
  const History = load('app/(admin)/users/UserDetails.tsx', {
    react: { useState(initial) { state ??= initial; return [state, next => { state = typeof next === 'function' ? next(state) : next; }]; } },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    '@/lib/features/users/usersApi': { useGetUserHistoryQuery(value) { args = value; return { ...query, refetch() { retried++; } }; } },
    '@/lib/features/admin/types': {}, './UserFinancialActions': {}, './UserKycDecision': {}, './UserPhoneVerification': {},
    '@/app/components/ui/Feedback': {},
  }, '\nexports.HistorySection = HistorySection;').HistorySection;
  const render = () => nodes(History({ userId: 'u1', kind: 'payments', children: rows => ({ type: 'rows', props: { rows } }) }));
  const button = label => render().find(node => node.type === 'button' && node.props.children === label);
  assert.ok(render().includes('501 au total · page 1'));
  assert.equal(button('Précédent').props.disabled, true);
  button('Suivant').props.onClick(); render();
  assert.deepEqual(args, { userId: 'u1', kind: 'payments', before: 'next' });
  query = { currentData: { data: [{ id: 'row-2' }], total: 501, nextCursor: null }, isFetching: false };
  assert.ok(render().includes('501 au total · page 2'));
  assert.equal(button('Suivant').props.disabled, true);
  button('Précédent').props.onClick(); render();
  assert.equal(args.before, undefined);
  query = { error: { status: 503 }, isFetching: false };
  assert.ok(render().includes('Historique indisponible.'));
  assert.equal(button('Suivant').props.disabled, true);
  button('Réessayer').props.onClick();
  assert.equal(retried, 1);
});
