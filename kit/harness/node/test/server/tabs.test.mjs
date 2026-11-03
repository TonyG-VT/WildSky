// The three other tabs (DESIGN.md §6.2): generated the same way every time and committed, self-contained,
// and served from https://127.0.0.1:<port>, a different site from every build.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { defaults } from '../../lib/paths.mjs';
import { checkTabs, generateTabs, GENERATORS } from '../../server/gen-tabs.mjs';
import { startTabsServer, TAB_PAGES } from '../../server/tabs-server.mjs';
import { ALWAYS_HEADERS, ensureCerts, h2request, PORT, readNdjson, scratch } from './helpers.mjs';

let tmp;
let tabs;
before(async () => {
  tmp = scratch('tabs');
  await ensureCerts();
  tabs = await startTabsServer({ port: PORT.tabs, log: join(tmp.dir, 'tabs.ndjson') });
});
after(async () => {
  await tabs?.close();
  tmp.remove();
});

test('the committed pages are what gen-tabs makes, and it makes the same bytes every time', () => {
  assert.deepEqual(checkTabs(defaults().pages), []);
  generateTabs(join(tmp.dir, 'a'));
  generateTabs(join(tmp.dir, 'b'));
  for (const name of TAB_PAGES) assert.deepEqual(readFileSync(join(tmp.dir, 'a', name)), readFileSync(join(tmp.dir, 'b', name)), name);
  assert.deepEqual(Object.keys(GENERATORS).sort(), [...TAB_PAGES].sort());
});

test('each page allows no source but its own inline style and script', () => {
  for (const name of TAB_PAGES) {
    const html = readFileSync(join(defaults().pages, name), 'utf8');
    const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
    assert.ok(csp, name);
    assert.match(csp, /^default-src 'none'; style-src 'sha256-[A-Za-z0-9+/=]+'/, name);
    assert.doesNotMatch(html, /\b(src|href)\s*=\s*["']?(https?:|\/\/)/i, `${name} names no other source`);
  }
});

test('served over HTTP/2 from 127.0.0.1, with the same headers as the builds', async () => {
  assert.equal(tabs.origin, `https://127.0.0.1:${PORT.tabs}`);
  assert.deepEqual(tabs.urls, TAB_PAGES.map((n) => `https://127.0.0.1:${PORT.tabs}/${n}`));
  for (const name of TAB_PAGES) {
    const r = await h2request(tabs.origin, `/${name}`, { headers: { 'accept-encoding': 'br' } });
    assert.equal(r.alpn, 'h2');
    assert.equal(r.status, 200, name);
    for (const [k, v] of Object.entries(ALWAYS_HEADERS)) assert.equal(r.headers[k], v, `${name} ${k}`);
    assert.equal(r.headers['content-type'], 'text/html; charset=utf-8');
    assert.equal(r.headers['content-encoding'], 'br');
    assert.deepEqual(brotliDecompressSync(r.body), readFileSync(join(defaults().pages, name)));
  }
  const log = readNdjson(join(tmp.dir, 'tabs.ndjson'));
  assert.ok(log.filter((l) => l.path).every((l) => l.proto === 'h2'));
});

test('nothing else: 404, 405 and 403 for a service worker', async () => {
  assert.equal((await h2request(tabs.origin, '/')).status, 404);
  assert.equal((await h2request(tabs.origin, '/m1-kit/probe.js')).status, 404);
  assert.equal((await h2request(tabs.origin, '/article.html', { method: 'POST', body: 'x' })).status, 405);
  assert.equal((await h2request(tabs.origin, '/article.html', { headers: { 'service-worker': 'script' } })).status, 403);
});
