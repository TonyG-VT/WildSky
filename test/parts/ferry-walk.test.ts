import { beforeAll, expect, it } from 'vitest';
import { BOARD_MARKS, FERRY_SPOTS } from '../../engine-tests/greybox/src/ferry.mjs';
import { G } from '../../engine-tests/movement/src/ammo-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { groundGait } from '../../src/game/morning/ground-gait.ts';
import { keyboardMove, stickAxes } from '../../src/game/morning/walk-input.ts';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';

type Walker = ReturnType<typeof deckWalk>['walk'];
type Sample = Parameters<Walker['step']>[1];
const idle: Sample = { walk: 0, turn: 0, run: false, jump: false, held: false,
    lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
const tick = 1 / 60;
let ammo: unknown;
beforeAll(async () => { ammo = await loadAmmo(); });

function advance(walk: Walker, steps: number, keys: Partial<Sample> = {}) {
    let frame;
    for (let i = 0; i < steps; i++) frame = walk.step(tick, { ...idle, ...keys });
    return frame!;
}

it('walks from the starting mark to the brass grip and back, then through the arch both ways', () => {
    const { walk, world } = deckWalk(ammo);
    const start = walk.step(0, idle);
    expect(start.drawn[0]).toBe(FERRY_SPOTS['ferry.start'].pos[0]);
    advance(walk, 80, { turn: 1 });
    expect(advance(walk, 18).child.facing).toBeCloseTo(-70);
    advance(walk, 156, { walk: 1 });
    const { drawn: grip } = advance(walk, 21);
    const [x, , z] = BOARD_MARKS['horn.pull'];
    expect(Math.hypot(grip[0] - x, grip[2] - z)).toBeLessThan(0.34);
    advance(walk, 156, { walk: -1 });
    advance(walk, 21);
    advance(walk, 80, { turn: -1 });
    expect(advance(walk, 18).child.facing).toBeCloseTo(90);

    for (const direction of [-1, 1]) {
        for (let i = 0; i < 312; i++) {
            const { camera, child } = walk.step(tick, { ...idle, walk: direction });
            expect(child.grounded).toBe(true);
            const mask = G.STATIC | G.FERRY | G.CAMERA_ONLY;
            expect(world.sweepSphere(camera.look, camera.pos, 0.15, mask).hit).toBe(false);
        }
        const { drawn, child } = advance(walk, 21);
        expect(child.mode).toBe('ground');
        expect(drawn[0]).toBeCloseTo(direction === -1 ? -4.138 : start.drawn[0]);
        expect(drawn[2]).toBeCloseTo(start.drawn[2]);
    }
});

it('changes view distance, holds a drag on release and follows again on keyboard motion', () => {
    const { walk } = deckWalk(ammo);
    for (const distanceIndex of [0, 1, 2]) {
        const { camera } = advance(walk, 60, { distanceIndex });
        expect(camera.distance).toBe([3.5, 4.25, 5][distanceIndex]);
    }
    advance(walk, 1, { held: true, lookYaw: 30, lookPitch: 50 });
    const look = advance(walk, 60);
    expect(look.camera.lookYaw).toBeCloseTo(30);
    expect(look.camera.pitch).toBeCloseTo(-60);
    advance(walk, 10, { walk: 1 });
    const follow = advance(walk, 60);
    expect(follow.camera.lookYaw).toBeCloseTo(0);
    expect(follow.camera.yaw).toBeCloseTo(follow.child.facing);
});

it('reaches the brass grip with one continuous touch stroke', () => {
    const { walk } = deckWalk(ammo);
    walk.step(0, idle); // Initialise the touch camera at the bow, as the ride does.
    advance(walk, 80, { stick: stickAxes(20, 50) });
    const { drawn: grip } = advance(walk, 21);
    const [x, , z] = BOARD_MARKS['horn.pull'];
    expect(Math.hypot(grip[0] - x, grip[2] - z)).toBeLessThan(0.5);
});

it('runs towards a tablet camera without spinning it and keeps a drag during the two-second hold', () => {
    const { walk } = deckWalk(ammo);
    const start = walk.step(0, idle);
    const run = advance(walk, 56, { stick: { x: 0, y: -1 } });
    expect(run.child.velocity[0]).toBeCloseTo(-3.5);
    expect(run.camera.yaw).toBeCloseTo(start.camera.yaw);
    advance(walk, 20);
    const look = advance(walk, 1, { held: true, lookYaw: 15 });
    const side = advance(walk, 60, { stick: { x: 0.23, y: 0 } });
    expect(side.camera.lookYaw).toBeCloseTo(look.camera.lookYaw);
    expect(side.camera.behind).toBeCloseTo(look.camera.behind);
});

it('stays grounded on the stairs up and down the three clear paths at both speeds', () => {
    const { walk } = deckWalk(ammo);
    for (const run of [false, true]) for (const up of [true, false]) for (const z of [1.58, 1.69, 1.80]) {
        walk.place(up ? [1.2, 0, z] : [-3.2, 2.1, z], up ? -90 : 90);
        let previous = walk.step(0, idle);
        const treads = new Set<number>();
        for (let i = 0; i < 180; i++) {
            const frame = walk.step(tick, { ...idle, walk: 1, run });
            expect(frame.child.grounded).toBe(true);
            expect(frame.capsuleDepth).toBeLessThan(0.01);
            expect(Math.abs(frame.drawn[1] - previous.drawn[1])).toBeLessThan(run ? 0.07 : 0.04);
            if (frame.child.tread) treads.add(Math.round(frame.child.tread.index));
            previous = frame;
            if (up ? frame.drawn[0] < -3 : frame.drawn[0] > 1.2) break;
        }
        for (let i = 0; i <= 9; i++) expect(treads.has(i)).toBe(true);
        expect(previous.drawn[1]).toBeCloseTo(up ? 2.1 : 0, 1);
        expect(previous.child.onStairs).toBe(false);
    }
});

it('offers the port crate, requires a press and contains a running jump from the top', () => {
    const { walk } = deckWalk(ammo);
    walk.place([1.247, 0, -0.79], 180);
    advance(walk, 30, { walk: 1 });
    expect(walk.child.availableAction()).toBe('mantle');
    expect(advance(walk, 1, { action: true }).child.mode).toBe('mantle');
    const crate = advance(walk, 110);
    expect(crate.drawn[1]).toBeCloseTo(0.605);
    expect(advance(walk, 1, { jump: true }).child.jumping).toBe(true);
    const land = advance(walk, 90, { run: true, walk: 1 });
    expect(land.child.grounded).toBe(true);
    expect(land.drawn[2]).toBeGreaterThan(-2.12);
});

it('blocks the port gate even in a jump until docking, then walks onto the level pier', () => {
    const { walk, openGate } = deckWalk(ammo);
    walk.place([2.6, 0, -1.8], 180);
    expect(advance(walk, 1, { jump: true }).child.mode).toBe('air');
    const gate = advance(walk, 90, { walk: 1, run: true });
    expect(gate.drawn[2]).toBeGreaterThan(-2.12);
    expect(gate.child.grounded).toBe(true);
    openGate();
    const pier = advance(walk, 48, { walk: 1 });
    expect(pier.drawn[2]).toBeCloseTo(-3.45, 1);
    expect(pier.drawn[1]).toBeCloseTo(0);
    expect(pier.child.grounded).toBe(true);
});

it('looks over the bow during the opening turn and when pushed against the rail', () => {
    for (const atRail of [false, true]) {
        const { walk } = deckWalk(ammo);
        let previous = walk.step(0, idle).camera;
        if (atRail) {
            advance(walk, 48, { walk: 1 });
            previous = advance(walk, 30).camera;
        }
        // The forward rail and horn obscured the child at these two points
        // in the drawn ship, even when the walking world reported clear air.
        const turn = atRail ? 57 : 74;
        for (let i = 0; i < turn; i++) {
            const { camera } = walk.step(tick, { ...idle, turn: 1 });
            expect(camera.eyeBehind).toBe(true);
            expect(Math.abs(camera.pos[1] - previous.pos[1])).toBeLessThan(0.07);
            previous = camera;
        }
        expect(previous.pos[1]).toBeGreaterThan(atRail ? 3.7 : 3.0);
    }
});

it('starts a mouse drag from the raised bow view without dropping to the deck', () => {
    const { walk } = deckWalk(ammo);
    walk.step(0, idle);
    advance(walk, 80, { turn: 1, distanceIndex: 1 });
    const raised = advance(walk, 30, { distanceIndex: 1 }).camera;
    const drag = advance(walk, 1, { held: true, lookPitch: 1, distanceIndex: 1 }).camera;
    expect(Math.abs(drag.pitch - raised.pitch)).toBeLessThan(2);
    expect(Math.abs(drag.pos[1] - raised.pos[1])).toBeLessThan(0.07);
});

it('keeps the low drag above the bow rail and holds that view on release', () => {
    const { walk } = deckWalk(ammo);
    walk.step(0, idle);
    advance(walk, 180);
    advance(walk, 80, { turn: 1 });
    advance(walk, 30);
    const dragged = advance(walk, 49, { held: true, lookPitch: -1 }).camera;
    const released = advance(walk, 125).camera;
    expect(dragged.tilt).toBeLessThan(0);
    expect(released.tilt).toBeCloseTo(dragged.tilt);
    expect(released.pos[1]).toBeGreaterThan(3);
    expect(released.pitch).toBeCloseTo(dragged.pitch);
});

it('keeps a clear view behind the child coming down from the helm', () => {
    const { walk, world } = deckWalk(ammo);
    walk.place([-3.2, 2.1, 1.69], 90);
    walk.step(0, idle);
    advance(walk, 180);
    for (let i = 0; i < 155; i++) {
        const { camera, drawn } = walk.step(tick, { ...idle, walk: 1 });
        expect(camera.eyeBehind).toBe(true);
        if (drawn[1] < 0.15 || drawn[1] > 1.95) continue;
        const mask = G.STATIC | G.FERRY | G.CAMERA_ONLY | G.THIN;
        expect(world.sweepSphere(camera.look, camera.pos, 0.15, mask).hit).toBe(false);
        expect(camera.pos[1] - drawn[1]).toBeGreaterThan(2.4);
    }
});

it('keeps stepping when Shift and W are held from either end of the ferry stairs', () => {
    for (const dir of [-1, 1]) {
        const { walk } = deckWalk(ammo);
        const gait = groundGait({
            walk: { speed: .727, cycles: 2, duration: 70 / 30, offset: 0 },
            run: { speed: 2.291, cycles: 2, duration: 37 / 30, offset: 0 },
        });
        walk.place(dir < 0 ? [1.2, 0, 1.69] : [-3.2, 2.1, 1.69], dir * 90);
        advance(walk, 55);
        const held = { ...idle, run: true, stick: keyboardMove(0, 1, true) ?? undefined };
        const treads = new Set<number>();
        const steps: number[] = [];
        let previous = -1;
        let at = 0;
        for (let i = 0; i < 84; i++) {
            const { child, touchMoving } = walk.step(tick, held);
            const move = gait.step(tick, child, touchMoving);
            at = child.position[0];
            if (!child.tread || !child.onStairs) continue;
            expect(move.clip).toBe('stairs_run');
            treads.add(Math.round(child.tread.index));
            const foot = move.planted.indexOf(true);
            if (foot >= 0 && foot !== previous) {
                steps.push(i);
                previous = foot;
            }
        }
        // The capsule crosses every stair. At 3.5 m/s the boots
        // cover three short treads in 0.24 s (14 or 15 frames).
        for (let i = 0; i <= 9; i++) expect(treads.has(i)).toBe(true);
        expect(steps.length).toBeGreaterThanOrEqual(3);
        for (let j = 1; j < steps.length; j++) {
            expect(steps[j] - steps[j - 1]).toBeGreaterThanOrEqual(13);
            expect(steps[j] - steps[j - 1]).toBeLessThanOrEqual(15);
        }
        expect(dir < 0 ? at < -3 : at > 1.2).toBe(true);
    }
});

// A step is 0.30 m. Anything lower is a fall off the deck or the dock.
function drive(walk: Walker, frames: number, keys: Partial<Sample>, jump = false) {
    let minY = Infinity;
    let frame;
    for (let i = 0; i < frames; i++) {
        frame = walk.step(tick, { ...idle, ...keys, jump: jump && i === 0 });
        minY = Math.min(minY, frame.drawn[1]);
    }
    return { frame: frame!, minY };
}

it('stops the open east end, the south edge and the hull seam, and still lets him through the open gate', () => {
    const { walk, world, openGate, closeGate, shutBerth } = deckWalk(ammo);
    // Closed, and mid-swing: the wall is still the whole gate. He cannot drop past it.
    for (const yaw of [150, 180, 210]) for (const run of [false, true]) for (const jump of [false, true]) {
        walk.place([2.6, 0, -1.5], yaw);
        const { minY, frame } = drive(walk, jump ? 100 : 70, { walk: 1, run }, jump);
        expect(minY).toBeGreaterThan(-0.30);
        expect(frame.drawn[2]).toBeGreaterThan(-2.2);
    }
    openGate();
    // The recorded fall: S and D carried him toward the open east end (local −X)
    // and a little south. The rail there is dock.rail.end.
    for (const yaw of [-90, -60, -120, -135]) for (const run of [false, true]) for (const jump of [false, true]) {
        walk.place([2.45, 0, -3.2], yaw);
        const { minY, frame } = drive(walk, 150, { walk: 1, run }, jump);
        expect(minY, `east ${yaw} run=${run} jump=${jump}`).toBeGreaterThan(-0.30);
        // Straight at the open end he stays against the rail. A diagonal can
        // come back aboard onto the deck, which is still a floor.
        if (yaw === -90) {
            expect(frame.drawn[0]).toBeGreaterThan(2.2);
            expect(frame.drawn[2]).toBeLessThan(-2.5);
        }
    }
    const endRail = world.ray([2.3, 0.4, -3.2], [1.7, 0.4, -3.2], G.DOCK | G.WALK_ONLY);
    expect(endRail.hit).toBe(true);
    expect(world.infoOf(endRail.id)?.part).toBe('dock.rail.end');
    // South drop.
    for (const run of [false, true]) for (const jump of [false, true]) {
        walk.place([4.2, 0, -4.6], 180);
        const { minY, frame } = drive(walk, 120, { walk: 1, run }, jump);
        expect(minY).toBeGreaterThan(-0.30);
        expect(frame.drawn[2]).toBeGreaterThan(-5.6);
    }
    // The old 0.25 m crack between the hull and the pier, from both sides.
    for (const yaw of [0, 180, 90, -90]) {
        walk.place([2.6, 0, -2.42], yaw);
        const { minY } = drive(walk, 90, { walk: 1, run: true }, true);
        expect(minY).toBeGreaterThan(-0.30);
    }
    // Through the open gate, and back aboard.
    walk.place([2.6, 0, -1.6], 180);
    const out = drive(walk, 160, { walk: 1 });
    expect(out.minY).toBeGreaterThan(-0.30);
    expect(out.frame.drawn[2]).toBeLessThan(-3.1);
    walk.place([2.6, 0, -3.6], 0);
    const back = drive(walk, 160, { walk: 1 });
    expect(back.minY).toBeGreaterThan(-0.30);
    expect(back.frame.drawn[2]).toBeGreaterThan(-2.2);
    // Ship rails still hold a running jump.
    for (const [pos, yaw] of [[[6.2, 0, 0], 90], [[0, 0, 2.15], 0], [[-6.3, 0, 0], -90], [[-1, 0, -2.15], 180]] as const) {
        walk.place([...pos], yaw);
        const { minY } = drive(walk, 80, { walk: 1, run: true }, true);
        expect(minY).toBeGreaterThan(-0.30);
    }
    // Stairs down to the spur: a step, not a void.
    walk.place([7.1, 0, -3.9], 90);
    const stairs = drive(walk, 90, { walk: 1 });
    expect(stairs.minY).toBeGreaterThan(-1.35);
    expect(stairs.frame.drawn[0]).toBeGreaterThan(8);
    expect(stairs.frame.child.standsOn?.name).toBe('way.spur');
    // Shut leaves stay solid. The pier stays, so he is not dropped.
    closeGate();
    walk.place([2.6, 0, -1.5], 180);
    const shut = drive(walk, 70, { walk: 1, run: true }, true);
    expect(shut.minY).toBeGreaterThan(-0.30);
    expect(shut.frame.drawn[2]).toBeGreaterThan(-2.2);
    const pier = world.ray([4, 1, -4], [4, -2, -4], G.DOCK);
    expect(pier.hit).toBe(true);
    expect(world.infoOf(pier.id)?.part).toBe('dock.deck');
    // A reload removes the berth until the leaves are fully open again.
    shutBerth();
    expect(world.ray([4, 1, -4], [4, -2, -4], G.DOCK).hit).toBe(false);
    const named = world.ray([1.93, 0.4, -4], [1.93, 0.4, -3], G.DOCK);
    expect(named.hit).toBe(false);
});

it('does not leave him standing on a rail', () => {
    const { walk } = deckWalk(ammo);
    // Deck gunwales, the helm rim he jumped beside, and the side of the steps.
    // A rail top would hold him about a metre up. A neighbouring tread is one rise.
    const rails = [
        { name: 'starboard', pos: [0, 0, 2.05], yaw: 0, floor: 0 },
        { name: 'port', pos: [4.0, 0, -2.05], yaw: 180, floor: 0 },
        { name: 'bow', pos: [6.3, 0, 0.2], yaw: 90, floor: 0 },
        { name: 'helm-stern', pos: [-6.05, 2.10, 1.05], yaw: -90, floor: 2.10 },
        { name: 'helm-starboard', pos: [-4.2, 2.10, 1.85], yaw: 0, floor: 2.10 },
        { name: 'helm-corner', pos: [-6.10, 2.10, 1.47], yaw: 0, floor: 2.10 },
        { name: 'step-side', pos: [-1.16, 0.933, 1.85], yaw: 0, floor: 0.933 },
    ] as const;
    for (const spot of rails) for (const run of [false, true]) for (const jump of [false, true]) {
        walk.place([...spot.pos], spot.yaw);
        let minY = Infinity;
        let settled = -Infinity;
        let frame;
        for (let i = 0; i < 100; i++) {
            frame = walk.step(tick, { ...idle, walk: 1, run, jump: jump && i === 0 });
            minY = Math.min(minY, frame.drawn[1]);
            if (i > 40 && frame.child.grounded) settled = Math.max(settled, frame.drawn[1]);
        }
        const where = `${spot.name} run=${run} jump=${jump} y=${frame!.drawn[1].toFixed(2)} on=${frame!.child.standsOn?.name ?? ''}`;
        expect(minY, where).toBeGreaterThan(spot.floor - 0.30);
        expect(settled, where).toBeGreaterThan(spot.floor - 0.30);
        expect(settled, where).toBeLessThan(spot.floor + 0.40);
    }
});
