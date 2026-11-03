// safeio.py (DESIGN.md §10.3) across the sandbox boundary: take refuses anything but one plain request file
// of at most 64 KiB, copy-tree copies with both caps off unless they are set, and write-results writes only
// into real folders inside the clone, never through a link. Also the lead's ruling (2026-11-03): copy-tree's
// caps default to 0, meaning off, and m1 intake passes no cap flags.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REQUEST_REL, runSafeio, takeRequest, writeResults } from '../../../builder-check/safeio.mjs';
import { intake } from '../../server/intake.mjs';
import { PYTHON, SAFEIO, scratch } from './helpers.mjs';

let tmp;
before(() => (tmp = scratch('safeio')));
after(() => tmp.remove());

let n = 0;
function clone(files = {}) {
  const c = join(tmp.dir, `clone-${++n}`);
  mkdirSync(join(c, 'local', 'm1-check'), { recursive: true });
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(c, rel, '..'), { recursive: true });
    writeFileSync(join(c, rel), body);
  }
  return c;
}
const req = (c) => join(c, ...REQUEST_REL.split('/'));
const mdir = (c) => join(c, 'local', 'm1-check');

// ---- take ---------------------------------------------------------------------------------------------

test('take renames a plain request and gives its bytes; nothing there exits 2', async () => {
  const body = '{"format":"m1-builder-check/1"}\n';
  const c = clone({ [REQUEST_REL]: body });
  const r = await takeRequest({ clone: c, to: 'request.t1.taken' });
  assert.equal(r.kind, 'taken');
  assert.equal(r.bytes.toString('utf8'), body);
  assert.equal(existsSync(req(c)), false, 'the request is gone from its name');
  assert.equal(readFileSync(join(mdir(c), 'request.t1.taken'), 'utf8'), body);
  assert.deepEqual(await takeRequest({ clone: c, to: 'request.t2.taken' }), { kind: 'nothing' });
  const bare = join(tmp.dir, 'bare');
  mkdirSync(bare);
  assert.deepEqual(await takeRequest({ clone: bare, to: 'request.t3.taken' }), { kind: 'nothing' }, 'no local/m1-check folder: nothing to take');
});

test('take refuses a request that is a symlink, and never reads what it points to', async () => {
  const secret = join(tmp.dir, 'secret-outside.txt');
  writeFileSync(secret, 'SECRET OUTSIDE THE CLONE');
  const c = clone();
  symlinkSync(secret, req(c));
  const r = await takeRequest({ clone: c, to: 'request.l.taken' });
  assert.equal(r.kind, 'refused');
  assert.equal(r.why, 'the request is a symlink, not a regular file');
  assert.equal(r.path, REQUEST_REL);
  assert.ok(!JSON.stringify(r).includes('SECRET'));
  assert.equal(readFileSync(secret, 'utf8'), 'SECRET OUTSIDE THE CLONE');
  assert.ok(lstatSync(join(mdir(c), 'request.l.taken')).isSymbolicLink(), 'the link itself was renamed, so it is not taken again');
});

test('take refuses a request in a linked folder, at the first link, and moves nothing', async () => {
  const elsewhere = join(tmp.dir, 'elsewhere-m1-check');
  mkdirSync(elsewhere, { recursive: true });
  writeFileSync(join(elsewhere, 'request.json'), '{}');
  const c1 = join(tmp.dir, 'linked-m1-check');
  mkdirSync(join(c1, 'local'), { recursive: true });
  symlinkSync(elsewhere, join(c1, 'local', 'm1-check'));
  const r1 = await takeRequest({ clone: c1, to: 'request.x.taken' });
  assert.deepEqual(r1, { kind: 'refused', why: 'symlink, not a real folder', path: 'local/m1-check' });
  const c2 = join(tmp.dir, 'linked-local');
  mkdirSync(c2);
  symlinkSync(join(tmp.dir, 'elsewhere-local'), join(c2, 'local'));
  mkdirSync(join(tmp.dir, 'elsewhere-local', 'm1-check'), { recursive: true });
  writeFileSync(join(tmp.dir, 'elsewhere-local', 'm1-check', 'request.json'), '{}');
  const r2 = await takeRequest({ clone: c2, to: 'request.x.taken' });
  assert.deepEqual(r2, { kind: 'refused', why: 'symlink, not a real folder', path: 'local' });
  assert.deepEqual(readdirSync(elsewhere), ['request.json'], 'nothing was renamed through the link');
  assert.deepEqual(readdirSync(join(tmp.dir, 'elsewhere-local', 'm1-check')), ['request.json']);
});

test('take refuses a FIFO without blocking, and a hard link', async () => {
  const c = clone();
  execFileSync('/usr/bin/mkfifo', [req(c)]);
  const t0 = Date.now();
  const r = await takeRequest({ clone: c, to: 'request.f.taken' });
  assert.deepEqual(r, { kind: 'refused', why: 'the request is a fifo, not a regular file', path: REQUEST_REL });
  assert.ok(Date.now() - t0 < 10_000, 'a FIFO with no writer did not hang the take');
  const c2 = clone();
  const other = join(c2, 'other-name.json');
  writeFileSync(other, '{}');
  linkSync(other, req(c2));
  const r2 = await takeRequest({ clone: c2, to: 'request.h.taken' });
  assert.deepEqual(r2, { kind: 'refused', why: 'the request is a hard link (2 links)', path: REQUEST_REL });
});

test("take's 64 KiB cap stays on: 65536 bytes are taken, 65537 refused, and --max-bytes 0 is wrong usage", async () => {
  const c = clone({ [REQUEST_REL]: Buffer.alloc(65536, 0x20) });
  const ok = await takeRequest({ clone: c, to: 'request.a.taken' });
  assert.equal(ok.kind, 'taken');
  assert.equal(ok.bytes.length, 65536);
  writeFileSync(req(c), Buffer.alloc(65537, 0x20));
  const big = await takeRequest({ clone: c, to: 'request.b.taken' });
  assert.deepEqual(big, { kind: 'refused', why: 'the request is over 65536 bytes', path: REQUEST_REL });
  writeFileSync(req(c), '{}');
  const zero = await runSafeio(['take', '--root', c, '--rel', REQUEST_REL, '--to', 'request.z.taken', '--max-bytes', '0']);
  assert.equal(zero.code, 1, 'wrong usage is an error (1), never "nothing to take" (2)');
  assert.match(JSON.parse(zero.stderr.trim()).error, /^usage: .*must be 1 or more/);
  assert.equal(existsSync(req(c)), true, 'the request was left where it was');
});

test('take refuses when the name it would take the request to already exists, and leaves both', async () => {
  const c = clone({ [REQUEST_REL]: '{"new":1}', 'local/m1-check/request.d.taken': '{"old":1}' });
  const r = await takeRequest({ clone: c, to: 'request.d.taken' });
  assert.deepEqual(r, { kind: 'refused', why: 'the name it would be taken to already exists', path: 'local/m1-check/request.d.taken' });
  assert.equal(readFileSync(req(c), 'utf8'), '{"new":1}');
  assert.equal(readFileSync(join(mdir(c), 'request.d.taken'), 'utf8'), '{"old":1}');
});

// ---- copy-tree ----------------------------------------------------------------------------------------

function tree(name) {
  const root = join(tmp.dir, name);
  const files = { 'build/index.html': '<!doctype html>', 'build/a/b/c.bin': Buffer.alloc(300_000, 7), 'build/a/d.txt': 'd', 'build/e.json': '{}' };
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}
const copyOut = (r) => JSON.parse(r.stdout.toString('utf8'));
const WANT = ['a/b/c.bin', 'a/d.txt', 'e.json', 'index.html'];

test('copy-tree with --max-files 0 --max-bytes 0 copies the whole tree (0 means no cap)', async () => {
  const root = tree('caps-zero');
  const dest = join(root, 'out');
  const r = await runSafeio(['copy-tree', '--root', root, '--rel', 'build', '--dest', dest, '--max-files', '0', '--max-bytes', '0']);
  assert.equal(r.code, 0, r.stderr);
  const j = copyOut(r);
  assert.deepEqual(j.files.map((f) => f.path).sort(), WANT);
  assert.deepEqual(j.refused, []);
  assert.equal(j.bytes, 300_000 + 15 + 1 + 2);
  assert.equal(statSync(join(dest, 'a', 'b', 'c.bin')).size, 300_000);
});

test('copy-tree with no cap flags copies the whole tree too: both caps are off by default', async () => {
  const root = tree('caps-default');
  // more files and folders than any small cap: 1200 files in 40 folders
  for (let d = 0; d < 40; d++) {
    mkdirSync(join(root, 'build', 'many', `d${d}`), { recursive: true });
    for (let f = 0; f < 30; f++) writeFileSync(join(root, 'build', 'many', `d${d}`, `f${f}.txt`), `${d}.${f}`);
  }
  const dest = join(root, 'out');
  const r = await runSafeio(['copy-tree', '--root', root, '--rel', 'build', '--dest', dest]);
  assert.equal(r.code, 0, r.stderr);
  const j = copyOut(r);
  assert.equal(j.files.length, WANT.length + 1200);
  assert.deepEqual(j.refused, []);
});

test('copy-tree still applies a cap that is set, and refuses a negative one as wrong usage', async () => {
  const root = tree('caps-set');
  const files = await runSafeio(['copy-tree', '--root', root, '--rel', 'build', '--dest', join(root, 'o1'), '--max-files', '2']);
  assert.equal(files.code, 3);
  assert.match(JSON.parse(files.stderr.trim()).refused, /^more than 2 files and folders$/);
  const bytes = await runSafeio(['copy-tree', '--root', root, '--rel', 'build', '--dest', join(root, 'o2'), '--max-bytes', '1000']);
  assert.equal(bytes.code, 3);
  assert.equal(JSON.parse(bytes.stderr.trim()).refused, 'more than 1000 bytes in all');
  const neg = await runSafeio(['copy-tree', '--root', root, '--rel', 'build', '--dest', join(root, 'o3'), '--max-files', '-1']);
  assert.equal(neg.code, 1);
  assert.match(JSON.parse(neg.stderr.trim()).error, /^usage: .*must be 0 or more/);
  assert.equal(existsSync(join(root, 'o3')), false);
});

// ---- m1 intake's cap flags (the lead's ruling) ---------------------------------------------------------

// A stand-in for safeio.py that records the arguments it was given, then runs the real one with them.
function recorder(name) {
  const log = join(tmp.dir, `${name}.argv.ndjson`);
  const script = join(tmp.dir, `${name}-recorder.py`);
  writeFileSync(script, [
    'import json, os, sys',
    `with open(${JSON.stringify(log)}, 'a') as f:`,
    '    f.write(json.dumps(sys.argv[1:]) + "\\n")',
    `os.execv(sys.executable, [sys.executable, '-I', ${JSON.stringify(SAFEIO)}] + sys.argv[1:])`,
    '',
  ].join('\n'));
  return { script, calls: () => readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) };
}

test('m1 intake with no caps passes safeio.py no cap flags, and the whole build is taken in', async () => {
  const root = tree('intake-none');
  const rec = recorder('intake-none');
  const m = await intake({ root, rel: 'build', dest: join(root, 'staged'), safeio: rec.script, python: PYTHON, workers: 2 });
  const calls = rec.calls();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'copy-tree');
  assert.ok(!calls[0].includes('--max-files') && !calls[0].includes('--max-bytes'), JSON.stringify(calls[0]));
  assert.deepEqual(m.files.map((f) => f.path), WANT);
  assert.deepEqual(m.refused, []);
});

test('m1 intake with caps 0 and 0 passes them, and safeio.py takes 0 as no cap', async () => {
  const root = tree('intake-zero');
  const rec = recorder('intake-zero');
  const m = await intake({ root, rel: 'build', dest: join(root, 'staged'), safeio: rec.script, python: PYTHON, maxFiles: 0, maxBytes: 0, workers: 2 });
  const argv = rec.calls()[0];
  assert.equal(argv[argv.indexOf('--max-files') + 1], '0');
  assert.equal(argv[argv.indexOf('--max-bytes') + 1], '0');
  assert.deepEqual(m.files.map((f) => f.path), WANT);
});

// ---- write-results ------------------------------------------------------------------------------------

function sendDir(name, files = { 'result.json': '{"ok":true}\n', 'screenshot.png': 'png' }) {
  const d = join(tmp.dir, `send-${name}`);
  mkdirSync(d, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(join(d, f), body);
  return d;
}

test('write-results makes the missing folders and writes every file, result.json last', async () => {
  const c = join(tmp.dir, 'fresh-clone');
  mkdirSync(c);
  const r = await writeResults({ clone: c, name: 'run-1', from: sendDir('w1', { 'result.json': '{}', 'screenshot.png': 'a', 'setup.png': 'b' }) });
  assert.deepEqual(r, { kind: 'written', written: ['screenshot.png', 'setup.png', 'result.json'] });
  const out = join(c, 'local', 'm1-check', 'results', 'run-1');
  assert.deepEqual(readdirSync(out).sort(), ['result.json', 'screenshot.png', 'setup.png']);
  const again = await writeResults({ clone: c, name: 'run-1', from: sendDir('w2', { 'result.json': '{"second":1}' }) });
  assert.equal(again.kind, 'written');
  assert.equal(readFileSync(join(out, 'result.json'), 'utf8'), '{"second":1}', 'a later result replaces the earlier one');
});

test('write-results refuses a results folder that is a link, and writes nothing through it', async () => {
  const outside = join(tmp.dir, 'outside-results');
  mkdirSync(outside);
  const c = clone();
  symlinkSync(outside, join(mdir(c), 'results'));
  const r = await writeResults({ clone: c, name: 'run-1', from: sendDir('w3') });
  assert.deepEqual(r, { kind: 'refused', why: 'symlink, not a real folder', path: 'local/m1-check/results' });
  assert.deepEqual(readdirSync(outside), []);
  const c2 = clone();
  mkdirSync(join(mdir(c2), 'results'));
  symlinkSync(outside, join(mdir(c2), 'results', 'run-2'));
  const r2 = await writeResults({ clone: c2, name: 'run-2', from: sendDir('w4') });
  assert.deepEqual(r2, { kind: 'refused', why: 'symlink, not a real folder', path: 'local/m1-check/results/run-2' });
  assert.deepEqual(readdirSync(outside), []);
  const c3 = join(tmp.dir, 'linked-local-results');
  mkdirSync(c3);
  symlinkSync(outside, join(c3, 'local'));
  const r3 = await writeResults({ clone: c3, name: 'run-3', from: sendDir('w5') });
  assert.equal(r3.kind, 'refused');
  assert.equal(r3.path, 'local');
  assert.deepEqual(readdirSync(outside), []);
});

test('write-results replaces a link sitting at a file name, and never writes through it', async () => {
  const victim = join(tmp.dir, 'victim.txt');
  writeFileSync(victim, 'DO NOT CHANGE');
  const c = clone();
  const out = join(mdir(c), 'results', 'run-1');
  mkdirSync(out, { recursive: true });
  symlinkSync(victim, join(out, 'result.json'));
  const r = await writeResults({ clone: c, name: 'run-1', from: sendDir('w6', { 'result.json': '{"mine":true}' }) });
  assert.equal(r.kind, 'written');
  assert.equal(readFileSync(victim, 'utf8'), 'DO NOT CHANGE');
  assert.ok(lstatSync(join(out, 'result.json')).isFile());
  assert.equal(readFileSync(join(out, 'result.json'), 'utf8'), '{"mine":true}');
});

test('write-results refuses when a folder sits at a file name', async () => {
  const c = clone();
  mkdirSync(join(mdir(c), 'results', 'run-1', 'result.json'), { recursive: true });
  const r = await writeResults({ clone: c, name: 'run-1', from: sendDir('w7', { 'result.json': '{}' }) });
  assert.deepEqual(r, { kind: 'refused', why: 'a folder is in the way', path: 'local/m1-check/results/run-1/result.json' });
});
