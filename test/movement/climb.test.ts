// The trellis climb in the shared movement code (engine-tests/movement/src/controller.mjs, the movement proof's
// controller, which the grey box and the roost lesson's copy use), on the same ammo build the game runs.
//
// Two faults the world grey box found and fixed only in its own subclass (2026-12-07, world-greybox notes,
// problem 3), now fixed in the shared controller, each with its test:
// 1. The climb's two phases over the top took the trellis's top (measured from the trellis's foot) as a world
//    height. The proof's trellis stood at y = 0, so it never showed; the bakery's stands on its yard's paving 3 cm
//    up, and the feet went 1 cm into the stone top going over it.
// 2. The climb down started from anywhere within 0.8 m of the trellis's top without lining the child up first, so
//    going over the edge the body swung through a rail (73 mm when 9 cm off the middle, in the grey box).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { AmmoWorld, G, glbColliders, readGlb } from '../../engine-tests/movement/src/ammo-world.mjs';
import { Controller } from '../../engine-tests/movement/src/controller.mjs';
import { turnAndWalk } from '../../engine-tests/movement/src/player.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { angleBetween, dirToWorld, qYaw, toLocal, toWorld } from '../../engine-tests/movement/src/math.mjs';

type V3 = [number, number, number];
const here = path.dirname(fileURLToPath(import.meta.url));
const MOVEMENT = path.join(here, '..', '..', 'engine-tests', 'movement');
const STEP = 1 / 60;
/** aw-trellis@1.0.0's own record: its roof line 3.58088 m above its foot. */
const TOP = 3.58088;

let Ammo: unknown;
let trellisGlb: unknown;
beforeAll(async () => {
    Ammo = await loadAmmo();
    trellisGlb = readGlb(fs.readFileSync(path.join(MOVEMENT, 'library', 'aw-trellis', 'trellis.glb')));
});

/**
 * The trellis against a house with its roof, as the movement proof's course builds it (course.mjs, station D), but
 * with the trellis's foot `base` metres up (on paving or a step) and turned to face `yaw`.
 */
function trellisWorld(base: number, yaw = 0) {
    const w = new AmmoWorld(Ammo);
    w.add(w.plane([0, 1, 0], 0), { group: G.STATIC, tag: 'ground' });
    const rot = qYaw(yaw);
    const pose = { pos: [3, base, -2] as V3, rot };
    const roofTop = base + TOP, slab = 0.08, under = roofTop - slab;
    const tr = { name: 'trellis', pose, face: dirToWorld(pose, [0, 0, 1]), top: TOP, width: 0.5 };
    const at = (l: V3): V3 => toWorld(pose, l) as V3;
    // what the trellis stands on: a step as wide as the house, out in front of it
    if (base > 0) w.add(w.box([1.6, base / 2, 1.0]), { pos: at([0, -base / 2, 0.84]), rot, group: G.STATIC, tag: 'static' });
    // the house behind it, its face 0.16 m behind the rungs; the roof slab on top, its edge 0.045 m behind them
    w.add(w.box([1.6, under / 2, 1.6]), { pos: at([0, under / 2 - base, -0.16 - 1.6]), rot, group: G.STATIC, tag: 'wall' });
    w.add(w.box([1.7, slab / 2, 1.7]), { pos: at([0, TOP - slab / 2, -0.045 - 1.7]), rot, group: G.STATIC, tag: 'roof', info: { roofOf: tr } });
    for (const col of glbColliders(trellisGlb)) {
        const pts = col.points.map((p: number[]) => toWorld(pose, p));
        const main = col.name === 'trellis.collision';
        w.add(w.hull(pts), { group: G.TRELLIS, tag: main ? 'trellis' : 'trellis-rail', info: { trellis: tr } });
    }
    const ch = new Controller(w);
    return { w, ch, tr, roofTop, at };
}

type World = ReturnType<typeof trellisWorld>;
interface ClimbRun { deepestMm: number; feetUnderRoofMm: number; ended: string | null; startLocal: V3 | null; seconds: number; lineUpSeconds: number }

/**
 * Walks `wish` (metres a second, world x and z), presses Action once, then holds the climb key (`climb`) until
 * it ends. Measures the deepest the body goes into anything, and how far the feet ever are under the roof's top
 * while over the roof.
 */
function climbRun(world: World, wish: [number, number], climb: 1 | -1, maxSeconds = 40): ClimbRun {
    const { ch, tr, roofTop } = world;
    let deepest = 0, under = 0, startLocal: V3 | null = null, lineUp = 0, pressed = false;
    const startEvents = ch.events.length;
    const t0 = ch.t;
    for (let i = 0; i < maxSeconds / STEP; i++) {
        const climbing = ch.task?.kind === 'climb';
        const action: boolean = !pressed && ch.availableAction() === 'climb';
        ch.step(STEP, climbing ? { wish: [0, 0], climb } : { wish, action });
        pressed ||= action;
        if (!climbing && ch.task?.kind === 'climb') startLocal = toLocal(tr.pose, ch.task.from) as V3;
        if (!climbing && ch.task?.kind !== 'climb' && startLocal === null) lineUp += STEP;
        deepest = Math.max(deepest, ch.depth);
        if (toLocal(tr.pose, ch.pos)[2] < -0.05) under = Math.max(under, roofTop - ch.pos[1]);
        const end = ch.events.slice(startEvents).find((e: { type: string }) => e.type === 'climb-end');
        if (end && !ch.task) return { deepestMm: deepest * 1000, feetUnderRoofMm: under * 1000, ended: end.where, startLocal, seconds: ch.t - t0, lineUpSeconds: lineUp };
    }
    return { deepestMm: deepest * 1000, feetUnderRoofMm: under * 1000, ended: null, startLocal, seconds: ch.t - t0, lineUpSeconds: lineUp };
}

/** Puts the child at a point given in the trellis's frame (feet on whatever is under it). */
function placeLocal(world: World, local: V3, yaw: number): void {
    const p = world.at(local);
    world.ch.place([p[0], p[1] + 0.02, p[2]], yaw);
}

describe('the trellis climb over the top, on a trellis standing on something (paving, a step)', () => {
    for (const base of [0.03, 0.2]) {
        it(`never takes the trellis's top for a world height: up and down with its foot ${base} m up`, () => {
            const world = trellisWorld(base, 30);
            const { ch, tr, roofTop } = world;
            // up: from 1.2 m in front, walking into it
            placeLocal(world, [0, 0, 1.2], 180 + 30);
            const into = dirToWorld(tr.pose, [0, 0, -1]);
            const up = climbRun(world, [into[0] * 0.8, into[2] * 0.8], 1);
            expect(up.ended).toBe('top');
            expect(up.deepestMm).toBeLessThanOrEqual(1);
            expect(up.feetUnderRoofMm).toBeLessThanOrEqual(1);
            expect(Math.abs(ch.pos[1] - roofTop)).toBeLessThanOrEqual(0.01);
            expect(ch.mode).toBe('ground');
            // and down again: walking to the edge above it
            const out = dirToWorld(tr.pose, [0, 0, 1]);
            const down = climbRun(world, [out[0] * 0.8, out[2] * 0.8], -1);
            expect(down.ended).toBe('bottom');
            expect(down.deepestMm).toBeLessThanOrEqual(1);
            expect(down.feetUnderRoofMm).toBeLessThanOrEqual(1);
            expect(Math.abs(ch.pos[1] - base)).toBeLessThanOrEqual(0.01);
        });
    }
});

describe('the climb down from the roof lines the child up on the trellis first', () => {
    it('turns the body and camera together through a half-turn as the feet line up and mount', () => {
        const { w, at, ch } = trellisWorld(0);
        const walk = new IslandWalk(w);
        const start = at([0.2, TOP + 0.01, -0.72]);
        walk.place(start, 0);
        ch.place(start, 0);
        const sample = { walk: 0, turn: 0, run: false, jump: false, action: false, held: false,
            lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
        let frame = walk.step(0, sample, null);
        let total = 0, turnRate = 0, peakRawJump = 0, mounted = false;
        for (let i = 0; i < 210; i++) {
            const before = frame.child.facing, raw = ch.yaw;
            const input = { ...sample, walk: i >= 15 ? 1 : 0, turn: i >= 15 ? -1 : 0, action: i === 15 };
            const control = turnAndWalk(STEP, ch, input, turnRate);
            turnRate = control.turnRate;
            ch.step(STEP, control.input);
            frame = walk.step(STEP, input, null);
            expect(frame.child.position).toEqual(ch.pos);
            expect(frame.child.mode).toBe(ch.mode);
            const change = angleBetween(before, frame.child.facing);
            total += change;
            peakRawJump = Math.max(peakRawJump, Math.abs(angleBetween(raw, ch.yaw)));
            mounted ||= frame.child.mode === 'climb';
            expect(Math.abs(change)).toBeLessThanOrEqual(2.000001);
            expect(angleBetween(frame.child.facing, frame.camera.yaw)).toBeCloseTo(0, 6);
        }
        expect(mounted).toBe(true);
        expect(peakRawJump).toBeGreaterThan(70);
        expect(total).toBeCloseTo(180, 6);
        expect(angleBetween(frame.child.facing, ch.yaw)).toBeCloseTo(0, 6);
    });

    for (const [off, back] of [[0.09, 0.3], [0.2, 0.3], [-0.4, 0.2], [0.3, -0.1]] as const) {
        it(`walking to the edge ${off} m off the trellis's middle (${back} m back from where the climb ends at the top): never through a rail`, () => {
            const world = trellisWorld(0.03, -20);
            const { ch, tr } = world;
            const c = ch.o.climb;
            placeLocal(world, [off, TOP, -c.roofBack - back], -20);
            const out = dirToWorld(tr.pose, [0, 0, 1]);
            const down = climbRun(world, [out[0] * 0.8, out[2] * 0.8], -1);
            expect(down.ended).toBe('bottom');
            // it went over from the trellis's middle, where the climb up arrives
            expect(down.startLocal).not.toBeNull();
            expect(Math.abs(down.startLocal![0])).toBeLessThanOrEqual(0.005);
            expect(Math.abs(down.startLocal![2] + c.roofBack)).toBeLessThanOrEqual(0.005);
            expect(down.deepestMm).toBeLessThanOrEqual(1);
            // lining up is a few steps, not a wait: at a walk, about as long as the way there
            expect(down.lineUpSeconds).toBeLessThanOrEqual(Math.hypot(off, back) / 0.8 + 0.5);
        });
    }

    it('a child already lined up goes over at once (the climb up ends where the climb down starts)', () => {
        const world = trellisWorld(0.03);
        const { ch, tr } = world;
        placeLocal(world, [0, TOP, -ch.o.climb.roofBack], 0);
        const out = dirToWorld(tr.pose, [0, 0, 1]);
        const down = climbRun(world, [out[0] * 0.8, out[2] * 0.8], -1);
        expect(down.ended).toBe('bottom');
        expect(down.lineUpSeconds).toBeLessThanOrEqual(STEP + 1e-9);
        expect(down.deepestMm).toBeLessThanOrEqual(1);
    });

    it('walking along the roof past the trellis, not toward its edge, never starts a climb', () => {
        const world = trellisWorld(0.03);
        const { ch, tr } = world;
        placeLocal(world, [-1.2, TOP, -0.6], 90);
        const along = dirToWorld(tr.pose, [1, 0, 0]);
        for (let i = 0; i < 3 / STEP; i++) ch.step(STEP, { wish: [along[0] * 0.8, along[2] * 0.8] });
        expect(ch.events.some((e: { type: string }) => e.type === 'climb')).toBe(false);
        expect(ch.mode).toBe('ground');
    });
});

it('turns the drawing and camera onto a ledge without changing the mantle path', () => {
    const world = new AmmoWorld(Ammo);
    world.add(world.box([4, 0.1, 4]), { pos: [0, -0.1, 0], tag: 'ground' });
    world.add(world.box([2, 0.4, 1]), { pos: [0, 0.4, 2], tag: 'fixture' });
    const walk = new IslandWalk(world), physical = new Controller(world);
    const start: V3 = [0, 0.01, 0];
    walk.place(start, 14);
    physical.place(start, 14);
    const input = { walk: 1, turn: 0, run: false, jump: false, action: false, held: false,
        lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    let frame = walk.step(0, input, null);
    let began = false, finished = false, largestForcedYaw = 0, pace = 0;
    for (let i = 0; i < 160; i++) {
        const previous = frame.child.facing, raw = physical.yaw;
        input.action = !began && physical.availableAction() === 'mantle';
        // The reference capsule receives the same six-tick start on both sides of the mantle.
        pace = physical.task ? 0 : Math.min(1.8, pace + 18 * STEP);
        physical.step(STEP, turnAndWalk(STEP, physical, input, 0, pace).input);
        frame = walk.step(STEP, input, null);
        began ||= frame.child.mode === 'mantle';
        finished ||= began && frame.child.mode === 'ground';
        largestForcedYaw = Math.max(largestForcedYaw, Math.abs(angleBetween(raw, physical.yaw)));
        expect(frame.child.position).toEqual(physical.pos);
        expect(frame.child.mode).toBe(physical.mode);
        expect(Math.abs(angleBetween(previous, frame.child.facing))).toBeLessThanOrEqual(2.000001);
        expect(angleBetween(frame.child.facing, frame.camera.yaw)).toBeCloseTo(0, 6);
    }
    expect(finished).toBe(true);
    expect(largestForcedYaw).toBeGreaterThan(12);
    expect(angleBetween(frame.child.facing, physical.yaw)).toBeCloseTo(0, 6);
});
