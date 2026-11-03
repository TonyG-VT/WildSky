// m1 intake (DESIGN.md §6.4), with the builder-check unit's real safeio.py doing the copy: links, special
// files and extra hard links are refused and named, a top-level m1-kit fails the intake, and each file's
// Brotli form is kept only when it is strictly smaller.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, lstatSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { BROTLI, intake, IntakeRefused } from '../../server/intake.mjs';
import { noise, scratch, wordy, writeTree } from './helpers.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
let tmp;
before(() => (tmp = scratch('intake')));
after(() => tmp.remove());

test('copies the files, keeps a .br only when strictly smaller, and names what it refused', async () => {
  const src = join(tmp.dir, 'one', 'build');
  const TEXT = wordy(100_000);
  writeTree(src, {
    'index.html': TEXT,
    'r.bin': noise(20_000, 7),
    'empty.txt': '',
    'tiny.txt': 'a',
    'sub/deep/data.json': JSON.stringify({ a: TEXT.slice(0, 5000) }),
    'sub/m1-kit/ok.txt': 'm1-kit below the top is only a folder name\n',
    'game.wasm': Buffer.concat([Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]), Buffer.alloc(30_000)]),
  });
  writeFileSync(join(tmp.dir, 'one', 'outside.txt'), 'outside the build\n');
  symlinkSync('index.html', join(src, 'link.html'));
  symlinkSync(join(tmp.dir, 'one', 'outside.txt'), join(src, 'sub', 'escape.txt'));
  symlinkSync(join(tmp.dir, 'one'), join(src, 'up'));
  execFileSync('mkfifo', [join(src, 'pipe')]);
  writeFileSync(join(src, 'hard1.txt'), 'one file, two names\n');
  linkSync(join(src, 'hard1.txt'), join(src, 'sub', 'hard2.txt'));

  const dest = join(tmp.dir, 'one', 'staged');
  const m = await intake({ src, dest });
  assert.equal(m.format, 'm1-intake/1');
  assert.equal(m.src, src);
  assert.deepEqual(
    m.files.map((f) => f.path),
    ['empty.txt', 'game.wasm', 'index.html', 'r.bin', 'sub/deep/data.json', 'sub/m1-kit/ok.txt', 'tiny.txt'],
  );
  assert.deepEqual(Object.fromEntries(m.refused.map((r) => [r.path, r.why])), {
    'hard1.txt': 'a hard link (2 links)',
    'link.html': 'a symlink',
    pipe: 'a fifo',
    'sub/escape.txt': 'a symlink',
    'sub/hard2.txt': 'a hard link (2 links)',
    up: 'a symlink',
  });
  for (const f of m.files) {
    const abs = join(dest, 'files', ...f.path.split('/'));
    assert.ok(lstatSync(abs).isFile(), f.path);
    const body = readFileSync(abs);
    assert.equal(f.bytes, body.length, f.path);
    assert.equal(f.sha256, sha(body), f.path);
    const brAbs = join(dest, 'br', ...f.path.split('/')) + '.br';
    if (f.br_bytes === null) {
      assert.equal(existsSync(brAbs), false, `${f.path} has no .br`);
      continue;
    }
    const br = readFileSync(brAbs);
    assert.equal(br.length, f.br_bytes, f.path);
    assert.ok(br.length < body.length, f.path);
    assert.deepEqual(brotliDecompressSync(br), body, f.path);
  }
  const by = Object.fromEntries(m.files.map((f) => [f.path, f]));
  assert.ok(by['index.html'].br_bytes < by['index.html'].bytes / 4);
  assert.ok(by['game.wasm'].br_bytes !== null, 'binary files are compressed too, in generic mode');
  for (const p of ['r.bin', 'empty.txt', 'tiny.txt']) assert.equal(by[p].br_bytes, null, p);
  assert.equal(m.disk_bytes, m.files.reduce((s, f) => s + f.bytes, 0));
  assert.equal(m.served_bytes, m.files.reduce((s, f) => s + (f.br_bytes ?? f.bytes), 0));
  assert.deepEqual(m.brotli, { ...BROTLI, kept: 'only when strictly smaller' });
  assert.deepEqual({ quality: BROTLI.quality, window: BROTLI.window }, { quality: 11, window: 24 });
  assert.deepEqual(JSON.parse(readFileSync(join(dest, 'intake.json'), 'utf8')), m);
  assert.equal(existsSync(join(dest, 'files', 'escape.txt')), false);
  assert.equal(existsSync(join(dest, 'files', 'up')), false);
});

test('a top-level m1-kit, folder or file, fails the intake', async () => {
  for (const [name, files] of [
    ['folder', { 'index.html': 'x', 'm1-kit/probe.js': 'a build may not bring its own harness path' }],
    ['file', { 'index.html': 'x', 'm1-kit': 'x' }],
  ]) {
    const src = writeTree(join(tmp.dir, `top-${name}`, 'build'), files);
    const dest = join(tmp.dir, `top-${name}`, 'staged');
    await assert.rejects(intake({ src, dest }), (err) => err instanceof IntakeRefused && /top-level m1-kit/.test(err.message));
    assert.equal(existsSync(join(dest, 'files')), false);
    assert.equal(existsSync(join(dest, 'intake.json')), false);
  }
});

test('a missing build folder is refused, and dest must be new or empty', async () => {
  await assert.rejects(intake({ root: tmp.dir, rel: 'no-such-build', dest: join(tmp.dir, 'none') }), (err) => err instanceof IntakeRefused && /no such folder/.test(err.message));
  const src = writeTree(join(tmp.dir, 'used', 'build'), { 'index.html': 'x' });
  const dest = join(tmp.dir, 'used', 'staged');
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, 'left-over'), 'x');
  await assert.rejects(intake({ src, dest }), /must be new or empty/);
});

test('rel stays inside root', async () => {
  for (const rel of ['../x', 'a/../b', '/abs', 'a//b', 'a/', '']) {
    await assert.rejects(intake({ root: tmp.dir, rel, dest: join(tmp.dir, 'rel') }), TypeError, JSON.stringify(rel));
  }
});
