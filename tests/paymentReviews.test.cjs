const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const load = (file, imports = require) => {
  const exports = {};
  new Function('exports', 'require', ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText)(exports, imports);
  return exports;
};
const policy = load('lib/features/finance/paymentReviews.ts', () => load('lib/utils/apiErrors.ts'));
const row = { paymentId: 'test-payment', reference: 'merchant-reference', reviewRequiredAt: '2026-12-15T10:00:00Z', reviewReason: 'MISSING_PROVIDER_ORDER', attempts: 12, revision: 4, provider: 'flexpay', purpose: 'wallet_top_up', status: 'pending', amount: '5000.00', currency: 'CDF', orderNumber: null };
let endpoints;
load('lib/features/finance/paymentReviewsApi.ts', name => {
  if (name === './paymentReviews') return policy;
  assert.equal(name, '../api/baseApi');
  return { baseApi: { injectEndpoints: ({ endpoints: build }) => { endpoints = build({ query: x => x, mutation: x => x }); return {}; } } };
});

test('only missing FlexPay deposit orders can be supplied; no payout or existing order overwrite', () => {
  for (const purpose of ['generic', 'subscription_pro', 'trip_booking', 'wallet_top_up']) assert.equal(policy.canSupplyDepositOrder({ ...row, purpose }), true);
  for (const change of [{ provider: 'pawapay' }, { purpose: 'driver_payout' }, { purpose: 'referral_payout' }, { purpose: 'admin_payout' }, { purpose: 'wallet_payout' }, { orderNumber: 'known' }]) assert.equal(policy.canSupplyDepositOrder({ ...row, ...change }), false);
  for (const value of ['', 'has space', 'a\nb', 'é', 'a'.repeat(121)]) assert.equal(policy.validDepositOrder(value), false);
  assert.equal(policy.validDepositOrder('order-123'), true);
});

test('bounded reviews API has no compatibility fallback or side-effecting GET', () => {
  assert.deepEqual(endpoints.getPaymentReviews.query(3), { url: '/admin/payments/reviews', params: { page: 3, limit: 25 } });
  assert.equal(endpoints.getPaymentReviews.keepUnusedDataFor, 0);
  assert.deepEqual(endpoints.getPaymentReviews.providesTags, [{ type: 'Payments', id: 'LIST' }]);
  assert.equal(endpoints.getPaymentReviews.queryFn, undefined);
});

test('mutations send only a candidate order or the reviewed revision, never amount or status', () => {
  assert.deepEqual(endpoints.verifyPaymentReview.query({ paymentId: 'a/b', orderNumber: 'order', amount: 1, status: 'succeeded' }), { url: '/admin/payments/a%2Fb/reconcile', method: 'POST', body: { orderNumber: 'order' } });
  assert.deepEqual(endpoints.verifyPaymentReview.query({ paymentId: 'a' }).body, {});
  assert.deepEqual(endpoints.resumePaymentReview.query({ paymentId: 'a/b', revision: 4, status: 'succeeded' }), { url: '/admin/payments/a%2Fb/review/resume', method: 'POST', body: { revision: 4 } });
});

const flatten = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(flatten) : [node, ...flatten(node.props?.children)];
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
function harness(t, options = {}) {
  const slots = [], effects = [], calls = [], notices = [], busy = [], queryArgs = [];
  let cursor = 0, refreshes = 0;
  const props = { review: { ...row, ...options.row }, disabled: false, onBusy: value => busy.push(value), onResult: value => notices.push(value), onRefresh: () => { refreshes++; } };
  const query = { currentData: { items: [props.review], page: 1, limit: 25 }, isFetching: false, refetch: props.onRefresh };
  const profile = { data: { user: { role: options.role ?? 'super_admin' } } };
  const hooks = {
    useRef: initial => { const i = cursor++; return slots[i] ??= { current: initial }; },
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useEffect: (effect, deps) => { const i = cursor++, old = slots[i]; if (!old || deps.some((v, n) => !Object.is(v, old.deps[n]))) effects.push(() => { old?.cleanup?.(); slots[i] = { deps, cleanup: effect() }; }); },
  };
  const mutation = kind => payload => ({ unwrap: async () => { calls.push({ kind, payload }); if (options.failure) throw options.failure; return options.result ?? { code: 'REVIEW_RESUMED', completed: false, status: 'pending' }; } });
  const components = load('app/(admin)/payments/PaymentReviews.tsx', name => {
    if (name === 'react') return hooks;
    if (name === 'react/jsx-runtime') return require(name);
    if (name === 'lucide-react') return { RefreshCw: () => null };
    if (name.endsWith('.css')) return { default: new Proxy({}, { get: (_, key) => key }) };
    if (name.endsWith('/adminRoles')) return { isSuperAdminRole: role => role === 'super_admin' };
    if (name.endsWith('/profileApi')) return { useGetCurrentUserProfileQuery: () => profile };
    if (name.endsWith('/format')) return load('lib/features/finance/format.ts');
    if (name.endsWith('/paymentReviews')) return policy;
    if (name.endsWith('/paymentReviewsApi')) return {
      useGetPaymentReviewsQuery: (page, settings) => { queryArgs.push({ page, settings }); return query; },
      useVerifyPaymentReviewMutation: () => [mutation('verify')], useResumePaymentReviewMutation: () => [mutation('resume')],
    };
    if (name.endsWith('/ui/Feedback')) return { confirmAction: async () => options.confirmation ?? true };
    assert.fail('Unexpected import ' + name);
  });
  const render = () => { cursor = 0; const tree = (options.list ? components.PaymentReviews() : components.PaymentReviewActions(props)); for (const effect of effects.splice(0)) effect(); return tree; };
  const unmount = () => { for (const slot of slots) slot?.cleanup?.(); };
  t.after(unmount);
  const button = label => flatten(render()).find(node => node.type === 'button' && text(node).includes(label));
  const field = value => flatten(render()).find(node => node.type === 'input').props.onChange({ target: { value } });
  return { render, button, field, calls, notices, props, query, profile, queryArgs, busy, unmount, refreshes: () => refreshes };
}

test('super-admin list skips HTTP for other roles, pending profile and profile errors', t => {
  for (const role of ['admin', 'driver', 'passenger']) {
    const h = harness(t, { list: true, role });
    assert.match(text(h.render()), /super administrateur valide/);
    assert.equal(h.queryArgs.at(-1).settings.skip, true);
    assert.equal(h.button('Examiner'), undefined);
  }
  const h = harness(t, { list: true }); h.profile.isFetching = true; h.render();
  assert.equal(h.queryArgs.at(-1).settings.skip, true);
  h.profile.isFetching = false; h.profile.error = { status: 401 }; h.render();
  assert.equal(h.queryArgs.at(-1).settings.skip, true);
});

test('pagination uses current page only, is bounded, and never renders stale rows after an error', t => {
  const h = harness(t, { list: true });
  assert.equal(h.button('Suivant').props.disabled, true);
  h.query.currentData.items = Array.from({ length: 25 }, (_, i) => ({ ...row, paymentId: 'id' + i }));
  h.button('Suivant').props.onClick(); h.render(); assert.equal(h.queryArgs.at(-1).page, 2);
  h.query.currentData = undefined; h.query.data = { items: [row] }; h.query.isFetching = true;
  assert.equal(h.button('Examiner'), undefined);
  h.query.currentData = { items: [row] }; h.query.isFetching = false; h.query.error = { status: 503 };
  assert.equal(h.button('Examiner'), undefined);
  assert.equal(h.button('Suivant').props.disabled, true);
});

test('missing-order verification validates and trims candidate, never sends amount', async t => {
  const h = harness(t);
  await h.button('Vérifier').props.onClick(); assert.equal(h.calls.length, 0);
  h.field('  known-order  '); await h.button('Vérifier').props.onClick();
  assert.deepEqual(h.calls, [{ kind: 'verify', payload: { paymentId: row.paymentId, orderNumber: 'known-order' } }]);
  assert.match(h.notices.at(-1), /Paiement non confirmé/);
});

test('existing order and payouts cannot submit an alternative order', async t => {
  for (const change of [{ orderNumber: 'known' }, { purpose: 'driver_payout' }, { provider: 'pawapay' }]) {
    const h = harness(t, { row: change });
    assert.equal(flatten(h.render()).find(n => n.type === 'input'), undefined);
    await h.button('Vérifier').props.onClick();
    assert.deepEqual(h.calls[0].payload, { paymentId: row.paymentId });
  }
});

test('resume sends the displayed revision and does not claim payment success', async t => {
  const h = harness(t); await h.button('Remettre').props.onClick();
  assert.deepEqual(h.calls, [{ kind: 'resume', payload: { paymentId: row.paymentId, revision: 4 } }]);
  assert.match(h.notices.at(-1), /paiement n’est pas confirmé/);
});

test('HTTP 200 and provider text alone never imply a settled payment', async t => {
  for (const result of [{}, { completed: false, status: 'succeeded', message: 'Paid!' }, { completed: true, status: 'pending' }, { completed: true, status: 'failed' }, { completed: true, status: 'cancelled' }, { completed: true, status: 'succeeded' }]) {
    const h = harness(t, { row: { orderNumber: 'known' }, result }); await h.button('Vérifier').props.onClick();
    assert.equal(h.notices.at(-1).startsWith('Paiement confirmé'), result.completed === true && result.status === 'succeeded');
    assert.doesNotMatch(h.notices.at(-1), /Paid!/);
  }
});

function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }
test('same-frame double click locks both actions before confirmation', async t => {
  const pending = deferred(), h = harness(t, { row: { orderNumber: 'known' }, confirmation: pending.promise });
  const verify = h.button('Vérifier').props.onClick, resume = h.button('Remettre').props.onClick;
  const running = verify(); await verify(); await resume();
  assert.equal(h.calls.length, 0); pending.resolve(true); await running;
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].kind, 'verify');
});

test('cancelled confirmation, lost permissions, changed revision and unmount abort stale actions', async t => {
  for (const mode of ['cancel', 'disable', 'revision', 'unmount']) {
    const pending = deferred(), h = harness(t, { confirmation: pending.promise });
    const running = h.button('Remettre').props.onClick();
    if (mode === 'disable') h.props.disabled = true;
    if (mode === 'revision') h.props.review = { ...row, revision: 5 };
    if (mode === 'unmount') h.unmount(); else h.render();
    pending.resolve(mode !== 'cancel'); await running; assert.equal(h.calls.length, 0);
    assert.equal(h.busy.at(-1), false);
  }
});

test('409, 429 and ambiguous replies refresh without retry or provider payload disclosure', async t => {
  for (const status of [409, 429, 502, 'TIMEOUT_ERROR', 'FETCH_ERROR']) {
    const h = harness(t, { failure: { status, data: { message: 'private-provider-payload' } } });
    await h.button('Remettre').props.onClick();
    assert.equal(h.calls.length, 1); assert.equal(h.refreshes(), 1);
    assert.doesNotMatch(text(h.render()), /private-provider-payload/);
    assert.ok(flatten(h.render()).some(n => n.props?.role === 'alert'));
  }
});

test('the new review panel uses existing styles, escaped text and no browser persistence', () => {
  const source = fs.readFileSync(path.join(__dirname, '../app/(admin)/payments/PaymentReviews.tsx'), 'utf8');
  assert.match(source, /\.\.\/finance\.module\.css/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|localStorage|sessionStorage|window\.fetch|console\./);
});
