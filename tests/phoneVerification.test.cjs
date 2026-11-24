const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks) {
  const source = readFileSync(path.join(__dirname, '..', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => {
    if (name.endsWith('.css')) return { __esModule: true, default: {} };
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
const nodes = tree => tree == null || typeof tree === 'boolean' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
function fixture(overrides = {}) {
  let cursor = 0;
  const slots = [], calls = [];
  const state = { fail: false, busy: false };
  const react = { useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = value; }]; } };
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
  const Component = load('app/(admin)/users/UserPhoneVerification.tsx', {
    react, 'react/jsx-runtime': jsx,
    '@/lib/features/users/usersApi': { useVerifyUserPhoneMutation: () => [body => ({ unwrap: async () => { calls.push(body); if (state.fail) throw { data: { message: 'Le numéro du compte a changé.' } }; return { isPhoneVerified: true }; } }), { isLoading: state.busy }] },
    '@/lib/utils/apiErrors': { getApiErrorMessage: (cause, fallback) => cause.data?.message || fallback },
  }).default;
  const user = { id: 'u1', phone: '+243810000000', isPhoneVerified: false, ...overrides };
  const render = () => { cursor = 0; return nodes(Component({ user })); };
  return { user, state, calls, render, note(value) { render().find(n => n.type === 'textarea').props.onChange({ target: { value } }); }, submit() { return render().find(n => n.type === 'form').props.onSubmit({ preventDefault() {} }); } };
}
test('a manual decision sends the displayed phone and trimmed reason for the selected user', async () => {
  const f = fixture();
  f.note('  Contrôle avec le titulaire au bureau.  ');
  await f.submit();
  assert.deepEqual(f.calls, [{ userId: 'u1', phone: '+243810000000', reason: 'Contrôle avec le titulaire au bureau.' }]);
  assert.ok(f.render().some(n => n.props?.role === 'status'));
});
test('empty reasons, missing phones, verified phones and pending requests cannot submit', async () => {
  const f = fixture();
  f.note(' '.repeat(20));
  await f.submit();
  assert.equal(f.calls.length, 0);
  assert.ok(f.render().some(n => n.props?.role === 'alert'));
  f.note('Contrôle avec le titulaire.');
  f.state.busy = true;
  await f.submit();
  assert.equal(f.calls.length, 0);
  for (const value of [{ phone: null }, { isPhoneVerified: true }]) {
    assert.equal(fixture(value).render().some(n => n.type === 'form'), false);
  }
});
test('a stale phone error remains visible and does not announce success', async () => {
  const f = fixture();
  f.note('Contrôle avec le titulaire.');
  f.state.fail = true;
  await f.submit();
  assert.equal(f.render().find(n => n.props?.role === 'alert').props.children, 'Le numéro du compte a changé.');
  assert.equal(f.render().some(n => n.props?.role === 'status'), false);
});
test('the mutation targets the protected endpoint and refreshes the dossier and user list', () => {
  const builder = { query: value => value, mutation: value => value };
  const api = load('lib/features/users/usersApi.ts', {
    '../api/baseApi': { baseApi: { injectEndpoints: config => config.endpoints(builder) } },
    '@/lib/utils/toList': { listProvidesTags() {}, unwrapList() {} },
  }).usersApi;
  const payload = { userId: 'u1', phone: '+243810000000', reason: 'Contrôle avec le titulaire.' };
  assert.deepEqual(api.verifyUserPhone.query(payload), { url: '/admin/users/u1/phone-verification', method: 'PUT', body: { phone: payload.phone, reason: payload.reason } });
  assert.ok(api.verifyUserPhone.invalidatesTags({}, null, payload).some(t => t.type === 'Users' && t.id === 'u1'));
  assert.ok(api.verifyUserPhone.invalidatesTags({}, null, payload).some(t => t.type === 'Users' && t.id === 'LIST'));
});
