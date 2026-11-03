// m1 safari (kit/harness/DESIGN.md §7.3, §7.8), with Playwright's WebKit standing in for Safari (--stand-in
// webkit, tests only: Safari itself is never opened here). What the stand-in exercises is what a Safari run
// uses: no driver binding, the processes found by footprint.py's watch over WebKit's own WebContent and GPU
// processes, the tab picked out by the probe's burst, memory rounds, and the 60 fps setting recorded. The
// printed steps for the lead and finding Safari's own processes need Safari, so they aren't run here.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { scratch, kitFiles, mockBuild, commonFlags, m1, runsOf, readJson, readNdjson, ensureCerts, PORT } from './helpers.mjs';

const s = scratch('safari');
let flags = null, staged = null;
test.before(async () => {
  await ensureCerts();
  flags = commonFlags(s.dir, await kitFiles(s.dir));
  staged = await mockBuild();
});
test.after(() => s.remove());

const cmd = (more) => ['safari', '--build', 'mock', '--staged', staged, '--port', String(PORT.a), '--sequence', 'warm-measure', '--stand-in', 'webkit', ...flags, ...more];

test('the warm sequence without a binding: the tab found by the burst over the watch, memory, m1-hz 60 recorded', async () => {
  const res = await m1(cmd(['--safari-60fps', 'on', '--team-ports', `${PORT.spare}-${PORT.spare}`]));
  assert.equal(res.code, 0, res.out.slice(-3000));
  const runs = runsOf(s.dir, 'mock');
  assert.equal(runs.length, 1);
  const r = runs[0];
  assert.equal(r.json.result, 'ok', r.json.why);
  assert.equal(r.json.test, true);
  assert.equal(r.json.browser.name, 'webkit');
  assert.deepEqual([r.json.safari_60fps, r.json.hz, r.json.stand_in_for], [true, 60, 'safari']);
  assert.equal(new URL(r.json.url).searchParams.get('m1-hz'), '60');
  const mem = readJson(join(r.dir, 'memory.json'));
  assert.equal(mem.format, 'm1-memory/1');
  assert.equal(mem.found_by, 'burst', JSON.stringify(mem.burst));
  assert.ok(mem.tab.resident > 1e6 && mem.tab.peak >= mem.tab.resident);
  assert.ok(mem.gpu.resident > 1e6 && mem.gpu.peak >= mem.gpu.resident);
  const rounds = readNdjson(join(r.dir, 'memory.ndjson'));
  assert.ok(rounds.length >= 3);
  assert.ok(rounds.some((x) => x.procs.some((p) => p.role === 'tab' && p.pid === mem.tab.pid)));
  const cond = readJson(join(r.dir, 'conditions.json'));
  assert.equal(cond.safari_60fps, true);
  assert.equal(cond.tabs_open, true);
  assert.ok(cond.idle_before && cond.idle_before.ok);
  assert.ok(existsSync(join(r.dir, 'probe', 'end.ndjson')), 'the probe\'s end');
});

test('it refuses to start while anything listens on a team\'s harness ports', async () => {
  const srv = net.createServer().listen(PORT.spare, '127.0.0.1');
  await once(srv, 'listening');
  try {
    const before = runsOf(s.dir, 'mock').length;
    const res = await m1(cmd(['--team-ports', `${PORT.spare}`]));
    assert.equal(res.code, 1);
    assert.match(res.out, new RegExp(`refusing to start: something listens on a team's harness ports \\(${PORT.spare} node`));
    assert.equal(runsOf(s.dir, 'mock').length, before, 'no run started');
  } finally {
    srv.close();
    await once(srv, 'close');
  }
});
