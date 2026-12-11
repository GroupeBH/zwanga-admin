const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, mocks = {}) {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}
const money = load('lib/features/proServices/types.ts');
const workflow = load('lib/features/proServices/caseWorkflow.ts');
const schedule = load('lib/features/proServices/quoteSchedule.ts', { './types': money });
const dossier = extra => ({ status: 'submitted', serviceCode: 'documents', acceptedAt: null, ownerId: 'owner', quote: null, canAccept: false, ...extra });

test('every status tells who must act, and each dossier puts one allowed action forward', () => {
  for (const status of workflow.CASE_STATUSES) {
    assert.ok(money.labels[status], status); assert.ok(workflow.caseHints[status], status);
    const next = workflow.caseNextStep(dossier({ status }));
    const transitions = (workflow.nextStates[status] ?? []).map(target => `status:${target}`);
    for (const action of [next.primary, ...next.others].filter(action => action?.startsWith('status:')))
      assert.ok(transitions.includes(action), `${status} → ${action}`);
    assert.deepEqual(next.others.filter(action => action.startsWith('status:')).concat(next.primary?.startsWith('status:') ? [next.primary] : []).sort(), transitions.sort());
  }
  assert.equal(workflow.caseNextStep(dossier()).primary, 'quote');
  assert.equal(workflow.caseNextStep(dossier({ serviceCode: 'vehicles' })).primary, 'status:reviewing');
  assert.equal(workflow.caseNextStep(dossier({ status: 'accepted', acceptedAt: '2026-12-01' })).primary, 'status:processing');
  assert.equal(workflow.caseNextStep(dossier({ status: 'ready', acceptedAt: '2026-12-01' })).primary, 'status:completed');
  assert.deepEqual(['submitted', 'needs_info', 'quoted', 'completed'].map(workflow.caseTurn), ['team', 'customer', 'customer', 'closed']);
});

test('a quote is never offered once accepted, and a web request must be attached before it can be accepted', () => {
  const quoted = dossier({ status: 'quoted', quote: { version: 1 }, canAccept: true });
  const waiting = workflow.caseNextStep(quoted);
  assert.equal(waiting.primary, undefined); assert.equal(waiting.turn, 'customer'); assert.ok(waiting.others.includes('quote'));
  const detached = workflow.caseNextStep({ ...quoted, ownerId: null });
  assert.equal(detached.primary, 'owner'); assert.equal(detached.turn, 'team');
  assert.equal(workflow.caseNextStep({ ...quoted, canAccept: false }).primary, 'quote');
  const accepted = workflow.caseNextStep(dossier({ status: 'processing', acceptedAt: '2026-12-01', quote: { version: 1 } }));
  assert.equal(accepted.others.includes('quote'), false); assert.ok(accepted.others.includes('ledger'));
  assert.equal(workflow.casePanelLabel('quote', quoted), 'Remplacer le devis');
  assert.equal(workflow.casePanelLabel('quote', dossier()), 'Préparer le devis');
  assert.equal(workflow.caseStepIndex('needs_info'), workflow.caseStepIndex('reviewing'));
  assert.equal(workflow.caseStepIndex('rejected'), -1);
});

test('the schedule gap is exact in minor units and unreadable amounts are not guessed', () => {
  const rows = [{ dueDate: '2027-01-15', amount: '250,50' }, { dueDate: '2027-02-15', amount: '249.50' }];
  assert.equal(schedule.scheduleGap('600', '100', rows), 0);
  assert.equal(schedule.scheduleGap('600', '0', rows), 10000);
  assert.equal(schedule.scheduleGap('400', '0', rows), -10000);
  assert.equal(schedule.scheduleGap('', '0', rows), null);
  assert.equal(schedule.scheduleGap('600', '100', [{ dueDate: '', amount: 'abc' }]), null);
});

test('monthly instalments add up to the cent and stay inside short months', () => {
  const rows = schedule.monthlyInstallments(100000, 3, '2027-01-31');
  assert.deepEqual(rows.map(row => row.dueDate), ['2027-01-31', '2027-02-28', '2027-03-31']);
  assert.deepEqual(rows.map(row => row.amount), ['333.33', '333.33', '333.34']);
  assert.equal(schedule.scheduleGap('1000', '0', rows), 0);
  assert.equal(schedule.addMonths('2027-11-15', 3), '2028-02-15');
  for (const args of [[100000, 0, '2027-01-31'], [100000, 37, '2027-01-31'], [100000, 3, ''], [0, 3, '2027-01-31'], [2, 3, '2027-01-31']])
    assert.throws(() => schedule.monthlyInstallments(...args));
});
