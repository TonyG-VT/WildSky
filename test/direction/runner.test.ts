import Ajv from 'ajv';
import schema from './beat-sheet.schema.json';
import { describe, expect, it, vi } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { catalog, greeting } from '../../src/direction/greeting.ts';
import { catalog as stretchCatalog } from '../../src/direction/bindings.ts';
import { runner, type Entry, type Event, type Stage } from '../../src/direction/runner.ts';
import { bind, channels, loadScenes } from '../../src/direction/sheet.ts';

const bindings = catalog.ferry.greeting;
const silentStage: Stage = { camera() {}, animation() {}, sound() {}, caption() {}, input() {} };
function play() {
    const clock = new GameClock();
    const applied: [string, Entry][] = [];
    const stage = Object.fromEntries(channels.map(channel => [channel, (_: string, entry: Entry) => {
        applied.push([channel, entry]);
    }])) as Pick<Stage, typeof channels[number]>;
    const run = runner(greeting(), bindings, clock, stage);
    const recorded: Event[] = [];
    const stop = run.subscribe(event => recorded.push(event));
    run.start();
    return { clock, applied, run, recorded, stop };
}

describe('stage vocabulary', () => {
    // Pinned copy of Phase 2 contract/beat-sheet.schema.json. Keep the authoring
    // validator in the gate, out of the game. bind() checks runtime references.
    it('loads every file and checks the complete authoring contract', () => {
        const files = import.meta.glob<unknown>('/content/story/beats/*.json', { eager: true, import: 'default' });
        const valid = new Ajv({ allErrors: true }).compile(schema);
        for (const [path, data] of Object.entries(files)) {
            const ok = valid(data);
            expect(ok, path + ' ' + JSON.stringify(valid.errors)).toBe(true);
        }
        const scenes = loadScenes(stretchCatalog, files);
        expect(scenes.size).toBe(26);
        expect(scenes.get('ferry/greeting')).toEqual(greeting());
    });
    it('loads the actual sheets and rejects either direction of an orphan binding', () => {
        const scene = greeting();
        expect(scene.beats).toHaveLength(7);
        const extra = { ...scene.beats[0], id: 'Unbound' };
        expect(() => bind({ ...scene, beats: [...scene.beats, extra] }, bindings)).toThrow('No binding for Unbound');
        expect(() => bind(scene, { ...bindings, beats: { ...bindings.beats, Phantom: bindings.beats.Meet } })).toThrow('No sheet beat for Phantom');
        expect(() => bind(scene, { ...bindings, beats: { ...bindings.beats, Meet: { ...bindings.beats.Meet, camera: 'elsewhere' } } })).toThrow('Meet.camera');
        expect(() => loadScenes(catalog, {})).toThrow('No sheet for ferry/greeting');
        expect(() => loadScenes(catalog, { 'other.json': { ...scene, part: 'other' } })).toThrow('Unbound sheet');
    });
    it('uses the sheet links, even out of order, across visits and parts', () => {
        const scene = greeting();
        const again = { ...scene, visit: 'again', beats: [...scene.beats].reverse() };
        const all = loadScenes({ ferry: { greeting: bindings, again: bindings }, next: { greeting: bindings } }, {
            'ferry.json': { part: 'ferry', visits: [scene, again] }, 'next.json': { ...scene, part: 'next' }
        });
        expect(all.size).toBe(3);
        const { run } = play();
        expect(run.beat).toBe(scene.first);
        expect(bind(again, bindings).get('Meet')?.next).toBe('Greet');
    });
});

describe('only the reported event can move the scene', () => {
    it('ignores elapsed time, a wrong cue and stale or duplicate completions', () => {
        vi.useFakeTimers();
        try {
            const { clock, run } = play();
            const meet = run.event;
            vi.advanceTimersByTime(3600000);
            clock.advance(3600000);
            expect(run.event).toBe(meet);
            expect(run.signal(meet, 'line.ended')).toBe(false);
            expect(run.signal(meet, 'actor.arrived', 'unframed')).toBe(false);
            expect(run.signal(meet, 'actor.arrived')).toBe(true);
            const greet = run.event;
            expect(run.signal(meet, 'actor.arrived')).toBe(false);
            clock.advance(3600000);
            expect(run.beat).toBe('Greet');
            expect(run.signal(greet, 'line.ended')).toBe(true);
            expect(run.signal(greet, 'line.ended')).toBe(false);
            expect(run.signal(meet, 'actor.arrived')).toBe(false);
            expect(run.beat).toBe('Choose');
            expect(vi.getTimerCount()).toBe(0);
        } finally { vi.useRealTimers(); }
    });
    it('keeps silence and a wrong move at the offer, ignores unrelated sound completion', () => {
        const { clock, run } = play();
        run.signal(run.event, 'actor.arrived');
        run.signal(run.event, 'line.ended');
        const offered = run.event;
        run.silence();
        clock.advance(600000);
        expect(run.signal(offered, 'player.acted', 'missing')).toBe(false);
        expect(run.event).toBe(offered);
        expect(run.events()).toEqual(expect.arrayContaining([
            expect.objectContaining({ kind: 'silence', cause: 'hold' }),
            expect.objectContaining({ kind: 'rejected', cause: 'retry' })
        ]));
        expect(run.signal(offered, 'sound.ended')).toBe(false);
        expect(run.choice).toBeNull();
        expect(run.beat).toBe('Choose');
    });
    it.each(Object.entries(greeting().pairs))('plays %s and its answer in one five-channel dispatch per entry', (reply, answer) => {
        const { applied, run, recorded, stop } = play();
        run.signal(run.event, 'actor.arrived');
        run.signal(run.event, 'line.ended');
        run.signal(run.event, 'player.acted', reply);
        run.signal(run.event, 'line.ended');
        expect(run.beat).toBe('React');
        run.signal(run.event, 'actor.arrived');
        run.signal(run.event, 'line.ended');
        expect(run.beat).toBe('Return');
        expect(run.settle(run.event, 'other')).toBe(false);
        expect(run.settle(run.event, 'followSettled')).toBe(true);
        expect(run.settle(run.event, 'followSettled')).toBe(false);
        expect(recorded).toEqual(run.events());
        const entries = recorded.filter(e => e.kind === 'beat.enter');
        expect(entries.map(e => 'line' in e && e.line)).toEqual([null, '1.01', null, reply, null, answer, null]);
        for (const entry of entries) {
            if (!('applications' in entry)) throw Error();
            const group = applied.filter(([,e]) => e.id === entry.id);
            expect(group.map(([c]) => c)).toEqual(channels);
            expect(new Set(group.map(([,e]) => e)).size).toBe(1);
            expect(entry.applications.every(a => a.event === entry.id)).toBe(true);
        }
        stop();
        run.replay();
        expect(recorded.length).toBeLessThan(run.events().length);
    });
    it('pauses, seeks and rewinds on the actual game clock, invalidating every old owner', () => {
        const { clock, run, applied } = play();
        run.signal(run.event, 'actor.arrived');
        const before = run.event;
        clock.advance(125);
        clock.pause();
        clock.advance(2000);
        expect(clock.now).toBe(125);
        expect(run.signal(before, 'line.ended')).toBe(false);
        expect(applied).toHaveLength(10);
        clock.resume();
        clock.skip(500);
        expect(run.held).toBe('skip');
        expect(applied.slice(-5).every(([,e]) => e.kind === 'release' && e.id === run.event)).toBe(true);
        expect(run.back()).toBe(true);
        expect(run.signal(before, 'line.ended')).toBe(false);
        const past = run.event;
        run.replay();
        expect(clock.now).toBe(0);
        expect(run.event).not.toBe(past);
        expect(run.beat).toBe('Meet');
        expect(applied.slice(-5).every(([,e]) => e.cause === 'replay' && e.ms === 0)).toBe(true);
        expect(run.signal(past, 'actor.arrived')).toBe(false);
        run.destroy();
        const end = run.events().length;
        clock.skip(5);
        expect(run.events()).toHaveLength(end);
    });
    it('restarts an interrupted turn on return and on reload, with the same chosen pair', () => {
        const { run } = play();
        run.signal(run.event, 'actor.arrived');
        run.signal(run.event, 'line.ended');
        run.signal(run.event, 'player.acted', '1.02');
        const old = run.event;
        expect(run.interrupt('away')).toBe(true);
        expect(run.signal(old, 'line.ended')).toBe(false);
        expect(run.signal(run.event, 'player.acted', 'helmReturn')).toBe(true);
        expect(run.beat).toBe('Meet');
        expect(run.signal(run.event, 'actor.arrived', 'framed')).toBe(false);
        expect(run.signal(run.event, 'actor.arrived', 'committedView')).toBe(true);
        expect(run.beat).toBe('Ask');
        expect(run.event).not.toBe(old);
        run.signal(run.event, 'line.ended');
        run.signal(run.event, 'actor.arrived');
        const saved = JSON.parse(JSON.stringify(run.checkpoint()));
        const fresh = () => runner(greeting(), bindings, new GameClock(), silentStage, { epoch: 2 });
        const restored = fresh();
        restored.start(saved);
        expect(restored.signal(restored.event, 'line.ended', 'questionEnded')).toBe(false);
        expect(restored.signal(restored.event, 'player.acted', 'helmReturn')).toBe(true);
        expect(restored.beat).toBe('React');
        restored.signal(restored.event, 'actor.arrived');
        expect(restored.events().at(-1)).toMatchObject({ line: '1.05' });
        const incompatible = fresh();
        incompatible.start({ ...saved, version: -1 });
        expect(incompatible.beat).toBe('Meet');
    });
});

describe('clip events on the game clock', () => {
    it('keeps highlight, performance and voice at one offset, with no stale finish after skip and rewind', async () => {
        const { speech } = await import('../../src/direction/audio.ts');
        const clock = new GameClock();
        const scene = greeting();
        const line = scene.lines['1.01'];
        const voice = { duration: line.duration, words: [], play: vi.fn(), stop: vi.fn() };
        const stage = { camera: vi.fn(), animation: vi.fn(), caption: vi.fn(), input: vi.fn(), sound: vi.fn() };
        const run = runner(scene, bindings, clock, stage);
        const audio = speech(clock, scene, new Map([['1.01', voice]]), (id, cue) => run.signal(id, cue));
        stage.sound.mockImplementation((_, entry) => audio.play(entry));
        run.start();
        run.signal(run.event, 'actor.arrived');
        clock.advance(500);
        clock.pause();
        expect(voice.stop).toHaveBeenCalledTimes(1);
        clock.advance(10000);
        expect(audio.position()).toBeCloseTo(0.535);
        clock.resume();
        expect(voice.play).toHaveBeenLastCalledWith(535, 1);
        clock.skip(5000);
        expect(audio.position()).toBe(0);
        expect(run.held).toBe('skip');
        run.replay();
        expect(clock.now).toBe(0);
        clock.advance(5000);
        expect(run.beat).toBe('Meet');
        run.signal(run.event, 'actor.arrived');
        clock.advance(2624);
        expect(run.beat).toBe('Greet');
        clock.advance(2);
        expect(run.beat).toBe('Choose');
        for (const channel of channels) {
            expect(stage[channel].mock.calls.map(([,e]) => e.id)).toEqual(stage.sound.mock.calls.map(([,e]) => e.id));
        }
    });

    it('accepts sound.ended as a sheet transition and requires its current event owner', () => {
        const scene = greeting();
        const target = scene.beats.find(row => row.id === 'Greet')!;
        const changed = { ...scene, beats: scene.beats.map(b => b === target ? { ...b, trigger: 'sound.ended' as const } : b) };
        const words = { ...bindings, beats: { ...bindings.beats, Greet: { ...bindings.beats.Greet, trigger: 'sound.ended' as const } } };
        const clock = new GameClock();
        const run = runner(changed, words, clock, silentStage);
        run.start();
        const event = run.event;
        expect(run.signal(event, 'actor.arrived')).toBe(false);
        clock.advance(10000);
        expect(run.event).toBe(event);
        expect(run.signal(event, 'sound.ended')).toBe(true);
        expect(run.signal(event, 'sound.ended')).toBe(false);
        expect(run.beat).toBe('Greet');
    });
});
