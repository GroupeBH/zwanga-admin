const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const output = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/server/recruitmentRateLimit.ts'), 'utf8'), {
 compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const api = {}; new Function('require','exports', output)(require, api);
const {createRecruitmentLimiter, recruitmentIp, RECRUITMENT_RATE_LIMIT: limits} = api;

test('20 requests per minute, strict boundary, and expired keys reclaimed', () => {
 let now = 0; const store = new Map(), limited = createRecruitmentLimiter(store, () => now);
 for (let i = 0; i < 20; i++) assert.equal(limited('a'), false);
 assert.equal(limited('a'), true); now = 59999; assert.equal(limited('a'), true);
 now = 60000; assert.equal(limited('a'), false, 'own quota resets exactly at the window boundary');
 now = 120000; assert.equal(limited('b'), false); assert.equal(store.has('a'), false);
});
test('IP cardinality is capped without evicting active quotas; expiry restores admission', () => {
 let now = 0; const store = new Map(), limited = createRecruitmentLimiter(store, () => now);
 for (let i=0; i<limits.maxKeys; i++) assert.equal(limited('ip-'+i), false);
 for (let i=0; i<1000; i++) assert.equal(limited('extra-'+i), true);
 assert.equal(store.size, limits.maxKeys);
 for (let i=1; i<20; i++) assert.equal(limited('ip-0'), false);
 assert.equal(limited('ip-0'), true);
 now = 60000; assert.equal(limited('extra'), false); assert.equal(store.size, 1);
});
test('malformed and oversized IP headers cannot create arbitrary unbounded keys', () => {
 assert.equal(recruitmentIp(' 192.0.2.1, 10.0.0.1', null), '192.0.2.1');
 assert.equal(recruitmentIp(null, '2001:db8::1'), '2001:db8::1');
 for (const value of ['not-an-ip', 'x'.repeat(100000), '192.0.2.1:443', '']) assert.equal(recruitmentIp(value, null), 'unknown');
});
