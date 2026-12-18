// Tassel as a creature. It is told where it is wanted, what there is to look at and how it feels, sixty times a
// second, and it flies, looks, reacts and settles by itself. Nothing here loops: every sway, tilt, glance and blink
// draws its own size and length. The keep-clear rules are part of how it picks a spot and how it flies there.
import { aimOf, ballRotation, blinkAngle, blinkSeconds, lidRotation, limitAim } from './eyes.ts';
import { bodyGap, CLEAR, faceGap, hold, insideRail, outOf, railGap, route, straight, trouble, type Around, type Eye, type Frame } from './keep-clear.ts';
import { curve, livingTail, type TailFeel } from './living-tail.ts';
import { createRng, type Rng } from './rng.ts';
import type { TasselRig } from './rules.ts';
import { price, seat, type Wish } from './seat.ts';
import { add, addScaled, clamp, cross, DEG, distance, dot, ease, length, lerp3, qinv, qmul, qrot, qrx, qry, qrz, scale, smoothstep, sub, unit, ZERO, type Q, type V3 } from './vec.ts';

export interface Sight { readonly id: string; readonly at: V3 }
export type Mood = 'calm' | 'curious' | 'happy' | 'proud' | 'scared' | 'sad' | 'brace' | 'leading' | 'asleep';
export type Reaction = 'startle' | 'joy' | 'oops' | 'nod' | 'greet' | 'flick' | 'beckon';

export interface LivingCue {
    /** Where it is wanted, and how that spot is itself moving. */
    readonly goal: V3; readonly drift?: V3;
    /** Places to fly through first. */
    readonly via?: readonly V3[];
    /** It is being carried along this very path (the gust). */
    readonly carried?: boolean;
    /** The picture cut: be there already. */
    readonly cut?: boolean;
    /** Keeping up with someone who walks, rather than holding a place. */
    readonly keepUp?: boolean;
    readonly look: Sight; readonly glances?: readonly Sight[];
    /** Where the tail points. */
    readonly point?: V3 | undefined;
    readonly mood: Mood;
    readonly talking?: boolean;
    readonly wind: V3; readonly air: number;
    readonly around: Around;
    /** The picture the camera is gliding to, when that isn't the one it is in, and what any picture keeps free of Tassel. */
    readonly shot?: Eye; readonly frame?: Frame;
    /** Whether nothing solid stands between a place and the player or the camera. */
    readonly open?: (x: V3) => boolean;
    /** The floor it rests on, when it lies curled up. */
    readonly floor?: number;
    /** The player's head, and the way they face. */
    readonly home: V3; readonly facing?: V3;
}

export interface LivingPose { p: V3; q: Q; turns: Q[]; ballL: Q; ballR: Q; lidL: Q; lidR: Q }

/** What anybody may read about Tassel. Points are in the space it flies in. */
export interface Signals {
    head: V3; body: V3; tailTip: V3; tail: V3[]; facing: V3;
    looking: Sight; mood: Mood; speed: number; wind: V3;
    /** The nearest face on the picture in degrees, and the nearest body in metres. Below zero it covers or touches. */
    face: { id: string; gapDeg: number } | null; near: { id: string; gap: number } | null; rail: number | null;
    coversFace: string | null; insideBody: string | null; outsideRail: boolean;
}

const TICK = 1 / 60;
const wrap = (deg: number) => deg - 360 * Math.round(deg / 360);
const toward = (x: number, goal: number, most: number) => x + clamp(goal - x, -most, most);
/** A ball of the body and its brass, at the size the owner passed. */
const BEAD = .142;

/** One channel of never sitting still: out and back by a different amount each time, taking a different time over it. */
class Sway {
    private from = 0; private to = 0; private at = 0; private long = 1; private sign: number;
    private readonly rng: Rng; private readonly size: readonly [number, number]; private readonly ticks: readonly [number, number];
    constructor(rng: Rng, size: readonly [number, number], ticks: readonly [number, number]) {
        this.rng = rng; this.size = size; this.ticks = ticks;
        this.sign = rng.float() < .5 ? -1 : 1;
        this.long = Math.round(rng.range(...ticks));
        this.to = this.sign * rng.range(...size);
    }
    step(): number {
        if (++this.at >= this.long) {
            this.from = this.to;
            if (this.rng.float() < .82) this.sign = -this.sign;
            this.to = this.sign * this.rng.range(...this.size);
            this.long = Math.round(this.rng.range(...this.ticks));
            this.at = 0;
        }
        return this.from + (this.to - this.from) * ease(this.at / this.long);
    }
}

// What each feeling does to the way it holds itself. reach: how far it roams about its spot.
const MOODS: Record<Mood, { boast: number; droop: number; wag: number; life: number; tilt: number; nod: number; low: number; roam: number }> = {
    calm: { boast: .06, droop: 0, wag: 0, life: 1, tilt: 1, nod: 0, low: 0, roam: 1 },
    curious: { boast: .34, droop: 0, wag: .12, life: 1.05, tilt: 1.75, nod: 1, low: 0, roam: 1.1 },
    happy: { boast: .42, droop: 0, wag: 1, life: 1.4, tilt: 1.3, nod: -2, low: -.03, roam: 1.2 },
    proud: { boast: 1, droop: 0, wag: .15, life: .95, tilt: .7, nod: -6, low: -.05, roam: .6 },
    scared: { boast: 0, droop: 1, wag: 0, life: .7, tilt: .5, nod: 5, low: .07, roam: .35 },
    sad: { boast: 0, droop: .8, wag: 0, life: .6, tilt: .8, nod: 10, low: .08, roam: .4 },
    brace: { boast: 0, droop: .75, wag: 0, life: .5, tilt: .4, nod: 4, low: .09, roam: .2 },
    leading: { boast: .55, droop: 0, wag: .3, life: 1.1, tilt: 1, nod: -1, low: 0, roam: .5 },
    asleep: { boast: 0, droop: 0, wag: 0, life: .1, tilt: .15, nod: 12, low: 0, roam: 0 }
};

export class Living {
    p: V3 = ZERO; v: V3 = ZERO;
    private readonly rig: TasselRig; private readonly size: number; private readonly rng: Rng;
    private readonly tail: ReturnType<typeof livingTail>;
    private tick = 0; private placed = false;
    private yaw = 0; private pitch = 0; private roll = 0; private turnV = 0; private pitchV = 0; private rollV = 0;
    private push: V3 = ZERO; private shown: V3 = ZERO; private shownV: V3 = ZERO;
    private offset: V3 = ZERO; private spot: V3 = ZERO; private whim: V3 = ZERO; private whimUntil = 0;
    private wished: V3 = ZERO; private chosen = 0; private searched = -999; private movedAt = -999;
    private windUp = 0; private heading: V3 = ZERO; private flewAt = -999;
    private legs: V3[] = []; private legsOf: readonly V3[] | undefined;
    /** The way round whatever stands in its way, and when to look for another. */
    private round: V3[] = []; private routed = 0;
    private side = 1; private lean = 1; private leanHeld = 0;
    private reacting: { kind: Reaction; at: number; sign: number }[] = [];
    private looking: Sight = { id: 'ahead', at: [0, 1, 9] }; private lookAge = 99; private lookFrom = { yaw: 0, pitch: 0 }; private eye = { yaw: 0, pitch: 0 };
    private headAt: Sight = { id: 'ahead', at: [0, 1, 9] }; private glance: Sight | null = null; private gazeUntil = 100;
    private dart = { yaw: 0, pitch: 0, until: 30 };
    private blinkAt = -99; private nextBlink = 110; private readonly blinkLong: number;
    private shut = 0; private talk = 0; private life = 1; private calm = 0;
    private tilt = 0; private tiltUntil = 0;
    private feel: TailFeel = { air: .6, side: 1, boast: 0, droop: 0, startle: 0, wag: 0, flick: 0, curl: 0, trail: 0, point: 0, joy: -1, floor: 0 };
    private flickAt = -99; private flickBy = 0; private nextFlick = 160;
    private readonly sways: Record<'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll' | 'sayY' | 'sayYaw' | 'sayPitch' | 'wag', Sway>;
    private cue!: LivingCue;
    private now!: LivingPose;

    constructor(rig: TasselRig, size: number, seed: string | number) {
        this.rig = rig; this.size = size;
        this.rng = createRng('living/' + seed);
        this.tail = livingTail(rig, size, { centre: [0, 0, 0], radius: BEAD });
        this.blinkLong = Math.ceil(60 * blinkSeconds(rig)) + 1;
        const sway = (name: string, size: [number, number], ticks: [number, number]) => new Sway(this.rng.fork(name), size, ticks);
        this.sways = {
            x: sway('x', [.016, .044], [31, 71]), y: sway('y', [.014, .047], [23, 61]), z: sway('z', [.014, .041], [34, 77]),
            yaw: sway('yaw', [2, 7.5], [35, 83]), pitch: sway('pitch', [1, 4.6], [27, 66]), roll: sway('roll', [1.5, 7], [31, 79]),
            sayY: sway('sayY', [.006, .024], [8, 19]), sayYaw: sway('sayYaw', [1, 6.5], [10, 25]), sayPitch: sway('sayPitch', [1.5, 7], [7, 18]),
            wag: sway('wag', [20, 47], [13, 24])
        };
    }

    react(kind: Reaction): void {
        if (kind === 'flick' || kind === 'beckon') {
            this.flickAt = this.tick;
            this.flickBy = kind === 'beckon' ? 52 : this.rng.range(22, 40);
            if (kind === 'flick') return;
        }
        this.reacting = this.reacting.filter((r) => this.tick - r.at < 130 && r.kind !== kind);
        this.reacting.push({ kind, at: this.tick, sign: this.rng.float() < .5 ? -1 : 1 });
        if (kind === 'startle') { this.blinkAt = this.tick + 30; this.lookAge = Math.min(this.lookAge, 3); }
        if (kind === 'joy') this.feel.joy = 0;
        if (kind === 'oops') this.blinkAt = this.tick + 12;
    }

    /** Be there, at rest, as after a cut. Its tail has already settled. */
    place(p: V3): void {
        this.p = this.shown = p;
        this.v = this.shownV = this.push = ZERO;
        this.windUp = 0;
        this.offset = ZERO;
        this.tail.reset();
        this.placed = true;
    }

    /** One sixtieth of a second. */
    step(cue: LivingCue): LivingPose {
        // A place past the rail means the nearest one inside it.
        if (cue.around.rail && !cue.carried) cue = { ...cue, goal: insideRail(cue.around.rail, cue.goal, BEAD, .055) };
        this.cue = cue;
        const f = ++this.tick, rng = this.rng, mood = MOODS[cue.mood];
        const fresh = !this.placed || !!cue.cut;
        // A new place to be is chosen for at once, with no loyalty to the old one.
        const anew = fresh || !cue.keepUp && distance(cue.goal, this.wished) > .3;
        this.wished = cue.goal;
        if (fresh) {
            this.p = cue.goal;
            this.offset = this.clearOf(cue, cue.goal, true);
            const from = this.offset;
            this.place(hold(cue.around, add(cue.goal, from), BEAD, [0, 1, 0]));
            this.offset = from;
            this.looking = this.headAt = cue.look;
            this.glance = null;
            this.lookAge = 99;
            this.gazeUntil = f + Math.round(rng.range(80, 190));
            const aim = aimOf(sub(cue.look.at, this.p));
            this.yaw = aim.yaw / DEG;
            this.pitch = clamp(aim.pitch / DEG, -34, 34);
            this.roll = this.turnV = this.pitchV = this.rollV = 0;
            this.legs = [];
            this.legsOf = cue.via;
        }
        this.life = toward(this.life, mood.life, .02);
        const asleep = cue.floor !== undefined && cue.mood === 'asleep';
        this.calm = toward(this.calm, asleep ? 1 : 0, .016);

        // A whim every few seconds: a little to one side, nearer, higher. It roams about its spot and never parks.
        if (f >= this.whimUntil) {
            const eye = cue.shot ?? cue.around.eye, at = add(cue.goal, this.offset);
            // None that would carry it off the picture, under a button, or up against anybody.
            for (let go = 1; go > .2; go -= .25) {
                const a = rng.range(0, Math.PI * 2), r = rng.range(.05, .15) * mood.roam * go;
                this.whim = [Math.cos(a) * r, rng.range(-.05, .085) * mood.roam * go, Math.sin(a) * r];
                const there = add(at, this.whim);
                if ((!eye || !cue.frame || outOf(eye, cue.frame, there, BEAD) <= 0) && trouble(cue.around, there, BEAD) <= trouble(cue.around, at, BEAD)) break;
            }
            this.whimUntil = f + Math.round(rng.range(78, 190));
        }
        // Pick a good place in the picture, and keep it until it has gone bad or a clearly better one turns up.
        if ((f % 6 === 0 || anew) && !cue.carried) this.offset = this.clearOf(cue, cue.goal, anew);
        this.spot = lerp3(this.spot, this.offset, fresh ? 1 : .09);
        if (cue.via !== this.legsOf) {
            this.legsOf = cue.via;
            this.legs = cue.via ? [...cue.via] : [];
        }
        this.fly(cue, mood.low);

        // Sway, talk and reactions ride on top of the flight.
        const s = this.sways, life = this.life * (1 - .9 * this.calm);
        this.talk = toward(this.talk, cue.talking ? 1 : 0, .07);
        let away: V3 = [s.x.step() * life, s.y.step() * life + s.sayY.step() * this.talk, s.z.step() * life];
        let yaw = s.yaw.step() * life + s.sayYaw.step() * this.talk;
        let pitch = s.pitch.step() * life + s.sayPitch.step() * this.talk + mood.nod;
        let roll = s.roll.step() * life;
        const ahead: V3 = [Math.sin(this.yaw * DEG), 0, Math.cos(this.yaw * DEG)], right: V3 = [-ahead[2], 0, ahead[0]];
        let startle = 0;
        for (const r of this.reacting) {
            const t = f - r.at;
            let x = 0, y = 0, z = 0;
            if (r.kind === 'startle') {
                // Down for a tick or two, then up and back all at once, and a slow way home.
                x = curve(t, 0, 0, 4, .02, 14, -.17, 25, -.12, 46, -.135, 92, 0);
                y = curve(t, 0, 0, 4, -.03, 13, .17, 24, .1, 38, .125, 84, 0);
                pitch += curve(t, 0, 0, 4, 7, 12, -15, 25, 2, 40, -4, 70, 0);
                roll += r.sign * curve(t, 0, 0, 10, 13, 21, -8, 34, 4, 50, 0);
                startle = Math.max(startle, curve(t, 1, 0, 6, 1, 15, 1, 33, 0));
            } else if (r.kind === 'joy') {
                x = curve(t, 0, 0, 12, .03, 26, -.04, 42, .04, 62, 0);
                y = curve(t, 0, 0, 8, -.045, 22, .17, 35, -.02, 49, .1, 62, -.012, 76, .03, 92, 0);
                z = r.sign * curve(t, 0, 0, 16, .1, 36, -.11, 56, .05, 78, 0);
                roll += r.sign * curve(t, 0, 0, 12, 17, 28, -20, 45, 15, 63, -8, 84, 0);
                pitch += curve(t, 0, 0, 8, 9, 21, -12, 36, 7, 50, -6, 70, 0);
            } else if (r.kind === 'oops') {
                y = curve(t, 0, 0, 7, .02, 27, -.095, 62, -.075, 112, 0);
                pitch += curve(t, 0, 0, 24, 15, 66, 9, 110, 0);
                roll += r.sign * curve(t, 0, 0, 30, 12, 76, 10, 118, 0);
            } else if (r.kind === 'nod') {
                pitch += curve(t, 0, -3, 8, 13, 17, -5, 27, 8, 41, 0);
                y = curve(t, 0, 0, 8, -.02, 17, .016, 27, -.01, 41, 0);
            } else if (r.kind === 'greet') {
                x = curve(t, 0, 0, 7, -.03, 22, .1, 44, .06, 70, 0);
                y = curve(t, 0, 0, 7, -.03, 20, .08, 34, -.01, 52, .03, 70, 0);
                roll += r.sign * curve(t, 0, 0, 14, 15, 33, -11, 52, 5, 72, 0);
            } else if (r.kind === 'beckon') {
                x = curve(t, 0, 0, 9, -.06, 24, .09, 42, 0);
                y = curve(t, 0, 0, 9, -.02, 22, .06, 42, 0);
                roll += r.sign * curve(t, 0, 0, 12, 10, 26, -7, 42, 0);
            }
            away = add(away, add(add(scale(ahead, x), scale(right, z)), [0, y, 0]));
        }
        this.reacting = this.reacting.filter((r) => f - r.at < 130);

        // The last word on the bead. Whatever it takes away comes off the flight too, so nothing springs back.
        const wanted = add(this.p, away);
        const clear = hold(cue.around, wanted, BEAD, right);
        const gave = sub(clear, wanted);
        if (length(gave) > 1e-5) {
            this.p = addScaled(this.p, gave, .5);
            const n = unit(gave), into = dot(this.v, n);
            if (into < 0) this.v = addScaled(this.v, n, -into);
        }
        const was = this.shown;
        this.shown = clear;
        this.shownV = fresh ? ZERO : scale(sub(clear, was), 60);

        this.gaze(cue, fresh, asleep);
        this.turn(cue, mood.tilt, yaw, pitch, roll, fresh);
        const q = qmul(qmul(qry(this.yaw * DEG), qrx(this.pitch * DEG)), qrz(this.roll * DEG));
        const eyes = this.eyes(q, asleep);
        this.feelings(cue, startle);
        let laid = this.tail.move(clear, q, this.yaw, this.pitch, this.feel, cue.wind, cue.around);
        // After a cut the tail must look as if it had been there all along.
        if (fresh) for (let k = 0; k < 40; k++) laid = this.tail.move(clear, q, this.yaw, this.pitch, this.feel, cue.wind, cue.around);
        return this.now = { p: clear, q, turns: laid.turns, ...eyes };
    }

    private fly(cue: LivingCue, low: number): void {
        if (cue.carried) {
            this.v = scale(sub(cue.goal, this.p), 60);
            this.p = cue.goal;
            this.push = ZERO;
            return;
        }
        const drift = cue.drift ?? ZERO, speed = length(sub(this.v, drift));
        const rest = cue.floor !== undefined && cue.mood === 'asleep';
        let goal = rest ? cue.goal : add(add(cue.goal, this.spot), [this.whim[0], this.whim[1] - low, this.whim[2]]);
        let last = true;
        while (this.legs.length) {
            const next = this.legs[0]!;
            const leaving = this.legs[1] ?? goal;
            // Round a corner rather than through its point.
            if (distance(this.p, next) < .42 || distance(this.p, leaving) < distance(next, leaving)) this.legs.shift();
            else { goal = next; last = false; break; }
        }
        // A face, a body or the rail in the way: fly round by the shortest way there is, and straight on as soon as that is clear.
        if (rest) this.round = [];
        else {
            while (this.round.length && (distance(this.p, this.round[0]!) < .1 || straight(cue.around, this.p, this.round[1] ?? goal, BEAD))) this.round.shift();
            if (this.tick >= this.routed && [...this.round, goal].some((x, i, all) => !straight(cue.around, i ? all[i - 1]! : this.p, x, BEAD))) {
                this.round = route(cue.around, this.p, goal, BEAD);
                this.routed = this.tick + 12;
            }
            if (this.round.length) { goal = this.round[0]!; last = false; }
        }
        const gap = sub(goal, this.p), far = length(gap), level = Math.hypot(gap[0], gap[2]);
        // Anticipate: a small dip away from where it is about to go.
        if (!this.windUp && far > .38 && speed < .3 && this.tick - this.flewAt > 45 && !cue.keepUp) {
            this.windUp = 9;
            this.heading = unit(gap);
            this.flewAt = this.tick;
        }
        if (speed > .5) this.flewAt = this.tick;
        let ask: V3;
        if (this.windUp > 0) {
            this.windUp--;
            ask = sub(scale(add(scale(this.heading, -.34), [0, -.2, 0]), 1), this.v);
            ask = scale(ask, 15);
        } else {
            // Rise on the way and come down onto the spot.
            const arc = last && !rest ? Math.min(.3, level * .11) * smoothstep(.5, 1.5, level) : 0;
            const w = cue.keepUp ? 5.1 : 4.1, damp = .7;
            const fast = Math.max(cue.keepUp ? 3.1 : 2.5, length(drift) + 2.3);
            const pull = add(gap, [0, arc, 0]), n = length(pull) || 1;
            const want = last ? Math.min(fast, n * w / (2 * damp)) : fast * .82;
            ask = scale(sub(add(drift, scale(pull, want / n)), this.v), 2 * damp * w);
        }
        // Look a fifth of a second ahead and lean away before a rule has to act.
        const soon = addScaled(this.p, this.v, .2), safe = hold(cue.around, soon, BEAD + .02, [0, 1, 0], CLEAR.soft);
        const room = sub(safe, soon), short = length(room);
        if (short > 1e-4) ask = add(ask, scale(room, Math.min(62, 9 / short)));
        const most = 17, size = length(ask);
        if (size > most) ask = scale(ask, most / size);
        // Effort builds and lets go. It never switches on.
        const change = sub(ask, this.push), jerk = length(change), reach = 2.6;
        this.push = jerk > reach ? addScaled(this.push, change, reach / jerk) : ask;
        this.v = addScaled(this.v, this.push, TICK);
        this.p = addScaled(this.p, this.v, TICK);
    }

    /** Which way to turn to look at something, in degrees: only as far as its own face still shows in the picture, as an actor
     *  on a stage does. Its eyes go the rest of the way. While it talks it is never turned more than about 40 degrees from the
     *  camera. Otherwise something far behind the picture it simply turns to. */
    private towards(cue: LivingCue, from: V3, to: V3, eye = cue.around.eye): number {
        const yaw = aimOf(sub(to, from)).yaw / DEG;
        if (!eye || cue.mood === 'asleep') return yaw;
        let off = wrap(aimOf(sub(eye.at, from)).yaw / DEG - yaw);
        const far = Math.abs(off), talk = ease(this.talk);
        // Nearly straight behind it, either way round is as near. It keeps to the way it is already turned.
        if (far > 140 && talk > 0 && Math.sign(wrap(yaw + off - this.yaw)) !== Math.sign(off) && Math.abs(wrap(yaw + off - this.yaw)) < 90) off -= 360 * Math.sign(off);
        const listening = .86 * Math.max(0, far - 50) * (1 - smoothstep(138, 176, far)), speaking = Math.max(0, Math.abs(off) - 38);
        return yaw + Math.sign(off) * (listening + (speaking - listening) * talk);
    }

    /** The nearest good place to a goal, as a way off it. */
    private clearOf(cue: LivingCue, goal: V3, anew: boolean): V3 {
        const eye = cue.shot ?? cue.around.eye;
        // With the player out of the picture and nothing to say, it keeps with the player instead of hanging alone in the shot.
        const alone = !cue.talking && !!eye && !!cue.frame && outOf(eye, cue.frame, cue.home, .1) > .02;
        const w: Wish = {
            goal, around: cue.around, r: BEAD, eye, frame: alone ? undefined : cue.frame, home: cue.home, facing: cue.facing, now: this.p, look: cue.look.at,
            talking: !!cue.talking, open: cue.open, tail: (x, side, s, calm) => this.resting(x, this.towards(cue, x, cue.look.at, eye) * DEG, side, s, calm)
        };
        const stay = price(w, add(goal, this.offset)), f = this.tick;
        // Good enough, or just moved, or nothing has changed since the last look round.
        if (!anew && (stay < .3 && length(this.offset) < .05 || stay < 2 && f - this.movedAt < 80 || stay < this.chosen + .2 && f - this.searched < 45)) return this.offset;
        this.searched = f;
        const [best, least] = seat(w);
        this.chosen = Math.min(stay, least);
        if (!anew && least > stay - .3) return this.offset;
        this.movedAt = f;
        this.chosen = least;
        return sub(best, goal);
    }

    /** Roughly where the tail hangs `s` metres out when it looks along `yaw` and leans to `side`, in the wind or, `calm`, in none. */
    private resting(x: V3, yaw: number, side: number, s: number, calm = false): V3 {
        const a = yaw + side * (14 + 46 * s) * DEG, level = .12 + s * .86, w: V3 = calm ? [0, 0, 0] : this.cue.wind;
        // The wind takes it as well: about half the way round in a light one, nearly all of it in a strong one.
        const x0 = -Math.sin(a) + w[0] * .7, z0 = -Math.cos(a) + w[2] * .7, n = Math.hypot(x0, z0) || 1;
        return [x[0] + x0 / n * level, x[1] - s * .46 / (1 + Math.hypot(w[0], w[2]) * .5), x[2] + z0 / n * level];
    }

    private gaze(cue: LivingCue, fresh: boolean, asleep: boolean): void {
        const f = this.tick, rng = this.rng;
        this.lookAge++;
        let want = cue.look;
        // On a real flight it watches where it is going, and looks up again as it comes in.
        const to = this.legs[0] ?? add(cue.goal, this.spot), gap = sub(to, this.p), far = length(gap);
        const flying = !cue.carried && far > .95 && length(this.v) > 1.15 && !cue.keepUp;
        if (flying) {
            this.glance = null;
            want = { id: 'way', at: add(this.p, add(scale(unit(gap), 2.4), [0, .08, 0])) };
        } else if (asleep) this.glance = null;
        else if (f >= this.gazeUntil) {
            const seen = cue.glances?.filter((g) => g.id !== cue.look.id) ?? [];
            if (this.glance) {
                this.glance = null;
                this.gazeUntil = f + Math.round(rng.range(105, 290));
            } else {
                const pick = seen.length && rng.float() < .72 ? seen[Math.floor(rng.float() * seen.length) % seen.length]! : undefined;
                const a = this.yaw * DEG + rng.range(.4, 1.05) * (rng.float() < .5 ? -1 : 1);
                this.glance = pick ?? { id: 'away', at: add(this.p, [Math.sin(a) * 4, rng.range(-.8, 1.3), Math.cos(a) * 4]) };
                this.gazeUntil = f + Math.round(rng.range(42, 98));
            }
        }
        if (this.glance) {
            // A glance at somebody who moves stays on them.
            want = cue.glances?.find((g) => g.id === this.glance!.id) ?? this.glance;
        }
        if (want.id !== this.looking.id && !fresh) {
            this.lookFrom = this.eye;
            this.lookAge = 0;
            const turn = Math.abs(wrap(aimOf(sub(want.at, this.p)).yaw / DEG - this.yaw));
            if (turn > 34 && f - this.blinkAt > this.blinkLong + 20) this.blinkAt = f + 8;
        }
        this.looking = want;
        // The eyes go first. The head waits about a tenth of a second and follows.
        if (this.lookAge >= 7 || fresh || this.headAt.id === want.id) this.headAt = want;
    }

    private turn(cue: LivingCue, tilting: number, yaw: number, pitch: number, roll: number, fresh: boolean): void {
        const rng = this.rng, aim = aimOf(sub(this.headAt.at, this.shown));
        const level = Math.hypot(this.headAt.at[0] - this.shown[0], this.headAt.at[2] - this.shown[2]);
        if (this.tick >= this.tiltUntil) {
            this.tilt = rng.float() < .3 ? 0 : (this.tilt > 0 ? -1 : 1) * rng.range(3, 11) * tilting;
            this.tiltUntil = this.tick + Math.round(rng.range(70, 200));
        }
        const calm = 1 - this.calm;
        const a = this.push, yawR = this.yaw * DEG;
        const on = a[0] * Math.sin(yawR) + a[2] * Math.cos(yawR), over = -a[0] * Math.cos(yawR) + a[2] * Math.sin(yawR);
        const wantYaw = (level > .12 ? this.towards(cue, this.shown, this.headAt.at) : this.yaw) + yaw;
        const wantPitch = clamp(aim.pitch / DEG * .86, -36, 34) * calm + pitch + clamp(on * 1.25 - this.shownV[1] * 7, -19, 19) * calm + (this.windUp > 0 ? 8 : 0);
        const wantRoll = roll + this.tilt * calm + clamp(over * 1.9 + this.turnV * .045, -25, 25) * calm;
        if (fresh) {
            this.yaw = wantYaw; this.pitch = wantPitch; this.roll = wantRoll;
            return;
        }
        // Springs a little short of still, so every stop has a settle in it.
        const off = wrap(wantYaw - this.yaw), quick = cue.carried ? 7 : 9.6;
        this.turnV += clamp(quick * quick * off - 2 * .74 * quick * this.turnV, -5200, 5200) * TICK;
        this.turnV = clamp(this.turnV, -520, 520);
        this.yaw += this.turnV * TICK;
        this.pitchV += (115 * (wantPitch - this.pitch) - 2 * .56 * 10.7 * this.pitchV) * TICK;
        this.pitch += this.pitchV * TICK;
        this.rollV += (104 * (wantRoll - this.roll) - 2 * .5 * 10.2 * this.rollV) * TICK;
        this.roll += this.rollV * TICK;
        if (Math.abs(this.yaw) > 3600) this.yaw = wrap(this.yaw);
    }

    private eyes(q: Q, asleep: boolean) {
        const f = this.tick, rng = this.rng, rig = this.rig;
        if (f >= this.dart.until) {
            const wide = rng.float() < .25 ? 4.5 : 2.2;
            this.dart = { yaw: rng.range(-wide, wide) * DEG, pitch: rng.range(-wide, wide) * .7 * DEG, until: f + Math.round(rng.range(26, 105)) };
        }
        const mid = add(this.shown, qrot(q, scale(rig.eyeMid, this.size)));
        const limit = rig.rules.eyes.lookLimitDeg * DEG, to = aimOf(qrot(qinv(q), sub(this.looking.at, mid)));
        const aim = limitAim({ yaw: to.yaw + this.dart.yaw, pitch: to.pitch + this.dart.pitch }, limit);
        const u = ease((this.lookAge + 1) / 3);
        const ey = this.lookFrom.yaw + (aim.yaw - this.lookFrom.yaw) * u, ep = this.lookFrom.pitch + (aim.pitch - this.lookFrom.pitch) * u;
        this.eye = { yaw: toward(this.eye.yaw, ey, 7 * DEG), pitch: toward(this.eye.pitch, ep, 7 * DEG) };
        if (f >= this.nextBlink && f - this.blinkAt > this.blinkLong) {
            this.blinkAt = f;
            this.nextBlink = f + (rng.float() < .16 ? this.blinkLong + 5 : Math.round(rng.range(130, 345)));
        }
        this.shut = toward(this.shut, asleep ? 1 : 0, asleep ? .03 : .075);
        const closed = rig.rules.eyes.blinkClosedDeg * DEG;
        const lid = (late: number) => {
            const blink = blinkAngle(rig, (f - this.blinkAt - late) / 60);
            return lidRotation(blink + (closed - blink) * ease(this.shut));
        };
        return { ballL: ballRotation(rig.rest.eyes.L.ballRest, this.eye.yaw, this.eye.pitch), ballR: ballRotation(rig.rest.eyes.R.ballRest, this.eye.yaw, this.eye.pitch),
            lidL: lid(0), lidR: lid(1) };
    }

    private feelings(cue: LivingCue, startle: number): void {
        const f = this.tick, rng = this.rng, mood = MOODS[cue.mood], t = this.feel;
        t.boast = toward(t.boast, mood.boast, .034);
        t.droop = toward(t.droop, mood.droop, .03);
        t.curl = toward(t.curl, cue.floor !== undefined && cue.mood === 'asleep' ? 1 : 0, .02);
        t.floor = cue.floor ?? t.floor;
        t.startle = startle;
        t.air = toward(t.air, cue.air, .02);
        const wagging = this.sways.wag.step();
        t.wag = toward(t.wag, wagging * mood.wag, 9);
        if (t.joy >= 0 && ++t.joy > 130) t.joy = -1;
        // The tail follows the track at speed. It takes hold quickly and lets go slowly.
        const speed = length(sub(this.shownV, cue.keepUp ? scale(cue.drift ?? ZERO, .25) : ZERO)), hard = smoothstep(.42, 1.5, speed);
        t.trail += clamp(hard - t.trail, -.055, .13);
        t.at = cue.point ?? t.at;
        t.point = toward(t.point, cue.point ? 1 : 0, .045);
        if (f >= this.nextFlick && !this.calm) {
            this.flickAt = f;
            this.flickBy = rng.range(9, 27) * (rng.float() < .2 ? -1 : 1);
            this.nextFlick = f + Math.round(rng.range(95, 330));
        }
        t.flick = this.flickBy * curve(f - this.flickAt, -1, 0, 6, 1, 16, -.22, 26, .04, 33, 0);

        // It leans its tail to whichever side has room, and changes its mind slowly.
        if (f % 5 === 0) {
            const yaw = this.yaw * DEG, score = (side: number) => [.12, .24, .36, .46].reduce((sum, s) =>
                sum + trouble(cue.around, this.resting(this.shown, yaw, side, s), .08) +
                .25 * smoothstep(.75, .25, distance(this.resting(this.shown, yaw, side, s), cue.home)), 0);
            const here = score(this.lean), there = score(-this.lean);
            if (there < here - .3 && f > this.leanHeld) {
                this.lean = -this.lean;
                this.leanHeld = f + 50;
            }
        }
        this.side = toward(this.side, this.lean, .05);
        t.side = this.side * (1.5 - .5 * this.side * this.side);
    }

    /** Where everything is and whether every rule holds, for the checks and for anyone else who asks. `yarn`: the strands as
     *  balls, each a place and a radius. */
    signals(yarn?: readonly (readonly [V3, number])[]): Signals {
        const { p, q } = this.now, { around } = this.cue, points = this.tail.points;
        const balls: (readonly [V3, number])[] = [[p, BEAD], ...(yarn ?? points.map((x): [V3, number] => [x, .03]))];
        let face: Signals['face'] = null, near: Signals['near'] = null, rail: number | null = null;
        for (const [x, r] of balls) {
            if (around.eye) for (const one of around.faces) {
                const gapDeg = faceGap(around.eye, one, x, r) / DEG;
                if (Number.isFinite(gapDeg) && (!face || gapDeg < face.gapDeg)) face = { id: one.id, gapDeg };
            }
            for (const one of around.bodies) {
                const gap = bodyGap(one, x, r);
                if (one.id !== around.touch && (!near || gap < near.gap)) near = { id: one.id, gap };
            }
            if (around.rail) rail = Math.min(rail ?? Infinity, railGap(around.rail, x, r));
        }
        return { head: add(p, qrot(q, scale(this.rig.eyeMid, this.size))), body: p, tailTip: points.at(-1) ?? p, tail: [...points],
            facing: qrot(q, [0, 0, 1]), looking: this.looking, mood: this.cue.mood, speed: length(this.shownV), wind: this.cue.wind,
            face, near, rail, coversFace: face && face.gapDeg < 0 ? face.id : null, insideBody: near && near.gap < 0 ? near.id : null,
            outsideRail: rail !== null && rail < 0 };
    }
}

/** The way from `eye` to the right in the picture, level. */
export const rightOf = (forward: V3): V3 => unit(cross(forward, [0, 1, 0]));
