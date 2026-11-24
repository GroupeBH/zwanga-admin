const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const load = (file) => {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, require);
  return exports;
};
const credit = load('lib/features/assetCredits/assetCreditModel.ts');
const registry = load('lib/features/fleet/fleetRegistryModel.ts');

test('asset credit amounts: whole francs in, CDF minor units out, never a float', () => {
  assert.equal(credit.parseFc('350 000'), 35_000_000);
  assert.equal(credit.parseFc('350 000'), 35_000_000);
  for (const bad of ['', '0', '12,5', '-3', 'abc', '100000000000']) assert.equal(credit.parseFc(bad), null);
  // Le backend exige un multiple de la précision du portefeuille (10 centimes) : un FC entier l'est toujours.
  assert.equal(credit.parseFc('1') % 10, 0);
  assert.match(credit.formatFc('35000000'), /^350\s000 FC$/);
});

test('remaining balance comes from the contract and already includes the cash debt', () => {
  assert.equal(credit.remainingMinor({ principalMinor: '35000000', paidMinor: '5000000' }), 30_000_000);
  assert.equal(credit.remainingMinor({ principalMinor: '100', paidMinor: '100' }), 0);
  assert.equal(credit.remainingMinor({ principalMinor: '100', paidMinor: '150' }), 0);
});

test('every backend status and movement kind has a French label', () => {
  for (const kind of ['phone', 'helmet', 'gps_tracker', 'delivery_equipment', 'vehicle', 'equipment']) assert.ok(credit.ASSET_KIND_LABEL[kind]);
  for (const status of ['offered', 'accepted', 'active', 'settled', 'declined', 'cancelled']) assert.ok(credit.CREDIT_STATUS_LABEL[status]);
  for (const kind of ['trip_earning', 'trip_cash', 'wallet', 'reversal']) assert.ok(credit.ENTRY_KIND_LABEL[kind]);
  for (const status of ['submitted', 'offered', 'closed']) assert.ok(credit.REQUEST_STATUS_LABEL[status]);
});

test('every new offer requires an explicit exact repayment percentage', () => {
  for (const value of ['', '0', '95.01', '-1', '5.005', '1e1', 'NaN']) assert.equal(credit.parseCreditRate(value), null);
  assert.equal(credit.parseCreditRate('7,5'), 750);
  assert.equal(credit.parseCreditRate('0.01'), 1);
  assert.equal(credit.parseCreditRate('95'), 9500);
});

test('fleet review compares plates exactly like the server', () => {
  assert.equal(registry.normalizePlate(' 4821 aq 01 '), '4821AQ01');
  assert.equal(registry.normalizePlate('4821AQ01'), '4821AQ01');
  assert.notEqual(registry.normalizePlate('4821-AQ-01'), '4821AQ01');
});
