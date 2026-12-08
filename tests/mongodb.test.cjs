const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function fixture(t, connect) {
  const previous = { cache: global.mongooseCache, uri: process.env.MONGODB_URI };
  delete global.mongooseCache;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/isolated-test';
  t.after(() => {
    if (previous.cache === undefined) delete global.mongooseCache;
    else global.mongooseCache = previous.cache;
    if (previous.uri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previous.uri;
  });
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/mongodb.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(name => {
    assert.equal(name, 'mongoose');
    return { connect };
  }, module, module.exports);
  return module.exports.connectToDatabase;
}

test('a failed initial Mongo connection can be retried without restarting admin', async t => {
  let attempts = 0;
  const connection = { connected: true };
  const connect = fixture(t, async () => {
    if (++attempts === 1) throw Error('synthetic outage');
    return connection;
  });
  await assert.rejects(connect(), /synthetic outage/);
  assert.equal(await connect(), connection);
  assert.equal(await connect(), connection);
  assert.equal(attempts, 2);
});

test('concurrent requests share one in-flight connection and bound server selection', async t => {
  let resolve, attempts = 0, options;
  const connection = { connected: true };
  const connect = fixture(t, (_, config) => {
    attempts++; options = config;
    return new Promise(done => { resolve = done; });
  });
  const first = connect(), second = connect();
  assert.equal(attempts, 1);
  resolve(connection);
  assert.deepEqual(await Promise.all([first, second]), [connection, connection]);
  assert.equal(options.serverSelectionTimeoutMS, 5000);
  assert.equal(options.bufferCommands, false);
});
