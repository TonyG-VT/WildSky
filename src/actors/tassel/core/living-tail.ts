// The tail the owner passed on 17 December, driven by whatever is happening. Its springs, its breeze and the one-tick
// hand-down from link to link are the passed scene's own numbers; what is new is that the take's keyed beats became
// feelings anybody can ask for, and that each link gives way to a face, a body or the rail with its length kept.
// Angles are in degrees, one call is one 60 Hz tick, and points are in the space Tassel flies in.
import { aimOf } from './eyes.ts';
import { hold, type Around } from './keep-clear.ts';
import type { TasselRig } from './rules.ts';
import { chainRotations } from './tail.ts';
import { add, angleBetween, clamp, DEG, distance, dot, ease, lerp3, qinv, qmul, qrot, qrx, qry, scale, slerpDir, smoothstep, sub, unit, ZERO, type Q, type V3 } from './vec.ts';

/** Monotone cubic keys (tick, value, tick, value ...), as the passed take drew every beat. */
export function curve(t: number, ...keys: number[]): number {
    const n = keys.length;
    if (t <= keys[0]!) return keys[1]!;
    if (t >= keys[n - 2]!) return keys[n - 1]!;
    const slope = (i: number) => (keys[i + 3]! - keys[i + 1]!) / (keys[i + 2]! - keys[i]!);
    const tangent = (i: number) => {
        if (i === 0 || i === n - 2) return 0;
        const a = slope(i - 2), b = slope(i);
        return a * b > 0 ? 2 * a * b / (a + b) : 0;
    };
    let i = 0;
    while (t > keys[i + 2]!) i += 2;
    const dt = keys[i + 2]! - keys[i]!, u = (t - keys[i]!) / dt;
    return keys[i + 1]! + (keys[i + 3]! - keys[i + 1]!) * ease(u) + dt * u * (1 - u) * ((1 - u) * tangent(i) - u * tangent(i + 2));
}

/** What the tail feels this tick. Every share runs from 0 to 1 unless it says otherwise. */
export interface TailFeel {
    /** How much air moves past. */ air: number;
    /** The side the tail leans to, -1 to 1. */ side: number;
    /** Held high, its end rolling over, like a proud cat's. */ boast: number;
    /** Low and drawn in. */ droop: number;
    /** Straight out, for a blink. */ startle: number;
    /** A swing to one side now, in degrees. */ wag: number;
    /** A flick now, in degrees. It runs out to the end. */ flick: number;
    /** Wrapped round the bead, lying on the floor. */ curl: number;
    /** Along the path just flown. */ trail: number;
    /** Towards `at`. */ point: number; at?: V3 | undefined;
    /** Ticks since a burst of joy began. */ joy: number;
    floor: number;
}
type Beat = TailFeel & { yaw: number; pitch: number; bend: number; fan: number; wind: number; gust: number; pride: number };

const wrap = (deg: number) => deg - 360 * Math.round(deg / 360);
/** How far the yarn reaches from the middle of the tail, in metres, from the cap (0) to the loose end (1). */
export const TAIL = (u: number) => .028 + .062 * smoothstep(0, .48, u) - .025 * smoothstep(.55, 1, u);

export function livingTail(rig: TasselRig, size: number, bead: { centre: V3; radius: number }) {
    const n = rig.joints, step = size * rig.seg;
    const memory: Beat[] = [];
    // The socket's path, newest first: where it was, the tick, and nothing closer together than 3 mm.
    let path: { at: V3; tick: number }[] = [];
    let dirs: V3[] = [], points: V3[] = [];
    let last: V3 | undefined, before: V3 = ZERO;
    let bend = 0, speed = 0, fan = 0, sweep = 0, clock = 0, pride = 0, tick = 0;

    function reset() {
        memory.length = 0;
        path = [];
        dirs = [];
        last = undefined;
        before = ZERO;
        bend = speed = fan = sweep = 0;
    }

    function move(p: V3, q: Q, yaw: number, pitch: number, feel: TailFeel, wind: V3, around?: Around): { turns: Q[]; points: V3[] } {
        tick++;
        const stem = add(p, qrot(q, scale(rig.mouth, size)));
        const v = last ? scale(sub(stem, last), 60) : ZERO;
        const pull = scale(sub(v, before), 60);
        last = stem;
        before = v;
        if (!path.length || distance(path[0]!.at, stem) > .003) path.unshift({ at: stem, tick });
        while (path.length > 2 && tick - path.at(-1)!.tick > 54) path.pop();

        // The passed springs: the tail takes the weight as the bead lifts, and carries on past a stop.
        const side: V3 = [-Math.cos(yaw * DEG), 0, Math.sin(yaw * DEG)];
        const fall = -Math.tanh(.87 * v[1] + .016 * pull[1]) * 32;
        const sideways = -Math.tanh(.95 * dot(v, side) + .012 * dot(pull, side)) * 24;
        for (let k = 0; k < 8; k++) {
            speed += (625 * (fall - bend) - 31 * speed) / 480;
            sweep += (529 * (sideways - fan) - 28 * sweep) / 480;
            bend += speed / 480;
            fan += sweep / 480;
        }
        // The passed breeze, hurried and deepened by the air that is really there, so no two sways match.
        clock += .62 + .66 * feel.air;
        pride = feel.boast > .02 ? pride + .091 : 0;
        const depth = .42 + .58 * feel.air;
        memory.unshift({ ...feel, yaw, pitch, bend, fan, pride,
            wind: depth * (14 * Math.sin(clock * .073 - .7) + 6 * Math.sin(clock * .117 + 1.4) + 4 * Math.sin(clock * .041)),
            gust: depth * (18 * Math.sin(clock * .055 + .8) + 8 * Math.sin(clock * .092 - 2.1)) });
        if (memory.length > n + 6) memory.pop();

        const lengths: number[] = [0];
        for (let j = 1; j < path.length; j++) lengths.push(lengths[j - 1]! + distance(path[j - 1]!.at, path[j]!.at));
        const flown = lengths.at(-1)!;
        const at = (s: number): V3 => {
            let j = 1;
            while (j + 1 < lengths.length && lengths[j]! < s) j++;
            return lerp3(path[j - 1]!.at, path[j]!.at, clamp((s - lengths[j - 1]!) / Math.max(1e-6, lengths[j]! - lengths[j - 1]!), 0, 1));
        };
        const blown = Math.hypot(...wind), downwind = blown > .05 ? aimOf(scale(wind, -1)).yaw / DEG : 0;
        const inv = qinv(q), straight = qrot(q, [0, 0, -1]);
        const heart = add(p, qrot(q, scale(bead.centre, size)));
        const want: V3[] = [];
        let lift = 0, across = 0;
        for (let i = 0; i < n; i++) {
            const u = (i + .5) / n, b = memory[Math.min(i, memory.length - 1)]!;
            const soon = memory[Math.min(Math.round(i * .69), memory.length - 1)]!;
            const weight = (i === 0 ? .19 : 0) + .81 * (1.7 - 1.4 * u) / n;
            const proud = b.pride - .64;
            lift += weight * (-25 - 17 * (1 - b.air) - 24 * b.droop + b.wind + b.bend + b.boast * (84 + 18 * Math.sin(proud)));
            across += weight * (b.side * (34 - 21 * b.droop) + b.gust + b.fan + b.side * b.boast * (12 + 26 * Math.cos(proud)));
            let lateral = b.yaw + across + b.wag * (.3 + .8 * u);
            let elevation = b.pitch + lift + u * u * (24 - 24 * b.boast - 18 * b.droop);
            elevation += soon.flick * (.12 + .88 * u);
            lateral += soon.flick * soon.side * .42 * u;
            // A wind strong enough to feel carries the loose end round to its own lee.
            lateral += wrap(downwind - lateral) * .4 * smoothstep(.8, 6, blown) * (.35 + .65 * u);
            // Caught out: straight from the socket outwards, held a moment, then loose again.
            lateral += (b.yaw + b.side * 30 + .18 * b.gust - lateral) * soon.startle;
            elevation += (21 + 11 * u + .2 * b.wind - elevation) * soon.startle;
            // Two light sweeps run down the yarn, each wider than the one after it.
            const w = feel.joy - i * .72;
            const joy = w > 0 && w < 104 ? curve(w, 0, 0, 11, 1, 86, 1, 104, 0) : 0;
            if (joy > 0) {
                const swing = curve(w, 0, 0, 10, -24, 24, 66, 39, -61, 54, 49, 70, -33, 86, 16, 104, 0);
                const arch = curve(w, 0, -12, 13, -26, 28, 37, 43, -16, 59, 31, 77, -9, 104, 8);
                lateral += (b.yaw + b.side * swing + .24 * b.gust - lateral) * joy;
                elevation += (arch + 23 * (u - .5) + .24 * b.wind - elevation) * joy;
            }
            let dir = qrot(qmul(qry(lateral * DEG), qrx(clamp(elevation, -82, 84) * DEG)), [0, 0, -1]);
            if (soon.trail > .01) {
                // Walk the socket's own track in metres, so every bend it flew is still there for the tail to cross.
                const d = (i + .5) * step, have = smoothstep(0, .07, flown - d);
                if (have > 0) {
                    const chord = sub(at(d + .048), at(Math.max(0, d - .048)));
                    if (Math.hypot(...chord) > .004) dir = slerpDir(dir, unit(chord), soon.trail * have * (.86 + .1 * u));
                }
            }
            if (feel.at && b.point > .01) dir = slerpDir(dir, unit(sub(feel.at, stem)), ease(clamp(b.point * 1.5 - .5 * u, 0, 1)) * .96);
            if (b.curl > .01) {
                const round = qrot(qry((b.yaw + b.side * (74 + i * 8.6)) * DEG), [0, 0, -1]);
                want.push(slerpDir(dir, round, ease(b.curl)));
            } else want.push(dir);
        }

        // Lay the links out one by one. Each bends no more than yarn can, stays off the bead, and gives way.
        const out: V3[] = [];
        points = [stem];
        let here = stem, previous = straight;
        for (let i = 0; i < n; i++) {
            let dir = want[i]!;
            const old = dirs[i];
            if (old) {
                const turn = angleBetween(old, dir);
                if (turn > 1e-5) dir = slerpDir(old, dir, Math.min(.62, 15 * DEG / turn));
            }
            const free = (i === 0 ? 84 : 27) * DEG, bent = angleBetween(previous, dir);
            if (bent > free) dir = slerpDir(previous, dir, free / bent);
            // As wide as the six strands lie round it: widest in the middle, nine centimetres.
            const thick = TAIL((i + 1) / n);
            let next = add(here, scale(dir, step));
            if (feel.curl > .01) {
                const low = feel.floor + .035;
                const drop = clamp(low - next[1], -step, step) * ease(feel.curl) * .55;
                next = add(here, scale(unit(sub([next[0], next[1] + drop, next[2]], here)), step));
            }
            const off = sub(next, heart), room = bead.radius + .012, far = Math.hypot(...off);
            if (i > 0 && far < room && far > 1e-4) next = add(heart, scale(off, room / far));
            if (around && i > 0) next = hold(around, next, thick, side);
            dir = unit(sub(next, here));
            here = add(here, scale(dir, step));
            out.push(dir);
            points.push(here);
            previous = dir;
        }
        dirs = out;
        return { turns: chainRotations(rig, out.map((d) => qrot(inv, d))), points };
    }

    return { move, reset, get points() { return points; }, get length() { return n * step; } };
}
