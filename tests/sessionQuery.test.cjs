const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
const code = ts.transpileModule(readFileSync(require('node:path').join(__dirname, '../lib/features/api/sessionQuery.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const loaded = {};
new Function('exports', code)(loaded);
const tick = () => new Promise(resolve => setImmediate(resolve));
function setup(refresh) {
  let token = 'old', session = 'session', cleared = 0;
  const calls = [];
  const store = { sessionId: () => session, refreshToken: () => token, rotate: tokens => { token = tokens.refreshToken; }, clear: () => { token = undefined; session = undefined; cleared++; } };
  const query = loaded.withSessionRefresh(async args => {
    if (args.url === '/auth/refresh') { calls.push(args.body); return refresh(args); }
    return token === 'old' ? { error: { status: 401, data: {} } } : { data: 'ok' };
  }, store);
  return { run: () => query('/users/me', {}, {}), calls, token: () => token, cleared: () => cleared, login: () => { session = 'new-session'; token = 'new-login'; } };
}
test('parallel 401s share one rotation and retry each request', async () => {
  let finish;
  const h = setup(() => new Promise(resolve => { finish = resolve; }));
  const results = Array.from({ length: 10 }, () => h.run());
  while (!finish) await tick();
  assert.equal(h.calls.length, 1);
  finish({ data: { accessToken: 'access-new', refreshToken: 'rotated' } });
  for (const result of await Promise.all(results)) assert.equal(result.data, 'ok');
  assert.equal(h.cleared(), 0);
});
test('temporary errors preserve tokens and retry with the same receipt', async () => {
  const h = setup(async () => ({ error: { status: 503, data: {} } }));
  assert.equal((await h.run()).error.status, 503);
  assert.equal((await h.run()).error.status, 503);
  assert.equal(h.token(), 'old');
  assert.equal(h.cleared(), 0);
  assert.equal(h.calls[0].requestId, h.calls[1].requestId);
  assert.match(h.calls[0].requestId, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
});
for (const status of [401, 403]) test(`confirmed rejection ${status} clears once`, async () => {
  const h = setup(async () => ({ error: { status, data: {} } }));
  await Promise.all([h.run(), h.run()]);
  assert.equal(h.cleared(), 1);
});
test('a late rotation cannot replace or clear a newer login', async () => {
  for (const reply of [{ data: { accessToken: 'stale', refreshToken: 'stale' } }, { error: { status: 401, data: {} } }]) {
    let finish;
    const h = setup(() => new Promise(resolve => { finish = resolve; }));
    const request = h.run();
    while (!finish) await tick();
    h.login(); finish(reply);
    assert.equal((await request).error.status, 'CUSTOM_ERROR');
    assert.equal(h.token(), 'new-login');
    assert.equal(h.cleared(), 0);
  }
});
test('malformed and network responses are not treated as session revocations', async () => {
  for (const reply of [{ data: {} }, { error: { status: 'FETCH_ERROR', error: 'offline' } }, { error: { status: 'TIMEOUT_ERROR', error: 'timeout' } }]) {
    const h = setup(async () => reply);
    assert.ok((await h.run()).error);
    assert.equal(h.token(), 'old');
    assert.equal(h.cleared(), 0);
  }
});
test('an unexpected transport exception stays recoverable without exposing its message', async () => {
  const h = setup(async () => { throw new Error('synthetic internal detail'); });
  const result = await h.run();
  assert.equal(result.error.status, 'CUSTOM_ERROR');
  assert.equal(result.error.error.includes('synthetic'), false);
  assert.equal(h.token(), 'old');
  assert.equal(h.cleared(), 0);
});
test('exports still refresh when their binary response handler rejected a 401 body', async () => {
  let token = 'old', rotations = 0;
  const query = loaded.withSessionRefresh(async args => {
    if (args.url === '/auth/refresh') { rotations++; return { data: { accessToken: 'new', refreshToken: 'rotated' } }; }
    return token === 'old' ? { error: { status: 'PARSING_ERROR', originalStatus: 401, data: '', error: 'export error' } } : { data: 'export' };
  }, { sessionId: () => 'same', refreshToken: () => token, rotate: data => { token = data.refreshToken; }, clear: () => assert.fail('must not clear') });
  assert.equal((await query('/export', {}, {})).data, 'export');
  assert.equal(rotations, 1);
});
