const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const output = {};
const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/features/users/usersApi.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('require', 'exports', code)(name => {
  if (name === '../api/baseApi') return { baseApi: { injectEndpoints: config => config.endpoints({ query: x => x, mutation: x => x }) } };
  if (name === '@/lib/utils/toList') return { listProvidesTags() {}, unwrapList() {} };
  throw Error('Unexpected dependency: ' + name);
}, output);
const api = output.usersApi;
const filters = { role: 'driver', vehicleType: 'car', status: 'active', search: 'Jean', registeredFrom: '2026-11-01', registeredTo: '2026-11-24', sortBy: 'name', sortOrder: 'ASC' };

test('pagination affects only the user list; the full export retains every active filter and global sort', () => {
  const list = api.getUsers.query({ ...filters, page: 3, limit: 37 });
  const exported = api.exportUsersXls.query({ ...filters, page: 3, limit: 37 });
  assert.deepEqual(list.params, { page: 3, limit: 37, ...filters });
  assert.equal(exported.url, '/admin/users/export');
  assert.deepEqual(exported.params, filters);
  assert.equal(Object.hasOwn(exported.params, 'page'), false);
  assert.equal(Object.hasOwn(exported.params, 'limit'), false);
  assert.equal(exported.timeout, 120_000);
});

test('changing status, order or page size never reuses another filtered page from the cache', () => {
  const args = { ...filters, page: 2, limit: 10 };
  const key = queryArgs => api.getUsers.serializeQueryArgs({ queryArgs });
  for (const change of [{ status: 'suspended' }, { sortOrder: 'DESC' }, { sortBy: 'lastLoginAt' }, { limit: 37 }, { page: 1 }]) {
    const next = { ...args, ...change };
    assert.notEqual(key(args), key(next));
    assert.equal(api.getUsers.forceRefetch({ currentArg: next, previousArg: args }), true);
  }
  assert.equal(api.getUsers.forceRefetch({ currentArg: args, previousArg: { ...args } }), false);
});

test('the downloaded spreadsheet is kept complete and an API error is not saved as an XLS file', async () => {
  const request = api.exportUsersXls.query(filters);
  const workbook = '<Workbook><Row>user-on-first-page</Row><Row>user-outside-current-page</Row></Workbook>';
  const blob = await request.responseHandler(new Response(workbook, { status: 200, headers: { 'content-type': 'application/vnd.ms-excel' } }));
  assert.equal(await blob.text(), workbook);
  await assert.rejects(request.responseHandler(new Response(JSON.stringify({ message: 'Export temporairement indisponible' }), { status: 503 })), /Export temporairement indisponible/);
});
