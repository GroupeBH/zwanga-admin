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
    return require(name);
  }, exports);
  return exports;
}
const money = load('lib/features/proServices/types.ts');
const { calculateContractFees, readConfig, contractDraft } = load('lib/features/proServices/documentContract.ts', { './types': money });
test('editable draft retains 17 articles with unresolved clauses and rates use integer basis points', () => {
  assert.equal(contractDraft.match(/^\d+\. /gm).length, 17);
  assert.match(contractDraft, /\[délai\]/);
  const data = new FormData();
  data.set('dossierRateBps', '10'); data.set('creditRateBps', '20,00'); data.set('taxRateBps', '16');
  const config = readConfig(data);
  assert.equal(config.taxRateBps, 1600);
  assert.deepEqual(calculateContractFees(config, ['40,25', '59.75']),
    { dossier: 1000, credit: 2000, tax: 480, fees: 3480, total: 13480 });
  assert.deepEqual(calculateContractFees(config, ['0.25']),
    { dossier: 3, credit: 5, tax: 1, fees: 9, total: 34 });
  data.set('taxRateBps', '100.01');
  assert.throws(() => readConfig(data));
  assert.throws(() => calculateContractFees(config, ['']));
});
test('the team must verify signatures before accepting or recording payments', () => {
  const { caseNextStep } = load('lib/features/proServices/caseWorkflow.ts');
  const step = caseNextStep({ status: 'quoted', serviceCode: 'documents', ownerId: 'test', awaitingSignatures: true });
  assert.equal(step.turn, 'team');
  assert.match(step.title, /signer/);
  assert.ok(!step.others.includes('ledger'));
});
const { documentQuoteCosts } = load('lib/features/proServices/documentQuoteCosts.ts', { './types': money });
const form = () => {
  const data = new FormData();
  data.set('documentCost:carte-rose', '85,50'); data.set('documentFees', '14,50');
  data.set('repaymentInstructions', 'Canal de test. Faire valider les versements.'); return data;
};
test('quote form produces exact minor-unit line prices and instructions without hidden extra costs', () => {
  const result = documentQuoteCosts(form(), ['carte-rose'], 10000);
  assert.deepEqual(result.costBreakdown, { documents: [{ code: 'carte-rose', amountMinor: 8550 }], feesMinor: 1450 });
  assert.match(result.repaymentInstructions, /Canal de test/);
});
test('quote form refuses a missing price, inconsistent sum, duplicate document and missing instructions', () => {
  assert.throws(() => documentQuoteCosts(form(), ['carte-rose'], 10001), /exactement/);
  assert.throws(() => documentQuoteCosts(form(), ['carte-rose', 'carte-rose'], 18550));
  assert.throws(() => documentQuoteCosts(form(), ['nouveau-permis'], 10000), /Montant invalide/);
  for (const [field, value] of [['documentCost:carte-rose', '-1'], ['documentFees', '1.005'], ['repaymentInstructions', ' ']]) {
    const data = form(); data.set(field, value); assert.throws(() => documentQuoteCosts(data, ['carte-rose'], 10000));
  }
});

test('signed supplement waits for settlement and only opens attachments for the currently displayed digest', () => {
  const { caseNextStep } = load('lib/features/proServices/caseWorkflow.ts');
  const step = caseNextStep({ status:'quoted', ownerId:'test', serviceCode:'documents',
    quote:{ intake:{} }, blockedByCommitment:true, awaitingSignatures:false });
  assert.match(step.title,/dossier initial/);
  assert.equal(step.turn,'team');
  assert.equal(step.primary,undefined);
  assert.deepEqual(step.others.sort(), ['status:cancelled','status:rejected']);
  const { proServicesApi } = load('lib/features/proServices/proServicesApi.ts', {
    '../api/baseApi': { baseApi: { injectEndpoints: ({ endpoints }) => endpoints({ query:e=>e, mutation:e=>e }) } },
  });
  const digest = 'a'.repeat(64);
  assert.deepEqual(proServicesApi.documentAttachment.query({id:'case',index:1,digest}), {
    url:'/pro-services/admin/cases/case/attachments/1', method:'POST', body:{digest},
  });
});
test('after the meeting, processing is proposed only after the recorded advance', () => {
  const { caseNextStep } = load('lib/features/proServices/caseWorkflow.ts');
  const item = { status:'accepted', acceptedAt:'date', ownerId:'owner', quote:{ intake:{} }, finances:{fundedMinor:0} };
  assert.equal(caseNextStep(item).primary,'ledger');
  assert.ok(!caseNextStep(item).others.includes('status:processing'));
  item.finances.fundedMinor = 100;
  assert.equal(caseNextStep(item).primary,'status:processing');
});
test('admin document fields are explicit, required and never substitute catalogue prices into an old quote', () => {
  const { DocumentQuoteFields } = load('app/(admin)/pro-services/DocumentQuoteFields.tsx', {
    '@/lib/features/proServices/quoteSchedule': { minorInput: value => (value / 100).toFixed(2) },
  });
  const nodes = n => n == null || typeof n === 'boolean' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...nodes(n.props?.children)];
  const item = { application: { documents: ['carte-rose'] }, quote: null };
  let fields = nodes(DocumentQuoteFields({ item, currency: 'USD' }));
  assert.equal(fields.find(n => n.props?.name === 'documentCost:carte-rose').props.defaultValue, '');
  assert.equal(fields.find(n => n.props?.name === 'repaymentInstructions').props.required, true);
  item.quote = { costBreakdown: { documents: [{ code: 'carte-rose', amountMinor: 8550 }], feesMinor: 1450 }, repaymentInstructions: 'Test instructions' };
  fields = nodes(DocumentQuoteFields({ item, currency: 'USD' }));
  assert.equal(fields.find(n => n.props?.name === 'documentCost:carte-rose').props.defaultValue, '85.50');
  assert.equal(fields.find(n => n.props?.name === 'repaymentInstructions').props.defaultValue, 'Test instructions');
});

test('signed requests wait for a meeting, never a second quote or premature collection', () => {
  const { caseNextStep } = load('lib/features/proServices/caseWorkflow.ts');
  for (const [state,turn,label] of [
    [undefined, 'team', /Proposer/], ['proposed', 'customer', /Réponse/],
    ['confirmed', 'team', /confirmé/], ['reschedule', 'team', /Nouveau/],
  ]) {
    const step = caseNextStep({ status: 'quoted', serviceCode: 'documents', ownerId: 'test', awaitingSignatures: true,
      quote: { intake: { appointment: state && { state } } } });
    assert.equal(step.turn, turn);
    assert.match(step.title, label);
    assert.equal(step.primary, undefined);
    assert.deepEqual(step.others.sort(), ['status:cancelled','status:rejected']);
  }
});
