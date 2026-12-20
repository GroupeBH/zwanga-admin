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
    if (name.endsWith('.css')) return { __esModule: true, default: {} };
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
const nodes = n => n == null || typeof n === 'boolean' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...nodes(n.props?.children)];
const model = load('lib/features/proServices/documentPacks.ts'), money = load('lib/features/proServices/types.ts');
const tariffs = load('lib/features/proServices/documentTariffs.ts', { './types': money });

test('the list opens a dossier, and its detail shows the submitted vehicle type without inventing one for legacy requests', async () => {
  const hooks = () => { let cursor = 0; const slots = [];
    return { reset: () => { cursor = 0; }, react: { useState(init) { const i = cursor++; if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
      useMemo: fn => fn(), useEffect() {}, useRef: init => ({ current: init }) } }; };
  const runtime = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
  const workflow = load('lib/features/proServices/caseWorkflow.ts');
  const item = { id: 'test-case', fullName: 'Compte de test', serviceCode: 'documents', status: 'submitted',
    createdAt: '2026-12-11T12:00:00Z', origin: 'mobile', events: [],
    application: { fullName: 'Compte de test', documents: [], vehicleDescription: '', plate: '', documentVehicleType: 'taxi' } };
  const list = hooks();
  const exported = [], requests = [];
  let current, cyclic = false, resets = 0;
  const loadExportPage = params => {
    requests.push(params);
    return {
      reset: () => resets++,
      unwrap: async () => params.cursor
        ? { items: [item, { ...item, id: 'other', fullName: '=test' }], nextCursor: cyclic ? 'second' : null }
        : { items: [item], nextCursor: 'second' },
    };
  };
  const Page = load('app/(admin)/pro-services/page.tsx', {
    react: list.react, 'react/jsx-runtime': runtime,
    '@/lib/features/proServices/types': money, '@/lib/features/proServices/caseWorkflow': workflow,
    '@/lib/utils/apiErrors': {}, '@/lib/utils/downloadBlob': { downloadBlob: blob => exported.push(blob), datedExportName: () => 'test.xls' },
    './CaseDrawer': { CaseDrawer: 'Drawer' }, './IntakeConfiguration': {}, './ServiceConfiguration': {}, './ServicesTabs': { ServicesTabs: 'Tabs' },
    './statusBadge': { statusBadge: () => '' },
    'lucide-react': { Download: 'Icon', Info: 'Icon', RotateCcw: 'Icon' },
    '@/lib/features/profile/profileApi': { useGetCurrentUserProfileQuery: () => ({}) },
    '@/lib/features/proServices/proServicesApi': {
      useProCatalogueQuery: () => ({ data: [] }), useExportCasesPageMutation: () => [loadExportPage],
      useProCasesQuery: params => { current = params; return { currentData: { items: [item], nextCursor: 'second' } }; },
    },
  }).default;
  const page = () => { list.reset(); return nodes(Page()); };
  assert.equal(page().some(n => n.type === 'Drawer'), false);
  page().find(n => n.type === 'button' && n.props.children === 'Traiter').props.onClick({ stopPropagation() {} });
  assert.equal(page().find(n => n.type === 'Drawer').props.id, 'test-case');
  item.status = 'quoted';
  assert.equal(page().some(n => n.type === 'button' && n.props.children === 'Traiter'), false, 'a dossier waiting for the applicant is not presented as work to do');
  item.status = 'submitted';

  const setField = (id, value) => page().find(n => n.props?.id === id).props.onChange({ target: { value } });
  setField('svc-doc', 'permis');
  setField('svc-from', '2026-12-10');
  setField('svc-to', '2026-12-11');
  page().find(n => n.props?.children === 'Page suivante').props.onClick();
  const exportAll = () => page().find(n => n.props?.title?.startsWith?.('Exporter toutes')).props.onClick();
  await exportAll();
  assert.equal(current.cursor, 'second');
  assert.deepEqual(requests, [{ ...current, cursor: undefined }, current]);
  assert.equal(current.documentCode, 'permis');
  assert.equal(current.from, new Date(2026, 11, 10).toISOString());
  assert.equal(current.toExclusive, new Date(2026, 11, 12).toISOString());
  assert.equal(resets, 2);
  const csv = await exported[0].text();
  assert.equal(csv.split('\r\n').length, 3);
  assert.match(csv, /"'=test"/);
  cyclic = true;
  await exportAll();
  assert.equal(exported.length, 1, 'no partial CSV on cursor loops');
  assert.ok(page().some(n => n.props?.role === 'alert'));
  const detail = hooks();
  const { CaseDetail } = load('app/(admin)/pro-services/CaseDetail.tsx', {
    react: detail.react, 'react/jsx-runtime': runtime, 'lucide-react': { X: 'Icon' },
    '@/app/components/ui/Feedback': { notify() {} },
    '@/lib/features/proServices/types': money, '@/lib/features/proServices/caseWorkflow': workflow,
    './CaseOperations': { CustodyRegister: 'Custody', FinanceSummary: 'Finance', LedgerForm: 'Ledger', OwnerForm: 'Owner', StatusForm: 'Status' },
    './DocumentPacks': { PackCaseEstimate: 'Estimate' }, './QuoteForm': { QuoteForm: 'Quote' },
    './DocumentQuoteSummary': { DocumentQuoteSummary: 'DocumentQuoteSummary' },
    './DocumentContractPanel': { DocumentContractPanel: 'DocumentContractPanel' },
    './statusBadge': { statusBadge: () => '' },
  });
  const render = () => { detail.reset(); return nodes(CaseDetail({ item, documentLabel: (_service, code) => code })); };
  const words = () => render().filter(n => typeof n === 'string').join(' ');
  assert.match(words(), /Taxi/);
  item.application.documentVehicleType = 'private-car'; assert.match(words(), /Voiture privée/);
  delete item.application.documentVehicleType;
  assert.doesNotMatch(words(), /Taxi|Voiture privée|Moto|Minibus/);
  // The expected action leads the dossier: one click opens its form, without unfolding anything.
  assert.equal(render().some(n => n.type === 'Quote'), false);
  render().find(n => n.type === 'button' && n.props.children === 'Préparer le devis').props.onClick();
  assert.equal(render().find(n => n.type === 'Quote').props.item, item);
  render().find(n => n.type === 'button' && n.props.children === 'Demander des compléments').props.onClick();
  assert.equal(render().find(n => n.type === 'Status').props.target, 'needs_info');
  item.status = 'accepted';
  assert.equal(render().some(n => n.type === 'Status'), false, 'a form for an action the dossier no longer allows is dropped');
});
test('preview comparison is independent of PostgreSQL JSONB key ordering but detects a price change', () => {
  const a = { version: 1, packs: [{ code: 'moto', lines: [{ amountMinor: 100, currency: 'USD' }] }] };
  const b = { packs: [{ lines: [{ currency: 'USD', amountMinor: 100 }], code: 'moto' }], version: 1 };
  assert.equal(model.packConfigFingerprint(a), model.packConfigFingerprint(b));
  b.packs[0].lines[0].amountMinor = 101;
  assert.notEqual(model.packConfigFingerprint(a), model.packConfigFingerprint(b));
});
test('admin uses separate preview and version-checked save APIs; preview does not invalidate live catalogue', () => {
  let endpoints;
  load('lib/features/proServices/proServicesApi.ts', { '../api/baseApi': { baseApi: { injectEndpoints: options => {
    endpoints = options.endpoints({ query: value => value, mutation: value => value }); return {};
  } } } });
  const body = { expectedVersion: 1, config: {} };
  assert.equal(endpoints.previewDocumentPacks.query(body).url, '/pro-services/admin/document-packs/preview');
  assert.equal(endpoints.previewDocumentPacks.invalidatesTags, undefined);
  assert.equal(endpoints.configureDocumentPacks.query(body).method, 'PUT');
  assert.deepEqual(endpoints.configureDocumentPacks.query(body).body, body);
});
test('editor requires preview, invalidates it on edits, keeps drafts on catalogue changes, and submits cents', async () => {
  let cursor = 0;
  const slots = [], calls = [];
  const config = { version: 1, exchangeRateMinor: 230000, dossierRateBps: 1000, creditRateBps: 2500, taxRateBps: 1600,
    packs: [{ code: 'moto', name: 'Moto', enabled: true, lines: [{ code: 'permis', label: 'Permis', amountMinor: 3850, currency: 'USD', annual: false, note: 'Estimé' }] }] };
  const data = { version: 1, config, items: [], analysis: [] };
  const react = { useState(init) { const i = cursor++; if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
    return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef(init) { const i = cursor++; return slots[i] ?? (slots[i] = { current: init }); } };
  const Components = load('app/(admin)/pro-services/DocumentPacks.tsx', {
    react, 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    '@/lib/features/proServices/documentPacks': model, '@/lib/features/proServices/types': money,
    '@/lib/features/proServices/documentTariffs': tariffs, './DocumentTariffAdditions': { DocumentTariffAdditions: 'Additions' },
    '@/lib/utils/apiErrors': { getApiErrorMessage: (_, fallback) => fallback },
    '@/lib/features/proServices/proServicesApi': {
      useDocumentPacksQuery: () => ({ currentData: data }),
      useConfigureDocumentPacksMutation: () => [body => ({ unwrap: async () => { calls.push(['save', body]); return { ...data, config: { ...body.config, version: 2 } }; } }), {}],
      usePreviewDocumentPacksMutation: () => [body => ({ unwrap: async () => { calls.push(['preview', body]); return { ...data, config: body.config }; } }), {}],
    },
  });
  const nested = nodes(Components.DocumentPacks({ editable: true, documentOptions: [{ code: 'carte-rose', label: 'Carte rose' }] })).find(n => n.type?.name === 'PackEditor');
  const render = () => { cursor = 0; return nodes(nested.type({ ...nested.props, data })); };
  const input = { exchangeRateMinor: '2300', dossierRateBps: '10', creditRateBps: '25', taxRateBps: '16',
    'name-0': 'Moto', 'enabled-0': 'on', 'cost-0-0': '38.50', 'currency-0-0': 'USD', 'note-0-0': 'Estimé',
    'new-cost-0-carte-rose': '25', 'new-currency-0-carte-rose': 'USD' };
  const FormDataOriginal = global.FormData;
  global.FormData = class { get(key) { return input[key]; } getAll(key) { return key === 'new-code-0' ? ['carte-rose'] : []; } };
  try {
    const submit = action => render().find(n => n.type === 'form').props.onSubmit({ preventDefault() {}, currentTarget: {}, nativeEvent: { submitter: { getAttribute: () => action } } });
    const revealed = [];
    const closed = { tagName: 'DETAILS', setAttribute: name => revealed.push(name), parentElement: null };
    render().find(n => n.type === 'form').props.onInvalidCapture({ target: { parentElement: closed }, currentTarget: {} });
    assert.deepEqual(revealed, ['open']);
    assert.equal(render().find(n => n.props?.value === 'save').props.disabled, true);
    await submit('save'); assert.equal(calls.length, 0);
    await submit('preview'); assert.equal(calls[0][0], 'preview'); assert.equal(calls[0][1].config.packs[0].lines[0].amountMinor, 3850);
    assert.deepEqual(calls[0][1].config.packs[0].lines[1], { code: 'carte-rose', label: 'Carte rose', currency: 'USD', amountMinor: 2500, annual: false, note: '' });
    assert.equal(render().find(n => n.props?.value === 'save').props.disabled, false);
    nested.props.unavailable = true; await submit('save');
    assert.equal(calls.filter(call => call[0] === 'save').length, 0);
    nested.props.unavailable = false;
    render().find(n => n.type === 'form').props.onChange();
    assert.equal(render().find(n => n.props?.value === 'save').props.disabled, true);
    await submit('preview'); data.version = 2;
    assert.equal(render().find(n => n.props?.value === 'save').props.disabled, true);
    await submit('save'); assert.equal(calls.filter(call => call[0] === 'save').length, 0);
    assert.equal(render().find(n => n.props?.name === 'creditRateBps').props.defaultValue, '25.00');
    data.version = 1; await submit('save');
    assert.equal(calls.at(-1)[0], 'save'); assert.equal(calls.at(-1)[1].expectedVersion, 1);
    nested.props.editable = false;
    assert.equal(render().some(n => n.type === 'form'), false);
  } finally { global.FormData = FormDataOriginal; }
});

test('a mobile reply or a competing proposal preserves drafts and blocks replacement until reviewed', async () => {
  const slots = [];
  let i = 0;
  const react = {
    useRef: initial => ({ current: initial }),
    useState(initial) {
      const index = i++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], next => { slots[index] = next; }];
    },
  };
  const jsx = (type, props) => ({ type, props });
  const actions = [];
  const { IntakeAppointment } = load('app/(admin)/pro-services/IntakeAppointment.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/lib/utils/apiErrors': { getApiErrorMessage: () => 'error' },
    '@/lib/features/proServices/proServicesApi': {
      useDocumentAttachmentMutation: () => [null, {}],
      useProCaseActionMutation: () => [arg => ({ unwrap: async () => actions.push(arg) }), {}],
    },
  });
  const slot = { id: 'slot1', state: 'proposed', startsAt: '2030-02-04T09:00:00Z', address: 'Original' };
  const item = { id: 'case', awaitingSignatures: true,
    quote: { intake: { appointment: slot }, contract: { digest: 'test' } } };
  const view = () => { i = 0; return nodes(IntakeAppointment({ item, onDone() {} })); };
  const field = name => view().find(n => n.props?.name === name).props;
  const action = label => view().find(n => n.type === 'button' && n.props.children === label).props;
  field('address').onChange({ target: { value: 'New address' } });
  field('startsAt').onChange({ target: { value: '2030-02-04T11:00' } });
  for (const change of [{ state: 'confirmed' }, { id: 'slot2', state: 'proposed' }]) {
    Object.assign(slot, change);
    assert.equal(action('Proposer le rendez-vous').disabled, true);
    assert.equal(field('address').value, 'New address');
    assert.equal(field('startsAt').value, '2030-02-04T11:00');
    await view().find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
    assert.equal(actions.length, 0);
    action('Conserver ma saisie').onClick();
    assert.ok(!action('Proposer le rendez-vous').disabled);
  }
  slot.state = 'reschedule';
  action('Abandonner ma saisie').onClick();
  assert.equal(field('address').value, slot.address);
  assert.equal(field('startsAt').value, '');
});
