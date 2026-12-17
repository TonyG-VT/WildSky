import { expect, it, vi } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { speech } from '../../src/direction/audio.ts';
import { catalog, greeting } from '../../src/direction/greeting.ts';
import { runner, type Checkpoint, type Runner, type Stage } from '../../src/direction/runner.ts';
import { bind } from '../../src/direction/sheet.ts';

const scene = greeting(), bindings = catalog.ferry.greeting;
const stage: Stage = { camera(){}, animation(){}, sound(){}, caption(){}, input(){} };
const reload = (saved: Checkpoint) => {
    const run = runner(scene, bindings, new GameClock(), stage);
    run.start(saved);
    return run;
};
function play(audible = true, ready: (wait:string) => boolean = () => true) {
    const clock = new GameClock();
    const voices = new Map(Object.entries(scene.lines).map(([id, l]) =>
        [id, { duration:l.duration, words:[], play:vi.fn(), stop:vi.fn() }] as const));
    const saves: Checkpoint[] = [];
    let run: Runner;
    const audio = speech(clock, scene, voices, (id, type) => run.signal(id, type));
    run = runner(scene, bindings, clock, { ...stage, ready, sound:(_, entry) => audio.play(entry) },
        { position:audio.position, audible:() => audible, save:value => saves.push(value) });
    run.start();
    run.signal(run.event, 'actor.arrived', 'framed');
    return { clock, run, voices, saves, audio };
}

it('fails closed on missing, stale, competing or unbound recovery gates and invalid early saves', () => {
    const changes: ((copy: typeof scene) => void)[] = [
        copy => { copy.beats[0].reentry = undefined; },
        copy => { copy.beats[0].reentry!.wait = 'control'; },
        copy => { copy.beats[0].nextWithChoice = 'Greet'; },
        copy => { copy.beats[0].resumeFromNextOn = 'line.ended'; },
        copy => { copy.beats[2].resumeFromNextOn = 'line.ended'; },
        copy => { copy.actions.skipAnswerTail.at = ['Choose']; },
        copy => { copy.actions.reload.outcome.routes!.Ask = 'Ask'; },
        copy => { copy.actions.other = copy.actions.reload; }
    ];
    for (const change of changes) {
        const copy = structuredClone(scene);
        change(copy);
        expect(() => bind(copy, bindings)).toThrow();
    }
});

it('saves the successor before a late offer or framing, and restores a committed choice through Meet only', () => {
    const delayed = play(true, wait => wait !== 'offer');
    delayed.clock.advance(2700);
    expect(delayed.run.beat).toBe('Greet');
    expect(delayed.saves.at(-1)).toMatchObject({ resume:'Choose', heard:['1.01'] });
    delayed.run.interrupt('away');
    const restored = reload(delayed.saves.at(-1)!);
    expect(restored.signal(restored.event, 'line.ended', 'offer')).toBe(false);
    expect(restored.signal(restored.event, 'player.acted', 'helmReturn')).toBe(true);
    expect(restored.beat).toBe('Choose');

    let allow = true;
    const { run, clock, saves } = play(true, () => allow);
    function commit() { return run.signal(run.event, 'player.acted', '1.03'); }
    clock.advance(2700);
    allow = false;
    expect(commit()).toBe(true);
    expect(run.beat).toBe('Choose');
    expect(saves.at(-1)).toMatchObject({ resume:'Ask', choice:'1.03' });
    expect(commit()).toBe(false);
    run.interrupt('skip');
    const next = reload(saves.at(-1)!);
    expect(next.signal(next.event, 'player.acted', 'control')).toBe(false);
    expect(next.signal(next.event, 'player.acted', 'helmReturn')).toBe(true);
    expect(next.beat).toBe('Meet');
    expect(next.signal(next.event, 'player.acted', 'committedView')).toBe(false);
    expect(next.signal(next.event, 'actor.arrived', 'framed')).toBe(false);
    expect(next.signal(next.event, 'actor.arrived', 'committedView')).toBe(true);
    expect(next.events().at(-1)).toMatchObject({ beat:'Ask', line:'1.03' });
});

it.each(['1.01','1.02'])('keeps the heard tail of %s, latches an early back and waits for live completion', id => {
    const { run, clock, voices, audio } = play();
    if (id === '1.02') {
        clock.advance(2700);
        run.signal(run.event, 'player.acted', id);
    }
    const from = audio.position();
    expect(from).toBeCloseTo(id === '1.02' ? .0933125 : .035, 7);
    clock.advance((scene.lines[id].last - from) * 1000 + 1);
    expect(run.interrupt('skip')).toBe(true);
    expect(voices.get(id)?.stop).not.toHaveBeenCalled();
    expect(run.back()).toBe(true);
    expect(run.signal(run.event, 'player.acted', 'helmReturn')).toBe(false);
    clock.advance(500);
    expect(run.held).toBe('skip');
    expect(run.signal(run.event, 'player.acted', 'helmReturn')).toBe(true);
    expect(run.beat).toBe(id === '1.01' ? 'Choose' : 'React');
    expect(voices.get(id)?.play).toHaveBeenCalledOnce();
});

function answer(reply: string, audible = true) {
    const game = play(audible);
    const { run, clock } = game;
    clock.advance(2700);
    run.signal(run.event, 'player.acted', reply);
    clock.advance(2200);
    expect(run.checkpoint().resume).toBe('React');
    run.signal(run.event, 'actor.arrived', 'landed');
    return game;
}

it.each(Object.entries(scene.pairs))('saves Return immediately on Skip inside %s’s answer %s and consumes just the fresh gate', (reply, id) => {
    const { run, clock, voices, saves, audio } = answer(reply);
    const line = scene.lines[id];
    const offset = id === '1.06' ? .04166666666667 : Math.max(0, line.start - .045);
    expect(audio.position()).toBeCloseTo(offset, 7);
    clock.advance((line.last - offset) * 1000 + 1);
    expect(audio.position()).toBeLessThan(line.end);
    const live = run.event;
    expect(run.interrupt('skip')).toBe(true);
    expect(run.interrupt('away')).toBe(false);
    expect(run.interrupt('skip')).toBe(false);
    expect(run.back()).toBe(false);
    expect(voices.get(id)?.stop).not.toHaveBeenCalled();
    expect(saves.at(-1)).toMatchObject({ resume:'Return', choice:reply, heard:['1.01', reply] });
    const fresh = reload(saves.at(-1)!);
    const armed = fresh.event;
    expect(fresh.signal(live, 'line.ended')).toBe(false);
    expect(fresh.signal(armed, 'line.ended', 'answerEnded')).toBe(false);
    expect(fresh.signal(armed, 'player.acted', 'helmReturn')).toBe(false);
    expect(fresh.signal(armed, 'player.acted', 'snapshotLoaded')).toBe(true);
    expect(fresh.signal(armed, 'player.acted', 'snapshotLoaded')).toBe(false);
    expect(fresh.events().filter(e => e.kind === 'beat.enter')).toMatchObject([{ beat:'Return', line:null }]);
    // The other possible continuation, without a reload.
    clock.advance(1000);
    expect(run.signal(live, 'line.ended')).toBe(false);
    expect(saves.filter(s => s.resume === 'Return').map(s => s.heard)).toEqual([
        ['1.01', reply], ['1.01', reply, id]
    ]);
    expect(fresh.checkpoint().heard).not.toContain(id);
    expect(run.events().filter(e => e.kind === 'beat.enter' && e.beat === 'Return')).toHaveLength(1);
    expect(voices.get(id)?.play).toHaveBeenCalledOnce();
});

it('cuts early Skip and late departure without memory and never credits a muted tail', () => {
    for (const reason of ['skip','away'] as const) {
        const { run, clock } = answer('1.02');
        clock.advance(reason === 'skip' ? 2814 : 2816);
        run.interrupt(reason);
        expect(run.checkpoint()).toMatchObject({ resume:'Answer', heard:['1.01','1.02'] });
        if (reason === 'skip') run.back();
        run.signal(run.event, 'player.acted', 'helmReturn');
        expect(run.beat).toBe('React');
    }
    const { run, clock } = answer('1.02', false);
    clock.advance(2816);
    run.interrupt('skip');
    expect(run.checkpoint()).toMatchObject({ resume:'Return', heard:[] });
});
