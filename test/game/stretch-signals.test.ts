import { expect, it } from 'vitest';
import { PIER } from '../../engine-tests/greybox/src/layout.mjs';
import { frameShare, nearestWalkEdge, pairFrame } from '../../src/game/stretch-signals.ts';

it('names the pier edge under the player and says when they have gone past it', () => {
    const mid: [number, number, number] = [(PIER.x0 + PIER.x1) / 2, PIER.top, (PIER.z0 + PIER.z1) / 2];
    const on = nearestWalkEdge('way-in', mid);
    expect(on.distance).toBeGreaterThan(1);
    expect(on.name.startsWith('pier')).toBe(true);
    const past = nearestWalkEdge('way-in', [PIER.x1 + 1.2, PIER.top, mid[2]]);
    expect(past.distance).toBeLessThan(0);
    expect(past.name).toBe('pier east');
});

it('uses the ferry deck while the player is aboard, in the ship frame', () => {
    const edge = nearestWalkEdge('ferry', [0, 0, 0]);
    expect(edge.name).toBe('ferry deck');
    expect(edge.distance).toBeGreaterThan(2);
});

it('keeps the boy and the named place together when the follow picture misses the place', () => {
    // Samples from a chaos take: the follow picture looked at the boy, and the
    // sheet's rail and tangle sat outside that frame.
    const rail = pairFrame([-3.89, 3.3, 0.39], [-4.77, 3.25, 1.8], [1.9, 0.95, -2.35], 60, 0.45, 0.8);
    const railLook = { eye: rail.eye, aim: rail.aim, fov: 60 };
    expect(frameShare(railLook, [1.9, 0.95, -2.35], 0.8)).toBeGreaterThanOrEqual(0.5);
    expect(frameShare(railLook, [-4.77, 3.25, 1.8], 0.45)).toBeGreaterThanOrEqual(0.5);

    const tangle = pairFrame([-4.88, 4.03, 1.08], [-3.01, 3.25, -1.68], [60, 24, -6], 60, 0.45, 1.4);
    const tangleLook = { eye: tangle.eye, aim: tangle.aim, fov: 60 };
    expect(frameShare(tangleLook, [60, 24, -6], 1.4)).toBeGreaterThanOrEqual(0.5);
    expect(frameShare(tangleLook, [-3.01, 3.25, -1.68], 0.45)).toBeGreaterThanOrEqual(0.5);
    const moved = Math.hypot(tangle.eye[0] + 4.88, tangle.eye[1] - 4.03, tangle.eye[2] - 1.08);
    expect(moved).toBeLessThan(14);
});

it('counts a point in front of the lens as in view and a point behind as out', () => {
    const look = { eye: [0, 2, 0] as [number, number, number], aim: [10, 2, 0] as [number, number, number], fov: 50 };
    expect(frameShare(look, [8, 2, 0], 0.4)).toBe(1);
    expect(frameShare(look, [-6, 2, 0], 0.4)).toBe(0);
});
