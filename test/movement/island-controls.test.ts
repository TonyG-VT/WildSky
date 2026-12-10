import { describe, expect, it } from 'vitest';
import { turnAndWalk } from '../../engine-tests/movement/src/player.mjs';
import { ViewCamera } from '../../engine-tests/movement/src/view-camera.mjs';

const dt = 1 / 60;
const input = { turn: 0, walk: 0, run: false, jump: false };
const clear = { sweepSphere: () => ({ hit: false }) };
const standing = { pos: [0, 0, 0], yaw: 0, moving: false, turning: false };

describe('Haven manual controls', () => {
    it('takes ten ticks to reach full turn rate and ten to release it', () => {
        const child = { yaw: 0, mode: 'ground' };
        let rate = 0;
        for (let i = 1; i <= 20; i++) {
            const step = turnAndWalk(dt, child, { ...input, turn: i <= 10 ? 1 : 0 }, rate);
            rate = step.turnRate;
            child.yaw = step.input.yaw;
            expect(rate).toBe(12 * (i <= 10 ? i : 20 - i));
            expect(Math.hypot(...step.input.wish)).toBe(0);
        }
        expect(child.yaw).toBeCloseTo(-20);
    });

    it('backs up along the facing axis at the requested gait speed', () => {
        const child = { yaw: 37, mode: 'ground' };
        for (const run of [false, true]) {
            const { wish, yaw } = turnAndWalk(dt, child, { ...input, run, walk: -1 }, 0).input;
            expect(yaw).toBe(37);
            expect(Math.hypot(...wish)).toBeCloseTo(run ? 3.5 : 1.8);
            expect(wish[0]).toBeLessThan(0);
            expect(wish[1]).toBeLessThan(0);
        }
    });

    it('holds a released look at rest and completes recentring after a single walking tick', () => {
        const cam = new ViewCamera(clear);
        let pose = cam.update(dt, standing, { held: true, lookYaw: 75, lookPitch: 90 });
        for (let i = 0; i < 60; i++) pose = cam.update(dt, standing);
        expect(pose.lookYaw).toBeCloseTo(75);
        expect(pose.pitch).toBeCloseTo(-60);
        cam.update(dt, { ...standing, moving: true });
        for (let i = 0; i < 120; i++) pose = cam.update(dt, standing);
        expect(pose.lookYaw).toBe(0);
        expect(pose.pitch).toBeCloseTo(-18.7);
        expect(pose.fov).toBe(55);
        expect(Math.hypot(pose.pos[0], pose.pos[2])).toBeCloseTo(3.5);
    });

    it('eases a ladder facing change even while the child stands still', () => {
        const cam = new ViewCamera(clear);
        cam.update(dt, standing);
        let pose = cam.update(dt, { ...standing, yaw: 120 });
        expect(pose.yaw).toBeGreaterThan(0);
        expect(pose.yaw).toBeLessThan(240 * dt);
        for (let i = 0; i < 140; i++) pose = cam.update(dt, { ...standing, yaw: 120 });
        expect(pose.yaw).toBeCloseTo(120);
    });
});
