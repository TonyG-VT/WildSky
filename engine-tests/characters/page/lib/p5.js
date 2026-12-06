// P5: the mantle's root motion. The character climbs onto a ledge with its mantle (the Skywright's own, onto the
// 1.335 m ledge whose lip is 0.45 m ahead; Rafi's is the Skywright's shared to him, onto the same ledge scaled by
// his hip height). While it plays, the engine moves the character's root along the hips' ground track and holds
// the body where the clip has it; at the end it hands over to the idle on the ledge top with a 0.2 s cross-fade.
// The feet are placed on the ground or the ledge top as in P2, and the palms settled onto the ledge top.
import * as pc from 'playcanvas';
import * as M from './m.js';
import { Box, Ground } from './shapes.js';
import { FeetOnGround, HandSettle, Sole, P, R, setWorldPos } from './ik.js';
import { FINGERS } from './rig.js';

const LEDGE = { top: 1.335, lip: 0.45 };

export class MantleScene {
    constructor(ctx, ch, { clip = 'mantle', idle = 'idle', k = 1 } = {}) {
        this.ctx = ctx; this.ch = ch; this.clip = clip; this.idle = idle;
        this.k = k;
        this.top = LEDGE.top * k;
        this.lip = LEDGE.lip * k;
        // the ledge block: its face the plane 0.45 m ahead of the start (+X: the built people face +X), 2 m deep
        this.box = Box.aabb([this.lip, 0, -1.2], [this.lip + 2.0, this.top, 1.2], 'ledge');
        this.floor = new Ground([0, 0, 0], [0, 1, 0]);
        this.ledgeTop = new Ground([0, this.top, 0], [0, 1, 0]);
        this.duration = ch.tracks.get(clip).duration;
        this.fade = 0.2;
        this.after = 1.0;   // seconds of idle on the ledge top after the fade
        this.total = this.duration + this.fade + this.after;
        // the clip's own hips, to take its travel out: where they are at each 1/60 s, the root at the origin
        this.track = [];
        ch.root.setPosition(0, 0, 0); ch.root.setRotation(pc.Quat.IDENTITY);
        const n = Math.round(this.duration * 60);
        for (let i = 0; i <= n; i++) { ch.pose([{ clip, time: Math.min(i / 60, this.duration) }]); this.track.push(P(ch.need('Hip'))); }
        ch.pose([{ clip: idle, time: 0 }]);
        this.idleHip = P(ch.need('Hip'));
        this.end = this.track[this.track.length - 1];
        // where the root stands for the idle on top: under the clip's last hips, on the ledge top
        this.endRoot = [this.end[0] - this.idleHip[0], this.top, this.end[2] - this.idleHip[2]];
        this.feet = new FeetOnGround(ch, { noDrop: false });
        this.hands = { L: new HandSettle(ch, 'L'), R: new HandSettle(ch, 'R') };
        this.soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    }
    hipAt(t) {
        const i = Math.min(this.track.length - 1, Math.max(0, t * 60));
        const a = Math.floor(i), b = Math.min(this.track.length - 1, a + 1);
        return M.lerp3(this.track[a], this.track[b], i - a);
    }
    /**
     * Game time t: the root follows the hips' ground track (x and z), the body held where the clip has it; the
     * root's height steps onto the ledge top once the clip is done. Returns what moved.
     */
    step(t) {
        const ch = this.ch;
        if (t <= this.duration) {
            const hip = this.hipAt(t);
            const travel = [hip[0] - this.track[0][0], 0, hip[2] - this.track[0][2]];
            ch.root.setPosition(travel[0], 0, travel[2]);
            ch.root.setRotation(pc.Quat.IDENTITY);
            ch.pose([{ clip: this.clip, time: t }]);
            // the body stays where the clip as authored has it: the hips back by the root's move
            setWorldPos(ch.need('Hip'), hip);
            this.placeOn(t);
            return { phase: 'mantle', root: travel };
        }
        const u = t - this.duration;
        ch.root.setPosition(this.endRoot[0], this.endRoot[1], this.endRoot[2]);
        ch.root.setRotation(pc.Quat.IDENTITY);
        const w = Math.min(1, u / this.fade);
        if (w < 1) {
            // the mantle's last pose (held where it ended) blended into the idle on top
            ch.pose([{ clip: this.clip, time: this.duration }, { clip: this.idle, time: u, weight: w * w * (3 - 2 * w) }]);
            const hipEnd = this.end, hipIdle = M.add(this.endRoot, this.idleHip);
            setWorldPos(ch.need('Hip'), M.lerp3(hipEnd, hipIdle, w * w * (3 - 2 * w)));
        } else ch.pose([{ clip: this.idle, time: u }]);
        this.placeOn(t);
        return { phase: w < 1 ? 'fade' : 'idle', root: this.endRoot };
    }
    /** Feet onto whichever top is under them (the ground or the ledge), palms on the ledge top while they press it. */
    placeOn(t) {
        const ch = this.ch;
        const w = {};
        let ground = null;
        for (const s of ['L', 'R']) {
            const sole = this.soles[s];
            const fp = P(sole.foot);
            const onLedge = fp[0] > this.lip + 0.02 && fp[1] > this.top - 0.25;
            const floor = onLedge ? this.ledgeTop : this.floor;
            let low = Infinity;
            for (const x of sole.heelPoints(fp, R(sole.foot))) low = Math.min(low, x[1] - (onLedge ? this.top : 0));
            const near = low < 0.04;
            if (!near) { w[s] = { skip: true }; continue; }
            w[s] = { plant: 1, lock: 0, ball: 0, floorY: onLedge ? this.top : 0 };
            ground = floor;
        }
        if (ground) this.feet.apply(ground, w, 1 / 60);
        for (const s of ['L', 'R']) {
            const hs = this.hands[s];
            const sp = P(hs.socket);
            // a palm at the ledge top (within 3 cm of it, over it): settled onto it
            if (sp[0] > this.lip - 0.02 && Math.abs(sp[1] - this.top) < 0.03) hs.settle(this.box, { palmGap: 0.0015, maxIn: 0.0008, fingers: true });
        }
    }
}

export async function p5_mantle(ctx, { id = 'skywright', shareFrom = null } = {}) {
    const ch = ctx.make(id, id + '-p5');
    ch.lean();
    let clip = 'mantle', idle = 'idle', k = 1;
    if (shareFrom) {
        const { shareClip, hipRatio } = await import('./p6.js');
        clip = await shareClip(ctx, shareFrom, ch, 'mantle');
        k = ch.shareRatio;
    }
    const sc = new MantleScene(ctx, ch, { clip, idle, k });
    const frames = Math.round(sc.total * 60);
    // P5.1: the clip as authored at the start spot, for the lossless check
    const ref = [];
    {
        ch.root.setPosition(0, 0, 0); ch.root.setRotation(pc.Quat.IDENTITY);
        for (let i = 0; i <= Math.round(sc.duration * 60); i++) {
            ch.pose([{ clip, time: Math.min(i / 60, sc.duration) }]);
            ref.push(ch.sd.jointNames.map((n) => P(ch.need(n))));
        }
    }
    const res = { losslessWorstMm: 0, popWorstMm: 0, fadeSlideMm: 0, feetEndMm: null, ledgeInWorstMm: 0, palmMiss: 0, palmFrames: 0, palmWorstGapMm: 0, palmWorstInMm: 0 };
    const all = null;
    const palm = { L: sc.hands.L.palmVerts, R: sc.hands.R.palmVerts };
    let prevJ = null, prevMove = 0, prev2Move = 0;
    const moves = [];
    const fadeStart = Math.round(sc.duration * 60);
    const footStart = {};
    for (let i = 0; i <= frames; i++) {
        const t = i / 60;
        const st = sc.step(t);
        const J = ch.sd.jointNames.map((n) => P(ch.need(n)));
        // P5.1 (before the feet and hands are placed would be the pure clip; the placement moves only limbs, so
        // the check is on the trunk and head, which nothing but the root motion moves)
        if (st.phase === 'mantle' && i < ref.length) {
            for (const nm of ['Hip', 'Pelvis', 'Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'Head']) {
                const j = ch.sd.jointNames.indexOf(nm);
                res.losslessWorstMm = Math.max(res.losslessWorstMm, M.dist(J[j], ref[i][j]) * 1000);
            }
        }
        if (prevJ) moves.push(Math.max(...J.map((p, j) => M.dist(p, prevJ[j]))));
        prevJ = J;
        const pts = ch.skin(all);
        // P5.4: no skin more than 2 mm inside the ledge; a palm pressing the top within 3 mm and never 1 mm into it
        let inWorst = Infinity;
        for (let v = 0; v < ch.sd.count; v++) {
            const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]];
            if (p[0] < sc.lip - 0.01 || p[1] > sc.top + 0.01) continue;
            inWorst = Math.min(inWorst, sc.box.sdf(p));
        }
        res.ledgeInWorstMm = Math.min(res.ledgeInWorstMm, inWorst * 1000);
        for (const s of ['L', 'R']) {
            const sp = P(sc.hands[s].socket);
            if (st.phase !== 'mantle' || !(sp[0] > sc.lip + 0.01 && Math.abs(sp[1] - sc.top) < 0.012)) continue;
            res.palmFrames++;
            let g = Infinity, d = Infinity;
            for (const v of palm[s]) g = Math.min(g, sc.box.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]));
            for (const v of sc.hands[s].handVerts) d = Math.min(d, sc.box.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]));
            res.palmWorstGapMm = Math.max(res.palmWorstGapMm, g * 1000);
            res.palmWorstInMm = Math.max(res.palmWorstInMm, -d * 1000);
            if (g > 0.003 || d < -0.001) res.palmMiss++;
        }
        // P5.2: over the fade, the planted feet's slide
        if (i >= fadeStart && i <= fadeStart + Math.round(sc.fade * 60)) {
            for (const s of ['L', 'R']) {
                const c = P(sc.soles[s].foot);
                if (!footStart[s]) footStart[s] = c;
                res.fadeSlideMm = Math.max(res.fadeSlideMm, Math.hypot(c[0] - footStart[s][0], c[2] - footStart[s][2]) * 1000);
            }
        }
    }
    // P5.2: the joints' moves at the hand-over against the frames on either side
    for (let i = fadeStart - 2; i <= fadeStart + Math.round(sc.fade * 60) + 1; i++) {
        if (i < 1 || i >= moves.length - 1) continue;
        const excess = moves[i] - Math.max(moves[i - 1], moves[i + 1]);
        res.popWorstMm = Math.max(res.popWorstMm, excess * 1000);
    }
    // P5.3: the feet at the end, on the ledge top
    const pts = ch.skin(null);
    const ends = {};
    for (const s of ['L', 'R']) {
        let low = Infinity;
        for (const v of sc.soles[s].boot) low = Math.min(low, pts[v * 3 + 1] - sc.top);
        ends[s] = M.round(low * 1000, 2);
    }
    res.feetEndMm = ends;
    ch.root.destroy();
    const height = /rafi/.test(ch.glb.name) ? 1.10 : 1.25;
    const r2 = (x) => M.round(x, 2);
    const out = {
        id, shared: !!shareFrom, ledgeTopM: M.round(sc.top, 4), lipM: M.round(sc.lip, 4), seconds: r2(sc.total), rootTravelM: sc.endRoot.map((x) => M.round(x, 3)),
        losslessWorstMm: M.round(res.losslessWorstMm, 4), popWorstMm: r2(res.popWorstMm), fadeSlideMm: r2(res.fadeSlideMm), slideLimitMm: r2(height * 10), feetEndMm: res.feetEndMm,
        ledgeInWorstMm: r2(res.ledgeInWorstMm), palmFrames: res.palmFrames, palmMissFrames: res.palmMiss, palmWorstGapMm: r2(res.palmWorstGapMm), palmWorstInMm: r2(res.palmWorstInMm)
    };
    out.marks = {
        '5.1': res.losslessWorstMm <= 1,
        '5.2': res.popWorstMm <= 20 && res.fadeSlideMm <= height * 10,
        '5.3': Object.values(ends).every((x) => x >= -2 && x <= 5),
        '5.4': res.ledgeInWorstMm >= -2 && res.palmMiss === 0
    };
    return out;
}
