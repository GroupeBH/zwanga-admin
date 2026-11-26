const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, mocks) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function('require', 'exports', code)(name => {
    if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected module: ' + name);
  }, exports);
  return exports;
}
const api = load('lib/features/users/usersApi.ts', {
  '../api/baseApi': { baseApi: { injectEndpoints: config => config.endpoints({ query: x => x, mutation: x => x }) } },
  '@/lib/utils/toList': { listProvidesTags() {}, unwrapList() {} },
}).usersApi;
test('referrals are scoped to the selected user; list and complete export share role and account creation filters', () => {
  const filters = { role: 'driver', registeredFrom: '2026-11-01', registeredTo: '2026-11-24' };
  const list = api.getUserReferrals.query({ userId: 'parent', page: 3, limit: 25, ...filters });
  const file = api.exportUserReferrals.query({ userId: 'parent', page: 3, limit: 25, ...filters });
  assert.equal(list.url, '/admin/users/parent/referrals');
  assert.deepEqual(list.params, { ...filters, page: 3, limit: 25 });
  assert.equal(file.url, '/admin/users/parent/referrals/export');
  assert.deepEqual(file.params, filters);
  assert.ok(api.getUserReferrals.providesTags(null, null, { userId: 'parent' }).includes('Referrals'));
});
test('export errors remain API errors and successful workbooks keep all rows', async () => {
  const request = api.exportUserReferrals.query({ userId: 'parent' });
  const text = '<Workbook>all-filtered-referrals</Workbook>';
  const blob = await request.responseHandler(new Response(text, { status: 200 }));
  assert.equal(await blob.text(), text);
  const failed = await request.responseHandler(new Response(JSON.stringify({ message: 'Accès refusé' }), { status: 403 }));
  assert.deepEqual(failed, { message: 'Accès refusé' });
  assert.equal(failed instanceof Blob, false);
});
test('changing referral filters hides the previous result and an invalid date range disables list and export', () => {
  let index = 0;
  const state = [], captured = [];
  const nodes = tree => tree == null || typeof tree === 'boolean' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
  let query = { data: { items: [{ id: 'previous-user' }], total: 51 }, currentData: undefined, isFetching: true };
  const Component = load('app/(admin)/users/UserReferrals.tsx', {
    'next/link': () => {},
    react: { useState(initial) { const slot = index++; if (!(slot in state)) state[slot] = initial; return [state[slot], next => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }]; } },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    '@/lib/features/users/usersApi': { useGetUserReferralsQuery(args, options) { captured.push({ args, options }); return query; }, useExportUserReferralsMutation() { return [() => {}, { isLoading: false }]; } },
    '@/lib/utils/downloadBlob': {}, '@/lib/utils/apiErrors': {},
  }).default;
  const render = () => { index = 0; return nodes(Component({ userId: 'parent' })); };
  let tree = render();
  assert.equal(tree.some(node => node.type === 'table'), false);
  tree.find(node => node.props?.id === 'referrals-role').props.onChange({ target: { value: 'driver' } });
  tree = render();
  assert.equal(captured.at(-1).args.role, 'driver');
  tree.find(node => node.props?.id === 'referrals-from').props.onChange({ target: { value: '2026-11-24' } });
  tree.find(node => node.props?.id === 'referrals-to').props.onChange({ target: { value: '2026-11-01' } });
  query = { isFetching: false };
  tree = render();
  assert.equal(captured.at(-1).options.skip, true);
  assert.equal(tree.find(node => node.type === 'button' && node.props.children === 'Exporter les filleuls (XLS)').props.disabled, true);
});
