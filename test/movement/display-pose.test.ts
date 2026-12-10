import { describe, expect, it, vi } from 'vitest';
import type { Point3 } from '../../src/core/child-pose.ts';
import { displayPose } from '../../src/game/morning/display-pose.mjs';
import type { Cast } from '../../src/game/morning/island-world.mjs';
import type { WalkFrame } from '../../src/game/morning/island-walk.mjs';

function frame(x: number, facing: number): WalkFrame {
    const pos: Point3 = [x, 1, 0];
    return {
        child: { position: pos, facing, velocity: [1.8, 0, 0], mode: 'ground',
            grounded: true, onStairs: false, jumping: false, carried: null },
        drawn: pos, turnRate: 0, capsuleDepth: 0, held: false,
        camera: { pos: [x, 3, -3.5], look: [x, 1.85, 0], fov: 55, yaw: facing, pitch: -18.7,
            dist: 3.5, full: 3.5, tilt: 0, lookYaw: 0, settling: false, behind: facing, distance: 3.5 },
    };
}
const cast = (hit: boolean): Cast => ({ hit, id: -1, fraction: 1, point: [0, 0, 0], normal: [0, 0, 0] });
const clear = () => ({ depth: vi.fn(() => 0), sweepSphere: vi.fn(() => cast(false)) });

describe('ordinary display frames between physics ticks', () => {
    it('draws the body and camera together, turns by the short arc, and leaves both solved poses intact', () => {
        const a = frame(0, 179), b = frame(0.03, -179);
        const middle = displayPose(a, b, 0.5, clear())!;
        expect(middle.drawn).toEqual([0.015, 1, 0]);
        expect(middle.eye).toEqual([0.015, 3, -3.5]);
        expect(middle.look).toEqual([0.015, 1.85, 0]);
        expect(Math.abs(middle.facing)).toBe(180);
        expect(a.drawn[0]).toBe(0);
        expect(b.drawn[0]).toBe(0.03);
    });

    it('draws the current solved pose immediately on a reset, standstill, or return from a fall', () => {
        const world = clear(), a = frame(0, 0);
        for (const prior of [null, frame(0, 0), frame(8, 0)]) expect(displayPose(prior, a, 0.5, world)).toBeNull();
        expect(world.depth).not.toHaveBeenCalled();
        expect(world.sweepSphere).not.toHaveBeenCalled();
    });

    it('rejects a chord that goes through a corner or puts the camera behind a wall', () => {
        const a = frame(0, 0), b = frame(0.03, 0);
        const body = clear(), corner = clear(), boom = clear();
        body.depth.mockReturnValue(0.011);
        corner.sweepSphere.mockReturnValueOnce(cast(true));
        boom.sweepSphere.mockReturnValueOnce(cast(false)).mockReturnValueOnce(cast(true));
        for (const world of [body, corner, boom]) expect(displayPose(a, b, 0.5, world)).toBeNull();
    });
});
