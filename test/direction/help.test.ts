import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { parse } from 'yaml';
import { describe, expect, it, vi } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { helpSystem, ladder, timings, type Activity, type Cue } from '../../src/direction/help.ts';
import type { Way } from '../../src/direction/way-on.ts';
import { greeting, hornBindings, hornVisit } from '../../src/direction/greeting.ts';
import { helpLines } from '../../src/direction/sheet.ts';
import { runner } from '../../src/direction/runner.ts';
import excerpt from '../../src/direction/horn.json';
import schema from './beat-sheet.schema.json';

const cord: Way = { space:'deck', who:'horn', place:[.74,0,1.43], lookAt:[.504,1.23,1.16] };

function attempt(independent = false) {
    const clock = new GameClock();
    const cues: (Cue & { at: number })[] = [];
    const stop = vi.fn();
    const help = helpSystem(clock, ['1.42','4.T01','roost.plus0'], cue => cues.push({ ...cue, at: clock.now }), stop);
    help.ask(independent);
    function step(ms: number, activity: Activity = {}) {
        clock.advance(ms);
        help.update(activity);
    }
    return { clock, help, step, cues, stop };
}

describe('one help ladder, on the game clock', () => {
    it('matches the slice and reads only the leading list, including dots and hyphens', () => {
        const { tassel } = parse(readFileSync('docs/slice/contract.yaml', 'utf8'));
        expect(tassel.timings).toMatchObject(timings);
        expect(tassel.ladder.map((r: {id:string}) => r.id)).toEqual(ladder);
        expect(new Ajv().compile(schema)(excerpt)).toBe(true);
        expect(helpLines(hornVisit())).toEqual(['1.42']);
        const scene = greeting();
        expect(helpLines(scene)).toEqual([]);
        const line = scene.lines['1.01'];
        const lines = { '4.T01':line, '1.21-n':line, 'roost.plus0':line };
        expect(helpLines({ exit:{ help:'Help lines, in order: 4.T01, 1.21-n, roost.plus0. Prose.' }, lines }))
            .toEqual(Object.keys(lines));
        expect(() => helpLines({ exit:{ help:'Help lines, in order: missing.' }, lines })).toThrow();
    });
    it('cues at 8 seconds, keeps 30 seconds between lines across asks and cancels on act', () => {
        const { clock, step, cues, help } = attempt();
        step(7999);
        clock.pause();
        step(50000);
        expect(cues).toHaveLength(0);
        clock.resume();
        step(1);
        expect(cues).toEqual([{ at:8000, cause:'idle', level:'world', line:'1.42' }]);
        step(29999);
        expect(cues.filter(c => c.line)).toHaveLength(1);
        step(1);
        expect(cues.at(-1)).toMatchObject({ at:38000, level:'attention', line:'4.T01' });
        help.ask();
        step(29999);
        expect(cues.filter(c => c.line)).toHaveLength(2);
        step(1);
        expect(cues.at(-1)?.at).toBe(68000);
        help.ask();
        step(7999);
        help.act();
        step(120000);
        expect(cues.at(-1)?.at).toBe(68000);
    });
    it.each([[false,20000],[true,40000]] as const)('offers silently after no progress, independent %s', (independent, threshold) => {
        const { step, help, cues } = attempt(independent);
        step(5000);
        help.progress();
        step(threshold - 1);
        expect(cues.some(c => c.cause === 'stuck')).toBe(false);
        step(1);
        expect(cues.at(-1)).toMatchObject({ at:5000 + threshold, cause:'stuck', line:null });
    });
    it('counts consecutive mismatches only, then stays quiet for 90 seconds across asks', () => {
        const { help, cues, step } = attempt();
        help.mismatch();
        help.progress();
        help.mismatch();
        expect(cues).toHaveLength(0);
        help.mismatch();
        expect(cues).toEqual([{ at:0, level:'attention', cause:'mismatches', line:null }]);
        expect(help.decline()).toBe(true);
        help.ask();
        step(89999);
        expect(cues).toHaveLength(1);
        step(1);
        expect(cues[1].at).toBe(90000);
    });
    it('advances one rung per request every four seconds, never beyond together', () => {
        const { step, help, cues } = attempt();
        help.aim(cord,null,() => true);
        for (const level of ladder) {
            expect(help.request()).toBe(true);
            expect(cues.at(-1)).toMatchObject({ level, cause:'request' });
            step(3999);
            expect(help.request()).toBe(false);
            step(1);
        }
        expect(help.request()).toBe(false);
        expect(cues.every(c => c.line || c.way === cord)).toBe(true);
        expect(cues.filter(c => c.cause === 'request').map(c => c.line)).toEqual(['1.42','4.T01','roost.plus0',null,null,null]);
    });
    it.each(['jumping','gliding','climbing','carrying','placing','counting','exploring'] as const)
        ('defers a due reminder and offer during %s', state => {
            const { step, help, cues } = attempt();
            step(45000, { [state]: true });
            expect(cues).toHaveLength(0);
            expect(help.request()).toBe(state === 'exploring');
            if (state !== 'exploring') {
                step(1);
                expect(cues[0]).toMatchObject({ level:'world', at:45001 });
            }
        });
    it('continues requested speech while exploring and jumping', () => {
        const { step, help, stop, cues } = attempt();
        step(20000, { exploring:true });
        expect(help.request()).toBe(true);
        stop.mockClear();
        step(30, { exploring:true });
        expect(stop).not.toHaveBeenCalled();
        step(30, { jumping:true, exploring:true });
        expect(stop).not.toHaveBeenCalled();
        step(30);
        expect(cues).toHaveLength(1);
    });
    it('holds a requested line for the shot and cancels a pending line on action', () => {
        const { step, help, cues } = attempt();
        step(7100, { speechReady:false });
        expect(help.wantsLine(1000)).toBe(true);
        expect(help.request()).toBe(true);
        step(900, { speechReady:false });
        expect(cues).toHaveLength(0);
        step(1, { speechReady:true });
        expect(cues).toEqual([{ cause:'request', level:'world', line:'1.42', at:8001 }]);
        step(5000, { speechReady:false });
        expect(help.request()).toBe(true);
        help.act();
        step(9000, { speechReady:true });
        expect(cues).toHaveLength(1);
    });
    it('hides a live visual offer on the same tick as a lost target or quiet activity', () => {
        const { step, help } = attempt();
        step(20000, { targetVisible:true });
        for (const facts of [{ targetVisible:false }, { jumping:true }, { gliding:true }, { climbing:true },
            { carrying:true }, { placing:true }, { counting:true }]) {
            expect(help.offering).toBe(true);
            step(16, facts);
            expect(help.canShowHint).toBe(false);
            expect(help.offering).toBe(false);
            step(16, { targetVisible:true });
        }
    });
    it('reserves the return on the game clock and cannot retake a cancelled offer', () => {
        const { step, help, clock } = attempt();
        const idle = { cameraIdle:true, targetVisible:false };
        step(8000, idle);
        step(12000, idle);
        expect(help.wantsCamera(1200)).toBe(true);
        clock.pause();
        step(30000, idle);
        clock.resume();
        step(6799, idle);
        expect(help.wantsCamera(1200)).toBe(true);
        step(1, idle);
        expect(help.wantsCamera(1200)).toBe(false);
        help.progress();
        step(20000, idle);
        expect(help.wantsCamera(1200)).toBe(true);
        expect(help.decline()).toBe(true);
        expect(help.wantsCamera(1200)).toBe(false);
    });
    it('uses the horn sheet and sends voice and caption without changing the story event or save', () => {
        const clock = new GameClock(), scene = hornVisit();
        const sound = vi.fn(), caption = vi.fn(), help = vi.fn();
        const run = runner(scene, hornBindings, clock, { camera(){}, animation(){}, input(){}, sound, caption, help });
        run.start();
        run.signal(run.event, 'line.ended');
        expect(run.checkpoint().resume).toBe('Go');
        run.signal(run.event, 'actor.arrived', 'wheelAgain');
        const owner = run.event, saved = run.checkpoint();
        clock.advance(8000);
        run.help.update({});
        const e = help.mock.calls[0][0];
        expect(e).toMatchObject({ line:'1.42', level:'world' });
        expect(sound).toHaveBeenLastCalledWith('1.42', e);
        expect(caption).toHaveBeenLastCalledWith('line', e);
        expect(scene.lines[e.line]).toMatchObject({ speaker:'gale', file:'clips/gale/1.42.ogg', caption:'1.42' });
        run.help.update({ jumping:true });
        expect(sound).toHaveBeenLastCalledWith('1.42', e);
        expect(run.signal(e.id, 'line.ended')).toBe(true);
        expect(sound).toHaveBeenLastCalledWith('quiet', expect.anything());
        expect(run.signal(e.id, 'line.ended')).toBe(false);
        expect(run.checkpoint()).toEqual(saved);
        expect(run.event).toBe(owner);
        run.help.aim(cord,null,() => true);
        clock.advance(30000);
        run.help.update({});
        expect(run.help.guidance).toBe(cord);
        expect(help).toHaveBeenLastCalledWith(expect.objectContaining({ level:'attention', line:null, way:cord }));
        expect(run.beat).toBe('Go');
    });
});

it('shows the route even when the child needs attention before the first idle hint', () => {
    const { help, cues } = attempt();
    help.aim(cord, null, () => false);
    help.mismatch();
    expect(help.guidance).toBeNull();
    help.mismatch();
    expect(cues).toMatchObject([{ cause:'mismatches', line:null, way:cord }]);
    expect(help.guidance).toBe(cord);
    expect(help.decline()).toBe(true);
    expect(help.guidance).toBeNull();
});

it('repeats the horn gesture after the one recorded answer without spending the next beat', () => {
    const clock = new GameClock();
    const help = vi.fn();
    const run = runner(hornVisit(), hornBindings, clock, { camera(){}, animation(){}, input(){}, sound(){}, caption(){}, help });
    run.start();
    run.signal(run.event, 'line.ended');
    run.signal(run.event, 'actor.arrived', 'wheelAgain');
    run.help.aim(cord, null, () => true);
    const before = run.checkpoint();
    expect(run.help.request()).toBe(true);
    const first = help.mock.calls[0][0];
    expect(first).toMatchObject({ kind:'help', cause:'request', line:'1.42', way:cord });
    run.signal(first.id, 'line.ended');
    for (const gap of [19650, 5130]) {
        clock.advance(gap);
        help.mockClear();
        expect(run.help.request()).toBe(true);
        expect(help).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
            kind:'help', cause:'request', line:null, way:cord
        }));
        expect(run.help.guidance).toBe(cord);
        expect(run.checkpoint()).toEqual(before);
    }
});

it('does not send or spend a step with no line or destination', () => {
    const clock = new GameClock(), send = vi.fn();
    const help = helpSystem(clock, [], send, () => {});
    help.ask();
    clock.advance(60000);
    help.update({});
    expect(help.available).toBe(false);
    expect(help.request()).toBe(false);
    expect(send).not.toHaveBeenCalled();
    help.aim(cord, null, () => false);
    expect(help.request()).toBe(true);
    expect(send).toHaveBeenCalledWith({ cause:'request', level:'world', line:null, way:cord });
    expect(help.guidance).toBe(cord);
    expect(help.available).toBe(false);
    clock.advance(4000);
    expect(help.available).toBe(true);
    help.act();
    expect(help.guidance).toBeNull();
});

it('can show the way when a line was heard, and cancels on a jump or change of beat', () => {
    const { help, cues, step } = attempt();
    help.aim(cord,null,() => false);
    step(1,{speechReady:false});
    expect(help.request()).toBe(true);
    expect(cues[0]).toMatchObject({ line:null, way:cord });
    step(10,{jumping:true});
    expect(help.guidance).toBeNull();
    help.act();
    help.aim(cord,cord,() => false);
    step(1);
    expect(help.guidance).toBe(cord);
    help.act();
    expect(help.guidance).toBeNull();
});


it('never dispatches an invisible stuck offer at a question with only a disallowed line', () => {
    const clock = new GameClock(), send = vi.fn();
    const help = helpSystem(clock,['1.42'],send,vi.fn());
    help.ask();
    help.aim(null,null,() => false);
    clock.advance(60000);
    help.update({});
    expect(help.offering).toBe(false);
    expect(send).not.toHaveBeenCalled();
});

it('only offers a gesture-only request when Tassel can be seen, and answers immediately', () => {
    const clock = new GameClock(), send = vi.fn();
    let visible = false;
    const help = helpSystem(clock, [], send, () => {}, { busy:() => false, canBeckon:() => visible });
    help.aim(cord,null,() => false);
    expect(help.available).toBe(false);
    expect(help.request()).toBe(false);
    visible = true;
    expect(help.available).toBe(true);
    expect(help.request()).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cause:'request', way:cord }));
    expect(help.guidance).toBe(cord);
});
