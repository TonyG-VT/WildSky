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

// 07 Up and 08 Gather share the helm radius and deck height from direction/deck.ts.
export function atHelm(at: Point3, gale: Point3) {
    return Math.hypot(at[0]-gale[0], at[2]-gale[2]) < 2.52 && at[1] > 1.94;
}
