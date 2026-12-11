const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks = {}) {
  const code = ts.transpileModule(readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw Error('Unexpected dependency: ' + name);
  }, exports);
  return exports;
}

const recovery = load('lib/features/credit/recovery.ts');
const NOW = Date.parse('2026-11-25T12:00:00Z');
const daysAgo = days => new Date(NOW - days * 86_400_000).toISOString();

test('stages escalate with the age of the oldest unpaid installment', () => {
  assert.deepEqual([0, 7, 8, 30, 31, 60, 61, 400].map(days => recovery.stageFor(days).id),
    ['reminder', 'reminder', 'follow_up', 'follow_up', 'formal', 'formal', 'recovery', 'recovery']);
  for (const stage of recovery.RECOVERY_STAGES) assert.ok(stage.steps.length >= 2, stage.id);
});

test('a team credit is late only when active with an uncovered past installment', () => {
  const base = { id: 'c1', driverId: 'd1', label: 'Moto TVS', status: 'active', minimumDueMinor: 5_000_000, nextInstallment: { dueAt: daysAgo(12) } };
  assert.deepEqual(recovery.teamLateContract(base, NOW), { source: 'team', id: 'c1', driverId: 'd1', label: 'Moto TVS', daysLate: 12, lateMinor: 5_000_000 });
  assert.equal(recovery.teamLateContract({ ...base, minimumDueMinor: 0 }, NOW), null);
  assert.equal(recovery.teamLateContract({ ...base, status: 'settled' }, NOW), null);
});

test('debtors group every late contract, keep the worst delay and sum only known amounts', () => {
  const debtors = recovery.groupDebtors([
    { source: 'team', id: 'a', driverId: 'd1', label: 'Téléphone', daysLate: 5, lateMinor: 100_000 },
    recovery.catalogueLateContract({ id: 'b', driverId: 'd1', overdueDays: 45 }),
    { source: 'team', id: 'c', driverId: 'd2', label: 'Casque', daysLate: 2, lateMinor: 20_000 },
    recovery.catalogueLateContract({ id: 'd', driverId: 'd3', overdueDays: 70 }),
  ]);
  assert.deepEqual(debtors.map(d => [d.driverId, d.daysLate, d.lateMinor, d.stage.id]), [
    ['d3', 70, null, 'recovery'],
    ['d1', 45, 100_000, 'formal'],
    ['d2', 2, 20_000, 'reminder'],
  ]);
  assert.deepEqual(debtors[1].contracts.map(c => c.id), ['b', 'a']);
});

test('installment states and overdue amount follow dates and remaining balances', () => {
  const rows = [
    { ordinal: 1, dueAt: daysAgo(40), amountMinor: 1000, remainingMinor: 0 },
    { ordinal: 2, dueAt: daysAgo(10), amountMinor: 1000, remainingMinor: 400 },
    { ordinal: 3, dueAt: daysAgo(-5), amountMinor: 1000, remainingMinor: 600 },
    { ordinal: 4, dueAt: daysAgo(-35), amountMinor: 1000, remainingMinor: 1000 },
    { ordinal: 5, dueAt: null, amountMinor: '1000', remainingMinor: '1000' },
  ];
  assert.deepEqual(rows.map(row => recovery.installmentState(row, NOW)), ['paid', 'late', 'partial', 'upcoming', 'undated']);
  assert.equal(recovery.overdueAmount(rows, NOW), 400);
});

test('the reschedule preview rounds like the server and rejects impossible counts', () => {
  assert.deepEqual(recovery.reschedulePreview(100_000, 3), { ordinary: 33_330, last: 33_340 });
  assert.equal(recovery.reschedulePreview(100_000, 0), null);
  assert.equal(recovery.reschedulePreview(100_000, 121), null);
  assert.equal(recovery.reschedulePreview(50, 6), null);
});

test('reminder messages and WhatsApp numbers are ready to send', () => {
  assert.equal(recovery.internationalDigits('+243 81 000 0000'), '243810000000');
  assert.equal(recovery.internationalDigits('0810000000'), '243810000000');
  assert.equal(recovery.internationalDigits(null), null);
  const message = recovery.reminderMessage({ firstName: 'Awa', label: 'Moto TVS', daysLate: 12, lateAmount: '50 000 FC' });
  assert.match(message, /^Bonjour Awa, votre remboursement Zwanga pour « Moto TVS » a 12 jours de retard\. Montant à régulariser : 50 000 FC\./);
  assert.match(recovery.reminderMessage({ daysLate: 0 }), /^Bonjour, votre remboursement Zwanga est arrivé à échéance\./);
});

test('Zwanga Services is a menu heading with one entry per service, and old pages are gone from the menu', () => {
  const nav = load('app/components/admin/navigation.ts', { 'lucide-react': {} });
  const group = nav.navGroups.find(g => g.label === 'Zwanga Services');
  assert.deepEqual(group.items.map(i => i.href), [
    '/zwanga-services/equipements', '/zwanga-services/vehicules', '/zwanga-services/credits', '/pro-services', '/pro-services/tariffs', '/zwanga-pro/catalogue',
  ]);
  const hrefs = nav.navGroups.flatMap(g => g.items.map(i => i.href));
  assert.equal(hrefs.includes('/asset-credits'), false);
  assert.equal(nav.adminLocation('/zwanga-services/credits').group, 'Zwanga Services');
  const credits = group.items.find(i => i.href === '/zwanga-services/credits');
  assert.equal(nav.matchesAdminPage('impayés relance', credits, group.label), true);
});
