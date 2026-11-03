// The roost on the mock build (kit/harness/DESIGN.md §9.3, §9.5, §11, §14): every g1 run, the eight orders at
// the top tier and g1-roof-barrel-grass at the lowest (G1's runs), passes G1, G8's replay and events, G10's
// view, the captions, K10's timings, K13, K19, G14's every-frame tests, G15 and the render size; each tally
// and chime fault fails its G1 clause; hide-player fails G10's view, caption-style the captions' style, and
// no-pause K13 (a jump pressed while Tassel speaks, during g12-ladder's help ladder).
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { fixtures, mockRun, ok, onPorts, told } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

/**
 * A beforeGoto that presses Space once, as a person would, while a Tassel line plays and the player stands
 * on the ground; record.pressed says when.
 */
function jumpWhileTasselSpeaks(record) {
  return async (page) => {
    void (async () => {
      for (let i = 0; i < 6000 && !record.pressed && !page.isClosed(); i++) {
        await new Promise((res) => setTimeout(res, 50));
        const st = await page.evaluate(() => (window.__m1 && window.__m1.state ? window.__m1.state() : null)).catch(() => null);
        if (st && st.started && st.line && /^line\.tassel\./.test(st.line.id ?? '') && st.player.grounded && !st.player.climbing) {
          await page.keyboard.press('Space').catch(() => {});
          record.pressed = { frame: st.frame, line: st.line.id };
        }
      }
    })();
  };
}

const G1_ROUTE = 'g1-roof-barrel-grass';
const G1_IDS = ['g1-roof-barrel-grass', 'g1-roof-grass-barrel', 'g1-barrel-roof-grass', 'g1-barrel-grass-roof', 'g1-grass-roof-barrel', 'g1-grass-barrel-roof', 'g1-pair-roof-barrel', 'g1-pair-barrel-grass'];

/** Every check a g1 run feeds (§9.3 G1, G8, G10, G14, G15; §9.5 captions, K10, K13, K19, render size). */
function roostChecks(run) {
  const g15 = C.g15(run, F.kit, F.scene);
  const cp = C.captions(run, F.kit);
  const k19 = C.k19(run, F.kit);
  return [C.runEnded(run), ...Object.values(C.g1(run, F.kit, F.scene)), C.g8Replay(run, F.RC), C.g8Events(run), C.g10View(run, F.kit, F.scene), cp.when, cp.style, cp.box, C.k10Timings(run, F.kit), C.k13(run, F.kit, F.world), k19.overlap, k19.whole, k19.turns, C.g14Frames(run, F.kit, F.scene, F.g14), C.g14BelowGround(run, F.kit, F.scene), g15.visPoints, g15.feet, C.renderSize(run, F.kit)];
}

test('a g1 run passes G1, G8 replay and events, G10 view, the captions, K10, K13, K19, G14, G15 and the render size; a jump pauses a Tassel line', async () => {
  const space = {};
  const [g1, ladder] = await onPorts([(port) => mockRun(G1_ROUTE, { port }), (port) => mockRun('g12-ladder', { port, beforeGoto: jumpWhileTasselSpeaks(space) })]);
  ok(g1);
  for (const c of roostChecks(g1.run)) assert.ok(c.pass, told(c, g1));
  assert.equal(Object.keys(C.g1(g1.run, F.kit, F.scene)).length, 10);
  assert.ok(C.captions(g1.run, F.kit).style.info.shown > 0, 'captions showed');
  assert.equal(C.k10Timings(g1.run, F.kit).info.groups, 3, 'three groups found');
  // the intro and the three found lines end before done; the cheer starts at done, and the run can end inside it
  assert.ok(C.k19(g1.run, F.kit).whole.info.judged >= 4, `the lines were judged whole (${JSON.stringify(C.k19(g1.run, F.kit).whole.info)})`);
  // ten Gearlings followed and went home through roost-core
  const homes = g1.run.events.filter((e) => e.type === 'roost-core-call' && e.call === 'goHome' && e.answer?.ok);
  assert.ok(homes.length > 0);
  assert.equal(g1.run.events.filter((e) => e.type === 'perch').length, 7);
  ok(ladder);
  assert.ok(space.pressed, `Space was pressed while Tassel spoke (${ladder.said()})`);
  const k19 = C.k19(ladder.run, F.kit);
  for (const c of [C.runEnded(ladder.run), C.k13(ladder.run, F.kit, F.world), C.g8Replay(ladder.run, F.RC), C.g12(ladder.run, F.kit, 'ladder'), k19.overlap, k19.whole, k19.turns]) assert.ok(c.pass, told(c, ladder));
  const jump = ladder.run.events.find((e) => e.type === 'jump-start' && e.frame > space.pressed.frame);
  assert.ok(jump, 'the press jumped');
  const pause = ladder.run.events.find((e) => e.type === 'line-pause' && e.line === space.pressed.line && e.frame >= jump.frame);
  assert.ok(pause && pause.frame === jump.frame, `the line paused in the jump's frame (${JSON.stringify(pause)} vs ${jump.frame})`);
  assert.ok(ladder.run.events.some((e) => e.type === 'line-resume' && e.line === space.pressed.line && e.frame > jump.frame), 'and resumed after it');
  // the help ladder: Tassel's help level climbs, and state() shows the last one
  const levels = ladder.run.events.filter((e) => e.type === 'help-level').map((e) => e.level);
  assert.ok(levels.length >= 2 && levels.every((l, i) => i === 0 || l > levels[i - 1]), `help levels ${levels}`);
  const lastState = ladder.run.state.filter((x) => x.s).at(-1).s;
  assert.equal(lastState.tassel.help_level, levels.at(-1));
  g1.remove();
  ladder.remove();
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

test('tally-lag, tally-wrong, tally-lost and skip-chime each fail their G1 clause', async () => {
  const faults = [
    ['tally-lag', 'tallyEvents'],
    ['tally-wrong', 'marksNumber'],
    ['tally-lost', 'instances'],
    ['skip-chime', 'order'],
  ];
  const runs = await onPorts(faults.map(([fault]) => (port) => mockRun(G1_ROUTE, { port, query: { 'm1-fault': fault }, label: fault })));
  runs.forEach((r, i) => {
    ok(r);
    const [fault, clause] = faults[i];
    const g1 = C.g1(r.run, F.kit, F.scene);
    assert.equal(g1[clause].pass, false, `${fault}: ${told(g1[clause], r)}`);
    // the clauses the fault doesn't touch still pass
    for (const k of ['done', 'fill', 'distinct']) assert.ok(g1[k].pass, `${fault}: ${told(g1[k], r)}`);
    assert.ok(C.g8Replay(r.run, F.RC).pass, `${fault}: ${told(C.g8Replay(r.run, F.RC), r)}`);
  });
  for (const r of runs) r.remove();
});

test('hide-player fails G10 view, caption-style fails the captions style, and no-pause fails K13', async () => {
  const space = {};
  const [hide, style, noPause] = await onPorts([
    (port) => mockRun(G1_ROUTE, { port, query: { 'm1-fault': 'hide-player' }, label: 'hide-player' }),
    (port) => mockRun(G1_ROUTE, { port, query: { 'm1-fault': 'caption-style' }, label: 'caption-style' }),
    (port) => mockRun('g12-ladder', { port, query: { 'm1-fault': 'no-pause' }, beforeGoto: jumpWhileTasselSpeaks(space), label: 'no-pause' }),
  ]);
  ok(hide);
  const view = C.g10View(hide.run, F.kit, F.scene);
  assert.equal(view.pass, false, told(view, hide));
  assert.ok(view.fails.some((f) => /show none of the player/.test(f)), told(view, hide));
  ok(style);
  const cp = C.captions(style.run, F.kit);
  assert.equal(cp.style.pass, false, told(cp.style, style));
  assert.ok(cp.style.fails.some((f) => /font-size is 24px/.test(f)), told(cp.style, style));
  assert.ok(cp.when.pass, told(cp.when, style));
  ok(noPause);
  assert.ok(space.pressed, `Space was pressed while Tassel spoke (${noPause.said()})`);
  const k13 = C.k13(noPause.run, F.kit, F.world);
  assert.equal(k13.pass, false, told(k13, noPause));
  assert.ok(k13.fails.some((f) => /during a jump/.test(f)), told(k13, noPause));
  for (const r of [hide, style, noPause]) r.remove();
});
