import type { Point3 } from '../core/child-pose.ts';
import { clamp, clamp01, dot, length, lerp3, scale, sub } from '../core/sky/vec.ts';
import type { FerryWalk } from '../parts/ferry/walk.ts';

export type Mark = { position: Point3; yaw: number; via?: Point3[] };

// A player walking up to the horn or the wheel has already covered part
// of the checked path. Join the closest leg without replaying earlier legs.
function remaining(from: Point3, start: Point3, route: Point3[]) {
    let first = 0, best = Infinity;
    for (const [i, end] of route.entries()) {
        const leg = sub(end, start);
        const fraction = clamp01(dot(sub(from, start), leg) / (dot(leg, leg) || 1));
        const distance = length(sub(from, lerp3(start, end, fraction)));
        if (distance <= best) {
            first = i;
            best = distance;
        }
        start = end;
    }
    return route.slice(first);
}

// World's round 3 moves.json uses these rates in metres per game second.
// Keep the sidecar points intact, including when walking back after help.
export function markWalk(who: 'child' | 'gale' | 'tassel' | 'rafi') {
    const speed = who === 'child' ? 1.2 : 1;
    let position: Point3, endYaw: number;
    let path: Point3[] = [];
    function go(from: Point3, to: Mark, returnFrom?: Mark) {
        position = from;
        endYaw = to.yaw;
        if (returnFrom) {
            const back = [...(returnFrom.via ?? [])].reverse();
            path = remaining(from, returnFrom.position, [...back, to.position]);
        } else path = [...(to.via ?? []), to.position];
    }
    function join(from: Point3, start: Mark, to: Mark) {
        go(from, to);
        path = remaining(from, start.position, path);
    }
    function cancel() { path = []; }
    function approach(tag: string, from?: Point3, to?: Mark) {
        cancel();
        if (!from || !to) return;
        // X1 ashore/FIELDS, 21. Rafi changes marks at the two cuts around
        // the uphill call. Walking between them would delay both lines.
        if (who === 'rafi' && (tag === 'mara.Tell' || tag === 'mara.Send')) return;
        const distance = Math.hypot(from[0] - to.position[0], from[2] - to.position[2]);
        if (to.via || distance > .01 || from[1] !== to.position[1]) go(from, to);
    }
    function step(dt: number, interrupt = false) {
        if (interrupt) cancel();
        if (!path.length) return;
        let budget = dt * speed;
        while (path.length) {
            const next = path[0];
            const leg = sub(next, position);
            const distance = length(leg);
            if (distance > budget + 1e-9) {
                position = [...lerp3(position, next, budget / distance)];
                const velocity: Point3 = [...scale(leg, speed / distance)];
                const yaw = Math.atan2(leg[0], leg[2]) * 180 / Math.PI;
                return { position, yaw, velocity, speed: Math.hypot(velocity[0], velocity[2]) };
            }
            position = next;
            budget = Math.max(0, budget - distance);
            path.shift();
        }
        return { position, yaw: endYaw, velocity: [0, 0, 0] as Point3, speed: 0 };
    }
    return { go, join, approach, step, cancel, get active() { return !!path.length; } };
}

// Sample the real walker first. On steering (including a drag or jump) it
// owns the same frame, and releasing the controls never resumes this route.
export function followMark(walk: Pick<FerryWalk, 'step' | 'place'>, route: ReturnType<typeof markWalk>,
    dt: number, climbing: boolean, turnDegPerSec: number) {
    const live = walk.step(dt, climbing);
    const pose = route.step(dt, live.steering || live.frame.child.jumping);
    if (!pose) return live;
    const delta = pose.yaw - live.yaw;
    const turn = delta - 360 * Math.round(delta / 360);
    const limit = dt * turnDegPerSec;
    const yaw = live.yaw + clamp(turn, -limit, limit);
    // Stay on the final spot until the slow turn reaches the mark's yaw.
    if (!route.active && Math.abs(turn) > limit) route.go(pose.position, pose);
    walk.place(pose.position, yaw, true);
    const staged = walk.step(0, climbing);
    staged.frame.child.velocity = pose.velocity;
    staged.speed = pose.speed;
    return staged;
}

// Metres, relative to the deck on board and in world space ashore.
// The bank and gap are crossings, so a safe landing beyond a line also
// counts. The helm spans both decks. None of these tests drives a walker.
const circle = (centre: Point3, radius: number, height = 1.6) => ({ centre, radius, height });
export const STRETCH_ZONES = {
    bow: circle([5.7,0,0],2.55), helm: circle([-3.45,2.1,0],2.52,2.4),
    horn: circle([.504,1.23,1.16],1.32), pier: circle([2.6,0,-3.1],.75),
    dock: circle([29.8,1.03,12.05],1.6), gap: circle([20.02,-.05,13],2.5),
    landing: circle([18.8,0,13],.5), crates: circle([14.1,1.2,13],3.7),
    top: circle([11.3,1.8,13],2.2), slide: circle([11.3,1.8,13],0),
    foot: circle([5.567,0,13],1), rafi: circle([3.92,0,12.35],4.4),
    // Both mill models reach 8.612 m at the foot. Allow the running
    // walker's .40 m arm clearance and .004 m skin on the outside.
    mill: circle([-86,12,-48],9.1,2.5),
    scaffold: circle([-95.5,11.86,-46.4],5,2.5),
    bea: circle([-62.6,0,3.5],7.2), orin: circle([-79.2,0,10.7],7.5),
    door: circle([0,.0122,1.8],3.5), roost: circle([0,.0122,1.8],4.8),
    perches: circle([0,.8,-.1],3.5), rope: circle([-3.13,.94,.285],1.45)
};
export type Zone = keyof typeof STRETCH_ZONES;
export function atHelm(at: Point3, gale: Point3) {
    const { radius, height } = STRETCH_ZONES.helm;
    return Math.hypot(at[0]-gale[0], at[2]-gale[2]) <= radius && Math.abs(at[1]-gale[1]) <= height;
}

function inside(id: Zone, at: Point3, yaw: number) {
    const { centre: [x,y,z], radius, height } = STRETCH_ZONES[id];
    const dx = x-at[0], dz = z-at[2], distance = Math.hypot(dx,dz);
    switch (id) {
        case 'bow': return at[0] >= 4.48; // full width of the forward rail
        case 'pier': return at[2] <= z;
        case 'landing': return dx >= -radius && at[1] >= -.25;
        case 'top': return dx >= -radius && (at[1] >= 1.69 || dx >= 0);
        case 'slide': return dx >= 0;
        case 'foot': return dx >= -radius;
        case 'door':
            if (distance > 1.6 && Math.cos(Math.atan2(dx,dz)-yaw*Math.PI/180) <= .9) return false;
    }
    return distance <= radius && Math.abs(y-at[1]) <= height;
}

// The bank is a crossing. Rafi's meeting is local, even if the child
// crossed the bank earlier. Use her mark and walkAway distance from way-in.
export function besideRafi(at: Point3) {
    return inside('rafi',at,0);
}

// Sample even during speech, framing, and release. Remember arrivals only
// while their destination is live, so a previous trip cannot answer a new one.
export function stretchArrivals() {
    const seen = new Set<Zone>();
    let live: Zone[] = [], here: Zone[] = [];
    let outsideDock = false;
    function sample(visit: string, beat: string, at: Point3, yaw: number, busy: boolean, metMara: boolean) {
        live = [];
        if (visit === 'job' || visit === 'islands' || visit === 'name') live.push('bow');
        if (visit === 'tassel') live.push('helm');
        if (visit === 'horn' || visit === 'approach' || visit === 'job') live.push('horn');
        if (visit === 'dock' && beat === 'Gate') live.push('pier');
        if (visit === 'gap') live.push('gap','landing');
        if (visit === 'gap' || visit === 'climb') live.push('crates','top','slide','foot');
        if (['gap','climb','rafi','walk','bea','orin','arrive'].includes(visit) && !metMara)
            live.push('mill','scaffold');
        if (visit === 'walk') live.push('door','bea','orin');
        if (visit === 'mara' || visit === 'detour') live.push('roost');
        if (visit === 'alone') live.push('perches');
        if (visit === 'bell') live.push('rope');
        if (['gap','climb','rafi','walk','bea','orin','mara','detour','alone','arrive','bell','ask'].includes(visit)) {
            if (!inside('dock',at,yaw) && !busy) outsideDock = true;
            if (outsideDock) live.push('dock');
        } else outsideDock = false;
        here = live.filter(id => inside(id,at,yaw));
        for (const id of seen) if (!live.includes(id)) seen.delete(id);
        if (!busy) for (const id of here) seen.add(id);
    }
    return {
        sample,
        has: (id: Zone) => seen.has(id),
        inZone: (id: Zone) => here.includes(id),
        state: () => ({ live:[...live], inside:[...here], reached:[...seen] })
    };
}
