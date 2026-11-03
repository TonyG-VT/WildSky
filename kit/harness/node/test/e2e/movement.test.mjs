// G14 and G15 on the mock build (kit/harness/DESIGN.md §9.3, §11, §14, gap 58 and 59): g14-sweep and the
// spots with keys, a pad and touch pass; walk-through, fall-through and no-reach each fail their G14 clause;
// a bot-stuck in every build of a set is a route fault and is set aside; g15-close passes G15, and sink and
// clip fail it.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { fixtures, mockRun, ok, onPorts, told } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

/** The every-frame checks a no-fault run must pass. */
function clean(r) {
  const g = C.g15(r.run, F.kit, F.scene);
  return [C.runEnded(r.run), C.g14Frames(r.run, F.kit, F.scene, F.g14), C.g14BelowGround(r.run, F.kit, F.scene), g.visPoints, g.feet];
}

test('g14-sweep passes G14 and G15; walk-through fails the sweep at the collision post; clip fails G15 vis points', async () => {
  const [sweep, through, clip] = await onPorts([
    (port) => mockRun('g14-sweep', { port }),
    (port) => mockRun('g14-sweep', { port, query: { 'm1-fault': 'walk-through' }, label: 'walk-through' }),
    (port) => mockRun('g14-sweep', { port, query: { 'm1-fault': 'clip' }, label: 'clip' }),
  ]);
  ok(sweep);
  for (const c of clean(sweep)) assert.ok(c.pass, told(c, sweep));
  const walks = sweep.end?.summary?.sweep ?? [];
  assert.deepEqual(
    [...new Set(walks.map((w) => w.solid))].sort(),
    F.g14.solids.map((s) => s.id).sort(),
    'every solid g14.json lists is walked at',
  );
  for (const w of walks) assert.equal(w.settled, 'blocked', `the walk at ${w.solid} settled ${w.settled}`);
  ok(through);
  assert.ok(C.runEnded(through.run).pass, told(C.runEnded(through.run), through));
  const sw = C.g14Frames(through.run, F.kit, F.scene, F.g14);
  assert.equal(sw.pass, false, told(sw, through));
  assert.ok(sw.fails.every((f) => /collision-post/.test(f)), told(sw, through));
  ok(clip);
  const g = C.g15(clip.run, F.kit, F.scene);
  assert.equal(g.visPoints.pass, false, told(g.visPoints, clip));
  assert.ok(g.visPoints.fails.every((f) => /collision-post/.test(f)), told(g.visPoints, clip));
  for (const c of [C.g14Frames(clip.run, F.kit, F.scene, F.g14), g.feet]) assert.ok(c.pass, told(c, clip));
  for (const r of [sweep, through, clip]) r.remove();
});

test('g14-spots-keys, -pad and -touch pass; no-reach fails the spots clause; two builds stuck at the same place are a route fault', async () => {
  const [keys, pad, touch, noReach, noReach2] = await onPorts([
    (port) => mockRun('g14-spots-keys', { port }),
    (port) => mockRun('g14-spots-pad', { port }),
    (port) => mockRun('g14-spots-touch', { port }),
    (port) => mockRun('g14-spots-keys', { port, query: { 'm1-fault': 'no-reach' }, label: 'no-reach' }),
    (port) => mockRun('g14-spots-keys', { port, query: { 'm1-fault': 'no-reach' }, label: 'no-reach-2' }),
  ]);
  for (const [r, device] of [
    [ok(keys), 'keys'],
    [ok(pad), 'pad'],
    [ok(touch), 'touch'],
  ]) {
    for (const c of [...clean(r), C.g14Spots(r.run, F.kit, F.g14, device)]) assert.ok(c.pass, told(c, r));
    const spots = r.end.summary.spots;
    for (const sp of F.g14.spots.filter((x) => (x.verbs?.[device] ?? []).length)) assert.ok(spots.some((x) => x.spot === sp.id && x.reached), `${device}: ${sp.id} reached`);
  }
  ok(noReach);
  ok(noReach2);
  const stuck = C.botStuck(noReach.run);
  assert.ok(stuck, `no-reach ends bot-stuck (${noReach.said()})`);
  // against a build that reaches every spot it is the build's own failure
  const own = C.g14Spots(noReach.run, F.kit, F.g14, 'keys', [keys.run]);
  assert.equal(own.pass, false, told(own, noReach));
  assert.equal(own.setAside, false);
  // stuck at the same point within route_fault_m in every build of the set: a route fault, set aside
  const both = C.g14Spots(noReach.run, F.kit, F.g14, 'keys', [noReach2.run]);
  assert.equal(both.setAside, true, told(both, noReach));
  assert.equal(both.pass, true, told(both, noReach));
  // one run on its own is not a set of builds
  assert.equal(C.g14Spots(noReach.run, F.kit, F.g14, 'keys').setAside, false);
  for (const r of [keys, pad, touch, noReach, noReach2]) r.remove();
});

test('g15-close passes G15 and sink fails its feet clause; fall-through fails the below-ground rule', async () => {
  const [close, sink, follow, through] = await onPorts([
    (port) => mockRun('g15-close', { port }),
    (port) => mockRun('g15-close', { port, query: { 'm1-fault': 'sink' }, label: 'sink' }),
    (port) => mockRun('g6-loss-follow', { port }),
    (port) => mockRun('g6-loss-follow', { port, query: { 'm1-fault': 'fall-through' }, label: 'fall-through' }),
  ]);
  ok(close);
  for (const c of clean(close)) assert.ok(c.pass, told(c, close));
  ok(sink);
  const g = C.g15(sink.run, F.kit, F.scene);
  assert.equal(g.feet.pass, false, told(g.feet, sink));
  assert.ok(g.feet.fails.every((f) => /mm under/.test(f)), told(g.feet, sink));
  assert.ok(g.visPoints.pass, told(g.visPoints, sink));
  ok(follow);
  for (const c of clean(follow)) assert.ok(c.pass, told(c, follow));
  ok(through);
  const bg = C.g14BelowGround(through.run, F.kit, F.scene);
  assert.equal(bg.pass, false, told(bg, through));
  for (const r of [close, sink, follow, through]) r.remove();
});
