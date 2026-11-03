// DESIGN.md §6.3: the header set, content types by extension, when br is accepted, and how a Range header
// is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptsBrotli, ALWAYS, baseHeaders, CONTENT_TYPES, contentType, isText, OCTET, parseRange } from '../../server/headers.mjs';
import { ALWAYS_HEADERS } from './helpers.mjs';

test('the header set every response gets, and never a CSP', () => {
  assert.deepEqual({ ...ALWAYS }, ALWAYS_HEADERS);
  const h = baseHeaders('text/html; charset=utf-8');
  assert.equal(h['content-type'], 'text/html; charset=utf-8');
  for (const k of Object.keys(h)) assert.ok(!k.startsWith('content-security-policy'), k);
});

test('a content type for each extension §6.3 names, and octet-stream for anything else', () => {
  const named = ['html', 'js', 'mjs', 'wasm', 'json', 'css', 'png', 'jpg', 'webp', 'ktx2', 'glb', 'gltf', 'bin', 'm4a', 'mp3', 'ogg', 'wav', 'svg', 'txt'];
  assert.deepEqual(Object.keys(CONTENT_TYPES).sort(), named.slice().sort());
  assert.equal(contentType('a/b/game.wasm'), 'application/wasm');
  assert.equal(contentType('INDEX.HTML'), 'text/html; charset=utf-8');
  assert.equal(contentType('x.mjs'), 'text/javascript; charset=utf-8');
  assert.equal(contentType('x.glb'), 'model/gltf-binary');
  assert.equal(contentType('x.ktx2'), 'image/ktx2');
  for (const odd of ['x.unknown', 'noext', 'x.html.bak', '.htaccess', 'x.jpeg']) assert.equal(contentType(odd), OCTET, odd);
  assert.equal(isText('a.json'), true);
  assert.equal(isText('a.gltf'), true);
  assert.equal(isText('a.wasm'), false);
  assert.equal(isText('a.png'), false);
});

test('br is accepted only when the request says so', () => {
  const yes = ['br', 'gzip, deflate, br', 'gzip, deflate, br, zstd', 'BR', 'br;q=0.5', '*', 'gzip, *;q=0.1', ' br ; q=1 '];
  const no = [undefined, null, '', 'gzip', 'gzip, deflate', 'br;q=0', 'br;q=0.0', '*;q=0', 'br;q=0, *', 'identity', 'bro', 'xbr'];
  for (const h of yes) assert.equal(acceptsBrotli(h), true, String(h));
  for (const h of no) assert.equal(acceptsBrotli(h), false, String(h));
});

test('Range: one range, a suffix, an open end, the unsatisfiable and the ignored', () => {
  assert.deepEqual(parseRange('bytes=0-9', 100), { start: 0, end: 9 });
  assert.deepEqual(parseRange('bytes=90-', 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange('bytes=-1000', 100), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=95-1000', 100), { start: 95, end: 99 });
  assert.deepEqual(parseRange('bytes = 5 - 6', 100), { start: 5, end: 6 });
  assert.deepEqual(parseRange('bytes=100-', 100), { unsatisfiable: true });
  assert.deepEqual(parseRange('bytes=-0', 100), { unsatisfiable: true });
  assert.deepEqual(parseRange('bytes=0-', 0), { unsatisfiable: true });
  for (const h of [undefined, null, '', 'bytes=', 'bytes=-', 'items=0-9', 'bytes=a-b', 'bytes=9-0', 'bytes=0-1,5-6', '0-9']) {
    assert.equal(parseRange(h, 100), null, String(h));
  }
});
