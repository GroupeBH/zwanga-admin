const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function transpile(file, mocks = {}, append = '') {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  new Function('require', 'exports', code + append)(name => {
    if (name.endsWith('.css')) return { __esModule: true, default: {} };
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
const nodes = tree => tree == null || typeof tree === 'boolean' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];
function fixture(kind = 'helmet') {
  let cursor = 0, handler = async () => ({ id: 'offer' });
  const slots = [], calls = [];
  const products = { currentData: { items: ['phone', 'helmet', 'gps_tracker', 'delivery_equipment', 'equipment', 'vehicle'].map(kind => ({ kind, enabled: true })) } };
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = initial;
      return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
    useRef(initial) { const i = cursor++; return slots[i] ?? (slots[i] = { current: initial }); },
  };
  const model = transpile('lib/features/assetCredits/assetCreditModel.ts');
  const { OfferDialog } = transpile('app/(admin)/asset-credits/AssetCreditsWorkspace.tsx', {
    '@/lib/features/assetCredits/proCreditApi': { useGetProProductsQuery: () => ({}) },
    '@/lib/features/credit/recovery': transpile('lib/features/credit/recovery.ts'),
    react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'next/link': 'Link', 'lucide-react': {},
    '@/lib/credit-cost': transpile('lib/credit-cost.ts'),
    '@/lib/features/assetCredits/ContractCosts': { ContractCosts: 'ContractCosts' },
    '@/app/components/ui/Feedback': { notify() {} }, '@/app/components/ui/Skeleton': { Skeleton: 'Skeleton' },
    '@/lib/features/assetCredits/assetCreditApi': { ...model,
      useOfferAssetCreditMutation: () => [body => ({ unwrap: async () => { calls.push(body); return handler(); } }), { isLoading: false }],
      useGetAssetProductsQuery: () => products,
    },
    '@/lib/features/users/usersApi': { useGetUsersQuery: () => ({}) },
    '@/lib/utils/apiErrors': { isMissingRouteError: () => false, getApiErrorMessage: (_e, fallback) => fallback },
    '../terrain-agents/Dialog': 'Dialog',
  }, '\nexports.OfferDialog = OfferDialog;');
  const render = () => { cursor = 0; return nodes(OfferDialog({ driver: { id: 'driver', assetKind: kind }, policyText: 'Conditions du serveur', onClose() {} })); };
  const input = placeholder => render().find(n => n.type === 'input' && n.props.placeholder === placeholder);
  const complete = () => {
    input('Modèle et caractéristiques').props.onChange({ target: { value: 'Bien de test' } });
    input('350000').props.onChange({ target: { value: '350000' } });
    input('0 si aucun frais').props.onChange({ target: { value: '0' } });
    input('À définir pour cette offre').props.onChange({ target: { value: '7,5' } });
    render().find(n => n.type === 'textarea').props.onChange({ target: { value: 'Conditions synthétiques explicitement présentées au conducteur, sans bien réel.' } });
    input('Comité crédit du 14/11, dossier 2026-031').props.onChange({ target: { value: 'test-reference' } });
  };
  const submit = () => render().find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  return { render, input, complete, submit, calls, products, respond: fn => { handler = fn; } };
}
test('admin offers preserve each requested product and send its explicit rate in minor units', async () => {
  for (const kind of ['phone', 'helmet', 'gps_tracker', 'delivery_equipment', 'equipment', 'vehicle']) {
    const f = fixture(kind); f.complete(); await f.submit();
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].assetKind, kind);
    assert.equal(f.calls[0].principalMinor, 35000000);
    assert.equal(f.calls[0].repaymentBps, 750);
  }
});
test('admin cannot send an unpriced, rate-less or paused product', async () => {
  const f = fixture(); f.complete();
  f.input('À définir pour cette offre').props.onChange({ target: { value: '' } });
  await f.submit(); assert.equal(f.calls.length, 0);
  f.complete(); f.products.currentData.items.find(p => p.kind === 'helmet').enabled = false;
  await f.submit(); assert.equal(f.calls.length, 0);
  f.products.currentData.items[1].enabled = true; f.products.isError = true;
  await f.submit(); assert.equal(f.calls.length, 0);
});
test('admin ambiguous retry retains the exact payload despite old form handlers', async () => {
  const f = fixture(); f.complete();
  f.respond(async () => { throw { status: 'FETCH_ERROR' }; });
  await f.submit();
  assert.equal(f.render().find(n => n.type === 'fieldset').props.disabled, true);
  f.input('350000').props.onChange({ target: { value: '900000' } });
  f.respond(async () => ({ id: 'offer' })); await f.submit();
  assert.deepEqual(f.calls[1], f.calls[0]);
});

test('admin discloses fixed fees, exact total and mandatory periods before sending', async () => {
  const f = fixture(); f.complete();
  f.input('0 si aucun frais').props.onChange({ target: { value: '25000' } });
  f.input('Vide : sans minimum périodique').props.onChange({ target: { value: '12' } });
  await f.submit();
  assert.equal(f.calls[0].cashPriceMinor, 35000000);
  assert.equal(f.calls[0].creditFeeMinor, 2500000);
  assert.equal(f.calls[0].principalMinor, 37500000);
  assert.equal(f.calls[0].installmentCount, 12);
  assert.equal(f.calls[0].installmentPeriod, 'month');
});

test('admin rejects missing, negative fees and invalid minimum counts', async () => {
  const f = fixture();
  for (const value of ['', '-1', '0.01', '1e3']) {
    f.complete(); f.input('0 si aucun frais').props.onChange({ target: { value } });
    await f.submit();
  }
  f.complete(); f.input('Vide : sans minimum périodique').props.onChange({ target: { value: '121' } });
  await f.submit(); assert.equal(f.calls.length, 0);
});
