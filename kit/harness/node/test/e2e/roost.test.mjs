// The roost on the mock build (kit/harness/DESIGN.md §9.3, §9.5, §11, §14): every g1 run, the eight orders at
// the top tier and g1-roof-barrel-grass at the lowest (G1's runs), passes G1, G8's replay and events, G10's
// view, K09's stillness, K10's chalking and timings, the movement measure's every-frame tests, the contact
// measure and the render size; tally-lag and tally-wrong fail K10's chalking part, skip-chime G1's order,
// roof-from-ground G1's "reached the way the piece says", and hide-player G10's view.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { fixtures, mockRun, ok, onPorts, told } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

const G1_ROUTE = 'g1-roof-barrel-grass';
const G1_IDS = ['g1-roof-barrel-grass', 'g1-roof-grass-barrel', 'g1-barrel-roof-grass', 'g1-barrel-grass-roof', 'g1-grass-roof-barrel', 'g1-grass-barrel-roof', 'g1-pair-roof-barrel', 'g1-pair-barrel-grass'];

/** Every check a g1 run feeds (§9.3 G1, G8, G10; §9.5 K09, K10, render size; the movement and contact measures). */
function roostChecks(run) {
  const g15 = C.g15(run, F.kit, F.scene);
  return [C.runEnded(run), ...Object.values(C.g1(run, F.kit)), C.g8Replay(run, F.RC), C.g8Events(run), C.g10View(run, F.kit, F.scene), C.k09Still(run, F.world), C.k10Chalking(run, F.kit), C.k10Timings(run, F.kit), C.g14Frames(run, F.kit, F.scene, F.g14), C.g14BelowGround(run, F.kit, F.scene), g15.visPoints, g15.feet, C.renderSize(run, F.kit)];
}

test('a g1 run passes G1, G8 replay and events, G10 view, K09, K10, the movement and contact measures and the render size', async () => {
  const [g1] = await onPorts([(port) => mockRun(G1_ROUTE, { port })]);
  ok(g1);
  for (const c of roostChecks(g1.run)) assert.ok(c.pass, told(c, g1));
  const parts = C.g1(g1.run, F.kit);
  assert.deepEqual(Object.keys(parts), ['done', 'reached', 'fill', 'full', 'tallyEnd', 'order']);
  // the seven runaways, each reached its own way: the roof pair from the roof after a climb, gearling.06 at the
  // barrel, the long-grass four walked near
  const ways = parts.reached.info.ways;
  assert.equal(Object.keys(ways).length, 7, JSON.stringify(ways));
  for (const id of F.kit.ids.groups.roof) assert.ok(ways[id].on_roof && ways[id].climbed, `${id}: ${JSON.stringify(ways[id])}`);
  assert.equal(typeof ways['gearling.06'].at_barrel_frame, 'number');
  assert.equal(C.k10Chalking(g1.run, F.kit).info.perches, 7, 'seven perch events chalked');
  assert.equal(C.k10Timings(g1.run, F.kit).info.counts, 1, 'one count');
  // ten Gearlings followed and went home through roost-core, which the build calls only through its interface
  const homes = g1.run.events.filter((e) => e.type === 'roost-core-call' && e.call === 'goHome' && e.answer?.ok);
  assert.ok(homes.length > 0);
  assert.equal(g1.run.events.filter((e) => e.type === 'perch').length, 7);
  const calls = new Set(g1.run.events.filter((e) => e.type === 'roost-core-call').map((e) => e.call));
  for (const c of calls) assert.ok(F.roostCalls.includes(c), `${c} is in roost_core.interface (${F.roostCalls})`);
  // the 1.0.0 state: Tassel's position and tail, the tally's marks and number, no line
  const last = g1.run.state.filter((x) => x.s?.started).at(-1).s;
  assert.deepEqual(Object.keys(last.tassel).sort(), ['position', 'tail']);
  assert.deepEqual(Object.keys(last.tally).sort(), ['marks', 'number']);
  assert.equal('line' in last, false);
  g1.remove();
});

test("G1's other runs: the seven other orders at the top tier and g1-roof-barrel-grass at the lowest each pass every check a g1 run feeds", async () => {
  const jobs = [...G1_IDS.filter((id) => id !== G1_ROUTE).map((id) => ({ id, query: {} })), { id: G1_ROUTE, query: { tier: 'lowest' }, label: `${G1_ROUTE}-lowest` }];
  const runs = await onPorts(jobs.map((j) => (port) => mockRun(j.id, { port, query: j.query, label: j.label ?? j.id })));
  runs.forEach((r, i) => {
    ok(r);
    for (const c of roostChecks(r.run)) assert.ok(c.pass, `${jobs[i].label ?? jobs[i].id}: ${told(c, r)}`);
    assert.equal(r.run.events.filter((e) => e.type === 'perch').length, 7, jobs[i].id);
  });
  const lowest = runs.at(-1);
  assert.deepEqual(C.renderSize(lowest.run, F.kit).info.sizes, [`${F.kit.n.render_low_w}x${F.kit.n.render_low_h}`]);
  for (const r of runs) r.remove();
});

test("tally-lag and tally-wrong fail K10's chalking part, skip-chime G1's order, and roof-from-ground G1's reached", async () => {
  // [fault, the check it fails, what its failure says, the G1 parts it leaves passing]
  const faults = [
    ['tally-lag', (r) => C.k10Chalking(r.run, F.kit), /came \d+ ms after it|before the next perch event/, ['done', 'reached', 'fill', 'full', 'tallyEnd', 'order']],
    ['tally-wrong', (r) => C.k10Chalking(r.run, F.kit), /the tally shows 5 marks and the number 4/, ['done', 'reached', 'fill', 'full', 'tallyEnd', 'order']],
    ['skip-chime', (r) => C.g1(r.run, F.kit).order, /chimes, bell and cheer came as/, ['done', 'reached', 'fill', 'full', 'tallyEnd']],
    ['roof-from-ground', (r) => C.g1(r.run, F.kit).reached, /not on the roof's walkable part/, ['done', 'fill', 'full', 'tallyEnd', 'order']],
  ];
  const runs = await onPorts(faults.map(([fault]) => (port) => mockRun(G1_ROUTE, { port, query: { 'm1-fault': fault }, label: fault })));
  runs.forEach((r, i) => {
    ok(r);
    const [fault, check, says, passing] = faults[i];
    const c = check(r);
    assert.equal(c.pass, false, `${fault}: ${told(c, r)}`);
    assert.ok(c.fails.some((f) => says.test(f)), `${fault}: ${told(c, r)}`);
    // the parts the fault doesn't touch still pass
    const g1 = C.g1(r.run, F.kit);
    for (const k of passing) assert.ok(g1[k].pass, `${fault}: ${told(g1[k], r)}`);
    if (fault === 'skip-chime' || fault === 'roof-from-ground') assert.ok(C.k10Chalking(r.run, F.kit).pass, `${fault}: ${told(C.k10Chalking(r.run, F.kit), r)}`);
    assert.ok(C.g8Replay(r.run, F.RC).pass, `${fault}: ${told(C.g8Replay(r.run, F.RC), r)}`);
  });
  // roof-from-ground: the roof pair, and only they, followed from the ground
  const reached = C.g1(runs[3].run, F.kit).reached;
  assert.deepEqual(reached.fails.map((f) => f.split(' ')[0]).sort(), [...F.kit.ids.groups.roof].sort(), told(reached, runs[3]));
  for (const r of runs) r.remove();
});

test('hide-player fails G10 view', async () => {
  const [hide] = await onPorts([(port) => mockRun(G1_ROUTE, { port, query: { 'm1-fault': 'hide-player' }, label: 'hide-player' })]);
  ok(hide);
  const view = C.g10View(hide.run, F.kit, F.scene);
  assert.equal(view.pass, false, told(view, hide));
  assert.ok(view.fails.some((f) => /show none of the player/.test(f)), told(view, hide));
  hide.remove();
});
