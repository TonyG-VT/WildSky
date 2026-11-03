// The machine lock (kit/harness/DESIGN.md §7.10): one holder at a time across processes, re-entrant inside one,
// a crashed holder's lock removed by the next taker, waiting with the holder named, and giving up when asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { acquire, readLock, releaseAll, holding, withLock } from '../../driver/lock.mjs';
import { scratch, NODE_DIR } from './helpers.mjs';

const s = scratch('lock');
test.after(() => s.remove());
const LOCK_URL = pathToFileURL(join(NODE_DIR, 'driver', 'lock.mjs')).href;
let k = 0;
const fresh = () => join(s.dir, `machine-${++k}.lock`);

test('taking and giving back: the file holds holder, kind, since, pid and host, and goes when released', async () => {
  const path = fresh();
  const h = await acquire({ kind: 'measured', holder: 'm1 run warm A', path });
  const body = JSON.parse(readFileSync(path, 'utf8'));
  assert.deepEqual(Object.keys(body).sort(), ['holder', 'host', 'kind', 'pid', 'since']);
  assert.deepEqual([body.holder, body.kind, body.pid, body.host], ['m1 run warm A', 'measured', process.pid, hostname()]);
  assert.ok(!Number.isNaN(Date.parse(body.since)));
  assert.equal(holding(path), true);
  h.release();
  assert.equal(existsSync(path), false);
  assert.equal(holding(path), false);
  h.release(); // a second release does nothing
  await assert.rejects(acquire({ kind: 'nap', holder: 'x', path }), RangeError);
});

test('re-entrant inside one process: a stretch holds it and the runs inside take it again', async () => {
  const path = fresh();
  const outer = await acquire({ kind: 'measured', holder: 'm1 rotate', path });
  const inner = await acquire({ kind: 'measured', holder: 'm1 run warm', path, wait_ms: 0 });
  inner.release();
  assert.equal(existsSync(path), true, 'still held by the stretch');
  assert.equal(readLock(path).holder, 'm1 rotate');
  outer.release();
  assert.equal(existsSync(path), false);
  assert.equal(await withLock({ kind: 'check', holder: 'w', path }, async () => existsSync(path)), true);
  assert.equal(existsSync(path), false, 'withLock gives it back');
});

test('a crashed holder\'s lock is removed by the next taker; another host\'s is left alone', async () => {
  const dead = spawn('/usr/bin/true');
  await new Promise((r) => dead.on('close', r));
  const path = fresh();
  writeFileSync(path, JSON.stringify({ holder: 'crashed', kind: 'capture', since: new Date().toISOString(), pid: dead.pid, host: hostname() }));
  const stale = [];
  const h = await acquire({ kind: 'check', holder: 'next', path, onStale: (cur) => stale.push(cur.holder) });
  assert.deepEqual(stale, ['crashed']);
  assert.equal(readLock(path).holder, 'next');
  h.release();
  const other = fresh();
  writeFileSync(other, JSON.stringify({ holder: 'elsewhere', kind: 'capture', since: new Date().toISOString(), pid: dead.pid, host: `${hostname()}-not` }));
  await assert.rejects(acquire({ kind: 'check', holder: 'x', path: other, wait_ms: 200, poll_ms: 50 }), (e) => e.code === 'LOCKED' && e.lock.holder === 'elsewhere');
});

test('across processes: one holder at a time, the waiter told who holds it, and wait_ms giving up', async () => {
  const path = fresh();
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { acquire } from ${JSON.stringify(LOCK_URL)};
    const h = await acquire({ kind: 'capture', holder: 'child capture', path: ${JSON.stringify(path)} });
    console.log('held');
    setTimeout(() => { h.release(); console.log('released'); process.exit(0); }, 1500);
  `], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve) => child.stdout.on('data', (d) => { if (String(d).includes('held')) resolve(); }));
  await assert.rejects(acquire({ kind: 'measured', holder: 'impatient', path, wait_ms: 200, poll_ms: 50 }), (e) => e.code === 'LOCKED' && e.lock.holder === 'child capture' && /held by child capture \(capture/.test(e.message));
  const waits = [];
  const t0 = Date.now();
  const h = await acquire({ kind: 'measured', holder: 'patient', path, poll_ms: 50, onWait: (cur) => waits.push(cur.holder) });
  assert.deepEqual(waits, ['child capture']);
  assert.ok(Date.now() - t0 >= 900, 'it waited for the child to let go');
  assert.equal(readLock(path).holder, 'patient');
  await new Promise((r) => (child.exitCode !== null ? r() : child.on('exit', r)));
  h.release();
});

test('releaseAll lets go of every lock this process holds (the signal handler)', async () => {
  const a = fresh(), b = fresh();
  await acquire({ kind: 'safari', holder: 'a', path: a });
  await acquire({ kind: 'check', holder: 'b', path: b });
  releaseAll();
  assert.equal(existsSync(a) || existsSync(b), false);
});
