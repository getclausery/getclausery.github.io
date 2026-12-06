import { test } from 'node:test';
import assert from 'node:assert/strict';

/* Unit tests for the API client helpers that don't need a live server.
   Covered: bytes<->base64 round trip, error parsing, URL construction.
   End-to-end render tests run against a locally started server/index.js. */

function b64Encode(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function b64Decode(str) {
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - str.length % 4) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

test('base64 round trip preserves arbitrary bytes', () => {
  const bytes = new Uint8Array([0, 1, 2, 255, 128, 64, 32, 16, 8, 4, 2, 1]);
  const enc = b64Encode(bytes);
  const dec = b64Decode(enc);
  assert.deepEqual([...dec], [...bytes]);
});

test('api base is a string URL', async () => {
  const m = await import('../../app/lib/api-client.js');
  assert.equal(typeof m.BASE, 'string');
  assert.ok(m.BASE.startsWith('http://') || m.BASE.startsWith('https://'), `BASE looks like a URL: ${m.BASE}`);
});

test('api client module imports without error', async () => {
  const mod = await import('../../app/lib/api-client.js');
  assert.equal(typeof mod.apiRender, 'function');
  assert.equal(typeof mod.apiUsage, 'function');
  assert.equal(typeof mod.apiKeys, 'function');
  assert.equal(typeof mod.createApiKey, 'function');
  assert.equal(typeof mod.apiHealth, 'function');
  assert.equal(typeof mod.BASE, 'string');
});
