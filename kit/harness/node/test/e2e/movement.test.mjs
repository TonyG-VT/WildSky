// The movement and contact measures on the mock build (kit/m1-scoring.yaml feel.measures, G14-movement and
// G15-contact, scored inside the feel score since the lead's ruling M5; kit/harness/DESIGN.md §9.3, §11, §14,
// gaps 58 and 59): g14-sweep and the spots with keys, a pad and touch pass and feed no item; walk-through fails
// the sweep and fall-through the below-ground rule, each feeding K05-walk-and-run; no-reach ends the roof's spot
// with the bot stuck, feeding K05 and the roof's verbs (K02-climb and K01-mantle); a bot-stuck in every build of
// a set is a route fault, set aside, feeding nothing; sink and clip fail the contact measure, feeding
// K23-hands-and-feet; and R10-bakery's walk, driven through the hook, goes in through the yard's gate and the
// bakery's door, round the room and back out, with the camera indoors keeping the player in view.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { fixtures, mockRun, ok, onPorts, told, walkInPage } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

/** The every-frame checks a no-fault run must pass, with no item fed. */
function clean(r) {
  const g = C.g15(r.run, F.kit, F.scene);
  return [C.runEnded(r.run), C.g14Frames(r.run, F.kit, F.scene, F.g14), C.g14BelowGround(r.run, F.kit, F.scene), g.visPoints, g.feet];
}

function passes(c, r) {
  assert.ok(c.pass, told(c, r));
  if ('feeds' in c) assert.deepEqual(c.feeds, [], told(c, r));
}

test('g14-sweep passes both measures; walk-through fails the sweep at the collision post (K05); clip and sink fail the contact measure (K23)', async () => {
  const [sweep, through, clip, sink] = await onPorts([
    (port) => mockRun('g14-sweep', { port }),
    (port) => mockRun('g14-sweep', { port, query: { 'm1-fault': 'walk-through' }, label: 'walk-through' }),
    (port) => mockRun('g14-sweep', { port, query: { 'm1-fault': 'clip' }, label: 'clip' }),
    (port) => mockRun('g14-sweep', { port, query: { 'm1-fault': 'sink' }, label: 'sink' }),
  ]);
  ok(sweep);
  for (const c of clean(sweep)) passes(c, sweep);
  const walks = sweep.end?.summary?.sweep ?? [];
  assert.deepEqual(
    [...new Set(walks.map((w) => w.solid))].sort(),
    F.g14.solids.map((s) => s.id).sort(),
    'every solid g14.json lists is walked at: the bakery walls, furniture and yard wall among them',
  );
  for (const w of walks) assert.equal(w.settled, 'blocked', `the walk at ${w.solid} settled ${w.settled}`);
  ok(through);
  assert.ok(C.runEnded(through.run).pass, told(C.runEnded(through.run), through));
  const sw = C.g14Frames(through.run, F.kit, F.scene, F.g14);
  assert.equal(sw.pass, false, told(sw, through));
  assert.ok(sw.fails.every((f) => /collision-post/.test(f)), told(sw, through));
  assert.deepEqual(sw.feeds, [C.K.walk], told(sw, through));
  ok(clip);
  const g = C.g15(clip.run, F.kit, F.scene);
  assert.equal(g.visPoints.pass, false, told(g.visPoints, clip));
  assert.ok(g.visPoints.fails.every((f) => /collision-post/.test(f)), told(g.visPoints, clip));
  assert.deepEqual(g.visPoints.feeds, [C.K.contact], told(g.visPoints, clip));
  for (const c of [C.g14Frames(clip.run, F.kit, F.scene, F.g14), g.feet]) passes(c, clip);
  ok(sink);
  const gs = C.g15(sink.run, F.kit, F.scene);
  assert.equal(gs.feet.pass, false, told(gs.feet, sink));
  assert.ok(gs.feet.fails.every((f) => /mm under/.test(f)), told(gs.feet, sink));
  assert.deepEqual(gs.feet.feeds, [C.K.contact], told(gs.feet, sink));
  passes(gs.visPoints, sink);
  for (const r of [sweep, through, clip, sink]) r.remove();
});

test('g14-spots-keys, -pad and -touch pass; no-reach ends the roof spot bot-stuck (K05, K02, K01); two builds stuck at the same place are a route fault', async () => {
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
    for (const c of [...clean(r), C.g14Spots(r.run, F.kit, F.g14, device)]) passes(c, r);
    const spots = r.end.summary.spots;
    // the yard, the bakery's room and the roof's walkable part, each reached and walked back from
    for (const sp of F.g14.spots.filter((x) => (x.verbs?.[device] ?? []).length)) assert.ok(spots.some((x) => x.spot === sp.id && x.reached && x.back_arrived), `${device}: ${sp.id} reached and back (${JSON.stringify(spots)})`);
  }
  ok(noReach);
  ok(noReach2);
  const stuck = C.botStuck(noReach.run);
  assert.ok(stuck, `no-reach ends bot-stuck (${noReach.said()})`);
  // against a build that reaches every spot it is the build's own failure: K05 for the stuck run, and the roof
  // spot it never reached fails the items of the verbs that get there by keyboard (climb, auto-mantle)
  const own = C.g14Spots(noReach.run, F.kit, F.g14, 'keys', [keys.run]);
  assert.equal(own.pass, false, told(own, noReach));
  assert.equal(own.setAside, false);
  assert.deepEqual(own.info.stuck_spot, { spot: 'spot.roof', pass: 'verbs', back: false }, told(own, noReach));
  assert.deepEqual([...own.feeds].sort(), [C.K.walk, C.K.climb, C.K.mantle].sort(), told(own, noReach));
  // stuck at the same point within route_fault_m in every build of the set: a route fault, set aside, feeding nothing
  const both = C.g14Spots(noReach.run, F.kit, F.g14, 'keys', [noReach2.run]);
  assert.equal(both.setAside, true, told(both, noReach));
  assert.equal(both.pass, true, told(both, noReach));
  assert.deepEqual(both.feeds, []);
  // one run on its own is not a set of builds
  assert.equal(C.g14Spots(noReach.run, F.kit, F.g14, 'keys').setAside, false);
  for (const r of [keys, pad, touch, noReach, noReach2]) r.remove();
});

test('g6-loss-follow passes both measures; fall-through fails the below-ground rule (K05)', async () => {
  const [follow, through] = await onPorts([(port) => mockRun('g6-loss-follow', { port }), (port) => mockRun('g6-loss-follow', { port, query: { 'm1-fault': 'fall-through' }, label: 'fall-through' })]);
  ok(follow);
  for (const c of clean(follow)) passes(c, follow);
  ok(through);
  const bg = C.g14BelowGround(through.run, F.kit, F.scene);
  assert.equal(bg.pass, false, told(bg, through));
  assert.deepEqual(bg.feeds, [C.K.walk], told(bg, through));
  for (const r of [follow, through]) r.remove();
});

test("R10-bakery's walk through the hook: in through the yard's gate and the door, round the room and out, the camera indoors keeping the player in view", async () => {
  // The probe plays R10-bakery once its unit adds the sequence (sequences.test.mjs has that run, pending);
  // this drives the same setup and walk through the hook itself, after a load-check run, and records state()
  // in the page.
  const part = F.routes['R10-bakery'].parts[0];
  const walk = part.walk[0];
  const [r] = await onPorts([(port) => mockRun('load-check', { port, label: 'r10-walk', during: (page) => walkInPage(page, { setup: part.setup, points: walk.points, speed: walk.speed }) })]);
  ok(r);
  assert.ok(C.runEnded(r.run).pass, told(C.runEnded(r.run), r));
  const { settled, frames } = r.extra;
  assert.equal(settled, 'arrived', `the walk settled ${settled} after ${frames.length} frames`);
  const run = C.framesRun(frames);
  assert.ok(run.state.length > 300, `${run.state.length} frames recorded`);
  // through the gate gap and the door, into the room and back out to the yard
  const door = F.kit.bakery.door.p;
  const corners = F.kit.bakery.roof_corners;
  const zs = corners.map((c) => c[2]);
  const inRoom = run.state.filter((x) => x.s.player.grounded && x.s.player.position[0] < door[0] - 1 && x.s.player.position[2] > Math.min(...zs) && x.s.player.position[2] < Math.max(...zs));
  assert.ok(inRoom.length > 30, `${inRoom.length} frames in the bakery's room`);
  const end = run.state.at(-1).s.player.position;
  assert.ok(end[0] > door[0], `the walk ends back out in the yard (${end})`);
  // the camera indoors: G10's share, K18's camera clean, and the measures, all clean
  for (const c of [C.g10View(run, F.kit, F.scene), C.k18Clean(run, F.scene), C.g14Frames(run, F.kit, F.scene, F.g14), C.g14BelowGround(run, F.kit, F.scene), C.g15(run, F.kit, F.scene).visPoints, C.g15(run, F.kit, F.scene).feet]) passes(c, r);
  r.remove();
});
