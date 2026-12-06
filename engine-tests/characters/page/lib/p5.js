// P5: the mantle's root motion. The character climbs onto a ledge with its mantle (the Skywright's own, onto the
// 1.335 m ledge whose lip is 0.45 m ahead; Rafi's is the Skywright's shared to him, onto the same ledge scaled by
// his hip height). While it plays, the engine moves the character's root along the hips' own track (the game's
// capsule rises and moves with the body) and holds the body where the clip has it; at the end it hands over to the
// idle on the ledge top with a 0.2 s cross-fade, the idle stood so the planted foot stays where it is.
// The clip as authored says when each foot is on a surface and when each palm is on the top; the engine plants
// the feet then (the file's foot tilt taken out) and pins the palms on the top then, and keeps hands out of the
// ledge the rest of the time.
import * as pc from 'playcanvas';
import * as M from './m.js';
import { Box, Ground } from './shapes.js';
import { FeetOnGround, HandSettle, Sole, P, R, setWorldPos, plantWeight, limbClear } from './ik.js';
import { contactSlide } from './p2.js';

export const LEDGE = { top: 1.335, lip: 0.45 };

/**
 * The clip as authored at the start spot (root at the origin), at `fps`: the hips, each foot's lowest boot point
 * over the surface under it (the floor, or the ledge top once the foot is past the lip and up there), each palm
 * socket. Feet are on a surface while their boot's lowest point is under 2 cm over it (a boot sunk by the file's
 * tilt counts); palms are on the top while the socket is within 4 mm of it, past the lip and still.
 */
export function mantleContacts(ch, clip, top, lip, fps = 60) {
    const keepP = ch.root.getPosition().clone(), keepR = ch.root.getRotation().clone();
    ch.root.setPosition(0, 0, 0); ch.root.setRotation(pc.Quat.IDENTITY);
    const dur = ch.tracks.get(clip).duration;
    const n = Math.round(dur * fps);
    const soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    const boots = Int32Array.from([...soles.L.boot, ...soles.R.boot]);
    const hips = [], feet = { L: [], R: [] }, socks = { L: [], R: [] }, ups = { L: [], R: [] };
    for (let i = 0; i <= n; i++) {
        ch.pose([{ clip, time: Math.min(i / fps, dur) }]);
        hips.push(P(ch.need('Hip')));
        const pts = ch.skin(boots);
        for (const s of ['L', 'R']) {
            let low = Infinity, cx = 0, cz = 0, c = 0;
            for (const v of soles[s].boot) if (pts[v * 3 + 1] < low) low = pts[v * 3 + 1];
            for (const b of soles[s].bottom) { if (b.onToe) continue; cx += pts[b.v * 3]; cz += pts[b.v * 3 + 2]; c++; }
            cx /= c; cz /= c;
            const sup = cx > lip + 0.005 && low > top - 0.12 ? top : 0;
            feet[s].push({ gap: low - sup, sup, cx, cz });
            ups[s].push(M.qRotate(M.qConj(R(soles[s].foot)), [0, 1, 0]));
            socks[s].push(P(ch.need(`${s}_PalmSocket`)));
        }
    }
    ch.root.setPosition(keepP); ch.root.setRotation(keepR);
    const footOn = {}, fix = {}, palmOn = {};
    for (const s of ['L', 'R']) {
        footOn[s] = feet[s].map((x) => x.gap < 0.02);
        // the file's foot tilt, per contact window (the stand-in's run-up boots are tilted, its ledge-top boots
        // flat): world up in the foot's frame over the window, turned onto the sole's up; between windows the
        // correction turns smoothly from one window's to the next
        const wins = windows(footOn[s]).map(([a, b]) => {
            let acc = [0, 0, 0];
            for (let i = a; i <= b; i++) acc = M.add(acc, ups[s][i]);
            return { a, b, q: M.qFromTo(soles[s].upLocal, M.norm(acc)) };
        });
        fix[s] = feet[s].map((x, i) => {
            if (!wins.length) return [0, 0, 0, 1];
            const inside = wins.find((w) => i >= w.a && i <= w.b);
            if (inside) return inside.q;
            const prev = [...wins].reverse().find((w) => w.b < i), next = wins.find((w) => w.a > i);
            if (!prev) return next.q;
            if (!next) return prev.q;
            const u = (i - prev.b) / (next.a - prev.b);
            return M.qSlerp(prev.q, next.q, u * u * (3 - 2 * u));
        });
        fix[s].windows = wins.map((w) => [w.a, w.b, M.round(2 * Math.acos(Math.min(1, Math.abs(w.q[3]))) * M.DEG, 1)]);
        palmOn[s] = socks[s].map((p, i) => {
            const q = socks[s][Math.min(n, i + 1)], o = socks[s][Math.max(0, i - 1)];
            const speed = M.dist(q, o) * fps / 2;
            return p[0] > lip + 0.01 && Math.abs(p[1] - top) < 0.004 && speed < 0.05;
        });
    }
    // the surface each foot is on, or heading for or leaving within 0.1 s (the plant eases in and out over that),
    // so a foot easing onto the ledge top is never pulled toward the floor under the lip
    const near = Math.round(0.1 * fps);
    const supFor = {};
    for (const s of ['L', 'R']) {
        supFor[s] = feet[s].map((x, i) => {
            if (footOn[s][i]) return x.sup;
            for (let d = 1; d <= near; d++) {
                if (i + d <= n && footOn[s][i + d]) return feet[s][i + d].sup;
                if (i - d >= 0 && footOn[s][i - d]) return feet[s][i - d].sup;
            }
            return x.sup;
        });
    }
    return { fps, n, hips, feet, footOn, supFor, fix, palmOn, fixDeg: { L: fix.L.windows, R: fix.R.windows } };
}

/** Windows of frames where `on` is true, as [first, last] pairs. */
function windows(on) {
    const out = [];
    let a = -1;
    on.forEach((x, i) => { if (x && a < 0) a = i; if (!x && a >= 0) { out.push([a, i - 1]); a = -1; } });
    if (a >= 0) out.push([a, on.length - 1]);
    return out;
}

export class MantleScene {
    /**
     * @param k the ledge's scale (a shared clip on a smaller body: the hip ratio)
     * @param handsFrom the contacts whose palm windows the hands follow (the source rig's own, for a shared clip)
     */
    constructor(ctx, ch, { clip = 'mantle', idle = 'idle', k = 1, handsFrom = null } = {}) {
        this.ctx = ctx; this.ch = ch; this.clip = clip; this.idle = idle;
        this.k = k;
        this.top = LEDGE.top * k;
        this.lip = LEDGE.lip * k;
        // the ledge block: its face the plane `lip` ahead of the start (+X: the built people face +X), 2 m deep
        this.box = Box.aabb([this.lip, 0, -1.2], [this.lip + 2.0, this.top, 1.2], 'ledge');
        this.floor = new Ground([0, 0, 0], [0, 1, 0]);
        this.ledgeTop = new Ground([0, this.top, 0], [0, 1, 0]);
        this.duration = ch.tracks.get(clip).duration;
        this.fade = 0.2;
        this.after = 1.0;   // seconds of idle on the ledge top after the fade
        this.total = this.duration + this.fade + this.after;
        this.c = mantleContacts(ch, clip, this.top, this.lip, 60);
        this.palmOn = (handsFrom || this.c).palmOn;
        this.hip0 = this.c.hips[0];
        // the idle's hips and left sole with the root at the origin, at each 1/60 s of the fade and after
        ch.root.setPosition(0, 0, 0); ch.root.setRotation(pc.Quat.IDENTITY);
        const sole = new Sole(ch, 'L');
        this.idleHips = [];
        let idleL = null;
        for (let i = 0; i <= Math.round((this.fade + this.after) * 60) + 1; i++) {
            ch.pose([{ clip: idle, time: i / 60 }]);
            this.idleHips.push(P(ch.need('Hip')));
            if (i === 0) {
                const pts = ch.skin(sole.boot);
                let cx = 0, cz = 0, c = 0;
                for (const b of sole.bottom) { if (b.onToe) continue; cx += pts[b.v * 3]; cz += pts[b.v * 3 + 2]; c++; }
                idleL = [cx / c, cz / c];
            }
        }
        // the idle on top is stood so its left foot (the one planted as the clip ends) lands where the clip's is
        const last = this.c.feet.L[this.c.n];
        this.endRoot = [last.cx - idleL[0], this.top, last.cz - idleL[1]];
        this.rootEnd = this.rootAt(this.duration);
        this.feet = new FeetOnGround(ch, { clipReachDrops: false });
        this.hands = { L: new HandSettle(ch, 'L'), R: new HandSettle(ch, 'R') };
        this.soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
        this.legVerts = Object.fromEntries(['L', 'R'].map((s) => [s, ch.verticesOn(['Thigh', 'Calf', 'Foot', 'ToeBase'].map((j) => `${s}_${j}`), 0.5)]));
        this.pin = { L: null, R: null };
        // heel heights over the surface under the foot, with the file's tilt taken out, at their lowest on a surface
        this.heelMin = {};
        for (const s of ['L', 'R']) this.heelMin[s] = 0;
    }
    /** The authored track at time t (1/60 s samples, linear between). */
    at(list, t) {
        const i = Math.min(list.length - 1, Math.max(0, t * 60));
        const a = Math.floor(i), b = Math.min(list.length - 1, a + 1);
        return M.lerp3(list[a], list[b], i - a);
    }
    /** The root's place: the hips' own track from the start, its height held between the floor and the top. */
    rootAt(t) {
        const h = this.at(this.c.hips, Math.min(t, this.duration));
        return [h[0] - this.hip0[0], Math.max(0, Math.min(this.top, h[1] - this.hip0[1])), h[2] - this.hip0[2]];
    }
    /**
     * Game time t: poses the body with root motion and returns before placement (the lossless check reads it
     * there); `place` then puts the feet and hands on what they touch.
     */
    pose(t) {
        const ch = this.ch;
        if (t <= this.duration) {
            const root = this.rootAt(t);
            ch.root.setPosition(root[0], root[1], root[2]);
            ch.root.setRotation(pc.Quat.IDENTITY);
            ch.pose([{ clip: this.clip, time: t }]);
            // the body stays where the clip as authored has it: the hips back by the root's move
            setWorldPos(ch.need('Hip'), this.at(this.c.hips, t));
            return { phase: 'mantle', root, w: 0 };
        }
        const u = t - this.duration;
        const w0 = Math.min(1, u / this.fade);
        const w = w0 * w0 * (3 - 2 * w0);
        const root = M.lerp3(this.rootEnd, this.endRoot, w);
        ch.root.setPosition(root[0], root[1], root[2]);
        ch.root.setRotation(pc.Quat.IDENTITY);
        const idleHip = M.add(this.endRoot, this.at(this.idleHips, u));
        if (w0 < 1) {
            // the mantle's last pose (held where it ended) cross-faded into the idle on top
            ch.pose([{ clip: this.clip, time: this.duration }, { clip: this.idle, time: u, weight: w }]);
            setWorldPos(ch.need('Hip'), M.lerp3(this.c.hips[this.c.n], idleHip, w));
        } else {
            ch.pose([{ clip: this.idle, time: u }]);
            setWorldPos(ch.need('Hip'), idleHip);
        }
        return { phase: w0 < 1 ? 'fade' : 'idle', root, w };
    }
    /** The feet on the surface under them while the clip has them there, the palms on the top in their windows. */
    place(t, st) {
        const ch = this.ch, c = this.c;
        const fi = Math.min(c.n, Math.round(Math.min(t, this.duration) * 60));
        const w = {};
        for (const s of ['L', 'R']) {
            // the surface under the foot: in the clip, the one it is on or heading for; after it, the top
            const onTop = st.phase !== 'mantle' || c.supFor[s][fi] > 0;
            const ground = onTop ? this.ledgeTop : this.floor;
            // plant: the sole turned onto the surface and put on it; ball: held where it touched down (from the
            // touch-down frame on, never before it, so it isn't held in the air). In the run-up the clip's feet
            // slide in place, so they are planted but not held. The left foot is down as the clip ends and stays
            // down; the right steps from the air to the idle's place over the fade, then is held.
            let plant, ball;
            if (st.phase === 'mantle') {
                const tt = Math.min(t, this.duration);
                plant = plantWeight(c.footOn[s], 60, tt, false, 0.1, 0.1);
                ball = onTop ? plantWeight(c.footOn[s], 60, tt, false, 0.0, 0.1) : 0;
            } else if (s === 'L' || st.phase === 'idle') { plant = 1; ball = 1; }
            else { plant = st.w; ball = 0; }
            // the file's tilt taken out as far as the foot is planted (a swinging foot keeps the clip's turn, so
            // its toes don't swing into the ledge's face)
            // a foot touching nothing is left exactly as the clip has it (re-solving a leg hanging straight down
            // the ledge's face bent its knee forward into the lip)
            if (plant <= 1e-4) { w[s] = { skip: true }; continue; }
            const fixQ = M.qSlerp([0, 0, 0, 1], st.phase === 'mantle' ? c.fix[s][fi] : c.fix[s][c.n], plant);
            w[s] = { plant, lock: 0, ball, fix: fixQ, heelMin: this.heelMin[s], floorY: onTop ? this.top : 0, ground };
        }
        // the mantle is authored for this ledge, and its bent legs reach the surfaces on their own: the hips stay
        // where the clip has them (lowering them for a foot put the right thigh 10 mm into the lip); on top, in the
        // fade and the idle, they may ease down as on any ground
        this.feet.noDrop = st.phase === 'mantle';
        const feet = this.feet.apply(this.floor, w, 1 / 60);
        // a leg touching nothing kept out of the ledge (the clip's right thigh brushes the lip, 2.4 mm in at 60 a second)
        for (const s of ['L', 'R']) if (w[s].skip) limbClear(ch, this.soles[s].thigh, this.legVerts[s], this.box, 0.0009);
        // the hands: pinned on the top through the palm windows (eased in and out over 0.1 s), kept out of the
        // ledge the rest of the time
        const hands = {};
        for (const s of ['L', 'R']) {
            const hs = this.hands[s];
            const hw = st.phase === 'mantle' ? plantWeight(this.palmOn[s], 60, Math.min(t, this.duration), false, 0.1, 0.1) : 0;
            if (hw <= 0) { this.pin[s] = null; hs.clear(this.box, 0.0009); continue; }
            const before = P(hs.hand);
            // 1. the palm onto the top (held where it first landed, once it has); 2. any finger inside the top freed;
            // 3. the whole hand, fingers too, turned a little and moved along the top's normal so none of it is more
            // than 0.6 mm in while the palm comes as close as it can (the ball of the thumb sits under the palm's
            // plane); 4. the fingers curled down onto the top, never deeper than that
            if (this.pin[s]) hs.shift(M.sub(this.pin[s], P(hs.socket)));
            else hs.settle(this.box, { palmGap: 0.0015, maxIn: 0.0008, maxShift: 0.05, fingers: false });
            for (const f of hs.F) hs.free(this.box, f, 0.0004);
            const fit = hs.fitFlat(this.box, { maxIn: 0.0008, all: true });
            hands[s] = hs.settle(this.box, { palmGap: 0.0015, maxIn: 0.0008, maxShift: 0.05, move: false });
            hands[s].fit = fit;
            if (hw < 1) {
                // part way in or out: the hand between the clip's place and the settled one, kept out of the top
                // (a shared clip's own hand may be inside it: Rafi's right hand 7 to 9 mm as it lets go)
                const after = P(hs.hand);
                hs.shift(M.scale(M.sub(before, after), 1 - hw));
                hs.clear(this.box, 0.0009);
            } else if (!this.pin[s]) this.pin[s] = P(hs.socket);
            hands[s].weight = hw;
        }
        return { feet, hands, fi };
    }
    step(t) { const st = this.pose(t); return { ...st, ...this.place(t, st) }; }
}

/** A character's mantle scene: its own mantle, or `shareFrom`'s shared to it (ledge scaled, the source's palm windows). */
export async function mantleFor(ctx, ch, shareFrom = null) {
    let clip = 'mantle', k = 1, handsFrom = null;
    if (shareFrom) {
        const { shareClip } = await import('./p6.js');
        clip = await shareClip(ctx, shareFrom, ch, 'mantle');
        k = ch.shareRatio;
        // the palm windows are the source clip's own, on the source body at its own ledge (the same frames)
        const src = ctx.make(shareFrom, `${shareFrom}-p5src`);
        src.lean();
        src.root.enabled = false;
        handsFrom = mantleContacts(src, 'mantle', LEDGE.top, LEDGE.lip, 60);
        src.root.destroy();
    }
    return { clip, k, sc: new MantleScene(ctx, ch, { clip, k, handsFrom }) };
}

export async function p5_mantle(ctx, { id = 'skywright', shareFrom = null } = {}) {
    const ch = ctx.make(id, id + '-p5');
    ch.lean();
    const { clip, sc } = await mantleFor(ctx, ch, shareFrom);
    const frames = Math.round(sc.total * 60);
    const height = /rafi/.test(ch.glb.name) ? 1.10 : 1.25;
    // P5.1: the clip as authored at the start spot, every joint but BoneRoot (the skeleton's root, which the
    // root motion moves by definition)
    const names = ch.sd.jointNames;
    const body = names.map((n, j) => j).filter((j) => names[j] !== 'BoneRoot');
    const ref = [];
    ch.root.setPosition(0, 0, 0); ch.root.setRotation(pc.Quat.IDENTITY);
    for (let i = 0; i <= Math.round(sc.duration * 60); i++) {
        ch.pose([{ clip, time: Math.min(i / 60, sc.duration) }]);
        ref.push(names.map((n) => P(ch.need(n))));
    }
    const res = { lossless: 0, losslessAt: null, ledgeIn: 0, ledgeInAt: null, palmFrames: 0, palmMiss: 0, palmGap: 0, palmIn: 0, fadeSlide: { L: 0, R: 0 }, runupSlide: 0 };
    const owner = (v) => { let b = 0, w = 0; for (let i = 0; i < 4; i++) if (ch.sd.weights[v * 4 + i] > w) { w = ch.sd.weights[v * 4 + i]; b = ch.sd.joints[v * 4 + i]; } return names[b]; };
    const fadeStart = Math.round(sc.duration * 60), fadeEnd = fadeStart + Math.round(sc.fade * 60);
    const moves = [];
    let prevJ = null;
    const stance = { L: null, R: null };
    let rootPrev = null, rootJump = 0;
    for (let i = 0; i <= frames; i++) {
        const t = i / 60;
        const st = sc.pose(t);
        if (st.phase === 'mantle' && i < ref.length) {
            for (const j of body) {
                const d = M.dist(P(ch.need(names[j])), ref[i][j]) * 1000;
                if (d > res.lossless) { res.lossless = d; res.losslessAt = { frame: i, joint: names[j] }; }
            }
        }
        const pl = sc.place(t, st);
        const J = names.map((n) => P(ch.need(n)));
        if (prevJ) moves.push(Math.max(...J.map((p, j) => M.dist(p, prevJ[j]))));
        prevJ = J;
        if (rootPrev) rootJump = Math.max(rootJump, M.dist(st.root, rootPrev));
        rootPrev = st.root;
        const pts = ch.skin(null);
        // P5.4: no skin more than 2 mm inside the ledge
        for (let v = 0; v < ch.sd.count; v++) {
            const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]];
            if (p[0] < sc.lip - 0.01 || p[1] > sc.top + 0.01) continue;
            const d = sc.box.sdf(p);
            if (d < res.ledgeIn) { res.ledgeIn = d; res.ledgeInAt = { frame: i, bone: owner(v), phase: st.phase }; }
        }
        // P5.4: a palm in its window (full weight) lies within 3 mm of the top and never 1 mm into it
        for (const s of ['L', 'R']) {
            const h = pl.hands[s];
            if (!h || h.weight < 1) continue;
            res.palmFrames++;
            let g = Infinity, d = Infinity;
            for (const v of sc.hands[s].palmVerts) g = Math.min(g, sc.box.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]));
            for (const v of sc.hands[s].handVerts) d = Math.min(d, sc.box.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]));
            res.palmGap = Math.max(res.palmGap, g * 1000);
            if (-d * 1000 > res.palmIn) {
                res.palmIn = -d * 1000;
                let dv = -1, dd = Infinity;
                for (const v of sc.hands[s].handVerts) { const x = sc.box.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]); if (x < dd) { dd = x; dv = v; } }
                res.palmInAt = { frame: i, side: s, bone: owner(dv) };
            }
            if (g > 0.003 || d < -0.001) res.palmMiss++;
        }
        // P5.2: the planted feet's slide over the fade (skin touching the top, as P2 measures it)
        if (i >= fadeStart && i <= fadeEnd) {
            for (const s of ['L', 'R']) {
                const planted = s === 'L' || st.phase === 'idle';   // the right foot steps during the fade
                if (!planted) { stance[s] = null; continue; }
                if (!stance[s]) stance[s] = { path: 0, prev: null };
                const cs = contactSlide(sc.ledgeTop, sc.soles[s].boot, pts, stance[s].prev);
                if (cs.step !== null) stance[s].path += cs.step;
                stance[s].prev = cs.now;
                res.fadeSlide[s] = Math.max(res.fadeSlide[s], stance[s].path);
            }
        }
    }
    // P5.2: the joints' moves at the hand-over against the frames on either side
    let pop = 0, popAt = null;
    for (let i = fadeStart - 2; i <= fadeEnd + 1; i++) {
        if (i < 1 || i >= moves.length - 1) continue;
        const excess = moves[i] - Math.max(moves[i - 1], moves[i + 1]);
        if (excess > pop) { pop = excess; popAt = i; }
    }
    // P5.3: the feet at the end, on the ledge top
    const pts = ch.skin(null);
    const ends = {};
    for (const s of ['L', 'R']) {
        let low = Infinity;
        for (const v of sc.soles[s].boot) low = Math.min(low, pts[v * 3 + 1] - sc.top);
        ends[s] = M.round(low * 1000, 2);
    }
    ch.root.destroy();
    const r2 = (x) => M.round(x, 2);
    const out = {
        id: shareFrom ? `${id} with ${shareFrom}'s mantle` : id, clip, ledgeTopM: M.round(sc.top, 4), lipM: M.round(sc.lip, 4), seconds: r2(sc.total),
        rootStartToEndM: sc.endRoot.map((x) => M.round(x, 3)), rootStepWorstMm: r2(rootJump * 1000), fileFootTiltDeg: sc.c.fixDeg,
        footWindows: { L: windows(sc.c.footOn.L), R: windows(sc.c.footOn.R) }, palmWindows: { L: windows(sc.palmOn.L), R: windows(sc.palmOn.R) },
        losslessWorstMm: M.round(res.lossless, 4), losslessAt: res.losslessAt,
        popWorstMm: r2(pop * 1000), popAtFrame: popAt, fadeSlideMm: { L: r2(res.fadeSlide.L * 1000), R: r2(res.fadeSlide.R * 1000) }, slideLimitMm: r2(height * 10),
        feetEndMm: ends, ledgeInWorstMm: r2(res.ledgeIn * 1000), ledgeInAt: res.ledgeInAt,
        palmFrames: res.palmFrames, palmMissFrames: res.palmMiss, palmWorstGapMm: r2(res.palmGap), palmWorstInMm: r2(res.palmIn), palmInAt: res.palmInAt || null
    };
    out.marks = {
        '5.1': res.lossless <= 1,
        '5.2': pop <= 0.02 && Math.max(res.fadeSlide.L, res.fadeSlide.R) <= height * 0.01,
        '5.3': Object.values(ends).every((x) => x >= -2 && x <= 5),
        '5.4': res.ledgeIn >= -0.002 && res.palmMiss === 0 && res.palmFrames > 0
    };
    return out;
}
