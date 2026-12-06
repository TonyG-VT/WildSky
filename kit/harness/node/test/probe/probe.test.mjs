// The probe unit's Node tests (kit/harness/DESIGN.md §14, probe: "steering maths, the sequence registry,
// posting to a fake server"). They import the probe's own TypeScript (probe/src/*.ts) directly, since Node
// strips the types, with kit data made from the repo's YAML. Also: the Poster against the server unit's real
// build server, probe.js against its sources, the probe's version against node/package.json, and the
// placeholder files against the script that makes them.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HARNESS_DIR, NODE_DIR } from '../../lib/paths.mjs';
import { startBuildServer } from '../../server/build-server.mjs';
import { ensureCerts, h1request, PORT, readNdjson, writeKitData } from '../server/helpers.mjs';
import { scratchDir } from './helpers.mjs';

const SRC = join(HARNESS_DIR, 'probe', 'src');
const load = (name) => import(pathToFileURL(join(SRC, `${name}.ts`)).href);
const geom = await load('geom');
const seqs = await load('sequences');
const bot = await load('bot');
const sw = await load('switches');
const shapes = await load('shapes');
const util = await load('util');
const win = await load('window');
const consts = await load('consts');
const post = await load('post');
const rafcheck = await load('rafcheck');

let tmp;
let kit;
before(async () => {
  tmp = scratchDir('node');
  kit = (await writeKitData(tmp.dir)).data;
});
after(() => tmp?.remove());

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

/** Waits for fn() to be true, up to ms. */
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${fn}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

describe('steering maths (§5.6)', () => {
  // the automatic camera of the placeholder world: behind the player, looking toward −Z
  const behind = { pos: [0, 3, 6], target: [0, 1, 0] };
  // a camera on the +X side, looking toward −X
  const side = { pos: [6, 3, 0], target: [0, 1, 0] };

  test("the camera's ground basis is its flattened forward and the right of it", () => {
    assert.deepEqual(geom.cameraBasis(behind.pos, behind.target), { forward: [0, -1], right: [1, 0] });
    const s = geom.cameraBasis(side.pos, side.target);
    assert.deepEqual(s.forward, [-1, 0]);
    close(s.right[0], 0);
    close(s.right[1], -1);
    // straight down: falls back to −Z
    assert.deepEqual(geom.cameraBasis([0, 5, 0], [0, 0, 0]).forward, [0, -1]);
  });

  test('the left stick is (d·right, −(d·forward)) at the length asked for', () => {
    const st = (d, cam, mag = 1) => geom.padStick(d, cam.pos, cam.target, mag).map((v) => Math.round(v * 1e9) / 1e9 + 0);
    assert.deepEqual(st([0, -1], behind), [0, -1]); // forward is stick up
    assert.deepEqual(st([0, 1], behind), [0, 1]);
    assert.deepEqual(st([1, 0], behind), [1, 0]);
    assert.deepEqual(st([0, -1], side), [1, 0]); // −Z is to the right of a camera looking toward −X
    const half = geom.padStick([3, -4], behind.pos, behind.target, consts.BOT_WALK_STICK);
    close(Math.hypot(half[0], half[1]), consts.BOT_WALK_STICK);
    assert.deepEqual(geom.padStick([0, 0], behind.pos, behind.target, 1), [0, 0]);
  });

  test('the keys are the nearest of the 8 W A S D directions, camera-relative', () => {
    const k = (d, cam = behind) => geom.keysFor(d, cam.pos, cam.target);
    assert.deepEqual(k([0, -1]), ['move_forward']);
    assert.deepEqual(k([1, -1]), ['move_forward', 'move_right']);
    assert.deepEqual(k([1, 0.1]), ['move_right']);
    assert.deepEqual(k([-1, 1]), ['move_back', 'move_left']);
    assert.deepEqual(k([0, 1]), ['move_back']);
    assert.deepEqual(k([0, -1], side), ['move_right']);
    assert.deepEqual(k([-1, 0], side), ['move_forward']);
  });

  test('a point projects through the camera to CSS pixels, and behind it to nothing', () => {
    const cam = { position: [0, 0, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 90, aspect: 16 / 9, near: 0.1 };
    const c = geom.project(cam, [0, 0, 0], 1600, 900);
    close(c.x, 800, 1e-6);
    close(c.y, 450, 1e-6);
    assert.equal(c.visible, true);
    const top = geom.project(cam, [0, 10, 0], 1600, 900);
    close(top.y, 0, 1e-6);
    const right = geom.project(cam, [10 * (16 / 9), 0, 0], 1600, 900);
    close(right.x, 1600, 1e-6);
    assert.equal(geom.project(cam, [0, 0, 11], 1600, 900), null);
    assert.equal(geom.project(cam, [30, 0, 0], 1600, 900).visible, false);
  });

  test('a point counts as reached within the reach, or once passed along its segment', () => {
    assert.equal(geom.reachedPoint([0, 0, 0.5], [0, 0, 0], null, 0.6), true);
    assert.equal(geom.reachedPoint([0, 0, 1], [0, 0, 0], null, 0.6), false);
    assert.equal(geom.reachedPoint([0.5, 0, -1], [0, 0, 0], [0, 0, 5], 0.6), true); // beyond, 0.5 m off the line
    assert.equal(geom.reachedPoint([3, 0, -1], [0, 0, 0], [0, 0, 5], 0.6), false); // beyond, but 3 m off it
    assert.equal(geom.reachedPoint([0, 0, 1], [0, 0, 0], [0, 0, 5], 0.6), false); // not there yet
  });

  test('prediction adds velocity × age, capped at 1 s', () => {
    assert.deepEqual(geom.predict([1, 0, 1], [2, 0, -2], 500), [2, 0, 0]);
    assert.deepEqual(geom.predict([0, 0, 0], [1, 0, 0], 5000), [1, 0, 0]);
    assert.deepEqual(geom.predict([0, 0, 0], [1, 0, 0], -50), [0, 0, 0]);
  });

  test('a way round a circle keeps out of it and ends at the goal', () => {
    const pts = geom.aroundCircle([-5, 0, 0], [5, 0, 0], [0, 0, 0], 2);
    assert.ok(pts.length > 2);
    assert.deepEqual(pts[pts.length - 1], [5, 0, 0]);
    for (const p of pts) assert.ok(Math.hypot(p[0], p[2]) >= 2 - 1e-6, JSON.stringify(p));
    assert.deepEqual(geom.aroundCircle([-5, 0, 5], [5, 0, 5], [0, 0, 0], 2), [[5, 0, 5]]);
  });
});

describe('the sequence registry (§5.7)', () => {
  // §5.7's table, id by id
  const DESIGN_IDS = [
    'warm-measure', 'gpu-r9', 'gpu-r9-lowest', 'download', 'load-check', 'golden',
    'g1-roof-barrel-grass', 'g1-roof-grass-barrel', 'g1-barrel-roof-grass', 'g1-barrel-grass-roof', 'g1-grass-roof-barrel', 'g1-grass-barrel-roof',
    'g1-pair-roof-barrel', 'g1-pair-barrel-grass',
    'g2-keys', 'g2-pad', 'g2-touch', 'g2-targets', 'g3-skip', 'g6-loss-load', 'g6-loss-follow', 'g6-loss-chimes',
    'g10-response', 'g10-baseline', 'g10-falls', 'g10-jump',
    'g14-sweep', 'g14-spots-keys', 'g14-spots-pad', 'g14-spots-touch', 'k14-pointing', 'builder-check',
  ];

  test("every id in §5.7's table is in the registry, and nothing else", () => {
    assert.deepEqual([...seqs.SEQUENCE_IDS].sort(), [...DESIGN_IDS].sort());
    for (const id of DESIGN_IDS) {
      const def = seqs.findSequence(id);
      assert.ok(def, id);
      assert.equal(def.id, id);
      assert.ok(def.modes.length >= 1, id);
      assert.equal(typeof def.run, 'function', id);
    }
  });

  test("each id's modes, device and files follow §5.7", () => {
    const modes = (id) => seqs.findSequence(id).modes;
    for (const id of ['warm-measure', 'gpu-r9', 'gpu-r9-lowest', 'download']) assert.deepEqual(modes(id), ['measure'], id);
    for (const id of DESIGN_IDS.filter((i) => !['warm-measure', 'gpu-r9', 'gpu-r9-lowest', 'download', 'golden'].includes(i))) assert.deepEqual(modes(id), ['check'], id);
    // golden's mode is "none" in §5.7: the probe plays it as measure's light reads with no window check
    assert.deepEqual(modes('golden'), ['measure']);
    assert.equal(seqs.findSequence('golden').window, 'none');
    assert.equal(seqs.findSequence('download').window, 'load');
    assert.equal(seqs.findSequence('download').firstPlayFlow, true);
    assert.equal(seqs.findSequence('load-check').firstPlayFlow, true);
    for (const [id, device] of [['g2-keys', 'keys'], ['g2-pad', 'pad'], ['g2-touch', 'touch'], ['g2-targets', 'touch'], ['g3-skip', 'keys'], ['g10-response', 'keys'], ['g10-baseline', 'keys'], ['g14-spots-keys', 'keys'], ['g14-spots-pad', 'pad'], ['g14-spots-touch', 'touch'], ['k14-pointing', 'keys']]) {
      assert.equal(seqs.findSequence(id).device, device, id);
    }
    for (const id of ['g10-jump', 'g14-sweep']) assert.equal(seqs.findSequence(id).stepped, true, id);
    for (const id of ['warm-measure', 'gpu-r9', 'gpu-r9-lowest']) assert.deepEqual(seqs.findSequence(id).needs, ['route', 'bot'], id);
    assert.deepEqual(seqs.findSequence('g14-sweep').needs, ['g14']);
    for (const d of ['keys', 'pad', 'touch']) assert.deepEqual(seqs.findSequence(`g14-spots-${d}`).needs, ['g14', 'bot'], d);
  });

  test("the route ids are kit data's, R1 to R6 capture only, R10-bakery capture or check, R7 and R9 any mode", () => {
    assert.deepEqual(kit.ids.routes.map((id) => seqs.routeNumber(id)), [1, 2, 3, 4, 5, 6, 7, 9, 10]);
    for (const id of kit.ids.routes) {
      const n = seqs.routeNumber(id);
      const def = seqs.findSequence(id);
      assert.ok(def, id);
      const want = n <= 6 ? ['capture'] : n === 10 ? ['capture', 'check'] : ['capture', 'check', 'measure'];
      assert.deepEqual(def.modes, want, id);
      // only R7 plays the bot; R10-bakery is a walk through the hook (puppet.walk)
      assert.deepEqual(def.needs, n === 7 ? ['route', 'bot'] : ['route'], id);
    }
    assert.deepEqual(seqs.findSequence('R10-bakery').modes, ['capture', 'check']);
    assert.equal(seqs.routeNumber('R10-bakery'), 10);
    for (const id of ['R10', 'R0-x', 'R01-x', 'r1-vista', 'warm-measure']) assert.equal(seqs.routeNumber(id), null, id);
    assert.equal(seqs.findSequence('no-such-id'), null);
  });

  test("each G1 id names a bot plan, and nothing else does", () => {
    for (const id of DESIGN_IDS.filter((i) => i.startsWith('g1-'))) assert.ok(bot.g1Plan(id), id);
    assert.equal(bot.g1Plan('g1-roof-roof-grass'), null);
    assert.equal(bot.g1Plan('g2-keys'), null);
  });
});

describe("the check runs' frame-rate rule (§5.4: RafCheck)", () => {
  // 64 frames a second, so every timestamp is exact: a 500 ms window holds 32 callbacks, and the floor
  // (64 less 3%, 62.08 a second) needs 31.04 of them
  const T = 15.625;
  const ticks = (check, from, to) => {
    for (let k = from; k <= to; k++) check.tick(k * T);
  };
  const made = (hz = 64) => {
    const seen = [];
    const check = new rafcheck.RafCheck(hz, { wallOf: (t) => t + 1000, onStretch: (s) => seen.push(s) });
    return { check, seen };
  };

  test('a steady rate at the expected one has no slow stretch, and the summary says what was counted', () => {
    const { check, seen } = made();
    check.begin(0);
    ticks(check, 0, 320);
    check.close(5000);
    assert.deepEqual(check.summary(), { expect_hz: 64, floor_hz: 62.08, window_ms: 500, slow_ms: 1000, from_ms: 0, to_ms: 5000, callbacks: 321, slow_count: 0, longest_ms: 0, slow: [] });
    assert.deepEqual(seen, []);
    const sixty = new rafcheck.RafCheck(60);
    assert.equal(Math.round(sixty.floorHz * 1000) / 1000, 58.2);
  });

  test('a stall: the trailing rate is below the floor from the first callback missed until a whole window is back', () => {
    const { check, seen } = made();
    check.begin(0);
    ticks(check, 0, 128); // to 2000 ms
    ticks(check, 224, 384); // from 3500 ms: a 1.5 s gap
    check.close(6000);
    const want = { from_ms: 2015.625, to_ms: 3984.375, ms: 1968.75, wall_from: 3015.625, wall_to: 4984.375, min_hz: 0, open: false };
    assert.deepEqual(check.summary().slow, [want]);
    assert.deepEqual(seen, [want], 'each stretch is handed on as it closes');
    assert.deepEqual([check.summary().slow_count, check.summary().longest_ms], [1, 1968.75]);
  });

  test('a single stall shows only when it lasts more than the slow time less the window (here 531.25 ms)', () => {
    for (const [next, shows] of [[160, false], [162, false], [163, true]]) {
      const { check } = made();
      check.begin(0);
      ticks(check, 0, 128);
      ticks(check, next, next + 100);
      check.close((next + 100) * T);
      assert.equal(check.summary().slow_count, shows ? 1 : 0, `a gap of ${(next - 128) * T} ms`);
    }
  });

  test('a slow rate throughout is one stretch from the first whole window to the end, still open', () => {
    const { check } = made();
    check.begin(0);
    for (let k = 0; k <= 96; k++) check.tick(k * 31.25); // 32 a second, to 3000 ms
    check.close(3000);
    assert.deepEqual(check.summary().slow, [{ from_ms: 500, to_ms: 3000, ms: 2500, wall_from: 1500, wall_to: 4000, min_hz: 30, open: true }]);
  });

  test('a page whose requestAnimationFrame never calls back is slow from the first whole window', () => {
    const { check } = made();
    check.begin(0);
    check.close(2000);
    assert.deepEqual(check.summary().slow.map((s) => [s.from_ms, s.to_ms, s.min_hz, s.open]), [[500, 2000, 0, true]]);
    const short = made().check;
    short.begin(0);
    ticks(short, 0, 10);
    short.close(300);
    assert.equal(short.summary().slow_count, 0, 'not judged before a whole window has passed');
  });

  test('at most RAF_CHECK_MAX_STRETCHES stretches are kept and handed on; all are counted', () => {
    const { check, seen } = made();
    check.begin(0);
    let k = 0;
    for (let c = 0; c < 25; c++) {
      ticks(check, k, k + 63); // a second at the rate
      k += 64 + 47; // then a 750 ms gap
    }
    ticks(check, k, k + 63); // and the rate back after the last gap
    check.close((k + 63) * T);
    const sum = check.summary();
    assert.equal(sum.slow_count, 25);
    assert.equal(sum.slow.length, consts.RAF_CHECK_MAX_STRETCHES);
    assert.equal(seen.length, consts.RAF_CHECK_MAX_STRETCHES);
    assert.equal(sum.longest_ms, 750 + 468.75);
  });

  test('begin once, callbacks only while running, close once; runRafCheck asks for frames until the check closes', () => {
    const check = new rafcheck.RafCheck(64);
    check.tick(10);
    assert.equal(check.summary().from_ms, null);
    assert.equal(check.running, false);
    check.begin(100);
    check.begin(200);
    check.tick(50);
    assert.deepEqual([check.summary().from_ms, check.callbacks], [100, 0]);
    const queue = [];
    rafcheck.runRafCheck(check, (cb) => queue.push(cb));
    for (let k = 0; k < 10; k++) queue.shift()(100 + k * T);
    assert.deepEqual([check.callbacks, queue.length], [10, 1]);
    check.close(400);
    check.close(900);
    queue.shift()(100 + 10 * T);
    assert.deepEqual([check.callbacks, queue.length, check.summary().to_ms, check.running], [10, 0, 400, false]);
    check.begin(1000);
    assert.equal(check.running, false, 'a closed check does not begin again');
  });
});

describe('the switches (§5.2) and what a run is made of', () => {
  test('parseSwitches reads every switch, cut to 200 characters, numbers only when well formed', () => {
    const s = sw.parseSwitches('?route=R7-playthrough&tier=lowest&m1-run=r1&m1-mode=check&m1-input=keys&m1-fall=7&m1-hz=59.94&m1-setup=at-roost&m1-path=webgl2');
    assert.deepEqual(s, { route: 'R7-playthrough', tier: 'lowest', run: 'r1', mode: 'check', input: 'keys', fall: 7, hz: 59.94, setup: 'at-roost', path: 'webgl2' });
    assert.deepEqual(sw.parseSwitches(''), { route: null, tier: null, run: null, mode: null, input: null, fall: null, hz: null, setup: null, path: null });
    for (const bad of ['0', '101', '7x', '-1', '1.5']) assert.equal(sw.parseSwitches(`?m1-fall=${bad}`).fall, null, bad);
    assert.equal(sw.parseSwitches('?m1-fall=100').fall, 100);
    for (const bad of ['0', 'abc', '-60', '60hz']) assert.equal(sw.parseSwitches(`?m1-hz=${bad}`).hz, null, bad);
    assert.equal(sw.parseSwitches(`?route=${'x'.repeat(500)}`).route.length, 200);
    assert.equal(sw.parseSwitches('?route=').route, null);
  });

  const plan = (q) => {
    const s = sw.parseSwitches(q);
    return sw.resolveRun(s, s.route ? seqs.findSequence(s.route) : null);
  };

  test("the mode is m1-mode when the sequence allows it, else the sequence's first, and a disallowed one is an error", () => {
    assert.equal(plan('?route=R7-playthrough').mode, 'capture');
    assert.equal(plan('?route=R7-playthrough&m1-mode=measure').mode, 'measure');
    assert.equal(plan('?route=R7-playthrough&m1-mode=measure').windowCheck, 'start');
    assert.equal(plan('?route=R7-playthrough&m1-mode=check').windowCheck, 'none');
    assert.deepEqual(plan('?route=R5-tassel&m1-mode=check').problem, { code: 'mode-not-allowed', detail: { mode: 'check', modes: ['capture'] } });
    assert.equal(plan('?route=g10-response&m1-mode=nonsense').problem.code, 'mode-not-allowed');
    assert.equal(plan('?route=nonsense').problem.code, 'unknown-sequence');
    assert.equal(plan('?route=warm-measure').windowCheck, 'start');
    assert.equal(plan('?route=download').windowCheck, 'load');
    assert.equal(plan('?route=download').firstPlayFlow, true);
    assert.equal(plan('?route=golden').windowCheck, 'none');
  });

  test("the device is the sequence's own, else m1-input, else the pad; the tier is top unless lowest", () => {
    assert.equal(plan('?route=R7-playthrough').device, 'pad');
    assert.equal(plan('?route=R7-playthrough&m1-input=touch').device, 'touch');
    const p = plan('?route=g2-touch&m1-input=keys');
    assert.equal(p.device, 'touch');
    assert.ok(p.notes.some((n) => n.includes('m1-input keys is left unused')), JSON.stringify(p.notes));
    assert.equal(plan('?route=R7-playthrough&m1-input=mouse').device, 'pad');
    assert.equal(plan('?route=R7-playthrough').tier, 'top');
    assert.equal(plan('?route=R7-playthrough&tier=lowest').tier, 'lowest');
    assert.equal(plan('?route=R7-playthrough&tier=middle').tier, 'top');
  });
});

describe("the hook's shapes (§4, test_hook.shapes)", () => {
  const V = [0, 0, 0];
  const goodState = () => ({
    frame: 1, time_ms: 10, tier: 'top', started: true, done: false,
    ready: { collisions: true, sounds: true, assets: true },
    player: { position: V, facing: 0, velocity: V, grounded: true, climbing: false, falling: false, safe: true },
    camera: { position: V, target: [0, 0, -1], up: [0, 1, 0], fov: 50, aspect: 16 / 9, near: 0.1, help: false },
    vis_points: [V, V],
    bodies: [{ id: 'tassel', position: V, facing: 0 }],
    touch_targets: [{ does: 'jump', rect: [0, 0, 140, 140] }],
    tassel: { position: V, tail: [0, 0, -1] },
    wind: { direction: [1, 0, 0], strength: 0.5 },
    gearlings: [{ id: 'gearling.01', state: 'perched', perch: 'perch.01', position: V, key_angle: 0 }, { id: 'gearling.04', state: 'lost', perch: null, position: V, key_angle: 0 }],
    perches: [{ id: 'perch.01', full: true, glowing: true }],
    tally: { marks: 3, number: 3 },
    render_size: [1920, 1080],
    roost_core: { begun: true },
  });

  test("every shape kit data gives parses", () => {
    for (const [field, src] of Object.entries(kit.hook.state)) assert.doesNotThrow(() => shapes.parseShape(src), field);
    for (const [type, src] of Object.entries(kit.hook.events)) if (src) assert.doesNotThrow(() => shapes.parseShape(src), type);
    assert.deepEqual(Object.keys(kit.hook.state), kit.ids.state_fields);
    assert.deepEqual(Object.keys(kit.hook.events), kit.ids.event_types);
  });

  test('a state that fits passes; a missing field and wrong types are named with their paths', () => {
    const ok = shapes.checkState(goodState(), kit.hook.state);
    assert.deepEqual(ok, { missing: [], wrong_type: [], unparsed: [] });
    const s = goodState();
    delete s.wind;
    s.tier = 'middle';
    s.player.grounded = 'yes';
    s.gearlings[1].state = 'asleep';
    s.tally.marks = 'three';
    s.touch_targets[0].does = 'fly';
    const bad = shapes.checkState(s, kit.hook.state);
    assert.deepEqual(bad.missing, ['state().wind']);
    const paths = bad.wrong_type.map((w) => w.path);
    for (const p of ['state().tier', 'state().player.grounded', 'state().gearlings[1].state', 'state().tally.marks', 'state().touch_targets[0].does']) {
      assert.ok(paths.includes(p), `${p} in ${JSON.stringify(paths)}`);
    }
    // a build still showing what 1.0.0 removed (M2, M4, M7) fails only where it breaks what 1.0.0 still names:
    // extra fields and keys aren't checked, but a touch target that taps Tassel is no longer one of the kit's
    const old = { ...goodState(), line: { id: null, caption: false } };
    Object.assign(old.tassel, { help_level: 0, offer: false, speaking: false });
    old.tally.drawn = [{ id: 'tally.01', corners: [V, V, V, V] }];
    assert.deepEqual(shapes.checkState(old, kit.hook.state), { missing: [], wrong_type: [], unparsed: [] });
    old.touch_targets.push({ does: 'tap_tassel', rect: [0, 0, 140, 140] });
    assert.deepEqual(shapes.checkState(old, kit.hook.state).wrong_type.map((w) => w.path), ['state().touch_targets[1].does']);
    assert.deepEqual(shapes.checkState(null, kit.hook.state).wrong_type, [{ path: 'state()', expected: 'object', got: 'null' }]);
  });

  test('events need { type, frame, time_ms } and their own fields; an unknown type is listed', () => {
    const r = shapes.checkEvents(
      [
        { type: 'start', frame: 1, time_ms: 2 },
        { type: 'perch', frame: 2, time_ms: 3, gearling: 'gearling.04', perch: 'perch.04' },
        { type: 'ask-way', frame: 3, time_ms: 4, goal: 'roof' },
      ],
      kit.hook.events,
    );
    assert.deepEqual(r, { missing: [], wrong_type: [], unknown_types: [] });
    const bad = shapes.checkEvents(
      [{ type: 'perch', frame: '2', time_ms: 3, gearling: 'gearling.04' }, { type: 'ask-way', frame: 3, time_ms: 4, goal: 'moon' }, { type: 'teleport', frame: 1, time_ms: 1 }, 7],
      kit.hook.events,
    );
    assert.ok(bad.wrong_type.some((w) => w.path === 'events[0].frame'), JSON.stringify(bad));
    assert.ok(bad.missing.some((m) => m.includes('events[0].perch')), JSON.stringify(bad));
    assert.ok(bad.wrong_type.some((w) => w.path === 'events[1].goal'), JSON.stringify(bad));
    assert.deepEqual(bad.unknown_types, ['teleport']);
    assert.ok(bad.wrong_type.some((w) => w.path === 'events[3]'), JSON.stringify(bad));
  });

  test("the shape notation's own pieces", () => {
    assert.equal(shapes.describe(shapes.parseShape("{ a: V3; b: 'x' | 'y'; c: number[]; d: [string, boolean] | null }")), '{ a: [number, number, number]; b: "x" | "y"; c: number[]; d: [string, boolean] | null }');
    assert.throws(() => shapes.parseShape('{ a: number'), shapes.ShapeError);
    assert.equal(shapes.fits([1, 2, 3], shapes.parseShape('V3')), true);
    assert.equal(shapes.fits([1, 2], shapes.parseShape('V3')), false);
  });
});

describe('small rules', () => {
  test('stepped frames move the piece on by whole ms that add up to 1 s a second (§5.8)', () => {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map((k) => util.stepMs(k, 60)), [17, 16, 17, 17, 16, 17]);
    let sum = 0;
    for (let k = 1; k <= 60; k++) sum += util.stepMs(k, 60);
    assert.equal(sum, 1000);
    sum = 0;
    for (let k = 1; k <= 30; k++) sum += util.stepMs(k, kit.n.sweep_hz);
    assert.equal(sum, 1000);
    assert.equal(util.stepMs(1, kit.n.sweep_hz), Math.round(1000 / kit.n.sweep_hz));
  });

  test('g10-falls spreads its falls over the edge points by index', () => {
    const n = kit.edge_points.length;
    const count = kit.n.g10_falls;
    const picked = Array.from({ length: count }, (_, k) => util.spreadIndex(k, count, n));
    assert.equal(new Set(picked).size, Math.min(count, n));
    assert.ok(picked.every((i) => i >= 0 && i < n));
    assert.deepEqual(picked, [...picked].sort((a, b) => a - b));
    assert.equal(util.spreadIndex(0, 1, 5), 2);
    assert.equal(util.spreadIndex(0, 3, 0), -1);
  });

  test('facings wrap', () => {
    assert.equal(util.turnDeg(350, 10), 20);
    assert.equal(util.turnDeg(10, 190), 180);
    assert.equal(util.turnDeg(-90, 270), 0);
  });

  test("the window check (§5.4): kit data's size and pixel ratio exactly, the rAF rate within 3% of m1-hz", () => {
    const want = { inner: [kit.window.w, kit.window.h], dpr: kit.window.dpr };
    assert.equal(win.windowVoid(kit, want, 120, 120), null);
    assert.equal(win.windowVoid(kit, want, 116.5, 120), null);
    assert.equal(win.windowVoid(kit, want, 116, 120).code, 'window-raf');
    assert.equal(win.windowVoid(kit, want, 60.2, 60), null);
    assert.equal(win.windowVoid(kit, want, null, 60).code, 'window-raf');
    assert.equal(win.windowVoid(kit, { ...want, inner: [kit.window.w - 1, kit.window.h] }, 120, 120).code, 'window-size');
    assert.equal(win.windowVoid(kit, { ...want, dpr: 1 }, 120, 120).code, 'window-dpr');
  });

  test("the probe's version is the harness's (node/package.json)", () => {
    const pkg = JSON.parse(readFileSync(join(NODE_DIR, 'package.json'), 'utf8'));
    assert.equal(consts.PROBE_VERSION, pkg.version);
  });

  test('probe.js is the build of probe/src as it is now', () => {
    const out = execFileSync(process.execPath, [join(NODE_DIR, 'tools', 'build-probe.mjs'), '--check'], { encoding: 'utf8' });
    assert.match(out, /matches probe\/src/);
    const head = readFileSync(join(HARNESS_DIR, 'probe.js'), 'utf8').slice(0, 600);
    assert.ok(head.includes(consts.PROBE_VERSION), head);
  });

  test('the placeholder bot and route files are what make-placeholders.mjs makes', () => {
    execFileSync(process.execPath, [join(HARNESS_DIR, 'test', 'probe', 'make-placeholders.mjs'), '--check'], { encoding: 'utf8' });
    for (const id of kit.ids.routes) assert.ok(kit.route_files[id], `kit data lists ${id}`);
    assert.equal(kit.bot_file, 'kit/harness/fixtures/placeholder/bot.json');
  });
});

// ---- posting (§5.9) ----------------------------------------------------------------------------------------

/** A fetch that answers from a script: each call gets the next answer (a status, or 'throw'). */
function fakeFetch(answers = []) {
  const calls = [];
  const gates = [];
  const fn = async (url, init) => {
    const u = new URL(url);
    const call = { stream: u.searchParams.get('stream'), seq: Number(u.searchParams.get('seq')), load: Number(u.searchParams.get('load')), run: u.searchParams.get('run'), init };
    calls.push(call);
    const gate = gates.shift();
    if (gate) await gate;
    const a = answers.length ? answers.shift() : 200;
    if (a === 'throw') throw new TypeError('network down');
    return { status: a, json: async () => ({ ok: a === 200 }) };
  };
  return { fn, calls, gates };
}

async function gunzipText(body) {
  const { gunzipSync } = await import('node:zlib');
  return gunzipSync(Buffer.from(body)).toString('utf8');
}

describe('the poster, against a fake fetch', () => {
  const quick = (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5)));

  test('nothing goes before env; env first, then each stream in order of its oldest line, end last', async () => {
    const f = fakeFetch();
    const p = new post.Poster({ run: 'r1', load: 1, base: 'https://localhost:9459', fetchFn: f.fn, sleep: quick });
    p.line('log', { a: 1 });
    p.line('events', { type: 'start' });
    p.line('end', { ok: true });
    p.line('log', { a: 2 });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(f.calls.length, 0, 'held until env');
    p.line('env', { ua: 'x' });
    assert.equal(await p.flush(2000), true);
    assert.deepEqual(f.calls.map((c) => [c.stream, c.seq]), [['env', 0], ['log', 1], ['events', 2], ['end', 3]]);
    assert.equal(await gunzipText(f.calls[1].init.body), '{"a":1}\n{"a":2}\n');
    assert.equal(f.calls[0].init.headers['content-encoding'], 'gzip');
    assert.equal(f.calls[0].init.method, 'POST');
    assert.ok(f.calls.every((c) => c.run === 'r1' && c.load === 1));
  });

  test('a failed post is sent again with the same seq and lines; a refusal stops posting', async () => {
    const f = fakeFetch([200, 'throw', 503, 200]);
    const p = new post.Poster({ run: 'r1', load: 2, base: 'https://localhost:9459', fetchFn: f.fn, sleep: quick });
    p.line('env', { ua: 'x' });
    p.line('log', { b: 1 });
    assert.equal(await p.flush(2000), true);
    assert.deepEqual(f.calls.map((c) => [c.stream, c.seq, c.load]), [['env', 0, 2], ['log', 1, 2], ['log', 1, 2], ['log', 1, 2]]);
    const bodies = await Promise.all(f.calls.slice(1).map((c) => gunzipText(c.init.body)));
    assert.equal(new Set(bodies).size, 1);
    const g = fakeFetch([200, 409]);
    const errors = [];
    const q = new post.Poster({ run: 'r2', load: 1, base: 'https://localhost:9459', fetchFn: g.fn, sleep: quick, onFatal: (w) => errors.push(w) });
    q.line('env', {});
    q.line('state', { n: 1 });
    q.line('state', { n: 2 });
    await q.flush(2000);
    assert.match(q.dead, /HTTP 409/);
    assert.equal(errors.length, 1);
    q.line('log', { after: true });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(g.calls.length, 2, 'nothing after a refusal');
  });

  test('hold() keeps everything back until release()', async () => {
    const f = fakeFetch();
    const p = new post.Poster({ run: 'r1', load: 1, base: 'https://localhost:9459', fetchFn: f.fn, sleep: quick });
    p.hold();
    p.line('env', {});
    p.line('log', {});
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(f.calls.length, 0);
    p.release();
    assert.equal(await p.flush(2000), true);
    assert.equal(f.calls.length, 2);
  });

  test('pagehide sends the post in flight again under its seq, then the queue by need, uncompressed, with keepalive', async () => {
    const f = fakeFetch();
    let open;
    f.gates.push(Promise.resolve(), new Promise((r) => (open = r))); // env goes; the next post hangs
    const p = new post.Poster({ run: 'r1', load: 1, base: 'https://localhost:9459', fetchFn: f.fn, sleep: quick });
    p.line('env', { ua: 'x' });
    p.line('frames', [1, 2, 3]);
    await until(() => f.calls.length === 2); // env went; frames is in flight
    p.line('state', { n: 1 });
    p.line('events', { type: 'device-lost' });
    p.line('log', { level: 'pagehide' });
    const sent = p.pagehide();
    assert.equal(sent, 4);
    const unload = f.calls.slice(2);
    assert.deepEqual(unload.map((c) => [c.stream, c.seq]), [['frames', 1], ['events', 2], ['log', 3], ['state', 4]]);
    for (const c of unload) {
      assert.equal(c.init.keepalive, true);
      assert.equal(c.init.headers['content-encoding'], undefined);
      assert.equal(typeof c.init.body, 'string');
    }
    assert.equal(unload[0].init.body, '[1,2,3]\n');
    open();
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(p.nextSeq, 5);
    p.line('log', { after: 'pagehide' });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(f.calls.length, 6, 'nothing is posted after pagehide');
    p.pageshow(); // the back-forward cache gave the page back
    assert.equal(await p.flush(2000), true);
    assert.deepEqual(f.calls.slice(6).map((c) => [c.stream, c.seq]), [['log', 5]]);
  });

  test("pagehide keeps within keepalive's budget, the needed streams first", async () => {
    const f = fakeFetch();
    f.gates.push(new Promise(() => {})); // env hangs
    const p = new post.Poster({ run: 'r1', load: 1, base: 'https://localhost:9459', fetchFn: f.fn, sleep: quick });
    p.line('env', {});
    await until(() => f.calls.length === 1);
    for (let i = 0; i < 400; i++) p.line('state', { n: i, pad: 'x'.repeat(400) });
    p.line('events', { type: 'device-lost' });
    p.pagehide();
    const unload = f.calls.slice(1);
    assert.deepEqual(unload.slice(0, 2).map((c) => c.stream), ['env', 'events']);
    const bytes = unload.reduce((n, c) => n + Buffer.byteLength(c.init.body), 0);
    assert.ok(bytes <= consts.KEEPALIVE_BUDGET, `${bytes} bytes`);
    assert.ok(unload.some((c) => c.stream === 'state'));
  });
});

describe("the poster, against the server unit's build server", () => {
  let server;
  let dir;
  before(async () => {
    dir = join(tmp.dir, 'post');
    await ensureCerts();
    const staged = join(dir, 'staged');
    mkdirSync(staged, { recursive: true });
    writeFileSync(join(staged, 'index.html'), '<!doctype html><title>t</title>');
    server = await startBuildServer({ name: 'post-test', staged, plain: true, port: PORT.build, kitDataPath: join(tmp.dir, 'kit-data.json'), log: join(dir, 'server.ndjson') });
  });
  after(async () => server?.close());

  // fetch over HTTP/1.1, with the mkcert root trusted (Node's own fetch doesn't trust it). Requests reach the
  // server one at a time, in the order they were made, as a browser's posts on one HTTP/2 connection do.
  let chain = Promise.resolve();
  const viaServer = () => (url, init) => {
    const u = new URL(url);
    const body = Buffer.from(init.body);
    const headers = { ...init.headers, 'content-length': String(body.length), 'sec-fetch-site': 'same-origin' };
    const go = () => h1request(server.origin, `${u.pathname}${u.search}`, { method: 'POST', headers, body });
    const sent = chain.then(go, go);
    chain = sent.catch(() => {});
    return sent.then((r) => ({ status: r.status, json: async () => JSON.parse(r.body.toString('utf8')) }));
  };

  test('lines reach the run folder in seq order, one file a stream', async () => {
    const runDir = join(dir, 'runs', 'p1');
    server.registerRun({ id: 'p1', dir: runDir });
    const p = new post.Poster({ run: 'p1', load: 1, base: server.origin, fetchFn: viaServer() });
    p.line('env', { ua: 'node' });
    for (let i = 0; i < 5; i++) p.line('events', { type: 'chime', n: i + 1, frame: i, time_ms: i });
    p.line('log', { level: 'probe', msg: 'hello' });
    assert.equal(await p.end({ ok: true }), true);
    const idx = readNdjson(join(runDir, 'probe', 'posts.ndjson'));
    assert.deepEqual(idx.map((x) => [x.stream, x.seq, x.enc]), [['env', 0, 'gzip'], ['events', 1, 'gzip'], ['log', 2, 'gzip'], ['end', 3, 'gzip']]);
    assert.equal(readNdjson(join(runDir, 'probe', 'events.ndjson')).length, 5);
    assert.deepEqual(readNdjson(join(runDir, 'probe', 'end.ndjson')), [{ ok: true }]);
  });

  test('a post whose answer was lost is sent again, and the server takes it once', async () => {
    const runDir = join(dir, 'runs', 'p2');
    server.registerRun({ id: 'p2', dir: runDir });
    const inner = viaServer();
    let dropped = false;
    const lossy = async (url, init) => {
      const res = await inner(url, init);
      if (!dropped && new URL(url).searchParams.get('seq') === '1') {
        dropped = true;
        throw new TypeError('the answer was lost'); // the server took it; the page never heard
      }
      return res;
    };
    const p = new post.Poster({ run: 'p2', load: 1, base: server.origin, fetchFn: lossy, sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))) });
    p.line('env', {});
    p.line('state', { n: 1 });
    p.line('log', { x: 1 });
    assert.equal(await p.flush(5000), true);
    assert.ok(dropped);
    const idx = readNdjson(join(runDir, 'probe', 'posts.ndjson'));
    assert.deepEqual(idx.map((x) => x.seq), [0, 1, 2]);
    assert.equal(readNdjson(join(runDir, 'probe', 'state.ndjson')).length, 1);
  });

  test("a second page posting the same load's seq is refused, and stops", async () => {
    const runDir = join(dir, 'runs', 'p3');
    server.registerRun({ id: 'p3', dir: runDir });
    const a = new post.Poster({ run: 'p3', load: 1, base: server.origin, fetchFn: viaServer() });
    a.line('env', { who: 'a' });
    await a.flush(5000);
    const b = new post.Poster({ run: 'p3', load: 1, base: server.origin, fetchFn: viaServer() });
    b.line('env', { who: 'b' });
    await b.flush(5000);
    assert.match(b.dead ?? '', /HTTP 409/);
    // a later load starts its own seq at 0
    const c = new post.Poster({ run: 'p3', load: 2, base: server.origin, fetchFn: viaServer() });
    c.line('env', { who: 'c' });
    assert.equal(await c.flush(5000), true);
    assert.deepEqual(readNdjson(join(runDir, 'probe', 'env.load2.ndjson')), [{ who: 'c' }]);
  });

  test('pagehide: the post in flight goes again uncompressed under its seq, and the server takes it as a repeat', async () => {
    const runDir = join(dir, 'runs', 'p4');
    server.registerRun({ id: 'p4', dir: runDir });
    let release;
    const held = new Promise((r) => (release = r));
    let holding = false;
    const answers = [];
    const send = viaServer();
    const fetchFn = async (url, init) => {
      const seq = new URL(url).searchParams.get('seq');
      const r = await send(url, init);
      const body = await r.json();
      answers.push({ seq, enc: init.headers['content-encoding'] ?? 'identity', keepalive: !!init.keepalive, status: r.status, body });
      if (seq === '1' && !holding) {
        holding = true;
        await held; // the server took seq 1, but its answer hasn't reached the page
      }
      return { status: r.status, json: async () => body };
    };
    const p = new post.Poster({ run: 'p4', load: 1, base: server.origin, fetchFn });
    p.line('env', {});
    assert.equal(await p.flush(5000), true);
    p.line('events', { type: 'follow', gearling: 'gearling.07', frame: 9, time_ms: 150 });
    await until(() => holding);
    p.line('log', { level: 'pagehide' });
    assert.equal(p.pagehide(), 2);
    await until(() => answers.length === 4);
    release();
    const idx = readNdjson(join(runDir, 'probe', 'posts.ndjson'));
    assert.deepEqual(idx.map((x) => [x.stream, x.seq, x.enc]), [['env', 0, 'gzip'], ['events', 1, 'gzip'], ['log', 2, 'identity']]);
    assert.deepEqual(
      answers.map((a) => [a.seq, a.enc, a.keepalive, a.status, a.body.repeat === true]),
      [['0', 'gzip', false, 200, false], ['1', 'gzip', false, 200, false], ['1', 'identity', true, 200, true], ['2', 'identity', true, 200, false]],
    );
    assert.equal(readNdjson(join(runDir, 'probe', 'events.ndjson')).length, 1);
    assert.equal(p.nextSeq, 3);
  });
});
