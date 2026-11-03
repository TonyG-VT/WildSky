// The builder check's result (DESIGN.md §10.2): strings cut to 2 KB, lists to 200 items and the file to
// 1 MB, every cut named; values the page wrote made safe before they reach the result; and the parts of
// check.mjs that read the page's lines back (capped reads, the hook check, the event count, the requests).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_LIST, MAX_RESULT_BYTES, MAX_STRING_BYTES, refusedResult, resultText, safeValue, shapeResult, showValue, RESULT_FORMAT } from '../../../builder-check/results.mjs';
import { consoleErrors, countEvents, failedRequests, hookCheck, otherOrigins, readLines } from '../../../builder-check/check.mjs';
import { kitData, scratch } from './helpers.mjs';

let tmp;
let kit;
before(async () => {
  tmp = scratch('results');
  kit = await kitData();
});
after(() => tmp.remove());

const base = (checks) => ({ format: RESULT_FORMAT, id: 'r-1', check: 'c', team: 't', started: 's', ended: 'e', ok: false, refused: null, error: null, checks, screenshots: ['screenshot.png'], harness: 'h', kit: 'k' });

test('strings are cut to 2 KB and lists to 200 items, and each list cut is named', () => {
  const r = shapeResult(base({ console_errors: Array.from({ length: 450 }, (_, i) => ({ text: `${i} ${'x'.repeat(5000)}` })) }));
  assert.equal(r.checks.console_errors.length, MAX_LIST);
  for (const e of r.checks.console_errors) assert.ok(Buffer.byteLength(e.text) <= MAX_STRING_BYTES + 3, 'cut to 2 KB, plus the … mark');
  assert.deepEqual(r.cut, ['checks.console_errors: 200 of 450 kept']);
  assert.equal(shapeResult(base({ a: [1, 2] })).cut.length, 0);
});

test('a result over 1 MB has its lists cut shorter until it fits, and says so', () => {
  const big = () => Array.from({ length: 200 }, () => ({ text: 'y'.repeat(2000) }));
  const r = shapeResult(base({ console_errors: big(), failed_requests: big(), other_origins: big() }));
  const text = resultText(base({ console_errors: big(), failed_requests: big(), other_origins: big() }));
  assert.ok(Buffer.byteLength(text) <= MAX_RESULT_BYTES);
  assert.ok(r.checks.console_errors.length < 200);
  assert.ok(r.cut.some((c) => /^checks\.console_errors: \d+ of 200 kept$/.test(c)), JSON.stringify(r.cut));
  assert.equal(r.id, 'r-1');
});

test('a result that cannot fit even with one item a list keeps its id and says the checks were left out', () => {
  const wide = {};
  for (let i = 0; i < 2000; i++) wide[`k${i}`] = 'z'.repeat(1000);
  const r = shapeResult(base({ wide }));
  assert.equal(r.checks, null);
  assert.equal(r.ok, false);
  assert.match(r.error, /over 1000000 bytes/);
  assert.equal(r.id, 'r-1');
  assert.deepEqual(r.screenshots, ['screenshot.png']);
});

test('refusedResult carries the reasons, cut, and nothing else', () => {
  const r = refusedResult({ check: 'c1', id: 'x', team: 't', started: 's', reasons: ['a', 'b'.repeat(5000)], harness: 'h', kit: '0.12.0' });
  assert.equal(r.ok, false);
  assert.equal(r.checks, null);
  assert.deepEqual(r.screenshots, []);
  assert.equal(r.refused[0], 'a');
  assert.ok(Buffer.byteLength(r.refused[1]) <= MAX_STRING_BYTES + 3);
});

test('safeValue bounds what a page wrote: depth, keys, list length, strings and non-JSON values', () => {
  let deep = [];
  const top = deep;
  for (let i = 0; i < 50_000; i++) { const next = []; deep.push(next); deep = next; }
  assert.equal(JSON.stringify(safeValue(top)), '[[[[[["… (nested deeper than this result keeps)"]]]]]]');
  const wide = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`k${i}`, i]));
  const w = safeValue(wide);
  assert.equal(Object.keys(w).length, 101);
  assert.equal(w['…'], '400 more keys left out');
  const long = safeValue(Array.from({ length: 5000 }, () => 0));
  assert.equal(long.length, 1001);
  assert.equal(long[1000], '… and 4000 more');
  assert.deepEqual(safeValue({ n: NaN, i: Infinity, f: () => 1, u: undefined, s: 'x' }), { n: null, i: null, f: null, u: null, s: 'x' });
  const proto = safeValue(JSON.parse('{"__proto__":{"polluted":true}}'));
  assert.deepEqual(Object.keys(proto), ['__proto__']);
  assert.equal({}.polluted, undefined);
  assert.equal(showValue('a'.repeat(1000)).length <= 304, true);
  assert.equal(showValue(undefined), 'null');
});

test('readLines reads a stream file only up to its cap, from the start or the end, and drops the torn line', async () => {
  const dir = join(tmp.dir, 'run');
  mkdirSync(join(dir, 'probe'), { recursive: true });
  const lines = Array.from({ length: 1000 }, (_, i) => JSON.stringify({ i, pad: 'p'.repeat(90) }));
  writeFileSync(join(dir, 'probe', 'events.ndjson'), lines.join('\n') + '\nnot json\n');
  const all = await readLines(dir, 'events');
  assert.equal(all.lines.length, 1000);
  assert.equal(all.cut, false);
  const head = await readLines(dir, 'events', { max: 5000 });
  assert.equal(head.cut, true);
  assert.deepEqual(head.lines.map((l) => l.i), Array.from({ length: head.lines.length }, (_, i) => i));
  assert.ok(head.lines.length < 50);
  const tail = await readLines(dir, 'events', { max: 5000, fromEnd: true });
  assert.equal(tail.lines.at(-1).i, 999);
  assert.deepEqual(await readLines(dir, 'missing'), { lines: [], size: 0, cut: false });
});

test('the hook check reads the probe summary field by field and keeps only safe values', () => {
  const ok = hookCheck({ hook: { ok: true, version: kit.hook_version, missing: [], wrong_type: [], state: { missing: [], wrong_type: [] }, events: { missing: [], wrong_type: [] } } }, { ok: true }, null, kit);
  assert.deepEqual(ok, { ok: true, version: kit.hook_version, missing: [], wrong_type: [] });
  const bad = hookCheck({ hook: { ok: false, version: kit.hook_version, missing: ['pause'], state: { missing: ['state().frame'], wrong_type: [{ path: 'state().ready', expected: 'object', got: 'string' }], error: null, unparsed: ['x'] }, events: { missing: [], wrong_type: [], unknown_types: ['zz'] } } }, {}, null, kit);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.missing, ['pause', 'state().frame']);
  assert.equal(bad.wrong_type.length, 1);
  assert.deepEqual(bad.unknown_event_types, ['zz']);
  assert.deepEqual(bad.unchecked_fields, ['x']);
  const lied = hookCheck({ hook: { ok: true, version: '9.9.9' } }, {}, null, kit);
  assert.equal(lied.ok, false, 'a version other than the kit\'s never passes');
  const noEnd = hookCheck(null, null, null, kit);
  assert.match(noEnd.why, /no end line/);
  const version = hookCheck(null, { error: 'hook', summary: { error_detail: { why: 'version', got: { a: [[[[[[[[1]]]]]]]] } } } }, null, kit);
  assert.match(version.why, /^window\.__m1\.version is .*nested deeper.*, not the kit's /);
  const missing = hookCheck(null, { error: 'hook', summary: { error_detail: { why: 'missing', waited_ms: 120000 } } }, null, kit);
  assert.equal(missing.why, "window.__m1 didn't appear within 120000 ms");
  const hostile = hookCheck({ hook: { ok: true, version: kit.hook_version, missing: Array.from({ length: 100_000 }, () => 'm') } }, {}, null, kit);
  assert.ok(hostile.missing.length <= 1001);
});

test('the route events are counted by type, the commonest 200 by name and the rest summed', () => {
  const lines = [];
  for (let i = 0; i < 300; i++) for (let k = 0; k <= (i < 5 ? 3 : 0); k++) lines.push({ type: `t${i}` });
  lines.push({ type: 7 }, null, 'x', { type: 'long'.repeat(100) });
  const c = countEvents(lines);
  assert.equal(c.total, 300 + 5 * 3 + 1);
  assert.equal(Object.keys(c.by).length, 200);
  assert.equal(c.by.t0, 4);
  assert.deepEqual(c.other, { types: 101, events: 101 });
  assert.equal(countEvents([{ type: 'a' }]).other, null);
});

test('failed requests, console errors and other origins: the probe\'s posts are left out, the favicon is marked', () => {
  const origin = 'https://localhost:9450';
  const pr = {
    label: 'check',
    network: [
      { url: `${origin}/index.html`, method: 'GET', type: 'Document', status: 200, same_origin: true, path: '/index.html' },
      { url: `${origin}/m1-kit/api/post?run=x`, method: 'POST', type: 'Fetch', status: 409, harness: true, path: '/m1-kit/api/post' },
      { url: `${origin}/favicon.ico`, method: 'GET', type: 'Other', status: 404, same_origin: true, path: '/favicon.ico' },
      { url: `${origin}/missing.js`, method: 'GET', type: 'Script', status: 404, same_origin: true, path: '/missing.js' },
      { url: 'https://outside.invalid/x', method: 'GET', type: 'Fetch', status: null, failed: { error: 'net::ERR_TUNNEL_CONNECTION_FAILED' } },
      { url: 'data:text/plain,hi', method: 'GET', type: 'Fetch', status: 200 },
    ],
    websockets: [{ url: 'wss://outside.invalid/s' }],
    console: [
      { page: 'check', kind: 'console', text: 'Failed to load resource: the server responded with a status of 404 ()', at: `${origin}/favicon.ico:0` },
      { page: 'check', kind: 'console', text: 'boom', at: `${origin}/src/main.js:3` },
    ],
  };
  const failed = failedRequests([pr]);
  assert.deepEqual(failed.map((f) => [f.url.replace(origin, ''), !!f.browser_own]), [['/favicon.ico', true], ['/missing.js', false], ['https://outside.invalid/x', false]]);
  const cons = consoleErrors([pr], origin);
  assert.deepEqual(cons.map((c) => !!c.browser_own), [true, false]);
  const others = otherOrigins([pr], origin);
  assert.deepEqual(others.map((o) => [o.origin, o.reached]), [['https://outside.invalid', false], ['wss://outside.invalid', false]]);
});
