// The small engine-free parts: the test switches, the presenter's keys, the grown-up question, the screen
// words, the safe spot and the shell's happenings.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gateQuestion } from '../../src/core/adult-gate.ts';
import { createEvents } from '../../src/core/events.ts';
import { PRESENTER_KEYS, presenterKeyOf } from '../../src/core/keys.ts';
import { queryOf, readParams } from '../../src/core/params.ts';
import { createSafeSpots } from '../../src/core/safe-spot.ts';
import type { SafeSpot } from '../../src/core/save.ts';
import { STAND_IN_WORDS, WORD_IDS, numberWord, wordsFor } from '../../src/core/words.ts';

describe('the test switches', () => {
    it('read every switch, and ignore what they can\'t use', () => {
        expect(readParams('')).toEqual({ fresh: false, memorySave: false, bot: false, seed: 1, speed: 1, still: false, place: null, part: null, visits: false, standins: false, tier: 'high', graphics: 'webgpu' });
        expect(readParams('?fresh=1&save=memory&bot=1&seed=42&speed=16&still=1&place=roost&part=mill-1&visits=1&standins=1&tier=low'))
            .toEqual({ fresh: true, memorySave: true, bot: true, seed: 42, speed: 16, still: true, place: 'roost', part: 'mill-1', visits: true, standins: true, tier: 'low', graphics: 'webgpu' });
        expect(readParams('?graphics=webgl2&tier=low').graphics).toBe('webgl2');
        expect(readParams('?graphics=auto').graphics).toBe('webgpu');
        expect(readParams('?speed=0').speed).toBe(1);
        expect(readParams('?speed=65').speed).toBe(1);
        expect(readParams('?speed=nope').speed).toBe(1);
        expect(readParams('?place=../etc').place).toBeNull();
        expect(readParams('?part=../etc').part).toBeNull();
        expect(readParams('?standins=0').standins).toBe(false);
        expect(readParams('?seed=1.5').seed).toBe(1);
        expect(queryOf('?a=1&a=2&b=x%20y&c').get('a')).toBe('1');
        expect(queryOf('?b=x%20y+z').get('b')).toBe('x y z');
        expect(queryOf('?c').get('c')).toBe('');
    });
});

describe('the presenter\'s keys', () => {
    const key = (code: string, mods: Partial<{ ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean }> = {}) =>
        presenterKeyOf({ code, ctrlKey: true, altKey: true, metaKey: false, shiftKey: false, ...mods });
    it('are Ctrl + Alt + N, R and G, matched by their place on the keyboard', () => {
        expect(key('KeyN')).toBe('newPlayer');
        expect(key('KeyR')).toBe('roost');
        expect(key('KeyG')).toBe('grownUpPage');
        expect(PRESENTER_KEYS.grownUpPage.name).toBe('Ctrl + Alt + G');
    });
    it('need Ctrl and Alt and nothing else', () => {
        expect(key('KeyN', { ctrlKey: false })).toBeNull();
        expect(key('KeyN', { altKey: false })).toBeNull();
        expect(key('KeyN', { metaKey: true })).toBeNull();
        expect(key('KeyN', { shiftKey: true })).toBeNull();
        expect(key('KeyQ')).toBeNull();
    });
});

describe('the grown-up question', () => {
    it('writes a two-digit number as words and hides it among four numerals that look alike', () => {
        fc.assert(fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), (seed) => {
            let s = seed;
            const random = (): number => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return s / 2 ** 32; };
            const q = gateQuestion(random);
            expect(q.options).toHaveLength(4);
            expect(new Set(q.options).size).toBe(4);
            expect(q.options).toContain(q.answer);
            for (const n of q.options) { expect(n).toBeGreaterThanOrEqual(11); expect(n).toBeLessThanOrEqual(99); }
            expect(q.answer % 10).not.toBe(0);
            const swapped = (q.answer % 10) * 10 + Math.floor(q.answer / 10);
            expect(q.options).toContain(swapped);
            expect(q.words).toBe(numberWord(q.answer));
            expect(q.words).toMatch(/^[a-z]+-[a-z]+$/);
        }), { seed: 20261206, numRuns: Number(process.env['FC_RUNS'] ?? 500) });
    });
    it('writes numbers as words', () => {
        expect([0, 7, 13, 20, 47, 54, 99].map(numberWord)).toEqual(['zero', 'seven', 'thirteen', 'twenty', 'forty-seven', 'fifty-four', 'ninety-nine']);
        expect(() => numberWord(100)).toThrow(RangeError);
        expect(() => numberWord(2.5)).toThrow(RangeError);
    });
});

describe('the screen words', () => {
    it('fill their braces, and a content file\'s words win', () => {
        expect(wordsFor('grownups.ask', {}, { number: 'forty-seven' })).toBe('Tap the number forty-seven.');
        expect(wordsFor('menu.quit', { 'menu.quit': 'Stop' })).toBe('Stop');
        expect(wordsFor('grownups.ask')).toBe('Tap the number {number}.');
    });
    it('have a stand-in for every id, and none is empty', () => {
        expect(WORD_IDS.length).toBeGreaterThan(20);
        for (const id of WORD_IDS) expect(STAND_IN_WORDS[id].trim()).not.toBe('');
    });
    it('name a browser that can run the game', () => {
        expect(STAND_IN_WORDS['problem.browser']).toMatch(/Google Chrome/);
        expect(STAND_IN_WORDS['problem.browser']).toMatch(/Safari/);
    });
});

describe('the safe spot', () => {
    it('offers the way back only when a way and a spot are both known, and goes back to the last spot', async () => {
        let last: SafeSpot | null = null;
        const spots = createSafeSpots(() => last);
        expect(spots.canReturn()).toBe(false);
        expect(await spots.goBack()).toBe(false);
        const went: SafeSpot[] = [];
        const stop = spots.onReturn((spot) => { went.push(spot); });
        expect(spots.canReturn()).toBe(false);
        last = { place: 'roost', x: 1, y: 0, z: 2, yaw: 0 };
        expect(spots.canReturn()).toBe(true);
        expect(await spots.goBack()).toBe(true);
        expect(went).toEqual([last]);
        expect(spots.returns()).toBe(1);
        stop();
        expect(spots.canReturn()).toBe(false);
    });
});

describe('the shell\'s happenings', () => {
    it('tell each listener in turn, keep a log, and carry on past a listener that fails', async () => {
        const problems: string[] = [];
        const events = createEvents((m) => problems.push(m));
        const heard: string[] = [];
        events.on('new-player', () => { heard.push('a'); });
        events.on('new-player', async () => { throw new Error('oops'); });
        events.on('new-player', () => { heard.push('c'); });
        await events.emit('new-player');
        await events.emit('quit');
        expect(heard).toEqual(['a', 'c']);
        expect(events.log()).toEqual(['new-player', 'quit']);
        expect(problems).toEqual(['new-player: oops']);
    });
});
