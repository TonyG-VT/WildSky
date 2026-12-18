import { expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { loadPlay, observe, play, type ArrivalFrame } from '../../src/direction/play.ts';
import type { StretchSave } from '../../src/direction/stretch.ts';
import type { Entry } from '../../src/direction/runner.ts';

const scenes = loadPlay();

// Capture only what the stage receives. Every test starts at the title or
// uses a real JSON round-trip from a run that started there.
function session(saved?: StretchSave, resume?: StretchSave) {
    const clock = new GameClock(), commands: Entry[] = [];
    let written: StretchSave | undefined;
    const game = play(scenes, clock, {
        camera() {}, animation() {}, input() {}, caption() {},
        sound(_, entry) { commands.push(entry); }
    }, { save(s) { written = JSON.parse(JSON.stringify(s)); }, audible: () => true, resume });
    if (!game.start(saved)) throw Error('Save refused');
    const arrived = () => game.arrived(game.run.event);
    const end = () => game.ended(game.run.event);
    const sound = () => game.ended(game.run.event, 'sound.ended');
    const lines = () => commands.flatMap(e => e.line ?? []);
    function reach(name: string) {
        for (let i = 0; i < 300; i++) {
            const id = game.current + '/' + game.run.beat;
            if (id === name) return;
            const option = game.actions.find(id => game.scene.actions[id].outcome.mode === 'advance');
            const ok = game.run.playing ? end() : game.run.upcoming?.trigger === 'sound.ended' ? sound() :
                game.needsInput && option ? game.act(option) : arrived();
            if (!ok) throw Error('Stopped at ' + id);
        }
        throw Error('Not reached: ' + name);
    }
    return { game, clock, commands, lines, arrived, end, sound, reach, save: () => written };
}

it('the count comes back from Start, including a ring already earned but not yet spoken', () => {
    const a = session();
    a.reach('roost.bell/Ready2');
    const save = a.save()!;
    expect(save.scenes['roost.bell'].resume).toBe('Ready2');
    const b = session(save);
    expect(b.arrived()).toBe(true);
    expect(b.game.run.beat).toBe('Ready2');
    expect(b.game.count).toBe(1);
    expect(b.lines()).toEqual([]);
    expect(b.game.act('pull')).toBe(true);
    expect(b.game.act('pull')).toBe(false);
    expect(b.game.count).toBe(2);
    const old = b.game.run.event;
    const c = session(b.save());
    expect(c.arrived()).toBe(true);
    expect(c.game.run.beat).toBe('Number2');
    expect(c.game.count).toBe(2);
    expect(c.game.ended(old, 'sound.ended')).toBe(false);
    expect(c.lines()).toEqual(['4.06.n2']);
    expect(c.end()).toBe(true);
    expect(c.game.act('pull')).toBe(true);
    expect(c.sound()).toBe(true);
    expect(c.end()).toBe(true);
    expect(c.game.count).toBe(3);
    expect(c.game.act('done')).toBe(true);
    c.reach('roost.ask/Choose');
    expect(c.lines()).toEqual(['4.06.n2', '4.06.n3', '4.10', '4.12']);
});

it('reloading at a later beat through Keep Playing replays nothing already finished', () => {
    const a = session();
    a.reach('town.mara/Send');
    const completed = a.game.run.event;
    expect(a.end()).toBe(true);
    const save = a.save()!;
    expect(save.scenes['town.mara']).toMatchObject({ heard: ['3.03','3.04','3.05'], resume: 'Down' });
    const b = session(undefined, save);
    b.reach('pick.title/Ready');
    expect(b.game.act('newGame')).toBe(true);
    const question = b.game.run.event;
    expect(b.game.run.playing).toBe('ui.new-confirm-n');
    expect(b.game.act('cancel')).toBe(true);
    expect(b.game.run.playing).toBeNull();
    expect(b.game.ended(question)).toBe(false);
    expect(b.save()).toBeUndefined();
    expect(b.game.act('keepPlaying')).toBe(true);
    expect(b.arrived()).toBe(true);
    expect(b.game.current).toBe('town.mara');
    expect(b.game.run.beat).toBe('Down');
    expect(b.game.ended(completed)).toBe(false);
    b.reach('roost.ask/Choose');
    expect(b.lines().filter(id => a.lines().includes(id))).toEqual([]);
    expect(b.lines().slice(0,2)).toEqual(['ui.new-confirm-n', '4.02']);
});

it('every checkpoint on the main route opens on a fresh clock, including committed replies', () => {
    const a = session();
    a.reach('ferry.aboard/Dawn');
    for (let i = 0; i < 300 && !a.game.done; i++) {
        const b = session(a.save());
        expect(b.arrived(), a.game.current + '/' + a.game.run.beat).toBe(true);
        expect(b.game.current).toBe(a.game.current);
        b.game.destroy();
        const option = a.game.actions.find(id => a.game.scene.actions[id].outcome.mode === 'advance');
        expect(a.game.run.playing ? a.end() : a.game.run.upcoming?.trigger === 'sound.ended' ? a.sound() :
            a.game.needsInput && option ? a.game.act(option) : a.arrived()).toBe(true);
    }
    expect(a.game.done).toBe(true);
});

it.each([['thereYet','1.02','1.05','1.38'], ['bed','1.03','1.06','1.39'], ['hungry','1.04','1.07','1.40']])(
    'one selection %s plays one reply, one answer and the matching later callback', (action, reply, answer, callback) => {
        const a = session();
        a.reach('ferry.greeting/Choose');
        expect(a.lines()).toEqual(['1.01']);
        expect(a.game.act(action)).toBe(true);
        expect(a.game.act(action)).toBe(false);
        expect(a.save()!.scenes['ferry.greeting']).toMatchObject({ choice: reply, resume: 'Ask' });
        expect(a.lines()).toEqual(['1.01', reply]);
        a.reach('ferry.greeting/Return');
        expect(a.lines()).toEqual(['1.01', reply, answer]);
        a.reach('ferry.approach/Answer');
        expect(a.lines().at(-1)).toBe(callback);
    }
);

it('keeps the active speaker on early contact and retries the crates after dropping back', () => {
    const a = session();
    for (const [beat, action] of [
        ['ferry.horn/Dock', 'handUpEarly'], ['way-in.climb/Climb', 'dropBack'],
        ['roost.arrive/Growl', 'patOne'], ['roost.bell/Ask', 'patOne']
    ]) {
        a.reach(beat);
        const { event, playing } = a.game.run;
        expect(a.game.act(action)).toBe(true);
        if (action === 'dropBack') {
            expect(a.game.run.held).toBe('away');
            expect(a.arrived()).toBe(true);
            expect(a.game.run.beat).toBe('Crates');
            continue;
        }
        expect(playing).toBeTruthy();
        expect(a.game.run.playing).toBe(playing);
        expect(a.game.run.event).toBe(event);
        expect(a.game.count).toBe(0);
        expect(a.end()).toBe(true);
    }
});

it('preserves Explore through early horn and Street through both side visits', () => {
    const a = session();
    a.reach('ferry.job/Explore');
    expect(a.game.actions).toContain('reachTheHorn');
    expect(a.game.act('reachTheHorn')).toBe(true);
    expect(a.game.run.beat).toBe('Ready1');
    expect(a.game.actions).toContain('pull');
    a.reach('ferry.job/Explore');
    expect(a.lines().slice(-3)).toEqual(['1.10a','1.10b','1.10c']);
    a.reach('town.walk/Street');
    expect(a.game.act('stopByOrin')).toBe(true);
    a.reach('town.walk/Street');
    expect(a.game.act('stopByBea')).toBe(true);
    a.reach('town.walk/Street');
    expect(a.lines().slice(-6)).toEqual(['3.01','3.02','3.07','3.10a','3.10.boy','3.10b']);
});

it('retries an undercount and an overcount, with no credit for extra or repeated presses', () => {
    const a = session();
    a.reach('roost.bell/Ready2');
    expect(a.game.act('doneTooFew')).toBe(true);
    expect(a.game.act('pull')).toBe(false);
    expect(a.lines().at(-1)).toBe('roost.plus0');
    expect(a.end()).toBe(true);
    expect(a.game.count).toBe(0);
    a.reach('roost.bell/Decide');
    expect(a.game.act('pullAgain')).toBe(true);
    expect(a.game.act('pullAgain')).toBe(false);
    expect(a.sound()).toBe(true);
    expect(a.game.count).toBe(4);
    const b = session(a.save());
    expect(b.arrived()).toBe(true);
    expect(b.game.count).toBe(4);
    expect(b.game.act('done')).toBe(false);
    expect(b.game.act('doneTooMany')).toBe(true);
    expect(b.lines()).toEqual(['4.11']);
    expect(b.end()).toBe(true);
    expect(b.game.count).toBe(0);
    expect(b.game.run.beat).toBe('Ready1');
});

it('does not award the cloud callback when the greeting answer was never heard', () => {
    const a = session();
    a.reach('ferry.greeting/Answer');
    const row = a.game.scene.lines['1.05'];
    // Skip in a heard tail, then reload before the actual completion.
    const b = session(a.save());
    b.arrived();
    b.reach('ferry.greeting/Answer');
    const cut = b.game.checkpoint();
    expect(row.last).toBeLessThan(row.end);
    expect(cut.scenes['ferry.greeting'].heard).not.toContain('1.05');
    // The runner saves Return on this specific Skip. The real tail has
    // no time to finish before the new game clock takes over.
    let written: StretchSave | undefined;
    const tail = play(scenes, new GameClock(), {
        camera() {}, animation() {}, input() {}, sound() {}, caption() {}
    }, { position: () => row.last, save: s => { written = s; } });
    expect(tail.start(cut)).toBe(true);
    expect(tail.arrived(tail.run.event) && tail.arrived(tail.run.event)).toBe(true);
    expect(tail.act('interrupt')).toBe(true);
    expect(written!.scenes['ferry.greeting'].resume).toBe('Return');
    const c = session(written);
    c.reach('ferry.horn/Dock');
    expect(c.lines()).not.toContain('1.38');
});

it.each(['finished','skipped'])('never replays a %s terminal answer before the dock appears', action => {
    const a = session();
    a.reach('ferry.approach/Answer');
    expect(action === 'finished' ? a.end() : a.game.act('skipAnswer')).toBe(true);
    const b = session(a.save());
    b.reach('ferry.horn/Dock');
    expect(b.lines()).toEqual(['1.41']);
});

it('waits in silence on reply cards, even through the help ladder', () => {
    const a = session();
    a.reach('ferry.tassel/Choose');
    a.clock.advance(35000);
    a.game.run.help.update({ targetVisible: true });
    expect(a.game.run.beat).toBe('Choose');
    expect(a.lines().at(-1)).toBe('1.15');
    expect(a.game.run.helpLine).toBeUndefined();
});

it('an early jump carries the active warning but needs real landing before the next script', () => {
    const a = session();
    a.reach('way-in.gap/Warn');
    expect(a.game.act('jumpEarly')).toBe(true);
    expect(a.game.jumpingEarly).toBe(true);
    expect(a.arrived()).toBe(false);
    expect(a.end()).toBe(true);
    expect(a.game.run.beat).toBe('Warn');
    expect(a.arrived()).toBe(true);
    expect(a.game.run.beat).toBe('Land');
    expect(a.game.jumpingEarly).toBe(false);
    expect(a.lines().at(-1)).toBe('2.02');
});

it('a missed jump keeps the child on the near side and uses the next recorded catch', () => {
    const a = session();
    a.reach('way-in.gap/Ready');
    for (const id of ['2.05a', '2.05b']) {
        expect(a.game.act('jump')).toBe(true);
        expect(a.game.act('fallShort')).toBe(true);
        expect(a.lines().at(-1)).toBe(id);
        expect(a.arrived()).toBe(false);
        expect(a.end()).toBe(true);
        expect(a.game.run.beat).toBe('Ready');
    }
});

it('Skip cuts only the current voice, leaves replies usable and ignores late voice ends', () => {
    const a = session();
    const skip = () => a.game.actions.find(name => a.game.scene.actions[name].event === 'skip');
    for (const target of ['ferry.greeting/Greet','ferry.tassel/Hello','way-in.rafi/Please','roost.ask/Everybody']) {
        a.reach(target);
        const { event, playing } = a.game.run;
        expect(playing).toBeTruthy();
        expect(a.game.act(skip()!)).toBe(true);
        expect(a.game.run.held).toBeNull();
        expect(skip()).toBeUndefined();
        expect(a.game.ended(event)).toBe(false);
        expect(a.arrived()).toBe(true);
        expect(a.game.run.beat).toBe('Choose');
        expect(a.save()!.scenes[a.game.current].heard).not.toContain(playing);
        expect(skip()).toBeUndefined();
        expect(a.game.actions.some(name => a.game.scene.actions[name].event === 'commit')).toBe(true);
    }
});

it('Skip never replaces a missing line and walking gates still wait for the player', () => {
    const a = session();
    a.reach('way-in.gap/Tell');
    expect(a.game.act('skipTalk')).toBe(true);
    expect(a.game.run.pending).toBeUndefined();
    expect(a.game.run.playing).toBeNull();
    expect(a.game.act('skipTalk')).toBe(false);
    a.reach('way-in.gap/Ready');
    expect(a.game.act('skipNothing')).toBe(false);
    expect(a.game.run.beat).toBe('Ready');
});

it('answers an early rope press only once and leaves the current voice alone', () => {
    const a = session();
    a.reach('roost.bell/Ask');
    const line = a.game.run.playing;
    expect(line).toBeTruthy();
    expect(a.game.act('takeRopeEarly')).toBe(true);
    expect(a.game.actions).not.toContain('takeRopeEarly');
    expect(a.game.act('takeRopeEarly')).toBe(false);
    expect(a.game.run.playing).toBe(line);
    expect(a.end()).toBe(true);
    if (a.game.run.beat === 'Ask') expect(a.arrived()).toBe(true);
    expect(a.game.run.beat).toBe('Hold');
});

// Use a fresh copy of the same question for every card, including optional
// visits. No answer should be a dead button or accept a second press.
for (const scene of scenes.values()) {
    for (const [name, action] of Object.entries(scene.actions)) {
        const { choice } = action.outcome;
        if (action.event !== 'commit' || !choice) continue;
        const { part, visit, revision, variant } = scene;
        const current = part + '.' + visit;
        it(current+' offers and accepts '+name+' once', () => {
            const save = session().game.checkpoint();
            save.current = current;
            save.scenes[current] = { part, visit, revision, variant, version:scene.saveVersion, epoch:1,
                resume:action.at[0], heard:[], choice:null };
            const a = session(save);
            expect(a.arrived()).toBe(true);
            a.reach(current + '/' + action.at[0]);
            expect(a.game.actions).toContain(name);
            const before = a.game.run.event;
            expect(a.game.act(name)).toBe(true);
            expect(a.game.run.event).not.toBe(before);
            expect(a.game.run.choice).toBe(choice);
            expect(a.game.act(name)).toBe(false);
            expect(a.save()?.scenes[current].choice).toBe(choice);
        });
    }
}

function bowCall(where = 'ferry.job/Explore') {
    const trip = session();
    trip.reach(where);
    trip.clock.advance(8000);
    trip.game.run.help.update({ speechReady:true });
    const call = trip.commands.at(-1)!;
    expect(call).toMatchObject({ kind:'help', line:'1.11' });
    return { ...trip, call };
}

function deckFrame(tag: string, x: number, z = 0): ArrivalFrame {
    return { tag, at:[x,0,z], busy:false, age:10, ready:false, reached:true, input:true,
        w:{ yaw:90, moving:true, steering:true, skip:true, jump:false, mode:'walk', frame:{ child:{ jumping:false } } } };
}

it('remembers reaching the front mid-sentence even if the player keeps running', () => {
    const { game, call, clock } = bowCall();
    observe(game, deckFrame('job.Explore', 5));
    expect(game.run.helpLine).toBe('1.11');
    clock.advance(4560);
    expect(game.ended(call.id)).toBe(true);
    observe(game, deckFrame('job.Explore', 2));
    expect(game.current).toBe('ferry.gust');
});

it('keeps a deliberate horn press through Gale’s line while still within reach', () => {
    const { game, call, clock } = bowCall();
    const atHorn = deckFrame('job.Explore', .5, 1.16);
    observe(game, atHorn);
    expect(game.act('reachTheHorn')).toBe(true);
    expect(game.run.helpLine).toBe('1.11');
    clock.advance(4560);
    expect(game.ended(call.id)).toBe(true);
    observe(game, atHorn);
    expect(game.current).toBe('ferry.early-horn');
});

it.each(['ferry.job/Explore', 'ferry.islands/Walk'])('keeps Gale speaking through a jump, looking, deck presses and a menu pause in %s', where => {
    const { game, clock, call, commands } = bowCall(where);
    const { run } = game;
    // Space, half a second into the take. The stage reports both flags.
    clock.advance(500);
    run.help.update({ jumping:true, exploring:true, speechReady:false });
    expect(commands.at(-1)).toBe(call);
    clock.advance(500);
    run.help.update({ exploring:true, cameraIdle:false, speechReady:false });
    expect(game.act('nothingThere')).toBe(true);
    if (where === 'ferry.job/Explore') expect(game.act('tryTheRail')).toBe(true);
    clock.pause();
    clock.advance(30000);
    run.help.update({ exploring:true });
    clock.resume();
    clock.advance(3559);
    expect(clock.now - call.ms).toBe(4559);
    expect(commands.at(-1)).toBe(call);
    clock.advance(1);
    expect(game.ended(call.id)).toBe(true);
    expect(commands.at(-1)).toMatchObject({ kind:'help.end', ms:call.ms + 4560 });
    expect(commands.filter(c => c.line === '1.11')).toEqual([call]);
});

it('offers K only during the reminder and skips just that take, leaving the bow for the player', () => {
    const { game, call } = bowCall();
    const event = game.run.event;
    const skip = () => game.actions.find(id => game.scene.actions[id].event === 'skip');
    expect(game.scene.actions[skip()!]?.devices?.keyboard).toBe('K');
    expect(game.act(skip()!)).toBe(true);
    expect(skip()).toBeUndefined();
    expect(game.ended(call.id)).toBe(false);
    expect(game.run).toMatchObject({ event, beat:'Explore', held:null, playing:null });
});

it.each(['ferry.job/Explore','ferry.islands/Walk'])('calls a moving player at %s after 8 s, 20 s after the end and then every 30 s', where => {
    const { game, clock, commands, reach } = session();
    reach(where);
    const tick = (ms: number) => {
        clock.advance(ms);
        game.run.help.update({ exploring:true, jumping:true, cameraIdle:false, speechReady:false });
    };
    const calls = () => commands.filter(c => c.line === '1.11');
    for (let i = 0; i < 9; i++) {
        tick((!i ? 8000 : i === 1 ? 20000 : 30000 - 4560) - 1);
        expect(calls()).toHaveLength(i);
        tick(1);
        expect(calls()).toHaveLength(i + 1);
        const call = calls()[i];
        if (!i) {
            // An end event may arrive late. Do not guess it from a duration.
            tick(35000);
            expect(calls()).toHaveLength(1);
        } else if (i === 1) {
            clock.pause();
            tick(90000);
            clock.resume();
        }
        tick(4560);
        expect(commands.at(-1)).toBe(call);
        expect(game.ended(call.id)).toBe(true);
    }
});

it.each([
    ['ferry.job/Explore', 4.48, 1.8, 'ferry.gust/Sight'],
    ['ferry.islands/Walk', 4.48, -1.8, 'ferry.islands/Rail'],
    ['ferry.tassel/Up', -3.45, 0, 'ferry.loom/Gather'],
    ['ferry.horn/Go', .504, 1.16, 'ferry.horn/Ready']
] as const)('accepts a running jump on %s without waiting for feet or the view to settle', (where, x, z, next) => {
    const { game, reach } = session();
    reach(where);
    const frame = deckFrame(where.split('.')[1].replace('/', '.'), x, z);
    frame.at[1] = x < 0 ? 2.6 : .65;
    frame.busy = frame.w.jump = frame.w.frame.child.jumping = true;
    observe(game, frame);
    expect(game.current + '/' + game.run.beat).toBe(next);
});

it('can hear where to find the horn while steering with an unready view', () => {
    const { game, reach, clock } = session();
    reach('ferry.horn/Go');
    clock.advance(8000);
    game.run.help.update({ cameraIdle:false, speechReady:false });
    expect(game.run.helpLine).toBe('1.42');
});

it('returns through backAndSettled with steering held on an unready view', () => {
    const { reach, game } = session();
    reach('ferry.job/Turn');
    const { game:back } = session(game.checkpoint());
    expect(back.run.returning?.wait).toBe('backAndSettled');
    observe(back, deckFrame('job.Turn', -3.5));
    expect(back.run.beat).toBe('Turn');
    observe(back, deckFrame('job.Turn', -3.5));
    expect(back.run.beat).toBe('Tell');
});

it.each([false,true])('leaves the optional horn without pulling it and keeps a running pass at the bow (reload %s)', reload => {
    const fresh = session();
    fresh.reach('ferry.job/Explore');
    expect(fresh.game.act('reachTheHorn')).toBe(true);
    const { game, arrived, lines } = reload ? session(fresh.save()) : fresh;
    if (reload) expect(arrived()).toBe(true);
    observe(game, deckFrame('early-horn.Ready1', .52, 1.1));
    expect(game.actions).toContain('pull');
    observe(game, deckFrame('early-horn.Ready1', 4.56));
    expect(game.current).toBe('ferry.job');
    expect(arrived()).toBe(true);
    expect(game.run.beat).toBe('Explore');
    observe(game, deckFrame('job.Explore', 4));
    expect(game.current).toBe('ferry.gust');
    expect(lines()).not.toContain('1.10a');
});

it('answers Ask Tassel at the horn even after the idle hint and a jump, without talking over itself', () => {
    const { game, reach, clock, commands } = session();
    reach('ferry.horn/Ready');
    const { help } = game.run;
    help.aim({ space:'deck', who:'horn', place:[.74,0,1.43], lookAt:[.504,1.23,1.16] }, null, () => true);
    clock.advance(8000);
    help.update({ speechReady:false });
    expect(game.ended(commands.at(-1)!.id)).toBe(true);
    clock.advance(12500);
    help.update({ speechReady:false, cameraIdle:false });
    expect(help.available).toBe(true);
    expect(help.request()).toBe(true);
    const answer = commands.at(-1)!;
    expect(answer).toMatchObject({ ms:clock.now, line:'1.42', cause:'request' });
    help.update({ jumping:true });
    clock.advance(4100);
    help.update({ speechReady:false });
    expect(help.available).toBe(false);
    expect(help.request()).toBe(false);
    expect(commands.at(-1)).toBe(answer);
    expect(game.ended(answer.id)).toBe(true);
});

it.each(['ferry.job/Explore','ferry.islands/Walk'])('Gale answers a deliberate press on %s but cannot interrupt a voice', where => {
    const { game, reach, commands, clock } = session();
    reach('ferry.job/Tell');
    expect(game.run.help.askAgain()).toBe(false);
    reach(where);
    for (let i=0; i<2; i++) {
        game.run.help.update({ jumping:true, exploring:true, speechReady:false });
        expect(game.run.help.askAgain()).toBe(true);
        const call = commands.at(-1)!;
        expect(call).toMatchObject({ cause:'request', line:'1.11', ms:clock.now });
        clock.advance(400);
        expect(game.run.help.askAgain()).toBe(false);
        expect(commands.at(-1)).toBe(call);
        clock.advance(4160);
        expect(game.ended(call.id)).toBe(true);
    }
    observe(game, deckFrame(game.scene.visit+'.'+game.run.beat, 5));
    expect(game.run.help.askAgain()).toBe(false);
});

it.each([
    ['ferry.aboard/Stand','firstStep','Step'],
    ['ferry.horn/Ready','pull','Pull']
])('keeps the first press during a spoken hint at %s without cutting the answer', (where, name, next) => {
    const { game, reach, commands, clock } = session();
    reach(where);
    clock.advance(8000);
    game.run.help.update({});
    const call = commands.at(-1)!;
    expect(call.kind).toBe('help');
    expect(game.act(name)).toBe(true);
    expect(commands.at(-1)).toBe(call);
    clock.advance(game.scene.lines[call.line!].duration * 1000);
    expect(game.ended(call.id)).toBe(true);
    observe(game, deckFrame(game.scene.visit+'.'+game.run.beat, .5, 1.16));
    expect(game.run.beat).toBe(next);
});
