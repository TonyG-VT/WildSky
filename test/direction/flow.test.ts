import { readFileSync } from 'node:fs';
import { catalog } from '../../src/direction/bindings.ts';
import { runner } from '../../src/direction/runner.ts';
import { expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { loadPlay, play, observe, type ArrivalFrame } from '../../src/direction/play.ts';
import type { Point3 } from '../../src/core/child-pose.ts';
import type { StretchSave } from '../../src/direction/stretch.ts';
import { atHelm, STRETCH_ZONES as places, type Zone } from '../../src/game/stretch-walk.ts';

const scenes = loadPlay();
function trip(saved?: StretchSave) {
    const lines: string[] = [], clock = new GameClock();
    const g = play(scenes, clock, { camera() {}, animation() {}, input() {}, caption() {},
        sound(_, e) { if (e.line) lines.push(e.line); }
    }, { audible: () => true });
    expect(g.start(saved)).toBe(true);
    if (saved) expect(g.arrived(g.run.event)).toBe(true);
    const tag = () => g.scene.visit+'.'+g.run.beat;
    const end = () => g.ended(g.run.event);
    function reach(goal: string) {
        for (let i=0; i<240; i++) {
            if (tag() === goal) return;
            const action = g.actions.find(k => g.scene.actions[k].outcome.mode === 'advance');
            const here = tag();
            const ok = g.run.playing ? end() : g.run.upcoming?.trigger === 'sound.ended' ?
                g.ended(g.run.event,'sound.ended') : g.needsInput && action ? g.act(action) : g.arrived(g.run.event);
            if (!ok) throw Error('Blocked at '+here+' en route to '+goal);
        }
        throw Error('Did not reach '+goal);
    }
    function frame(target: Zone | Point3, busy = false, queued = false) {
        const at = typeof target === 'string' ? places[target].centre : target;
        observe(g,{ tag:tag(),at,busy,ready:true,reached:true,age:1,input:true,
            w:{yaw:0, moving:true, frame:{child:{jumping:false}}} } as ArrivalFrame,queued);
    }
    return { g, tag, lines, reach, frame, end, clock };
}

it.each([
    ['job.Tell','job.Explore','bow'], ['tassel.Call','tassel.Up','helm'],
    ['name.Read','islands.Walk','bow'], ['horn.Dock','horn.Go','horn'],
    ['gap.Tell','gap.Tell','gap'], ['mara.Tell','mara.Down','roost']
] as const)('remembers %s arrivals after the player leaves, through the bell', (talk, gate, zone) => {
    const { g, tag, reach, frame, end } = trip();
    reach(talk);
    expect(g.run.playing).toBeTruthy();
    frame(zone, false, true);
    frame(zone === 'gap' ? [24,0,13] : [1,0,10]);
    expect(end()).toBe(true);
    if (tag() !== gate) reach(gate);
    frame(zone === 'gap' ? [24,0,13] : [1,0,10]);
    expect(tag()).not.toBe(gate);
    reach('bell.Rest');
});

it.each(['Tell','Warn','Roots','Go','Ready','Leap'] as const)('a landing during %s retires gap instructions', beat => {
    const { reach, frame, tag, lines } = trip();
    reach('gap.'+beat);
    const n = lines.length;
    frame([18.6,1.1,13], true);
    expect(tag()).toBe('gap.'+beat);
    frame([18.6,0,13]);
    expect(tag()).toBe('gap.Land');
    frame('foot');
    for (let i=0;i<4;i++) frame([16,0,13]);
    expect(tag()).toBe('climb.Slide');
    frame('foot');
    expect(tag()).toBe('rafi.Run');
    reach('bell.Rest');
    expect(lines.slice(n)).not.toContain('2.02');
    expect(lines.slice(n)).not.toContain('2.04');
});

it.each(['mill','scaffold'] as const)('answers at the %s during the dock line and after meeting Rafi', zone => {
    for (const [start,meeting] of [['gap.Tell','detour.Kick'],['walk.Tell','mara.Kick'],['walk.Street','mara.Kick']]) {
        const { g, tag, reach, frame } = trip();
        reach(start);
        const stale = g.run.event;
        frame(zone);
        expect(tag()).toBe(meeting);
        expect(g.ended(stale)).toBe(false);
        reach('bell.Rest');
    }
});

it('does not take the horn on a walk to the bow or suspend a reply when the player walks away', () => {
    const { g, tag, reach, frame } = trip();
    reach('job.Explore');
    frame('horn');
    expect(tag()).toBe('job.Explore');
    frame([5.45,0,1.84]);
    expect(tag()).toBe('gust.Sight');
    reach('tassel.Up');
    frame([-3.11,0,.39]);
    expect(tag()).toBe('loom.Gather');
    reach('rafi.Please');
    frame([12,0,13]);
    expect(g.run.held).toBeNull();
    reach('rafi.Choose');
    frame([-10,0,9]);
    expect(g.act('help')).toBe(true);
    reach('bell.Rest');
});

it('leaves the board with Rafi, meets Mara together and returns to the count without another introduction', () => {
    const a = trip();
    a.reach('walk.Street');
    a.frame('door');
    a.reach('arrive.Windmill');
    const b = trip(a.g.checkpoint());
    b.frame('door');
    b.frame('door');
    expect(b.tag()).toBe('walk.Street');
    b.frame('mill');
    expect(b.tag()).toBe('mara.Kick');
    b.reach('mara.Down');
    b.frame('roost');
    b.reach('bell.Rest');
    expect(b.lines).toContain('3.03');
    expect(b.lines).not.toContain('3.06');
    expect(b.lines).not.toContain('4.04');
    expect(b.lines).toContain('4.07');
});

it('Skip and walking away cannot suspend Rafi or stop the next question after reload', () => {
    const a = trip();
    a.reach('rafi.Upset');
    expect(a.g.act('walkAway')).toBe(true);
    expect(a.g.run.held).toBeNull();
    expect(a.g.act('skipTalk')).toBe(true);
    const b = trip(a.g.checkpoint());
    b.reach('rafi.Choose');
    expect(b.g.act('howMany')).toBe(true);
    b.reach('bell.Rest');
    expect(b.lines).toContain('4.07');
});

it.each(['end','skip'])('keeps the gap warning at the edge even after %s and reload', method => {
    const a = trip();
    a.reach('gap.Tell');
    if (method === 'skip') a.g.act('skipTalk');
    else a.end();
    const b = trip(a.g.checkpoint());
    b.frame([27,1,13]);
    expect(b.tag()).toBe('gap.Tell');
    expect(b.lines).toEqual([]);
    b.frame('gap');
    expect(b.tag()).toBe('gap.Warn');
    const warning = b.g.run.event;
    b.frame([20,-.45,13],true);
    expect(b.g.act('fallWhileTheyTalk')).toBe(true);
    expect(b.g.run.event).toBe(warning);
    b.reach('gap.Ready');
    expect(b.lines).toEqual(['2.02','2.03','2.04']);
});

it('three counting pulls do not tell Gale the big bell rang', () => {
    const a = trip();
    a.reach('bell.Rest');
    expect(a.g.checkpoint().facts.bellRang).toBe(false);
    expect(a.g.dock()).toBe(true);
    expect(a.tag()).toBe('gale-again.TurnFirst');
    const saved = a.g.checkpoint();
    saved.facts.bellRang = true;
    const b = trip(saved);
    expect(b.tag()).toBe('gale-again.TurnAfterBell');
    b.reach('gale-again.Toot');
    expect(b.lines).toEqual(['2.08']);
});

it('offers one live destination when idle, walking away, skipping or resuming and clears on arrival', () => {
    const sample = (x: number, moving = false) => ({ at:[x,0,0], busy:false, w:{moving} } as ArrivalFrame);
    for (const why of ['idle','away','skip','reload']) {
        const a = trip();
        a.reach('job.Tell');
        if (why === 'skip') expect(a.g.act('skipTalk')).toBe(true);
        a.reach('job.Explore');
        const { g, frame, clock } = why === 'reload' ? trip(a.g.checkpoint()) : a;
        g.guide(sample(0));
        if (why === 'idle') {
            clock.advance(59999);
            g.guide(sample(0));
            expect(g.reminder).toBeNull();
            clock.advance(1);
            g.guide(sample(0));
        }
        if (why === 'away') {
            expect(g.reminder).toBeNull();
            g.guide(sample(-2.3,true));
        }
        expect(g.reminder?.who,why).toBe('bow');
        const first = g.reminder;
        g.guide(sample(0));
        expect(g.reminder).toBe(first);
        frame('bow');
        expect(g.reminder).toBeNull();
    }
});

it('holds Gale’s question open after a real departure without playing her greeting a second time', () => {
    const { g, reach, clock, lines } = trip();
    reach('greeting.Greet');
    g.run.walking(true, true, true);
    expect(g.act('missedLine')).toBe(true);
    expect(g.run.playing).toBe('1.01');
    g.run.walking(true,false,false);
    expect(g.run.playing).toBe('1.01');
    g.run.walking(true,false,true);
    expect(g.run.playing).toBeNull();
    reach('greeting.Choose');
    for (const near of [false,true,false,true]) {
        clock.advance(2000);
        g.run.walking(true,near,true);
        expect(g.act('missedLine')).toBe(true);
        expect(g.run.held).toBeNull();
        expect(g.actions).toContain('thereYet');
    }
    expect(g.act('thereYet')).toBe(true);
    reach('bell.Rest');
    expect(lines.filter(id => id === '1.01')).toHaveLength(1);
});

it('walks, stops, jumps and turns throughout every speech beat, including alternate answers', () => {
    for (const scene of scenes.values()) {
        if (scene.part === 'pick') continue;
        const bindings = catalog[scene.part][scene.visit];
        const seen = new Set<string>();
        const choices = Object.keys(scene.pairs);
        const facts = Object.entries(bindings.waits ?? {}).filter(([,kind]) => kind === 'fact').map(([id]) => id);
        for (const fact of ['',...facts]) for (const choice of choices.length ? choices : [undefined]) {
            const clock = new GameClock(), starts: string[] = [];
            let returned = false;
            const run = runner(scene,bindings,clock,{
                walking:true, fact: id => id === fact || returned && id === 'arriveAfterMara', camera() {}, animation() {}, input() {}, caption() {},
                sound(_,entry) { if (entry.line) starts.push(entry.line); }
            }, { choice: scene.visit === 'approach' ? choice : undefined });
            expect(run.start()).toBe(true);
            for (let step=0; step<60; step++) {
                const row=scene.beats.find(b=>b.id === run.beat)!;
                const event=run.event, line=run.playing;
                if (line) {
                    seen.add(row.id);
                    const n=starts.length;
                    for (let i=0; i<12; i++) {
                        clock.advance(1000*scene.lines[line].duration/12);
                        run.walking(i%4 !== 1,true,i%4 !== 2);
                        run.interrupt('away');
                        expect(run.event).toBe(event);
                        expect(run.held).toBeNull();
                        expect(run.playing).toBe(line);
                        expect(starts.length).toBe(n);
                    }
                    expect(run.signal(event,'line.ended'), scene.visit+'.'+row.id).toBe(true);
                    expect(run.playing).not.toBe(line);
                } else if (run.upcoming) {
                    if (row.id === 'Windmill') returned = true;
                    const {trigger,wait}=run.upcoming;
                    expect(run.signal(event,trigger,row.input === 'choose' ? choice : wait),scene.visit+'.'+row.id).toBe(true);
                } else break;
            }
            expect(run.playing).toBeNull();
            expect(run.upcoming).toBeUndefined();
            run.destroy();
        }
        expect([...seen].sort(),scene.visit).toEqual(scene.beats.filter(b=>b.caption==='line').map(b=>b.id).sort());
    }
});

// Recorded visits can be supplied without putting a player's storage in
// the repo. The ordinary suite reaches the same checkpoints from Start.
const recorded: Record<string,StretchSave> | undefined = process.env.STRETCH_STARTS ?
    JSON.parse(readFileSync(process.env.STRETCH_STARTS, 'utf8')) : undefined;
function resumeAt(id: string) {
    const [scene,beat] = id.split('/');
    if (recorded) {
        const s = recorded[id];
        expect(s.current).toBe(scene);
        expect(s.scenes[scene].resume).toBe(beat);
        return trip(structuredClone(s));
    }
    const a = trip();
    a.reach('greeting.Choose');
    expect(a.g.act('bed')).toBe(true);
    if (scene === 'ferry.early-horn') {
        a.reach('job.Explore');
        a.g.act('reachTheHorn');
    }
    a.reach(scene.split('.')[1]+'.'+beat);
    return trip(a.g.checkpoint());
}

// At the story boundary key holds and stick drags are steering samples.
// Sample the walker on both sides of the edge of Gale's interaction area.
function steer(a: ReturnType<typeof trip>, ms: number, at: Point3, jump = false) {
    const {g,clock,tag} = a;
    clock.advance(ms);
    const horn = places.horn.centre;
    const near = g.scene.visit === 'horn' ? Math.hypot(at[0]-horn[0],at[2]-horn[2]) <= places.horn.radius :
        g.scene.visit === 'rafi' || atHelm(at,places.helm.centre);
    const frame: ArrivalFrame = {at, near, tag:tag(), input:true, ready:true, reached:true, age:1,
        busy:jump, w:{ yaw:0, moving:true, steering:true, skip:false, jump, mode:'walk',
            frame:{child:{jumping:jump}} }};
    observe(g,frame);
    g.guide(frame);
    expect(g.run.held).toBeNull();
}

it.each([
    ['ferry.job/Turn','job.Tell','1.08',[-1.8059,1.47,1.6731],[-1.1713,.944,1.6751],416,'job.Explore'],
    ['ferry.tassel/Curl','tassel.Woke','1.13-b',[3.0554,0,.4446],[-2.1113,0,-1.9741],2009,'tassel.Choose'],
    ['ferry.loom/Gather','loom.Look','1.23',[-5.6806,2.29,-1.7886],[-5.86,2.1,-1.74],1000,'name.Choose'],
    ['ferry.name/Choose','name.Hi','1.28.max',[-3.0065,2.89,-1.6737],[-5.5529,2.1,-1.6752],1500,'islands.Walk'],
    ['way-in.rafi/Run','rafi.Upset','2.09',[7.257,.28,15.8963],[9,0,19],3303,'rafi.Choose']
] as const)('continues the live voice and progresses without walking back from %s', (id,talk,line,start,end,ms,next) => {
    const a = resumeAt(id);
    if (id === 'ferry.name/Choose') expect(a.g.act('max')).toBe(true);
    if (id === 'ferry.tassel/Curl') steer(a,1021,[...start]);
    a.reach(talk);
    const event = a.g.run.event;
    steer(a,0,[...start],id === 'ferry.loom/Gather');
    steer(a,ms,[...end]);
    expect(a.g.run.playing).toBe(line);
    expect(a.g.ended(event)).toBe(true);
    expect(a.g.checkpoint().scenes[a.g.current].heard).toContain(line);
    a.reach(next);
    expect(a.lines.filter(l => l === line)).toHaveLength(1);
    if (id === 'ferry.job/Turn') expect(a.lines).toContain('1.09');
});

it('keeps Gale talking when steering on approach and keeps the horn usable after a drag', () => {
    const a = resumeAt('ferry.approach/Out');
    a.reach('approach.Mill');
    const event = a.g.run.event;
    steer(a,15,[3.0357,0,-1.9755]);
    expect(a.g.act('steerOnward')).toBe(true);
    expect(a.g.run.playing).toBe('1.37');
    expect(a.g.ended(event)).toBe(true);
    a.reach('horn.Go');
    a.frame('horn');
    expect(a.tag()).toBe('horn.Ready');
    expect(a.lines).toEqual(expect.arrayContaining(['1.37a','1.39','1.41']));
    steer(a,550,[1.5975,0,.8547]);
    steer(a,778,[2.9,0,.85],true);
    expect(a.g.actions).toContain('pull');
    a.reach('dock.Gate');
});

it.each([
    ['ferry.early-horn/Ready1','tassel.Ask','1.14','tassel.Choose'],
    ['ferry.loom/Gather','loom.Look','1.23','name.Choose'],
    ['ferry.name/Choose','name.Hi','1.28.max','islands.Walk']
] as const)('does not offer Return or repeat %s on a second Skip', (id,talk,line,next) => {
    const a = resumeAt(id);
    if (id === 'ferry.name/Choose') a.g.act('max');
    a.reach(talk);
    expect(a.g.act('skipTalk')).toBe(true);
    a.clock.advance(180);
    expect(a.g.act('skipTalk')).toBe(false);
    expect(a.g.actions.some(k => a.g.scene.actions[k].event === 'back')).toBe(false);
    a.reach(next);
    expect(a.lines.filter(l => l === line)).toHaveLength(1);
});

it('has no Skip at the crates and points from the helm toward the bow throughout the islands walk', () => {
    const climb = resumeAt('way-in.climb/Crates');
    for (let i=0; i<42; i++) {
        climb.clock.advance(1200);
        expect(climb.g.actions.some(k => climb.g.scene.actions[k].event === 'skip')).toBe(false);
        expect(climb.g.act('skipNothing')).toBe(false);
    }
    expect(climb.tag()).toBe('climb.Crates');
    const a = resumeAt('ferry.islands/Walk');
    for (let i=0; i<83; i++) {
        steer(a,1000,[-3.45,2.1,i%2 ? -1.5 : 1.5],i===7);
        if (i!==7) expect(a.g.reminder?.who).toBe('bow');
    }
    a.frame('bow');
    expect(a.tag()).toBe('islands.Rail');
});

// Same observation as the live browser while steering owns the camera.
// Even a game minute against the wall never produces a settled picture.
function movingFrame(tag: string, at: Point3, age: number): ArrivalFrame {
    return { tag, at, near:true, input:true, busy:false, ready:false, reached:true, age,
        w:{yaw:-107, moving:true, steering:true, skip:false, jump:false, mode:'walk',
            frame:{child:{jumping:false}}} };
}

it('leaves Nose for Laugh after Skip against the wall even without a settled view', () => {
    const { g, reach, tag, clock } = trip();
    reach('rafi.Nose');
    const wall: Point3 = [-1.461, .073, 5.881];
    observe(g, movingFrame(tag(), wall, 1));
    const before = g.run.event;
    expect(g.act('skipTalk')).toBe(true);
    expect(g.run.pending?.id).toBe('Laugh');
    expect(g.ended(before)).toBe(false);
    for (let second = 1; second <= 60 && tag() === 'rafi.Nose'; second++) {
        clock.advance(1000);
        observe(g, movingFrame(tag(), wall, second));
    }
    expect(tag()).toBe('rafi.Laugh');
    expect(g.run.playing).toBe('2.11');
});

it.each(['walk','wall','return','skip each'] as const)('Rafi offers all three answers during %s', route => {
    for (const answer of ['help','howMany','where']) {
        const { g, tag, reach, clock, lines, end } = trip();
        reach('rafi.Run');
        const before = lines.length, started: string[] = [];
        let event = '', age = 0, speaking = false;
        for (let step = 0; step < 300 && tag() !== 'rafi.Choose'; step++) {
            if (event !== g.run.event) { event = g.run.event; age = 0; speaking = false; }
            clock.advance(200);
            age += .2;
            const x = route === 'return' ? Math.abs(step % 60 - 30) * .5 - 10 : 5 - step * .1;
            const at: Point3 = route === 'wall' && step > 9 ? [-1.461,.073,5.881] : [x,0,13];
            const f = movingFrame(tag(), at, age);
            if (g.run.playing && !speaking && g.speechDue(f)) {
                started.push(g.run.playing);
                speaking = true;
            }
            observe(g, f, !!g.run.playing && !speaking);
            if (event !== g.run.event || !g.run.playing || !speaking) continue;
            if (route === 'skip each') expect(g.act('skipTalk')).toBe(true);
            else if (age >= g.scene.lines[g.run.playing].duration + 1) expect(end()).toBe(true);
        }
        expect(tag()).toBe('rafi.Choose');
        expect(started).toEqual(['2.09','2.10','2.11','2.12','2.13']);
        expect(lines.slice(before)).toEqual(started);
        expect(g.actions).toEqual(expect.arrayContaining(['help','howMany','where']));
        expect(g.act(answer)).toBe(true);
        expect(g.run.beat).toBe('Say');
        expect(g.act(answer)).toBe(false);
        g.destroy();
    }
});

// Drive the same frame boundary as the browser. Only supply player
// actions, real destinations, a clock and media ends. The camera never
// settles, even at a choice or while pressing the horn or the rope.
it.each([false,true])('Start to the bell with continuous steering, Skip every line = %s', skip => {
    const seen = new Set<string>();
    function record(game: ReturnType<typeof play>) {
        const row = game.beat!, id = game.scene.visit+'.'+row.id;
        if (seen.has(id)) return;
        seen.add(id);
        if (!process.env.STRETCH_WAITS) return;
        const { playing, upcoming } = game.run;
        const waits = playing ? 'speech '+playing :
            upcoming?.trigger === 'sound.ended' ? 'sound '+row.sound :
            row.input === 'choose' ? 'answer card' :
            game.needsInput ? 'player '+upcoming?.wait :
            row.until ?? upcoming?.wait;
        console.log(['WAIT',skip ? 'Skip' : 'Listen',id,waits,row.animation,row.caption].join('\t'));
    }
    for (const order of ['Rafi', 'Mara', 'yard before mill']) {
        const { g, tag, clock } = trip();
        let at = places.helm.centre, event = '', age = 0, voiced = false;
        const act = (name: string) => expect(g.act(name), tag()+' '+name).toBe(true);
        for (let tick = 0; tick < 3000 && !g.done; tick++) {
            // The browser opens a saved visit on its first draw.
            if (!g.run.beat && g.run.returning) expect(g.arrived(g.run.event)).toBe(true);
            const here = tag(), { run } = g;
            record(g);
            if (run.event !== event) { event = run.event; age = 0; voiced = false; }
            clock.advance(250);
            age += .25;
            if (age > 60) throw Error(order+' stopped at '+here+', waiting for '+run.upcoming?.wait);
            const save = g.checkpoint();
            const zones: Record<string, Zone> = {
                'job.Explore':save.scenes['ferry.early-horn'] ? 'bow' : 'horn',
                'tassel.Up':'helm', 'islands.Walk':'bow', 'horn.Go':'horn', 'dock.Gate':'pier',
                'gap.Gate':'gap', 'gap.Leap':'landing', 'climb.Crates':'crates', 'climb.Climb':'top',
                'climb.Top':'slide', 'climb.Slide':'foot', 'mara.Down':'roost', 'detour.Down':'roost',
                'alone.Come':'perches', 'bell.Rope':'rope'
            };
            if (zones[here]) at = places[zones[here]].centre;
            if (here === 'gap.Ready' && order === 'Rafi') {
                // Leave the pier before walking back for the next visit.
                at = age >= .5 && save.facts.galeVisits < 2 ? places.dock.centre : places.gap.centre;
            }
            if (here === 'climb.Slide' && order === 'Mara') at = places.mill.centre;
            if (here === 'walk.Street') {
                const next = !save.scenes['town.bea'] ? 'bea' : !save.scenes['town.orin'] ? 'orin' :
                    order === 'yard before mill' && !save.scenes['roost.arrive'] ? 'door' : 'mill';
                at = places[next].centre;
            }
            const f = movingFrame(here, at, age);
            if (here === 'gap.Ready' && (order !== 'Rafi' || save.facts.galeVisits >= 2) || here === 'climb.Crates') f.w.jump = true;
            if (run.playing && g.speechDue(f)) voiced = true;
            observe(g, f, !!run.playing && !voiced);
            if (g.run !== run || run.event !== event || g.done) continue;
            if (run.playing) {
                if (!voiced) continue;
                if (skip) {
                    const key = g.actions.find(k => g.scene.actions[k].event === 'skip');
                    expect(key, here).toBeDefined();
                    act(key!);
                    expect(g.ended(event), here).toBe(false);
                } else if (age >= g.scene.lines[run.playing].duration + 1) {
                    expect(g.ended(event), here).toBe(true);
                }
            } else if (run.upcoming?.trigger === 'sound.ended') {
                expect(g.ended(event,'sound.ended'), here).toBe(true);
            } else if (here === 'job.Explore' && !save.scenes['ferry.early-horn']) {
                act('reachTheHorn');
            } else if (g.needsInput) {
                const press = g.actions.find(k => k === 'start' || g.scene.actions[k].event === 'commit' ||
                    g.scene.actions[k].event === 'use' && g.scene.actions[k].outcome.mode === 'advance');
                if (press) act(press);
            }
        }
        expect(g.done, order+' '+tag()).toBe(true);
        expect(g.count).toBe(3);
        expect(g.checkpoint().facts.metMara).toBe(true);
        g.destroy();
    }
    // The first count cannot ring the big bell. Its later dock callback
    // needs a later-game save, as in the big-bell test above.
    const saved = trip();
    saved.reach('bell.Rest');
    const after = saved.g.checkpoint();
    after.facts.bellRang = true;
    const later = trip(after).g;
    expect(later.dock()).toBe(true);
    for (let i = 0; i < 6 && later.scene.visit === 'gale-again'; i++) {
        const here = later.scene.visit+'.'+later.run.beat;
        record(later);
        observe(later,movingFrame(here,places.dock.centre,1));
        if (here === 'gale-again.Toot' && later.run.playing) {
            expect(skip ? later.act('skipTalk') : later.ended(later.run.event)).toBe(true);
        }
    }
    later.destroy();
    saved.g.destroy();
    if (skip) {
        // This variant requires prior credit for 2.11. Skip it on a
        // checkpoint which actually heard that earlier introduction.
        const met = trip();
        met.reach('arrive.SnoringMet');
        const yard = trip(met.g.checkpoint()).g;
        record(yard);
        const f = movingFrame('arrive.SnoringMet',places.roost.centre,1);
        observe(yard,f);
        expect(yard.speechDue(f)).toBe(true);
        expect(yard.act('skipTalk')).toBe(true);
        observe(yard,f);
        expect(yard.run.beat).toBe('Ten');
        yard.destroy();
        met.g.destroy();
    }
    const missing = [...scenes.values()].flatMap(s => s.beats.map(b => s.visit+'.'+b.id)).filter(id => !seen.has(id));
    expect(missing).toEqual([]);
});

it('guides to Rafi after a wide landing and rechecks her distance before the first word', () => {
    const { g, tag, reach } = trip();
    reach('climb.Slide');
    const wall: Point3 = [-1.461,.073,5.881];
    const far = movingFrame(tag(),wall,60);
    observe(g,far);
    g.guide(far);
    expect(tag()).toBe('climb.Slide');
    expect(g.reminder?.who).toBe('rafi');
    expect(g.reminder?.place).toEqual(places.foot.centre);
    observe(g,movingFrame(tag(),places.foot.centre,61));
    expect(tag()).toBe('rafi.Run');
    observe(g,movingFrame(tag(),places.foot.centre,1));
    expect(tag()).toBe('rafi.Upset');
    for (const current of [trip(g.checkpoint()).g,g]) {
        expect(current.run.beat).toBe('Upset');
        const before = movingFrame(tag(),wall,60);
        expect(current.speechDue(before)).toBe(false);
        current.guide(before,true);
        expect(current.reminder?.who).toBe('rafi');
        const back = movingFrame(tag(),places.foot.centre,61);
        expect(current.speechDue(back)).toBe(true);
        current.guide(back);
        expect(current.reminder).toBeNull();
        observe(current,back);
        observe(current,before);
        expect(current.run.playing).toBeNull();
        observe(current,movingFrame(tag(),places.foot.centre,1));
        expect(current.run.playing).toBe('2.10');
    }
});

it.each([
    ['greeting.Greet','gale'], ['job.Tell','gale'], ['tassel.Woke','tassel'],
    ['loom.Look','gale'], ['name.Ask','gale'], ['mara.Welcome','mara'],
    ['arrive.SnoringMet','rafi'], ['bell.Invite','rope'], ['ask.Everybody','rafi']
])('shows the way to a local talk before starting %s', (name,who) => {
    const { g, reach } = trip();
    reach(name);
    const f = movingFrame(name,places.foot.centre,60);
    f.near = false;
    expect(g.speechDue(f)).toBe(false);
    g.guide(f,true);
    expect(g.reminder?.who).toBe(who);
    f.near = true;
    expect(g.speechDue(f)).toBe(true);
    g.guide(f);
    expect(g.reminder).toBeNull();
});

it.each(['gap.Tell','climb.Slide','rafi.Choose','walk.Street'])('the mill answers at the recorded stop from %s', start => {
    const { g, tag, reach, frame } = trip();
    reach(start);
    g.route.sample(g.scene.visit,g.run.beat!,[-81.071,0,-45.321],0,false,false);
    g.route.sample(g.scene.visit,g.run.beat!,[-80,11,-35.4],0,false,false);
    expect(g.route.has('mill')).toBe(false);
    frame([-81.071,11.246,-45.321]);
    expect(tag()).toBe(start === 'walk.Street' ? 'mara.Kick' : 'detour.Kick');
    expect(g.checkpoint().facts.metMara).toBe(false);
});
