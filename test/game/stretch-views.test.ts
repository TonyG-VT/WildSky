import { expect, it } from 'vitest';
import blocks from '../../content/story/blocking.json';
import { loadPlay } from '../../src/direction/play.ts';
import { flight, hornDistance } from '../../src/parts/ferry/flight.ts';
import { BERTH } from '../../engine-tests/greybox/src/ferry.mjs';
import { anchorView, handoff, horizon, lineShot, needsHaven, reminderView, transitionTime, type Block } from '../../src/game/stretch-views.ts';

const stage = blocks as unknown as Record<string, Block>;
const scenes = loadPlay();

it.each(['ferry.approach', 'ferry.horn', 'ferry.dock', 'way-in.gap', 'town.mara', 'roost.bell'])(
    'loads Haven before the first restored frame in %s', visit => {
        expect(needsHaven(visit)).toBe(true);
        expect(needsHaven('ferry.greeting')).toBe(false);
        expect(needsHaven('ferry.islands')).toBe(false);
    });

it('lays out all three 18 framings on the ground at the cut, with the original pitch and lens', () => {
    const { showing, follow } = stage['town.walk'].shots;
    for (const shot of [showing,follow.byBeat!.Jerk,follow.byBeat!.Shake]) {
        const child: [number,number,number] = [4.889,.018,11.528];
        const placed = anchorView(shot, child);
        child[0] += 2;
        for (const end of ['eye','aim'] as const) {
            expect(placed[end][0]).toBeCloseTo(showing[end][0]-1.461);
            expect(placed[end][1]).toBe(showing[end][1]);
            expect(placed[end][2]).toBeCloseTo(showing[end][2]+2.528);
        }
        expect(placed.fov).toBe(showing.fov);
        expect(anchorView(shot,[6.35,0,9])).toMatchObject({eye:shot.eye,aim:shot.aim});
    }
    expect(anchorView(follow,[1,2,3])).toBe(follow);
});

// X1 changes the cue words. Pin the actual word and each side of the cut,
// including the alternate take whose recorded timing differs from the sheet.
it.each([
    ['ferry.approach', 'approachView', '1.40', 'today', 4.8],
    ['ferry.approach', 'approachView', '1.38', 'cloud', 2],
    ['ferry.horn', 'hornShoreView', '1.43', 'town', 2.8],
    ['town.orin', 'orinClock', '3.07', 'Listen', .68],
    ['town.detour', 'detourTwo', '3.06', 'roost', 5.04],
    ['town.detour', 'detourTwo', '3.06-b', 'roost', 6.07395]
] as const)('frames %s %s line %s and cuts only at %s', (visit,name,take,word,at) => {
    const base = stage[visit].shots[name];
    const beat = base.byBeat?.Proud ?? base;
    const id = take.replace(/-b$/, '');
    const line = scenes.get(visit.replace('.', '/'))!.lines[take];
    const shot = base.byLine![id];
    expect(shot.insert?.word).toBe(word);
    expect(lineShot(base,beat,id,line,at - .001)).toBe(shot);
    expect(lineShot(base,beat,id,line,at)).toBe(shot.insert);
    expect(lineShot(base,beat,id,line,line.end - .001)).toBe(shot.insert);
    expect(lineShot(base,beat,id,line,line.end)).toBe(beat);
});

it.each([
    ['ferry.approach', 'approachView', '1.40', 'with', 1.52],
    ['ferry.approach', 'approachView', '1.38', 'Right', 1.04],
    ['ferry.horn', 'hornShoreView', '1.43', "They'll", 1.28],
    ['town.orin', 'orinClock', '3.07', 'Just', 1.76]
] as const)('still plays the round 3 cue in %s %s line %s at %s', (visit,name,id,word,at) => {
    const base = structuredClone(stage[visit].shots[name]);
    const wide = base.byLine![id];
    wide.insert!.word = word;
    delete wide.insert!.after;
    const beat = base.byBeat?.Proud ?? base;
    const line = scenes.get(visit.replace('.', '/'))!.lines[id];
    const shot = (s: number) => lineShot(base,beat,id,line,s);
    expect(shot(at - .001)).toBe(wide);
    expect(shot(at)).toBe(wide.insert);
    expect(shot(line.end - .001)).toBe(wide.insert);
    expect(shot(line.end)).toBe(beat);
});

it.each(['1.38','1.40'])('does not flash the start of %s between its insert and Dock', id => {
    const base = stage['ferry.approach'].shots.approachView;
    const line = scenes.get('ferry/approach')!.lines[id];
    const close = base.byLine![id].insert!;
    const last = lineShot(base, base, id, line, line.end - .001);
    expect(last).toBe(close);
    // The source can reach its end before the callback resets its clock to zero.
    expect(lineShot(base, base, id, line, line.end, last)).toBe(close);
    expect(lineShot(base, base, id, line, 0, last)).toBe(close);
    expect(lineShot(base, base, id, line, 0)).toBe(base.byLine![id]);
    const dock = stage['ferry.horn'].shots.overDeck;
    expect(lineShot(dock, dock, '', undefined, 0, last)).toBe(dock);
});

it('keeps 1.43 on the people until In takes the camera, but frees it on interruption', () => {
    const block = stage['ferry.horn'];
    const base = block.shots.hornShoreView;
    const close = base.byLine!['1.43'].insert!;
    const line = scenes.get('ferry/horn')!.lines['1.43'];
    const after = scenes.get('ferry/horn')!.beats.find(b => b.id === 'In')!;
    const outgoing = handoff(block, close, { held: null, upcoming: after });
    expect(lineShot(base, base, '1.43', line, 0, outgoing)).toBe(close);
    expect(handoff(block, close, { held: 'skip', upcoming: undefined })).toBeUndefined();
    expect(handoff(stage['town.orin'], close, { held: null, upcoming: after })).toBeUndefined();
});

it('uses the incoming islands glide after steering and the release duration when steering resumes', () => {
    const { islandsView, follow } = stage['ferry.islands'].shots;
    expect(transitionTime(false, islandsView, follow)).toBe(islandsView.in);
    expect(transitionTime(true, islandsView, follow)).toBe(follow.in);
    expect(transitionTime(false, { ...islandsView, in: .59 }, { ...follow, in: 0 })).toBe(.59);
});

it('keeps the 04 live eye and azimuth and frames both the child and the horizon at the stairs', () => {
    const eye: [number,number,number] = [-5,5,1.35];
    const { aim, fov } = horizon({ eye, aim:[-2.85,3.13,1.35], fov:55 });
    expect(aim[2]).toBe(eye[2]);
    const pitch = Math.atan2(eye[1] - aim[1],aim[0] - eye[0]) * 180 / Math.PI;
    expect(pitch).toBeCloseTo(23);
    for (const [x,y] of [stage['ferry.job'].marks.Explore.child.position, [834,50]]) {
        const down = Math.atan2(eye[1]-y,x-eye[0])*180/Math.PI;
        expect(Math.abs(down-pitch)).toBeLessThan(fov/2);
    }
});

it.each([true,false])('starts Gale early, points on On, holds for the reply then returns, deck=%s', deck => {
    const rule = stage['ferry.horn'].help!['1.42'];
    const line = scenes.get('ferry/horn')!.lines['1.42'];
    const cue = reminderView();
    const view = deck ? rule.alt!.deck : rule;
    expect(cue.update(.39,rule,deck,true,undefined,0,false,.6).prepared).toBe(false);
    expect(cue.update(.01,rule,deck,true,undefined,0,false,.6)).toMatchObject({prepared:true,view});
    expect(cue.update(1.19,rule,deck,false,line,1.19,false,.6).point).toBeUndefined();
    expect(cue.update(.01,rule,deck,false,line,1.2,false,.6).point).toBe('horn');
    expect(cue.update(.5,rule,deck,false,undefined,0,false,.6)).toMatchObject({reacting:true,point:'horn'});
    expect(cue.update(.1,rule,deck,false,undefined,0,false,.6).view).toBeUndefined();
});

it('04 only points from Go and steering ends the shot without taking it back', () => {
    const rule = stage['ferry.job'].help!['1.11'];
    const line = scenes.get('ferry/job')!.lines['1.11'];
    const cue = reminderView();
    expect(cue.update(1,rule,false,false,line,1,false,.6).point).toBeUndefined();
    expect(cue.update(.2,rule,false,false,line,1.2,false,.6).point).toBe('farIslands');
    expect(cue.update(.1,rule,false,false,line,1.3,true,.6).view).toBeUndefined();
    expect(cue.update(.1,rule,false,false,line,1.4,false,.6).view).toBeUndefined();
});

it('leaves at least 60 m beyond the bow during either Dock call even when the child has waited', () => {
    for (const time of [13, 90, 360]) {
        const ride = { time, gust:10, reveal:15, haven:time, mill:8, dock:-1 };
        const { position } = flight(ride, hornDistance(0));
        expect(Math.hypot(position[0]-BERTH.pos[0], position[2]-BERTH.pos[2]) - 6.5).toBeGreaterThanOrEqual(60);
        expect(flight(ride,hornDistance(5))).toEqual(flight(ride));
    }
});
