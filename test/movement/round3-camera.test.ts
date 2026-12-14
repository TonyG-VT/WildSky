// Round 3 camera checks. Each one fails on 551bc94 and passes after its fix.
import { expect, it } from 'vitest';
import { AmmoWorld } from '../../engine-tests/movement/src/ammo-world.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { CAM_MASK } from '../../engine-tests/movement/src/camera.mjs';

// The mill's brake boards are scene fixtures, not part of the structure mesh.
// Their sizes are the ones workshop.ts builds at stops.brake.
async function brakeDeck() {
    const built = readWorld('low');
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, [], [], ['windmill']);
    const box = (pos: [number, number, number], full: [number, number, number], tag: string) => {
        const half: [number, number, number] = [full[0] / 2, full[1] / 2, full[2] / 2];
        world.add(world.box(half), { pos, tag, info: { part: tag } });
    };
    for (let i = 0; i < 9; i++) box([-95.1 + i * 0.48, 14.93, -46.39], [0.47, 0.14, 2.07], 'Deck board');
    for (const xx of [-95, -91.3]) for (const zz of [-47.2, -45.6]) {
        const ground = world.ray([xx, 14, zz], [xx, 8, zz]);
        const baseY = ground.hit ? ground.point[1] : 10;
        box([xx, (15 + baseY) / 2, zz], [0.15, Math.max(0.2, 15 - baseY), 0.15] as [number, number, number], 'Deck upright');
    }
    const ox = -92.2, oy = 15, oz = -46.3;
    box([ox, oy + 0.7, oz - 0.6], [2.1, 0.13, 0.57], 'plank');
    for (const side of [-1, 1]) box([ox + side * 0.798, oy + 0.35, oz - 0.6], [0.13, 0.7, 0.4], 'trestle');
    box([ox, oy + 0.765, oz - 0.325], [2.1, 0.045, 0.035], 'edge');
    // The gauge braces stand just behind the child. The live deck's camera
    // used to stop on them, inside the hood. The test world has to include them.
    for (let i = 0; i < 7; i++) {
        const x = ox + (i - 3) * 0.24;
        box([x, oy + 1.02, oz - 0.53], [0.095, 0.37, 0.07], 'installed brace');
        box([x, oy + 1.01, oz - 0.61], [0.18, 0.44, 0.12], 'brace socket');
    }
    return world;
}

const still = { turn: 0, walk: 0, run: false, jump: false, distanceIndex: 0, lookYaw: 0, lookPitch: 0, held: false };

// The picture's crown, 0 at the top of a 16:9 frame. Matches the filmed projection.
function crownRow(view: { pos: number[]; look: number[]; fov: number }, feet: number[]): number {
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

it('keeps the lens outside the child through a full turn at the brake spot', async () => {
    const world = await brakeDeck();
    const walker = new IslandWalk(world);
    // Facing north, back to the south rail, which is the turn that put the lens in the hood.
    walker.place([-92, 15.05, -46.32], 0);
    let minChest = Infinity, maxPitch = -Infinity, maxStep = 0, minCrown = 1, maxCrown = 0;
    let previous = 0;
    const frames = 40 + 360;
    for (let i = 0; i < frames; i++) {
        const frame = walker.step(1 / 60, { ...still, turn: i >= 40 ? -1 : 0 }, null);
        const view = frame.camera;
        const feet = frame.drawn as number[];
        const chest = Math.hypot(view.pos[0] - feet[0], view.pos[1] - (feet[1] + 0.85), view.pos[2] - feet[2]);
        const crownY = crownRow(view, feet);
        minChest = Math.min(minChest, chest);
        maxPitch = Math.max(maxPitch, view.pitch);
        minCrown = Math.min(minCrown, crownY);
        maxCrown = Math.max(maxCrown, crownY);
        if (i) maxStep = Math.max(maxStep, Math.abs(view.pitch - previous));
        previous = view.pitch;
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
        expect(feet[1]).toBeGreaterThan(14.5);
    }
    // 0.52 m from the chest leaves the 0.18 m lens outside a 0.26 m body.
    expect(minChest).toBeGreaterThanOrEqual(0.52);
    expect(maxPitch).toBeLessThanOrEqual(38);
    // 96°/s is 1.6° a tick. The last bit of the clamp can land a hair over.
    expect(maxStep).toBeLessThanOrEqual(1.6 + 1e-6);
    expect(minCrown).toBeGreaterThanOrEqual(0.05);
    expect(maxCrown).toBeLessThan(0.85);
});

// The same beam the round 2 probe turned under. Half extents, matching that probe
// and the ledge tests: full size 4 x 0.30 x 0.50 m, underside near the child's head.
it('keeps the pitch within 96 degrees a second under the shipped beam', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([2, 0.15, 0.25]), { pos: [0, 1.39, 0.55], tag: 'beam' });
    world.add(world.box([20, 0.2, 20]), { pos: [0, -0.2, 0], tag: 'ground' });
    const walker = new IslandWalk(world);
    walker.place([0, 0.01, 0], 180);
    const input = { turn: 1, walk: 0, run: false, jump: false, distanceIndex: 0, lookYaw: 0, lookPitch: 0, held: false };
    let previous = walker.step(0, input, null).camera;
    let maxStep = 0;
    let minCrown = 1;
    let maxCrown = 0;
    for (let i = 0; i < 240; i++) {
        const frame = walker.step(1 / 60, input, null);
        const view = frame.camera;
        const feet = frame.drawn as number[];
        const flat = Math.hypot(view.pos[0] - feet[0], view.pos[2] - feet[2]);
        const elevation = Math.atan2(feet[1] + 1.46 - view.pos[1], Math.max(0.001, flat)) - view.pitch * Math.PI / 180;
        const crownY = 0.5 - Math.tan(elevation) / (2 * Math.tan(view.fov * Math.PI / 360));
        maxStep = Math.max(maxStep, Math.abs(view.pitch - previous.pitch));
        minCrown = Math.min(minCrown, crownY);
        maxCrown = Math.max(maxCrown, crownY);
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
        expect(world.sweepSphere(view.look, view.pos, 0.18, CAM_MASK).hit).toBe(false);
        previous = view;
    }
    expect(maxStep).toBeLessThanOrEqual(1.6 + 1e-6);
    expect(minCrown).toBeGreaterThanOrEqual(0.05);
    expect(maxCrown).toBeLessThan(0.85);
});

// Walking off the end of a wall used to assign the corner weight in one frame
// once the shoulder dropped through 0.6. It now eases at 6.8 a second.
it('eases the corner weight when the shoulder leaves a wall', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([0.15, 2, 6]), { pos: [-1.15, 1, 2], tag: 'wall' });
    const camera = new ViewCamera(world);
    let previous = 0;
    let maxStep = 0;
    for (let i = 0; i < 280; i++) {
        const z = Math.min(7.2, -0.4 + i * 0.03);
        const yaw = i < 180 ? 0 : Math.min(140, (i - 180) * 2);
        camera.update(1 / 60, { pos: [0, 0, z], yaw, moving: z < 7.2, turning: i >= 180 });
        if (i) maxStep = Math.max(maxStep, Math.abs(camera.cornerWeight - previous));
        previous = camera.cornerWeight;
    }
    expect(maxStep).toBeLessThanOrEqual(6.8 / 60 + 1e-9);
});

// Clearing a post used to shed the sideways offset at 1 m/s from the first tick.
// The release now starts from rest, so the eye cannot jump sideways as it lets go.
it('eases the sideways offset when the camera clears a post', async () => {
    const world = new AmmoWorld(await loadAmmo());
    const camera = new ViewCamera(world);
    camera.pose = { pos: [0, 1.2, -1.2], yaw: 0, pitch: -18.7 } as NonNullable<typeof camera.pose>;
    camera.postOffset = [0.45, 0, 0];
    camera.lastLensGoal = [0, 1.2, -1.2];
    const look = [0, 0.85, 0];
    let previous = 0.45;
    let maxDrop = 0;
    for (let i = 0; i < 8; i++) {
        camera.avoidPost(look, [0, 1.2, -1.2 - i * 0.01], 1 / 60);
        const left = Math.hypot(camera.postOffset[0], camera.postOffset[1], camera.postOffset[2]);
        maxDrop = Math.max(maxDrop, previous - left);
        previous = left;
    }
    expect(maxDrop).toBeLessThanOrEqual(0.004);
    expect(previous).toBeLessThan(0.45);
});

// The soft look-down cap holds the lens near 24° when the arm rises over a rack,
// and the corner weight is 0, so the knees used to sit on the caption.
it('keeps the knees in frame when the camera rises over a rack', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([20, 0.2, 20]), { pos: [0, -0.2, 0], tag: 'ground' });
    world.add(world.box([1.2, 0.65, 0.22]), { pos: [0, 0.65, -1.35], tag: 'rack' });
    const camera = new ViewCamera(world);
    const rowAt = (view: { pos: number[]; pitch: number; fov: number }, up: number) => {
        const flat = Math.hypot(view.pos[0], view.pos[2]);
        const elevation = Math.atan2(up - view.pos[1], Math.max(0.001, flat)) - view.pitch * Math.PI / 180;
        return 0.5 - Math.tan(elevation) / (2 * Math.tan(view.fov * Math.PI / 360));
    };
    let worstKnee = 0;
    let minCrown = 1;
    for (let i = 0; i < 30; i++) {
        const view = camera.update(1 / 60, { pos: [0, 0, 0], yaw: 0, moving: false, turning: false });
        expect(view.dist).toBeGreaterThan(3);
        worstKnee = Math.max(worstKnee, rowAt(view, 0.45));
        minCrown = Math.min(minCrown, rowAt(view, 1.46));
    }
    expect(minCrown).toBeGreaterThanOrEqual(0.05);
    expect(minCrown).toBeLessThan(0.85);
    expect(worstKnee).toBeLessThanOrEqual(0.82);
});

// A long shed on one side and open grass on the other. The aim shifts further
// toward the grass than the old 1.10 m cap, and an open turn does not shift at all.
it('shifts the aim further toward open grass beside a long wall', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([30, 0.2, 30]), { pos: [0, -0.2, 0], tag: 'ground' });
    world.add(world.box([0.15, 2, 14]), { pos: [-0.85, 1, 8], tag: 'facade' });
    const camera = new ViewCamera(world);
    let furthest = 0;
    for (let i = 0; i < 200; i++) {
        const view = camera.update(1 / 60, { pos: [0, 0, i * 0.03], yaw: 0, moving: true });
        furthest = Math.max(furthest, Math.abs(view.look[0]));
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
    }
    expect(furthest).toBeGreaterThan(1.25);

    const meadow = new AmmoWorld(await loadAmmo());
    meadow.add(meadow.box([30, 0.2, 30]), { pos: [0, -0.2, 0], tag: 'ground' });
    const open = new ViewCamera(meadow);
    let pose = open.update(0, { pos: [0, 0, 0], yaw: 40, moving: false, turning: false });
    for (let i = 0; i < 40; i++) pose = open.update(1 / 60, { pos: [0, 0, 0], yaw: 40 + i * 2, moving: false, turning: true });
    expect(Math.abs(pose.look[0])).toBeLessThan(0.05);
    expect(Math.abs(pose.look[2])).toBeLessThan(0.05);
    expect(pose.dist).toBeCloseTo(3.695, 2);
    expect(pose.pitch).toBeCloseTo(-18.7, 1);
});

// Turning into a narrow alley used to spend the turn's chord on the pull-in,
// so the boom shrank at about 10 m/s. The chord now only swings around the child.
it('keeps a turning alley pull-in inside the 4.4 metres per second cap', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([40, 0.2, 40]), { pos: [0, -0.2, 0], tag: 'ground' });
    world.add(world.box([0.2, 2, 8]), { pos: [-1.1, 1, 2], tag: 'left' });
    world.add(world.box([0.2, 2, 8]), { pos: [1.1, 1, 2], tag: 'right' });
    const camera = new ViewCamera(world);
    let previous: { dist: number } | null = null;
    let maxIn = 0;
    for (let i = 0; i < 160; i++) {
        const yaw = i < 40 ? 0 : Math.min(120, (i - 40) * 2);
        const view = camera.update(1 / 60, {
            pos: [0, 0, Math.min(3.2, i * 0.04)], yaw, moving: true, turning: i >= 40,
        });
        if (previous) maxIn = Math.max(maxIn, (previous.dist - view.dist) * 60);
        previous = view;
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
    }
    expect(maxIn).toBeGreaterThan(2);
    expect(maxIn).toBeLessThanOrEqual(4.41);
});

// Turning under the shipped beam used to sample the arc every tick. The skip
// now holds while the path stays clear, and a parked low view reuses a short
// forecast. Round 1 was 28.7 mean and 32 most; 551bc94 was 33.5 and 40.
it('keeps the queries under the shipped beam at or under round 1', async () => {
    const world = new AmmoWorld(await loadAmmo());
    world.add(world.box([2, 0.15, 0.25]), { pos: [0, 1.39, 0.55], tag: 'beam' });
    world.add(world.box([20, 0.2, 20]), { pos: [0, -0.2, 0], tag: 'ground' });
    const walker = new IslandWalk(world);
    walker.place([0, 0.01, 0], 180);
    const input = { turn: 1, walk: 0, run: false, jump: false, distanceIndex: 0, lookYaw: 0, lookPitch: 0, held: false };
    const counts: number[] = [];
    for (let i = 0; i < 240; i++) {
        const before = world.queries;
        const frame = walker.step(1 / 60, input, null);
        counts.push(world.queries - before);
        const view = frame.camera;
        expect(world.depth(view.pos, 0.18, 0.36, CAM_MASK)).toBe(0);
        expect(world.sweepSphere(view.look, view.pos, 0.18, CAM_MASK).hit).toBe(false);
    }
    const body = counts.slice(1);
    const mean = body.reduce((a, b) => a + b, 0) / body.length;
    const most = Math.max(...body);
    expect(mean).toBeLessThanOrEqual(28.7);
    expect(most).toBeLessThanOrEqual(32);
});
