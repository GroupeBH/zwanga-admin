const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.join(__dirname, '..');
const reason = 'Correction vérifiée par le support';
const load = (file, imports = require, expose = '') => {
  const exports = {};
  const source = fs.readFileSync(path.join(root, file), 'utf8') + (expose ? `\nexport { ${expose} };` : '');
  new Function('exports', 'require', ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText)(exports, imports);
  return exports;
};
const roles = load('lib/features/auth/adminRoles.ts');
const walletPolicy = load('lib/features/users/walletAdjustment.ts');
const bonusPolicy = load('lib/features/partners/fieldBonus.ts');
function FinanceOtpConfirmation() { return null; }
const flatten = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(flatten) : [node, ...flatten(node.props?.children)];
const text = node => typeof node === 'string' ? node : Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : '';

// Render real form handlers with deterministic hooks and isolated storage/HTTP.
// No browser, SMS or payment provider is contacted.
function harness(t, kind, options = {}) {
  const originals = Object.fromEntries(['document', 'window', 'sessionStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const storage = options.storage ?? new Map();
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { body: { style: {} }, activeElement: null } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener() {}, removeEventListener() {} } });
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key),
  } });
  t.after(() => { for (const [key, descriptor] of Object.entries(originals)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } });
  const slots = [], effects = [], writes = [], confirmations = [];
  let cursor = 0;
  const profile = { user: { id: 'actor', role: options.role ?? 'super_admin' } };
  const account = { userId: 'user', id: 'wallet', balance: 100, user: { firstName: 'Test', lastName: 'Local' } };
  const data = { period: '2026-11', currentPeriod: '2026-12', winner: { userId: 'winner', name: 'Test Agent', registered: 3 }, bonus: null };
  const mutation = body => ({ unwrap: async () => { writes.push(body); if (options.failure) throw options.failure; return {}; } });
  const hooks = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; return slots[i] ??= { current: initial }; },
    useEffect: (effect, deps) => { const i = cursor++, before = slots[i]; if (!before || deps.some((v, n) => !Object.is(v, before[n]))) effects.push(effect); slots[i] = deps; },
  };
  const imports = name => {
    if (name === 'react') return hooks;
    if (name === 'react-dom') return { createPortal: element => element };
    if (name.endsWith('/FinanceOtpConfirmation')) return { FinanceOtpConfirmation };
    if (name.endsWith('/profileApi')) return { useGetCurrentUserProfileQuery: () => ({ data: profile }) };
    if (name.endsWith('/financeApi')) return { useAdjustAdminWalletMutation: () => [mutation, { isLoading: false }] };
    if (name.endsWith('/fieldPerformanceApi')) return { useAwardFieldBonusMutation: () => [mutation, { isLoading: false }] };
    if (name.endsWith('/userFinancialApi')) return {
      useGetUserFinancialSummaryQuery: () => ({ data: { wallet: { balance: 100, account, entries: [] } } }),
      useAttachUserReferrerMutation: () => [() => { throw new Error('Unexpected referral write'); }, { isLoading: false }],
    };
    if (name.endsWith('/adminRoles')) return roles;
    if (name.endsWith('/walletAdjustment')) return walletPolicy;
    if (name.endsWith('/fieldBonus')) return bonusPolicy;
    if (name.endsWith('/apiErrors')) return load('lib/utils/apiErrors.ts');
    if (name.endsWith('/format')) return load('lib/features/finance/format.ts');
    if (name.endsWith('/ui/Feedback')) return { confirmAction: async message => { confirmations.push(message); return true; }, notify() {} };
    if (name.endsWith('.css')) return { default: new Proxy({}, { get: (_, key) => key }) };
    if (name.startsWith('@/')) return {}; // Unused exports of the surrounding page only.
    return require(name);
  };
  const file = kind === 'bonus' ? 'terrain-agents/RankingPanel.tsx' : kind === 'modal' ? 'tokens/page.tsx' : 'users/UserFinancialActions.tsx';
  const exported = kind === 'bonus' ? 'BonusForm' : kind === 'modal' ? 'AdjustmentModal' : '';
  const loaded = load(`app/(admin)/${file}`, imports, exported);
  const Component = loaded[exported || 'default'];
  const props = kind === 'bonus' ? { data, disabled: false, refresh() {} } : kind === 'modal' ? { account, initialDirection: 'credit', onClose() {} } : { user: { id: 'user', ...account.user }, view: 'wallet' };
  const render = () => {
    cursor = 0;
    const tree = flatten(Component(props));
    const pendingEffects = effects.splice(0);
    for (const effect of pendingEffects) effect();
    return tree;
  };
  render();
  const h = {
    render, writes, storage, profile, data, options, confirmations,
    form: () => render().find(node => node.type === 'form'),
    otp: () => render().find(node => node.type === FinanceOtpConfirmation),
    field: (type, value) => render().find(node => node.type === type).props.onChange({ target: { value } }),
    submit: () => h.form().props.onSubmit({ preventDefault() {} }),
    code: value => h.otp().props.onCode(value),
  };
  if (kind === 'user' && profile.user.role === 'super_admin') render().find(node => node.type === 'button' && text(node) === 'Ajouter des jetons')?.props.onClick();
  return h;
}

for (const kind of ['user', 'modal', 'bonus']) {
  test(`${kind}: no submit without OTP; challenge and mutation have identical intent; double click sends once`, async t => {
    const h = harness(t, kind);
    h.field('input', '25'); h.field('textarea', `  ${reason}  `);
    await h.submit(); assert.equal(h.writes.length, 0);
    const intent = h.otp().props.intent;
    assert.equal(intent.action, kind === 'bonus' ? 'field_performance_bonus' : 'wallet_adjustment');
    assert.equal(intent.targetId, kind === 'bonus' ? undefined : 'user');
    assert.equal(intent.payload.otpCode, undefined);
    h.code('123456');
    const first = h.submit(); await h.submit(); await first;
    assert.equal(h.writes.length, 1);
    const { userId, otpCode, ...body } = h.writes[0];
    assert.equal(otpCode, '123456');
    assert.deepEqual(kind === 'bonus' ? { ...body, userId } : body, intent.payload);
    assert.equal(JSON.stringify([...h.storage]).includes('123456'), false);
    if (h.otp()) assert.equal(h.otp().props.code, '');
  });
  test(`${kind}: ordinary admins cannot initiate financial mutations`, async t => {
    const h = harness(t, kind, { role: 'admin' });
    if (!h.form()) { assert.equal(h.otp(), undefined); return; }
    // The modal is also guarded if mounted directly rather than via the page.
    h.field('input', '25'); h.field('textarea', reason); h.code('123456');
    await h.submit(); assert.equal(h.writes.length, 0); assert.equal(h.otp().props.disabled, true);
  });
  test(`${kind}: failed mutation clears the OTP, with no automatic retry`, async t => {
    const h = harness(t, kind, { failure: { status: 403, data: { code: 'FINANCE_OTP_INVALID' } } });
    h.field('input', '25'); h.field('textarea', reason); h.code('123456');
    await h.submit(); assert.equal(h.writes.length, 1);
    assert.equal(h.otp().props.code, ''); await h.submit(); assert.equal(h.writes.length, 1);
  });
}

for (const kind of ['user', 'modal']) test(`${kind}: ambiguous wallet reply survives remount with the same requestId and no saved OTP`, async t => {
  const storage = new Map();
  const h = harness(t, kind, { storage, failure: { status: 'FETCH_ERROR' } });
  h.field('input', '25'); h.field('textarea', reason); h.code('123456'); await h.submit();
  const requestId = h.writes[0].requestId;
  const resumed = harness(t, kind, { storage });
  assert.equal(resumed.otp().props.intent.payload.requestId, requestId);
  assert.equal(resumed.otp().props.code, '');
  resumed.options.failure = { status: 403, data: { code: 'FINANCE_OTP_INVALID' } };
  resumed.code('111111'); await resumed.submit();
  assert.equal(resumed.otp().props.intent.payload.requestId, requestId);
  assert.equal(JSON.stringify([...storage]).includes('111111'), false);
  delete resumed.options.failure;
  resumed.code('654321'); await resumed.submit();
  assert.equal(resumed.writes.at(-1).requestId, requestId);
  assert.equal(storage.size, 0);
});

test('a distinct successful wallet adjustment receives a new requestId', async t => {
  const h = harness(t, 'user'); h.field('input', '25'); h.field('textarea', reason); h.code('123456'); await h.submit();
  h.render().find(n => n.type === 'button' && text(n) === 'Ajouter des jetons').props.onClick();
  h.field('input', '25'); h.field('textarea', reason); h.code('654321'); await h.submit();
  assert.equal(h.writes.length, 2); assert.notEqual(h.writes[0].requestId, h.writes[1].requestId);
});

test('bonus ceiling is 50000 FC, not 50000 tokens, including direct handler calls', async t => {
  assert.equal(bonusPolicy.FIELD_BONUS_MAX_TOKENS, 5000);
  assert.equal(bonusPolicy.fieldBonusError(5000, reason), null);
  for (const amount of [5000.01, 50000, -1, 0, Infinity, NaN, 0.001]) assert.ok(bonusPolicy.fieldBonusError(amount, reason));
  const h = harness(t, 'bonus'); h.field('input', '50000'); h.field('textarea', reason); h.code('123456');
  await h.submit(); assert.equal(h.writes.length, 0); assert.equal(h.otp().props.disabled, true);
  assert.match(text(h.render()), /50 000 FC/);
});

test('API mappings forward the OTP without adding targetId/userId to wallet bodies', () => {
  for (const [file, endpoint] of [['finance/financeApi.ts', 'adjustAdminWallet'], ['partners/fieldPerformanceApi.ts', 'awardFieldBonus']]) {
    let endpoints;
    load(`lib/features/${file}`, name => {
      if (name === '../api/baseApi') return { baseApi: { injectEndpoints: ({ endpoints: build }) => { endpoints = build({ query: x => x, mutation: x => x }); return {}; } } };
      return {};
    });
    const payload = endpoint === 'adjustAdminWallet' ? { amount: 25, reason, requestId: 'uuid' } : { amountTokens: 25, note: reason, period: '2026-11', userId: 'user' };
    const result = endpoints[endpoint].query({ ...payload, userId: 'user', otpCode: '123456' });
    assert.deepEqual(result.body, { ...payload, otpCode: '123456' });
    assert.equal(result.method, 'POST');
  }
});
