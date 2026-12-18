import { expect, it } from 'vitest';
import { PIER } from '../../engine-tests/greybox/src/layout.mjs';
import { captionSubject, frameShare, nearestWalkEdge, pairFrame } from '../../src/game/stretch-signals.ts';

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

it('brings a far island back into view when the follow camera has climbed above the boy', () => {
    // 1.37a on the approach soak: the picture sat high, looked down at the boy,
    // and Haven stayed out for the whole second half. Stepping back from that
    // eye keeps Haven and loses the boy, so the move was refused.
    const boy: [number, number, number] = [-2.88, 3.25, -1.79];
    const haven: [number, number, number] = [-45.735, 18, -6.497];
    const high: [number, number, number] = [-11.9, 32, -3.2];
    const framed = pairFrame(high, boy, haven, 60, 0.45, 0.8);
    const look = { eye: framed.eye, aim: framed.aim, fov: 60 };
    expect(frameShare(look, haven, 0.8)).toBeGreaterThanOrEqual(0.5);
    expect(frameShare(look, boy, 0.45)).toBeGreaterThanOrEqual(0.5);
    expect(framed.eye[1] - boy[1]).toBeLessThan(3);

    const wide = pairFrame(high, boy, haven, 60, 0.45, 12);
    const wideLook = { eye: wide.eye, aim: wide.aim, fov: 60 };
    expect(frameShare(wideLook, haven, 12)).toBeGreaterThanOrEqual(0.5);
    expect(frameShare(wideLook, boy, 0.45)).toBeGreaterThanOrEqual(0.5);

    const railBoy: [number, number, number] = [-4.77, 3.25, 1.8];
    const railAt: [number, number, number] = [1.9, 0.95, -2.35];
    const rail = pairFrame([-8, 20, -1], railBoy, railAt, 60, 0.45, 0.8);
    const railLook = { eye: rail.eye, aim: rail.aim, fov: 60 };
    expect(frameShare(railLook, railAt, 0.8)).toBeGreaterThanOrEqual(0.5);
    expect(frameShare(railLook, railBoy, 0.45)).toBeGreaterThanOrEqual(0.5);
});

it('counts a point in front of the lens as in view and a point behind as out', () => {
    const look = { eye: [0, 2, 0] as [number, number, number], aim: [10, 2, 0] as [number, number, number], fov: 50 };
    expect(frameShare(look, [8, 2, 0], 0.4)).toBe(1);
    expect(frameShare(look, [-6, 2, 0], 0.4)).toBe(0);
});

it('reads the horn from a help caption when the beat is not playing a line', () => {
    const lines = {
        '1.41': { subject: 'horn', caption: '1.41' },
        '1.42': { subject: 'horn', caption: '1.42' },
        'ui.x': { subject: null, caption: 'quiet' },
    };
    const help = captionSubject(null, '1.42', lines);
    expect(help.line).toBe('1.42');
    expect(help.subject).toBe('horn');
    const spoken = captionSubject('1.41', '1.42', lines);
    expect(spoken.line).toBe('1.41');
    expect(spoken.subject).toBe('horn');
    const quiet = captionSubject('ui.x', '1.42', lines);
    expect(quiet.subject).toBe('horn');
});
