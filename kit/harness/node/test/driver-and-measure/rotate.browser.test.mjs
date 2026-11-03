// m1 rotate (kit/harness/DESIGN.md §7.9): two builds' download runs in one stretch, the order rotating each
// round; the same command again does nothing more; reruns named later join the recorded stretch and run alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scratch, kitFiles, mockBuild, commonFlags, m1, runsOf, readJson, ensureCerts, PORT } from './helpers.mjs';

const s = scratch('rotate');
let flags = null, staged = null;
test.before(async () => {
  await ensureCerts();
  flags = commonFlags(s.dir, await kitFiles(s.dir));
  staged = await mockBuild();
});
test.after(() => s.remove());

const cmd = (more = []) => ['rotate', '--builds', `A=${staged},B=${staged}`, '--jobs', 'download', '--ports', `${PORT.a}-${PORT.b}`, '--reps', '2', '--headless', ...flags, ...more];
const all = () => [...runsOf(s.dir, 'A'), ...runsOf(s.dir, 'B')].sort((a, b) => a.json.started.localeCompare(b.json.started));
const stateFile = () => join(s.dir, 'runs', readdirSync(join(s.dir, 'runs')).find((n) => /^rotate-[0-9a-f]{12}\.json$/.test(n)));

test('rounds rotate the builds: A B, then B A, one fast and one slow run per build per round', async () => {
  const res = await m1(cmd());
  assert.equal(res.code, 0, res.out.slice(-3000));
  const runs = all();
  assert.equal(runs.length, 8);
  for (const r of runs) assert.equal(r.json.result, 'ok', `${r.json.id}: ${r.json.why}`);
  // per build and round: fast then slow, as the job runs them
  const order = runs.map((r) => `${r.json.round}:${r.json.build.name}:${r.json.speed}`);
  assert.deepEqual(order, ['1:A:fast', '1:A:slow', '1:B:fast', '1:B:slow', '2:B:fast', '2:B:slow', '2:A:fast', '2:A:slow']);
  assert.deepEqual(runs.map((r) => r.json.rep), [1, 1, 1, 1, 2, 2, 2, 2]);
  const st = readJson(stateFile());
  assert.equal(st.format, 'm1-rotate/1');
  assert.deepEqual(st.steps.map((x) => [x.key, x.status]), [['1:download:A:1', 'ok'], ['1:download:B:1', 'ok'], ['2:download:B:2', 'ok'], ['2:download:A:2', 'ok']]);
  assert.ok(st.ended);
  // every step records the browser version its runs ran, one version over the stretch (measurement.browsers)
  const versions = new Set(st.steps.flatMap((x) => x.browsers));
  assert.equal(versions.size, 1, [...versions].join(', '));
  assert.match([...versions][0], /^(chrome|chromium) \d+\.\d+/);
  assert.equal(st.browser_changed, undefined);
});

test('the same command again finds every step done and runs nothing', async () => {
  const before = all().length;
  const res = await m1(cmd());
  assert.equal(res.code, 0, res.out.slice(-3000));
  assert.match(res.out, /resuming the stretch in .*: 4 of 4 steps done/);
  assert.equal(all().length, before);
});

test('reruns named later join the stretch and only they run, with rerun_of in each run', async () => {
  const file = join(s.dir, 'reruns.json');
  writeFileSync(file, JSON.stringify({ format: 'm1-reruns/1', due: [{ build: 'B', job: 'download', rerun_of: 'test: within 5%' }] }));
  const before = all().length;
  const res = await m1(cmd(['--reruns', file]));
  assert.equal(res.code, 0, res.out.slice(-3000));
  assert.match(res.out, /2 rerun steps joined the stretch/);
  const added = all().slice(before);
  assert.equal(added.length, 4);
  for (const r of added) {
    assert.equal(r.json.build.name, 'B');
    assert.equal(r.json.rerun_of, 'test: within 5%');
    assert.equal(r.json.result, 'ok');
  }
  const st = readJson(stateFile());
  assert.equal(st.steps.length, 6);
  assert.ok(st.steps.every((x) => x.status === 'ok'));
  assert.deepEqual(st.steps.slice(4).map((x) => x.key), ['rerun:download:B:test: within 5%:1', 'rerun:download:B:test: within 5%:2']);
  const again = await m1(cmd(['--reruns', file]));
  assert.equal(again.code, 0);
  assert.equal(all().length, before + 4, 'the same reruns again add nothing');
});

test('a wrong plan is refused before anything runs', async () => {
  const res = await m1(['rotate', '--builds', `A=${staged}`, '--jobs', 'capture', '--ports', `${PORT.a}`, ...flags]);
  assert.equal(res.code, 2, res.out);
  assert.match(res.out, /measured jobs/);
});
