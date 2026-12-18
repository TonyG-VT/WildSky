// The sound cue table (the sound plan's BUILD-LIST 1.7 and 1.12): every catalogued sound has a pool of passed takes
// or a reason it has none; variety stays in range and never touches bells, strikes or results; nothing pans that
// shouldn't; a right and a wrong result of one task share one gain; no ding, buzzer, sting or fanfare.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTestClock } from '../../library/rh-game-clock/index.ts';
import { CATALOGUE, CUES, FILES, KIND_GAIN, MAX_PAN, NOT_RECORDED, RESULTS, TRIM_DB, VARIETY, createCues } from '../../src/audio/cues.ts';
import poolsFile from '../../content/sound/pools.json';

const POOLS = (poolsFile as unknown as { sounds: Record<string, { takes: Array<{ id: string }> }> }).sounds;
const OUT_OF_POOL = (poolsFile as unknown as { outOfPool: Record<string, string> }).outOfPool;

const cents = (rate: number): number => 1200 * Math.log2(rate);
const db = (ratio: number): number => 20 * Math.log10(ratio);

function fakeSound() {
    const calls: Array<{ how: 'play' | 'clip'; url: string; options: Record<string, unknown> }> = [];
    return {
        calls,
        play: async (url: string, _kind: string, options: Record<string, unknown> = {}) => { calls.push({ how: 'play', url, options }); return null; },
        clip: async (url: string, _kind: string, options: Record<string, unknown> = {}) => { calls.push({ how: 'clip', url, options }); return null; }
    };
}

describe('the sound cue table', () => {
    it('maps every catalogued sound to a pool of passed takes, or names why it has none', () => {
        expect(CATALOGUE.length).toBe(289);
        const uncovered = CATALOGUE.map((id) => id.split('__')[1]!).filter((name) => !CUES[name] && !NOT_RECORDED[name]);
        expect(uncovered).toEqual([]);
        for (const [name, why] of Object.entries(NOT_RECORDED)) {
            expect(CUES[name], name).toBeUndefined();
            expect(why.length, name).toBeGreaterThan(20);
        }
        // the old made-in-code bell of ten stays out at the bridge too (Gemini's check of the plan, item 9)
        expect(CUES['bridge-low-bell']).toBeUndefined();
    });

    it('ships web copies for every pool this build plays, and every copy is in the repo', () => {
        const shipped = Object.keys(FILES);
        expect(shipped.length).toBeGreaterThan(40);
        for (const pool of shipped) {
            expect(CUES[pool], pool).toBeDefined();
            expect(FILES[pool]!.length, pool).toBeGreaterThan(0);
            for (const f of FILES[pool]!) expect(existsSync(join('audio/game/sfx', f)), f).toBe(true);
        }
    });

    it('never plays the same take twice in a row, over 1,000 plays of each pool', () => {
        const player = createCues(fakeSound(), createTestClock(), { seed: 'test', url: (f) => f });
        for (const [pool, files] of Object.entries(FILES)) {
            let before = '';
            for (let i = 0; i < 1000; i++) {
                const c = player.choose(pool)!;
                if (files.length > 1) expect(c.file, pool).not.toBe(before);
                before = c.file;
            }
        }
    });

    it('draws one quiet contact from the right surface and gait, including across changes of ground', () => {
        const player = createCues(fakeSound(), createTestClock(), { seed: 26, url: f => f });
        const last = new Map<string, string>();
        for (let i = 0; i < 50; i++) for (const ground of ['wood', 'grass', 'rock', 'paving']) {
            for (const gait of ['walk', 'run']) {
                const pool = `steps.${ground}.${gait}`;
                const take = player.choose(pool)!;
                expect(FILES[pool]!.length).toBeGreaterThanOrEqual(3);
                expect(take.file.startsWith(pool + '/single-')).toBe(true);
                expect(take.file).not.toBe(last.get(pool));
                expect(take.gain).toBe(.15);
                expect(CUES[pool]).toMatchObject({ bus: 'effects', highpass: 160, pan: false });
                last.set(pool, take.file);
            }
        }
    });

    it('sounds a contact without waiting a frame and never queues a paused contact for later', async () => {
        const sound = fakeSound(), clock = createTestClock();
        const player = createCues(sound, clock, { seed: 17, url: f => f });
        await player.play('steps.paving.run');
        expect(sound.calls).toMatchObject([{ how: 'play', options: { gain: .15, highpass: 160 } }]);
        clock.pause();
        await player.play('steps.wood.walk');
        clock.resume();
        clock.advance(250);
        expect(sound.calls).toHaveLength(1);
    });

    it('keeps pitch and level in range, and never varies bells, strikes or results', () => {
        const player = createCues(fakeSound(), createTestClock(), { seed: 7, url: (f) => f });
        for (const [command, cue] of Object.entries(CUES)) {
            if (!FILES[cue.pool]) continue;
            for (let i = 0; i < 200; i++) {
                const c = player.choose(command)!;
                const v = cue.vary === 'none' ? { cents: 0, db: 0 } : VARIETY[cue.vary];
                expect(Math.abs(cents(c.rate)), command).toBeLessThanOrEqual(v.cents + 1e-9);
                expect(Math.abs(db(c.gain / cue.gain)), command).toBeLessThanOrEqual(v.db + 1e-9);
            }
            if (cue.kind === 'result' || cue.pool === 'orin-clock-chime') expect(cue.vary, command).toBe('none');
            if (cue.kind === 'step') expect(cue.vary).toBe('steps');
        }
        expect(VARIETY.world).toEqual({ cents: 30, db: 1.5 });
        expect(VARIETY.steps).toEqual({ cents: 50, db: 2 });
    });

    it('pans world sounds at most 0.3 and never pans taps or steps', async () => {
        const sound = fakeSound();
        const player = createCues(sound, createTestClock(), { seed: 1, url: (f) => f });
        await player.play('brace-fit', { pan: -0.9 });
        await player.play('screen-tap', { pan: 0.9, offClock: true });
        await player.play('paving-land', { pan: 0.9 });
        expect(sound.calls[0]!.options['pan']).toBe(-MAX_PAN);
        expect(sound.calls[1]!.options['pan']).toBeUndefined();
        expect(sound.calls[1]!.how).toBe('play');
        expect(sound.calls[2]!.options['pan']).toBeUndefined();
        expect(sound.calls[2]!.options['highpass']).toBe(160);
        for (const cue of Object.values(CUES)) if (cue.kind === 'tap' || cue.kind === 'step' || cue.kind === 'bed') expect(cue.pan).toBe(false);
    });

    it('gives a right and a wrong result of one task the same gain, and has no ding, buzzer, sting or fanfare', () => {
        for (const [task, sounds] of Object.entries(RESULTS)) {
            const right = CUES[sounds[0]!];
            for (const s of sounds) {
                if (!CUES[s] || !right) continue;
                expect(CUES[s]!.gain, `${task}: ${s}`).toBeLessThanOrEqual(right.gain);
                // the result level, with the one trim the film listen-back gave the whole task (if any)
                expect(CUES[s]!.gain, `${task}: ${s}`).toBeCloseTo(KIND_GAIN.result * 10 ** ((TRIM_DB[sounds[0]!] ?? 0) / 20), 12);
            }
        }
        for (const name of Object.keys(CUES)) expect(name).not.toMatch(/ding|buzzer|sting|fanfare|rg-sound/);
    });

    it('trims only downward, by a few dB, and one task\'s results by one amount (the film listen-back, 13 Dec)', () => {
        for (const [pool, trim] of Object.entries(TRIM_DB)) {
            expect(CUES[pool], pool).toBeDefined();
            expect(trim).toBeLessThan(0);
            expect(trim).toBeGreaterThanOrEqual(-6);
        }
        for (const sounds of Object.values(RESULTS)) expect(new Set(sounds.map((s) => TRIM_DB[s] ?? 0)).size).toBe(1);
        expect(CUES['brace-board-lay']!.gain).toBeCloseTo(KIND_GAIN.handsOn * 10 ** (-3 / 20), 12);
    });

    it('keeps the takes the film listen-back heard as wrong out of every pool and every shipped file', () => {
        const out = Object.keys(OUT_OF_POOL);
        expect(out.sort()).toEqual(['06-windmill__brace-pickup/t2', '06-windmill__brace-slide-block/t1', '06-windmill__brace-slide-block/t4']);
        for (const take of out) {
            const [place, rest] = take.split('__') as [string, string];
            const [pool, label] = rest.split('/') as [string, string];
            expect(POOLS[pool]!.takes.map((t) => t.id), take).not.toContain(take);
            expect(FILES[pool], take).not.toContain(`${pool}/${place}-${label}.ogg`);
        }
        expect(FILES['brace-pickup']!.length).toBe(3);
        expect(FILES['brace-slide-block']!.length).toBe(2);
    });

    it('makes the screen tap of dry taps with no held pitch, never the glass taps heard as chimes', () => {
        const tap = POOLS['screen-tap']!;
        expect(tap.takes.map((t) => t.id)).toEqual(['06-windmill__chalk-square-tap/t8', '06-windmill__chalk-square-tap/t5', '06-windmill__block-tap/t3', '06-windmill__block-tap/t4']);
        expect(tap.takes.some((t) => /name-card-tap|ui-answer-tap|ui-picture-tap/.test(t.id))).toBe(false);
        expect(FILES['screen-tap']!.length).toBe(4);
        expect(CUES['screen-tap']!.kind).toBe('tap');
        expect(CUES['bench-lever']!.kind).toBe('handsOn');
        expect(FILES['bench-lever']!.length).toBe(4);
    });

    it('logs a cue whose pool ships with a later part as a miss, with why', async () => {
        const player = createCues(fakeSound(), createTestClock(), { seed: 1 });
        expect(await player.play('ferry-tip')).toBeNull();
        expect(player.report().misses.join()).toMatch(/ferry-tip: no web copy in this build/);
    });
});
