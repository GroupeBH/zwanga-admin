const test = require('node:test');
const assert = require('node:assert/strict');
const semver = require('next/dist/compiled/semver');
test('production image stack and cookie library include the audited fixes', () => {
  const lock = require('../package-lock.json').packages;
  for (const [name, min] of [['next', '16.4.6'], ['sharp', '0.35.5'], ['js-cookie', '3.0.6'], ['zod', '4.6.6']]) {
    assert.ok(semver.gte(lock[`node_modules/${name}`].version, min), name);
  }
  assert.equal(typeof require('sharp'), 'function');
});
test('image optimization cannot fetch arbitrary tenants on Amazon S3', async () => {
  const { default: config } = await import('../next.config.mjs');
  for (const pattern of config.images.remotePatterns) {
    assert.equal(pattern.protocol, 'https');
    assert.equal(pattern.hostname.includes('*'), false);
    assert.ok(pattern.hostname.includes('medias-zwanga') || pattern.pathname.startsWith('/medias-zwanga/'));
  }
  const globalEntry = (await config.headers()).find(entry => entry.source === '/:path*');
  assert.ok(globalEntry, 'the global protection rule must exist');
  const headers = globalEntry.headers;
  assert.ok(headers.some(h => h.key === 'Content-Security-Policy' && h.value.includes("frame-ancestors 'none'")));
  assert.ok(headers.some(h => h.key === 'X-Content-Type-Options' && h.value === 'nosniff'));
});
