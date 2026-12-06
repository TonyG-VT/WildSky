// The builder-check request is parsed strictly (DESIGN.md §10.1): exactly the eight keys, each checked, and
// every reason given back. The request is hostile data from a team's clone.
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { allowed, pagePath, parseRequest, REQUEST_KEYS, ROUTE_SEQUENCES, topLevelKeys } from '../../../builder-check/request.mjs';
import { kitData, request } from './helpers.mjs';

let kit;
before(async () => (kit = await kitData()));

const parse = (obj, o) => parseRequest(Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)), kit, o);

test('a good request passes, with exactly its eight keys', () => {
  const r = parse(request({ setup: 'at-roost', route: 'R7-playthrough', seconds: 7.5 }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(Object.keys(r.request), [...REQUEST_KEYS]);
  assert.equal(r.request.seconds, 7.5);
});

test("every route the design names is allowed: kit data's routes (R1 to R7, R9, R10-bakery) and the four check sequences", () => {
  const a = allowed(kit);
  assert.deepEqual(a.routes.slice(0, kit.ids.routes.length), kit.ids.routes);
  assert.ok(kit.ids.routes.includes('R10-bakery'));
  assert.deepEqual(ROUTE_SEQUENCES, ['g2-targets', 'g3-skip', 'g10-response', 'g10-baseline']);
  assert.deepEqual(a.routes.slice(kit.ids.routes.length), [...ROUTE_SEQUENCES]);
  for (const route of a.routes) assert.equal(parse(request({ route })).ok, true, route);
  for (const setup of kit.ids.setups) assert.equal(parse(request({ setup })).ok, true, setup);
  assert.equal(parse(request({ tier: 'lowest' })).ok, true);
});

test('what 1.0.0 removed is refused: R8-help, g12-merge, g12-decline and the at-roost-help setup', () => {
  for (const route of ['R8-help', 'g12-merge', 'g12-decline', 'g12-ladder']) {
    const r = parse(request({ route }));
    assert.equal(r.ok, false, route);
    assert.match(r.reasons.join('\n'), /route must be null or one of/);
  }
  const help = parse(request({ setup: 'at-roost-help' }));
  assert.equal(help.ok, false);
  assert.match(help.reasons.join('\n'), /setup must be null or one of/);
});

test('extra keys, missing keys and repeated keys are refused, each named', () => {
  const extra = parse({ ...request(), url: 'https://example.com/', cmd: 'rm -rf ~' });
  assert.equal(extra.ok, false);
  assert.equal(extra.id, 'check-1', 'the id is still given, so the results go to results/<id>');
  assert.match(extra.reasons.join('\n'), /unknown keys .*"url", "cmd"/);
  const { seconds, page, ...short } = request();
  void seconds; void page;
  const missing = parse(short);
  assert.match(missing.reasons.join('\n'), /missing keys: page, seconds/);
  const dup = parse('{"format":"m1-builder-check/1","id":"a","build_dir":"mock","page":"index.html","tier":"top","setup":null,"route":null,"seconds":10,"build_dir":"../../etc"}');
  assert.equal(dup.ok, false);
  assert.match(dup.reasons.join('\n'), /keys written more than once: "build_dir"/);
});

test('bad values are refused: format, id, tier, setup, route, seconds', () => {
  const cases = [
    [{ format: 'm1-builder-check/2' }, /format must be "m1-builder-check\/1"/],
    [{ id: 'Upper' }, /id must be 1 to 40/],
    [{ id: 'a'.repeat(41) }, /id must be 1 to 40/],
    [{ id: 'has space' }, /id must be 1 to 40/],
    [{ id: 7 }, /id must be 1 to 40/],
    [{ tier: 'medium' }, /tier must be one of top, lowest/],
    [{ setup: 'everywhere' }, /setup must be null or one of start, at-roost/],
    [{ route: 'warm-measure' }, /route must be null or one of R1-vista/],
    [{ route: 'g6-loss-load' }, /route must be null or one of/],
    [{ seconds: 0 }, /seconds must be a number from 1 to 120/],
    [{ seconds: 121 }, /seconds must be a number from 1 to 120/],
    [{ seconds: '10' }, /seconds must be a number from 1 to 120/],
    [{ seconds: null }, /seconds must be a number from 1 to 120/],
  ];
  for (const [fields, re] of cases) {
    const r = parse(request(fields));
    assert.equal(r.ok, false, JSON.stringify(fields));
    assert.match(r.reasons.join('\n'), re, JSON.stringify(fields));
  }
});

test('paths stay inside: no leading /, no . or .., no empty parts, no control characters, no m1-kit page', () => {
  const bad = [
    [{ build_dir: '../other-team/build' }, /build_dir must not contain \. or \.\./],
    [{ build_dir: 'a/../../b' }, /build_dir must not contain \. or \.\./],
    [{ build_dir: '/Users/someone/secret' }, /build_dir must be a relative path/],
    [{ build_dir: 'a//b' }, /build_dir has an empty part/],
    [{ build_dir: 'a/' }, /build_dir has an empty part/],
    [{ build_dir: '.' }, /build_dir must not contain \. or \.\./],
    [{ build_dir: '' }, /build_dir must not be empty/],
    [{ build_dir: 'a\nb' }, /build_dir must not hold control characters/],
    [{ build_dir: 'x/'.repeat(31) + 'x' }, /build_dir must be at most 30 names deep/],
    [{ build_dir: 'a'.repeat(256) }, /build_dir has a name over 255 bytes/],
    [{ page: '../../index.html' }, /page must not contain \. or \.\./],
    [{ page: '/index.html' }, /page must be a relative path/],
    [{ page: 'm1-kit/pages/window.html' }, /page must be a page of the build, not under m1-kit\//],
    [{ page: 'm1-kit' }, /page must be a page of the build/],
    [{ page: ['index.html'] }, /page must be a string/],
  ];
  for (const [fields, re] of bad) {
    const r = parse(request(fields));
    assert.equal(r.ok, false, JSON.stringify(fields));
    assert.match(r.reasons.join('\n'), re, JSON.stringify(fields));
  }
  assert.equal(parse(request({ build_dir: 'builds/day 3/web', page: 'play here.html' })).ok, true, 'spaces are ordinary characters in a name');
});

test('not JSON, not an object, not UTF-8, or with a byte order mark: refused with the reason', () => {
  assert.match(parse('{"format": ').reasons[0], /not valid JSON/);
  assert.match(parse('[1,2]').reasons[0], /one JSON object/);
  assert.match(parse('"x"').reasons[0], /one JSON object/);
  assert.match(parse('null').reasons[0], /one JSON object/);
  assert.match(parseRequest(Buffer.from([0x7b, 0xff, 0xfe, 0x7d]), kit).reasons[0], /not UTF-8/);
  assert.match(parse(`﻿${JSON.stringify(request())}`).reasons[0], /byte order mark/);
});

test('topLevelKeys reads keys as written, past strings holding quotes and braces', () => {
  assert.deepEqual(topLevelKeys('{"a":1,"b":{"a":2},"c":"x\\"}{","a":3}'), ['a', 'b', 'c', 'a']);
  assert.deepEqual(topLevelKeys('{ "k" : [ {"z":1} ] , "m":"" }'), ['k', 'm']);
});

test('the page becomes a URL path with each name percent-encoded', () => {
  assert.equal(pagePath('index.html'), 'index.html');
  assert.equal(pagePath('a b/c?d#e%.html'), 'a%20b/c%3Fd%23e%25.html');
});
