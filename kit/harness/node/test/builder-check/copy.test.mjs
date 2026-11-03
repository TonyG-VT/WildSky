// The builder check's copy of a build (DESIGN.md §10.1 step 2): the server's intake with both caps off, run
// in a child process of its own that the check's time limit, the watcher's stop and the disk floor can kill,
// and whose refusals reach the result.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, openSync, closeSync, symlinkSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { copyBuild, freeBytes } from '../../../builder-check/check.mjs';
import { scratch } from './helpers.mjs';

let tmp;
before(() => (tmp = scratch('copy')));
after(() => tmp.remove());

function build(name, files) {
  const root = join(tmp.dir, name);
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}

// Whether any process still runs with `text` in its command line.
function running(text) {
  const out = execFileSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
  return out.split('\n').filter((l) => l.includes(text) && !l.includes('/bin/ps'));
}

test('the copy takes the build in, both caps off, and lists what it left out', async () => {
  const root = build('ok', { 'b/index.html': '<!doctype html><p>hi</p>'.repeat(50), 'b/sub/a.js': 'console.log(1)' });
  writeFileSync(join(root, 'outside.txt'), 'outside');
  symlinkSync(join(root, 'outside.txt'), join(root, 'b', 'escape.txt'));
  symlinkSync('..', join(root, 'b', 'up'));
  execFileSync('/usr/bin/mkfifo', [join(root, 'b', 'pipe')]);
  const dest = join(root, 'staged');
  const r = await copyBuild({ clone: root, rel: 'b', dest, deadline: Date.now() + 60_000, diskDir: root });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.files, 2);
  assert.deepEqual(Object.fromEntries(r.refused.map((x) => [x.path, x.why])), { 'escape.txt': 'a symlink', up: 'a symlink', pipe: 'a fifo' });
  assert.ok(existsSync(join(dest, 'files', 'index.html')));
  assert.ok(existsSync(join(dest, 'intake.json')));
  assert.equal(existsSync(join(dest, 'files', 'escape.txt')), false);
});

test('a missing build folder and a top-level m1-kit are refused, with the reason', async () => {
  const root = build('refused', { 'b/index.html': 'x', 'b/m1-kit/probe.js': 'a build may not bring the harness path' });
  const missing = await copyBuild({ clone: root, rel: 'nope', dest: join(root, 's1'), deadline: Date.now() + 60_000, diskDir: root });
  assert.deepEqual(missing, { ok: false, refused: 'no such folder' });
  const top = await copyBuild({ clone: root, rel: 'b', dest: join(root, 's2'), deadline: Date.now() + 60_000, diskDir: root });
  assert.equal(top.ok, false);
  assert.match(top.refused, /top-level m1-kit/);
});

// A build whose intake takes a long time: Brotli at quality 11 over incompressible bytes.
function slowBuild(name) {
  const root = join(tmp.dir, name);
  mkdirSync(join(root, 'b'), { recursive: true });
  const fd = openSync(join(root, 'b', 'noise.bin'), 'w');
  for (let i = 0; i < 24; i++) writeSync(fd, randomBytes(1 << 20));
  closeSync(fd);
  return root;
}

test('the time limit kills the copy, its whole process group, and removes the partial copy', async () => {
  const root = slowBuild('slow');
  const dest = join(root, 'staged-deadline');
  const t0 = Date.now();
  const r = await copyBuild({ clone: root, rel: 'b', dest, deadline: Date.now() + 1500, diskDir: root });
  assert.deepEqual(r, { ok: false, error: 'the check reached its time limit while copying the build' });
  assert.ok(Date.now() - t0 < 10_000, `stopped in ${Date.now() - t0} ms`);
  assert.equal(existsSync(dest), false);
  assert.deepEqual(running(dest), [], 'no part of the copy is still running');
});

test("the watcher's stop kills the copy too", async () => {
  const root = slowBuild('stop');
  const dest = join(root, 'staged-stop');
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 500);
  const r = await copyBuild({ clone: root, rel: 'b', dest, deadline: Date.now() + 600_000, signal: ac.signal, diskDir: root });
  assert.deepEqual(r, { ok: false, error: 'the watcher was stopped' });
  assert.equal(existsSync(dest), false);
  assert.deepEqual(running(dest), []);
});

test('under the disk floor nothing is copied', async () => {
  const root = build('floor', { 'b/index.html': 'x' });
  const free = freeBytes(root);
  assert.ok(free > 0);
  const dest = join(root, 'staged');
  const r = await copyBuild({ clone: root, rel: 'b', dest, deadline: Date.now() + 60_000, minFreeBytes: free * 1000, diskDir: root });
  assert.equal(r.ok, false);
  assert.match(r.error, /GB free, under the watcher's --min-free-gb floor of .* GB; nothing was copied$/);
  assert.equal(existsSync(dest), false);
});
