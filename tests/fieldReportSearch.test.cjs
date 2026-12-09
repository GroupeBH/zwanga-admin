const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function load(file, resolve) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function('require', 'exports', code)(resolve, exports); return exports;
}
const endpoints = load('lib/features/partners/fieldAgentsApi.ts', () => ({ baseApi: {
  injectEndpoints: c => c.endpoints({ query: v => v, mutation: v => v }),
} })).fieldAgentsApi;
const flatten = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(flatten) : [node, ...flatten(node.props?.children)];
test('sends all filters and pagination to the server instead of searching a limited local list', () => {
  const query = endpoints.getAdminFieldReports.query({ organizationId: 'team', search: '  Grace Mbala  ', createdFrom: '2026-12-01', createdTo: '2026-12-09', filter: 'modified', page: 3, limit: 25 });
  assert.equal(query.url, '/partners/admin/organizations/team/field/reports');
  assert.deepEqual(query.params, { search: 'Grace Mbala', createdFrom: '2026-12-01', createdTo: '2026-12-09', filter: 'modified', page: 3, limit: 25 });
});
test('PDF download is scoped to team/report and rejects HTML or error responses', async () => {
  const query = endpoints.downloadFieldReportPdf.query({ organizationId: 'team', reportId: 'report' });
  assert.equal(query.url, '/partners/admin/organizations/team/field/reports/report/pdf');
  const pdf = await query.responseHandler(new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf' } }));
  assert.equal(await pdf.text(), '%PDF-1.7');
  await assert.rejects(query.responseHandler(new Response('<html>login</html>', { headers: { 'Content-Type': 'text/html' } })), /PDF/);
  await assert.rejects(query.responseHandler(new Response(JSON.stringify({ message: 'Accès refusé' }), { status: 403 })), /Accès refusé/);
});
test('filter changes reset the page, invalid dates block queries and old query data is hidden', () => {
  const slots = [], calls = []; let cursor = 0;
  let response = { currentData: { items: [], total: 65 }, isFetching: false, refetch() {} };
  const component = load('app/(admin)/terrain-agents/ReportsPanel.tsx', name => {
    if (name === 'react') return { useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial; return [slots[i], v => { slots[i] = v; }]; } };
    if (name.endsWith('/fieldAgentsApi')) return { useGetAdminFieldReportsQuery: (args, options) => { calls.push({ args, options }); return response; } };
    if (name.endsWith('/Pagination')) return { Pagination: () => null };
    if (name.endsWith('/Skeleton')) return { Skeleton: () => null };
    if (name === './DownloadReport') return { default: () => null };
    if (name === './reportHistory' || name.endsWith('/apiErrors')) return {};
    if (name === 'lucide-react' || name.endsWith('.css')) return {};
    return require(name);
  }).default;
  const render = () => { cursor = 0; return flatten(component({ organizationId: 'team', members: [] })); };
  let tree = render();
  tree.find(n => typeof n.type === 'function' && n.props.noun === 'rapports').props.onChange(3);
  tree = render(); assert.equal(calls.at(-1).args.page, 3);
  tree.find(n => n.type === 'input' && n.props.type === 'search').props.onChange({ target: { value: 'Grace' } });
  tree = render(); tree.find(n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  tree = render(); assert.equal(calls.at(-1).args.search, 'Grace'); assert.equal(calls.at(-1).args.page, 1);
  const dates = tree.filter(n => n.type === 'input' && n.props.type === 'date');
  dates[0].props.onChange({ target: { value: '2026-12-09' } }); dates[1].props.onChange({ target: { value: '2026-12-08' } });
  tree = render(); assert.equal(calls.at(-1).options.skip, true); assert.ok(tree.some(n => n.props.role === 'alert'));
  dates[1].props.onChange({ target: { value: '2026-12-10' } });
  response = { data: { items: [{ id: 'stale' }], total: 1 }, currentData: undefined, isFetching: true, refetch() {} };
  tree = render(); assert.equal(tree.some(n => n.props?.report?.id === 'stale'), false);
});
test('PDF button downloads the selected report and reports errors, without business mutations', async () => {
  const downloads = [], notices = [], calls = [];
  const Component = load('app/(admin)/terrain-agents/DownloadReport.tsx', name => {
    if (name === 'react') return { useRef: value => ({ current: value }) };
    if (name.endsWith('/fieldAgentsApi')) return { useDownloadFieldReportPdfMutation: () => [args => { calls.push(args); return { unwrap: async () => new Blob(['%PDF-1.7']) }; }, { isLoading: false }] };
    if (name.endsWith('/downloadBlob')) return { downloadBlob: (blob, filename) => downloads.push({ blob, filename }) };
    if (name.endsWith('/Feedback')) return { notify: (...v) => notices.push(v) };
    if (name.endsWith('/apiErrors')) return { getApiErrorMessage: e => e.message };
    if (name.endsWith('.css')) return {};
    return require(name);
  }).default;
  const button = Component({ organizationId: 'team', reportId: 'report' });
  button.props.onClick(); button.props.onClick(); await new Promise(setImmediate);
  assert.deepEqual(calls, [{ organizationId: 'team', reportId: 'report' }]);
  assert.equal(downloads[0].filename, 'rapport-terrain-report.pdf'); assert.equal(notices.length, 0);
});
