// The rest of the probe's sequences on the mock build (kit/harness/DESIGN.md §5.7, §9.3, §9.5, §11, §14): the
// builder check finds the whole hook; G2's, G3's and G12's runs and k14-pointing pass their gates' checks and
// K14's measured parts; every capture route, and R7, R8 and R9 as check runs, plays to its end and passes the
// every-frame checks (G8's replay, G14, G15, the captions, K13, K19, the render size), R5 passes K14, R9's last
// 15 s pass G5's on-screen part, R7 passes K10's timings, and the check runs pass G10's view; and the
// measured jobs no other test plays, download and gpu-r9-lowest, play through with their window checks.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { fixtures, mockRun, ok, onPorts, told } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

/** The checks every no-fault check or capture run passes, whatever its sequence. */
function everyFrame(r) {
  const g15 = C.g15(r.run, F.kit, F.scene);
  const cp = C.captions(r.run, F.kit);
  const k19 = C.k19(r.run, F.kit);
  return [C.runEnded(r.run), C.g8Replay(r.run, F.RC), C.g14Frames(r.run, F.kit, F.scene, F.g14), C.g14BelowGround(r.run, F.kit, F.scene), g15.visPoints, g15.feet, cp.when, cp.style, cp.box, C.k13(r.run, F.kit, F.world), k19.overlap, k19.whole, k19.turns, C.renderSize(r.run, F.kit)];
}

test('builder-check finds every hook function, state field and event in its shape, and the marks', async () => {
  const [plain, lowest] = await onPorts([(port) => mockRun('builder-check', { port, query: { 'm1-setup': 'at-roost' } }), (port) => mockRun('builder-check', { port, query: { tier: 'lowest' }, label: 'builder-check-lowest' })]);
  for (const r of [ok(plain), ok(lowest)]) {
    assert.ok(C.runEnded(r.run).pass, told(C.runEnded(r.run), r));
    const bc = r.end.summary.builder_check;
    assert.equal(bc.hook.ok, true, JSON.stringify(bc.hook).slice(0, 1500));
    assert.equal(bc.hook.version, F.kit.hook_version);
    assert.deepEqual(bc.hook.missing, []);
    assert.equal(bc.marks.ok, true, JSON.stringify(bc.marks));
    assert.ok(bc.frames.n > 100, JSON.stringify(bc.frames));
  }
  assert.deepEqual(plain.end.summary.builder_check.setup, { name: 'at-roost', ok: true });
  assert.deepEqual(C.renderSize(lowest.run, F.kit).info.sizes, [`${F.kit.n.render_low_w}x${F.kit.n.render_low_h}`]);
  plain.remove();
  lowest.remove();
});

test("G2's, G3's and G12's runs and k14-pointing pass their checks and the every-frame checks", async () => {
  const ids = ['g12-decline', 'g12-ladder', 'g2-keys', 'g2-pad', 'g2-touch', 'g2-targets', 'g3-skip', 'g12-merge', 'k14-pointing'];
  const runs = await onPorts(ids.map((id) => (port) => mockRun(id, { port })));
  const by = Object.fromEntries(ids.map((id, i) => [id, ok(runs[i])]));
  const goals = F.bot.k14_spots.map((s) => s.goal);
  const own = {
    'g2-keys': [C.g2Device(by['g2-keys'].run, 'keys')],
    'g2-pad': [C.g2Device(by['g2-pad'].run, 'pad'), C.g3NoCamera(by['g2-pad'].run, F.kit)],
    'g2-touch': [C.g2Device(by['g2-touch'].run, 'touch')],
    'g2-targets': [C.g2Targets(by['g2-targets'].run, F.kit)],
    'g3-skip': [C.g3Skip(by['g3-skip'].run, F.kit)],
    'g12-ladder': [C.g12(by['g12-ladder'].run, F.kit, 'ladder')],
    'g12-merge': [C.g12(by['g12-merge'].run, F.kit, 'merge')],
    'g12-decline': [C.g12(by['g12-decline'].run, F.kit, 'decline')],
    'k14-pointing': [C.k14(by['k14-pointing'].run, F.kit, goals)],
  };
  for (const id of ids) {
    for (const c of [...own[id], ...everyFrame(by[id])]) assert.ok(c.pass, `${id}: ${told(c, by[id])}`);
  }
  // the G2 and G3 runs read the same data the report unit's checks read: the summary the probe posts
  assert.equal(by['g2-targets'].end.summary.g2_targets.taps.length, 1 + 2 * (F.kit.inputs.touch.length - 1));
  assert.equal(own['k14-pointing'][0].info.calls, goals.length);
  for (const r of runs) r.remove();
});

test('every capture route, and R7, R8 and R9 as check runs, play to their end and pass the every-frame checks, K14 on R5, G5 on R9, K10 on R7 and G10 view', async () => {
  const ids = F.kit.ids.routes;
  assert.equal(ids.length, 9);
  const jobs = [
    // the long ones first, so the four ports stay busy
    ...['R7-playthrough', 'R8-help', 'R9-busiest'].map((id) => ({ id, query: { 'm1-mode': 'check' }, label: `${id}-check`, check: true })),
    ...ids.map((id) => ({ id, query: id.startsWith('R6') ? { tier: 'lowest' } : {}, label: id, check: false })),
  ];
  const runs = await onPorts(jobs.map((j) => (port) => mockRun(j.id, { port, query: j.query, label: j.label, ms: 600_000 })));
  runs.forEach((r, i) => {
    const j = jobs[i];
    ok(r);
    const own = [];
    if (j.id === 'R5-tassel') own.push(C.k14(r.run, F.kit, [F.routes[j.id].expected.ask_way_goal], { stepped: !j.check }));
    if (j.id === 'R9-busiest') own.push(C.g5OnScreen(r.run, 'R9-last15'));
    if (j.id === 'R7-playthrough') own.push(C.k10Timings(r.run, F.kit));
    if (j.check) own.push(C.g10View(r.run, F.kit, F.scene));
    for (const c of [...own, ...everyFrame(r)]) assert.ok(c.pass, `${j.label}: ${told(c, r)}`);
  });
  for (const r of runs) r.remove();
});

test('the measured jobs no other test plays, download and gpu-r9-lowest, play through with their window checks', async () => {
  // one at a time: G4's shares are frame timing
  const [download, lowest] = await onPorts(
    [(port) => mockRun('download', { port, query: { 'm1-hz': 60 } }), (port) => mockRun('gpu-r9-lowest', { port, query: { tier: 'lowest', 'm1-hz': 60 }, more: { repeats: 1 }, ms: 600_000 })],
    1,
  );
  ok(download);
  for (const c of [C.runEnded(download.run), C.firstPlay(download.run, F.kit)]) assert.ok(c.pass, told(c, download));
  const w = download.end.summary.window;
  assert.equal(w.at, 'load', JSON.stringify(w));
  assert.ok(w.raf_hz > 59 && w.raf_hz < 61, JSON.stringify(w));
  ok(lowest);
  assert.ok(C.runEnded(lowest.run).pass, told(C.runEnded(lowest.run), lowest));
  const phases = [...new Set(lowest.run.phases.filter((p) => p.edge === 'start').map((p) => p.name))];
  assert.deepEqual(phases, ['R9-busiest#1', 'R9-last15#1']);
  for (const phase of phases) {
    const g4 = C.g4Shares(lowest.run, F.kit, phase);
    assert.ok(g4.pass, `${phase}: ${told(g4, lowest)}`);
  }
  download.remove();
  lowest.remove();
});
