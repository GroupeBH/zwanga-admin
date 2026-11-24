const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(name => { if (name in mocks) return mocks[name]; throw Error(name); }, exports);
  return exports;
}
const workspace = load('lib/features/stores/storeWorkspace.ts');
const delivery = load('lib/features/appUpdates/delivery.ts');
test('store periods reject empty, impossible, reversed, future and oversized dates', () => {
  for (const dates of [['', '2026-11-01'], ['2026-02-30', '2026-03-02'], ['2026-11-02', '2026-11-01'], ['2026-01-01', '2026-11-01'], ['2026-11-01', '2027-01-01']])
    assert.equal(workspace.validStoreRange(...dates, '2026-11-19'), false);
  assert.equal(workspace.validStoreRange('2026-11-01', '2026-11-19', '2026-11-19'), true);
});
test('all store filters and the selected page survive URL sharing and Back navigation', () => {
  const state = { tab: 'reviews', platform: 'google', from: '2026-11-01', to: '2026-11-10', page: 3, country: 'CD', version: '1.2', rating: '4', search: 'bonjour & merci', response: 'no', reviewStatus: 'draft', metric: 'google.device_installs' };
  assert.deepEqual(workspace.readStoreWorkspace(workspace.storeWorkspaceQuery(state), '2026-10-21', '2026-11-19'), state);
  const reset = workspace.readStoreWorkspace('?tab=forged&platform=forged&page=-1&rating=99&response=forged', '2026-11-01', '2026-11-19');
  assert.equal(reset.tab, 'monitoring'); assert.equal(reset.platform, ''); assert.equal(reset.page, 1); assert.equal(reset.rating, ''); assert.equal(reset.response, '');
});
test('delivery feedback distinguishes an empty audience, partial preparation and actual queued notifications', () => {
  assert.match(delivery.updateDeliveryMessage({ state: 'prepared', queued: 0 }), /Aucune nouvelle notification/);
  assert.match(delivery.updateDeliveryMessage({ state: 'retry_pending', queued: 2 }), /pas terminée/);
  assert.match(delivery.updateDeliveryMessage({ state: 'prepared', queued: 2 }), /ne prouve pas/);
  assert.match(delivery.updateDeliveryMessage({ state: 'disabled', queued: 0 }), /désactivées/);
});
test('mobile navigation is grouped once, respects server permissions and supports multiword search', () => {
  const nav = load('app/components/admin/navigation.ts', { 'lucide-react': {} });
  const groups = nav.withStoreNavigation(nav.navGroups, ['store.analytics.read']);
  const apps = groups.filter(g => g.label === 'Applications mobiles');
  assert.equal(apps.length, 1);
  assert.deepEqual(apps[0].items.map(i => i.href), ['/app-updates', '/stores']);
  assert.equal(nav.withStoreNavigation(nav.navGroups, []).flatMap(g => g.items).some(i => i.href === '/stores'), false);
  assert.equal(nav.adminLocation('/users/123').label, 'Utilisateurs');
  assert.equal(nav.adminLocation('/stores').label, 'Stores & Distribution');
  const kyc = nav.navGroups.flatMap(g => g.items).find(i => i.href === '/kyc');
  assert.equal(nav.matchesAdminPage('documents identité', kyc, 'Utilisateurs'), true);
});
