// The stub proof of the pause (kit/harness/DESIGN.md §7.10; kit/m1-roost.yaml proofs_before_1_0_0; gap 61):
// two stub runs, "checked" and "paired", each a stub agent (fixtures/pause-agent.mjs) in a session of its own,
// started as its own responsible process (pause.mjs ownResponsible, as the runner starts agents), that started
// a browser through Playwright (Chrome for one, WebKit for the other, whose WebContent, GPU and Networking
// processes launchd starts, found through responsibility), a server in a process group of its own, and an
// app's program directly (Blender, in the background with factory settings). The pause must stop every one of
// them, in both runs; a check run then runs with both suspended and its idle check recorded; then both go on.
//
// This Mac is busy with other work while the tests run, so the check's idle limits are relaxed here
// (helpers.mjs): the idle check runs and is recorded, and none of the stubs' processes may show in it. On a
// quiet Mac, `M1_TEST_IDLE=real node --test test/driver-and-measure/pause.browser.test.mjs` runs the check with
// the driver's own limits, which proves the last part of the proof: with both runs suspended, the machine
// passes the idle check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { suspendTrees, treeState, resumePids, ownResponsible } from '../../driver/pause.mjs';
import { responsibleMap } from '../../driver/conditions.mjs';
import { footprint, run } from '../../driver/proc.mjs';
import { TOOLS } from '../../driver/defaults.mjs';
import { scratch, kitFiles, mockBuild, commonFlags, m1, runsOf, readJson, ensureCerts, PORT, REAL_IDLE } from './helpers.mjs';

const BLENDER = '/Applications/Blender.app/Contents/MacOS/Blender';
const AGENT = join(import.meta.dirname, 'fixtures', 'pause-agent.mjs');
const s = scratch('pause');
const agents = {};
const seen = new Map(); // pid → { comm, via }, of every process the trees held, for the cleanup
let flags = null, staged = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, what) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(250);
  }
}
const remember = (procs) => { for (const p of procs) if (!seen.has(p.pid)) seen.set(p.pid, { comm: p.comm, via: p.via }); };
const beat = (name) => (existsSync(agents[name].beat) ? readFileSync(agents[name].beat, 'utf8') : null);
async function pgids(pids) {
  const r = await run(TOOLS.ps, ['-o', 'pid=,pgid=', '-p', pids.join(',')]);
  return new Map(r.stdout.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number)));
}
async function cpu(pids) {
  const out = await footprint.sample(pids);
  return new Map(pids.map((pid) => [pid, out[String(pid)]?.cpu_ns ?? null]));
}

test.before(async () => {
  await ensureCerts();
  flags = commonFlags(s.dir, await kitFiles(s.dir));
  staged = await mockBuild();
  const own = await ownResponsible();
  for (const [name, engine] of [['checked', 'chrome'], ['paired', 'webkit']]) {
    const a = { name, engine, out: join(s.dir, `${name}.json`), beat: join(s.dir, `${name}.beat`), sock: join(s.dir, `${name}.sock`), err: '' };
    // own runs the agent in its own place (the same pid), as its own responsible process
    a.child = spawn(own, [process.execPath, AGENT, a.out, engine, a.sock, a.beat, BLENDER], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
    a.child.stderr.on('data', (d) => { if (a.err.length < 4000) a.err += d; });
    a.pid = a.child.pid;
    agents[name] = a;
  }
  // each agent writes its file once its browser, its server and Blender's busy loop all run (Blender writes a
  // file of its own when its loop starts: on a busy Mac it can take a minute to get there)
  for (const a of Object.values(agents)) {
    a.info = await waitFor(() => (existsSync(a.out) ? JSON.parse(readFileSync(a.out, 'utf8')) : null), 200_000, `the ${a.name} stub (${a.err || 'no message'})`);
  }
  // and Blender is working: its CPU time climbs (its loop keeps about a third of a core busy)
  for (const a of Object.values(agents)) {
    const c1 = await cpu([a.info.app]);
    await sleep(1000);
    const c2 = await cpu([a.info.app]);
    assert.ok(c2.get(a.info.app) - c1.get(a.info.app) > 1e7, `Blender works in the ${a.name} stub`);
  }
});

test.after(async () => {
  // never leave a stopped process behind, then end the stubs and anything of theirs still running
  await resumePids([...seen.keys()]);
  for (const a of Object.values(agents)) { try { process.kill(a.pid, 'SIGTERM'); } catch { /* gone */ } }
  await Promise.race([Promise.all(Object.values(agents).map((a) => new Promise((r) => (a.child.exitCode !== null ? r() : a.child.once('exit', r))))), sleep(15_000)]);
  // what the stubs started themselves and is still there (the helpers launchd started for them, found through
  // responsibility, are launchd's to end once their clients have gone)
  const left = (await run(TOOLS.ps, ['-A', '-o', 'pid=,comm='])).stdout.split('\n').map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter(Boolean);
  for (const [, pid, comm] of left) {
    const was = seen.get(Number(pid));
    if (was && was.via !== 'responsible' && was.comm === comm.trim()) { try { process.kill(Number(pid), 'SIGKILL'); } catch { /* gone */ } }
  }
  s.remove();
});

test('each stub run holds a browser, a server in a group of its own and an app\'s program', async () => {
  const resp = await responsibleMap();
  for (const a of Object.values(agents)) {
    assert.equal(resp.get(a.pid), a.pid, `${a.name}: the agent is its own responsible process`);
    const tree = await treeState([a.pid]);
    remember(tree);
    const pids = new Set(tree.map((p) => p.pid));
    assert.ok(pids.has(a.info.server), `${a.name}: the server is in the tree`);
    assert.ok(pids.has(a.info.app) && /Blender/.test(tree.find((p) => p.pid === a.info.app).comm), `${a.name}: Blender is in the tree`);
    const browserProcs = tree.filter((p) => (a.engine === 'chrome' ? /Google Chrome/.test(p.comm) : /Playwright|WebKit/.test(p.comm)));
    assert.ok(browserProcs.length >= 2, `${a.name}: the browser and its helpers (${browserProcs.map((p) => p.comm).join(', ')})`);
    if (a.engine === 'webkit') assert.ok(tree.some((p) => p.via === 'responsible' && /WebKit\.WebContent/.test(p.comm)), 'WebKit\'s WebContent, which launchd started, found through responsibility');
    const groups = await pgids([a.pid, a.info.server, browserProcs[0].pid]);
    assert.notEqual(groups.get(a.info.server), groups.get(a.pid), 'the server is in a process group of its own');
    assert.notEqual(groups.get(browserProcs[0].pid), groups.get(a.pid), 'the browser leads a process group of its own');
  }
});

test('the pause stops both runs\' whole trees, a check runs meanwhile, and both go on after', async () => {
  const roots = [agents.checked.pid, agents.paired.pid];
  const before = await treeState(roots);
  remember(before);
  const h = await suspendTrees(roots);
  remember(h.procs);
  try {
    const during = await treeState(roots);
    remember(during);
    assert.deepEqual(during.filter((p) => !p.stopped).map((p) => `${p.pid} ${p.comm}`), [], 'every process of both trees is stopped');
    for (const p of before) if (during.some((q) => q.pid === p.pid)) assert.ok(h.pids.includes(p.pid), `${p.pid} ${p.comm} was stopped by the pause`);
    for (const a of Object.values(agents)) for (const pid of [a.pid, a.info.server, a.info.app]) assert.ok(h.pids.includes(pid), `${a.name}: ${pid}`);
    // stopped processes do no work, and the agents' heartbeats stand still. A stopped process still gets a few
    // microseconds of kernel time now and then (up to 33 us in 1.5 s, seen 2026-11-02 in Chrome's and WebKit's
    // processes), so working means more than 1 ms in 1.5 s; a running stub process gets tens to hundreds of ms.
    const c1 = await cpu(h.pids);
    const b1 = { checked: beat('checked'), paired: beat('paired') };
    await sleep(1500);
    const c2 = await cpu(h.pids);
    const comm = new Map(during.map((p) => [p.pid, p.comm]));
    const gained = h.pids.filter((pid) => c1.get(pid) != null && c2.get(pid) != null && c2.get(pid) - c1.get(pid) > 1e6)
      .map((pid) => `${pid} ${comm.get(pid)}: ${(c2.get(pid) - c1.get(pid)) / 1e6} ms`);
    assert.deepEqual(gained, [], 'no stopped process worked');
    assert.deepEqual({ checked: beat('checked'), paired: beat('paired') }, b1);
    // the check run, with both runs suspended
    const res = await m1(['run', 'check', '--build', 'mock', '--staged', staged, '--port', String(PORT.a), ...flags, '--sequence', 'g10-falls']);
    assert.equal(res.code, 0, res.out.slice(-3000));
    const [r] = runsOf(s.dir, 'mock');
    assert.equal(r.json.result, 'ok', r.json.why);
    const cond = readJson(join(r.dir, 'conditions.json'));
    assert.equal(cond.idle_before.ok, true);
    const busiest = (cond.idle_before.last?.busiest ?? []).map((x) => x.pid);
    assert.deepEqual(busiest.filter((pid) => h.pids.includes(pid)), [], 'no stub process shows in the idle check');
    console.log(`# idle check during the pause (${REAL_IDLE ? 'the driver\'s own limits' : 'relaxed limits'}): CPU ${cond.idle_before.last?.cpu_pct}% of the machine, GPU ${cond.idle_before.last?.gpu_pct}%, after ${cond.idle_before.waited_s} s`);
    const still = await treeState(roots);
    assert.deepEqual(still.filter((p) => !p.stopped && h.pids.includes(p.pid)).map((p) => p.pid), [], 'still stopped after the check');
  } finally {
    await h.resume();
  }
  await sleep(1000);
  const after = await treeState(roots);
  remember(after);
  assert.deepEqual(after.filter((p) => p.stopped).map((p) => `${p.pid} ${p.comm}`), [], 'every process runs again');
  const watch = Object.values(agents).flatMap((a) => [a.info.app, a.info.server]);
  const c1 = await cpu(watch);
  const b1 = { checked: beat('checked'), paired: beat('paired') };
  await sleep(1500);
  const c2 = await cpu(watch);
  for (const pid of watch) assert.ok(c2.get(pid) - c1.get(pid) > 1e7, `${pid} works again`);
  assert.notDeepEqual({ checked: beat('checked'), paired: beat('paired') }, b1, 'the heartbeats go on');
});
