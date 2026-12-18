import { beforeAll, expect, it, vi } from 'vitest';
import { CHAR_MASK } from '../../engine-tests/movement/src/controller.mjs';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { angleBetween, headingOf } from '../../engine-tests/movement/src/math.mjs';
import { GroundDrive, stickSpeed } from '../../src/game/morning/ground-drive.mjs';
import { IslandWalk, type WalkFrame } from '../../src/game/morning/island-walk.mjs';
import { sidewaysTurn } from '../../src/game/morning/touch-camera.mjs';
import { keyboardMove, shownCamera, stickAxes } from '../../src/game/morning/walk-input.ts';

const dt = 1 / 60;
const idle = { turn: 0, walk: 0, run: false, held: false, lookYaw: 0, lookPitch: 0, jump: false, distanceIndex: 0 };
const forward = { ...idle, walk: 1 };
const run = { ...forward, run: true };
const left = { ...idle, stick: { x: -1, y: 0 } };
const down = { ...idle, stick: { x: 0, y: -1 } };
const speed = ({ child }: WalkFrame) => Math.hypot(child.velocity[0], child.velocity[2]);
let ammo: unknown;
beforeAll(async () => { ammo = await loadAmmo(); });

function floor(yaw = 0, size = 32) {
    const w = new AmmoWorld(ammo);
    w.add(w.box([size, 0.5, size]), { pos: [0, -0.5, 0], tag: 'ground' });
    const walk = new IslandWalk(w);
    walk.place([0, 0.01, 0], yaw);
    const first = walk.step(0, idle, null);
    const tick = (sample: Parameters<IslandWalk['step']>[1] = idle) => walk.step(dt, sample, null);
    return { w, walk, tick, first };
}

it('uses the whole radius, with 8 quiet pixels and continuous equal speeds at every angle', () => {
    for (let degrees = 0; degrees < 360; degrees += 15) {
        const a = degrees * Math.PI / 180;
        const at = (r: number) => stickSpeed(stickAxes(r * Math.sin(a), r * Math.cos(a)));
        expect(at(0)).toBe(0);
        expect(at(8)).toBeCloseTo(0, 10);
        expect(at(29.6)).toBeCloseTo(1.8);
        expect(at(44)).toBeCloseTo(3.5);
        expect(at(85)).toBeCloseTo(3.5);
        for (let i = 1; i <= 100; i++) {
            const step = at(0.44 * i) - at(0.44 * (i - 1));
            expect(step).toBeGreaterThanOrEqual(0);
            expect(step).toBeLessThanOrEqual(0.06);
        }
    }
});

it.each([false, true])('starts immediately, ramps, brakes and stops within budget, run %s', running => {
    const { tick } = floor();
    const n = running ? 12 : 6, top = running ? 3.5 : 1.8;
    for (let i = 1; i <= n; i++) expect(speed(tick({ ...forward, run: running }))).toBeCloseTo(Math.min(i * 0.3, top));
    const from = tick({ ...forward, run: running }).child.position[2];
    for (let i = 1; i <= (running ? 9 : 5); i++) expect(speed(tick())).toBeCloseTo(Math.max(0, top - i * 0.4));
    expect(tick().child.position[2] - from).toBeCloseTo(running ? 0.226667 : 0.053333, 5);
});

it('brakes through zero without reversing facing, or treating a release as a climb request', () => {
    const { tick } = floor();
    for (let i = 0; i < 10; i++) tick(forward);
    for (const v of [1.4, 1, 0.6, 0.2, 0, -0.3, -0.6, -0.9, -1.2, -1.5, -1.8, -1.8]) {
        const { child } = tick({ ...run, walk: -1 });
        expect(child.velocity[2]).toBeCloseTo(v);
        expect(child.facing).toBe(0);
    }
    const drive = new GroundDrive();
    const ch = { yaw: 0, mode: 'ground', o: {} };
    for (let i = 0; i < 6; i++) drive.read(dt, ch, forward, 0, null);
    const { input } = drive.read(dt, ch, idle, 0, null);
    expect(input.wish[1]).toBeCloseTo(1.4);
    expect(input.climb).toBe(0);
    expect(input.action).toBeFalsy();
});

it('keeps keyboard steering timing at rest and at both speeds', () => {
    for (const sample of [idle, forward, run]) {
        const { tick } = floor();
        let total = 0;
        for (let i = 1; i <= 185; i++) {
            const m = tick({ ...sample, turn: 1 });
            expect(m.turnRate).toBe(Math.min(120, i * 12));
            expect(angleBetween(m.camera.yaw, m.child.facing)).toBeCloseTo(0);
            total += m.turnRate * dt;
            if (i < 185) expect(total).toBeLessThan(360);
        }
        expect(total).toBeGreaterThanOrEqual(360);
    }
    const { tick } = floor();
    for (let i = 0; i < 6; i++) tick({ ...idle, turn: -1 });
    for (let i = 0; i < 6; i++) tick();
    expect(tick().child.facing).toBeCloseTo(7.2);
});

it('does not store a run into a wall or on placement, reset or a change of input owner', () => {
    const { tick, walk, w } = floor();
    const wall = w.add(w.box([5, 1, 0.1]), { pos: [0, 1, 2], tag: 'wall' });
    for (let i = 0; i < 80; i++) if (i < 60) tick(run);
    else {
        const stopped = tick(run);
        expect(speed(stopped)).toBeLessThan(0.001);
        expect(stopped.child.blocked).toBe('solid');
    }
    w.setEnabled(wall, false);
    expect(speed(tick(run))).toBeCloseTo(0.3);
    for (let i = 0; i < 20; i++) tick(run);
    expect(speed(tick(left))).toBeCloseTo(0.3);
    for (let i = 0; i < 20; i++) tick(left);
    expect(speed(tick(run))).toBeCloseTo(0.3);
    for (let i = 0; i < 20; i++) tick(run);
    expect(speed(tick({ ...idle, resetMotion: true }))).toBeCloseTo(0);
    for (let i = 0; i < 20; i++) tick(run);
    walk.place([0, 0.01, 0], 90);
    expect(speed(tick(run))).toBeCloseTo(0.3);
});

it('sweeps the running hands throughout the blend back to a walk and clears it on placement', () => {
    const { tick, walk, w } = floor();
    const sweep = vi.spyOn(w, 'sweepSphere');
    const sweepsArms = (input: typeof forward) => {
        sweep.mockClear();
        tick(input);
        return sweep.mock.calls.some(args => args[2] === 0.4 && args[3] === CHAR_MASK);
    };
    expect(sweepsArms(forward)).toBe(false);
    for (let i = 0; i < 12; i++) expect(sweepsArms(run)).toBe(true);
    // Shift up with W still held: the walk on this same step, not a run that brakes.
    expect(sweepsArms(forward)).toBe(false);
    const walked = tick(forward);
    expect(speed(walked)).toBeCloseTo(1.8);
    expect(walked.child.runHeld).toBe(false);
    expect(sweepsArms(run)).toBe(true);
    walk.place([0, 0.01, 0], 0);
    expect(sweepsArms(forward)).toBe(false);
    sweep.mockRestore();
});

it('can launch with W and carry a running jump through landing without restarting the ramp', () => {
    const { tick, first } = floor();
    expect(first.camera.distance).toBe(3.5);
    expect(first.camera.fov).toBe(55);
    expect(first.camera.pitch).toBeCloseTo(-18.7);
    expect(first.camera.look[1] - first.drawn[1]).toBeCloseTo(0.85);
    const step = tick({ ...forward, jump: true });
    expect(step.child.jumping).toBe(true);
    expect(speed(step)).toBeGreaterThan(0);
    for (let i = 0; i < 75; i++) tick(run);
    expect(tick({ ...run, jump: true }).child.jumping).toBe(true);
    for (let i = 0; i < 60; i++) expect(speed(tick(run))).toBeCloseTo(3.5);
    expect(tick().child.grounded).toBe(true);
});

it('runs along the screen diagonal from an orbit, then returns behind on keyboard input', () => {
    const { tick } = floor(135);
    const view = tick({ ...idle, held: true, lookYaw: 65 }).camera;
    for (let i = 0; i < 48; i++) {
        const m = tick({ ...idle, stick: stickAxes(44, -44) });
        if (i >= 11) expect(speed(m)).toBeCloseTo(3.5);
        expect(angleBetween(view.yaw, headingOf(m.child.velocity[0], m.child.velocity[2]))).toBeCloseTo(-45);
        if (i > 35) expect(angleBetween(view.yaw, m.child.facing)).toBeCloseTo(-45, 2);
    }
    for (let i = 0; i < 120; i++) tick(forward);
    const m = tick();
    expect(m.camera.lookYaw).toBe(0);
    expect(angleBetween(m.camera.yaw, m.child.facing)).toBeCloseTo(0);
});

it('holds left for five seconds, releases and taps again without a quarter-turn snap', () => {
    const { tick, first } = floor(175);
    let previous = first, arc = 0;
    for (let i = 0; i < 356; i++) {
        const push = i < 300 || (i >= 325 && i < 331);
        const m = tick(push ? left : idle);
        const yaw = angleBetween(previous.camera.yaw, m.camera.yaw);
        if (push) expect(angleBetween(previous.camera.yaw, headingOf(m.child.velocity[0], m.child.velocity[2]))).toBeCloseTo(90);
        expect(Math.abs(yaw)).toBeLessThan(1);
        expect(Math.abs(angleBetween(previous.child.facing, m.child.facing))).toBeLessThanOrEqual(500 * dt + 1e-7);
        arc += yaw;
        previous = m;
    }
    expect(arc).toBeGreaterThan(270);
    expect(arc).toBeLessThan(300);
});

it('turns toward the viewer without spinning the camera on the pull, brake or release', () => {
    const { tick } = floor(30);
    for (let i = 0; i < 150; i++) {
        const m = tick(i < 120 ? down : idle);
        expect(m.camera.yaw).toBeCloseTo(30);
        if (i === 60) {
            expect(speed(m)).toBeCloseTo(3.5);
            expect(m.child.facing).toBeCloseTo(-150);
        }
    }
});

it('uses one eye for both bearings, observes the angular cutoff, and gives the last drag two seconds', () => {
    const eye = [0, 0, -3.5], from = [0, 0, 0];
    expect(sidewaysTurn(eye, from, [0, 3, -0.05], dt)).toBe(0);
    expect(sidewaysTurn(eye, from, [0.02, 0, 0], dt)).toBe(0);
    expect(sidewaysTurn(eye, from, [0.04, 0, 0], dt)).toBeCloseTo(Math.atan2(0.04, 3.5) * 180 / Math.PI);
    const { tick } = floor();
    expect(tick({ ...left, held: true, lookYaw: 40 }).camera.yaw).toBeCloseTo(40);
    for (let i = 0; i < 160; i++) expect(tick({ ...left, held: true }).camera.yaw).toBeCloseTo(40);
    for (let i = 0; i < 120; i++) expect(tick(left).camera.yaw).toBeCloseTo(40);
    expect(tick(left).camera.yaw).toBeGreaterThan(40.9);
});

it('walks to screen right on D, and walks the frame the run key lifts', () => {
    const right = keyboardMove(1, 0, false);
    const { tick } = floor();
    let moved = tick({ ...idle, stick: right! });
    for (let i = 0; i < 40; i++) moved = tick({ ...idle, stick: right! });
    // Camera starts behind him, looking down +Z. Screen right is -X.
    expect(moved.child.position[0]).toBeLessThan(-0.5);
    expect(Math.abs(moved.child.position[2])).toBeLessThan(0.35);
    expect(speed(moved)).toBeCloseTo(1.8);
    expect(moved.child.runHeld).toBe(false);

    const { tick: go } = floor();
    const running = keyboardMove(0, 1, true);
    const walking = keyboardMove(0, 1, false);
    for (let i = 0; i < 20; i++) go({ ...idle, stick: running! });
    const step = go({ ...idle, stick: walking! });
    expect(speed(step)).toBeCloseTo(1.8);
    expect(step.child.runHeld).toBe(false);
    expect(step.child.coasting).toBe(false);
    const slowing = go({ ...idle });
    expect(slowing.child.coasting).toBe(true);

    const page = globalThis as { __game?: { camera: { state(): { eye: number[]; aim: number[] } | null } } };
    page.__game = { camera: { state: () => ({ eye: [0, 2, -4], aim: [0, 1, 4] }) } };
    expect(shownCamera(null)).toEqual({ pos: [0, 2, -4], look: [0, 1, 4] });
    page.__game = { camera: { state: () => null } };
    expect(shownCamera({ pos: [1, 0, 0], look: [0, 0, 1] })).toEqual({ pos: [1, 0, 0], look: [0, 0, 1] });
    delete page.__game;
});

it('rearms a rescued horizontal stick only after release or reversal', () => {
    const { tick, walk } = floor(0, 1);
    let count = 0;
    for (let i = 0; i < 300; i++) {
        const m = tick(left);
        if (walk.respawned) count++;
        if (count) expect(speed(m)).toBeCloseTo(0);
    }
    expect(count).toBe(1);
    expect(speed(tick({ ...idle, stick: { x: 1, y: 0 } }))).toBeCloseTo(0.3);
});
