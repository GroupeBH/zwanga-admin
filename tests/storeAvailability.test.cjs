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
  assert.match(workspace.storeIssueMessage('APPLE_ANALYTICS_REQUEST_REQUIRED'), /Synchronisations/);
});
