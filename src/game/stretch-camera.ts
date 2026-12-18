// The walker supplies the requested orbit, including touch, drag and return.
// Solve from the drawn feet, after every physics step for this picture. Never
// smooth a checked eye through the scenery, even on the first frame of a drag.
import type { Point3 } from '../core/child-pose.ts';
import { clamp, dot, lerp, smooth, sub } from '../core/sky/vec.ts';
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

function obstacle(space: Space, a: Point3, b: Point3, radius: number) {
    const {world,deck,bodies} = space;
    const cast = (mask: number) => radius ? world.sweepSphere(a,b,radius,mask) : world.ray(a,b,mask);
    const hit = cast(solid);
    let fraction = hit.fraction;
    let name = hit.hit ? world.infoOf(hit.id)?.part ?? world.tagOf(hit.id) ?? 'solid' : null;
    if (deck) {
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
            if (t === 0 && dot(sub(a,body.feet),sub(b,a)) >= 0) continue;
            fraction = t;
            name = body.name;
        }
    }
    return { fraction, name };
}

export function followCamera() {
    let prior: Orbit | undefined;
    function update(space: Space, feet: Point3, goal: Orbit, dt: number): View {
        const pivot = chest(feet);
        const old = prior ?? goal;
        const probe = (yaw: number, pitch: number) => {
            const end = along(pivot,yaw,pitch,-goal.distance);
            const {fraction} = obstacle(space,pivot,end,.17);
            return { yaw, pitch, distance: fraction === 1 ? goal.distance : Math.max(0,goal.distance*fraction-.06) };
        };
        // Prefer a small lift or the same side to a reversal at a post.
        // Only search when the requested path would crop the boy.
        let best = probe(goal.yaw,goal.pitch);
        const cost = (p: typeof best) =>
            1200*Math.max(0,minArm-p.distance) + 48*Math.max(0,comfortable-p.distance) +
            Math.abs(turn(p.yaw-goal.yaw)) + .65*Math.abs(turn(p.yaw-old.yaw)) +
            1.2*Math.abs(p.pitch-goal.pitch) + .4*Math.abs(p.pitch-old.pitch);
        if (best.distance < comfortable) {
            const consider = (p: typeof best) => { if (cost(p) < cost(best)) best = p; };
            consider(probe(old.yaw,old.pitch));
            for (const offset of [0,20,-20,45,-45,75,-75,105,-105,145,-145,180]) {
                if (Math.abs(offset) > cost(best)) break;
                for (const pitch of [goal.pitch, 6, 32, 46]) consider(probe(goal.yaw+offset,pitch));
            }
        }
        const yawStep = Math.min(8,180*dt), tiltStep = Math.min(4,95*dt);
        const yaw = old.yaw+clamp(turn(best.yaw-old.yaw),-yawStep,yawStep);
        const pitch = old.pitch+clamp(best.pitch-old.pitch,-tiltStep,tiltStep);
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
        const distance = prior ? Math.min(next.distance,old.distance+dt*3.2) : next.distance;
        const eye = along(pivot,next.yaw,next.pitch,-distance);
        // Widen in confined spaces. Do not raise the aim outside the
        // available picture when a wall shortens the arm.
        const fov = Math.max(goal.fov,Math.min(78,2*Math.atan(1.01/distance)/rad));
        const lift = Math.min(goal.lift, Math.max(0,(distance-1.7)*.38));
        prior = { ...next, yaw:turn(next.yaw), distance, fov, lift };
        return { eye, aim:[pivot[0],pivot[1]+lift,pivot[2]], fov };
    }
    return { update, reset() { prior = undefined; } };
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
