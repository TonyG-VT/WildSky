import { describe, expect, it } from 'vitest';
import type { ChildPose } from '../../src/core/child-pose.ts';
import { groundGait, measureStride, travelFacing } from '../../src/game/morning/ground-gait.ts';

const dt = 1 / 60;
const walk = { speed: 1.4, duration: 2, cycles: 2, offset: 0.08 };
const run = { speed: 2.5, duration: 0.6, cycles: 1, offset: -0.48 };
const pose = (speed = 0, facing = 0): ChildPose => ({
    facing, grounded: true, onStairs: false, jumping: false, mode: 'ground', carried: null,
    position: [0, 0, 0], velocity: [0, 0, speed],
});

describe('ground gait', () => {
    it('derives cadence, support phase and ground speed from the loaded loop', () => {
        // Three alternating strides. The same keys replayed in half the time
        // must measure twice the travel speed, even with an off-centre cycle.
        const samples = Array.from({ length: 240 }, (_, i) => [0, 0.5].map(side => {
            const t = i / 80 + side - 0.125;
            const p = t - Math.round(t);
            return { y: 0.05 * (1 - Math.cos(2 * Math.PI * p)), z: -1.2 * p };
        }));
        expect(measureStride(samples, 3).cycles).toBe(3);
        expect(measureStride(samples, 3).offset).toBeCloseTo(0.125);
        expect(measureStride(samples, 3).speed).toBeCloseTo(1.2);
        expect(measureStride(samples, 1.5).speed).toBeCloseTo(2.4);
    });

    it('switches gait without chatter and scales the stride outside 0.75 to 1.35 playback', () => {
        const gait = groundGait({ walk, run });
        let phase = 0;
        for (const [speed, name] of [
            [0.1, 'walk'], [1.4, 'walk'], [2.39, 'walk'], [2.4, 'run'], [3.5, 'run'],
            [2.05, 'run'], [2.049, 'walk'], [1.8, 'walk'], [-1.8, 'walk_back'],
        ] as const) {
            const step = gait.step(dt, pose(speed));
            const stride = name === 'run' ? run : walk;
            expect(step.clip).toBe(name);
            expect(step.rate).toBeCloseTo(Math.max(0.75, Math.min(1.35, Math.abs(speed) / stride.speed)));
            const advance = step.rate * dt * stride.cycles / stride.duration;
            expect(advance * step.span).toBeCloseTo(Math.abs(speed * dt));
            phase += Math.sign(speed) * advance;
            expect(step.phase).toBeCloseTo(phase);
            expect(step.time! / stride.duration * stride.cycles - stride.offset - phase)
                .toBeCloseTo(Math.round((step.time! / stride.duration * stride.cycles - stride.offset - phase) / stride.cycles)
                    * stride.cycles);
        }
        expect(gait.step(dt, pose(-1.8), true).clip).toBe('walk');
        expect(gait.step(dt, { ...pose(3), onStairs: true }).clip).toBe('stairs_run');
        expect(gait.step(dt, pose()).clip).toBe('idle');
        gait.reset();
        expect(gait.step(dt, pose()).phase).toBe(0);
        // Shift up selects the walk on this step, even while the body is still fast.
        // A walk speed never keeps the run clip. A wall is a stop, not a stride.
        expect(gait.step(dt, { ...pose(3.4), runHeld: false }).clip).toBe('walk');
        expect(gait.step(dt, { ...pose(1.8), runHeld: true }).clip).toBe('walk');
        expect(gait.step(dt, { ...pose(3.4), runHeld: true }).clip).toBe('run');
        expect(gait.step(dt, { ...pose(1.2), blocked: 'solid' }).clip).toBe('idle');
        expect(gait.step(dt, { ...pose(1.2), blocked: 'solid' }).planted).toEqual([true, true]);
    });

    it.each([-1, 1])('steps after a sustained turn, alternating every 45° in direction %s', sign => {
        const gait = groundGait({ walk, run });
        let angle = 179;
        gait.step(dt, pose(0, angle));
        const steer = (rate: number, seconds = dt) => {
            angle = (angle + 540 + sign * rate * seconds) % 360 - 180;
            return gait.step(seconds, pose(0, angle));
        };
        for (let i = 0; i < 10; i++) expect(steer(24).clip).toBe('idle');
        for (let i = 0; i < 5; i++) expect(steer(120).clip).toBe('idle');
        const first = steer(120);
        expect(first.clip).toBe('turn_step');
        expect(first.planted).toEqual(sign > 0 ? [false, true] : [true, false]);
        for (let i = 1; i <= 8; i++) {
            const next = steer(120, 45 / 120);
            expect(next.clip).toBe('turn_step');
            expect(next.planted).toEqual(i % 2 ? first.planted.slice().reverse() : first.planted);
            expect(next.lean).toBe(0);
        }
        expect(steer(13).clip).toBe('turn_step');
        expect(steer(11).clip).toBe('idle');
    });

    it('leans into a forward turn, including across 180°, and leaves climb and jump alone', () => {
        const gait = groundGait({ walk, run });
        gait.step(dt, pose(0, 179));
        expect(gait.step(dt, pose(-3.5, -179)).lean).toBeCloseTo(5);
        expect(gait.step(dt, pose(-1.75, 179)).lean).toBeCloseTo(-2.5);
        expect(gait.step(dt, pose(1.8, -179)).lean).toBe(0);
        expect(gait.step(dt, { ...pose(3), jumping: true, grounded: false }).clip).toBe('jump');
        expect(gait.step(dt, { ...pose(3), mode: 'climb' }).clip).toBe('climb_up');
        expect(gait.step(dt, { ...pose(3), mode: 'mantle' }).clip).toBe('mantle');
    });
});

it('turns the drawing into a reversal while the shot catches up, leaving the walker untouched', () => {
    const face = travelFacing();
    let yaw = face(dt, pose(1.8), true);
    for (let i = 0; i < 20; i++) {
        const child = pose(i < 5 ? Math.max(0, 1.8 - .4 * (i + 1)) : -1.8, i * 2.9);
        const next = face(dt, child, true);
        expect(Math.abs(next - yaw)).toBeLessThanOrEqual(12.001);
        expect(child.facing).toBe(i * 2.9);
        yaw = next;
    }
    expect(Math.abs(yaw)).toBeCloseTo(180);
    expect(face(dt, pose(0, 62), true)).toBeCloseTo(yaw);
    expect(face(dt, pose(0, 179), true)).toBeCloseTo(179);
});
