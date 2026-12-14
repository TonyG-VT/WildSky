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
