import { describe, expect, it } from 'vitest';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { FRESH_FADE_IN_S, HAVEN_MIX, LEAVE_FADE_OUT_S, havenMusic, type HavenMix } from '../../src/audio/haven-music.ts';
import type { PlayOptions } from '../../src/audio/sound.ts';

function setup(mix?: HavenMix) {
    const clock = createTestClock();
    let now = 0, night = false, awake = true;
    const sounds: Array<PlayOptions & { stopped: boolean; stopFade?: number; stoppedAt?: number; fades: number[][] }> = [];
    const music = havenMusic(clock, {
        audioTime: () => now,
        running: () => awake,
        load: async (url) => ({ duration: url.includes('theme-4') ? 29.94 : 25.36 } as AudioBuffer),
        start(_, kind, options) {
            expect(kind).toBe('music');
            expect(options.loop).toBe(true);
            const sound: (typeof sounds)[number] = { ...options, stopped: false, fades: [] };
            sounds.push(sound);
            return {
                stop(seconds?: number) { sound.stopped = true; sound.stopFade = seconds; sound.stoppedAt = now; },
                setGain(gain, duration = 0, at = now) { sound.fades.push([gain, duration, at]); }
            };
        }
    }, () => night, mix);
    return {
        clock, music, sounds,
        live: () => sounds.filter((s) => !s.stopped),
        wake(on = true) { awake = on; },
        dusk(on = true) { night = on; },
        tick(seconds = 0) {
            now += seconds;
            // Even if the game drops frames, downbeats follow the real audio.
            clock.advance(Math.min(100, seconds * 1000));
            music.pausedFrame();
        },
        /** Audio and game time together, in 50 ms frames (the rest runs on the game clock). */
        run(seconds: number, paused = false) {
            for (let t = 0; t < seconds - 1e-9; t += 0.05) {
                now += 0.05;
                if (!paused) clock.advance(50);
                music.pausedFrame();
            }
        },
        audio: () => now
    };
}

describe('Haven music', () => {
    it('defaults to A during visits and silence on the title, chooser and pause menu', async () => {
        const g = setup();
        await flushMicrotasks();
        g.music.place('menu');
        g.tick(); g.tick();
        expect(g.sounds).toHaveLength(0);
        g.music.place('visit');
        g.tick(); g.tick();
        expect(g.live()[0]!.gain).toBe(0.08);
        expect(g.live()[0]!.fadeIn).toBe(FRESH_FADE_IN_S);
        g.tick(1);
        g.clock.pause('menu'); g.tick(4);
        expect(g.live()).toHaveLength(0);
        g.clock.resume('menu');
        expect(g.live()[0]!.offset).toBeCloseTo(1.94 + 1);
        expect(g.live()[0]!.fadeIn).toBe(0.03);
        const playing = g.live()[0]!;
        g.music.place('menu');
        expect(g.live()).toHaveLength(0);
        expect(playing.stopFade).toBe(LEAVE_FADE_OUT_S);
    });

    it.each([
        ['A', 0.08], ['B', 0.25], ['C', 0.353134386]
    ] as const)('keeps level %s through reversals, dusk and a paused crossfade', async (level, gain) => {
        const g = setup({ ...HAVEN_MIX, level });
        await flushMicrotasks();
        g.music.place('visit');
        g.tick(); g.tick();
        expect(g.live()[0]!.gain).toBeCloseTo(gain, 7);
        g.dusk(); g.tick(0.4);
        expect(g.live()[1]!.gain).toBeCloseTo(gain, 7);
        g.dusk(false); g.tick(0.1);
        // back to the level at once, then the rest's own fade stays booked for later
        expect(g.live()[0]!.fades.at(-2)![0]).toBeCloseTo(gain, 7);
        expect(g.live()[0]!.fades.at(-1)!.slice(0, 2)).toEqual([0, 4]);
        g.dusk(); g.tick(0.1); g.tick(2.2);
        g.clock.pause(); g.tick(1); g.clock.resume();
        const [outgoing, incoming] = g.live();
        expect(outgoing!.gain! + incoming!.gain!).toBeCloseTo(gain, 7);
        expect(incoming!.fades.find((f) => f[1]! < 1)![0]).toBeCloseTo(gain, 7);
    });

    it('can keep one score from title to chooser, visit and menu without unpausing play', async () => {
        const g = setup({ level: 'A', titleAndMenus: true });
        await flushMicrotasks();
        g.wake(false);
        g.music.place('menu');
        g.tick(1);
        expect(g.live()).toHaveLength(0);
        g.wake(); g.tick(); g.tick();
        expect(g.live()[0]!.gain).toBe(0.08);
        g.music.place('menu'); g.tick(1);
        g.music.place('visit'); g.tick(1);
        const time = g.clock.now;
        g.clock.pause('menu'); g.tick(5);
        expect(g.clock.now).toBe(time);
        expect(g.live()).toHaveLength(1);
        g.clock.resume('menu'); g.tick();
        expect(g.sounds).toHaveLength(1);
        g.clock.pause('device'); g.tick(1);
        expect(g.live()).toHaveLength(0);
        g.clock.resume('device');
        expect(g.live()[0]!.offset).toBeCloseTo(1.94 + 7);
    });

    it('can play only during an overlay elsewhere, even if decoding finishes while paused', async () => {
        const g = setup({ ...HAVEN_MIX, titleAndMenus: true });
        g.music.place('other');
        g.clock.pause('menu'); g.tick();
        expect(g.live()).toHaveLength(0);
        await flushMicrotasks();
        g.tick(); g.tick(1);
        expect(g.live()).toHaveLength(1);
        g.clock.pause('device'); g.tick();
        expect(g.live()).toHaveLength(0);
        g.clock.resume('device'); g.tick();
        expect(g.live()).toHaveLength(1);
        g.clock.resume('menu'); g.tick();
        expect(g.live()).toHaveLength(0);
    });

    it('hands a first start in a menu to the visit and respects a silent speed on close', async () => {
        const g = setup({ ...HAVEN_MIX, titleAndMenus: true });
        g.music.place('visit');
        g.clock.pause('menu');
        await flushMicrotasks();
        g.tick();
        expect(g.live()).toHaveLength(1);
        g.clock.resume('menu'); g.tick(); g.tick();
        expect(g.sounds).toHaveLength(1);
        g.clock.pause('menu');
        g.clock.setSpeed(0);
        g.clock.resume('menu');
        expect(g.live()).toHaveLength(0);
        g.clock.setSpeed(1); g.tick(); g.tick();
        expect(g.live()).toHaveLength(1);
    });

    it('waits for play, decoding and a gesture, and never stacks on re-entry or rewind', async () => {
        const g = setup();
        g.music.place('visit');
        g.tick();
        g.music.place('other');
        await flushMicrotasks();
        g.tick(1);
        expect(g.sounds).toHaveLength(0);
        g.wake(false);
        g.music.place('visit');
        g.tick(1);
        expect(g.sounds).toHaveLength(0);
        g.wake();
        g.tick(); g.tick();
        g.music.place('visit');
        g.tick(1);
        expect(g.sounds).toHaveLength(1);
        expect(g.live()[0]!.what).toBe('haven.theme-4');
        g.music.place('other');
        g.clock.rewind(50);
        g.tick(1);
        expect(g.live()).toHaveLength(0);
    });

    it('uses the tail downbeat on each loop, then comes back on the night grid', async () => {
        const g = setup();
        await flushMicrotasks();
        g.music.place('visit');
        g.tick(); g.tick();
        g.dusk();
        g.tick(29.94 + 27);
        const [day, night] = g.live();
        const at = 29.94 * 2 - 2.5;
        expect(day!.offset).toBeCloseTo(1.94);
        expect(night!.what).toBe('haven.theme-9');
        expect(night!.offset).toBeCloseTo(480 / 84 - 4.46);
        expect(night!.at).toBeCloseTo(at);
        const cross = day!.fades.find((f) => f[1] === night!.fadeIn)!;
        expect(cross[2]).toBeCloseTo(at);
        expect(cross[0]).toBe(0);
        g.tick(1.2);
        expect(g.live()).toEqual([night]);
        g.dusk(false);
        g.tick(25.36 + 21);
        expect(g.live()[1]!.at).toBeCloseTo(at + 25.36 * 2 - 240 / 84);
    });

    it('cancels a pending change on reversal and pauses both sides of an audible fade', async () => {
        const g = setup();
        await flushMicrotasks();
        g.music.place('visit');
        g.tick(); g.tick();
        g.dusk(); g.tick(0.4);
        g.dusk(false); g.tick(0.1);
        expect(g.live()).toHaveLength(1);
        expect(g.sounds[1]!.stopped).toBe(true);
        g.dusk(); g.tick(0.1);
        g.tick(2.2);
        g.clock.pause();
        expect(g.live()).toHaveLength(0);
        g.tick(10);
        g.clock.resume();
        const [outgoing, incoming] = g.live();
        expect(outgoing!.offset).toBeCloseTo(1.94 + 2.8);
        expect(incoming!.offset).toBeCloseTo(480 / 84 - 4.46 + 0.3);
        expect(outgoing!.gain).toBeCloseTo(incoming!.gain!);
        g.tick(0.5);
        expect(g.live()).toEqual([incoming]);
        g.clock.setSpeed(16);
        expect(g.live()).toHaveLength(0);
        g.clock.setSpeed(1);
        expect(g.live()).toHaveLength(1);
        g.music.place('other');
        expect(g.live()).toHaveLength(0);
    });

    describe('the rest after three plays (BUILD-LIST 1.2), on the test clock from a fresh start at 0 s', () => {
        type Sound = ReturnType<typeof setup>['sounds'][number];
        /** The fade booked to end at the rest: [0, 4, start of the fade]. */
        const restFade = (s: Sound) => s.fades.find((f) => f[0] === 0 && f[1] === 4);
        async function begin(night = false) {
            const g = setup();
            g.dusk(night);
            await flushMicrotasks();
            g.music.place('visit');
            g.tick(); g.tick();
            return g;
        }

        it.each([
            ['theme 4', false, 29.94, 'haven.theme-4', 1.94],
            ['theme 9', true, 25.36, 'haven.theme-9', 480 / 84 - 4.46]
        ] as const)('%s holds its level, fades over the last 4 s of the third play, rests 45 s and comes back from the top', async (_name, night, length, what, first) => {
            const g = await begin(night);
            const one = g.live()[0]!;
            expect(one.what).toBe(what);
            const restAt = 3 * length;
            expect(restFade(one)![2]).toBeCloseTo(restAt - 4, 6);      // holds until 85.82 s (72.08 s at night)
            g.run(restAt - 0.1);
            expect(g.live()).toEqual([one]);
            g.run(0.2);                                                  // past 89.82 s (76.08 s)
            expect(one.stopped).toBe(true);
            expect(one.stoppedAt!).toBeGreaterThanOrEqual(restAt - 1e-6);
            expect(one.stoppedAt!).toBeLessThan(restAt + 0.06);
            g.run(45 - 0.25);                                            // no music source in the rest
            expect(g.live()).toHaveLength(0);
            expect(g.sounds).toHaveLength(1);
            g.run(0.2);                                                  // 134.82 s (121.08 s)
            const two = g.live()[0]!;
            expect(two.what).toBe(what);
            expect(two.offset).toBeCloseTo(first, 6);                  // from the top, the way a fresh start does
            expect(two.at!).toBeCloseTo(restAt + 45, 1);
            expect(two.fadeIn).toBe(4);                                 // reaches its level at 138.82 s (125.08 s)
            expect(two.gain).toBeCloseTo(0.08, 7);
            expect(restFade(two)![2]).toBeCloseTo(two.at! + restAt - 4, 1);  // its count starts again at one
        });

        it('a 10 s menu during a play or during the rest moves everything after it exactly 10 s later', async () => {
            const g = await begin();
            g.run(30);
            g.clock.pause('menu'); g.run(10, true);
            expect(g.live()).toHaveLength(0);
            g.clock.resume('menu');
            const resumed = g.live()[0]!;
            expect(resumed.offset).toBeCloseTo((1.94 + 30) % 29.94, 1);
            expect(restFade(resumed)![2]).toBeCloseTo(95.82, 1);
            g.run(99.7 - g.audio());
            expect(g.live()).toEqual([resumed]);
            g.run(0.2);
            expect(g.live()).toHaveLength(0);
            g.run(10);
            g.clock.pause('menu'); g.run(10, true); g.clock.resume('menu');
            g.run(144.82 + 10 - 0.15 - g.audio());
            expect(g.live()).toHaveLength(0);
            g.run(0.2);
            expect(g.live()[0]!.at!).toBeCloseTo(154.82, 1);
        });

        it('dusk during a day rest starts nothing; theme 9 comes back when the rest ends', async () => {
            const g = await begin();
            g.run(100);
            g.dusk();
            g.run(134.82 - 0.15 - g.audio());
            expect(g.live()).toHaveLength(0);
            g.run(0.2);
            expect(g.live()[0]!.what).toBe('haven.theme-9');
            expect(g.live()[0]!.at!).toBeCloseTo(134.82, 1);
        });

        it('a day-to-night switch in the second play rests at the third loop point after theme 9 came in', async () => {
            const g = await begin();
            g.run(40);
            g.dusk();
            g.run(5);
            const night = g.live().find((s) => s.what === 'haven.theme-9')!;
            const cameIn = night.at!;
            expect(cameIn).toBeGreaterThan(40);
            expect(cameIn).toBeLessThan(43);
            g.run(cameIn + 3 * 25.36 - 0.1 - g.audio());
            expect(g.live()).toEqual([night]);
            expect(restFade(night)![2]).toBeCloseTo(cameIn + 3 * 25.36 - 4, 6);
            g.run(0.2);
            expect(g.live()).toHaveLength(0);
        });

        it('a change that would land in the fade before the rest starts nothing', async () => {
            const g = await begin();
            g.run(87);
            g.dusk();
            g.run(2.5);
            expect(g.sounds).toHaveLength(1);
        });

        it.each([['a play', 20], ['the rest', 100]] as const)('a time card during %s: silent within 1.1 s, then the next scene from the top with the count at one', async (_when, at) => {
            const g = await begin();
            g.run(at);
            const before = g.live()[0];
            g.music.place('other');
            expect(g.live()).toHaveLength(0);
            if (before) expect(before.stopFade).toBeLessThanOrEqual(1.1);
            g.run(3);
            g.music.place('visit');
            g.tick(); g.tick();
            const next = g.live()[0]!;
            expect(next.offset).toBeCloseTo(1.94, 6);
            expect(next.fadeIn).toBe(4);
            expect(restFade(next)![2]).toBeCloseTo(next.at! + 3 * 29.94 - 4, 1);
        });
    });
});
