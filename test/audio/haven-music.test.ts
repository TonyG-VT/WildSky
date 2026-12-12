import { describe, expect, it } from 'vitest';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { HAVEN_MIX, havenMusic, type HavenMix } from '../../src/audio/haven-music.ts';
import type { PlayOptions } from '../../src/audio/sound.ts';

function setup(mix?: HavenMix) {
    const clock = createTestClock();
    let now = 0, night = false, awake = true;
    const sounds: Array<PlayOptions & { stopped: boolean; fades: number[][] }> = [];
    const music = havenMusic(clock, {
        audioTime: () => now,
        running: () => awake,
        load: async (url) => ({ duration: url.includes('theme-4') ? 29.94 : 25.36 } as AudioBuffer),
        start(_, kind, options) {
            expect(kind).toBe('music');
            expect(options.loop).toBe(true);
            const sound = { ...options, stopped: false, fades: [] as number[][] };
            sounds.push(sound);
            return {
                stop() { sound.stopped = true; },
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
        }
    };
}

describe('Haven music', () => {
    it('defaults to B during visits and silence on the title, chooser and pause menu', async () => {
        const g = setup();
        await flushMicrotasks();
        g.music.place('menu');
        g.tick(); g.tick();
        expect(g.sounds).toHaveLength(0);
        g.music.place('visit');
        g.tick(); g.tick();
        expect(g.live()[0]!.gain).toBe(0.25);
        g.tick(1);
        g.clock.pause('menu'); g.tick(4);
        expect(g.live()).toHaveLength(0);
        g.clock.resume('menu');
        expect(g.live()[0]!.offset).toBeCloseTo(1.94 + 1);
        g.music.place('menu');
        expect(g.live()).toHaveLength(0);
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
        expect(g.live()[0]!.fades.at(-1)![0]).toBeCloseTo(gain, 7);
        g.dusk(); g.tick(0.1); g.tick(2.2);
        g.clock.pause(); g.tick(1); g.clock.resume();
        const [outgoing, incoming] = g.live();
        expect(outgoing!.gain! + incoming!.gain!).toBeCloseTo(gain, 7);
        expect(incoming!.fades.at(-1)![0]).toBeCloseTo(gain, 7);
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
        g.tick(29.94 * 3 + 27);
        const [day, night] = g.live();
        const at = 29.94 * 4 - 2.5;
        expect(day!.offset).toBeCloseTo(1.94);
        expect(night!.what).toBe('haven.theme-9');
        expect(night!.offset).toBeCloseTo(480 / 84 - 4.46);
        expect(night!.at).toBeCloseTo(at);
        expect(day!.fades[0]![2]).toBeCloseTo(at);
        expect(day!.fades[0]!.slice(0, 2)).toEqual([0, night!.fadeIn]);
        g.tick(1.2);
        expect(g.live()).toEqual([night]);
        g.dusk(false);
        g.tick(25.36 * 2 + 21);
        expect(g.live()[1]!.at).toBeCloseTo(at + 25.36 * 3 - 240 / 84);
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
});
