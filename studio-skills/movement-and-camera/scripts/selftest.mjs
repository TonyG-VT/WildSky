#!/usr/bin/env node
// selftest.mjs: proves this skill's scripts offline, with plain Node and no packages.
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node ~/.claude/skills/movement-and-camera/scripts/selftest.mjs [scratch folder]
// It must end with "selftest passed". The scratch folder (default: a new folder in the system's temp
// folder) gets the pose logs it writes for the camera-motion command-line checks.
//
// What it runs:
// - walk-grid.mjs and walker.mjs: Riverheart's own tests (test/player/grid.test.ts and walker.test.ts at
//   main 87bc55b, 2026-11-26), ported, with the same world sizes those tests used (a body radius of
//   3.6, a height of 30.4, a stride of 0.545 of the height: test fixtures, not advice).
// - two pitfalls, reproduced: a no-walk strip narrower than a cell that the grid walks straight
//   through (padding it by a cell fixes it), and a key walk along a bank with round rocks (the grid's
//   stairs) with slides capped at 90 degrees, then with the full list.
// - camera-curve.mjs: Riverheart's curve tests (test/cinema/cinema.test.ts), ported, and a turn
//   across 180 degrees.
// - camera-motion.mjs: known motions, cuts, the same numbers as Riverheart's film tool's own
//   smoothness() on the same poses, and the command line's exit codes.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WalkGrid } from './walk-grid.mjs';
import { Walker, angleBetween, headingOf } from './walker.mjs';
import { CameraCurve, MonotoneCurve, softMax } from './camera-curve.mjs';
import { measure, readPoses } from './camera-motion.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const scratch = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'movement-and-camera-'));
mkdirSync(scratch, { recursive: true });

let failed = 0, passed = 0;
function check(name, fn) {
    try {
        fn();
        passed++;
        console.log(`ok   ${name}`);
    } catch (error) {
        failed++;
        console.log(`FAIL ${name}: ${error.message}`);
    }
}
function expect(cond, what) {
    if (!cond) throw new Error(what);
}
const near = (a, b, digits) => Math.abs(a - b) < 0.5 * 10 ** -digits;

// ---------------------------------------------------------------- walk-grid (Riverheart's grid tests)
const bounds = { minX: -100, minZ: -100, maxX: 100, maxZ: 100 };
/** A wall along z = 0 from x = -60 to 60, and a pond around (0, 50). */
const walkable = (x, z) => !(Math.abs(z) < 3 && Math.abs(x) < 60) && Math.hypot(x, z - 50) > 15;
// Riverheart's grid had cell = max(0.25, 0.8 x radius) = 2.88 here; this copy's default gives the same.
const grid = () => new WalkGrid({ bounds, radius: 3.6, walkable });
const pathLength = (from, path) => {
    let a = from, sum = 0;
    for (const b of path) { sum += Math.hypot(b.x - a.x, b.z - a.z); a = b; }
    return sum;
};
const clearPath = (g, from, path) => {
    let a = from;
    for (const b of path) {
        if (!g.lineFree(a, b) && !(a === from)) return false;
        a = b;
    }
    return true;
};

check('grid: straight when nothing is in the way', () => {
    const p = grid().findPath({ x: -80, z: -40 }, { x: 80, z: -40 });
    expect(p.length === 1 && p[0].x === 80 && p[0].z === -40, JSON.stringify(p));
});
check('grid: round a wall, body clear, ends where sent, under 1.15 x the shortest way', () => {
    const g = grid();
    const from = { x: 0, z: -30 }, to = { x: 0, z: 25 };
    const p = g.findPath(from, to);
    expect(p.length > 1, 'one leg only');
    expect(p.at(-1).x === 0 && p.at(-1).z === 25, 'end');
    expect(clearPath(g, from, p), 'a leg is not clear');
    expect(p.some((q) => Math.abs(q.x) > 60), 'not round the end of the wall');
    expect(pathLength(from, p) < 2 * Math.hypot(63.6, 28) * 1.15, `too long: ${pathLength(from, p)}`);
});
check('grid: sent into water, stops at the edge where the body fits', () => {
    const g = grid();
    const end = g.findPath({ x: 0, z: 10 }, { x: 0, z: 50 }).at(-1);
    const d = Math.hypot(end.x, end.z - 50);
    expect(d > 15 && d < 15 + 3.6 + g.cell * 2 && g.freeAt(end.x, end.z), `end ${d}`);
});
check('grid: as near as it can to a spot it cannot reach', () => {
    const ring = (x, z) => { const r = Math.hypot(x, z); return r < 20 || r > 30; };
    const g = new WalkGrid({ bounds, radius: 2, walkable: ring });
    const end = g.findPath({ x: 60, z: 0 }, { x: 0, z: 0 }).at(-1);
    const r = Math.hypot(end.x, end.z);
    expect(r > 30 && r < 36, `end at ${r}`);
});
check('grid: reads each spot of the world at most once', () => {
    let calls = 0;
    const g = new WalkGrid({ bounds, radius: 3.6, walkable: (x, z) => { calls++; return walkable(x, z); } });
    g.findPath({ x: 0, z: -30 }, { x: 0, z: 25 });
    const first = calls;
    g.findPath({ x: 0, z: -30 }, { x: 0, z: 25 });
    expect(calls === first && first <= g.nx * g.nz, `${first} then ${calls}`);
});
check('grid: walks out of a spot the body does not fit (after a teleport)', () => {
    const p = grid().findPath({ x: 0, z: 0.5 }, { x: 0, z: -40 });
    expect(p.length > 0 && p.at(-1).x === 0 && p.at(-1).z === -40, JSON.stringify(p));
});
check('grid: warm reads nearest first, a little at a time, never a cell twice', () => {
    const seen = new Map();
    const g = new WalkGrid({ bounds, radius: 3.6, walkable: (x, z) => { const k = `${x},${z}`; seen.set(k, (seen.get(k) ?? 0) + 1); return walkable(x, z); } });
    expect(g.warm(0, -40, 50) === 50, 'first budget');
    const first = [...seen.keys()].map((k) => k.split(',').map(Number));
    expect(Math.max(...first.map(([x, z]) => Math.hypot(x, z + 40))) < g.cell * 6.5, 'not nearest first');
    let total = 50;
    for (let i = 0; i < 200; i++) total += g.warm(0, -40, 500);
    expect(total === g.nx * g.nz, `${total} of ${g.nx * g.nz}`);
    expect([...seen.values()].every((n) => n === 1), 'a cell read twice');
    expect(g.warm(0, -40, 500) === 0, 'read after done');
});
check('grid pitfall: a no-walk strip narrower than a cell is walked through; padded by a cell it is not', () => {
    const g0 = new WalkGrid({ bounds, radius: 3.6, walkable: () => true });
    const cell = g0.cell;
    // a thin wall along x = 0 from z = -50 to 50, 1 unit thick, lying between two columns of cell middles
    const midX = bounds.minX + Math.round((0 - bounds.minX) / cell) * cell; // a cell edge near x = 0
    const thin = (x, z) => !(Math.abs(x - midX) < 0.5 && Math.abs(z) < 50);
    const g1 = new WalkGrid({ bounds, radius: 3.6, walkable: thin });
    const p1 = g1.findPath({ x: -30, z: 0 }, { x: 30, z: 0 });
    expect(p1.length === 1, `expected one straight leg through the thin wall, got ${p1.length}`);
    const pad = cell;
    const padded = (x, z) => !(Math.abs(x - midX) < 0.5 + pad && Math.abs(z) < 50 + pad);
    const g2 = new WalkGrid({ bounds, radius: 3.6, walkable: padded });
    const p2 = g2.findPath({ x: -30, z: 0 }, { x: 30, z: 0 });
    expect(p2.length > 1 && p2.some((q) => Math.abs(q.z) > 50), 'the padded wall was not gone round');
});

// ---------------------------------------------------------------- walker (Riverheart's walker tests)
const H = 30.4, STRIDE = 0.545 * H;
const FEEL = { turnRate: 300, turnEase: 1500, speedUp: 0.28 }; // Riverheart's numbers, which its tests were written for
const open = () => new WalkGrid({ bounds: { minX: -400, minZ: -400, maxX: 400, maxZ: 400 }, radius: 3.6, walkable: () => true });
function run(w, seconds, each) {
    const events = [];
    for (let t = 0; t < seconds; t += 1 / 60) {
        const e = w.update(1 / 60);
        if (e) events.push(e);
        each?.(w);
    }
    return events;
}

check('walker: options without the game\'s own tuning are refused', () => {
    let threw = false;
    try { new Walker(open(), { height: H, stride: STRIDE }); } catch { threw = true; }
    expect(threw, 'a walker with no turnRate, turnEase or speedUp was made');
});
check('walker: walks at the stride\'s speed, clip at its own speed', () => {
    const w = new Walker(open(), { height: H, stride: STRIDE, ...FEEL });
    w.place(0, 0, 0);
    w.go([{ x: 0, z: 300 }]);
    run(w, 2);
    expect(near(w.speed, STRIDE, 5) && near(w.clipSpeed(), 1, 5), `speed ${w.speed}`);
    const z0 = w.z;
    run(w, 1);
    expect(near(w.z - z0, STRIDE, 0), `covered ${w.z - z0}`);
});
check('walker: stops exactly on the spot and says so once', () => {
    const w = new Walker(open(), { height: H, stride: STRIDE, ...FEEL });
    w.place(0, 0, 0);
    w.go([{ x: 40, z: 80 }]);
    const events = run(w, 10);
    expect(events.length === 1 && events[0] === 'arrived', JSON.stringify(events));
    expect(near(w.x, 40, 6) && near(w.z, 80, 6) && w.speed === 0 && w.clipSpeed() === 0, `at ${w.x},${w.z}`);
});
check('walker: turns no faster than turnRate and never walks on far off its heading', () => {
    const w = new Walker(open(), { height: H, stride: STRIDE, ...FEEL, turnRate: 420 });
    w.place(0, 0, 0);
    w.go([{ x: 0, z: -100 }]);
    let worst = 0, last = w.yaw, sideways = 0;
    run(w, 9, (s) => {
        worst = Math.max(worst, Math.abs(angleBetween(last, s.yaw)));
        last = s.yaw;
        if (Math.abs(angleBetween(s.yaw, 180)) > 100 && s.speed > STRIDE * 0.05) sideways++;
    });
    expect(worst <= 420 / 60 + 1e-6 && sideways === 0 && near(w.z, -100, 5), `worst ${worst}, sideways ${sideways}`);
});
check('walker: turns to the end heading after arriving', () => {
    const w = new Walker(open(), { height: H, stride: STRIDE, ...FEEL });
    w.place(0, 0, 0);
    w.go([{ x: 0, z: 50 }], 90);
    const events = run(w, 8);
    expect(events.length === 1 && near(w.yaw, 90, 3), `${JSON.stringify(events)} yaw ${w.yaw}`);
});
check('walker: walks the way the keys point and stops when they let go', () => {
    const w = new Walker(open(), { height: H, stride: STRIDE, ...FEEL });
    w.place(0, 0, 0);
    w.steer({ x: 1, z: 0 });
    run(w, 1.5);
    expect(headingOf(1, 0) === 90 && near(w.yaw, 90, 1) && w.x > STRIDE * 0.6, `yaw ${w.yaw} x ${w.x}`);
    w.steer(null);
    run(w, 1);
    expect(w.speed === 0 && w.mode === 'idle', `speed ${w.speed} mode ${w.mode}`);
});
check('walker: slides along a wall it meets at an angle', () => {
    const wall = new WalkGrid({ bounds: { minX: -200, minZ: -200, maxX: 200, maxZ: 200 }, radius: 3.6, walkable: (_x, z) => z < 20 });
    const w = new Walker(wall, { height: H, stride: STRIDE, ...FEEL });
    w.place(0, 0, 0);
    w.steer({ x: 0.5, z: 1 });
    run(w, 4);
    expect(w.z < 20 - 3.6 + wall.cell && w.x > 20, `at ${w.x},${w.z}`);
});
check('walker: head-on into a wall it slides one way and keeps going that way', () => {
    const wall = new WalkGrid({ bounds: { minX: -200, minZ: -200, maxX: 200, maxZ: 200 }, radius: 3.6, walkable: (_x, z) => z < 20 });
    const w = new Walker(wall, { height: H, stride: STRIDE, ...FEEL });
    w.place(0, 0, 0);
    w.steer({ x: 0, z: 1 });
    let back = 0, lastX = 0;
    run(w, 6, (s) => {
        if (Math.sign(s.x - lastX) < 0 && Math.abs(s.x) > 1) back++;
        lastX = s.x;
    });
    expect(w.z < 20 && Math.abs(w.x) > 15 && back === 0, `at ${w.x},${w.z}, back ${back}`);
});
check('walker: a quarter turn eases in and out in 0.35 to 0.8 s', () => {
    const w = new Walker(open(), { height: H, stride: STRIDE, ...FEEL });
    w.place(0, 0, 0);
    w.go([], 90);
    let first = -1, done = -1, t = 0, worst = 0, last = 0;
    run(w, 2, (s) => {
        t += 1 / 60;
        const step = Math.abs(angleBetween(last, s.yaw));
        last = s.yaw;
        if (first < 0) first = step;
        worst = Math.max(worst, step);
        if (done < 0 && Math.abs(angleBetween(s.yaw, 90)) < 0.5) done = t;
    });
    expect(first < 1 && worst <= 300 / 60 + 1e-6 && done > 0.35 && done < 0.8, `first ${first} worst ${worst} done ${done}`);
});
check('walker: never moves while the clock stands still', () => {
    const w = new Walker(open(), { height: H, stride: STRIDE, ...FEEL });
    w.place(5, 5, 0);
    w.go([{ x: 5, z: 100 }]);
    for (let i = 0; i < 30; i++) w.update(0);
    expect(w.x === 5 && w.z === 5, `moved to ${w.x},${w.z}`);
});

// A key walk along a bank with round rocks on it: the grid makes stairs of every slanted or round
// edge. The keys are picked the way Riverheart's walk tool picks them (tools/build/by-hand.mjs: by the
// angle off the goal, Up under 25 degrees, Up and a side under 70, a side under 110, Down and a side
// under 155, else Down; re-picked every 120 ms), with the camera fixed at each of 24 headings. It
// counts as there within 14 units, and a 1.5 s stretch with the keys held and under 1.5 units moved
// is a stop (the tool's "stuck").
function keysFor(off) {
    const a = Math.abs(off), side = off > 0 ? 1 : -1;
    if (a < 25) return { f: 1, r: 0 };
    if (a < 70) return { f: 1, r: side };
    if (a < 110) return { f: 0, r: side };
    if (a < 155) return { f: -1, r: side };
    return { f: -1, r: 0 };
}
function keyWalk(walkable, start, goal, camYaw, slides, seconds = 40) {
    const g = new WalkGrid({ bounds: { minX: -300, minZ: -300, maxX: 700, maxZ: 500 }, radius: 3.6, walkable });
    const w = new Walker(g, { height: H, stride: STRIDE, ...FEEL, ...(slides ? { slides } : {}) });
    w.place(start.x, start.z, camYaw);
    let stops = 0, from = { x: w.x, z: w.z, t: 0 }, nextPick = 0;
    const f = camYaw * Math.PI / 180, r = (camYaw + 90) * Math.PI / 180;
    for (let t = 0; t < seconds; t += 1 / 60) {
        if (Math.hypot(goal.x - w.x, goal.z - w.z) < 14) return { arrived: true, stops };
        if (t >= nextPick) {
            nextPick = t + 0.12;
            const k = keysFor(angleBetween(camYaw, headingOf(goal.x - w.x, goal.z - w.z)));
            w.steer({ x: Math.sin(f) * k.f + Math.sin(r) * k.r, z: Math.cos(f) * k.f + Math.cos(r) * k.r });
        }
        w.update(1 / 60);
        if (t - from.t >= 1.5) {
            if (Math.hypot(w.x - from.x, w.z - from.z) < 1.5) stops++;
            from = { x: w.x, z: w.z, t };
        }
    }
    return { arrived: false, stops };
}
check('walker pitfall: a key walk along a bank with round rocks: slides capped at 90 degrees give up, the full list arrives every time', () => {
    const bankZ = (x) => 10 + 0.25 * x;
    const rocks = (x, z) => z < bankZ(x) && ![60, 150, 240, 330].some((cx) => Math.hypot(x - cx, z - bankZ(cx)) < 10);
    const goal = { x: 420, z: bankZ(420) - 8 };
    const capped = [25, -25, 50, -50, 75, -75, 90, -90];
    let cappedArrived = 0, fullClean = 0, runs = 0;
    for (let cam = 0; cam < 360; cam += 15) {
        runs++;
        if (keyWalk(rocks, { x: 0, z: -15 }, goal, cam, capped).arrived) cappedArrived++;
        const full = keyWalk(rocks, { x: 0, z: -15 }, goal, cam, null);
        if (full.arrived && full.stops === 0) fullClean++;
    }
    console.log(`       ${runs} camera headings: slides capped at 90 arrive ${cappedArrived}; the full list arrives with no stop ${fullClean}`);
    expect(fullClean === runs, `the full slide list: ${fullClean} of ${runs} with no stop`);
    expect(cappedArrived < runs, 'slides capped at 90 never failed here, so this check proves nothing');
});

// ---------------------------------------------------------------- camera-curve (Riverheart's curve tests)
check('curve: passes every key, at rest at the ends, never overshoots, a hold stays still', () => {
    const times = [0, 1000, 2500, 4000, 6000];
    const values = [0, 10, 10, -5, 3];
    const c = new MonotoneCurve(times, values);
    times.forEach((t, i) => expect(near(c.at(t), values[i], 9), `key ${i}`));
    expect(c.at(1) - c.at(0) < 1e-3 && c.at(6000) - c.at(5999) < 1e-3, 'not at rest at an end');
    for (let t = 0; t <= 6000; t += 5) {
        const i = Math.min(times.length - 2, times.findIndex((x, k) => t <= times[k + 1]));
        const lo = Math.min(values[i], values[i + 1]), hi = Math.max(values[i], values[i + 1]);
        expect(c.at(t) >= lo - 1e-9 && c.at(t) <= hi + 1e-9, `overshoot at ${t}`);
    }
    for (let t = 1000; t <= 2500; t += 10) expect(near(c.at(t), 10, 9), `hold wobbles at ${t}`);
});
check('curve: no corners: the speed changes smoothly through a key', () => {
    const c = new CameraCurve([
        { at: 0, pose: { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 10 }, fov: 40 } },
        { at: 1000, pose: { position: { x: 5, y: 2, z: 1 }, target: { x: 2, y: 0, z: 12 }, fov: 44 } },
        { at: 3000, pose: { position: { x: 12, y: 6, z: 3 }, target: { x: 4, y: 1, z: 20 }, fov: 46 } }
    ]);
    const sp = (t) => { const a = c.at(t).position, b = c.at(t + 1).position; return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); };
    expect(Math.abs(sp(999) - sp(1000)) < 0.002, `${sp(999)} vs ${sp(1000)}`);
});
check('curve: softMax is never below either number and has no corner', () => {
    for (let a = -2; a <= 2; a += 0.01) {
        const m = softMax(a, 0, 0.5);
        expect(m >= Math.max(a, 0) - 1e-12 && softMax(a + 0.001, 0, 0.5) - m < 0.0011, `at ${a}`);
    }
});
check('curve: the look turns the short way across 180 degrees', () => {
    const look = (deg) => ({ x: Math.sin(deg * Math.PI / 180) * 10, y: 0, z: Math.cos(deg * Math.PI / 180) * 10 });
    const c = new CameraCurve([
        { at: 0, pose: { position: { x: 0, y: 0, z: 0 }, target: look(170), fov: 40 } },
        { at: 1000, pose: { position: { x: 0, y: 0, z: 0 }, target: look(-170), fov: 40 } }
    ]);
    const mid = c.at(500).target;
    expect(mid.z < -9.9, `went the long way round: ${JSON.stringify(mid)}`);
});

// ---------------------------------------------------------------- camera-motion
/** Riverheart's tools/cinema/film.mjs smoothness(), verbatim (main 87bc55b), as the reference. */
const refAngle = (a, b) => { const d = a.x * b.x + a.y * b.y + a.z * b.z; return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI; };
const refLookOf = (p) => { const x = p.target.x - p.position.x, y = p.target.y - p.position.y, z = p.target.z - p.position.z; const n = Math.hypot(x, y, z) || 1; return { x: x / n, y: y / n, z: z / n }; };
function refSmoothness(poses) {
    let turn = 0, snap = 0, jolt = 0;
    for (let i = 2; i < poses.length; i++) {
        const a = poses[i - 2], b = poses[i - 1], c = poses[i];
        if (!a || !b || !c) continue;
        const t1 = refAngle(refLookOf(a), refLookOf(b)), t2 = refAngle(refLookOf(b), refLookOf(c));
        turn = Math.max(turn, t2);
        snap = Math.max(snap, Math.abs(t2 - t1));
        const ax = c.position.x - 2 * b.position.x + a.position.x, ay = c.position.y - 2 * b.position.y + a.position.y, az = c.position.z - 2 * b.position.z + a.position.z;
        jolt = Math.max(jolt, Math.hypot(ax, ay, az));
    }
    return { mostTurnDegPerFrame: +turn.toFixed(3), mostTurnChangeDeg: +snap.toFixed(3), mostJoltUnits: +jolt.toFixed(4) };
}
const orbit = (frames, degPerFrame, r) => Array.from({ length: frames }, (_, i) => {
    const a = i * degPerFrame * Math.PI / 180;
    return { position: { x: Math.sin(a) * r, y: 5, z: Math.cos(a) * r }, target: { x: 0, y: 0, z: 0 }, fov: 40 };
});

check('motion: an orbit at 1 degree a frame reads 1 degree, no snap, the orbit\'s own jolt', () => {
    const m = measure(orbit(240, 1, 50));
    const expected = 2 * 50 * (1 - Math.cos(Math.PI / 180));
    expect(Math.abs(m.worst.turn.value - 2 * Math.atan(50 * Math.sin(Math.PI / 360) / Math.hypot(50 * Math.cos(Math.PI / 360), 5)) * 180 / Math.PI) < 1e-6, `turn ${m.worst.turn.value}`);
    expect(m.worst.turnChange.value < 1e-6, `snap ${m.worst.turnChange.value}`);
    expect(Math.abs(m.worst.jolt.value - expected) < 1e-9, `jolt ${m.worst.jolt.value} vs ${expected}`);
});
check('motion: a straight dolly at a steady speed has no turn and no jolt', () => {
    const poses = Array.from({ length: 120 }, (_, i) => ({ position: { x: i * 0.7, y: 3, z: 0 }, target: { x: i * 0.7, y: 0, z: 20 }, fov: 50 }));
    const m = measure(poses);
    expect(m.worst.turn.value < 1e-6 && m.worst.jolt.value < 1e-9, `turn ${m.worst.turn.value} jolt ${m.worst.jolt.value}`);
});
check('motion: a cut is found where it is, and left out when asked', () => {
    const poses = orbit(200, 0.5, 40);
    for (let i = 120; i < 200; i++) poses[i] = { ...poses[i], position: { x: poses[i].position.x + 30, y: 25, z: poses[i].position.z } };
    const raw = measure(poses);
    expect(raw.worst.step.frame === 120 && raw.worst.jolt.frame >= 120 && raw.worst.jolt.frame <= 121, `step at ${raw.worst.step.frame}, jolt at ${raw.worst.jolt.frame}`);
    const cut = measure(poses, { cutStep: 5 });
    expect(cut.cuts.length === 1 && cut.cuts[0].frame === 120, JSON.stringify(cut.cuts));
    expect(cut.worst.jolt.value < 0.1 && cut.worst.turn.value < 1, `with the cut left out: jolt ${cut.worst.jolt.value}, turn ${cut.worst.turn.value}`);
});
check('motion: the same numbers as Riverheart\'s film tool on a flown cutscene curve and on noisy poses', () => {
    const keys = [
        { at: 0, pose: { position: { x: 0, y: 40, z: -80 }, target: { x: 0, y: 10, z: 0 }, fov: 50 } },
        { at: 2500, pose: { position: { x: 60, y: 30, z: -30 }, target: { x: 5, y: 12, z: 5 }, fov: 44 } },
        { at: 6000, pose: { position: { x: 40, y: 15, z: 35 }, target: { x: 0, y: 14, z: 0 }, fov: 40 } },
        { at: 9000, pose: { position: { x: -10, y: 20, z: 50 }, target: { x: 0, y: 12, z: 0 }, fov: 42 } }
    ];
    const curve = new CameraCurve(keys);
    const flown = Array.from({ length: Math.round(9000 / (1000 / 60)) + 1 }, (_, i) => curve.at(i * 1000 / 60));
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const noisy = flown.map((p) => ({ position: { x: p.position.x + rnd() * 0.2, y: p.position.y + rnd() * 0.2, z: p.position.z + rnd() * 0.2 }, target: p.target, fov: p.fov }));
    for (const [name, poses] of [['flown', flown], ['noisy', noisy]]) {
        const ref = refSmoothness(poses);
        const m = measure(poses);
        const firstTurn = m.series.turn[1];
        expect(+m.worst.jolt.value.toFixed(4) === ref.mostJoltUnits, `${name} jolt ${m.worst.jolt.value} vs ${ref.mostJoltUnits}`);
        expect(+m.worst.turnChange.value.toFixed(3) === ref.mostTurnChangeDeg, `${name} snap ${m.worst.turnChange.value} vs ${ref.mostTurnChangeDeg}`);
        expect(+m.worst.turn.value.toFixed(3) === +Math.max(ref.mostTurnDegPerFrame, firstTurn).toFixed(3), `${name} turn ${m.worst.turn.value} vs ${ref.mostTurnDegPerFrame}`);
    }
});
check('motion: the command line reads JSON and NDJSON, and exits 1 only when a bar is broken', () => {
    const poses = orbit(180, 1.2, 30);
    const jsonFile = join(scratch, 'orbit.json'), ndFile = join(scratch, 'orbit.ndjson'), outFile = join(scratch, 'orbit-report.json');
    writeFileSync(jsonFile, JSON.stringify({ poses }));
    writeFileSync(ndFile, poses.map((p) => JSON.stringify({ pose: p })).join('\n'));
    expect(readPoses(JSON.stringify(poses)).length === 180 && readPoses(poses.map((p) => JSON.stringify(p)).join('\n')).length === 180, 'reading');
    const cli = join(here, 'camera-motion.mjs');
    const runCli = (args) => {
        try {
            return { code: 0, out: execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) };
        } catch (error) {
            return { code: error.status, out: String(error.stdout) };
        }
    };
    const pass = runCli([jsonFile, '--height', '30', '--max-turn', '2', '--max-jolt', '0.05H', '--json', outFile]);
    expect(pass.code === 0, `exit ${pass.code}: ${pass.out}`);
    const fail = runCli([ndFile, '--max-turn', '1']);
    expect(fail.code === 1 && /OVER turn/.test(fail.out), `exit ${fail.code}: ${fail.out}`);
    const bad = runCli([join(scratch, 'missing.json')]);
    expect(bad.code === 2, `missing file exit ${bad.code}`);
    console.log(pass.out.trim().split('\n').map((l) => `       ${l}`).join('\n'));
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) {
    console.log('selftest FAILED');
    process.exit(1);
}
console.log('selftest passed');
