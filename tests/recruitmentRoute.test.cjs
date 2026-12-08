const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const root = path.resolve(__dirname, '..');

function fixture(t, { authorized = true, entries = [] } = {}) {
  const calls = { connect: 0, deleted: [], created: [] };
  const cache = new Map();
  const mocks = {
    '@/lib/mongodb': { connectToDatabase: async () => { calls.connect++; } },
    '@/lib/utils/requireAdmin': { requireAdmin: async () => authorized },
    '@/models/RecrutementAgent': { __esModule: true, default: {
      find: () => ({ sort: () => ({ lean: async () => entries }) }),
      create: async data => { calls.created.push(data); return { _id: 'a'.repeat(24) }; },
      findByIdAndDelete: async id => { calls.deleted.push(id); return { _id: id }; },
    } },
  };
  function load(file) {
    const filename = path.resolve(root, file);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const localRequire = createRequire(filename);
    new Function('require', 'module', 'exports', code)(name => {
      if (Object.hasOwn(mocks, name)) return mocks[name];
      if (name.startsWith('@/')) return load(name.slice(2) + '.ts');
      return localRequire(name);
    }, module, module.exports);
    return module.exports;
  }
  global.recrutementRateLimit = new Map();
  const oldError = console.error;
  console.error = () => {}; // Malformed synthetic payloads must not dump internals.
  t.after(() => { console.error = oldError; delete global.recrutementRateLimit; });
  return { route: load('app/api/recrutement-terrain/route.ts'), calls };
}
const request = (query = '', init = {}) => new NextRequest('http://localhost:3000/api/recrutement-terrain'+query, init);

test('unauthenticated recruitment reads and deletes never reach the database', async t => {
  const f = fixture(t, { authorized: false });
  assert.equal((await f.route.GET(request())).status, 401);
  assert.equal((await f.route.DELETE(request('?id='+'a'.repeat(24), { method: 'DELETE' }))).status, 401);
  assert.equal(f.calls.connect, 0);
});
test('CSV treats candidate-supplied spreadsheet formulas as text', async t => {
  const formulas = ['=1+1', '+1+1', '-1+1', '@SUM(1)', ' \t=1+1', '"quoted",value\rnext'];
  const f = fixture(t, { entries: formulas.map(nomComplet => ({ contact: { nomComplet } })) });
  const response = await f.route.GET(request('?format=csv'));
  assert.equal(response.status, 200);
  const csv = await response.text();
  for (const formula of formulas.slice(0,5)) assert.ok(csv.includes("'"+formula), formula);
  assert.ok(csv.includes('""quoted"",value\rnext'), 'quotes and CR escaped');
});
test('XLS keeps candidate values as escaped strings, not formulas or markup', async t => {
  const f = fixture(t, { entries: [{ contact: { nomComplet: '=1+1 <tag>' } }] });
  const response = await f.route.GET(request('?format=xls'));
  assert.match(await response.text(), /ss:Type="String">=1\+1 &lt;tag&gt;/);
});
test('malformed recruitment JSON is a client error without any database access', async t => {
  const f = fixture(t);
  assert.equal((await f.route.POST(request('', {method:'POST', body:'{'}))).status,400);
  assert.equal(f.calls.connect,0);
});
test('oversized recruitment body is rejected before JSON decoding and database access', async t => {
  const f = fixture(t);
  assert.equal((await f.route.POST(request('', {method:'POST', body:' '.repeat(17000)}))).status,413);
  assert.equal(f.calls.connect,0);
});
test('invalid recruitment deletion identifier is rejected before touching the database', async t => {
  const f = fixture(t);
  assert.equal((await f.route.DELETE(request('?id=not-an-object-id',{method:'DELETE'}))).status,400);
  assert.equal(f.calls.connect,0);
});
test('cookie-authenticated deletion refuses a foreign origin', async t => {
  const f = fixture(t);
  assert.equal((await f.route.DELETE(request('?id='+'a'.repeat(24),{method:'DELETE',headers:{Origin:'https://other.invalid'}}))).status,403);
  assert.equal(f.calls.connect,0);
});
test('same-origin confirmed admin can still delete a valid candidature', async t => {
  const f = fixture(t);
  assert.equal((await f.route.DELETE(request('?id='+'a'.repeat(24),{method:'DELETE',headers:{Origin:'http://localhost:3000'}}))).status,200);
  assert.deepEqual(f.calls.deleted,['a'.repeat(24)]);
});

test('a valid same-origin public candidature is still accepted and sanitized', async t => {
  const f = fixture(t);
  const payload = {
    contact: { nomComplet: ' Candidat fictif ', age: 25, telephone: '+243000000000', sexe: 'homme' },
    usage: { appareil: 'android', dejaTelecharge: 'oui', profilUtilisateur: 'passager' },
    retours: { comprehensionProjet: 'Test local isole' },
    zonesDeploiement: ['kinkole', 'kinkole'],
  };
  const response = await f.route.POST(request('', { method: 'POST',
    headers: { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }));
  assert.equal(response.status, 201);
  assert.equal(f.calls.created.length, 1);
  assert.equal(f.calls.created[0].contact.nomComplet, 'Candidat fictif');
  assert.deepEqual(f.calls.created[0].zonesDeploiement, ['kinkole']);
});

test('cross-site public submissions cannot reach database validation', async t => {
  const f = fixture(t);
  assert.equal((await f.route.POST(request('', {method:'POST', headers:{'Sec-Fetch-Site':'cross-site'}, body:'{}'}))).status,403);
  assert.equal(f.calls.connect,0);
});
