import { beforeAll, expect, it } from 'vitest';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';
import { bearing, chest, clearView, followCamera, inPicture, sightAim, sightHold, sightOrbit, steady, steerTurn, turn,
    walkOrbit, type Space, type Subject } from '../../src/game/stretch-camera.ts';
import { frameShare } from '../../src/game/stretch-signals.ts';
import { dot, length, normalize, sub } from '../../src/core/sky/vec.ts';
import type { Point3 } from '../../src/core/child-pose.ts';
import type { View } from '../../src/game/stretch-views.ts';

// What a line is about stays in the follow view: the stage asks the hold,
// turns the orbit and aims between the boy and the subject, as in
// stretch-stage.ts. These run that chain on the real deck at 60 Hz.
let deck: Space;
beforeAll(async () => {
    deck = { world:deckWalk(await loadAmmo()).world, deck:true, bodies:[] };
});
const dt = 1/60;
type Frame = { feet: Point3; behind: number; place?: Subject; talker?: Subject; steering?: boolean; looking?: boolean };
type Shown = { view: View; weight: number; subject?: string; feet: Point3 };

function play(space: Space, frames: number, at: (i: number) => Frame) {
    const orbit = followCamera(), sights = sightHold();
    let view: View | undefined;
    const shown: Shown[] = [];
    for (let i=0; i<frames; i++) {
        const f = at(i);
        const request = walkOrbit({ behind:f.behind, lookYaw:0, tilt:0, distance:3.5 });
        const swing = (s?: Subject) => s ? Math.abs(turn(bearing([s.at[0]-f.feet[0],0,s.at[2]-f.feet[2]])-request.yaw)) : 0;
        const sight = sights.update(dt,f.place,f.talker,!!f.steering,!!f.looking,{ place:swing(f.place), talk:swing(f.talker),
            gap:f.talker ? Math.hypot(f.feet[0]-f.talker.at[0],f.feet[2]-f.talker.at[2]) : 0 });
        const behind = orbit.update(space,f.feet,sight.subject ? sightOrbit(request,f.feet,sight.subject,sight.weight) : request,dt);
        const rig = sight.subject ? sightAim(behind,f.feet,sight.subject,sight.weight) : behind;
        const safe = clearView(space,f.feet,rig,rig,true);
        const next = view ? steady(view,safe,dt) : safe;
        view = { eye:[...next.eye], aim:[...next.aim], fov:next.fov };
        shown.push({ view, weight:sight.weight, subject:sight.subject?.key, feet:f.feet });
    }
    return shown;
}
const look = (v: View) => normalize(sub(v.aim,v.eye));
const yawOf = (v: View) => bearing(look(v));
const steps = (shown: Shown[]) => shown.slice(1).map((s,i) => length(sub(s.view.eye,shown[i].view.eye)));
const turns = (shown: Shown[]) => shown.slice(1).map((s,i) => Math.acos(Math.min(1,dot(look(s.view),look(shown[i].view))))*180/Math.PI);

const feet: Point3 = [2.5,.002,-.6];
const galeAt = (x: number, z: number): { body: Space['bodies'][number]; talk: Subject } => ({
    body:{ name:'gale', feet:[x,0,z], radius:.36, height:1.88 },
    talk:{ key:'talk 1.07', at:[x,1.6,z], radius:.5, person:true }
});

it('brings a place behind the camera into the picture with the boy, a little each frame', () => {
    const place: Subject = { key:'place windmill 1.37', at:[-14,7,-.6], radius:3, person:false };
    const run = play(deck,240,i => ({ feet, behind:90, place:i < 200 ? place : undefined }));
    const held = run[199];
    expect(held.subject).toBe(place.key);
    expect(frameShare(held.view,chest(feet),.5)).toBeGreaterThanOrEqual(.5);
    expect(frameShare(held.view,place.at,place.radius)).toBeGreaterThanOrEqual(.5);
    expect(Math.max(...steps(run))).toBeLessThan(.3);
    expect(Math.max(...turns(run))).toBeLessThan(9.01);
    // At the start the place was behind the lens.
    expect(frameShare(run[0].view,place.at,place.radius)).toBe(0);
});

it('keeps a talker two metres away beside his shoulder, head in the picture, when he stands still', () => {
    const { body, talk } = galeAt(2.5,1.4);
    const space: Space = { ...deck, bodies:[body] };
    const run = play(space,150,() => ({ feet, behind:90, talker:talk }));
    const end = run.at(-1)!.view;
    expect(run.at(-1)!.subject).toBe(talk.key);
    for (const p of [talk.at,[talk.at[0],talk.at[1]+.18,talk.at[2]] as Point3,chest(feet),[feet[0],feet[1]+1.4,feet[2]] as Point3])
        expect(inPicture(end,p,16/9)).toBe(true);
    // Neither head covers the other from the lens.
    const apart = (a: Point3, b: Point3) => Math.acos(dot(normalize(sub(a,end.eye)),normalize(sub(b,end.eye))))*180/Math.PI;
    expect(apart(talk.at,[feet[0],feet[1]+1.3,feet[2]])).toBeGreaterThan(10);
    expect(Math.max(...steps(run))).toBeLessThan(.3);
});

it('eases toward a talker slowly while he steers, when the turn is small', () => {
    const { body, talk } = galeAt(4,1.2);
    const space: Space = { ...deck, bodies:[body] };
    const walkTo = (i: number): Point3 => [-.5+1.8*i*dt,.002,-.6];
    const run = play(space,90,i => ({ feet:walkTo(i), behind:90, talker:talk, steering:true }));
    expect(run.at(-1)!.subject).toBe(talk.key);
    // Half a second in, the view has barely started to come round.
    expect(run[30].weight).toBeLessThan(.3);
    expect(Math.max(...turns(run))).toBeLessThan(.75);
    expect(Math.max(...steps(run))).toBeLessThan(.3);
});

it('leaves a steering player alone when the talker needs a large turn', () => {
    const { body, talk } = galeAt(2.5,1.4);
    const space: Space = { ...deck, bodies:[body] };
    const swing = Math.abs(turn(bearing([talk.at[0]-feet[0],0,talk.at[2]-feet[2]])-90));
    expect(swing).toBeGreaterThan(steerTurn);
    const run = play(space,120,() => ({ feet, behind:90, talker:talk, steering:true }));
    expect(run.every(s => !s.subject && s.weight === 0)).toBe(true);
    expect(Math.max(...turns(run))).toBeLessThan(.01);
});

it('hands the view back to a player who walks away, for the rest of that line', () => {
    const { body, talk } = galeAt(4,1.2);
    const space: Space = { ...deck, bodies:[body] };
    const at = (i: number): Point3 => i < 120 ? feet : [feet[0]-1.8*(i-120)*dt,.002,-.6];
    const away = play(space,300,i => ({ feet:at(Math.min(i,210)), behind:90, talker:talk, steering:i >= 120 && i < 210 }));
    expect(away[119].subject).toBe(talk.key);
    expect(away[119].weight).toBe(1);
    // He walked back from her, then stopped. The line is still playing.
    // Once it starts to let go it never comes back, steering or not.
    const going = away.findIndex((s,i) => i > 120 && s.weight < away[i-1].weight);
    expect(going).toBeGreaterThan(120);
    expect(away.slice(going).every((s,i) => !i || s.weight <= away[going+i-1].weight)).toBe(true);
    expect(away.slice(240).every(s => !s.subject && s.weight === 0)).toBe(true);
    expect(Math.max(...steps(away))).toBeLessThan(.3);
    // The next line asks again, and he is standing still.
    const sights = sightHold();
    for (let i=0; i<60; i++) sights.update(dt,undefined,talk,true,false,{ place:0, talk:30, gap:2+i*dt*1.8 });
    expect(sights.update(dt,undefined,talk,false,false,{ place:0, talk:30, gap:4 }).subject).toBeUndefined();
    let next;
    for (let i=0; i<60; i++) next = sights.update(dt,undefined,{ ...talk, key:'talk 1.08' },false,false,{ place:0, talk:30, gap:4 });
    expect(next?.subject?.key).toBe('talk 1.08');
});

it('gives the view to a drag at once, and steering never takes a place', () => {
    const talk: Subject = { key:'talk 2.01', at:[4,1.6,1.2], radius:.5, person:true };
    const place: Subject = { key:'place clock 3.07', at:[9,4,0], radius:1.2, person:false };
    const sights = sightHold();
    let last;
    for (let i=0; i<60; i++) last = sights.update(dt,undefined,talk,false,false,{ place:0, talk:20, gap:2 });
    expect(last?.weight).toBe(1);
    for (let i=0; i<30; i++) last = sights.update(dt,undefined,talk,false,true,{ place:0, talk:20, gap:2 });
    expect(last?.subject).toBeUndefined();
    for (let i=0; i<60; i++) last = sights.update(dt,undefined,talk,false,false,{ place:0, talk:20, gap:2 });
    expect(last?.subject).toBeUndefined();
    const fresh = sightHold();
    for (let i=0; i<60; i++) last = fresh.update(dt,place,undefined,true,false,{ place:10, talk:0, gap:0 });
    expect(last?.subject).toBeUndefined();
    for (let i=0; i<60; i++) last = fresh.update(dt,place,undefined,false,false,{ place:10, talk:0, gap:0 });
    expect(last?.subject).toBeUndefined();
});

it('turns far enough that a talker close beside his head is not hidden by it', () => {
    // Off his mark on deck, Tassel talks from about half a metre away. Here
    // it sits straight ahead of him at head height, so the plain view
    // behind him looks at it through his head.
    const talk: Subject = { key:'talk 1.27', at:[3.05,1.25,-.6], radius:.35, person:true };
    const head: Point3 = [feet[0],feet[1]+1.2,feet[2]];
    const apart = (v: View, a: Point3, b: Point3) =>
        Math.acos(Math.min(1,dot(normalize(sub(a,v.eye)),normalize(sub(b,v.eye)))))*180/Math.PI;
    const run = play(deck,150,() => ({ feet, behind:90, talker:talk }));
    expect(apart(run[0].view,talk.at,head)).toBeLessThan(4);
    const end = run.at(-1)!;
    expect(end.subject).toBe(talk.key);
    expect(apart(end.view,talk.at,head)).toBeGreaterThan(5);
    for (const p of [talk.at,chest(feet),head]) expect(inPicture(end.view,p,16/9)).toBe(true);
    expect(Math.max(...steps(run))).toBeLessThan(.3);
    expect(Math.max(...turns(run))).toBeLessThan(9.01);
});
