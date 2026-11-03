// The macOS helpers the driver measures with (kit/harness/DESIGN.md §7.2, §7.3, §7.10, §12), run for real:
// footprint.py (sample, list, find, map, watch), gpustat.py and disclaim (pause.mjs ownResponsible). No
// permission is asked for: the first two read only what any process of the same user may read, and disclaim
// only sets a spawn attribute.
//
// A process with a name of the test's own is a tiny C program compiled into scratch (a copied system binary
// is killed by macOS, and a symlink keeps the target's name).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from '../../driver/defaults.mjs';
import { run, python, ndjsonChild } from '../../driver/proc.mjs';
import { median } from '../../driver/gpu.mjs';
import { ownResponsible } from '../../driver/pause.mjs';
import { scratch } from './helpers.mjs';

const s = scratch('tools');
test.after(() => s.remove());

const NAME = `m1fp${process.pid % 100000}`;
let BIN = null;
function sleeperBin() {
  if (BIN) return BIN;
  const src = join(s.dir, 'sleeper.c');
  writeFileSync(src, '#include <unistd.h>\n#include <stdlib.h>\nint main(int c, char **v) { sleep(c > 1 ? atoi(v[1]) : 1); return 0; }\n');
  BIN = join(s.dir, NAME);
  execFileSync('/usr/bin/cc', ['-O2', '-o', BIN, src]);
  return BIN;
}

function startSleeper(seconds = 30) {
  const child = spawn(sleeperBin(), [String(seconds)], { stdio: 'ignore' });
  return { pid: child.pid, stop: () => { try { child.kill('SIGKILL'); } catch {} }, exited: new Promise((r) => child.on('close', r)) };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fp = (...args) => python(TOOLS.footprint, args, { timeout_ms: 60_000 });

test('footprint.py sample: the physical footprint, its peak and CPU time; a gone process gets its errno', async () => {
  const gone = spawn('/usr/bin/true');
  await new Promise((r) => gone.on('close', r));
  const out = await fp('sample', process.pid, gone.pid);
  const me = out[String(process.pid)];
  assert.ok(me.footprint > 1e6, `footprint ${me.footprint} B`);
  assert.ok(me.lifetime_max >= me.footprint, 'the peak is at least the footprint');
  assert.ok(me.cpu_ns > 1e6, `cpu ${me.cpu_ns} ns`);
  assert.deepEqual(out[String(gone.pid)], { error: 3 }, 'ESRCH');
  // CPU time grows while this process works, as much as Node's own count says (on a busy Mac 300 ms of wall
  // time can be much less CPU time, so the work is counted in CPU time)
  const before = (await fp('sample', process.pid))[String(process.pid)];
  const c0 = process.cpuUsage();
  let used = 0;
  while (used < 300_000) {
    for (let i = 0; i < 1e5; i++) Math.sqrt(Math.random());
    const c = process.cpuUsage(c0);
    used = c.user + c.system;
  }
  const again = (await fp('sample', process.pid))[String(process.pid)];
  const grew = again.cpu_ns - before.cpu_ns;
  assert.ok(grew >= 0.9 * used * 1000 && grew <= used * 1000 + 3e8, `CPU time grew by ${grew} ns while Node counted ${used * 1000} ns`);
  const bad = await run(TOOLS.python, ['-I', TOOLS.footprint, 'sample', 'x']);
  assert.equal(bad.code, 2, 'a wrong argument prints the usage and exits 2');
});

test('footprint.py map, list --responsible and find --name', async () => {
  const sl = startSleeper();
  try {
    await wait(300);
    const map = await fp('map');
    const mine = map.find((p) => p.pid === sl.pid);
    assert.ok(mine, 'the sleeper is in the map');
    assert.equal(mine.name, NAME);
    assert.ok(Number.isInteger(mine.responsible) && mine.responsible > 0, 'it has a responsible process');
    assert.ok(map.find((p) => p.pid === process.pid), 'this process is in the map');
    if (mine.responsible !== sl.pid) {
      const list = await fp('list', '--responsible', mine.responsible);
      assert.ok(list.some((p) => p.pid === sl.pid && p.name === NAME && p.path === BIN), 'list --responsible names the sleeper, with its path');
    }
    const found = await fp('find', '--name', NAME.toUpperCase());
    assert.deepEqual(found, [{ pid: sl.pid, name: NAME, path: BIN }], 'found by name, ignoring case');
  } finally {
    sl.stop();
    await sl.exited;
  }
  assert.deepEqual(await fp('find', '--name', NAME), [], 'gone once stopped');
});

test('footprint.py watch: a line every --every ms, processes listed again every --relist ms, ended by SIGTERM', async () => {
  const lines = [];
  const w = ndjsonChild(TOOLS.python, ['-I', TOOLS.footprint, 'watch', '--every', '100', '--relist', '300', '--path', s.dir], (l) => lines.push(l));
  let sl = null;
  try {
    await wait(500);
    sl = startSleeper();
    const started = Date.now();
    await wait(1500);
    const end = await w.stop();
    assert.equal(end.code, 0, `ended cleanly (${w.stderr()})`);
    assert.ok(lines.length >= 12, `${lines.length} lines in 2 s`);
    const ts = lines.map((l) => l.t);
    for (let i = 1; i < ts.length; i++) assert.ok(ts[i] > ts[i - 1], 'times rise');
    const gaps = ts.slice(1).map((t, i) => t - ts[i]);
    const m = median(gaps);
    assert.ok(m >= 80 && m <= 250, `median spacing ${m} ms`);
    assert.ok(Math.abs(ts.at(-1) - Date.now()) < 5000, 'epoch milliseconds');
    const first = lines.findIndex((l) => l.procs[String(sl.pid)]);
    assert.ok(first > 0, 'the sleeper appears after it started');
    assert.ok(lines[first].t - started <= 300 + 100 + 400, `within a relist (${lines[first].t - started} ms after it started)`);
    assert.ok(lines.slice(0, first).every((l) => !l.procs[String(sl.pid)]));
    for (const l of lines.slice(first)) {
      const [cpu, foot, peak, name] = l.procs[String(sl.pid)];
      assert.ok(Number.isInteger(cpu) && cpu >= 0);
      assert.ok(foot > 0 && peak >= foot);
      assert.equal(name, NAME);
    }
  } finally {
    await w.stop();
    if (sl) { sl.stop(); await sl.exited; }
  }
  const bad = await run(TOOLS.python, ['-I', TOOLS.footprint, 'watch', '--every', '100']);
  assert.equal(bad.code, 2, 'watch needs --responsible or --path');
});

test('footprint.py watch --responsible follows the processes another process is responsible for', async () => {
  const sl = startSleeper();
  try {
    await wait(300);
    const resp = (await fp('map')).find((p) => p.pid === sl.pid).responsible;
    if (resp === sl.pid) return;
    const lines = [];
    const w = ndjsonChild(TOOLS.python, ['-I', TOOLS.footprint, 'watch', '--every', '200', '--responsible', String(resp)], (l) => lines.push(l));
    await wait(1200);
    await w.stop();
    assert.ok(lines.length >= 3);
    assert.ok(lines.at(-1).procs[String(sl.pid)], 'the sleeper is among them');
  } finally {
    sl.stop();
    await sl.exited;
  }
});

test('disclaim: the command runs in its own place as its own responsible process, and what it starts names a process of its tree', async () => {
  const bin = await ownResponsible({ home: s.dir });
  assert.equal(await ownResponsible({ home: s.dir }), bin, 'compiled once, then reused');
  // sh started through it keeps the pid it was spawned with and is its own responsible process. The sleeper sh
  // starts names a process of sh's own tree: sh, or itself (a process a disclaimed shell forks is its own
  // responsible process, seen 2026-11-02; one a disclaimed node spawns names node). Never what this test names.
  const child = spawn(bin, ['/bin/sh', '-c', `${sleeperBin()} 30 & wait`], { stdio: 'ignore' });
  try {
    await wait(500);
    const map = await fp('map');
    const sh = map.find((p) => p.pid === child.pid);
    assert.ok(sh && ['sh', 'bash'].includes(sh.name), `the same pid runs sh, which is bash on macOS (${JSON.stringify(sh)})`);
    assert.equal(sh.responsible, child.pid, 'sh is its own responsible process');
    const kid = map.find((p) => p.name === NAME);
    assert.ok(kid && [child.pid, kid.pid].includes(kid.responsible), `the sleeper names sh or itself (${JSON.stringify(kid)})`);
    const plain = map.find((p) => p.pid === process.pid);
    assert.notEqual(plain.responsible, process.pid, 'without it, this test is not its own responsible process');
    assert.notEqual(kid.responsible, plain.responsible);
  } finally {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* not a group leader */ }
    child.kill('SIGKILL');
    for (const p of (await fp('find', '--name', NAME))) { try { process.kill(p.pid, 'SIGKILL'); } catch { /* gone */ } }
  }
  const usage = await run(bin, []);
  assert.equal(usage.code, 2);
  const missing = await run(bin, [join(s.dir, 'no-such-command')]);
  assert.equal(missing.code, 127);
  assert.match(missing.stderr, /no-such-command/);
});

test('gpustat.py: the IOAccelerator class, then one line per sample with the wall clock', async () => {
  const before = Date.now();
  const r = await run(TOOLS.python, ['-I', TOOLS.gpustat, '--hz', '20', '--seconds', '1'], { timeout_ms: 30_000 });
  const after = Date.now();
  assert.equal(r.code, 0, r.stderr);
  const lines = r.stdout.trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(typeof lines[0].gpu === 'string' && lines[0].gpu.length > 0, 'the class');
  assert.deepEqual(lines[0].keys, ['Device Utilization %', 'Renderer Utilization %', 'Tiler Utilization %']);
  const rows = lines.slice(1);
  assert.ok(rows.length >= 15 && rows.length <= 22, `${rows.length} samples at 20 Hz over 1 s`);
  for (const row of rows) {
    assert.ok(row.t >= before - 50 && row.t <= after + 50, 'wall clock milliseconds');
    for (const k of ['device', 'renderer', 'tiler']) assert.ok(row[k] === null || (Number.isInteger(row[k]) && row[k] >= 0 && row[k] <= 100), `${k} ${row[k]}`);
  }
  assert.ok(rows.some((row) => row.device !== null), 'the device utilisation is reported on this Mac');
  const bad = await run(TOOLS.python, ['-I', TOOLS.gpustat, '--hz', '0']);
  assert.equal(bad.code, 2);
});
