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
const money = load('lib/features/proServices/types.ts');
const model = load('lib/features/proServices/documentTariffs.ts', { './types': money });
const pack = { code: 'moto', name: 'Moto', enabled: true,
  lines: [{ code: 'controle-technique', label: 'Contrôle', amountMinor: 100, currency: 'USD', annual: true, note: '' }] };
const options = [{ code: 'controle-technique', label: 'Contrôle' }, { code: 'carte-rose', label: 'Carte rose' }];
const nodes = n => n == null || typeof n === 'boolean' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...nodes(n.props?.children)];

test('only documents missing a tariff can be added, without inventing a zero price', () => {
  assert.deepEqual(model.unpricedDocuments(pack, [...options, options[1]]), [options[1]]);
  assert.deepEqual(model.unpricedDocuments(pack, options, ['carte-rose']), []);
  const form = new FormData();
  form.append('new-code-0', 'carte-rose'); form.set('new-currency-0-carte-rose', 'CDF');
  assert.throws(() => model.addedTariffLines(form, pack, 0, options), /Montant invalide/);
  form.set('new-cost-0-carte-rose', '12000,50');
  const result = model.addedTariffLines(form, pack, 0, options);
  assert.deepEqual(result, [{ code: 'carte-rose', label: 'Carte rose', currency: 'CDF', amountMinor: 1200050, annual: false, note: '' }]);
  assert.equal(pack.lines.length, 1);
  form.set('new-cost-0-carte-rose', '0'); assert.equal(model.addedTariffLines(form, pack, 0, options)[0].amountMinor, 0);
});

test('tariff additions reject duplicates, known codes, unknown documents, invalid money/currency and line overflow', () => {
  const form = new FormData();
  form.set('new-code-0', 'carte-rose'); form.set('new-currency-0-carte-rose', 'USD'); form.set('new-cost-0-carte-rose', '25');
  form.append('new-code-0', 'carte-rose'); assert.throws(() => model.addedTariffLines(form, pack, 0, options));
  for (const code of ['controle-technique', 'unknown']) {
    form.set('new-code-0', code); assert.throws(() => model.addedTariffLines(form, pack, 0, options));
  }
  form.set('new-code-0', 'carte-rose');
  for (const value of ['-1', 'NaN', '1.001', '10000001']) {
    form.set('new-cost-0-carte-rose', value); assert.throws(() => model.addedTariffLines(form, pack, 0, options));
  }
  form.set('new-cost-0-carte-rose', '25'); form.set('new-currency-0-carte-rose', 'EUR');
  assert.throws(() => model.addedTariffLines(form, pack, 0, options));
  form.set('new-currency-0-carte-rose', 'USD');
  assert.throws(() => model.addedTariffLines(form, { ...pack, lines: Array(20).fill(pack.lines[0]) }, 0, options));
});

test('add/remove controls invalidate preview, do not duplicate on double clicks, and leave the new price blank', () => {
  let cursor = 0, changes = 0; const slots = [];
  const react = { useState(init) { const i = cursor++; if (!(i in slots)) slots[i] = init;
    return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; } };
  const { DocumentTariffAdditions } = load('app/(admin)/pro-services/DocumentTariffAdditions.tsx', {
    react, '@/lib/features/proServices/documentTariffs': model,
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
  });
  const props = { pack, index: 0, options, onChange: () => { changes++; }, disabled: false };
  const render = () => { cursor = 0; return nodes(DocumentTariffAdditions(props)); };
  render().find(n => n.type === 'select').props.onChange({ target: { value: 'carte-rose' } });
  const add = render().find(n => n.props?.children === 'Ajouter un prix');
  add.props.onClick(); add.props.onClick();
  assert.equal(render().filter(n => n.props?.name === 'new-code-0').length, 1);
  const input = render().find(n => n.props?.name === 'new-cost-0-carte-rose');
  assert.equal(input.props.required, true); assert.equal(input.props.defaultValue, undefined);
  props.disabled = true;
  render().find(n => n.props?.children === 'Retirer cet ajout').props.onClick();
  assert.equal(render().filter(n => n.props?.name === 'new-code-0').length, 1);
  props.disabled = false;
  render().find(n => n.props?.children === 'Retirer cet ajout').props.onClick();
  assert.equal(render().filter(n => n.props?.name === 'new-code-0').length, 0);
  assert.equal(changes, 3);
});
