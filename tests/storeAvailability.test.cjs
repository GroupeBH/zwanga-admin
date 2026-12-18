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
const availability = load('lib/features/stores/storeAvailability.ts', { './storeWorkspace': workspace });
test('a configured source is not automatically verified and partial scopes remain explicit', () => {
  assert.equal(availability.SOURCE_STATE_LABEL.unchecked, 'Accès non vérifié');
  assert.equal(availability.integrationAccessState({ state: 'error', capabilities: { reviews: { available: true }, analytics: { available: false } } }), 'partial');
  assert.equal(availability.integrationAccessState({ state: 'disabled', capabilities: { reviews: { available: true } } }), 'disabled');
  assert.equal(availability.sourceHealth([{ state: 'unchecked' }]).tone, 'neutral');
  assert.equal(availability.sourceHealth([{ state: 'ready' }, { state: 'unavailable' }]).label, 'Accès partiels');
  assert.equal(availability.sourceHealth([{ state: 'ready' }]).tone, 'good');
});
test('import evidence distinguishes never imported, processing, empty result and denied source', () => {
  assert.match(availability.sourceImportMessage({ lastJob: null }), /Aucun import/);
  assert.match(availability.sourceImportMessage({ lastJob: { state: 'running' } }), /en cours/);
  assert.match(availability.sourceImportMessage({ lastJob: { state: 'succeeded', processed: 0 } }), /sans donnée/);
  assert.match(availability.sourceImportMessage({ lastJob: { state: 'unavailable', errorCode: 'GOOGLE_WIF_TEMPORARY_AWS_CREDENTIALS_REQUIRED' } }), /AWS temporaire/);
});
test('imports respect prerequisites and do not duplicate active work or Apple report requests', () => {
  assert.equal(availability.canImportSource({ state: 'configuration_required', lastJob: null }), false);
  assert.equal(availability.canImportSource({ state: 'unchecked', lastJob: null }), true);
  assert.equal(availability.canImportSource({ state: 'ready', lastJob: { state: 'pending' } }), false);
  assert.equal(availability.canImportSource({ state: 'unavailable', reasonCode: 'APPLE_ANALYTICS_REQUEST_REQUIRED', lastJob: null }), false);
});
test('the diagnostic endpoint uses the shared authenticated API and source errors have actions', () => {
  let endpoints;
  load('lib/features/stores/storesApi.ts', { '../api/baseApi': { baseApi: { injectEndpoints: options => { endpoints = options.endpoints({ query: x => x, mutation: x => x }); return {}; } } } });
  assert.equal(endpoints.getStoreDiagnostics.query(), '/admin/stores/diagnostics');
  assert.match(workspace.storeIssueMessage('GOOGLE_REPORTS_BUCKET_NOT_CONFIGURED'), /bucket/);
  assert.match(workspace.storeIssueMessage('APPLE_ANALYTICS_REQUEST_REQUIRED'), /Imports/);
});
test('an old successful import is flagged as stale instead of looking up to date', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const old = { state: 'ready', reasonCode: null, lastJob: { state: 'succeeded', processed: 4, createdAt: '2026-11-05T14:01:11Z', completedAt: '2026-11-05T14:02:31Z' } };
  const fresh = { state: 'ready', reasonCode: null, lastJob: { state: 'succeeded', processed: 4, createdAt: '2026-11-26T10:00:00Z', completedAt: '2026-11-26T10:01:00Z' } };
  assert.ok(availability.sourceStaleFor(old, now) > 36 * 3600000);
  assert.equal(availability.sourceStaleFor(fresh, now), null);
  assert.match(availability.sourceImportMessage(old, now), /il y a 21 jours.*plus à jour/);
  assert.equal(availability.sourceNeedsAction(old, now), true);
  assert.equal(availability.sourceNeedsAction(fresh, now), false);
  assert.deepEqual(availability.sourceBadge(old, now), { label: 'Pas à jour', tone: 'warning' });
  assert.deepEqual(availability.sourceBadge(fresh, now), { label: 'À jour', tone: 'good' });
  assert.equal(availability.lastSuccessfulImport([old, fresh, { lastJob: { state: 'failed', createdAt: '2026-11-26T11:00:00Z' } }]), '2026-11-26T10:01:00Z');
  assert.equal(availability.lastSuccessfulImport([{ lastJob: null }]), null);
});
test('an import never picked up by the server is reported as blocked', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const stuck = { state: 'ready', lastJob: { state: 'pending', createdAt: '2026-11-26T10:00:00Z' } };
  const queued = { state: 'ready', lastJob: { state: 'pending', createdAt: '2026-11-26T11:58:00Z' } };
  assert.match(availability.sourceImportMessage(stuck, now), /jamais traité.*équipe technique/);
  assert.match(availability.sourceImportMessage(queued, now), /en attente/);
  assert.equal(availability.sourceBadge(stuck, now).label, 'Import bloqué');
  assert.equal(availability.sourceNeedsAction(queued, now), false);
  assert.equal(availability.sourceBadge(queued, now).label, 'En attente');
  assert.equal(availability.sourceBadge({ state: 'ready', lastJob: { state: 'running' } }, now).label, 'En cours');
  assert.equal(availability.sourceBadge({ state: 'ready', lastJob: { state: 'succeeded', processed: 0 } }, now).tone, 'neutral');
  assert.equal(availability.durationLabel(3600000), '1 heure');
  assert.equal(availability.durationLabel(30 * 3600000), '30 heures');
});
test('reports not yet published and unknown codes stay readable', () => {
  const now = Date.parse('2026-11-26T12:00:00Z');
  const reports = { state: 'ready', reasonCode: null, lastJob: { state: 'unavailable', errorCode: 'REPORTS_NOT_YET_AVAILABLE', createdAt: '2026-11-05T14:01:11Z' } };
  assert.equal(availability.sourceBadge(reports, now).label, 'Pas encore de données');
  assert.match(availability.sourceImportMessage(reports, now), /relancez l’import/);
  assert.match(workspace.storeIssueMessage('SYNC_DEADLINE_EXCEEDED'), /période plus courte/);
  assert.match(workspace.storeIssueMessage('STORE_DATA_STALE_OR_MISSING'), /36 heures/);
  assert.match(workspace.storeIssueMessage('SOMETHING_NEW'), /^Erreur technique \(SOMETHING_NEW\)/);
  assert.equal(workspace.storeIssueMessage(null), '—');
});
