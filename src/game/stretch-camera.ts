// The walker supplies the requested orbit, including touch, drag and return.
// Solve from the drawn feet, after every physics step for this picture. Never
// smooth a checked eye through the scenery, even on the first frame of a drag.
import type { Point3 } from '../core/child-pose.ts';
import { clamp, cross, dot, length, lerp, lerp3, normalize, smooth, sub } from '../core/sky/vec.ts';
import type { MorningWorld } from './morning/island-world.mjs';
import type { View } from './stretch-views.ts';

export type Body = { name: string; feet: Point3; radius: number; height: number };
export type Space = { world: MorningWorld; deck: boolean; bodies: Body[] };
export type Orbit = { yaw: number; pitch: number; distance: number; fov: number; lift: number };
const rad = Math.PI / 180;
const minArm = 1.05, comfortable = 2.3;
// Ammo groups STATIC, FERRY, TRELLIS, DOCK, CAMERA_ONLY and THIN. The tall
// jump guards are WALK_ONLY. Check only the actual rail beneath those.
const solid = 1 | 2 | 8 | 16 | 32 | 64, guard = 128;
export const turn = (a: number) => a - 360 * Math.round(a / 360);
export const chest = ([x,y,z]: Point3): Point3 => [x,y+.85,z];
export const bearing = (v: readonly number[]) => Math.atan2(v[0],v[2])/rad;
export const slope = (v: readonly number[]) => Math.atan2(-v[1], Math.hypot(v[0],v[2]))/rad;
export function along(p: Point3, yaw: number, pitch: number, reach: number): Point3 {
    const flat = reach*Math.cos(pitch*rad);
    return [p[0]+flat*Math.sin(yaw*rad), p[1]-reach*Math.sin(pitch*rad), p[2]+flat*Math.cos(yaw*rad)];
}

// Parameter at which a segment enters a moving body, limited to its height.
// The collision world's person at the helm does not move with the captain.
function bodyHit(a: Point3, b: Point3, body: Body, margin: number) {
    const [x,y,z] = sub(a,body.feet), [u,v,w] = sub(b,a);
    const r = body.radius + margin, h = body.height + margin;
    const d = u*u+w*w, k = x*u+z*w, c = x*x+z*z-r*r;
    const disc = k*k-d*c;
    if (disc < 0 || (!d && c > 0) || (!v && (y < -margin || y > h))) return 1;
    const first = d ? (-k-Math.sqrt(disc))/d : 0;
    const last = d ? (-k+Math.sqrt(disc))/d : 1;
    const bottom = v ? (-margin-y)/v : 0, top = v ? (h-y)/v : 1;
    const enter = Math.max(0, first, Math.min(bottom,top));
    return enter < Math.min(1,last,Math.max(bottom,top)) ? enter : 1;
}

// ferry.tethers has no physics shape. Measure the end rings of each
// rope on the visible ferry. Shearing by height turns the slanted rope
// into a vertical cylinder for the same finite segment test as a coat.
const ropes = [-1,1].flatMap(side => [
    [-5.4,-10.054,5.643,1.787],[-4.5,-8.119,5.619,2.067],
    [-3.7,-5.998,5.586,2.092],[-2.85,-3.891,5.563,1.848]
].map(([x,top,y,z]) => {
    const height = y-1.267, dx = (top-x)/height, dz = side*(z-2.46)/height;
    const rope: Body = { name:'balloon rope', feet:[x,1.267,side*2.46], height, radius:.033 };
    const shear = ([u,h,v]: Point3): Point3 => [u-dx*(h-1.267),h,v-dz*(h-1.267)];
    return (a: Point3, b: Point3, radius: number) => bodyHit(shear(a),shear(b),rope,radius*1.2);
}));
function ropeHit(a: Point3, b: Point3, radius: number) {
    if (Math.min(a[0],b[0]) > -2.5 || Math.max(a[1],b[1]) < 1 ||
        Math.max(Math.abs(a[2]),Math.abs(b[2])) < 1.5) return 1;
    let fraction = 1;
    for (const hit of ropes) fraction = Math.min(fraction,hit(a,b,radius));
    return fraction;
}

// The horn's bell has no physics shape and its post stops at 1.59 m, so
// the bow view could back the lens into the brass. Measured on the
// visible ferry: x .248 to .8, y 1.19 to 1.83, z .975 to 1.345.
const hornBell: Body = { name:'horn', feet:[.524,1.14,1.16], radius:.33, height:.74 };
const hornCentre: Point3 = [.524,1.5,1.16];
const hornCorners = [.248,.8].flatMap(x => [1.19,1.83].flatMap(y => [.975,1.345].map(z => [x,y,z] as Point3)));
// Brass a forearm from the lens fills the picture even beside the line
// to the boy. Count it once a good part of the bell is in the picture
// that near. Further off, a horn at the edge of the frame is just the horn.
function crowding(space: Space, pivot: Point3, eye: Point3, fov: number) {
    if (!space.deck) return 0;
    const near = length(sub(hornCentre,eye));
    if (near >= 1.25) return 0;
    const view = { eye, aim:pivot, fov };
    return hornCorners.filter(p => inPicture(view,p,16/9)).length > 2 ? 1.25-near : 0;
}

// The follow lens passes the horn whenever the boy walks by it. Give it
// a dome to ride over while the brass is ahead of the lens, low at the
// rim so the rise starts gently. Brass behind the lens is out of the
// picture, and at the horn itself the lens works round it as before.
function overHorn(space: Space, pivot: Point3, eye: Point3) {
    if (!space.deck) return false;
    const flat = (p: Point3) => Math.hypot(p[0]-hornCentre[0],p[2]-hornCentre[2]);
    const rim = clamp(flat(pivot)-.9,0,1.1);
    const r = rim ? flat(eye)/rim : 1;
    if (r >= 1) return false;
    const to = sub(hornCentre,eye), look = sub(pivot,eye);
    const ahead = clamp(4*dot(to,look)/(length(to)*length(look) || 1),0,1);
    return eye[1] < lerp(1,2.6-r*r,smooth(ahead));
}

function obstacle(space: Space, a: Point3, b: Point3, radius: number) {
    const {world,deck,bodies} = space;
    const cast = (mask: number) => radius ? world.sweepSphere(a,b,radius,mask) : world.ray(a,b,mask);
    const hit = cast(solid);
    let fraction = hit.fraction;
    let name = hit.hit ? world.infoOf(hit.id)?.part ?? world.tagOf(hit.id) ?? 'solid' : null;
    if (deck) {
        const rope = ropeHit(a,b,radius);
        if (rope < fraction) {
            fraction = rope;
            name = 'balloon rope';
        }
        const bell = bodyHit(a,b,hornBell,radius);
        if (bell < fraction) {
            fraction = bell;
            name = 'horn';
        }
        const edge = cast(guard);
        if (edge.hit && edge.fraction < fraction) {
            const part = world.infoOf(edge.id)?.part ?? 'rail';
            const [x,y] = edge.point;
            const base = part.includes('step.') ? clamp(-x / 2.42,0,1)*2.1 :
                part.includes('helm') || x < -2.42 ? 2.1 : 0;
            if (y < base+1.08+radius && y > base-.15) {
                fraction = edge.fraction;
                name = part;
            }
        }
    }
    for (const body of bodies) {
        const t = bodyHit(a,b,body,radius);
        if (t < fraction) {
            // An actor can lean into the boy. Allow the camera to leave
            // an overlapping margin, never to travel through the actor.
            // Moving up a coat is still inside it. Only the horizontal
            // distance to its axis tells us which shoulder is outside.
            if (t === 0 && (a[0]-body.feet[0])*(b[0]-a[0]) +
                (a[2]-body.feet[2])*(b[2]-a[2]) >= 0) continue;
            fraction = t;
            name = body.name;
        }
    }
    return { fraction, name };
}

// The walker can render twice between physics ticks. A draw with no
// input sample is not a release. Give steering the rest of this beat,
// carrying it over a beat boundary until the walker actually rests.
export function cameraOwner() {
    let player = false, quiet = 0, help = false;
    function enter(title: boolean, continuing: boolean) {
        if (title) quiet = 0;
        help = false;
        player = !title && (quiet > 0 || continuing);
        return player;
    }
    function following(dt: number, title: boolean, steering: boolean, speed: number,
        release: boolean, reminder: boolean, childShot: boolean) {
        if (title) return false;
        const active = steering || speed > .08;
        quiet = active ? .18 : Math.max(0,quiet-dt);
        // A fresh reminder can borrow an idle view once. Dropping the
        // steering sample during an interrupted reminder cannot restart it.
        if (reminder && !help && !quiet) player = false;
        help = reminder;
        if (quiet || release) player = true;
        return player || childShot;
    }
    return { enter, following };
}

// One holder for the view. The stage places the lens once for each
// picture. From then until that picture is drawn, anything else that
// tries to move it is refused and counted, for the readout and the tests.
const placing = ['setPosition','setLocalPosition','lookAt','setRotation','setLocalRotation',
    'setEulerAngles','setLocalEulerAngles','translate','translateLocal','rotate','rotateLocal'];
export function soleHolder(lens: object) {
    const target = lens as Record<string, unknown>;
    const own = new Map<string, PropertyDescriptor | undefined>();
    let mine = false, armed = false, refused = 0, last = '';
    for (const name of placing) {
        const original = target[name];
        if (typeof original !== 'function') continue;
        own.set(name,Object.getOwnPropertyDescriptor(target,name));
        Object.defineProperty(target,name,{ configurable:true, writable:true,
            value(this: unknown, ...args: unknown[]) {
                if (mine || !armed) return original.apply(this,args);
                refused++;
                last = name;
            } });
    }
    return {
        /** The owner's placement for this picture. */
        place(set: () => void) {
            mine = true;
            try { set(); } finally { mine = false; }
            armed = true;
        },
        /** That picture is on screen. Other modes may use the lens between pictures. */
        drawn() { armed = false; },
        state: () => ({ refused, last }),
        release() {
            for (const [name,descriptor] of own) {
                if (descriptor) Object.defineProperty(target,name,descriptor);
                else delete target[name];
            }
            own.clear();
            armed = false;
        }
    };
}

// A caption can name a place the picture leaves out. The card may ask
// to see it. It never moves the lens: the stage reads the newest ask on
// its next draw and decides. An ask not repeated is forgotten.
export type Sight = { name: string; at: Point3; radius: number };
const asks = new WeakMap<object, Sight>();
export function askSight(lens: object, sight: Sight | null) {
    if (sight) asks.set(lens,sight);
    else asks.delete(lens);
}
export function takeSight(lens: object) {
    const sight = asks.get(lens);
    asks.delete(lens);
    return sight;
}

// What the follow view should also hold: the place a line names, or the
// head of whoever is talking nearby. One at a time. It eases in and out,
// and a drag always wins. Steering declines a place. While he steers, a
// talker comes in only for a small turn, and slowly, because the keys
// walk the way the picture faces. Once he walks away from them the view
// is his for the rest of that line.
export type Subject = { key: string; at: Point3; radius: number; person: boolean };
/** How far the player's own view would have to turn for each, and his distance to the talker. */
export type Turns = { place: number; talk: number; gap: number };
/** While he steers: the most a talker may need the view to turn, to come in and to stay in. */
export const steerTurn = 60, steerKeep = 75;
export function sightHold() {
    let key = '', weight = 0, gone = 0, kept: Subject | undefined;
    let noPlace = '', noTalk = '', near = '', nearest = Infinity, steered = 0;
    return {
        update(dt: number, place: Subject | undefined, talker: Subject | undefined,
            steering: boolean, looking: boolean, turns: Turns = { place:0, talk:0, gap:0 }) {
            if (place && (steering || looking)) noPlace = place.key;
            if (talker && looking) noTalk = talker.key;
            steered = steering ? steered+dt : 0;
            // Walking away: a metre further from them than he has been while steering.
            if ((talker?.key ?? '') !== near) {
                near = talker?.key ?? '';
                nearest = turns.gap;
            }
            nearest = steering ? Math.min(nearest,turns.gap) : turns.gap;
            if (talker && steering && turns.gap > nearest+1) noTalk = talker.key;
            const ask = place && place.key !== noPlace ? place : talker && talker.key !== noTalk ? talker : undefined;
            const swing = ask && ask === place ? turns.place : turns.talk;
            // The walker's own view settles behind him a moment after he sets
            // off, so a talker already in keeps that moment before it is judged.
            const holding = !!ask && ask.key === key && weight > 0;
            const most = !steering ? Infinity : !holding ? steerTurn : steered > .6 ? steerKeep : Infinity;
            if (ask && swing < most) {
                gone = 0;
                key = ask.key;
                kept = ask;
            } else if ((gone += dt) > .25 || place || talker) key = '';
            const slow = steering && !looking;
            const easeIn = slow ? Math.max(1.5,swing/40) : Math.max(.7,swing/90);
            weight = key ? Math.min(1,weight+dt/easeIn) : Math.max(0,weight-dt/(slow ? .9 : .45));
            if (!weight && !key) kept = undefined;
            return { subject:weight ? kept : undefined, weight:smooth(weight) };
        },
        reset() {
            key = noPlace = noTalk = near = '';
            weight = gone = steered = 0;
            nearest = Infinity;
            kept = undefined;
        }
    };
}

const wide = (fov: number) => Math.atan(Math.tan(fov*rad/2)*16/9)/rad;
// Turn the follow orbit only as far as the pair needs: the boy stays the
// pivot and low in the picture, the subject comes in beside or above him.
// Yaw, pitch and reach all move continuously with where he stands.
export function sightOrbit(ordinary: Orbit, feet: Point3, subject: Subject, weight: number): Orbit {
    const pivot = chest(feet), to = sub(subject.at,pivot);
    const flat = Math.hypot(to[0],to[2]);
    if (weight <= 0 || flat < .3) return ordinary;
    const gap = turn(bearing(to)-ordinary.yaw), side = Math.sign(gap) || 1;
    // Someone talking stands off his shoulder, so his head never covers
    // theirs. Close beside him that takes a wider turn: their middle
    // stays at least .45 m to the side of his, as seen from the lens.
    const clear = subject.person ? Math.asin(Math.min(1,.45/flat))/rad : 0;
    const least = subject.person ? Math.max(16,clear) : 0;
    const most = subject.person ? Math.max(34,least) : .5*wide(ordinary.fov);
    const rest = clamp(Math.abs(gap),least,most);
    const yaw = ordinary.yaw+gap-side*rest;
    // Top to bottom, the boy's chest and the subject must both fit.
    const room = ordinary.fov-6;
    const span = (pitch: number, reach: number) => {
        const out = flat+reach*Math.cos(pitch*rad), up = to[1]-reach*Math.sin(pitch*rad);
        return pitch+Math.atan2(up,out)/rad + Math.atan(.5/reach)/rad +
            Math.atan(subject.radius/Math.hypot(out,up))/rad;
    };
    let pitch = ordinary.pitch, reach = ordinary.distance, fov = ordinary.fov;
    if (span(pitch,reach) > room) {
        let low = -10, high = pitch;
        if (span(low,reach) > room) {
            pitch = low;
            let near = reach, far = 9;
            if (span(pitch,far) > room) {
                reach = far;
                fov = Math.min(72,span(pitch,reach)+6);
            } else {
                for (let i=0; i<12; i++) {
                    const mid = (near+far)/2;
                    if (span(pitch,mid) > room) near = mid;
                    else far = mid;
                }
                reach = far;
            }
        } else {
            for (let i=0; i<12; i++) {
                const mid = (low+high)/2;
                if (span(mid,reach) > room) high = mid;
                else low = mid;
            }
            pitch = low;
        }
    }
    return { yaw:ordinary.yaw+turn(yaw-ordinary.yaw)*weight, pitch:lerp(ordinary.pitch,pitch,weight),
        distance:lerp(ordinary.distance,reach,weight), fov:lerp(ordinary.fov,fov,weight),
        lift:ordinary.lift*(1-weight) };
}

// Aim between the two from wherever the checked eye ended up. If both
// cannot fit, the boy stays in and the subject comes as far in as it can.
export function sightAim(view: View, feet: Point3, subject: Subject, weight: number): View {
    if (weight <= 0) return view;
    const pivot = chest(feet);
    const b = sub(pivot,view.eye), s = sub(subject.at,view.eye), a = sub(view.aim,view.eye);
    const boy = Math.atan(.5/length(b))/rad+3, far = Math.atan(subject.radius/length(s))/rad+3;
    const share = (gap: number, half: number) => {
        const size = Math.abs(gap);
        if (size < .01) return 0;
        const most = (half-boy)/size, least = 1-(half-far)/size;
        return least > most ? clamp(most,0,1) : clamp(.5,Math.max(0,least),Math.min(1,most));
    };
    const pan = turn(bearing(s)-bearing(b)), tip = slope(s)-slope(b);
    const yaw = bearing(b)+pan*share(pan,wide(view.fov)), pitch = slope(b)+tip*share(tip,view.fov/2);
    const aim = along(view.eye,bearing(a)+turn(yaw-bearing(a))*weight,lerp(slope(a),pitch,weight),length(b));
    return { ...view, aim };
}

export function followCamera() {
    let prior: Orbit | undefined, ledge: number | undefined, lastHeight = 0;
    function update(space: Space, feet: Point3, goal: Orbit, dt: number): View {
        const pivot = chest(feet);
        const old = prior ?? goal;
        // A missed jump can carry the feet twenty metres below the
        // island before the walker returns to its last footing. Stay
        // above the edge and look down. A slope or ordinary landing
        // releases the height as soon as the quick descent finishes.
        if (!space.deck && prior && dt > 0 && lastHeight-feet[1] > 3.8*dt) ledge ??= lastHeight;
        else if (dt > 0) ledge = undefined;
        lastHeight = feet[1];
        if (ledge !== undefined && ledge > feet[1]+.15) {
            const drop = ledge-feet[1];
            const eye = along(pivot,old.yaw,0,Math.min(-.5,-old.distance+drop*1.3));
            eye[1] = ledge+2.2;
            return { eye, aim:pivot, fov:Math.max(64,goal.fov) };
        }
        const probe = (yaw: number, pitch: number) => {
            const end = along(pivot,yaw,pitch,-goal.distance);
            const {fraction} = obstacle(space,pivot,end,.17);
            return { yaw, pitch, distance: fraction === 1 ? goal.distance : Math.max(0,goal.distance*fraction-.06) };
        };
        // Prefer a small lift or the same side to a reversal at a post.
        // Only search when the requested path would crop the boy.
        let best = probe(goal.yaw,goal.pitch);
        const crowd = (p: typeof best) =>
            crowding(space,pivot,along(pivot,p.yaw,p.pitch,-Math.max(minArm,p.distance)),goal.fov);
        const cost = (p: typeof best) =>
            1200*Math.max(0,minArm-p.distance) + 48*Math.max(0,comfortable-p.distance) +
            Math.abs(turn(p.yaw-goal.yaw)) + .65*Math.abs(turn(p.yaw-old.yaw)) +
            1.2*Math.abs(p.pitch-goal.pitch) + .4*Math.abs(p.pitch-old.pitch) + 150*crowd(p);
        const cut = best.distance < goal.distance;
        if (best.distance < comfortable || crowd(best)) {
            const consider = (p: typeof best) => { if (cost(p) < cost(best)) best = p; };
            consider(probe(old.yaw,old.pitch));
            for (const offset of [0,20,-20,45,-45,75,-75,105,-105,145,-145,180]) {
                if (Math.abs(offset) > cost(best)) break;
                for (const pitch of [goal.pitch, 6, 32, 46]) consider(probe(goal.yaw+offset,pitch));
            }
        }
        const yawStep = Math.min(8,180*dt), tiltStep = Math.min(4,95*dt);
        const yaw = old.yaw+clamp(turn(best.yaw-old.yaw),-yawStep,yawStep);
        let pitch = old.pitch+clamp(best.pitch-old.pitch,-tiltStep,tiltStep);
        // On the way down a stair the steps behind him rise into the arm
        // a little every picture. A whole tilt step and then a wait made
        // the eye jolt up and sink with him by turns. When the arm has to
        // tilt up past a cut on its own bearing, and nobody asked for a
        // higher view, tilt only as far as the full arm is clear again.
        if (prior && cut && goal.pitch <= old.pitch && pitch > old.pitch && Math.abs(turn(yaw-old.yaw)) < .001) {
            const clear = (p: number) => probe(yaw,p).distance >= goal.distance;
            if (!clear(old.pitch) && clear(pitch)) {
                let low = old.pitch, high = pitch;
                for (let i=0; i<7; i++) {
                    const mid = (low+high)/2;
                    if (clear(mid)) high = mid;
                    else low = mid;
                }
                pitch = high;
            }
        }
        let next = prior ? probe(yaw,pitch) : best;
        if (next.distance < minArm) {
            // At a corner the short arc can be closed. Test both shoulders
            // before leaving the old bearing, including a level doorway.
            for (const angle of [old.yaw, old.yaw+yawStep, old.yaw-yawStep]) {
                for (const tilt of [old.pitch,old.pitch+tiltStep,old.pitch-tiltStep]) {
                    const side = probe(angle,clamp(tilt,-12,48));
                    if (side.distance > next.distance) next = side;
                }
            }
            if (next.distance < minArm && best.distance > next.distance) next = best;
        }
        const distance = Math.max(minArm,prior ? Math.min(next.distance,old.distance+dt*3.2) : next.distance);
        const eye = along(pivot,next.yaw,next.pitch,-distance);
        // Widen in confined spaces. Do not raise the aim outside the
        // available picture when a wall shortens the arm.
        const fov = Math.max(goal.fov,Math.min(78,2*Math.atan(1.01/distance)/rad));
        const lift = Math.min(goal.lift, Math.max(0,(distance-1.7)*.38));
        prior = { ...next, yaw:turn(next.yaw), distance, fov, lift };
        return { eye, aim:[pivot[0],pivot[1]+lift,pivot[2]], fov };
    }
    return { update, reset() { prior = undefined; ledge = undefined; } };
}

export function walkOrbit(request: { behind: number; lookYaw: number; tilt: number; distance: number }): Orbit {
    // Use the same signed mouse and touch requests. Bound the combined
    // orbit per picture above, even for many pointer events in one tick.
    return { yaw:turn(request.behind+request.lookYaw), pitch:clamp(18+request.tilt,-12,46),
        distance:request.distance, fov:59, lift:0 };
}

// +X is the ship's course. Start opening the view on the approach, before
// the bow trigger can fire. A drag or a walk back always wins.
export function bowOrbit(ordinary: Orbit, feet: Point3, arrival: boolean, looking: boolean): Orbit {
    const gap = turn(90-ordinary.yaw);
    if (looking || (!arrival && Math.abs(gap) >= 90)) return ordinary;
    const weight = arrival ? 1 : smooth((feet[0]-1.1)/2.05)*smooth((90-Math.abs(gap))/40);
    return { yaw:ordinary.yaw+gap*weight, pitch:lerp(ordinary.pitch,16,weight),
        distance:lerp(ordinary.distance,Math.max(4,ordinary.distance),weight),
        fov:lerp(ordinary.fov,62,weight), lift:.77*weight };
}

// Interpolate round the boy, not along a chord through his head. Derive
// the look from two directions, so changing the distance to a landmark
// cannot make its first frame take over the entire blend.
export function arc(from: View, to: View, feet: Point3, t: number): View {
    if (t <= 0) return from;
    if (t >= 1) return to;
    const pivot = chest(feet);
    const a = sub(pivot,from.eye), b = sub(pivot,to.eye);
    const u = sub(from.aim,from.eye), v = sub(to.aim,to.eye);
    const pan = turn(bearing(b)-bearing(a));
    const eye = along(pivot,bearing(a)+pan*t,lerp(slope(a),slope(b),t),-lerp(length(a),length(b),t));
    // Turn the look with the arm. At either end it may be aimed off
    // centre, for example at the speaker on the boy's left.
    const offA = turn(bearing(u)-bearing(a)), offB = turn(bearing(v)-bearing(b));
    const yaw = bearing(a)+pan*t+lerp(offA,offB,t);
    const aim = along(eye,yaw,lerp(slope(u),slope(v),t),lerp(length(u),length(v),t));
    return { eye, aim, fov:lerp(from.fov,to.fov,t) };
}

// Cover slow draws with several physics steps, a suddenly blocked shoulder,
// or a shot interrupted part way through. Clamp the combined angular step.
export function steady(previous: View, goal: View, dt: number): View {
    const next = goal instanceof CameraMove ? goal.step(previous,dt) : goal;
    const a = sub(previous.aim,previous.eye), b = sub(next.aim,next.eye);
    const yaw = turn(bearing(b)-bearing(a)), pitch = slope(b)-slope(a);
    const step = Math.min(9,235*dt), delta = Math.hypot(yaw,pitch);
    if (delta <= step) return next;
    const aim = along(next.eye,bearing(a)+yaw*step/delta,slope(a)+pitch*step/delta,length(b));
    return { ...next, aim };
}

export function inPicture(view: View, point: Point3, aspect: number) {
    const ray = sub(point,view.eye);
    const axis = normalize(sub(view.aim,view.eye));
    const right = normalize([-axis[2],0,axis[0]]);
    const half = dot(ray,axis)*Math.tan(view.fov*rad/2);
    return half > 0 && Math.abs(dot(ray,right)) < half*aspect && Math.abs(dot(ray,cross(right,axis))) < half;
}

export function inside(space: Space, eye: Point3, feet: Point3) {
    const body = [{ name:'child', feet, height:1.46, radius:.29 }, ...space.bodies]
        .find(b=>bodyHit(eye,eye,b,.06) === 0);
    if (body) return body.name;
    if (space.deck && bodyHit(eye,eye,hornBell,.1) === 0) return 'horn';
    if (space.deck && ropeHit(eye,eye,.08) === 0) return 'balloon rope';
    if (space.deck && eye[1] > 3.8 && space.world.depth(eye,.16,.32,32) > .001) return 'balloon';
    if (space.world.depth(eye,.075,.15,solid) <= .001) return null;
    const hit = obstacle(space,chest(feet),eye,.08);
    return hit.name ?? 'solid';
}

// A cut needs a safe endpoint immediately. A blend needs the path too.
// Only the view fields are public, so a probe cannot get at physics.
class CameraMove implements View {
    eye: Point3;
    aim: Point3;
    fov: number;
    #space: Space;
    #feet: Point3;
    #follow: boolean;

    constructor(space: Space, feet: Point3, wanted: View, fallback: View, following: boolean) {
        this.#space = space;
        this.#feet = feet;
        this.#follow = following;
        const safe = this.adjust(wanted) ?? fallback;
        this.eye = safe.eye;
        this.aim = safe.aim;
        this.fov = safe.fov;
    }

    private adjust(view: View): View | undefined {
        const pivot = chest(this.#feet);
        const reach = length(sub(view.eye,pivot));
        if (reach < minArm) return;
        const occupied = inside(this.#space,view.eye,this.#feet) ??
            (this.#follow && overHorn(this.#space,pivot,view.eye) ? 'horn' : null);
        if (!occupied && !this.#follow) return view;
        const hit = obstacle(this.#space,pivot,view.eye,.14);
        if (!occupied && !hit.name) return view;
        // Follow the lower surface of the balloon. A fixed vertical
        // offset would make the lens bounce each time contact resumed.
        const direction = occupied === 'balloon' ? -1 : 1;
        const raised = (h: number): Point3 => [view.eye[0],view.eye[1]+direction*h,view.eye[2]];
        const clear = (eye: Point3) => !inside(this.#space,eye,this.#feet) &&
            (!this.#follow || !overHorn(this.#space,pivot,eye) && !obstacle(this.#space,pivot,eye,.14).name);
        let low = 0;
        for (const height of [.32,.72,1.25,1.9]) {
            if (clear(raised(height))) {
                let high = height;
                for (let i=0; i<6; i++) {
                    const mid = (low+high)/2;
                    if (clear(raised(mid))) high = mid;
                    else low = mid;
                }
                const eye = raised(high);
                return { ...view, eye, aim:this.#follow ? pivot : view.aim };
            }
            low = height;
        }
        const safe = hit.fraction*reach-.04;
        if (!hit.name || safe < minArm) return;
        const eye: Point3 = [...lerp3(pivot,view.eye,safe/reach)];
        return { eye, aim:pivot, fov:Math.max(view.fov,Math.min(78,2*Math.atan(1.01/safe)/rad)) };
    }

    step(previous: View, dt: number): View {
        const pivot = chest(this.#feet);
        const pan = Math.abs(turn(bearing(sub(pivot,this.eye))-bearing(sub(pivot,previous.eye))));
        const limit = Math.min(.78,14*dt);
        const move = length(sub(previous.eye,this.eye));
        const fraction = Math.min(1,limit/Math.max(.001,move),Math.min(8,210*dt)/Math.max(.01,pan));
        const goal = { eye:this.eye, aim:this.aim, fov:this.fov };
        const path = arc(previous,goal,this.#feet,fraction);
        const adjusted = fraction === 1 ? goal : this.adjust(path);
        // A lift on an intermediate point mustn't lengthen the orbit.
        // Otherwise each new step starts from the previous lift and the
        // eye can climb a rope indefinitely while the player stands still.
        const span = Math.max(length(sub(previous.eye,pivot)),length(sub(goal.eye,pivot)));
        const safe = adjusted && length(sub(adjusted.eye,pivot)) <= span+.0001 ? adjusted : goal;
        // The player can round a door faster than the lens. Aiming
        // straight at the requested shoulder then traps the eye on the
        // wrong side of the jamb. Seek a point seen from both sides.
        const sees = (p: Point3) => obstacle(this.#space,p,pivot,0).fraction >= .96;
        const seen = !this.#follow || sees(previous.eye);
        const round = (keep: boolean): View | undefined => {
            const yaw = bearing(sub(goal.eye,previous.eye));
            for (const radius of [.55,1,1.6,2.4,3.5]) {
                for (const pitch of [0,-40,40]) for (const offset of [0,30,-30,60,-60,90,-90,120,-120,150,-150,180]) {
                    // With the boy in sight there is no call to back away from the goal.
                    if (keep && Math.abs(offset) > 90) continue;
                    const corner = along(previous.eye,yaw+offset,pitch,radius);
                    if (length(sub(corner,pivot)) < minArm ||
                        obstacle(this.#space,previous.eye,corner,.055).name ||
                        obstacle(this.#space,pivot,corner,.06).name) continue;
                    const eye: Point3 = [...lerp3(previous.eye,corner,Math.min(1,limit/radius))];
                    if (!inside(this.#space,eye,this.#feet) && length(sub(eye,pivot)) >= minArm && (!keep || sees(eye)))
                        return { eye, aim:pivot, fov:path.fov };
                }
            }
        };
        if (!seen && obstacle(this.#space,previous.eye,goal.eye,.045).name) {
            const way = round(false);
            if (way) return way;
        }
        // The step below can carry a lens that sees him behind a doorpost.
        // The search above then brought it straight back, and the two
        // took turns: the boy showed on every other picture. Keep him in
        // sight on the way instead, or wait where he can be seen. A thin
        // post the lens can pass in a few pictures is still crossed once.
        const kept = (next: View): View => {
            if (!this.#follow || !seen || sees(next.eye)) return next;
            const way = round(true);
            if (way) return way;
            const waits = length(sub(previous.eye,pivot)) >= minArm && !inside(this.#space,previous.eye,this.#feet);
            return !waits || length(sub(goal.eye,previous.eye)) <= 3*limit && sees(goal.eye) ? next :
                { eye:previous.eye, aim:pivot, fov:path.fov };
        };
        const step = length(sub(safe.eye,previous.eye));
        if (step <= limit) return kept(safe);
        // An obstacle can force a larger correction than one frame can
        // travel. Validate the intermediate eye too, even on a long tick.
        let eye: Point3 = [...lerp3(previous.eye,safe.eye,limit/step)];
        const free = (p: Point3) => length(sub(p,pivot)) >= minArm && !inside(this.#space,p,this.#feet) &&
            !(this.#follow && overHorn(this.#space,pivot,p));
        if (!free(eye)) {
            // The corrected endpoint can be on the far side of the
            // balloon. Slide around its surface, keeping the same speed
            // budget even if this frame has to travel sideways.
            const dir = sub(goal.eye,previous.eye), yaw = bearing(dir);
            let remaining = Infinity;
            for (const pitch of [slope(dir),0,-36,36,70,-70]) {
                for (const offset of [0,45,-45,90,-90,180]) {
                    const p = along(previous.eye,yaw+offset,pitch,limit);
                    const distance = length(sub(goal.eye,p));
                    if (distance < remaining && free(p)) {
                        eye = p;
                        remaining = distance;
                    }
                }
            }
            if (!Number.isFinite(remaining)) return free(previous.eye) ? previous : safe;
        }
        return kept({ eye, aim:this.#follow ? pivot : path.aim, fov:path.fov });
    }
}

export function clearView(space: Space, feet: Point3, wanted: View, fallback: View, following: boolean): View {
    return new CameraMove(space,feet,wanted,fallback,following);
}

// Query only on request. The caller gets a snapshot with no references
// into the shot sheet, scene graph, camera controller or physics world.
export function cameraReading(space: Space, at: Point3, view: View, aspect: number) {
    const centre = chest(at);
    const right = normalize([view.eye[2]-view.aim[2],0,view.aim[0]-view.eye[0]]);
    let blocked = 0, visible = 0, samples = 0;
    let behind: string | null = null;
    for (const h of [.84,1.28,1.07,.54,.2]) for (const width of [0,-.14,.14]) {
        const p: Point3 = [at[0]+right[0]*width,at[1]+h,at[2]+right[2]*width];
        const hit = obstacle(space,view.eye,p,0);
        if (hit.name && hit.fraction < .985) {
            blocked++;
            behind ??= hit.name;
        } else if (inPicture(view,p,aspect)) visible++;
        samples++;
    }
    return {
        // A glimpse of one row (for example just the crown above a
        // rail) isn't enough to tell what the boy is doing.
        inside:inside(space,view.eye,at), behind, inView:visible>3, covered:blocked/samples,
        visible:visible/samples, distance:length(sub(centre,view.eye)),
        frame:space.deck ? 'ferry' : 'world', eye:[...view.eye], aim:[...view.aim], fov:view.fov
    };
}
