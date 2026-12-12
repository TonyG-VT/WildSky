// Round 6 camera checks. Each one fails on 1f9c894 and passes after its fix.
import { expect, it } from 'vitest';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';

const stub = { sweepSphere: () => ({ hit: false }), ray: () => ({ hit: false }) };
const DT = 1 / 60;
const LOOK = [0, 1.3, 0];

// A point on the 0.524 m ring outsideChild uses once the arm is inside the child.
function onRing(bearingDeg: number, yOff: number): number[] {
    const horiz = Math.sqrt(Math.max(0, 0.524 * 0.524 - yOff * yOff));
    const b = bearingDeg * Math.PI / 180;
    return [LOOK[0] + horiz * Math.sin(b), LOOK[1] + yOff, LOOK[2] + horiz * Math.cos(b)];
}

function inside(bearingDeg: number): number[] {
    const b = bearingDeg * Math.PI / 180;
    return [LOOK[0] + 0.2 * Math.sin(b), LOOK[1] - 0.25, LOOK[2] + 0.2 * Math.cos(b)];
}

function gap(a: number[], b: number[]): number {
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function bear(p: number[]): number {
    return Math.atan2(p[0] - LOOK[0], p[2] - LOOK[2]) * 180 / Math.PI;
}

// The garden alley (my-04 frames 376 to 412) and the bakery door (my-03 frames
// 348 to 380) drop the eye 22 cm onto this ring in one frame, then hop about
// 6 degrees between two clear bearings. Each hop is about 5 cm, under the
// 4.4 m/s pull-in, so a speed cap alone does not stop it.
it('holds a clear eye when the short-arm bearing flips, and still follows a steady turn', () => {
    const camera = new ViewCamera(stub);
    const previous = onRing(-62, 0.12);
    camera.pose = { pos: previous, yaw: 0, pitch: -18.7 } as NonNullable<typeof camera.pose>;

    const first = camera.outsideChild(inside(-60), LOOK, 0, DT);
    // 4.4 m/s is 7.3 cm a frame. The filmed drop is 22 cm.
    expect(gap(first, previous)).toBeLessThanOrEqual(4.4 * DT + 1e-6);

    const hopped: number[][] = [first];
    for (let i = 0; i < 12; i++) {
        camera.pose = { ...camera.pose, pos: hopped[hopped.length - 1] } as NonNullable<typeof camera.pose>;
        hopped.push(camera.outsideChild(inside(i % 2 === 0 ? -66 : -60), LOOK, 0, DT));
    }
    let maxHop = 0;
    for (let i = 1; i < hopped.length; i++) maxHop = Math.max(maxHop, gap(hopped[i], hopped[i - 1]));
    // Once the eye is down on the ring, the two bearings must stop trading.
    const settled = hopped.filter((p) => Math.abs(p[1] - (LOOK[1] - 0.25)) < 0.02);
    let minBear = Infinity;
    let maxBear = -Infinity;
    for (const p of settled) {
        const b = bear(p);
        minBear = Math.min(minBear, b);
        maxBear = Math.max(maxBear, b);
    }
    expect(settled.length).toBeGreaterThan(4);
    expect(maxHop).toBeLessThanOrEqual(4.4 * DT + 1e-6);
    expect(maxBear - minBear).toBeLessThan(2);

    const follower = new ViewCamera(stub);
    let eye = onRing(0, 0);
    follower.pose = { pos: eye, yaw: 0, pitch: -18.7 } as NonNullable<typeof follower.pose>;
    let maxStep = 0;
    for (let i = 1; i <= 30; i++) {
        const next = follower.outsideChild(inside(i * 2), LOOK, 0, DT);
        maxStep = Math.max(maxStep, gap(next, eye));
        eye = next;
        follower.pose = { ...follower.pose, pos: eye } as NonNullable<typeof follower.pose>;
    }
    expect(maxStep).toBeLessThanOrEqual(4.4 * DT + 1e-6);
    // 120°/s is 2° a frame, so half a second of a steady turn has to be followed.
    expect(bear(eye)).toBeGreaterThan(20);

    const back = new ViewCamera(stub);
    let held = onRing(0, -0.25);
    back.pose = { pos: held, yaw: 0, pitch: -18.7 } as NonNullable<typeof back.pose>;
    for (let i = 0; i < 15; i++) {
        const next = back.outsideChild(inside(-20), LOOK, 0, DT);
        expect(gap(next, LOOK)).toBeGreaterThanOrEqual(0.52 - 1e-4);
        held = next;
        back.pose = { ...back.pose, pos: held } as NonNullable<typeof back.pose>;
    }
    expect(bear(held)).toBeLessThan(-12);
});

// The brake settle reaches a clear ring 30 cm below an arm that is still
// extended. Parking that eye is what left the idle pitch at 12°. The arm is
// long enough that the drop is the baseline jump; easing it settled at 30°.
it('drops a high extended eye onto the clear ring', () => {
    const camera = new ViewCamera(stub);
    const eye = [0, LOOK[1], 0.62];
    camera.pose = { pos: eye, yaw: 0, pitch: -18.7 } as NonNullable<typeof camera.pose>;
    const next = camera.outsideChild(inside(0), LOOK, 0, DT);
    expect(eye[1] - next[1]).toBeGreaterThan(0.2);
    expect(gap(next, LOOK)).toBeGreaterThanOrEqual(0.52);
});

// The low-view candidate also calls outsideChild. Its goal is often outside
// the hood, and that call used to forget the bearing the committed eye had
// just chosen. The garden buzz then starts again on the next frame.
it('keeps the held bearing when another call sees a clear goal', () => {
    const camera = new ViewCamera(stub);
    const eye = onRing(-60, -0.25);
    camera.pose = { pos: eye, yaw: 0, pitch: -18.7 } as NonNullable<typeof camera.pose>;
    camera.ringSign = 1;
    camera.outsideChild([0, LOOK[1] - 0.25, 0.9], LOOK, 0, DT, false);
    const held = camera.outsideChild(inside(-66), LOOK, 0, DT, true);
    expect(Math.abs(bear(held) - bear(eye))).toBeLessThan(1);
});

// An extended eye already level with the ring takes the clear point. That is
// the baseline jump the brake turn uses. It has to stay outside the child.
it('keeps a level extended eye outside the child', () => {
    const camera = new ViewCamera(stub);
    const eye = [0, LOOK[1] - 0.25, 0.7];
    camera.pose = { pos: eye, yaw: 0, pitch: -18.7 } as NonNullable<typeof camera.pose>;
    const next = camera.outsideChild(inside(0), LOOK, 0, DT);
    expect(gap(next, LOOK)).toBeGreaterThanOrEqual(0.52);
    expect(Math.abs(next[1] - (LOOK[1] - 0.25))).toBeLessThan(0.02);
});

// A brace can leave the spring inside the hood, where a sweep from that eye
// never gets out. That jump stays. The garden hop is the other case: the
// previous eye was already clear.
it('still steps out to the ring when the previous eye is inside the child', () => {
    const camera = new ViewCamera(stub);
    camera.pose = { pos: [0.05, 1.3, 0.08], yaw: 0, pitch: -18.7 } as NonNullable<typeof camera.pose>;
    const out = camera.outsideChild(inside(0), LOOK, 0, DT);
    const fromLook = Math.hypot(out[0] - LOOK[0], out[1] - LOOK[1], out[2] - LOOK[2]);
    expect(fromLook).toBeGreaterThanOrEqual(0.52);
});

function crownOf(view: { pos: number[]; look: number[]; fov: number }, feet: number[]): number {
    const f = [view.look[0] - view.pos[0], view.look[1] - view.pos[1], view.look[2] - view.pos[2]];
    const fl = Math.hypot(f[0], f[1], f[2]) || 1;
    const fx = f[0] / fl, fy = f[1] / fl, fz = f[2] / fl;
    const rl = Math.hypot(-fz, fx) || 1;
    const rx = -fz / rl, rz = fx / rl;
    const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    const tanHalf = Math.tan((view.fov * Math.PI / 180) / 2);
    const dx = feet[0] - view.pos[0], dy = feet[1] + 1.46 - view.pos[1], dz = feet[2] - view.pos[2];
    const cz = dx * fx + dy * fy + dz * fz;
    if (cz <= 0.05) return -1;
    return 0.5 - 0.5 * ((dx * ux + dy * uy + dz * uz) / (cz * tanHalf));
}

// Facing north at the brake, then a standing turn. The roof fit switches in
// one frame (the grounded film's +1.24° at frame 27 and −1.24° at frame 64).
// The aim used to drop 12.7 mm. A step shake.py ignores is under about 4 mm.
it('lets the roof fit change without dropping the aim in one frame', async () => {
    const built = readWorld('low');
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['windmill']);
    const box = (pos: [number, number, number], full: [number, number, number], tag: string) => {
        const half: [number, number, number] = [full[0] / 2, full[1] / 2, full[2] / 2];
        world.add(world.box(half), { pos, tag, info: { part: tag } });
    };
    const ox = -92.2, oy = 15, oz = -46.3;
    box([ox, oy + 0.7, oz - 0.6], [2.1, 0.13, 0.57], 'plank');
    for (let i = 0; i < 7; i++) {
        const x = ox + (i - 3) * 0.24;
        box([x, oy + 1.02, oz - 0.53], [0.095, 0.37, 0.07], 'installed brace');
        box([x, oy + 1.01, oz - 0.61], [0.18, 0.44, 0.12], 'brace socket');
    }
    const walker = new IslandWalk(world);
    walker.place([-92, 15.05, -46.32], 90);
    const still = { turn: 0, walk: 0, run: false, jump: false, distanceIndex: 0, lookYaw: 0, lookPitch: 0, held: false };
    let prevLook = 0;
    let maxDy = 0;
    let minCrown = 1;
    const steps: number[] = [];
    for (let i = 0; i < 140; i++) {
        const frame = walker.step(1 / 60, { ...still, turn: i > 20 ? -1 : 0 }, null);
        const view = frame.camera;
        const feet = frame.drawn as number[];
        const dy = i ? view.look[1] - prevLook : 0;
        steps.push(dy);
        if (i > 40 && i < 110) maxDy = Math.max(maxDy, Math.abs(dy));
        // The v32 ladder shortens the arm again after the aim check ends.
        minCrown = Math.min(minCrown, crownOf(view, feet));
        prevLook = view.look[1];
        expect(Math.abs(view.pitch)).toBeLessThanOrEqual(38);
    }
    // A 0.03°/frame release of the 1.24° fit lasts about 0.7 s. The grounded
    // film starts lengthening the arm 0.2 s after the fit lets go, so the
    // glide has to be finished before that.
    let run = 0;
    let longest = 0;
    for (let i = 41; i < 110; i++) {
        if (Math.abs(steps[i]) > 0.0003) {
            run += 1;
            longest = Math.max(longest, run);
        } else run = 0;
    }
    expect(maxDy).toBeLessThan(0.004);
    expect(longest).toBeLessThanOrEqual(12);
    expect(minCrown).toBeGreaterThanOrEqual(0.05);
});
