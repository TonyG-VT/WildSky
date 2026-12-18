import { expect, it } from 'vitest';
import { PIER } from '../../engine-tests/greybox/src/layout.mjs';
import { frameShare, nearestWalkEdge } from '../../src/game/stretch-signals.ts';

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

it('counts a point in front of the lens as in view and a point behind as out', () => {
    const look = { eye: [0, 2, 0] as [number, number, number], aim: [10, 2, 0] as [number, number, number], fov: 50 };
    expect(frameShare(look, [8, 2, 0], 0.4)).toBe(1);
    expect(frameShare(look, [-6, 2, 0], 0.4)).toBe(0);
});
