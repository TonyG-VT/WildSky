import { describe, expect, it, vi } from 'vitest';
import { GraphNode } from 'playcanvas';
import type { Point3 } from '../../src/core/child-pose.ts';
import { displayPose } from '../../src/game/morning/display-pose.mjs';
import { skeletonPose } from '../../src/game/morning/skeleton-pose.ts';
import { G } from '../../engine-tests/movement/src/ammo-world.mjs';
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

    it('draws a reset or fall return directly and can blend an idle skeleton at rest', () => {
        const world = clear(), a = frame(0, 0);
        for (const prior of [null, frame(8, 0)]) expect(displayPose(prior, a, 0.5, world)).toBeNull();
        expect(displayPose(frame(0, 0), a, 0.5, world)?.drawn).toEqual(a.drawn);
        expect(world.depth).not.toHaveBeenCalled();
        expect(world.sweepSphere).not.toHaveBeenCalled();
    });

    it('blends the last two solved skeletons after catch-up ticks and restores the latest animation sample', () => {
        const root = new GraphNode('rig'), bone = new GraphNode('palm');
        root.addChild(bone);
        const skeleton = skeletonPose(root);
        for (const x of [1, 2, 3]) {
            bone.setLocalPosition(x, 0, 0);
            bone.setLocalEulerAngles(0, 12 * x, 0);
            skeleton.capture();
        }
        for (const t of [0.25, 0.75]) {
            skeleton.draw(t);
            expect(bone.getLocalPosition().x).toBeCloseTo(2 + t);
            expect(bone.getLocalEulerAngles().y).toBeCloseTo(12 * (2 + t));
        }
        skeleton.restore();
        expect(bone.getLocalPosition().x).toBe(3);
        expect(bone.getLocalEulerAngles().y).toBeCloseTo(36);
    });

    it('rejects a chord that goes through a corner or puts the camera behind a wall', () => {
        const a = frame(0, 0), b = frame(0.03, 0);
        const body = clear(), corner = clear(), boom = clear();
        body.depth.mockReturnValue(0.011);
        corner.sweepSphere.mockReturnValueOnce(cast(true));
        boom.sweepSphere.mockReturnValueOnce(cast(false)).mockReturnValueOnce(cast(true));
        for (const world of [body, corner, boom]) expect(displayPose(a, b, 0.5, world)).toBeNull();
    });

    it('blends past the same post in the offset aim only while the eye and child stay clear on desktop', () => {
        const a = frame(0, 0), b = frame(0.04, 0);
        a.camera.look[0] = 1;
        b.camera.look[0] = 1.04;
        const post = { ...cast(true), id: 7 };
        // The post is beside the child. Only the sideways aim crosses it.
        const world = (endpoint = post, blocked = '') => ({
            depth: () => 0,
            sweepSphere(from: number[], to: number[]) {
                if (from[0] >= 1) return from[0] === b.camera.look[0] ? endpoint : post;
                if (blocked === 'eye' && to[2] === -3.5) return post;
                if (blocked === 'chest' && to[0] === 0.02 && to[1] === 1.95) return post;
                return cast(false);
            },
        });
        const middle = displayPose(a, b, 0.5, world())!;
        expect(middle.drawn).toEqual([0.02, 1, 0]);
        expect(middle.eye).toEqual([0.02, 3, -3.5]);
        expect(middle.look).toEqual([1.02, 1.85, 0]);
        expect(displayPose(a, b, 0.5, world(cast(false)))).toBeNull();
        expect(displayPose(a, b, 0.5, world({ ...post, id: 8 }))).toBeNull();
        for (const blocked of ['eye', 'chest']) expect(displayPose(a, b, 0.5, world(post, blocked))).toBeNull();
        expect(displayPose(a, { ...b, touchMoving: true }, 0.5, world())).toBeNull();
    });

    it('keeps a desktop blend when only the outer sight margin grazes the same near post', () => {
        const a = frame(0, 0), b = frame(0.04, 0);
        a.camera.eyeBehind = b.camera.eyeBehind = true;
        const world = (edge = 7, fraction = 0.07, centre = false) => ({
            depth: () => 0,
            sweepSphere(from: Point3, to: Point3, r: number) {
                if (to[2] === -3.5 && from[2] === -3.5) return cast(false);
                if (r === 0.18) return { ...cast(true), id: 7, fraction: 0.88 };
                return { ...cast(r > 0.04 || centre), id: edge, fraction };
            },
        });
        expect(displayPose(a, b, 0.5, world())?.eye).toEqual([0.02, 3, -3.5]);
        expect(displayPose(a, b, 0.5, world(8))).toBeNull();
        expect(displayPose(a, b, 0.5, world(7, 0.6))).toBeNull();
        expect(displayPose(a, b, 0.5, world(7, 0.07, true))).toBeNull();
        expect(displayPose(a, { ...b, touchMoving: true }, 0.5, world())).toBeNull();
    });

    it('checks the previous wall on the last few centimetres of a desktop aim crossing', () => {
        const a = frame(0, 0), b = frame(0.04, 0);
        a.camera.eyeBehind = b.camera.eyeBehind = false;
        const world = (id = 7, fraction = 0.012) => ({
            depth: () => 0,
            sweepSphere(from: Point3, to: Point3) {
                if (from[2] === -3.5 || to[0] === b.camera.pos[0]) return cast(false);
                return { ...cast(true), id: to[0] === a.camera.pos[0] ? id : 7, fraction };
            },
        });
        expect(displayPose(a, b, 0.5, world())?.drawn).toEqual([0.02, 1, 0]);
        expect(displayPose(a, b, 0.5, world(8))).toBeNull();
        expect(displayPose(a, b, 0.5, world(7, 0.2))).toBeNull();
    });

    it('stops the moving lens at a thin sign but lets a sign cross an otherwise clear boom', () => {
        const a = frame(0, 0), b = frame(0.03, 0);
        const masks: number[] = [];
        const world = { depth: () => 0, sweepSphere(_a: Point3, _b: Point3, _r: number, mask = 0) {
            masks.push(mask);
            return cast(false);
        } };
        expect(displayPose(a, b, 0.5, world)).not.toBeNull();
        expect(masks).toHaveLength(2);
        expect(masks[0] & G.THIN).toBe(G.THIN);
        expect(masks[1] & G.THIN).toBe(0);
    });
});
