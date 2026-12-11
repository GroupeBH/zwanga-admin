const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
function load(file, mocks = {}) {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => {
    if (name.endsWith('.css')) return { __esModule: true, default: {} };
    if (name === 'react/jsx-runtime') return jsx;
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
function hooks() {
  let cursor = 0; const slots = [], cleanups = [];
  return { react: { Fragment: 'Fragment', useState(init) { const i = cursor++; if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
    return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(init) { const i = cursor++; return slots[i] ?? (slots[i] = { current: init }); },
    useEffect(effect) { const i = cursor++; if (!(i in slots)) { slots[i] = true; cleanups.push(effect()); } } },
    render: fn => { cursor = 0; return nodes(fn()); }, close: () => cleanups.forEach(fn => fn?.()) };
}
const nodes = n => n == null || typeof n === 'boolean' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...nodes(n.props?.children)];
const words = tree => tree.filter(n => typeof n === 'string').join(' ');
const money = load('lib/features/proServices/types.ts');
const tariffs = load('lib/features/proServices/documentTariffs.ts', { './types': money });
const packs = load('lib/features/proServices/documentPacks.ts');
const documents = [{ code: 'controle-technique', label: 'Contrôle technique' }, { code: 'carte-rose', label: 'Carte rose' }, { code: 'nouveau-permis', label: 'Nouveau permis' }];
const config = () => ({ version: 1, exchangeRateMinor: 230000, dossierRateBps: 1000, creditRateBps: 2500, taxRateBps: 1600,
  packs: [{ code: 'moto', name: 'Moto', enabled: true, lines: [
    { code: 'controle-technique', label: 'Contrôle', currency: 'USD', amountMinor: 3000, annual: true, note: 'Base' },
    { code: 'controle-technique', label: 'Frais bancaires', currency: 'CDF', amountMinor: 1400000, annual: true, note: 'Frais' },
    { code: 'nouveau-permis', label: 'Permis', currency: 'USD', amountMinor: 0, annual: false, note: '' },
  ] }, { code: 'taxi', name: 'Taxi', enabled: true, lines: [{ code: 'nouveau-permis', label: 'Permis', currency: 'USD', amountMinor: 7150, annual: false, note: '' }] }] });
const catalogue = () => ({ version: 1, config: config(), items: [], analysis: [] });

test('documents catalogue is independently visible in navigation, search and breadcrumbs without activating requests', () => {
  const nav = load('app/components/admin/navigation.ts', { 'lucide-react': {} });
  const items = nav.navGroups.flatMap(group => group.items), item = items.find(row => row.href === '/pro-services/tariffs');
  assert.equal(item.label, 'Documents et tarifs'); assert.notEqual(item.paletteOnly, true);
  assert.equal(nav.matchesAdminPage('prix permis', item, 'Zwanga Services'), true);
  assert.equal(nav.adminLocation('/pro-services/tariffs').label, item.label);
  assert.deepEqual(items.filter(row => nav.isNavItemActive(row, '/pro-services/tariffs', '')).map(row => row.href), ['/pro-services/tariffs']);
  assert.equal(nav.isNavItemActive(items.find(row => row.href === '/pro-services'), '/pro-services', ''), true);
});

test('document prices sum all components in their own currency and distinguish missing from explicitly free', () => {
  const lines = config().packs[0].lines;
  assert.equal(tariffs.documentTariffLabel(lines.slice(0, 2)), '30 USD + 14\u202f000 CDF');
  assert.equal(tariffs.documentTariffLabel([lines[2]]), '0 USD');
  assert.equal(tariffs.documentTariffLabel([]), 'À confirmer');
});

test('individual edits preserve other documents, vehicles, ancillary lines, flags and financing settings', () => {
  const base = config(), before = structuredClone(base), values = new FormData();
  for (const [key, value] of Object.entries({ 'cost-0': '35.50', 'currency-0': 'USD', 'note-0': 'Nouvelle base', 'cost-1': '15000', 'currency-1': 'CDF', 'note-1': 'Frais' })) values.set(key, value);
  const changed = tariffs.individualTariffConfig(base, 'moto', documents[0], values);
  assert.deepEqual(base, before); assert.deepEqual(changed.packs[1], before.packs[1]);
  assert.deepEqual(changed.packs[0].lines[2], before.packs[0].lines[2]);
  assert.deepEqual(changed.packs[0].lines.map(line => line.amountMinor), [3550, 1500000, 0]);
  assert.equal(changed.packs[0].lines[1].annual, true); assert.equal(changed.creditRateBps, 2500); assert.equal(changed.version, 1);
  const added = tariffs.individualTariffConfig(base, 'moto', documents[1], values);
  assert.equal(added.packs[0].lines.length, 4); assert.equal(added.packs[0].lines[3].amountMinor, 3550);
  assert.throws(() => tariffs.individualTariffConfig(base, 'moto', documents[1], new FormData()));
  values.set('cost-0', '-1'); assert.throws(() => tariffs.individualTariffConfig(base, 'moto', documents[0], values));
});

test('catalogue immediately shows every document, supports vehicle prices, inline edit and read-only access', () => {
  const h = hooks();
  const Component = load('app/(admin)/pro-services/tariffs/DocumentPriceCatalogue.tsx', {
    react: h.react, '@/lib/features/proServices/documentTariffs': tariffs, './DocumentPriceEditor': { DocumentPriceEditor: 'Editor' },
  }).DocumentPriceCatalogue;
  const props = { data: catalogue(), documents, editable: true, unavailable: false };
  const render = () => h.render(() => Component(props));
  assert.match(words(render()), /Contrôle technique.*30 USD.*Carte rose.*À confirmer.*Nouveau permis.*0 USD/);
  const vehicle = value => render().find(n => n.type === 'input' && n.props.type === 'radio' && n.props.value === value);
  const chooseVehicle = value => vehicle(value).props.onChange({ target: { value } });
  assert.equal(vehicle('moto').props.checked, true);
  chooseVehicle('taxi'); assert.match(words(render()), /71,5 USD/);
  chooseVehicle('moto');
  render().find(n => n.props?.['aria-label'] === 'Modifier le prix · Contrôle technique').props.onClick();
  assert.equal(render().find(n => n.type === 'Editor').props.document.code, 'controle-technique');
  assert.equal(vehicle('taxi').props.disabled, true);
  chooseVehicle('taxi'); assert.equal(vehicle('moto').props.checked, true);
  render().find(n => n.type === 'Editor').props.onClose();
  props.unavailable = true;
  const button = render().find(n => n.props?.['aria-label'] === 'Ajouter un prix · Carte rose');
  assert.equal(button.props.disabled, true); button.props.onClick(); assert.equal(render().some(n => n.type === 'Editor'), false);
  props.unavailable = false;
  render().find(n => n.type === 'input' && n.props.type === 'checkbox').props.onChange({ target: { checked: true } });
  assert.doesNotMatch(words(render()), /Contrôle technique/); assert.match(words(render()), /Carte rose/);
  render().find(n => n.type === 'input' && n.props.type === 'checkbox').props.onChange({ target: { checked: false } });
  props.editable = false;
  assert.equal(render().some(n => n.type === 'button'), false); assert.match(words(render()), /30 USD/);
});

function editorFixture() {
  const h = hooks(), calls = []; let closed = 0, saved = 0, pending;
  const Component = load('app/(admin)/pro-services/tariffs/DocumentPriceEditor.tsx', {
    react: h.react, '@/lib/features/proServices/documentPacks': packs, '@/lib/features/proServices/documentTariffs': tariffs,
    '@/lib/utils/apiErrors': { getApiErrorMessage: (_, fallback) => fallback },
    '@/lib/features/proServices/proServicesApi': {
      useConfigureDocumentPacksMutation: () => [body => ({ unwrap: async () => { calls.push(['save', body]); return {}; } }), {}],
      usePreviewDocumentPacksMutation: () => [body => ({ unwrap: async () => { calls.push(['preview', body]); if (pending) await pending;
        return { version: 1, config: body.config, items: [], analysis: [] }; } }), {}],
    },
  }).DocumentPriceEditor;
  const props = { data: catalogue(), vehicle: 'moto', document: documents[1], editable: true, unavailable: false,
    onClose: () => closed++, onSaved: () => saved++ };
  const render = () => h.render(() => Component(props));
  const input = { 'cost-0': '25.50', 'currency-0': 'USD', 'note-0': 'Estimé' };
  const submit = action => {
    const Original = global.FormData;
    global.FormData = class { get(key) { return input[key] ?? null; } };
    try { return render().find(n => n.type === 'form').props.onSubmit({ preventDefault() {}, currentTarget: {}, nativeEvent: { submitter: { getAttribute: () => action } } }); }
    finally { global.FormData = Original; }
  };
  return { render, props, input, submit, calls, close: h.close, closed: () => closed, saved: () => saved,
    pending: value => { pending = value; } };
}

test('individual editor requires a matching preview and preserves the exact versioned payload', async () => {
  const f = editorFixture();
  assert.equal(f.render().find(n => n.props?.name === 'cost-0').props.defaultValue, '');
  await f.submit('save'); assert.equal(f.calls.length, 0);
  await f.submit('preview'); assert.match(words(f.render()), /25,5 USD/);
  f.input['cost-0'] = '30'; f.render().find(n => n.type === 'form').props.onChange();
  assert.equal(f.render().find(n => n.props?.value === 'save').props.disabled, true);
  await f.submit('preview'); f.props.data.version = 2; await f.submit('save');
  assert.equal(f.calls.some(call => call[0] === 'save'), false);
  f.props.data.version = 1; f.props.unavailable = true; await f.submit('save');
  assert.equal(f.calls.some(call => call[0] === 'save'), false);
  f.props.unavailable = false; await f.submit('save');
  assert.equal(f.saved(), 1); assert.equal(f.calls.at(-1)[1].expectedVersion, 1);
  assert.equal(f.calls.at(-1)[1].config.packs[0].lines.at(-1).amountMinor, 3000);
  assert.deepEqual(f.calls.at(-1)[1].config.packs[1], config().packs[1]); f.close();
});

test('preview double clicks are serialized; closing during a request and late responses cannot leak into another editor', async () => {
  const f = editorFixture(); let resolve;
  f.pending(new Promise(done => { resolve = done; }));
  const first = f.submit('preview'); await f.submit('preview');
  assert.equal(f.calls.length, 1);
  f.render().find(n => n.props?.children === 'Annuler la modification').props.onClick(); assert.equal(f.closed(), 0);
  f.close(); resolve(); await first;
  assert.equal(f.render().find(n => n.props?.value === 'save').props.disabled, true);
});

test('dedicated page loads catalogue and prices without requesting user dossiers; fetch errors disable edits', () => {
  const h = hooks(), data = { currentData: catalogue() }, list = { currentData: [{ code: 'documents', documentOptions: documents }] };
  const Component = load('app/(admin)/pro-services/tariffs/page.tsx', { react: h.react, 'lucide-react': { RefreshCw: 'Icon' },
    '../DocumentPacks': { DocumentPacks: 'Advanced' }, '../ServicesTabs': { ServicesTabs: 'Tabs' }, './DocumentPriceCatalogue': { DocumentPriceCatalogue: 'Catalogue' },
    '@/lib/features/profile/profileApi': { useGetCurrentUserProfileQuery: () => ({ data: { user: { role: 'super_admin' } } }) },
    '@/lib/features/proServices/proServicesApi': { useDocumentPacksQuery: () => data, useProCatalogueQuery: () => list },
  }).default;
  const render = () => h.render(Component);
  assert.match(words(render()), /Documents et tarifs/);
  assert.equal(render().find(n => n.type === 'Tabs').props.active, 'tariffs');
  assert.equal(render().find(n => n.type === 'Catalogue').props.documents.length, 3);
  assert.equal(render().some(n => n.type === 'Advanced'), false);
  data.isError = true; assert.equal(render().find(n => n.type === 'Catalogue').props.unavailable, true);
  assert.match(words(render()), /Impossible de charger/);
});
