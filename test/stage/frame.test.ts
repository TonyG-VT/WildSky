// The engine on the game clock (src/stage/frame.ts): the engine's own time (animation, particles, scripts) is the
// game clock's, so with ?still=1 nothing moves until a check steps the clock, and a check's step (or any manual
// advance) moves the engine exactly as far as the game (the outside review, 2026-12-06: in ?still=1 the clock
// stood at zero while PlayCanvas went on animating, so two pictures at one lesson time showed different poses).
import type { AppBase } from 'playcanvas';
import { describe, expect, it } from 'vitest';
import { createTestClock } from '../../library/rh-game-clock/index.ts';
import { driveClock } from '../../src/stage/frame.ts';

/** A stand-in for PlayCanvas's app, with one engine frame as its tick runs one: dt from the real ms and timeScale, frameupdate, update(dt), frameend. */
function fakeApp() {
    const handlers = new Map<string, Array<(...a: unknown[]) => void>>();
    const updates: number[] = [];
    const app = {
        timeScale: 1,
        maxDeltaTime: 0.1,
        stats: { frame: { updateTime: 0, renderTime: 0 } },
        graphicsDevice: {},
        on(name: string, fn: (...a: unknown[]) => void) { handlers.set(name, [...(handlers.get(name) ?? []), fn]); },
        fire(name: string, ...a: unknown[]) { for (const fn of handlers.get(name) ?? []) fn(...a); },
        update(dt: number) { updates.push(dt); }
    };
    const frame = (ms: number): void => {
        const dt = Math.min(Math.max(0, ms / 1000), app.maxDeltaTime) * app.timeScale;
        app.fire('frameupdate', ms);
        app.update(dt);
        app.fire('frameend');
    };
    return { app: app as unknown as AppBase, frame, updates };
}

describe('the engine on the game clock', () => {
    it('with ?still=1 the engine stands still until a check steps the clock, then moves exactly that far', () => {
        const clock = createTestClock();
        const { app, frame, updates } = fakeApp();
        driveClock(app, clock, { still: true });
        frame(16.7);
        frame(16.7);
        expect(updates).toEqual([0, 0]);
        clock.advance(500);
        frame(16.7);
        expect(updates.at(-1)).toBeCloseTo(0.5, 9);
        frame(16.7);
        expect(updates.at(-1)).toBe(0);
        expect(clock.now).toBe(500);
    });

    it('in play, the engine gets the game time of each frame: its speed, a pause and a jump', () => {
        const clock = createTestClock();
        const { app, frame, updates } = fakeApp();
        driveClock(app, clock);
        frame(16);
        expect(updates.at(-1)).toBeCloseTo(0.016, 9);
        clock.setSpeed(2);
        frame(16);
        expect(updates.at(-1)).toBeCloseTo(0.032, 9);
        clock.pause('menu');
        frame(16);
        expect(updates.at(-1)).toBe(0);
        clock.resume('menu');
        clock.setSpeed(1);
        clock.advance(1000);           // a manual jump (a check, or a skip)
        frame(16);
        expect(updates.at(-1)).toBeCloseTo(1.016, 9);
    });
});
