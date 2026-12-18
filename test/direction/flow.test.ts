import { catalog } from '../../src/direction/bindings.ts';
import { runner } from '../../src/direction/runner.ts';
import { expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { loadPlay, play, observe, type ArrivalFrame } from '../../src/direction/play.ts';
import type { Point3 } from '../../src/core/child-pose.ts';
import type { StretchSave } from '../../src/direction/stretch.ts';
import { STRETCH_ZONES as places, type Zone } from '../../src/game/stretch-walk.ts';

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
