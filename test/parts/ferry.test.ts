import { describe, expect, it } from 'vitest';
import { BOARD_MARKS } from '../../engine-tests/greybox/src/ferry.mjs';
import { Ride, type Action } from '../../src/parts/ferry/story.ts';
import { flight } from '../../src/parts/ferry/flight.ts';
import script from '../../src/parts/ferry/lines-data.json';
import voices from '../../src/parts/ferry/lines-voices/index.json';
import world from '../../content/story/world.json';

function board(saved: string | null = null, controls: readonly string[] | null = []) {
    const action: Action = { bow: true, cabin: false, moving: false, ready: true, pull: false };
    const events: string[] = [];
    let respond: ((id: string) => void) | undefined;
    let help: (() => void) | undefined;
    const ride = new Ride({
        say(id, done) { events.push(id); done(); },
        choices(_, choose) { respond = choose; },
        names(name, choose) { events.push('card-' + name); respond = choose; },
        clearChoices() { respond = undefined; },
        cue(id) { events.push(id); },
        saveName(name) { events.push('save-' + name); },
        help(fn) { help = fn; },
        finish() { events.push('finish'); },
    }, saved);
    if (controls) ride.land(controls);
    const advance = (n: number) => {
        for (let i = 0; i < n * 20; i++) ride.step(0.05, action);
    };
    function wait(task: string) {
        for (let i = 0; i < 1200 && ride.task !== task; i++) ride.step(0.05, action);
        expect(ride.task).toBe(task);
    }
    function choose(id: string | null) {
        if (id) respond!(id);
        else ride.step(0.05, { ...action, moving: true });
    }
    const pull = () => ride.step(0.05, { ...action, pull: true });
    return { ride, events, action, wait, advance, choose, pull, ask: () => help!() };
}

describe('Ferry ride', () => {
    it('keeps each island view in reserve while its voice is loading', () => {
        const action: Action = { bow: true, cabin: false, moving: false, ready: true, pull: false };
        const starts = new Map<string, () => void>();
        const targets = ['1.34', '1.36', '1.37'];
        const ride = new Ride({
            say(id, done, start) {
                if (targets.includes(id)) starts.set(id, () => { start(); done(); });
                else done();
            },
            choices(ids, accept) { accept(ids[0]); },
            names(_, accept) { accept('sam'); },
            clearChoices() {}, cue() {}, saveName() {}, help() {}, finish() {},
        }, null);
        ride.land([]);
        for (const [id, field] of [['1.34', 'fourth'], ['1.36', 'haven'], ['1.37', 'mill']] as const) {
            for (let i = 0; i < 600 && !starts.has(id); i++) ride.step(0.05, action);
            expect(ride.line).toBe(id);
            ride.step(5, action);
            expect(ride[field]).toBe(-1);
            starts.get(id)!();
            expect(ride[field]).toBe(0);
        }
    });

    it.each([['0.09', '0.10'], ['0.11']])('reads prompts starting with %s before the greeting', (...ids) => {
        const { wait, ride, advance } = board(null, null);
        advance(7.15);
        expect(ride.spoken).toEqual([]);
        ride.land(ids);
        expect(ride.spoken).toEqual([ids[0]]);
        ride.land(ids);
        wait('sleep');
        expect(ride.spoken).toEqual([...ids, '1.01']);
    });

    it('holds the Skyloom view between recordings and gives the child time after a reminder', () => {
        const { ride, wait, choose, advance } = board();
        wait('sleep');
        choose(null);
        wait('bump');
        choose(null);
        // The fake speaker ends immediately, so every sample is between lines.
        for (const id of ['1.23', '1.24', '1.25', '1.26']) {
            for (let j = 0; j < 20 && ride.spoken.at(-1) !== id; j++) advance(0.05);
            expect(ride.spoken.at(-1)).toBe(id);
            expect(ride.line).toBeNull();
            expect(ride.stagingCue).toBe(id === '1.26' ? null : id);
        }
        wait('name');
        choose('max');
        wait('horn');
        advance(19);
        expect(ride.spoken.at(-1)).toBe('1.41');
        advance(16);
        expect(ride.spoken.filter(line => line === '1.42')).toHaveLength(1);
    });

    it.each([
        ['1.02', '1.05', '1.38', '1.16', '1.19'],
        ['1.03', '1.06', '1.39', '1.17', '1.20'],
        ['1.04', '1.07', '1.40', '1.18', '1.21'],
        [null, null, null, null, '1.22'],
    ])('pairs sleep %s and the independent bump reply', (answer, immediate, callback, bonk, response) => {
        const { ride, events, advance, choose, ask, wait, pull } = board();
        wait('sleep');
        advance(90);
        expect(ride.task).toBe('sleep');
        choose(answer);
        wait('bump');
        choose(bonk);
        wait('name');
        choose('sam');
        wait('horn');
        ask();
        expect(ride.help).toBeGreaterThan(0);
        advance(21);
        expect(ride.spoken).toEqual([
            '1.01', answer, immediate, '1.08', '1.09', '1.12', '1.13', '1.14', '1.15', bonk, response,
            '1.23', '1.24', '1.25', '1.26', '1.27', '1.28.sam', '1.29', '1.30', '1.31', '1.32',
            '1.33', '1.34', '1.35', '1.36', '1.37', callback, '1.41', '1.42',
        ].filter(Boolean));
        pull();
        pull();
        advance(25);
        expect(events.slice(-5)).toEqual(['horn-pull', 'horn-toot', '1.43', 'ferry-tie-up', 'finish']);
        expect(ride.task).toBe('finished');
        ride.retry();
        advance(4);
        expect(events.filter(x => x === 'finish')).toHaveLength(2);
        expect(events.filter(x => x === 'horn-pull')).toHaveLength(1);
    });

    it('does not trigger a gust in the cabin, cycles early pulls and waits for the full count on deck', () => {
        const { ride, action, choose, events, advance, wait, pull } = board('ivy');
        action.bow = false;
        wait('sleep');
        choose(null);
        wait('bow');
        for (let i = 0; i < 4; ++i) { pull(); advance(4); }
        expect(ride.spoken.slice(-4)).toEqual(['1.10a', '1.10b', '1.10c', '1.10a']);
        action.cabin = true;
        advance(10);
        expect(ride.spoken.at(-1)).toBe('1.11');
        expect(ride.gust).toBe(-1);
        action.cabin = false;
        action.bow = true;
        wait('bump');
        choose('1.18');
        wait('name');
        expect(events.at(-1)).toBe('card-ivy');
        action.bow = false;
        action.cabin = true;
        choose('ivy');
        advance(40);
        expect(events).not.toContain('save-ivy');
        expect(ride.task).toBe('deck');
        expect(ride.reveal).toBe(-1);
        action.cabin = false;
        wait('horn');
        expect(ride.spoken.slice(-6)).toEqual(['1.33', '1.34', '1.35', '1.36', '1.37', '1.41']);
        expect(ride.dock).toBe(-1);
    });

    it.each(world.player.names)('saves and greets %s with their own words', name => {
        const { events, choose, wait } = board();
        wait('sleep');
        choose(null);
        wait('bump');
        choose(null);
        wait('name');
        const id = name.toLowerCase();
        choose(id);
        wait('horn');
        expect(events.indexOf('save-' + id)).toBeLessThan(events.indexOf('1.28.' + id));
        expect(script.lines.find(l => l.id === '1.28.' + id)?.everyLevel.text)
            .toBe("Hi, " + name + "! I don't think I have a name.");
    });

    it('plays no stale warning and preserves the timed words in each local take', () => {
        expect(voices.lines['1.12'].speaker).toBe('gale');
        expect(script.lines.find(l => l.id === '1.12')?.everyLevel.text).toBe('Hold on! A big one is coming!');
        for (const [id, line] of Object.entries(voices.lines)) {
            const key = line.levels.early.clips[0].f as keyof typeof voices.clips;
            const words = voices.clips[key].w.map(w => w[1]).join(' ');
            const clean = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
            expect(clean(words)).toBe(clean(script.lines.find(l => l.id === id)!.everyLevel.text));
        }
    });

    it('holds outside the dock indefinitely and brings the port gate alongside the way in', () => {
        const { ride } = board();
        ride.time = ride.haven = ride.reveal = 12000;
        expect(flight(ride).progress).toBeLessThan(1);
        ride.dock = 11;
        const dock = flight(ride);
        expect(dock.position).toEqual([32.5, 1.027, 8.85]);
        expect(dock.rotation[1]).toBe(-1);
        expect(dock.gate).toBe(1);
        expect(Math.abs(dock.position[0] - 2.6 - 30)).toBeLessThan(0.11);
        expect(BOARD_MARKS['bow.stand'][0]).toBeGreaterThan(4.48);
    });
});
