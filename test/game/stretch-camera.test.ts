import { beforeAll, expect, it } from 'vitest';
import ferry from '../../content/story/beats/ferry.json';
import wayIn from '../../content/story/beats/way-in.json';
import town from '../../content/story/beats/town.json';
import roost from '../../content/story/beats/roost.json';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';
import { arc, bowOrbit, cameraOwner, cameraReading, clearView, inPicture, steady, chest, slope, followCamera, walkOrbit, type Space } from '../../src/game/stretch-camera.ts';
import { dot, length, normalize, sub } from '../../src/core/sky/vec.ts';
import type { Point3 } from '../../src/core/child-pose.ts';

let deck: Space;
beforeAll(async () => {
    deck = { world:deckWalk(await loadAmmo()).world, deck:true, bodies:[] };
});
const request = { behind:90, lookYaw:0, tilt:0, distance:3.5 };

it('keeps a clear arm through a full drag at the cabin door, benches and back wall', () => {
    for (const x of [-5.4,-4.5,-3.5,-2.95,-2.3,-1.6]) for (const z of [-.64,.55]) {
        const at: Point3 = [x,.002,z];
        const camera = followCamera();
        for (let i=0; i<160; i++) {
            const desired = walkOrbit({ ...request, lookYaw:2.5*i });
            const {eye} = camera.update(deck,at,desired,1/60);
            expect(length(sub(eye,chest(at)))).toBeGreaterThanOrEqual(1);
            expect(deck.world.sweepSphere(chest(at),eye,.13,123).hit).toBe(false);
        }
    }
});
it('avoids a coat away from the starting mark and eases back after it moves', () => {
    const at: Point3 = [3,0,0];
    const camera = followCamera();
    const coat: Space = { ...deck, bodies:[{ name:'gale', feet:[2,0,0], radius:.36, height:1.88 }] };
    const first = camera.update(coat,at,walkOrbit(request),1/60);
    expect(Math.abs(first.eye[2])).toBeGreaterThan(.52);
    let restored = first;
    for (let i=0; i<100; i++) restored = camera.update(deck,at,walkOrbit(request),1/60);
    expect(restored.eye[2]).toBeCloseTo(0);
});

it('looks down the course before the earliest bow trigger, without fighting a drag or a return', () => {
    const ordinary = walkOrbit({...request, behind:112});
    const feet: Point3 = [3.16,0,0];
    const goal = bowOrbit(ordinary,feet,false,false);
    const view = followCamera().update(deck,feet,goal,1/60);
    expect(view.eye[2]).toBeCloseTo(0);
    expect(Math.abs(slope(sub(view.aim,view.eye)))).toBeLessThan(9);
    expect(length(sub(view.eye,chest(feet)))).toBeGreaterThan(3.5);
    expect(bowOrbit(ordinary,feet,true,true)).toBe(ordinary);
    const back = { ...ordinary, yaw:-90 };
    expect(bowOrbit(back,feet,false,false)).toBe(back);
});

it('hands over around the boy and never cuts through him, even on a long tick', () => {
    const at: Point3 = [3,0,0], aim = chest(at);
    const from = { eye:[3,1.65,-2] as Point3, aim, fov:56 };
    const to = { eye:[3,1.65,2] as Point3, aim, fov:61 };
    let previous = from;
    for (let step=1; step<=40; step++) {
        const proposed = arc(from,to,at,step/40);
        const next = steady(previous,clearView(deck,at,proposed,to,true),1/60);
        const direction = normalize(sub(next.aim,next.eye));
        expect(dot(normalize(sub(previous.aim,previous.eye)),direction)).toBeGreaterThan(Math.cos(12*Math.PI/180));
        expect(length(sub(next.eye,aim))).toBeGreaterThan(1);
        expect(inPicture(next,aim,16/9)).toBe(true);
        previous = next;
    }
    const late = steady(from,to,.1);
    expect(dot(normalize(sub(from.aim,from.eye)),normalize(sub(late.aim,late.eye)))).toBeGreaterThan(.98);
});

it('reports real cover separately from cropping and never lends a mutable pose to a reader', () => {
    const at: Point3 = [3,0,0];
    const shot = { eye:[1,1.2,0] as Point3, aim:chest(at), fov:65 };
    const coat = { name:'gale', feet:[2,0,0] as Point3, radius:.36, height:1.88 };
    const occluded = cameraReading({...deck,bodies:[coat]},at,shot,16/9);
    expect(occluded).toMatchObject({ inside:null, behind:'gale', covered:1, inView:false });
    occluded.eye[1] = 42;
    expect(shot.eye[1]).toBe(1.2);
    expect(cameraReading(deck,at,shot,16/9)).toMatchObject({ inside:null, behind:null, covered:0, inView:true });
    expect(cameraReading(deck,at,{...shot,aim:[-1,1.2,0]},16/9).inView).toBe(false);
    expect(cameraReading(deck,at,{...shot,eye:chest(at)},16/9).inside).toBe('child');
});

it('moves the eye and the look together when returning from Gale across the helm rail', () => {
    const feet: Point3 = [-3.12,2.102,-1.47];
    const pair = { eye:[-.04,3.86,-1.3] as Point3, aim:[-3.32,2.99,-.9] as Point3, fov:51 };
    const home = followCamera().update(deck,feet,walkOrbit(request),1/60);
    let previous = pair;
    for (let frame=1;frame<=100;frame++) {
        const k = Math.min(1,frame/36);
        const desired = arc(pair,home,feet,k*k*(3-2*k));
        const next = steady(previous,clearView(deck,feet,desired,home,true),1/60);
        expect(length(sub(previous.eye,next.eye))).toBeLessThan(.6);
        expect(inPicture(next,chest(feet),16/9)).toBe(true);
        previous = next;
    }
    expect(length(sub(previous.eye,home.eye))).toBeLessThan(.01);
});

const talks = [ferry,wayIn,town,roost].flatMap(book => book.visits.flatMap(visit =>
    visit.beats.filter(b => b.caption === 'line').map(b => [book.part,visit.visit,b.id,b.camera])));

it.each(talks)('%s.%s.%s keeps one owner when running, stopping and turning at 60 Hz (%s)', (_part,_visit,_id,shot) => {
    for (const start of [-12,0,4]) {
        const control = cameraOwner();
        control.enter(false,false);
        let last = false, changes = 0;
        for (let i=-20; i<120; i++) {
            if (i === 0 || i === 20 || i === 70) control.enter(false,false);
            const running = i >= start && i < 40, turning = i >= 51 && i < 84;
            const sampled = (i-start)%2 === 0;
            const owner = control.following(1/60,false,(running || turning) && sampled,
                running ? 3.2 : 0,false,i >= 18 && i < 36,i >= 0 && shot === 'follow');
            if (owner !== last) changes++;
            last = owner;
        }
        expect(changes).toBe(1);
        // The next conversation can take the view again once at rest.
        control.enter(false,false);
        expect(control.following(1/60,false,false,0,false,false,false)).toBe(false);
    }
});

it('spots the thin balloon ropes before they fill the picture, on either side of the deck', () => {
    const feet: Point3 = [-3.12,2.102,-1.47];
    for (const side of [-1,1]) {
        const eye: Point3 = [-3.37,3.415,side*2.154];
        const shot = { eye, aim:chest(feet), fov:55 };
        expect(cameraReading(deck,feet,shot,16/9).inside).toBe('balloon rope');
        const safe = clearView(deck,feet,shot,followCamera().update(deck,feet,walkOrbit(request),1/60),false);
        expect(length(sub(eye,safe.eye))).toBeGreaterThan(.16);
    }
});

it('passes under the balloon on Start with room for the lens', () => {
    const feet: Point3 = [-3.14,2.102,-1.47];
    const opening = { eye:[-6.69,3.75,-1.47] as Point3, aim:chest(feet), fov:55 };
    const from = { eye:[-6.35,4.16,1.04] as Point3, aim:[-2.5,3.13,.24] as Point3, fov:55 };
    const rig = followCamera().update(deck,feet,walkOrbit(request),1/60);
    let view = from;
    for (let f=1; f<=432; f++) {
        const old = view;
        view = steady(old,clearView(deck,feet,arc(from,opening,feet,f/432),rig,false),1/60);
        expect(deck.world.depth(view.eye,.15,.3,32)).toBeLessThan(.002);
        expect(length(sub(old.eye,view.eye))).toBeLessThan(.1);
    }
});

it('eases past a head without bouncing up and down while the shoulder comes in', () => {
    const space = { ...deck, deck:false, bodies:[{ name:'orin', feet:[-79.2,0,10.7] as Point3, height:1.58, radius:.28 }] };
    let view = { eye:[-77.14,2.41,9.55] as Point3, aim:[-81.675,.866,10.98] as Point3, fov:59 };
    let last = 0, reversals = 0;
    for (let i=0; i<24; i++) {
        const feet: Point3 = [-81.675,.016,10.98+i*.03];
        const goal = { eye:[-79.66,1.56,feet[2]-.64] as Point3, aim:chest(feet), fov:59 };
        const next = steady(view,clearView(space,feet,goal,goal,true),1/60);
        const tilt = slope(sub(next.aim,next.eye))-slope(sub(view.aim,view.eye));
        if (Math.abs(tilt)>.8 && Math.abs(last)>.8 && tilt*last < 0) reversals++;
        last = tilt;
        view = next;
    }
    expect(reversals).toBeLessThan(3);
});

it('keeps the view above a cliff through the fall and the return to safe footing', async () => {
    const built = readWorld('low');
    const land = worldCollision(built,built.collisionBytes,[]).filter((p: {place:string})=>p.place==='island');
    const space: Space = { world:buildIslandWorld(await loadAmmo(),built.collision,built.collisionBytes,land,[],['way-in']),
        deck:false, bodies:[] };
    const camera = followCamera();
    const orbit = walkOrbit({...request,behind:13.5});
    let previous: ReturnType<typeof steady> | undefined, lost = 0, worst = 0, maxStep = 0, closest = Infinity, inside = 0;
    for (let frame=0; frame<220; frame++) {
        const t = frame/60;
        const feet: Point3 = frame<114 ? [-77+.817*t,-1.4-.7*t-4.9*t*t,57.35+3.404*t] : [-77.69,-.85,54.46];
        const rig = camera.update(space,feet,orbit,1/60);
        const target = clearView(space,feet,rig,rig,true);
        const next = previous ? steady(previous,target,1/60) : target;
        const lens = cameraReading(space,feet,next,16/9);
        if (lens.inside) inside++;
        lost = lens.inView ? 0 : lost+1;
        worst = Math.max(worst,lost);
        closest = Math.min(closest,lens.distance);
        if (previous) maxStep = Math.max(maxStep,length(sub(previous.eye,next.eye)));
        previous = next;
    }
    expect({inside, lost:worst>30, close:closest<1, jump:maxStep>1.2}).toEqual(
        { inside:0, lost:false, close:false, jump:false });
});

it('slides around the outside of the balloon coming back from the islands', () => {
    const feet: Point3 = [4.545,.002,1.187];
    const rig = followCamera().update(deck,feet,walkOrbit(request),1/60);
    let view = { eye:[-3.187,7.493,.895] as Point3, aim:chest(feet), fov:59 };
    for (let i=0; i<110; i++) {
        const next = steady(view,clearView(deck,feet,rig,rig,true),1/60);
        expect(length(sub(next.eye,view.eye))).toBeLessThan(.25);
        expect(cameraReading(deck,feet,next,16/9).inside).toBeNull();
        view = next;
    }
    expect(length(sub(view.eye,rig.eye))).toBeLessThan(.01);
});

it('finds the free shoulder when the boy stands right beside a friend at the bell', () => {
    // Move the pair clear of other scenery for the body-only case.
    const feet: Point3 = [50-2.6554,.0246,.8262];
    const space = { ...deck, deck:false, bodies:[{ name:'rafi', feet:[50-2.43,.098,.64] as Point3, height:1.58, radius:.28 }] };
    const orbit = followCamera();
    let previous: ReturnType<typeof steady> | undefined, worst = 0, hidden = 0;
    for (let i=0; i<120; i++) {
        const desired = orbit.update(space,feet,walkOrbit({...request,behind:-80.82}),1/60);
        const goal = clearView(space,feet,desired,desired,true);
        const next = previous ? steady(previous,goal,1/60) : goal;
        hidden = cameraReading(space,feet,next,16/9).inView ? 0 : hidden+1;
        worst = Math.max(worst,hidden);
        previous = next;
    }
    expect(worst).toBeLessThan(30);
});

it('gets out of the cabin past the jamb when the boy changes direction in the doorway', () => {
    const feet: Point3 = [-.12,.002,.84];
    for (const behind of [52,65,81,90,105,122]) {
        let view = { eye:[-2.739,.332,.989] as Point3, aim:chest(feet), fov:59 };
        const orbit = followCamera();
        let lost = 0, worst = 0;
        for (let f=0; f<60; f++) {
            const aim = walkOrbit({ ...request, behind, tilt:-30 });
            const rig = orbit.update(deck,feet,aim,1/60);
            const next = steady(view,clearView(deck,feet,rig,rig,true),1/60);
            const state = cameraReading(deck,feet,next,16/9);
            lost = state.inView ? 0 : lost+1;
            worst = Math.max(worst,lost);
            expect(state.inside).toBeNull();
            expect(length(sub(view.eye,next.eye))).toBeLessThan(.3);
            view = next;
        }
        expect(worst, String(behind)).toBeLessThan(30);
    }
});

it('cannot climb the tether by adding another lift on every frame at the stern', () => {
    const feet: Point3 = [-5.441,2.102,-1.6748];
    for (const behind of [-40,0,45,90,150]) {
        let view = { eye:[-4.891,5.594,-2.574] as Point3, aim:chest(feet), fov:70 };
        const orbit = followCamera();
        for (let f=0; f<100; f++) {
            const rig = orbit.update(deck,feet,walkOrbit({...request,behind}),1/60);
            view = steady(view,clearView(deck,feet,rig,rig,true),1/60);
            expect(length(sub(view.eye,chest(feet)))).toBeLessThan(4.5);
        }
    }
});

it('does not count a glimpse over the side wall or through the horn as seeing the boy', () => {
    const cases: [Point3,Point3,string][] = [
        [[-2.092,.002,-1.976],[.92,.482,-3.863],'wall.rail.port.3'],
        [[1.181,.002,.605],[-.275,.951,1.514],'wall.horn'],
        [[1.262,.002,-.083],[-.349,.762,1.376],'wall.step.inner']
    ];
    for (const [feet,eye,part] of cases) {
        const hidden = {eye,aim:chest(feet),fov:59};
        const state = cameraReading(deck,feet,hidden,16/9);
        expect(state.behind).toBe(part);
        expect(state.covered).toBeGreaterThan(.9);
        expect(state.inView).toBe(false);
        const orbit = followCamera();
        let view = hidden;
        for (let i=0; i<30; i++) {
            const goal = orbit.update(deck,feet,walkOrbit({...request,behind:-57,tilt:-21}),1/60);
            view = steady(view,clearView(deck,feet,goal,goal,true),1/60);
        }
        expect(cameraReading(deck,feet,view,16/9).inView).toBe(true);
    }
});

// The owner was sent to the front and could not see: the bow view backed
// the lens into the horn's bell, which has no physics shape. Walk the
// sheet's own way from the stairs to the bow rail, and two other lanes.
const bell = { lo:[.248,1.19,.975], hi:[.8,1.83,1.345] };
const bellCorners = [0,1].flatMap(i => [0,1].flatMap(j => [0,1].map(k =>
    [i ? bell.hi[0] : bell.lo[0], j ? bell.hi[1] : bell.lo[1], k ? bell.hi[2] : bell.lo[2]] as Point3)));
it.each([
    ['the sheet way', [[-.5,.002,1.94],[1,.002,1.78],[5.7,.002,1]]],
    ['the middle of the deck', [[-1.2,.002,.3],[2,.002,.45],[5.7,.002,1]]],
    ['the far rail', [[-1,.002,-1.6],[3,.002,-1.5],[5.6,.002,-.9]]]
] as [string,Point3[]][])('keeps the brass horn off the lens on the walk to the bow by %s', (_,way) => {
    const orbit = followCamera();
    let feet = way[0], view: ReturnType<typeof steady> | undefined;
    let nearest = Infinity, lost = 0, worstLost = 0;
    const frame = (stand: boolean) => {
        const goal = bowOrbit(walkOrbit({...request,behind:90}),feet,false,false);
        const rig = orbit.update(deck,feet,goal,1/60);
        const next = view ? steady(view,clearView(deck,feet,rig,rig,true),1/60) : rig;
        if (view) expect(length(sub(next.eye,view.eye))).toBeLessThan(.3);
        view = next;
        const state = cameraReading(deck,feet,view,16/9);
        expect(state.inside, feet.join()).toBeNull();
        expect(state.behind, feet.join()).not.toBe('horn');
        lost = state.inView ? 0 : lost+1;
        worstLost = Math.max(worstLost,lost);
        const corners = bellCorners.filter(p => inPicture(view!,p,16/9)).length;
        const seen = corners > 0;
        // Half the bell or more in the picture: how near is the lens?
        if (corners >= 4) nearest = Math.min(nearest,length(sub([.524,1.5,1.16],view.eye)));
        // At the rail the brass is behind him and out of the picture.
        if (stand) expect(seen).toBe(false);
    };
    for (let leg=1; leg<way.length; leg++) {
        const from = way[leg-1], to = way[leg], steps = Math.ceil(length(sub(to,from))/(2.1/60));
        for (let i=1; i<=steps; i++) {
            feet = [0,1,2].map(k => from[k]+(to[k]-from[k])*i/steps) as Point3;
            frame(false);
        }
    }
    for (let i=0; i<90; i++) frame(i > 45);
    expect(worstLost).toBeLessThan(6);
    // Before, the lens went through the bell here. It now rides over it.
    expect(nearest).toBeGreaterThan(.95);
    // The sky and the islands are ahead of him: the lens looks down the course.
    const ahead = normalize(sub(view!.aim,view!.eye));
    expect(ahead[0]).toBeGreaterThan(.9);
    expect(cameraReading(deck,feet,view!,16/9)).toMatchObject({ inView:true, covered:0 });
});

// Recorded on the ferry (12-cabin, frames 321 to 338): the boy walks into
// the cabin and stops, the lens is still outside the door. It saw him
// from the doorway, stepped behind the starboard doorpost, was brought
// straight back, and did that on every other picture for as long as he
// stood there. One step behind a post on the way in is the most allowed.
it('never shows the boy on every other picture from behind the cabin doorpost', () => {
    const xs = [-3.657,-3.679,-3.693,-3.713,-3.737,-3.766,-3.779,-3.797,-3.808,-3.823,-3.833,-3.847,-3.856,-3.869,-3.879,-3.892,-3.897];
    const zs = [-.816,-.818,-.816,-.816,-.815,-.815,-.814,-.818,-.817,-.822,-.822,-.828,-.829,-.836,-.837,-.846,-.847];
    for (const behind of [-180,-164,-148,-132,164,148]) for (const tilt of [-20,-8,0,10]) {
        for (const start of [[-.616,1.934,.538],[-1,1.2,.9]] as Point3[]) {
            const orbit = followCamera();
            let view = { eye:start, aim:chest([xs[0],.003,zs[0]]), fov:59 };
            let seen = true, hidden = 0, losses = 0, single = 0;
            for (let f=0; f<70; f++) {
                const i = Math.min(f,xs.length-1);
                const feet: Point3 = [xs[i],.002,zs[i]];
                const rig = orbit.update(deck,feet,walkOrbit({ behind, lookYaw:0, tilt, distance:3.5 }),1/60);
                const next = steady(view,clearView(deck,feet,rig,rig,true),1/60);
                expect(length(sub(next.eye,view.eye))).toBeLessThan(.3);
                const state = cameraReading(deck,feet,next,16/9);
                expect(state.inside).toBeNull();
                if (!state.inView) hidden++;
                else if (!seen) {
                    losses++;
                    if (hidden === 1) single++;
                    hidden = 0;
                }
                seen = state.inView;
                view = next;
            }
            const name = [behind,tilt,start[2]].join();
            expect(single, name).toBeLessThan(2);
            expect(losses, name).toBeLessThan(2);
            expect(seen, name).toBe(true);
        }
    }
});
