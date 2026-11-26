const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => {
    if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
const nodes = tree => tree == null || typeof tree === 'boolean' ? [] : Array.isArray(tree) ? tree.flatMap(nodes) : [tree, ...nodes(tree.props?.children)];

const pricing = load('lib/features/assetCredits/cataloguePricing.ts');
const model = load('lib/features/assetCredits/assetCreditModel.ts');

test('amounts typed in FC become wallet cents, and back', () => {
  assert.equal(pricing.parseFc('350 000'), '35000000');
  assert.equal(pricing.parseFc('350000,5'), '35000050');
  assert.equal(pricing.parseFc('1.25'), null);
  assert.equal(pricing.parseFc(''), null);
  assert.equal(pricing.minorToInput('35000050'), '350000,5');
  assert.equal(pricing.minorToInput('35000000'), '350000');
});

test('prices follow the server: cash at 80 %, floored to the wallet precision, minimum margin and deposit checks', () => {
  const ok = pricing.priceSummary({ cost: '300 000', expenses: '0', margin: '100 000', minimumMargin: '20 000', deposit: '50 000' });
  assert.equal(ok.blocking, null);
  assert.equal(ok.creditTotalMinor, 40_000_000n);
  assert.equal(ok.cashTotalMinor, 32_000_000n);
  assert.equal(ok.cashGainMinor, 2_000_000n);
  assert.equal(ok.financedMinor, 35_000_000n);
  assert.equal(pricing.priceSummary({ cost: '333,3', expenses: '0', margin: '0', minimumMargin: '0', deposit: '0' }).cashTotalMinor, 26_660n);
  assert.match(pricing.priceSummary({ cost: '300000', expenses: '0', margin: '100000', minimumMargin: '30000', deposit: '0' }).blocking, /ne couvre pas/);
  assert.match(pricing.priceSummary({ cost: '300000', expenses: '0', margin: '100000', minimumMargin: '0', deposit: '400000' }).blocking, /acompte/i);
  assert.equal(pricing.priceSummary({ cost: '0', expenses: '0', margin: '10', minimumMargin: '0', deposit: '0' }).errors.cost, 'Le coût d’achat doit être supérieur à 0.');
});

test('plan installments use the server rounding and readable unique codes', () => {
  assert.deepEqual(pricing.planInstallments(35_000_000n, 3), { ordinary: 11_666_660n, last: 11_666_680n });
  assert.equal(pricing.planInstallments(50n, 6), null);
  assert.equal(pricing.planInstallments(35_000_000n, 121), null);
  assert.equal(pricing.beforeDelivery(0n, 11_666_660n), 11_666_660n);
  assert.equal(pricing.beforeDelivery(5_000_000n, 11_666_660n), 5_000_000n);
  assert.equal(pricing.planCode(3, 'month', ['3-mois']), '3-mois-2');
  assert.equal(pricing.planCode(12, 'week', []), '12-semaines');
  assert.equal(pricing.slugify('Téléphones Samsung A15 !'), 'telephones-samsung-a15');
});

function editor(product = null) {
  let cursor = 0;
  const slots = [], calls = [], notes = [];
  let closed = 0, failCreate = false;
  const react = {
    useState(initial) { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }]; },
    useRef(initial) { const i = cursor++; return slots[i] ?? (slots[i] = { current: initial }); },
  };
  const Editor = load('app/(admin)/zwanga-pro/catalogue/ProductEditor.tsx', {
    react,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'fragment' },
    'lucide-react': new Proxy({}, { get: () => () => null }),
    '@/lib/features/assetCredits/commerceApi': {
      useCommerceConfigurationQuery: () => ({ currentData: {
        parties: [{ organizationId: 'org-1', legalName: 'Zwanga SARL', supplier: true, funder: true, operator: true, enabled: true }],
        policies: [{ id: 'policy-1', version: 'v1', terms: '', rules: { maxInstallments: 12, minDepositBps: 1000, netIncomeBps: 3000 } }],
      } }),
      useAdminCommerceCategoriesQuery: () => ({ currentData: { items: [{ id: 'cat-phone', code: 'telephones', name: 'Téléphones', kind: 'phone', enabled: true }] } }),
      useCreateCommerceProductMutation: () => [body => ({ unwrap: async () => { calls.push(['create', body]); if (failCreate) throw { status: 503 }; return { id: 'product-1' }; } })],
      useConfigureCommerceProductMutation: () => [body => ({ unwrap: async () => { calls.push(['configure', body]); return { id: body.id, revision: 2 }; } })],
    },
    '@/lib/features/assetCredits/assetCreditModel': model,
    '@/lib/features/assetCredits/cataloguePricing': pricing,
    '@/lib/utils/apiErrors': { getApiErrorMessage: (_e, fallback) => fallback },
    '@/app/components/ui/Feedback': { confirmAction: async () => true, notify: (message, tone) => notes.push([message, tone]) },
    '../../terrain-agents/Dialog': function Dialog() { return null; },
  }).default;
  const render = () => { cursor = 0; return nodes(Editor({ product, onClose() { closed += 1; } })); };
  const control = label => {
    const field = render().find(node => node.props?.label === label);
    assert.ok(field, 'missing field ' + label);
    return nodes(field.props.children).find(node => ['input', 'select', 'textarea'].includes(node.type));
  };
  const type = (label, value) => control(label).props.onChange({ target: { value } });
  const party = (label, value) => render().find(node => node.type?.name === 'PartySelect' && node.props.label === label).props.onChange(value);
  const submit = () => render().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} });
  return { render, type, party, submit, calls, notes, closed: () => closed, failCreate: value => { failCreate = value; } };
}

test('an incomplete product lists what to fix and sends nothing', async () => {
  const f = editor();
  await f.submit();
  assert.equal(f.calls.length, 0);
  const alert = f.render().find(node => node.props?.role === 'alert');
  const text = nodes(alert.props.children).filter(node => typeof node === 'string').join(' ');
  assert.match(text, /nom du produit/);
  assert.match(text, /catégorie/);
  assert.match(text, /fournisseur, le vendeur et le financeur/);
});

test('a new product is created once then configured, hidden, with server-shaped terms', async () => {
  const f = editor();
  f.type('Nom affiché aux conducteurs', 'Samsung Galaxy A15');
  f.type('Description', 'Smartphone 128 Go avec chargeur.');
  f.type('Catégorie dans l’application', 'cat-phone');
  f.type('Coût d’achat (FC)', '300 000');
  f.type('Gain souhaité (FC)', '100 000');
  f.type('Acompte (FC)', '50 000');
  f.party('Fournisseur', 'org-1');
  f.party('Vendeur', 'org-1');
  f.party('Financeur', 'org-1');
  f.type('Conditions du contrat', 'policy-1');

  f.failCreate(true);
  await f.submit();
  assert.equal(f.closed(), 0);
  f.failCreate(false);
  await f.submit();

  const creates = f.calls.filter(([kind]) => kind === 'create');
  assert.equal(creates.length, 2);
  assert.equal(creates[0][1].mutationId, creates[1][1].mutationId, 'a retry reuses the same operation id');
  assert.equal(creates[1][1].code, 'samsung-galaxy-a15');
  assert.equal(creates[1][1].priceMinor, '40000000');
  const [, configure] = f.calls.find(([kind]) => kind === 'configure');
  assert.deepEqual(configure.commerce, {
    version: 'commerce-v1', acquisitionMinor: '30000000', expensesMinor: '0', marginMinor: '10000000',
    minimumMarginMinor: '0', depositMinor: '5000000', plans: [{ id: '3-mois', period: 'month', count: 3 }],
  });
  assert.equal(configure.id, 'product-1');
  assert.equal(configure.categoryId, 'cat-phone');
  assert.equal(f.closed(), 1);
  assert.equal(f.notes.at(-1)[1], 'success');
});

test('editing keeps saved plan codes and only configures the existing product', async () => {
  const f = editor({
    id: 'product-9', name: 'Casque', kind: 'equipment', description: 'Casque homologué', enabled: false, revision: 4, categoryId: 'cat-phone',
    details: {}, rules: { maxInstallments: 12, minDepositBps: 0 },
    commerce: { version: 'commerce-v1', acquisitionMinor: '5000000', expensesMinor: '0', marginMinor: '2000000', minimumMarginMinor: '0', depositMinor: '0', plans: [{ id: 'three-months', period: 'month', count: 3 }] },
  });
  const count = f.render().find(node => node.type === 'input' && node.props.type === 'number');
  count.props.onChange({ target: { value: '4' } });
  await f.submit();
  assert.equal(f.calls.some(([kind]) => kind === 'create'), false);
  const [, configure] = f.calls.find(([kind]) => kind === 'configure');
  assert.equal(configure.revision, 4);
  assert.deepEqual(configure.commerce.plans, [{ id: 'three-months', period: 'month', count: 4 }]);
});
