import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import Ajv from 'ajv';
import { beforeAll, describe, expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { speech } from '../../src/direction/audio.ts';
import { catalog as ferry, greeting } from '../../src/direction/greeting.ts';
import { canRestore, runner } from '../../src/direction/runner.ts';
import { bind, loadScenes, type Catalog, type Destination, type Scene } from '../../src/direction/sheet.ts';
import { firstStretch, stretchWaits, type StretchSave } from '../../src/direction/stretch.ts';
import schema from './beat-sheet.schema.json';

describe('list checks', () => {
    it('requires a named path even when a reload route points at a beat', () => {
        const scene = structuredClone(greeting());
        scene.beats[0].next = 'Choose';
        scene.beats[1].incoming = [];
        scene.beats[2].incoming = ['Meet', 'Greet'];
        expect(() => bind(scene, ferry.ferry.greeting)).toThrow('Nothing names beat Greet');
        scene.actions.other = { at: ['Meet'], event: 'use', outcome: { mode: 'advance', to: 'Greet' } };
        expect(() => bind(scene, ferry.ferry.greeting)).toThrow('Inconsistent incoming');
        scene.beats[1].incoming = ['Meet'];
        expect(bind(scene, ferry.ferry.greeting).size).toBe(7);
    });
    it('rejects a moment before the default on both beat and exit lists', () => {
        const scene = structuredClone(greeting());
        const stage = { ...ferry.ferry.greeting, waits: { framed: 'moment' as const } };
        scene.first = ['Greet', 'Meet'];
        expect(() => bind(scene, stage)).toThrow('must wait on a fact');
        scene.first = 'Meet';
        scene.exit.destination = [{ scene: 'ferry.job', wait: 'framed' }, 'return'];
        expect(() => bind(scene, stage)).toThrow('must wait on a fact');
    });
    it('allows a bare scene only as the exit default', () => {
        const scene = structuredClone(greeting());
        scene.exit.destination = ['roost.arrive', 'roost.alone'];
        expect(() => bind(scene, ferry.ferry.greeting)).toThrow('must wait on a fact');
        scene.exit.destination = ['roost.arrive@saved', 'return', 'roost.alone'];
        expect(() => bind(scene, ferry.ferry.greeting)).not.toThrow();
    });
    it('rejects missing beats and unresolved defaults even without schema validation', () => {
        const scene = structuredClone(greeting());
        const invalid: Destination[] = [[], ['roost.arrive@saved'], [{ scene: 'town.mara', wait: 'metRafi' }]];
        for (const dest of invalid) {
            scene.exit.destination = dest;
            expect(() => bind(scene, ferry.ferry.greeting)).toThrow('default');
        }
        scene.exit.destination = ['return'];
        for (const first of [[], ['missing']]) {
            scene.first = first;
            expect(() => bind(scene, ferry.ferry.greeting)).toThrow('default');
        }
        scene.first = 'Meet';
        scene.exit.destination = ['ferry.missing'];
        expect(() => loadScenes(ferry, { 'ferry.json': scene })).toThrow('Unknown scene');
    });
});

// The Director's build is outside git. Read the actual sheets when available,
// or set WILDSKY_BEATS to require a particular build on another machine.
const folder = process.env.WILDSKY_BEATS ?? join(homedir(), 'ai-runs/aetherwild-direction-2026-12-14/02/first-stretch/beats');
const catalog: Catalog = {};
let scenes: Map<string, Scene>;
function loadStretch() {
    const files: Record<string, Scene> = {};
    const valid = new Ajv({ allErrors: true }).compile(schema);
    for (const file of readdirSync(folder).filter(f => /^\d\d-.*\.json$/.test(f)).sort()) {
        const scene: Scene = JSON.parse(readFileSync(join(folder, file), 'utf8'));
        expect(valid(scene), file + ' ' + JSON.stringify(valid.errors)).toBe(true);
        const { part, visit } = scene;
        files[file] = scene;
        // Accept all named stage commands in this clock test. The wait
        // classification comes from the runner, independent of the sheet.
        (catalog[part] ??= {})[visit] = {
            waits: stretchWaits(scene), release: scene.release,
            beats: Object.fromEntries(scene.beats.map(b => [b.id, { ...b, needsChoice: b.sound === 'choice' }]))
        };
    }
    return loadScenes(catalog, files);
}

function play(saved?: StretchSave) {
    const clock = new GameClock();
    const lines: string[] = [];
    let last: StretchSave, audio: ReturnType<typeof speech> | undefined, source: Scene | undefined;
    const story = firstStretch(scenes, catalog, clock, {
        camera() {}, animation() {}, input() {}, caption() {},
        sound(_, entry) {
            const scene = scenes.get(entry.part + '/' + entry.visit)!;
            if (source !== scene) {
                source = scene;
                audio?.cancel();
                const voices = new Map(Object.entries(scene.lines).map(([id, line]) =>
                    [id, { duration:line.duration, words:[], play() {}, stop() {} }] as const));
                audio = speech(clock, scene, voices, (event, type) => story.run.signal(event, type));
            }
            if (entry.line) lines.push(entry.line);
            audio!.play(entry);
        }
    }, { save: value => { last = value; }, audible: () => true, position: () => audio?.position() ?? 0 });
    if (saved) expect(story.reload(saved)).toBe(true);
    function arrive(wait: string) {
        expect(story.run.signal(story.run.event, 'actor.arrived', wait), wait).toBe(true);
    }
    function finish(id: string) {
        expect(lines.at(-1)).toBe(id);
        clock.advance(0);
        clock.advance(source!.lines[id].end * 1000 + 1);
        expect(story.run.checkpoint().heard).toContain(id);
    }
    function skipTail(id: string) {
        expect(lines.at(-1)).toBe(id);
        const line = source!.lines[id];
        clock.advance((line.last - Math.max(0, line.start - .045)) * 1000 + 1);
        expect(story.run.interrupt('skip')).toBe(true);
        expect(story.run.checkpoint().heard).not.toContain(id);
    }
    function reenter() {
        const gate = story.run.returning!;
        expect(story.run.signal(story.run.event, gate.trigger, gate.wait)).toBe(true);
    }
    function reload(): ReturnTypeOfPlay {
        audio?.cancel();
        story.destroy();
        return play(JSON.parse(JSON.stringify(last)));
    }
    function settle(condition: string) {
        expect(story.settle(story.run.event, condition)).toBe(true);
    }
    function meet() {
        story.visit('way-in.rafi');
        arrive('framed');
        finish('2.09');
        arrive('rafiTasselUp');
        finish('2.10');
        expect(lines.at(-1)).toBe('2.11');
    }
    function growl() {
        expect(story.run.beat).toBe('Snore');
        expect(story.run.signal(story.run.event, 'sound.ended', 'arriveSnoreHeard')).toBe(true);
        finish('4.02');
    }
    function board() {
        story.visit('roost.arrive');
        growl();
        finish('4.03');
        arrive('arriveTenSeen');
        finish('4.04-n');
        arrive('arriveBoardSeen');
        finish('4.04');
    }
    function detour() {
        expect(story.current).toBe('town.detour');
        arrive('detourSees');
        finish('3.06');
        arrive('detourHolds');
        settle('detourAtRoost');
    }
    return { story, lines, clock, arrive, finish, skipTail, reenter, reload, settle, meet, growl, board, detour };
}
type ReturnTypeOfPlay = ReturnType<typeof play>;

describe.skipIf(!process.env.WILDSKY_BEATS && !existsSync(folder))('first stretch on the game clock', () => {
    beforeAll(() => { scenes = loadStretch(); });
    it('loads all 26 sheets', () => { expect(scenes.size).toBe(26); });
    it.each([
        ['way-in.gale-again', 'TurnFirst'], ['town.mara', 'Kick'],
        ['town.detour', 'Kick'], ['roost.arrive', 'Snore']
    ])('%s refuses revision 2 even though save version 1 is readable', (name, first) => {
        const g = play();
        g.story.visit('town.walk');
        g.story.update({ rafiWithHim: true });
        g.story.visit(name);
        const saved = structuredClone(g.story.checkpoint());
        const point = saved.scenes[name];
        const scene = scenes.get(point.part + '/' + point.visit)!;
        const bindings = catalog[point.part][point.visit];
        expect(point).toMatchObject({ revision: 3, version: 1 });
        expect(canRestore(scene, bindings, point)).toBe(true);
        point.revision = 2;
        expect(canRestore(scene, bindings, point)).toBe(false);
        const fresh = play();
        expect(fresh.story.reload(saved)).toBe(false);
        expect(fresh.story.current).toBe('');
        const run = runner(scene, bindings, new GameClock(), {
            camera() {}, animation() {}, input() {}, caption() {}, sound() {}
        });
        expect(run.start(point)).toBe(true);
        expect(run.beat).toBe(first);
        expect(run.held).toBeNull();
        expect(run.checkpoint().revision).toBe(3);
        run.destroy();
    });
    it('17 picks Gale’s first, later and after-bell turns, returning to the saved town beat', () => {
        const g = play();
        g.story.visit('town.walk');
        g.arrive('townMillClear');
        for (const [turn, line] of [['TurnFirst','2.06'], ['TurnLater','2.07'], ['TurnAfterBell','2.08']]) {
            if (turn === 'TurnAfterBell') g.story.update({ bellRang: true });
            g.story.visit('way-in.gale-again');
            expect(g.story.run.beat).toBe(turn);
            g.arrive(turn === 'TurnFirst' ? 'framed' : 'inView');
            g.finish(line);
            g.arrive('againFree');
            g.settle('againLeft');
            g.reenter();
            expect([g.story.current, g.story.run.beat]).toEqual(['town.walk','Jerk']);
        }
    });
    it.each([false, true])('17 picks again during Still and returns after a cut (reload %s)', reload => {
        let g = play();
        g.story.visit('town.walk');
        g.arrive('townMillClear');
        g.story.visit('way-in.gale-again');
        g.arrive('framed');
        g.clock.advance(100);
        expect(g.story.run.checkpoint()).toMatchObject({ list:'first', resume:'Still', heard:[] });
        expect(g.story.run.interrupt('away')).toBe(true);
        g.story.update({ bellRang:true });
        if (reload) g = g.reload();
        g.reenter();
        expect(g.story.run.beat).toBe('TurnAfterBell');
        g.arrive('inView');
        g.finish('2.08');
        g.arrive('againFree');
        g.settle('againLeft');
        g.reenter();
        expect([g.story.current, g.story.run.beat]).toEqual(['town.walk','Jerk']);
    });
    it.each([false, true])('17 reload inside Still reads the bell again (bell %s)', bellRang => {
        const g = play();
        g.story.visit('town.walk');
        g.story.visit('way-in.gale-again');
        g.arrive('framed');
        g.story.update({ bellRang });
        const fresh = g.reload();
        fresh.reenter();
        expect(fresh.story.run.beat).toBe(bellRang ? 'TurnAfterBell' : 'TurnFirst');
        fresh.arrive(bellRang ? 'inView' : 'framed');
        expect(fresh.lines).toEqual([bellRang ? '2.08' : '2.06']);
    });
    it('17 reload after Still finishes resumes Away even if the bell has rung', () => {
        const g = play();
        g.story.visit('town.walk');
        g.story.visit('way-in.gale-again');
        g.arrive('framed');
        g.finish('2.06');
        g.story.update({ bellRang: true });
        const fresh = g.reload();
        fresh.reenter();
        expect(fresh.story.run.beat).toBe('Away');
        expect(fresh.lines).toEqual([]);
        fresh.settle('againLeft');
        expect(fresh.story.current).toBe('town.walk');
    });
    it.each([false, true])('23 Growl tests actual 2.11 completion (finished %s)', finished => {
        let g = play();
        g.meet();
        if (finished) g.finish('2.11');
        else {
            g.skipTail('2.11');
            g = g.reload();
            g.reenter();
        }
        g.story.visit('roost.arrive');
        g.growl();
        expect(g.story.run.beat).toBe(finished ? 'SnoringMet' : 'Snoring');
        expect(g.lines.at(-1)).toBe(finished ? '4.03-b' : '4.03');
        const fresh = g.reload();
        fresh.reenter();
        expect(fresh.story.run.beat).toBe(finished ? 'SnoringMet' : 'Snoring');
        expect(fresh.lines).toEqual([finished ? '4.03-b' : '4.03']);
    });
    it.each([false, true])('23 reload resumes Ten without repeating a finished line (arrived %s)', arrived => {
        const g = play();
        g.story.visit('roost.arrive');
        g.growl();
        g.finish('4.03');
        if (arrived) g.arrive('arriveTenSeen');
        const saved = g.story.run.checkpoint();
        expect(saved.resume).toBe('Ten');
        const fresh = g.reload();
        fresh.reenter();
        expect(fresh.story.run.beat).toBe('Ten');
        expect(fresh.lines).toEqual(['4.04-n']);
        expect(fresh.lines.some(id => saved.heard.includes(id))).toBe(false);
        expect(saved.list).toBeUndefined();
        fresh.finish('4.04-n');
        fresh.arrive('arriveBoardSeen');
        const board = fresh.reload();
        board.reenter();
        expect(board.story.run.beat).toBe('Board');
        expect(board.lines).toEqual(['4.04']);
    });
    it('23 leaving after 4.03 ends returns directly to Ten', () => {
        const g = play();
        g.story.visit('roost.arrive');
        g.growl();
        g.finish('4.03');
        expect(g.story.run.interrupt('away')).toBe(true);
        g.reenter();
        expect(g.story.run.beat).toBe('Ten');
        expect(g.lines).toEqual(['4.02', '4.03', '4.04-n']);
    });
    it('23 Skip in the tail of 4.03 saves Ten without keeping Growl or crediting the line', () => {
        const g = play();
        g.story.visit('roost.arrive');
        g.growl();
        g.skipTail('4.03');
        expect(g.story.run.checkpoint().list).toBeUndefined();
        const fresh = g.reload();
        fresh.reenter();
        expect(fresh.story.run.beat).toBe('Ten');
        expect(fresh.lines).toEqual(['4.04-n']);
        expect(fresh.story.run.checkpoint().heard).not.toContain('4.03');
    });
    it('23 ignores a stale Growl list already written at Ten by round 1', () => {
        const g = play();
        g.story.visit('roost.arrive');
        g.growl();
        g.finish('4.03');
        const saved = structuredClone(g.story.checkpoint());
        saved.scenes['roost.arrive'].list = 'next:Growl';
        const fresh = play(saved);
        fresh.reenter();
        expect(fresh.story.run.beat).toBe('Ten');
        expect(fresh.lines).toEqual(['4.04-n']);
        expect(fresh.story.run.checkpoint().list).toBeUndefined();
    });
    it('23 Board with Mara already met saves Turn until the actor arrives', () => {
        const g = play();
        g.story.update({ metMara:true });
        g.board();
        expect(g.story.run.checkpoint()).toMatchObject({ list:'next:Board', resume:'Turn' });
        g.arrive('arriveAfterMara');
        expect(g.story.run.beat).toBe('Turn');
    });
    it.each([false, true])('23 Windmill → goToMara → 22 → saved Board list picks Turn (reload %s)', reload => {
        let g = play();
        g.story.update({ rafiWithHim:true });
        g.board();
        expect(g.story.run.beat).toBe('Windmill');
        expect(g.story.run.signal(g.story.run.event, 'actor.arrived', 'arriveAfterMara')).toBe(false);
        expect(g.story.act('stale', 'goToMara')).toBe(false);
        expect(g.story.act(g.story.run.event, 'goToMara')).toBe(true);
        expect(g.story.checkpoint().facts.rafiWithHim).toBe(false);
        expect(g.story.checkpoint().scenes['roost.arrive']).toMatchObject({ list:'next:Board', resume:'Windmill' });
        if (reload) { g = g.reload(); g.reenter(); }
        g.detour();
        expect(g.story.current).toBe('roost.arrive');
        g.reenter();
        expect(g.story.run.beat).toBe('Turn');
        expect(g.lines).not.toContain('4.01');
    });
    it('22 without a roost save, after meeting and leaving Rafi, goes straight to 23 and SnoringMet', () => {
        const g = play();
        g.meet();
        g.finish('2.11');
        g.story.visit('town.mara');
        g.detour();
        expect(g.story.current).toBe('roost.arrive');
        g.growl();
        expect(g.story.run.beat).toBe('SnoringMet');
        expect(g.lines).not.toContain('4.01');
    });
    it('22 without Rafi or a roost save opens 24', () => {
        const g = play();
        g.story.visit('town.detour');
        g.detour();
        expect(g.story.current).toBe('roost.alone');
        g.arrive('aloneSeen');
        expect(g.lines.at(-1)).toBe('4.01');
    });
    it.each([true, false])('18 at the scaffold chooses 21 only with Rafi beside him (%s)', rafiWithHim => {
        const g = play();
        g.story.visit('town.walk');
        g.arrive('townMillClear');
        g.story.run.signal(g.story.run.event, 'sound.ended', 'townJerkEnded');
        g.arrive('townTasselUp');
        g.finish('3.01');
        g.arrive('townRafiLooks');
        g.finish('3.02');
        g.arrive('townOnward');
        g.story.update({ metRafi:true, rafiWithHim });
        g.settle('townAtScaffold');
        expect(g.story.current).toBe(rafiWithHim ? 'town.mara' : 'town.detour');
        expect(g.story.run.beat).toBe('Kick');
    });
});
