import { GraphNode, Vec3 } from 'playcanvas';
import { expect, it, vi } from 'vitest';
import type { ChildPose } from '../../src/core/child-pose.ts';
import { footFloor, footPlacement } from '../../src/game/morning/foot-placement.ts';
import { groundGait } from '../../src/game/morning/ground-gait.ts';
import type { Cast } from '../../src/game/morning/island-world.mjs';

function leg(rim: Vec3[] = []) {
    const rig = new GraphNode(), thigh = new GraphNode(), calf = new GraphNode(), foot = new GraphNode();
    rig.addChild(thigh);
    thigh.addChild(calf);
    calf.addChild(foot);
    thigh.setLocalPosition(0.065, 0.65, 0);
    calf.setLocalPosition(0, -0.28, 0.05);
    foot.setLocalPosition(0, -0.28, -0.05);
    const placement = footPlacement(rig, [foot], [0.09], [rim]);
    const child: ChildPose = {
        position: [0, 0, 0], velocity: [0, 0, 0], facing: 0, grounded: true, onStairs: false,
        mode: 'ground', jumping: false, carried: null,
    };
    const stride = { speed: 1, duration: 1, cycles: 1, offset: 0 };
    const gait = groundGait({ walk: stride, run: stride }).step(0, child);
    const place = (drawn: number, floor: ReturnType<typeof footFloor>) => {
        rig.setPosition(0, drawn, 0);
        placement.place(1 / 60, child, gait, floor);
        return foot.getPosition().clone();
    };
    return { child, gait, foot, place, placement, rig };
}

function boneLengths(foot: GraphNode) {
    const calf = foot.parent!, thigh = calf.parent!;
    return [thigh.getPosition().distance(calf.getPosition()), calf.getPosition().distance(foot.getPosition())];
}

it('starts over the new mark on the first frame without reaching back to the last shot', () => {
    const { rig, child, gait, placement, place, foot } = leg();
    const planted = place(0, steps(0));
    child.position = [3, 0, 5];
    rig.setPosition(...child.position);
    placement.place(1 / 60, child, gait, steps(0));
    expect(foot.getPosition().distance(planted.add(new Vec3(3, 0, 5)))).toBeLessThan(1e-5);
    expect(gait.planted[0]).toBe(true);
});

it('sounds the first walking contact when the boot lifted during the turn', () => {
    const { child, gait, placement, foot, rig, place } = leg();
    const floor = steps(0);
    const base = place(0, floor).y;
    gait.clip = 'turn_step';
    gait.feet[0] = .5;
    gait.planted[0] = false;
    for (let i = 0; i < 6; i++) place(0, floor);
    expect(foot.getPosition().y - base).toBeGreaterThan(.03);
    gait.clip = 'walk';
    gait.feet[0] = 0;
    child.velocity = [0, 0, 1];
    let sounds = 0;
    for (let i = 0; i < 8; i++) {
        gait.planted[0] = true;
        rig.setPosition(0, 0, 0);
        if (placement.place(1 / 60, child, gait, floor)) {
            expect(Math.abs(foot.getPosition().y - base)).toBeLessThan(.005);
            sounds++;
        }
    }
    expect(sounds).toBe(1);
});

it('transfers weight to a lower planted boot without stretching during braking or idle', () => {
    const { rig, foot, child, gait, placement, place } = leg();
    const lengths = boneLengths(foot);
    const planted = place(0, steps(0));
    let previous = rig.getPosition().y;
    // The drawing rises ahead of the collision body while the last boot
    // stays behind. Include a sharp clip change during the stop.
    for (let tick = 1; tick <= 40; tick++) {
        const drawn = Math.min(0.25, tick * 0.01);
        const travel = Math.min(0.13, tick * 0.01);
        gait.clip = tick <= 6 ? 'run' : 'idle';
        child.position = [0, drawn - 0.08, travel];
        rig.setPosition(0, drawn + (tick === 5 ? -0.04 : 0), travel);
        placement.place(1 / 60, child, gait, steps(), drawn);
        const height = rig.getPosition().y - drawn;
        expect(Math.abs(height - previous)).toBeLessThan(0.01501);
        expect(height).toBeGreaterThan(-0.30);
        boneLengths(foot).forEach((v, i) => expect(v).toBeCloseTo(lengths[i], 5));
        expect(foot.getPosition().distance(planted)).toBeLessThan(0.00001);
        previous = height;
    }
    expect(previous).toBeLessThan(-0.24);
});

it('finishes a swing before locking when the drawing moves too quickly for the supporting leg', () => {
    const { rig, foot, child, gait, placement, place } = leg();
    const lengths = boneLengths(foot);
    place(0, steps(0));
    let previous = rig.getPosition().y, lockedAt = -1;
    for (let tick = 1; tick <= 60; tick++) {
        const drawn = Math.min(0.25, tick * 0.03);
        child.position = [0, drawn - 0.08, Math.min(0.23, tick * 0.04)];
        gait.clip = tick <= 6 ? 'run' : 'idle';
        gait.planted[0] = true;
        rig.setPosition(0, drawn, child.position[2]);
        placement.place(1 / 60, child, gait, steps(0), drawn);
        const height = rig.getPosition().y - drawn;
        expect(Math.abs(previous - height)).toBeLessThan(0.01501);
        previous = height;
        boneLengths(foot).forEach((v, i) => expect(v).toBeCloseTo(lengths[i], 5));
        if (gait.planted[0]) {
            expect(foot.getPosition().y).toBeCloseTo(0.094, 5);
            if (lockedAt < 0) lockedAt = tick;
        }
    }
    expect(lockedAt).toBeGreaterThan(1);
    expect(gait.planted[0]).toBe(true);
});

it('staggers the boots on a narrow ledge instead of crouching toward the ground below', () => {
    const { gait, foot, rig, place } = leg();
    const lengths = boneLengths(foot);
    const ankle = place(0, ({ x }) => ({ y: x <= -0.02 ? 0 : -0.5, normal: [0, 1, 0] }));
    expect(gait.planted[0]).toBe(true);
    expect(ankle.x).toBeLessThan(-0.02);
    expect(ankle.z).toBeGreaterThan(0.15);
    expect(ankle.y).toBeCloseTo(0.094, 5);
    expect(rig.getPosition().y).toBeGreaterThan(-0.08);
    boneLengths(foot).forEach((v, i) => expect(v).toBeCloseTo(lengths[i], 5));
});

it('finishes a stop on the landing if only the heel catches the ramp behind it', () => {
    const { gait, place } = leg([new Vec3(0, -0.09, -0.06), new Vec3(0, -0.09, 0.1)]);
    const ankle = place(0, ({ z }) => ({ y: z < -0.03 ? 0.18 : 0, normal: [0, 1, 0] }));
    expect(gait.planted[0]).toBe(true);
    expect(ankle.y).toBeCloseTo(0.094, 5);
    expect(ankle.z).toBeGreaterThan(0.03);
});

it('releases the boot across a one-tick loss of support without resetting the hip height', () => {
    const { rig, placement, place } = leg();
    place(0, steps(-0.25));
    const before = rig.getPosition().y;
    rig.setPosition(0, 0, 0);
    const air = placement.airborne(1 / 60, 0, 0.15);
    expect(Math.abs(air - before)).toBeLessThan(0.02);
    expect(place(0, steps(0.12)).y).toBeCloseTo(0.214, 5);
    expect(Math.abs(rig.getPosition().y - air)).toBeLessThan(0.02);
});

it('holds the entire plant when the drawing moves off a step and the stair flag changes', () => {
    const { child, place, foot } = leg();
    child.onStairs = true;
    const floor = vi.fn().mockReturnValueOnce({ y: 0.12, normal: [0, 0.96, -0.28] });
    const start = place(0, floor), rotation = foot.getRotation().clone();
    expect(start.y).toBeCloseTo(0.12 + 0.094 / 0.96, 5);
    child.onStairs = false;
    for (const y of [0.10, 0.12, 0.13, 0.14, 0.12, 0.08, -0.10]) {
        child.position[1] = y;
        expect(place(y, floor).distance(start)).toBeLessThan(0.00001);
        expect(Math.abs(foot.getRotation().dot(rotation))).toBeCloseTo(1, 5);
    }
    expect(floor).toHaveBeenCalledTimes(1);
});

function steps(...heights: number[]) {
    return footFloor({
        ray([x, top, z], [, bottom]): Cast {
            const y = heights.find(h => h <= top && h >= bottom);
            return { hit: y !== undefined, id: 1, fraction: 0, point: [x, y ?? bottom, z], normal: [0, 1, 0] };
        },
    });
}

it.each([-0.25, -0.10, 0.10, 0.25])('lands on an untagged step %s m from the drawing', y => {
    const { place } = leg();
    expect(place(0, steps(y)).y - 0.09).toBeCloseTo(y + 0.004, 5);
});

it('chooses the nearest support when a higher surface is also in range', () => {
    expect(steps(0.38, 0.22, -0.10)(new Vec3())?.y).toBe(-0.10);
    expect(steps(0.38, 0.12, -0.23)(new Vec3())?.y).toBe(0.12);
});

it('keeps the last good floor on a missed landing and forgets it after a reset', () => {
    const { gait, place, placement } = leg();
    gait.planted[0] = false;
    place(0, steps(0.15));
    gait.planted[0] = true;
    expect(place(-0.10, steps()).y).toBeCloseTo(0.244, 5);
    placement.reset();
    expect(place(0, steps(-0.10)).y).toBeCloseTo(-0.006, 5);
});

it('eases the swinging boot down to a lower tread before locking it', () => {
    const { child, gait, place } = leg();
    const start = place(0, steps(0));
    child.velocity[2] = 1;
    gait.clip = 'walk';
    gait.span = 1;
    gait.planted[0] = false;
    // The second half of a one-second stride, approaching phase -0.155.
    let previous = start.y;
    for (let tick = 0; tick < 20; tick++) {
        gait.feet[0] = -0.49 + tick / 60;
        const y = place(0, steps(-0.20)).y;
        expect(Math.abs(y - previous)).toBeLessThan(0.08);
        previous = y;
    }
    gait.feet[0] = -0.15;
    gait.planted[0] = true;
    const landed = place(0, steps(-0.20));
    expect(landed.y).toBeCloseTo(-0.20 + 0.094, 5);
    expect(Math.abs(landed.y - previous)).toBeLessThan(0.02);
});

it('uses the last measured tread even if the ray misses partway through a swing blend', () => {
    const { child, gait, place } = leg();
    place(0, steps(0));
    child.velocity[2] = 1;
    gait.clip = 'walk';
    gait.span = 1;
    gait.planted[0] = false;
    for (let tick = 0; tick < 18; tick++) {
        gait.feet[0] = -0.46 + tick / 60;
        const p = place(0, tick === 0 ? steps(0.20) : steps());
        if (!tick) expect(p.y).toBeLessThan(0.294);
    }
    gait.feet[0] = -0.15;
    gait.planted[0] = true;
    expect(place(0, steps()).y).toBeCloseTo(0.294, 5);
});

it('keeps the heel clear of a higher edge as the foot starts to lift', () => {
    const { gait, place } = leg([new Vec3(0, -0.09, -0.08)]);
    const edge = (p: Vec3) => ({ y: p.z < -0.05 ? 0.06 : 0, normal: [0, 1, 0] });
    const start = place(0, edge);
    expect(start.y).toBeCloseTo(0.154, 5);
    gait.clip = 'walk';
    gait.planted[0] = false;
    gait.feet[0] = gait.support + 0.01;
    expect(place(0, edge).y).toBeCloseTo(start.y, 5);
});
