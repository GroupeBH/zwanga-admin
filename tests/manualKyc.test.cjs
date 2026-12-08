const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.join(__dirname, '..');
function load(file, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'exports', 'module', code)((name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.endsWith('.css')) return { __esModule: true, default: new Proxy({}, { get: (_, key) => key }) };
    if (name === 'react/jsx-runtime') return require(name);
    throw new Error('Unexpected dependency: ' + name);
  }, module.exports, module);
  return module.exports;
}
test('manual API sends multipart to the backend, preserves auth wrapper and does not discard edits on error', () => {
  let endpoints;
  load('lib/features/kyc/manualKycApi.ts', { '../api/baseApi': { baseApi: { injectEndpoints: ({ endpoints: factory }) => {
    endpoints = factory({ query: (options) => options, mutation: (options) => options }); return {};
  } } } });
  const body = new FormData(); body.set('payload', '{}');
  assert.deepEqual(endpoints.saveManualKyc.query({ userId: 'u', body }), {
    url: '/admin/users/u/manual-kyc', method: 'POST', body, timeout: 120000,
  });
  assert.deepEqual(endpoints.saveManualKyc.invalidatesTags(null, { status: 409 }, { userId: 'u' }), []);
  assert.equal(endpoints.getManualKyc.keepUnusedDataFor, 0);
  assert.equal(endpoints.downloadManualKycFile.query({ kycId: 'k', archiveId: 'a', index: 0 }).url, '/admin/kyc/k/evidence/a/files/0');
});
function form(kycId) {
  const hooks = {
    useGetManualKycQuery: () => ({ data: { kycId, archiveId: null, revision: 0, fields: {}, note: '', files: [] }, refetch: async () => ({}) }),
    useGetManualKycSchemaQuery: () => ({ data: { groups: [{ id: 'identity', title: 'Identité', fields: [{ key: 'first_name', label: 'Prénom', type: 'text', maxLength: 1000 }] }] } }),
    useSaveManualKycMutation: () => [() => { throw new Error('No write during render'); }, { isLoading: false }],
    useDownloadManualKycFileMutation: () => [() => {}, { isLoading: false }],
  };
  const Component = load('app/(admin)/users/ManualKycForm.tsx', {
    'react': { ...React, useState: (initial) => React.useState(initial === false ? true : initial) },
    '@/lib/features/kyc/manualKycApi': hooks,
    '@/lib/utils/apiErrors': { getApiErrorMessage: (_, fallback) => fallback },
    '@/lib/utils/downloadBlob': { downloadBlob: () => {} },
    '@/app/components/ui/Feedback': { confirmAction: async () => false },
  }).default;
  return renderToStaticMarkup(React.createElement(Component, { userId: 'u' }));
}
test('offers manual creation without implying automatic verification', () => {
  const html = form(null);
  assert.match(html, /Créer un dossier KYC manuel/);
  assert.match(html, /Enregistrer sans changer la validation/);
  assert.match(html, /ne prouvent pas un contrôle automatique réussi/);
  assert.match(html, /Prénom/);
  assert.equal((html.match(/type="file"/g) ?? []).length, 4);
  assert.ok(!html.includes('type="checkbox"'));
});
test('offers supplementation of existing dossiers and exposes no public document URL', () => {
  const html = form('kyc');
  assert.match(html, /Compléter le dossier/);
  assert.ok(!html.includes('s3.amazonaws.com'));
  assert.ok(!html.includes('verification.didit.me'));
  assert.match(html, /Source et compte rendu/);
});
test('both admin entry points include the manual form without replacing existing decisions', () => {
  for (const name of ['app/(admin)/users/UserKycDecision.tsx', 'app/(admin)/kyc/page.tsx']) {
    const source = fs.readFileSync(path.join(root, name), 'utf8');
    assert.match(source, /<ManualKycForm/);
    assert.match(source, /useVerifyKycMutation/);
  }
});
