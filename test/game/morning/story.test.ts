import { describe, expect, it } from 'vitest';
import { FILES } from '../../../src/audio/cues.ts';
import { CREW, driveCue, followerTrail, roster, savedStrikes, type MorningEntry } from '../../../src/game/morning/story.ts';
import type { ChildPose, Point3 } from '../../../src/core/child-pose.ts';

const entry: MorningEntry = { position: [0, 0, 0], facing: 0 };
function child(position: Point3, mode = 'ground'): ChildPose {
    return { position, mode, velocity: [0, 0, 0], facing: 0, grounded: mode === 'ground', jumping: false, carried: null, onStairs: false };
}

describe('story companions', () => {
    it('uses a shipped mechanical sound for every travel identity', () => {
        for (const id of CREW) expect(FILES[driveCue[id]]?.length, id).toBeGreaterThan(0);
    });

    it('keeps the requested identities, including no dock followers and the four mill workers', () => {
        expect(roster([])).toEqual([]);
        expect(roster(['crawler', 'tractor', 'lift', 'grabber'])).toEqual(['crawler', 'tractor', 'lift', 'grabber']);
        expect(roster(['rusty', 'sunny', 'boat'])).toEqual(['digger', 'lamp', 'paddleboat']);
        expect(() => roster(['rusty', 'digger'])).toThrow('Duplicate');
        expect(() => roster(['unknown' as never])).toThrow('Unknown');
        const road = followerTrail(() => 0);
        for (let count = 0; count <= 10; count++) {
            const ids = [...CREW].reverse().slice(0, count);
            road.set(ids, entry);
            expect(road.read().map(f => f.id)).toEqual(ids);
        }
        road.set([], entry);
        expect(road.read()).toEqual([]);
    });

    it('keeps a previous partner in place when a new group joins, and stops when paused', () => {
        const road = followerTrail(() => 0);
        road.set(['flyer'], entry, { flyer: [1, 0, 0] });
        const before = structuredClone(road.read()[0]);
        road.set(['hopper', 'flyer'], entry);
        expect(road.read()[1].position).toEqual(before.position);
        expect(road.read()[1].destination).not.toEqual(before.destination);
        const paused = structuredClone(road.read());
        road.step(0, child([10, 0, 0]));
        expect(road.read()).toEqual(paused);
    });

    it('takes the whistle loan from Rafi to Mara and keeps the shop doorway clear', () => {
        const road = followerTrail(() => 0);
        const workers = ['crawler', 'tractor', 'lift', 'grabber'] as const;
        const start = child([-2, 0, 1.6]);
        road.set(workers, start, undefined, 'mill-road');
        for (let i = 0; i < 60; i++) road.step(1 / 60, start);
        const positions = () => road.read().map(f => f.position);
        expect(positions()).toEqual([[-1.28, 0, 1.6], [-7.6, 0, 3.4], [-8.44, 0, 3.86], [-9.28, 0, 4.32]]);
        let here = start.position;
        function walk(x: number, z: number) {
            const [a,, b] = here;
            const steps = Math.ceil(Math.hypot(x - a, z - b) * 20);
            for (let n = 1; n <= steps; n++) {
                here = [a + (x - a) * n / steps, 0, b + (z - b) * n / steps];
                road.step(1 / 60, child(here));
            }
        }
        walk(-7.1, 3.4);
        walk(-13.2, 0.7);
        walk(-17.2, 0);
        walk(-18.2, 3.95);
        for (let i = 0; i < 120; i++) road.step(1 / 60, child(here));
        const parked = structuredClone(positions());
        expect(parked[0][0]).toBeGreaterThan(-17.2);
        expect(parked.slice(1).every(([x,, z]) => x > -14 && z < -2)).toBe(true);
        walk(-20.35, 0.35);
        walk(-26.8, 2.6);
        expect(positions()).toEqual(parked);
        walk(-17.2, 0);
        walk(-14.2, 0.3);
        walk(-14.2, -5.8);
        walk(-22, -8.5);
        expect(positions().slice(1).every(([x]) => x < -22)).toBe(true);
        const resumed = followerTrail(() => 0);
        resumed.set(workers, child(here), undefined, 'mill-road');
        expect(resumed.read().slice(1).map(f => f.position)).toEqual(positions().slice(1));
        walk(-34.4, -14.2);
        walk(-56, -14.2);
        walk(-72, -29);
        walk(-82.8, -37.4);
        walk(-93, -42.5);
        expect(positions().every(([x,, z]) => x < -90 && z < -40)).toBe(true);
        road.set([], child(here));
        road.set(['crawler'], child(here));
        expect(positions()[0][0]).toBeCloseTo(-93);
        expect(positions()[0][2]).toBeCloseTo(-42.5 - 0.95);
    });

    it('follows the ground around a turn in single file and waits clear of the ladder', () => {
        const road = followerTrail(x => x * 0.2);
        road.set(['tractor', 'crawler', 'paddleboat'], entry);
        for (let n = 1; n <= 100; n++) road.step(1 / 60, child([0, 0, n * 0.04]));
        for (let n = 1; n <= 50; n++) road.step(1 / 60, child([n * 0.04, n * 0.008, 4]));
        for (let n = 0; n < 30; n++) road.step(1 / 60, child([2, 0.4, 4]));
        const [first, second, third] = road.read();
        expect(first.position[0]).toBeGreaterThan(second.position[0]);
        expect(first.position[1]).toBeCloseTo(first.position[0] * 0.2);
        expect(first.position[2]).toBeCloseTo(4);
        expect(third.position[0]).toBeCloseTo(0);
        expect(third.position[2]).toBeLessThan(4);
        const paused = structuredClone(road.read());
        for (let n = 1; n <= 20; n++) road.step(1 / 60, child([2, 0.4 + n / 10, 4], 'climb'));
        road.step(1 / 60, child([3, 2.4, 4]));
        expect(road.read()).toEqual(paused);
    });

    it('does not roll across missing planks on a player jump', () => {
        const road = followerTrail((_x, z) => z > 0.1 && z < 1.5 ? null : 0);
        road.set(['hopper'], entry);
        for (let n = 1; n <= 100; n++) road.step(1 / 60, child([0, 0, 3]));
        expect(road.read()[0].position[2]).toBeLessThanOrEqual(0.1);
    });

    it('advances the destination smoothly even at a slow walking pace', () => {
        const road = followerTrail(() => 0);
        road.set(['tractor'], entry);
        const z = road.read()[0].position[2];
        for (let n = 1; n < 24; n++) {
            road.step(1 / 60, child([0, 0, n / 100]));
            expect(road.read()[0].destination[2]).toBeCloseTo(z + n / 100);
        }
    });
});

it('accepts only persisted ordinal strikes on the seven-stroke clock', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(savedStrikes)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const bad of [null, undefined, -1, 2.5, 8, NaN, '6']) expect(savedStrikes(bad)).toBe(0);
});
