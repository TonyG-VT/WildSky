// The gate checks on made-up run folders that pass, fail and need the lead (DESIGN §9.3, §9.5): which runs count,
// G6's recoveries and device_loss_recovery, G8's golden and replay runs, G10's response read against its
// baseline, G14's and G15's contact on a made-up scene, the render size, the item-feeding checks that never end as
// needs-lead, and a gate the spec adds that no part of the harness judges.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { goldenJobCommand, loadRoostCore } from '../../report/golden-job.mjs';
import { expandRunDirs, loadRun, loadRunMeta } from '../../report/inputs.mjs';
import { runReport } from '../../report/report.mjs';
import { DEFAULT_SPEC } from '../../report/spec.mjs';
import { BUILD, endLine, gpuRun, intervals, madeUpWorld, readJson, scratch, stateLines, warmRun, writeKit, writeRun } from './fixtures.mjs';

let tmp;
before(() => {
  tmp = scratch('gates');
});
after(() => tmp?.remove());

const TEAM = 'build:\n  graphics_api:\n    chrome: WebGPU\n    safari: WebGPU\n';

async function setup(name, mutateKit = null) {
  const root = join(tmp.dir, name);
  const kit = await writeKit(root, mutateKit);
  const team = join(root, 'm1-report.yaml');
  writeFileSync(team, TEAM);
  const runs = join(root, 'runs');
  mkdirSync(join(runs, BUILD), { recursive: true });
  const out = join(root, 'out');
  const report = (extra = {}) => runReport({ build: BUILD, runDirs: [join(runs, BUILD)], teamReport: team, allowTest: true, out, kitData: kit.path, judging: null, log: () => {}, ...extra });
  const gate = (id) => readJson(join(out, 'gates', `${id}.json`));
  const checkOf = (id, checkId) => gate(id).checks.find((c) => c.id === checkId) ?? null;
  return { root, runs, kit, team, out, report, gate, checkOf };
}

const visAround = (p) => [[p[0] + 0.2, p[1] + 0.5, p[2]], [p[0] - 0.2, p[1] + 0.5, p[2]], [p[0], p[1] + 1.0, p[2] + 0.2], [p[0], p[1] + 1.0, p[2] - 0.2]];

/** A check run in Chrome whose player walks along z = 12 from x = 0 toward the post, ending at endX. */
function walkRun(s, { sequence = 'g1-roof-barrel-grass', endX = -1.4, sinkAt = null, visInPostAt = null } = {}) {
  const count = 60;
  const state = stateLines(count, (i) => {
    const x = (endX * i) / (count - 1);
    const p = [x, i === sinkAt ? -0.05 : 0, 12];
    const vis = i === visInPostAt ? [[-2.0, 0.6, 12], ...visAround(p).slice(1)] : visAround(p);
    return { player: { position: p, facing: -90, grounded: true, climbing: false, velocity: [0, 0, 0] }, vis_points: vis, render_size: [1920, 1080], tier: 'top' };
  });
  return writeRun(s.runs, { job: 'check', sequence, kit: s.kit, mode: 'check' }, { 'probe/state.ndjson': state, 'probe/end.ndjson': [endLine({ sequence, mode: 'check' })] });
}

// ---- which runs count -------------------------------------------------------------------------------------------

describe('which runs count', () => {
  test('a void run never counts, and the latest run of a slot does', async () => {
    const s = await setup('select');
    walkRun(s, { sequence: 'g15-close', endX: -2.0 }); // into the post: fails
    writeRun(s.runs, { job: 'check', sequence: 'g15-close', kit: s.kit, result: 'void', why: 'other-work: 40% of the machine' }, {});
    walkRun(s, { sequence: 'g15-close', endX: -1.4 }); // the latest that isn't void: passes
    writeRun(s.runs, { job: 'check', sequence: 'g15-close', kit: s.kit, result: 'void', why: 'harness: a crash' }, {});
    writeFileSync(join(s.root, 'world.json'), JSON.stringify(madeUpWorld()));
    const res = await s.report({ standInScene: join(s.root, 'world.json') });
    const g14 = s.gate('G14-movement');
    const feet = g14.checks.filter((c) => c.id === 'g15-close chrome: feet in solids');
    assert.equal(feet.length, 1);
    assert.equal(feet[0].result, 'pass');
    assert.equal(res.code, 3);
  });

  test('a slot whose every run is void is reported, and the report exits 3', async () => {
    const s = await setup('void');
    writeRun(s.runs, { job: 'check', sequence: 'g3-skip', kit: s.kit, result: 'void', why: 'harness: a crash' }, {});
    const res = await s.report();
    const reruns = readJson(join(s.out, 'reruns.json'));
    assert.equal(reruns.void_slots.length, 1);
    assert.match(reruns.void_slots[0].slot, /^check\|g3-skip\|chrome\|top/);
    assert.equal(res.code, 3);
  });

  test("test runs count only with --allow-test, and another build's runs are left out", async () => {
    const s = await setup('tests');
    walkRun(s);
    writeRun(s.runs, { job: 'check', sequence: 'g3-skip', kit: s.kit, build: 'other' }, {});
    await assert.rejects(s.report({ allowTest: false }), /test runs .* only with --allow-test/);
    const res = await s.report({ runDirs: [join(s.runs, BUILD), join(s.runs, 'other')] });
    assert.ok(res.problems.some((p) => /1 run folder\(s\) belong to other builds/.test(p)));
  });
});

// ---- G6: the losses and device_loss_recovery ---------------------------------------------------------------------------

function lossRun(s, { browser = 'chrome', moment = 'follow', way = 'in-page', afterMs = 800, newText = null, perchAfter = 'perch.01' } = {}) {
  const roost = (perch) => ({
    player: { position: [0, 0, 0], safe: true },
    gearlings: [{ id: 'gearling.01', state: 'perched', perch }],
    tally: { marks: 1, number: 1 },
    roost_core: { gearlings: [{ id: 'gearling.01', group: 'home', state: 'perched', perch }] },
  });
  const url = 'https://localhost:9459/index.html?route=g6-loss-follow';
  const files = {
    'probe/env.ndjson': [{ url, nav_type: 'navigate', load: 1, inner: [1600, 900], dpr: 2 }],
    'probe/events.ndjson': [{ type: 'device-lost', frame: 40, time_ms: 2000 }],
    'probe/end.ndjson': [endLine({ sequence: `g6-loss-${moment}`, mode: 'check', loss: { probes: 3 } })],
  };
  const before = { edge: 'before', wall: 1000, n: 10, s: roost('perch.01'), text: 'Aetherwild help' };
  const lost = { edge: 'lost', wall: 2000, n: 20 };
  const live = { edge: 'live', wall: 2000 + afterMs, n: 30 };
  const afterEdge = { edge: 'after', wall: 2000 + afterMs + 200, n: 40, s: roost(perchAfter), text: newText ? `Aetherwild help ${newText}` : 'Aetherwild help' };
  if (way === 'in-page') files['probe/loss.ndjson'] = [before, lost, live, afterEdge];
  else if (way === 'reload') {
    files['probe/loss.ndjson'] = [before, lost];
    files['probe/env.load2.ndjson'] = [{ url, nav_type: 'reload', load: 2, inner: [1600, 900], dpr: 2 }];
    files['probe/loss.load2.ndjson'] = [{ ...live, n: 5 }, { ...afterEdge, n: 15 }];
  } else files['probe/loss.ndjson'] = [before, lost, { edge: 'gave-up', wall: 9000, n: 90 }];
  return writeRun(s.runs, { job: 'check', sequence: `g6-loss-${moment}`, browser, kit: s.kit, mode: 'check' }, files);
}

describe('G6: losses, recoveries and device_loss_recovery', () => {
  test('in the page, by a reload, or never: each recorded with its seconds and way, with no limit on the time', async () => {
    const s = await setup('g6');
    lossRun(s, { browser: 'chrome', moment: 'follow', way: 'in-page', afterMs: 800 });
    lossRun(s, { browser: 'webkit', moment: 'follow', way: 'reload', afterMs: 1500 });
    lossRun(s, { browser: 'chrome', moment: 'chimes', way: 'none' });
    const res = await s.report();
    const rec = res.measured.device_loss_recovery;
    assert.deepEqual(rec.chrome.follow, { seconds: 0.8, way: 'in-page' });
    assert.deepEqual(rec.webkit.follow, { seconds: 1.5, way: 'reload' });
    assert.deepEqual(rec.chrome.chimes, { seconds: null, way: 'none' });
    assert.equal(s.checkOf('G6-stability', 'chrome g6-loss-follow: recovery').result, 'pass');
    assert.equal(s.checkOf('G6-stability', 'webkit g6-loss-follow: recovery').result, 'pass');
    const never = s.checkOf('G6-stability', 'chrome g6-loss-chimes: recovery');
    assert.equal(never.result, 'fail');
    assert.match(never.why[0], /never recovered/);
    // the screenshot at live is the lead's to pass
    assert.equal(s.checkOf('G6-stability', 'chrome g6-loss-follow: no-error-shown').result, 'needs-lead');
    assert.equal(s.gate('G6-stability').result, 'fail');
  });

  test('a test run shortened by --test-overrides is held to the loss wait it was served', async () => {
    const s = await setup('g6-short');
    const short = (r) => {
      const kitPath = join(r.dir, 'kit-data.json');
      const k = JSON.parse(readFileSync(kitPath, 'utf8'));
      k.n.loss_wait_ms = 20000;
      writeFileSync(kitPath, JSON.stringify(k));
    };
    short(lossRun(s, { browser: 'chrome', moment: 'chimes', way: 'none' }));
    short(lossRun(s, { browser: 'chrome', moment: 'follow', way: 'in-page', afterMs: 25000 }));
    lossRun(s, { browser: 'webkit', moment: 'follow', way: 'in-page', afterMs: 25000 });
    await s.report();
    const never = s.checkOf('G6-stability', 'chrome g6-loss-chimes: recovery');
    assert.equal(never.result, 'fail');
    assert.match(never.why[0], /never recovered \(way none\) within 20000 ms/);
    const late = s.checkOf('G6-stability', 'chrome g6-loss-follow: recovery');
    assert.equal(late.result, 'fail');
    assert.match(late.why[0], /recovered 25000 ms after the loss/);
    // a run served the kit's own wait is held to it
    assert.equal(s.checkOf('G6-stability', 'webkit g6-loss-follow: recovery').result, 'pass');
  });

  test('new words on the screen, or a perched Gearling moved, fail the loss', async () => {
    const s = await setup('g6-bad');
    lossRun(s, { browser: 'chrome', moment: 'follow', newText: 'GPU error' });
    lossRun(s, { browser: 'webkit', moment: 'follow', perchAfter: 'perch.02' });
    await s.report();
    const shown = s.checkOf('G6-stability', 'chrome g6-loss-follow: no-error-shown');
    assert.equal(shown.result, 'fail');
    assert.match(shown.why[0], /new visible text after the loss: GPU error/);
    const moved = s.checkOf('G6-stability', 'webkit g6-loss-follow: roost-unchanged');
    assert.equal(moved.result, 'fail');
    assert.match(moved.why.join(' '), /the perched Gearlings changed/);
  });
});

// ---- G6: the soak, with lines playing ---------------------------------------------------------------------------------

/**
 * A soak's events (the warm fixture's soak runs from 1000 ms on the page's clock): a new roost, the intro said and
 * started, and the roof group found, its found line asked for found_line_ms later and started. `drop` leaves out
 * events by name: 'starts' (every line-start), 'found-say' (the found line's say and its line-start).
 */
function soakEvents(kit, { drop = [] } = {}) {
  const found = kit.data.ids.lines.find((l) => /\.found-roof$/.test(l));
  const intro = kit.data.ids.lines.find((l) => /\.intro$/.test(l));
  const wait = kit.data.n.found_line_ms;
  const ev = (frame, time_ms, e) => ({ frame, time_ms, t: time_ms - 1000, ...e });
  const out = [
    ev(2, 1016.667, { type: 'roost-core-call', call: 'createRoost', args: [], answer: {} }),
    ev(10, 1150, { type: 'roost-core-call', call: 'say', args: [intro], answer: { starts_at: 150 } }),
    ev(10, 1150, { type: 'line-start', line: intro, name: 'starts' }),
    ev(40, 1650, { type: 'roost-core-call', call: 'landed', args: [], answer: { found: 'roof' } }),
    ev(40 + Math.round(wait / 16.667), 1650 + wait, { type: 'roost-core-call', call: 'say', args: [found], answer: { starts_at: 650 + wait }, name: 'found-say' }),
    ev(40 + Math.round(wait / 16.667), 1650 + wait, { type: 'line-start', line: found, name: 'found-say' }),
  ];
  return out.filter((e) => !drop.some((d) => e.name === d || (d === 'starts' && e.type === 'line-start'))).map(({ name, ...e }) => e);
}

describe('G6: the soak runs with lines playing', () => {
  const steady = () => ({ r7: intervals(30), r9: intervals(30) });
  // a test run's soak is held to the soak_ms it was served (runN)
  const served = (s, ms) => {
    const k = structuredClone(s.kit.data);
    k.n.soak_ms = ms;
    return k;
  };

  test('a soak whose lines start passes; say answers with starts_at and no line-start fail, naming the frames', async () => {
    const s = await setup('g6-lines');
    warmRun(s.runs, s.kit, { reps: [steady()], soakMs: 4000, served: served(s, 4000), events: soakEvents(s.kit) });
    warmRun(s.runs, s.kit, { browser: 'safari', reps: [steady()], soakMs: 4000, served: served(s, 4000), events: soakEvents(s.kit, { drop: ['starts'] }) });
    await s.report();
    const good = s.checkOf('G6-stability', 'chrome warm: soak lines');
    assert.equal(good.result, 'pass', JSON.stringify(good.why));
    assert.deepEqual([good.values.line_starts, good.values.starts_given, good.values.groups_found], [2, 2, 1]);
    assert.equal(s.checkOf('G6-stability', 'chrome warm: soak').result, 'pass');
    const bad = s.checkOf('G6-stability', 'safari warm: soak lines');
    assert.equal(bad.result, 'fail');
    const why = bad.why.join(' | ');
    assert.match(why, /frame 10: roost-core's say answer for line\.rafi\.roost\.intro started 1 line\(s\) with no line-start event/);
    assert.match(why, /no line started during the soak/);
    // the soak itself (one load, no crash, the whole time) still passes: the lines are their own check
    assert.equal(s.checkOf('G6-stability', 'safari warm: soak').result, 'pass');
  });

  test("a group found with no found line asked for fails, unless the soak's end comes first", async () => {
    const s = await setup('g6-found');
    warmRun(s.runs, s.kit, { reps: [steady()], soakMs: 4000, served: served(s, 4000), events: soakEvents(s.kit, { drop: ['found-say'] }) });
    // the soak ends 300 ms after the landing: before found_line_ms and a frame, so the missing line is excused
    warmRun(s.runs, s.kit, { browser: 'safari', reps: [steady()], soakMs: 950, served: served(s, 950), events: soakEvents(s.kit, { drop: ['found-say'] }) });
    await s.report();
    const bad = s.checkOf('G6-stability', 'chrome warm: soak lines');
    assert.equal(bad.result, 'fail');
    assert.match(bad.why.join(' | '), /frame 40: the roof group was found and no found line was asked for/);
    const cut = s.checkOf('G6-stability', 'safari warm: soak lines');
    assert.equal(cut.result, 'pass', JSON.stringify(cut.why));
    assert.equal(cut.values.excused.found_lines, 1);
  });
});

// ---- G8: golden and replay ------------------------------------------------------------------------------------------

describe('G8: the golden cases in the build and in roost-core', () => {
  let core;
  before(async () => {
    const r = await loadRoostCore();
    assert.ok(r.core, `roost-core loads in Node (${r.why})`);
    core = r.core;
  });

  async function goldenSetup(name) {
    const s = await setup(name);
    const jobPath = join(s.root, 'job.json');
    await goldenJobCommand({ build: BUILD, runDirs: [join(s.runs, BUILD)], out: jobPath, loadRun, expandRunDirs, loadRunMeta });
    const job = readJson(jobPath);
    return { ...s, job, jobPath };
  }

  function goldenRun(s, { browser, result }) {
    const g = writeRun(s.runs, { job: 'golden', sequence: 'golden', browser, kit: s.kit, job_file: s.jobPath, mode: 'measure' }, {
      'probe/golden.ndjson': [result],
      'probe/end.ndjson': [endLine({ sequence: 'golden', golden: { job: s.job.id, cases: result.cases.length } })],
    });
    return g;
  }
  function replayRun(s, { browser, of, result }) {
    return writeRun(s.runs, { job: 'golden', sequence: 'replay', browser, kit: s.kit, replay_of: of }, {
      'probe/golden.ndjson': [result],
      'probe/end.ndjson': [endLine({ sequence: 'replay', golden: { job: s.job.id, cases: result.cases.length } })],
    });
  }

  test("a build that answers as roost-core does passes, and the replay through roost-core matches", async () => {
    const s = await goldenSetup('g8-pass');
    const right = { ...core.runJob(s.job), impl: { name: 'the build', version: '1' } };
    for (const b of ['chrome', 'webkit', 'firefox']) {
      const g = goldenRun(s, { browser: b, result: right });
      replayRun(s, { browser: b, of: g.id, result: core.runJob(s.job) });
    }
    await s.report();
    for (const b of ['chrome', 'webkit', 'firefox']) {
      assert.equal(s.checkOf('G8-math', `${b} golden: golden`).result, 'pass');
      const rep = s.checkOf('G8-math', `${b} replay: replay`);
      assert.equal(rep.result, 'pass');
      assert.equal(rep.values.impl, 'roost-core');
      assert.equal(rep.values.compared, s.job.cases.length);
    }
  });

  test('one wrong answer fails the golden run; a replay that ran something else fails the replay', async () => {
    const s = await goldenSetup('g8-fail');
    const wrong = structuredClone(core.runJob(s.job));
    const c = wrong.cases.find((x) => x.answers.length);
    c.answers[0] = { ok: false, made_up: true };
    const g = goldenRun(s, { browser: 'chrome', result: wrong });
    replayRun(s, { browser: 'chrome', of: g.id, result: { ...core.runJob(s.job), impl: { name: 'a copy', version: '0' } } });
    await s.report();
    const gold = s.checkOf('G8-math', 'chrome golden: golden');
    assert.equal(gold.result, 'fail');
    assert.match(gold.why.join(' '), new RegExp(`${c.name} step 0`));
    const rep = s.checkOf('G8-math', 'chrome replay: replay');
    assert.equal(rep.result, 'fail');
    assert.match(rep.why.join(' '), /the replay ran a copy, not roost-core/);
  });
});

// ---- G10: the response, read against the baseline ---------------------------------------------------------------------

const KINDS = ['move', 'move', 'jump', 'jump', 'call', 'call'];

/** A g10-response or g10-baseline run with six presses (g10_inputs 2 in its served kit data). */
function g10Run(s, { sequence, browser = 'chrome', dead = [], signalIn = [] } = {}) {
  const none = sequence === 'g10-baseline';
  const pressAt = (k) => 20 + k * 10;
  const inputs = KINDS.map((kind, i) => ({ t: pressAt(i + 1) * 16.667, device: 'keys', action: kind, detail: { g10: kind, k: i + 1, frame: pressAt(i + 1), ...(none ? { none: true } : {}) }, after_frame: pressAt(i + 1) }));
  const events = [];
  const moved = new Map();
  KINDS.forEach((kind, i) => {
    const k = i + 1;
    const responds = (!none && !dead.includes(k)) || (none && signalIn.includes(k));
    if (!responds) return;
    if (kind === 'call') events.push({ type: 'ask-way', frame: pressAt(k) + 1, time_ms: 0 });
    else moved.set(pressAt(k) + 1, kind);
  });
  let x = 0;
  const state = stateLines(120, (i, frame) => {
    const kind = moved.get(frame);
    if (kind === 'move') x += 0.05;
    return { player: { position: [x, 0, 0], facing: 0, grounded: kind !== 'jump', velocity: [0, kind === 'jump' ? 3 : 0, 0] }, vis_points: visAround([x, 0, 0]) };
  });
  const served = structuredClone(s.kit.data);
  served.n.g10_inputs = 2;
  return writeRun(s.runs, { job: 'check', sequence, browser, kit: s.kit, kitServed: served, mode: 'check' }, {
    'probe/inputs.ndjson': inputs,
    'probe/events.ndjson': events,
    'probe/state.ndjson': state,
    'probe/end.ndjson': [endLine({ sequence, mode: 'check', g10: { presses: 6, none } })],
  });
}

describe('G10: each press shows in the next drawn frame, read against the no-op baseline', () => {
  test('every press answered: the response passes in Chrome and WebKit', async () => {
    const s = await setup('g10-pass');
    for (const b of ['chrome', 'webkit']) {
      g10Run(s, { sequence: 'g10-response', browser: b });
      g10Run(s, { sequence: 'g10-baseline', browser: b });
    }
    await s.report();
    for (const b of ['chrome', 'webkit']) {
      const c = s.checkOf('G10-feel', `${b}: the response`);
      assert.equal(c.result, 'pass', JSON.stringify(c.why));
      assert.deepEqual([c.values.presses, c.values.responded, c.values.wanted], [6, 6, 6]);
    }
  });

  test('a move that shows nothing fails; a no-op that shows the signal needs the lead', async () => {
    const s = await setup('g10-fail');
    g10Run(s, { sequence: 'g10-response', browser: 'chrome', dead: [2] });
    g10Run(s, { sequence: 'g10-baseline', browser: 'chrome' });
    g10Run(s, { sequence: 'g10-response', browser: 'webkit' });
    g10Run(s, { sequence: 'g10-baseline', browser: 'webkit', signalIn: [3] });
    await s.report();
    const chrome = s.checkOf('G10-feel', 'chrome: the response');
    assert.equal(chrome.result, 'fail');
    assert.match(chrome.why.join(' '), /press 2 \(move\) after drawn frame 40: nothing in the next drawn frame/);
    const webkit = s.checkOf('G10-feel', 'webkit: the response');
    assert.equal(webkit.result, 'needs-lead');
    assert.match(webkit.why.join(' '), /no-op 3 \(jump\) shows the same signal with no input/);
  });

  test('fewer presses than 3 × g10_inputs fail', async () => {
    const s = await setup('g10-few');
    g10Run(s, { sequence: 'g10-response', browser: 'chrome' });
    g10Run(s, { sequence: 'g10-baseline', browser: 'chrome' });
    // a response run whose served kit data asks for 3 a kind (9 presses) but sent 6
    const r = g10Run(s, { sequence: 'g10-response', browser: 'webkit' });
    const kitPath = join(r.dir, 'kit-data.json');
    const k = JSON.parse(readFileSync(kitPath, 'utf8'));
    k.n.g10_inputs = 3;
    writeFileSync(kitPath, JSON.stringify(k));
    g10Run(s, { sequence: 'g10-baseline', browser: 'webkit' });
    await s.report();
    const c = s.checkOf('G10-feel', 'webkit: the response');
    assert.equal(c.result, 'fail');
    assert.match(c.why.join(' '), /6 presses were sent, not 9/);
  });
});

// ---- G14 and G15: contact on a made-up scene -----------------------------------------------------------------------

describe('G14 and G15: the feet and the vis points against the scene', () => {
  test('a walk that stops short of the post passes; one into it fails both gates', async () => {
    const s = await setup('contact');
    writeFileSync(join(s.root, 'world.json'), JSON.stringify(madeUpWorld()));
    walkRun(s, { sequence: 'g1-roof-barrel-grass', endX: -1.4 });
    walkRun(s, { sequence: 'g1-roof-grass-barrel', endX: -2.0 });
    walkRun(s, { sequence: 'g1-barrel-roof-grass', endX: -1.0, sinkAt: 30, visInPostAt: 40 });
    await s.report({ standInScene: join(s.root, 'world.json') });
    assert.equal(s.checkOf('G14-movement', 'g1-roof-barrel-grass chrome: feet in solids').result, 'pass');
    assert.equal(s.checkOf('G14-movement', 'g1-roof-barrel-grass chrome: feet through solids').result, 'pass');
    assert.equal(s.checkOf('G15-contact', 'g1-roof-barrel-grass chrome: vis points in shapes').result, 'pass');
    assert.equal(s.checkOf('G15-contact', 'g1-roof-barrel-grass chrome: grounded feet').result, 'pass');
    const into = s.checkOf('G14-movement', 'g1-roof-grass-barrel chrome: feet in solids');
    assert.equal(into.result, 'fail');
    assert.match(into.why[0], /mm inside collision-post/);
    assert.equal(s.checkOf('G14-movement', 'g1-roof-grass-barrel chrome: feet through solids').result, 'fail');
    const sunk = s.checkOf('G14-movement', 'g1-barrel-roof-grass chrome: feet under the ground');
    assert.equal(sunk.result, 'fail');
    assert.match(sunk.why[0], /frame 31: the feet are 50\.0 mm under the ground's top/);
    const vis = s.checkOf('G15-contact', 'g1-barrel-roof-grass chrome: vis points in shapes');
    assert.equal(vis.result, 'fail');
    assert.match(vis.why[0], /frame 41: vis point 0 is 300\.0 mm inside collision-post/);
    assert.equal(s.checkOf('G15-contact', 'g1-barrel-roof-grass chrome: grounded feet').result, 'fail');
    assert.equal(s.gate('G14-movement').result, 'fail');
    assert.equal(s.gate('G15-contact').result, 'fail');
  });

  test("without a scene the contact checks need the lead and say what's missing", async () => {
    const s = await setup('no-scene');
    walkRun(s);
    const res = await s.report();
    assert.ok(res.problems.some((p) => /no scene for visibility and contact/.test(p)));
    const c = s.checkOf('G15-contact', 'g1-roof-barrel-grass chrome: contact');
    assert.equal(c.result, 'needs-lead');
    assert.match(c.why, /the harness can't work out contact/);
  });

  test("G14's bot-stuck runs: a route fault when every other build stuck there (--peers), a fail when only this one did, the lead's without the others", async () => {
    const s = await setup('g14-peers');
    const SEQ = 'g1-roof-barrel-grass';
    const stuck = (position, point) => ({ 'probe/end.ndjson': [endLine({ sequence: SEQ, mode: 'check', error_detail: { position, point } }, { ok: false, error: 'bot-stuck' })] });
    writeRun(s.runs, { job: 'check', sequence: SEQ, kit: s.kit, mode: 'check' }, stuck([1, 0, 2], 3));
    const peers = join(s.root, 'peers');
    writeRun(peers, { build: 'peer-a', job: 'check', sequence: SEQ, kit: s.kit, mode: 'check' }, stuck([1.1, 0, 2], 3));
    writeRun(peers, { build: 'peer-b', job: 'check', sequence: SEQ, kit: s.kit, mode: 'check' }, stuck([0.9, 0.2, 2.1], 3));
    writeRun(peers, { build: 'peer-c', job: 'check', sequence: SEQ, kit: s.kit, mode: 'check' }, stuck([20, 0, 20], 7));
    writeRun(peers, { build: 'peer-d', job: 'check', sequence: 'g1-roof-grass-barrel', kit: s.kit, mode: 'check' }, stuck([1, 0, 2], 3));
    const id = `${SEQ} chrome`;
    await s.report();
    const alone = s.checkOf('G14-movement', `${id}: bot-stuck`);
    assert.equal(alone.result, 'needs-lead');
    assert.match(alone.why, /needs every other build's g1-roof-barrel-grass run \(m1 report --peers DIR…\)/);
    await s.report({ peers: [join(peers, 'peer-a'), join(peers, 'peer-b')] });
    const fault = s.checkOf('G14-movement', `${id}: route fault`);
    assert.equal(fault.result, 'needs-lead');
    assert.match(fault.why, /every build stuck at the same point of g1-roof-barrel-grass, within 1 m: set aside in every build/);
    assert.equal(s.checkOf('G14-movement', `${id}: bot-stuck`), null);
    await s.report({ peers: [join(peers, 'peer-a'), join(peers, 'peer-c')] });
    const own = s.checkOf('G14-movement', `${id}: bot-stuck`);
    assert.equal(own.result, 'fail');
    assert.match(own.why, /isn't a route fault \(peer-c stuck elsewhere\)/);
    await s.report({ peers: [join(peers, 'peer-a'), join(peers, 'peer-d')] });
    assert.match(s.checkOf('G14-movement', `${id}: bot-stuck`).why, /build peer-d has no g1-roof-barrel-grass run to compare/);
  });

  test("a g14-spots run that ended bot-stuck: its untried spots wait on the bot-stuck check, so G14 isn't failed without --peers (integration, 2026-11-03)", async () => {
    const s = await setup('g14-spots-stuck');
    const SEQ = 'g14-spots-keys';
    const stuck = (position) => ({ 'probe/end.ndjson': [endLine({ sequence: SEQ, mode: 'check', spots: [], error_detail: { position, point: 1 } }, { ok: false, error: 'bot-stuck' })] });
    writeRun(s.runs, { job: 'check', sequence: SEQ, kit: s.kit, mode: 'check', input: 'keys' }, stuck([-21.2, 0, 2.3]));
    const peers = join(s.root, 'peers');
    writeRun(peers, { build: 'peer-a', job: 'check', sequence: SEQ, kit: s.kit, mode: 'check', input: 'keys' }, stuck([-21.0, 0, 2.2]));
    writeRun(peers, { build: 'peer-b', job: 'check', sequence: SEQ, kit: s.kit, mode: 'check', input: 'keys' }, { 'probe/end.ndjson': [endLine({ sequence: SEQ, mode: 'check', spots: [] })] });
    const id = `${SEQ} chrome`;
    await s.report();
    const spots = s.checkOf('G14-movement', `${id}: spots`);
    assert.equal(spots.result, 'needs-lead', JSON.stringify(spots));
    assert.match(spots.why, /^the run ended bot-stuck before spot\.yard \(walk\), spot\.yard \(run\).*: its bot-stuck check decides them$/);
    assert.equal(s.checkOf('G14-movement', `${id}: bot-stuck`).result, 'needs-lead');
    assert.notEqual(s.gate('G14-movement').result, 'fail');
    // every other build stuck there: a route fault, and the run is set aside with its spots
    await s.report({ peers: [join(peers, 'peer-a')] });
    assert.equal(s.checkOf('G14-movement', `${id}: route fault`).result, 'needs-lead');
    assert.equal(s.checkOf('G14-movement', `${id}: spots`), null);
    // another build got through: the build's own fault, and G14 fails
    await s.report({ peers: [join(peers, 'peer-b')] });
    assert.equal(s.checkOf('G14-movement', `${id}: bot-stuck`).result, 'fail');
    assert.equal(s.gate('G14-movement').result, 'fail');
  });
});

// ---- §9.5: the spec's own rules -------------------------------------------------------------------------------------

describe("§9.5: the spec's own rules", () => {
  test('the render size: kept at the top tier passes, a change fails, and with no check runs it needs the lead', async () => {
    const s = await setup('render');
    walkRun(s);
    const r = walkRun(s, { sequence: 'g2-keys' });
    const path = join(r.dir, 'probe', 'state.ndjson');
    const lines = readFileSync(path, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    lines[10].s.render_size = [1280, 720];
    writeFileSync(path, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    await s.report();
    const checks = readJson(join(s.out, 'checks', 'render-size.json'));
    assert.equal(checks.feeds_item, false);
    assert.equal(checks.checks.find((c) => c.id === 'g1-roof-barrel-grass chrome top: render size').result, 'pass');
    const bad = checks.checks.find((c) => c.id === 'g2-keys chrome top: render size');
    assert.equal(bad.result, 'fail');
    assert.match(bad.why.join(' '), /frame 11: 1280 × 720 at the top tier/);
    const empty = await setup('render-none');
    gpuRun(empty.runs, empty.kit, { tier: 'top', medians: [1, 1.01, 1.02] }); // a run, but no check run
    await empty.report();
    assert.equal(readJson(join(empty.out, 'checks', 'render-size.json')).result, 'needs-lead');
  });

  test('a check that feeds a checklist item never ends as needs-lead: missing runs fail it', async () => {
    const s = await setup('items');
    walkRun(s);
    await s.report();
    for (const name of ['k10', 'k14']) {
      const c = readJson(join(s.out, 'checks', `${name}.json`));
      assert.equal(c.feeds_item, true);
      assert.equal(c.result, 'fail');
      assert.ok(c.checks.every((x) => x.result !== 'needs-lead'));
      assert.deepEqual(c.needs_lead, []);
    }
  });
});

// ---- the gates are the spec's own ----------------------------------------------------------------------------------

describe("the gates come from the spec's own list", () => {
  test('a gate the spec adds needs the lead until the harness judges it; a gate it drops is no longer judged', async () => {
    const s = await setup('spec-gates');
    walkRun(s);
    const doc = YAML.parse(readFileSync(DEFAULT_SPEC, 'utf8'));
    doc.gates.list = doc.gates.list.filter((g) => !g.id.startsWith('G3-'));
    doc.gates.list.push({ id: 'G16-made-up', check: 'a gate no part of the harness knows' });
    const yaml = join(s.root, 'm1-roost-copy.yaml');
    writeFileSync(yaml, YAML.stringify(doc));
    const res = await s.report({ yaml });
    const gates = readJson(join(s.out, 'gates.json')).gates;
    assert.equal(gates['G16-made-up'].result, 'needs-lead');
    assert.match(s.gate('G16-made-up').needs_lead[0].why, /which no part of the harness judges yet/);
    assert.ok(!Object.keys(gates).some((id) => id.startsWith('G3-')));
    assert.ok(Object.keys(res.measured.gates).includes('G16-made-up'));
    assert.ok(res.problems.some((p) => /kit data lists the gates/.test(p)));
  });
});
