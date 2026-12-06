// Runtime IK laid over the clips each frame, after the evaluator: a two-bone limb solve with the clip's
// own elbow or knee side, feet placed on any ground (flat, sloped, a ledge), and the clip's planted
// windows read from the clip itself. Everything reads and writes the engine's own nodes.
import * as pc from 'playcanvas';
import * as M from './m.js';

const _q = new pc.Quat();
const _v = new pc.Vec3();

export const P = (n) => { const p = n.getPosition(); return [p.x, p.y, p.z]; };
export const R = (n) => { const q = n.getRotation(); return [q.x, q.y, q.z, q.w]; };
export function setWorldRot(n, q) { _q.set(q[0], q[1], q[2], q[3]); n.setRotation(_q); }
export function setWorldPos(n, p) { _v.set(p[0], p[1], p[2]); n.setPosition(_v); }
/** Turns a node in world space by q (premultiplied). */
export function turn(n, q) { setWorldRot(n, M.qMul(q, R(n))); }

/**
 * Two-bone IK: turns `upper` and `mid` so `end` reaches `target` (clamped to `maxShare` of the limb's
 * length), keeping the middle joint on the side of `pole` (a world point the knee or elbow points toward).
 * Returns the share of the limb's length used and the joint's bend in degrees.
 */
export function twoBone(upper, mid, end, target, pole, maxShare = 0.995) {
    const a = P(upper), b = P(mid), c = P(end);
    const l1 = M.dist(a, b), l2 = M.dist(b, c);
    const toT = M.sub(target, a);
    let d = M.len(toT);
    const reach = l1 + l2;
    const share = d / reach;
    d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-4), reach * maxShare);
    const dir = M.norm(toT);
    let side = M.sub(pole, a);
    side = M.sub(side, M.scale(dir, M.dot(side, dir)));
    if (M.len(side) < 1e-6) side = M.sub(b, a), side = M.sub(side, M.scale(dir, M.dot(side, dir)));
    side = M.norm(side);
    const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const sinA = Math.sqrt(1 - cosA * cosA);
    const bNew = M.add(a, M.add(M.scale(dir, l1 * cosA), M.scale(side, l1 * sinA)));
    turn(upper, M.qFromTo(M.sub(b, a), M.sub(bNew, a)));
    const b2 = P(mid), c2 = P(end);
    const tEnd = M.add(a, M.scale(dir, d));
    turn(mid, M.qFromTo(M.sub(c2, b2), M.sub(tEnd, b2)));
    const bend = 180 - M.angleBetween(M.sub(P(upper), P(mid)), M.sub(P(end), P(mid)));
    return { share, used: d / reach, bend };
}

/** A pole point for a limb from its current pose: out from the line hip-ankle through the knee. */
export function poleOf(upper, mid, end, biasDir, bias = 0.03) {
    const a = P(upper), b = P(mid), c = P(end);
    const ac = M.sub(c, a);
    const t = M.dot(M.sub(b, a), ac) / Math.max(1e-9, M.dot(ac, ac));
    const onLine = M.add(a, M.scale(ac, t));
    // the knee's own side, leaned toward biasDir: when the limb is nearly straight its side is undefined and
    // would flip from frame to frame, so the lean (3 cm against a bent knee's 5 to 20) decides it
    const off = M.add(M.sub(b, onLine), M.scale(biasDir, bias));
    return M.add(b, M.scale(M.norm(off), 0.5));
}

/**
 * A foot's sole, read from the character's bind pose: the boot's points, its bottom points (within 6 mm of
 * its lowest at rest, where the sole is flat on the floor), each in the frame of the bone it rides, and
 * the sole's up and forward directions in the foot bone's frame.
 */
export class Sole {
    constructor(ch, side) {
        this.side = side;
        this.foot = ch.need(`${side}_Foot`);
        this.toe = ch.need(`${side}_ToeBase`);
        this.calf = ch.need(`${side}_Calf`);
        this.thigh = ch.need(`${side}_Thigh`);
        this.boot = ch.verticesOn([`${side}_Foot`, `${side}_ToeBase`], 0.5);
        const names = ch.sd.jointNames;
        const jf = names.indexOf(`${side}_Foot`), jt = names.indexOf(`${side}_ToeBase`);
        const ibm = (j) => ch.sd.ibm.subarray(j * 16, j * 16 + 16);
        let minY = Infinity;
        for (const v of this.boot) minY = Math.min(minY, ch.sd.pos[v * 3 + 1]);
        this.bottom = [];
        const { joints, weights } = ch.sd;
        for (const v of this.boot) {
            const p = ch.bindPos(v);
            if (p[1] > minY + 0.006) continue;
            let wf = 0, wt = 0;
            for (let i = 0; i < 4; i++) { if (joints[v * 4 + i] === jf) wf += weights[v * 4 + i]; if (joints[v * 4 + i] === jt) wt += weights[v * 4 + i]; }
            const onToe = wt > wf;
            this.bottom.push({ v, onToe, wf, local: M.mat4Point(onToe ? ibm(jt) : ibm(jf), p) });
        }
        const footIbm = Float64Array.from(ibm(jf));
        // the sole's own plane at rest, from the bottom points the foot bone alone carries
        const rigid = this.bottom.filter((b) => !b.onToe && b.wf >= 0.9).map((b) => ch.bindPos(b.v));
        let upBind = [0, 1, 0];
        if (rigid.length >= 6) { upBind = M.planeNormal(rigid).n; if (upBind[1] < 0) upBind = M.scale(upBind, -1); }
        this.restTiltDeg = M.angleBetween(upBind, [0, 1, 0]);
        this.upLocal = M.norm(M.mat4Dir(footIbm, upBind));
        // the built people face +X: the boot's toe points along +X at rest, laid into the sole's plane
        const fwdBind = M.norm(M.sub([1, 0, 0], M.scale(upBind, upBind[0])));
        this.fwdLocal = M.norm(M.mat4Dir(footIbm, fwdBind));
        const heelPts = this.bottom.filter((b) => !b.onToe);
        const c = heelPts.reduce((s, b) => M.add(s, b.local), [0, 0, 0]);
        this.centerLocal = M.scale(c, 1 / Math.max(1, heelPts.length));
        this.heelLocal = heelPts.map((b) => b.local);
        // the ball: the front of the rigid heel-to-ball part of the sole (its points within 1 cm of the front)
        const rigidPts = heelPts.filter((b) => b.wf >= 0.9).map((b) => b.local);
        const fwdOf = (l) => M.dot(l, this.fwdLocal);
        const front = Math.max(...rigidPts.map(fwdOf));
        const ballPts = rigidPts.filter((l) => fwdOf(l) >= front - 0.01);
        this.ballLocal = ballPts.reduce((a, l) => M.add(a, l), [0, 0, 0]).map((x) => x / Math.max(1, ballPts.length));
        const back = Math.min(...rigidPts.map(fwdOf));
        const backPts = rigidPts.filter((l) => fwdOf(l) <= back + 0.01);
        this.heelBackLocal = backPts.reduce((a, l) => M.add(a, l), [0, 0, 0]).map((x) => x / Math.max(1, backPts.length));
        // the points a planted foot can pivot on, heel to ball along the sole's middle line
        this.pivots = [0, 0.25, 0.5, 0.75, 1].map((t) => M.lerp3(this.heelBackLocal, this.ballLocal, t));
        // and on the toes, in the toe bone's frame: the middle and the front of the toe's bottom
        const toeB = this.bottom.filter((b) => b.onToe).map((b) => b.local);
        this.toePivots = [];
        if (toeB.length) {
            const toeFwd = M.norm(M.mat4Dir(Float64Array.from(ibm(jt)), [1, 0, 0]));
            const tf = (l) => M.dot(l, toeFwd);
            const lo = Math.min(...toeB.map(tf)), hi = Math.max(...toeB.map(tf));
            for (const t of [0.5, 0.9]) {
                const at = lo + (hi - lo) * t;
                const near = toeB.filter((l) => Math.abs(tf(l) - at) <= 0.01);
                if (near.length) this.toePivots.push(near.reduce((a, l) => M.add(a, l), [0, 0, 0]).map((x) => x / near.length));
            }
        }
        // where the toe joint sits in the foot's frame (from the bind pose)
        const jtWorld = M.mat4Point(M.mat4Invert(Float64Array.from(ibm(jt))), [0, 0, 0]);
        this.toeJointLocal = M.mat4Point(footIbm, jtWorld);
        this.toeLocal = this.bottom.filter((b) => b.onToe).map((b) => b.local);
        this.bindDelta = M.qMul(M.qConj(this.bindRot(ch, `${side}_Calf`)), this.bindRot(ch, `${side}_Foot`));
    }
    bindRot(ch, name) {
        const j = ch.sd.jointNames.indexOf(name);
        return M.mat4Quat(M.mat4Invert(Float64Array.from(ch.sd.ibm.subarray(j * 16, j * 16 + 16))));
    }
    /** The foot joint's world scale (the rig's Armature scale: local units are that much smaller than metres). */
    get k() { const m = this.foot.getWorldTransform().data; return Math.hypot(m[0], m[1], m[2]); }
    /** World points of the heel-to-ball part of the sole, for a foot at world position p and rotation q. */
    heelPoints(p, q) { const k = this.k; return this.heelLocal.map((l) => M.add(p, M.scale(M.qRotate(q, l), k))); }
    toePoints() { const p = P(this.toe), q = R(this.toe), k = this.k; return this.toeLocal.map((l) => M.add(p, M.scale(M.qRotate(q, l), k))); }
    center(p, q) { return M.add(p, M.scale(M.qRotate(q, this.centerLocal), this.k)); }
    ball(p, q) { return M.add(p, M.scale(M.qRotate(q, this.ballLocal), this.k)); }
    up(q) { return M.qRotate(q, this.upLocal); }
    fwd(q) { return M.qRotate(q, this.fwdLocal); }
    /** The ankle against the shin, as turns from the rest pose: pitch (toes up +), roll and yaw in degrees. */
    ankle() {
        const rel = M.qMul(M.qConj(R(this.calf)), R(this.foot));
        const d = M.qMul(M.qConj(this.bindDelta), rel);   // the turn from rest, in the foot's bind frame
        const lat = M.norm(M.cross(this.upLocal, this.fwdLocal));
        return { pitch: M.qTwistDeg(d, lat), roll: M.qTwistDeg(d, this.fwdLocal), yaw: M.qTwistDeg(d, this.upLocal) };
    }
}

/**
 * Reads a clip's planted windows for each foot from the clip itself, on flat ground, with the character
 * moved at `speed` m/s along its facing: the foot's lowest boot point within 4 mm of its lowest in the clip,
 * and its sole moving under 0.15 m/s against the ground.
 */
export function plantedWindows(ch, clip, speed, fps = 30) {
    const track = ch.tracks.get(clip);
    const n = Math.round(track.duration * fps);
    const keep = { p: ch.root.getPosition().clone(), r: ch.root.getRotation().clone() };
    ch.root.setPosition(0, 0, 0);
    ch.root.setRotation(pc.Quat.IDENTITY);
    const soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    const lists = { L: soles.L.boot, R: soles.R.boot };
    const all = Int32Array.from([...lists.L, ...lists.R]);
    const rows = { L: [], R: [] };
    const rots = { L: [], R: [] }, fps_ = { L: [], R: [] };
    for (let f = 0; f <= n; f++) {
        ch.pose([{ clip, time: Math.min(f / fps, track.duration) }]);
        for (const s of ['L', 'R']) { rots[s].push(R(soles[s].foot)); fps_[s].push(P(soles[s].foot)); }
        const pts = ch.skin(all);
        for (const s of ['L', 'R']) {
            let low = Infinity, heel = Infinity, cx = 0, cz = 0, k = 0;
            for (const v of lists[s]) { const y = pts[v * 3 + 1]; if (y < low) low = y; }
            for (const b of soles[s].bottom) { if (b.onToe) continue; cx += pts[b.v * 3]; cz += pts[b.v * 3 + 2]; k++; heel = Math.min(heel, pts[b.v * 3 + 1]); }
            rows[s].push({ low, heel, x: cx / k, z: cz / k });
        }
    }
    const out = {};
    for (const s of ['L', 'R']) {
        const r = rows[s];
        const min = Math.min(...r.map((x) => x.low));
        const heelMinRaw = Math.min(...r.map((x) => x.heel));
        const speedAt = (f) => {
            const a = r[Math.max(0, f - 1)], b = r[Math.min(r.length - 1, f + 1)];
            const dt = (Math.min(r.length - 1, f + 1) - Math.max(0, f - 1)) / fps;
            // the built people face +X: travel adds +speed along x
            return Math.hypot((b.x - a.x) / dt + speed, (b.z - a.z) / dt);
        };
        const planted = r.map((x, f) => x.low <= min + 0.004 && speedAt(f) < 0.15);
        // heel down: the heel part itself low and still (the lock holds the foot only then, so heel rises play)
        const heelDown = r.map((x, f) => x.heel <= heelMinRaw + 0.004 && speedAt(f) < 0.15);
        // the file's constant tilt: world up in the foot's frame, averaged over the planted frames, turned onto
        // the sole's own up (a foot whose sole lies flat when planted gets no turn)
        const sole = soles[s];
        const mid = middleHalf(planted);
        let acc = [0, 0, 0], k = 0;
        mid.forEach((pl, f) => { if (pl) { acc = M.add(acc, M.qRotate(M.qConj(rots[s][f]), [0, 1, 0])); k++; } });
        const fix = k ? M.qFromTo(sole.upLocal, M.norm(acc)) : [0, 0, 0, 1];
        let heelMin = Infinity;
        for (let f = 0; f <= n; f++) for (const x of sole.heelPoints(fps_[s][f], M.qMul(rots[s][f], fix))) heelMin = Math.min(heelMin, x[1]);
        out[s] = { planted, heelDown, mid, low: r.map((x) => x.low), min, fix, fixDeg: M.round(2 * Math.acos(Math.min(1, Math.abs(fix[3]))) * M.DEG, 2), heelMin };
    }
    ch.root.setPosition(keep.p);
    ch.root.setRotation(keep.r);
    return { frames: n + 1, fps, ...out };
}

/** The middle half of each run of planted frames (the clip's frames go round: the last is the first). */
export function middleHalf(planted) {
    const n = planted.length - 1;   // the last frame is the first frame again
    const mid = new Array(planted.length).fill(false);
    if (planted.slice(0, n).every(Boolean)) return mid.fill(true);
    const start = planted.findIndex((x) => !x);
    let f = 0;
    while (f < n) {
        const i = (start + f) % n;
        if (!planted[i]) { f++; continue; }
        let len = 0;
        while (f + len < n && planted[(start + f + len) % n]) len++;
        for (let k = Math.ceil(len * 0.25); k < Math.floor(len * 0.75); k++) mid[(start + f + k) % n] = true;
        f += len;
    }
    mid[n] = mid[0];
    return mid;
}

/** The stride speed of an in-place clip: how fast its low feet move backward, averaged. */
export function strideSpeed(ch, clip, fps = 30) {
    const w = plantedWindows(ch, clip, 0, fps);
    // with no travel, a planted foot of an in-place walk slides back at the stride speed: measure that
    const track = ch.tracks.get(clip);
    const soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    const speeds = [];
    const keep = { p: ch.root.getPosition().clone(), r: ch.root.getRotation().clone() };
    ch.root.setPosition(0, 0, 0); ch.root.setRotation(pc.Quat.IDENTITY);
    const n = Math.round(track.duration * fps);
    const xs = { L: [], R: [] };
    for (let f = 0; f <= n; f++) {
        ch.pose([{ clip, time: Math.min(f / fps, track.duration) }]);
        for (const s of ['L', 'R']) {
            const pts = ch.skin(Int32Array.from(soles[s].bottom.filter((b) => !b.onToe).map((b) => b.v)));
            let cx = 0, k = 0;
            for (const b of soles[s].bottom) { if (b.onToe) continue; cx += pts[b.v * 3]; k++; }
            xs[s].push(cx / k);
        }
    }
    for (const s of ['L', 'R']) {
        for (let f = 1; f < n; f++) {
            if (w[s].low[f] > w[s].min + 0.004) continue;
            speeds.push(-(xs[s][f + 1] - xs[s][f - 1]) * fps / 2);
        }
    }
    ch.root.setPosition(keep.p); ch.root.setRotation(keep.r);
    speeds.sort((a, b) => a - b);
    return speeds.length ? speeds[Math.floor(speeds.length / 2)] : 0;
}

/** Weights from planted flags at `fps`: 1 inside a window, easing in over `before` s and out over `after` s. */
export function plantWeight(planted, fps, t, loop, before = 0.15, after = 0.12) {
    const n = planted.length;
    const idx = (f) => loop ? ((f % (n - 1)) + (n - 1)) % (n - 1) : Math.max(0, Math.min(n - 1, f));
    const f = Math.round(t * fps);
    if (planted[idx(f)]) return 1;
    let w = 0;
    for (let k = 1; k <= Math.ceil(before * fps); k++) if (planted[idx(f + k)]) { w = Math.max(w, 1 - k / (before * fps + 1)); break; }
    for (let k = 1; k <= Math.ceil(after * fps); k++) if (planted[idx(f - k)]) { w = Math.max(w, 1 - k / (after * fps + 1)); break; }
    return w * w * (3 - 2 * w);
}

/**
 * Places a character's feet on the ground each frame, over the clip, the way game engines do: each foot
 * turns with the slope under it as far as it is planted (on flat ground the clip's own foot is kept), the
 * file's constant foot tilt is taken out (measured from the clip's own planted frames, so a file with
 * flat feet gets no change), planted feet are held where they landed, the hips come down as far as the
 * lower foot needs, each leg is solved to its foot with the clip's own knee side, and a last pass on the
 * skinned boot itself puts its lowest point exactly where it should be (on the ground while planted,
 * never under it).
 */
export class FeetOnGround {
    constructor(ch, opts = {}) {
        this.ch = ch;
        this.hip = ch.need('Hip');
        this.soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
        this.limits = { dorsi: 35, plantar: 55, roll: 35, ...opts.limits };
        this.drop = 0;
        this.lock = { L: null, R: null };
        this.toeAng = { L: 0, R: 0 };
        this.exact = opts.exact !== false;
        this.noDrop = !!opts.noDrop;   // the hips stay as the clip has them (a climber holding on with its hands)
        // false: a leg the clip itself stretches (a leg hanging down a ledge's face) doesn't pull the hips down;
        // only what the placement adds beyond the clip's own stretch does
        this.clipReachDrops = opts.clipReachDrops !== false;
    }

    /**
     * @param ground {heightAt(x,z), normalAt(x,z), sdf(p)}
     * @param w per foot {plant: 0-1 sole turned with the ground, lock: 0-1 held where it landed, fix: local quat
     *          taking out the file's foot tilt, heelMin: the clip's lowest heel point with the fix}
     */
    apply(ground, w, dt = 1 / 60) {
        const ch = this.ch;
        const facing = M.norm(M.qRotate(R(ch.root), [1, 0, 0]));
        const rootP = P(ch.root);
        const plan = {};
        const feet = ['L', 'R'].filter((s) => !w[s].skip);
        for (const s of ['L', 'R']) if (w[s].skip) this.lock[s] = null;
        for (const s of feet) {
            const sole = this.soles[s], ws = w[s];
            const ground_ = ws.ground || ground;   // a foot may stand on its own surface (a floor and a ledge top)
            const fp = P(sole.foot);
            const fq1 = ws.fix ? M.qMul(R(sole.foot), ws.fix) : R(sole.foot);
            let clipLow = Infinity;
            const floorY = ws.floorY ?? rootP[1];
            for (const x of sole.heelPoints(fp, fq1)) clipLow = Math.min(clipLow, x[1] - floorY);
            const clear = Math.max(0, clipLow - (ws.heelMin ?? 0)) * (1 - ws.plant);
            const cw = sole.center(fp, fq1);
            const n = ground_.normalAt(cw[0], cw[2]);
            const slope = this.slopeTurn(sole.fwd(fq1), n);
            this.lastSlope = this.lastSlope || {};
            this.lastSlope[s] = slope;
            let q = M.qMul(M.qSlerp([0, 0, 0, 1], slope.q, ws.plant), fq1);
            let p = fp.slice();
            const nUp = ground_.normalAt(p[0], p[2]);
            for (let i = 0; i < 3; i++) {
                let low = Infinity;
                for (const x of sole.heelPoints(p, q)) low = Math.min(low, ground_.sdf(x));
                p = M.add(p, [0, (clear - low) / nUp[1], 0]);
            }
            // held where it landed, the way a foot is: pinned at the point of the sole that's lowest (the heel as
            // it strikes, the middle while flat, the ball as the heel rises), so the clip's own roll from heel to
            // toe plays about a point that stays put; the pin moves from point to point with no jump
            if (ws.ball > 0) {
                const k = sole.k;
                // each pivot's place from the ankle, for the foot turned to q (toe pivots ride the toe bone, turned
                // against the foot as the clip turns it)
                const qToe = M.qMul(q, M.qMul(M.qConj(R(sole.foot)), R(sole.toe)));
                const offs = sole.pivots.map((l) => M.scale(M.qRotate(q, l), k));
                const toeBase = M.scale(M.qRotate(q, sole.toeJointLocal), k);
                for (const l of sole.toePivots) offs.push(M.add(toeBase, M.scale(M.qRotate(qToe, l), k)));
                const heights = offs.map((o) => M.dot(o, n));
                let idx = 0;
                for (let i = 1; i < heights.length; i++) if (heights[i] < heights[idx]) idx = i;
                let lk = this.lock[s];
                if (!lk) lk = this.lock[s] = { idx, world: M.add(p, offs[idx]), offs };
                else if (idx !== lk.idx && heights[idx] < heights[lk.idx] - 0.001) {
                    const ankle = M.sub(lk.world, lk.offs[lk.idx]);
                    lk.world = M.add(ankle, lk.offs[idx]);
                    lk.idx = idx;
                }
                const pinned = M.sub(lk.world, offs[lk.idx]);
                p = M.lerp3(p, pinned, ws.ball);
                lk.offs = offs;
            } else this.lock[s] = null;
            plan[s] = { p, q, clear, animP: fp, ground: ground_ };
        }
        // the hips come down as far as the lower foot needs (and as far as a straight leg can't reach), eased
        let need = Math.min(0, ...feet.map((s) => {
            const sole = this.soles[s], pl = plan[s];
            const hipJ = P(sole.thigh);
            const l = M.dist(hipJ, P(sole.calf)) + M.dist(P(sole.calf), P(sole.foot));
            const dy = pl.p[1] - pl.animP[1];
            const horiz = Math.hypot(pl.p[0] - hipJ[0], pl.p[2] - hipJ[2]);
            const maxV = Math.sqrt(Math.max(0, (0.97 * l) ** 2 - horiz * horiz));
            let over = (hipJ[1] - pl.p[1]) - maxV;
            if (!this.clipReachDrops) {
                const horizClip = Math.hypot(pl.animP[0] - hipJ[0], pl.animP[2] - hipJ[2]);
                const overClip = (hipJ[1] - pl.animP[1]) - Math.sqrt(Math.max(0, (0.97 * l) ** 2 - horizClip * horizClip));
                over -= Math.max(0, overClip);
            }
            return Math.min(dy, over > 0 ? -over : 0);
        }));
        // down quickly (a foot that needs the hips lower gets them before its leg runs out), up slowly (so the
        // hips don't bob up between steps and have to come down again at the next heel strike)
        if (this.noDrop) need = 0;
        const k = 1 - Math.exp(-dt / (need < this.drop ? 0.05 : 0.3));
        let next = this.drop + (need - this.drop) * k;
        next = Math.max(this.drop - 0.0145, Math.min(this.drop + 0.0145, next));
        this.drop = next;
        setWorldPos(this.hip, M.add(P(this.hip), [0, this.drop, 0]));
        const info = { drop: this.drop, legs: {} };
        for (const s of feet) {
            const sole = this.soles[s], pl = plan[s];
            const pole = poleOf(sole.thigh, sole.calf, sole.foot, facing);
            let r = twoBone(sole.thigh, sole.calf, sole.foot, pl.p, pole, 0.995);
            setWorldRot(sole.foot, pl.q);
            if (this.limits.anatomy) this.clampAnkle(sole);
            this.toes(sole, pl.ground, s);
            if (this.exact) {
                // the skinned boot itself: its lowest point exactly `clear` over the ground (twice: the leg's
                // solve moves the knee, which moves the boot's top a little)
                for (let i = 0; i < 2; i++) {
                    const pts = ch.skin(sole.boot);
                    let low = Infinity;
                    for (const v of sole.boot) { const d = pl.ground.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]); if (d < low) low = d; }
                    const want = pl.clear;
                    if (Math.abs(want - low) < 0.0002) break;
                    const fp = P(sole.foot), fq = R(sole.foot);
                    const nUp = pl.ground.normalAt(fp[0], fp[2]);
                    r = twoBone(sole.thigh, sole.calf, sole.foot, M.add(fp, [0, (want - low) / nUp[1], 0]), poleOf(sole.thigh, sole.calf, sole.foot, facing), 0.995);
                    setWorldRot(sole.foot, fq);
                }
            }
            info.legs[s] = { share: r.share, used: r.used, bend: r.bend };
        }
        this.started = true;
        return info;
    }

    /**
     * The turn that lays a foot heading along `fwd` onto ground with normal n: its pitch (about the foot's
     * sideways axis) up to 30 degrees and its roll (about its heading) up to 25, the most it may add. Past
     * that the foot stays tipped and the skinned-boot pass puts its lowest point (the ball or an edge) down.
     */
    slopeTurn(fwd, n, maxPitch = this.limits.addPitch ?? 30, maxRoll = this.limits.addRoll ?? 25) {
        const up = [0, 1, 0];
        let f = [fwd[0], 0, fwd[2]];
        if (M.len(f) < 1e-6) f = [1, 0, 0];
        f = M.norm(f);
        const lat = M.norm(M.cross(up, f));
        const inPitch = M.norm(M.sub(n, M.scale(lat, M.dot(n, lat))));
        let qp = M.qFromTo(up, inPitch);
        const pitch = 2 * Math.acos(Math.min(1, Math.abs(qp[3]))) * M.DEG;
        if (pitch > maxPitch) qp = M.qSlerp([0, 0, 0, 1], qp, maxPitch / pitch);
        const up2 = M.qRotate(qp, up);
        let qr = M.qFromTo(up2, n);
        const roll = 2 * Math.acos(Math.min(1, Math.abs(qr[3]))) * M.DEG;
        if (roll > maxRoll) qr = M.qSlerp([0, 0, 0, 1], qr, maxRoll / roll);
        return { q: M.qMul(qr, qp), pitch: Math.min(pitch, maxPitch), roll: Math.min(roll, maxRoll), pitchWanted: pitch, rollWanted: roll };
    }

    /** Keeps the ankle inside its natural range against the shin (pitch and roll from the rest pose). */
    clampAnkle(sole) {
        const a = sole.ankle(), lim = this.limits;
        const cp = Math.max(-lim.plantar, Math.min(lim.dorsi, a.pitch)), cr = Math.max(-lim.roll, Math.min(lim.roll, a.roll));
        if (cp === a.pitch && cr === a.roll) return false;
        const lat = M.norm(M.cross(sole.upLocal, sole.fwdLocal));
        const fq = R(sole.foot);
        const back = M.qMul(M.qAxisAngle(M.qRotate(fq, lat), cp - a.pitch), M.qAxisAngle(M.qRotate(fq, sole.fwdLocal), cr - a.roll));
        setWorldRot(sole.foot, M.qMul(back, fq));
        return true;
    }

    /**
     * The toes: the toe bone lifts by what keeps them out of the ground, eased (at most 4 degrees a frame), so
     * it never snaps; the skinned-boot pass after it lifts the whole foot for anything the ease leaves.
     */
    toes(sole, ground, side) {
        const toe = sole.toe;
        const pts = sole.toePoints();
        let need = 0;
        if (pts.length) {
            let low = Infinity, at = null;
            for (const x of pts) { const d = ground.sdf(x); if (d < low) { low = d; at = x; } }
            if (low < 0) {
                const arm = M.sub(at, P(toe));
                const fq = R(sole.foot);
                const lat = M.norm(M.cross(M.qRotate(fq, sole.upLocal), M.qRotate(fq, sole.fwdLocal)));
                const n = ground.normalAt(at[0], at[2]);
                const lever = M.len(M.sub(arm, M.scale(lat, M.dot(arm, lat))));
                if (lever > 0.005) {
                    need = Math.asin(Math.min(1, -low / lever)) * M.DEG;
                    const probe = M.qRotate(M.qAxisAngle(lat, 1), arm);
                    if (M.dot(M.sub(probe, arm), n) < 0) need = -need;
                    need = Math.max(-30, Math.min(30, need));
                    this.toeLat = lat;
                }
            }
        }
        // the clip poses the toe afresh each frame, so `need` is the whole lift this frame: ease toward it
        const prev = this.toeAng[side];
        const next = this.started ? Math.max(prev - 4, Math.min(prev + 4, need)) : need;
        this.toeAng[side] = next;
        if (Math.abs(next) > 1e-3) {
            const fq = R(sole.foot);
            const lat = M.norm(M.cross(M.qRotate(fq, sole.upLocal), M.qRotate(fq, sole.fwdLocal)));
            turn(toe, M.qAxisAngle(lat, next));
        }
    }
}

/**
 * A hand settled onto what it holds or presses, after the clip and the arm's own solve: the hand moved along
 * the surface's normal (by the arm's two-bone solve, its turn kept) until its palm is `palmGap` from the
 * surface with none of it more than `maxIn` inside; then each finger short of the surface curled onto it
 * (its three joints turned about their bending axis) until it is `fingerGap` from it, never more than
 * `maxIn` inside. Works on anything with an sdf(p) (a bar, a barrel's mesh, a ledge's box).
 */
export class HandSettle {
    constructor(ch, side) {
        this.ch = ch;
        this.side = side;
        const F = ['Thumb', 'Index', 'Mid', 'Ring', 'Pinky'];
        this.F = F;
        this.upper = ch.need(`${side}_Upperarm`);
        this.fore = ch.need(`${side}_Forearm`);
        this.hand = ch.need(`${side}_Hand`);
        this.socket = ch.need(`${side}_PalmSocket`);
        this.joints = Object.fromEntries(F.map((f) => [f, [1, 2, 3].map((k) => ch.need(`${side}_${f}${k}`))]));
        this.handVerts = ch.verticesOn([`${side}_Hand`, ...F.flatMap((f) => [1, 2, 3].map((k) => `${side}_${f}${k}`))], 0.5);
        this.fingerVerts = Object.fromEntries(F.map((f) => [f, ch.verticesOn([1, 2, 3].map((k) => `${side}_${f}${k}`), 0.5)]));
        // every vertex a finger moves at all (a palm point weighted half to the hand and half to the little finger's
        // first segment goes into a surface when that finger curls, though it isn't one of the finger's own)
        this.fingerAny = Object.fromEntries(F.map((f) => [f, ch.verticesOn([1, 2, 3].map((k) => `${side}_${f}${k}`), 0.05)]));
        // the palm: hand-bone points whose rest normal faces out of the palm (the socket's +Z)
        const j = ch.sd.jointNames.indexOf(`${side}_PalmSocket`);
        const bind = M.mat4Invert(Float64Array.from(ch.sd.ibm.subarray(j * 16, j * 16 + 16)));
        const z = M.norm(M.mat4Dir(bind, [0, 0, 1]));
        const palm = [];
        for (const v of ch.verticesOn([`${side}_Hand`], 0.5)) {
            const n = [ch.sd.nrm[v * 3], ch.sd.nrm[v * 3 + 1], ch.sd.nrm[v * 3 + 2]];
            if (M.dot(n, z) > Math.cos(70 * M.RAD)) palm.push(v);
        }
        this.palmVerts = Int32Array.from(palm);
        // the hand without its fingers (palm, back, wrist): what limits how close the hand itself may come
        const fingerSet = new Set(F.flatMap((f) => [...this.fingerVerts[f]]));
        this.bodyVerts = Int32Array.from([...this.handVerts].filter((v) => !fingerSet.has(v)));
        this.curl = Object.fromEntries(F.map((f) => [f, 0]));
    }

    gaps(shape, list) {
        const pts = this.ch.skin(list);
        let min = Infinity, at = null;
        for (const v of list) { const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]; const d = shape.sdf(p); if (d < min) { min = d; at = p; } }
        return { min, at };
    }

    /** The numbers the contact rule reads: deepest point of the hand, the palm's gap, each finger's gap. */
    measure(shape) {
        const pts = this.ch.skin(this.handVerts);
        const g = (list) => { let m = Infinity; for (const v of list) m = Math.min(m, shape.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]])); return m; };
        return { deepest: g(this.handVerts), body: g(this.bodyVerts), palm: g(this.palmVerts), fingers: Object.fromEntries(this.F.map((f) => [f, g(this.fingerVerts[f])])) };
    }

    /**
     * Moves the hand by `d` (world metres) with the arm's solve, the hand's own turn kept, the elbow on the clip's
     * own side, and the arm allowed the clip's own reach (a cap below it would pull a straight arm's hand back).
     */
    shift(d) {
        const q = R(this.hand);
        const target = M.add(P(this.hand), d);
        twoBone(this.upper, this.fore, this.hand, target, poleOf(this.upper, this.fore, this.hand, [0, -1, 0], 0.002), 0.9995);
        setWorldRot(this.hand, q);
    }

    /**
     * Turns the hand about the palm's centre so the palm faces the surface where it presses (the surface's normal
     * read at the palm socket), at most `maxDeg` past the clip's own turn; the palm's centre stays where it was.
     */
    face(shape, maxDeg = 40) {
        const sock = P(this.socket);
        const e = 1e-4;
        const sd = (p) => shape.sdf(p, 0.2);
        const n = M.norm([sd(M.add(sock, [e, 0, 0])) - sd(M.add(sock, [-e, 0, 0])), sd(M.add(sock, [0, e, 0])) - sd(M.add(sock, [0, -e, 0])), sd(M.add(sock, [0, 0, e])) - sd(M.add(sock, [0, 0, -e]))]);
        if (!Number.isFinite(n[0])) return 0;
        const out = M.qRotate(R(this.socket), [0, 0, 1]);   // straight out of the palm
        let q = M.qFromTo(out, M.scale(n, -1));
        const ang = 2 * Math.acos(Math.min(1, Math.abs(q[3]))) * M.DEG;
        if (ang > maxDeg) q = M.qSlerp([0, 0, 0, 1], q, maxDeg / ang);
        const hq = R(this.hand), hp = P(this.hand);
        const newHq = M.qMul(q, hq);
        const newHp = M.add(sock, M.qRotate(q, M.sub(hp, sock)));
        this.shift(M.sub(newHp, hp));
        setWorldRot(this.hand, newHq);
        return Math.min(ang, maxDeg);
    }

    /**
     * Lays a hand flat on a surface it presses (a ledge top, a barrel's face): the hand turned a little about the
     * palm's centre (two axes across the surface's normal, up to `maxDeg`) and moved along the normal, so the
     * hand's base (the palm and the ball of the thumb, its first segment) is never more than `maxIn` inside while
     * the palm comes as close as it can. A clip's flat press puts the ball of the thumb a few mm under the palm's
     * plane (Tripo's mantle: 2.5 to 3 mm into the top), which moving along the normal alone can't fix.
     */
    fitFlat(shape, { maxIn = 0.0008, maxDeg = 12, stepDeg = 3, all = false } = {}) {
        if (all) this.baseVerts = this.handVerts;   // the whole hand as posed, fingers too (after they are freed)
        else if (!this.baseVerts || this.baseVerts === this.handVerts) {
            // the base: the hand bone's skin and each finger's first segment (the knuckles and the ball of the
            // thumb), which bending the fingers can't lift off a surface
            const first = new Set(this.ch.verticesOn(this.F.map((f) => `${this.side}_${f}1`), 0.5));
            const fingerSet = new Set(this.F.flatMap((f) => [...this.fingerVerts[f]]));
            this.baseVerts = Int32Array.from([...this.handVerts].filter((v) => !fingerSet.has(v) || first.has(v)));
        }
        const sock = P(this.socket);
        const e = 1e-4;
        const sd = (p) => shape.sdf(p, 0.2);
        const n = M.norm([sd(M.add(sock, [e, 0, 0])) - sd(M.add(sock, [-e, 0, 0])), sd(M.add(sock, [0, e, 0])) - sd(M.add(sock, [0, -e, 0])), sd(M.add(sock, [0, 0, e])) - sd(M.add(sock, [0, 0, -e]))]);
        if (!Number.isFinite(n[0])) return null;
        const a1 = M.norm(M.cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])), a2 = M.cross(n, a1);
        const keep = [this.upper, this.fore, this.hand].map((j) => j.getLocalRotation().clone());
        const restore = () => { [this.upper, this.fore, this.hand].forEach((j, i) => j.setLocalRotation(keep[i])); };
        const measure = () => {
            const pts = this.ch.skin(this.baseVerts);
            let b = Infinity, pm = Infinity;
            for (const v of this.baseVerts) b = Math.min(b, shape.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]));
            const pp = this.ch.skin(this.palmVerts);
            for (const v of this.palmVerts) pm = Math.min(pm, shape.sdf([pp[v * 3], pp[v * 3 + 1], pp[v * 3 + 2]]));
            return { b, pm };
        };
        const turnAbout = (q) => {
            const hq = R(this.hand), hp = P(this.hand), sp = P(this.socket);
            this.shift(M.sub(M.add(sp, M.qRotate(q, M.sub(hp, sp))), hp));
            setWorldRot(this.hand, M.qMul(q, hq));
        };
        let best = null;
        for (let i = -maxDeg; i <= maxDeg + 1e-9; i += stepDeg) {
            for (let j = -maxDeg; j <= maxDeg + 1e-9; j += stepDeg) {
                const q = M.qMul(M.qAxisAngle(a1, i), M.qAxisAngle(a2, j));
                if (i || j) turnAbout(q);
                const m = measure();
                // the move along the normal that puts the base at maxIn inside less 0.2 mm, and the palm's gap after it
                const move = m.b + maxIn - 0.0002;
                const gap = m.pm - move;
                const score = gap + 0.00004 * Math.hypot(i, j) / stepDeg;
                if (!best || score < best.score) best = { score, q, move, gap, i, j };
                restore();
            }
        }
        if (best.i || best.j) turnAbout(best.q);
        this.shift(M.scale(n, -best.move));
        const after = measure();
        return { turnDeg: [best.i, best.j], palmGap: best.gap, after: { base: M.round(after.b * 1000, 2), palm: M.round(after.pm * 1000, 2) } };
    }

    /** Turns a finger's three joints toward the palm by `deg` (shared 1 : 1.1 : 0.8 along the finger). */
    bend(f, deg, share = [1, 1.1, 0.8]) {
        const js = this.joints[f];
        const palmN = M.qRotate(R(this.socket), [0, 0, 1]);
        for (let i = 0; i < 3; i++) {
            if (!share[i]) continue;
            const a = P(js[i]);
            const b = i < 2 ? P(js[i + 1]) : M.add(a, M.qRotate(R(js[i]), [0, 0.01, 0]));
            const dir = M.norm(M.sub(b, a));
            // the bending axis: across the finger, so a turn about it brings the finger toward the palm side
            let axis = M.norm(M.cross(dir, palmN));
            const probe = M.qRotate(M.qAxisAngle(axis, 5), M.sub(b, a));
            if (M.dot(M.sub(probe, M.sub(b, a)), palmN) < 0) axis = M.scale(axis, -1);
            turn(js[i], M.qAxisAngle(axis, deg * share[i]));
        }
    }

    /**
     * Frees a finger that is inside `shape`: each step tries both ways and keeps the way that brings it further out;
     * when neither does, the step halves (it stops below 0.3 degrees). `share` names which joints turn: after a
     * palm fit, only the end joints ([0, 1, 1]), so the knuckles the fit placed stay where they are. The finger's
     * depth counts every point it moves at all.
     */
    free(shape, f, maxIn, steps = 25, deg = 2, share = [1, 1.1, 0.8]) {
        const list = share[0] ? this.fingerVerts[f] : this.fingerAny[f];
        let g = this.gaps(shape, list).min;
        for (let it = 0; it < steps && g < -maxIn; it++) {
            this.bend(f, -deg, share);
            const a = this.gaps(shape, list).min;
            this.bend(f, 2 * deg, share);
            const b = this.gaps(shape, list).min;
            if (Math.max(a, b) <= g + 1e-6) { this.bend(f, -deg, share); if (deg < 0.3) break; deg /= 2; continue; }
            if (a >= b) { this.bend(f, -2 * deg, share); g = a; } else g = b;
        }
        return g;
    }

    /** A hand that isn't holding `shape` kept out of it: fingers inside it freed, the hand moved out if still inside. */
    clear(shape, maxIn = 0.0009) {
        for (const f of this.F) this.free(shape, f, maxIn);
        for (let it = 0; it < 3; it++) {
            const m = this.gaps(shape, this.handVerts);
            if (m.min >= -maxIn) break;
            const e = 1e-4, p = m.at;
            const n = M.norm([shape.sdf(M.add(p, [e, 0, 0])) - shape.sdf(M.add(p, [-e, 0, 0])), shape.sdf(M.add(p, [0, e, 0])) - shape.sdf(M.add(p, [0, -e, 0])), shape.sdf(M.add(p, [0, 0, e])) - shape.sdf(M.add(p, [0, 0, -e]))]);
            this.shift(M.scale(n, -m.min - maxIn + 0.0002));
        }
    }

    settle(shape, { palmGap = 0.0024, fingerGap = 0.0024, maxIn = 0.0009, maxShift = 0.03, maxCurl = 40, fingers = true, move = true, distalFree = false } = {}) {
        // 1. the hand along the surface's normal at the palm's nearest point (skipped when fitFlat placed it)
        let m = this.measure(shape);
        for (let it = 0; it < (move ? 4 : 0); it++) {
            // the palm within 3 mm (to palmGap when it's further), the hand itself (not its fingers, which open
            // after) never more than maxIn inside; a hand already inside that band is left where the clip has it
            let want = 0;
            if (m.body < -maxIn) want = m.body + maxIn - 0.0002;
            else if (m.palm > 0.0029) want = Math.min(m.palm - palmGap, m.body + maxIn);
            if (Math.abs(want) < 0.0001) break;
            const near = this.gaps(shape, this.palmVerts).at;
            const e = 1e-4;
            const n = M.norm([shape.sdf(M.add(near, [e, 0, 0])) - shape.sdf(M.add(near, [-e, 0, 0])), shape.sdf(M.add(near, [0, e, 0])) - shape.sdf(M.add(near, [0, -e, 0])), shape.sdf(M.add(near, [0, 0, e])) - shape.sdf(M.add(near, [0, 0, -e]))]);
            const step = Math.max(-maxShift, Math.min(maxShift, want));
            this.shift(M.scale(n, -step));
            m = this.measure(shape);
        }
        // 2. each finger short of the surface curled onto it; any finger inside it uncurled out of it. Newton
        // steps on the measured rate (gap closed per degree: a fingertip closes about 1.5 mm a degree, a base
        // segment a fifth of that), aimed inside the band; a step that goes too far in is taken back and halved
        // (a fixed step overshot and gave up, leaving a middle finger 4.7 mm off a barrel)
        const curled = {};
        if (fingers) {
            const aim = Math.max(0, fingerGap - 0.0012);
            for (const f of this.F) {
                let total = 0, rate = null, cap = 8;
                let g = this.gaps(shape, this.fingerVerts[f]).min;
                let inside = this.gaps(shape, this.fingerAny[f]).min;
                for (let it = 0; it < 40 && g > fingerGap && total < maxCurl - 1e-6; it++) {
                    let stepDeg = rate ? (g - aim) / rate : 2;
                    stepDeg = Math.max(0.2, Math.min(cap, maxCurl - total, stepDeg));
                    this.bend(f, stepDeg);
                    const g2 = this.gaps(shape, this.fingerVerts[f]).min;
                    const in2 = this.gaps(shape, this.fingerAny[f]).min;
                    // too far in: the finger itself, or any point it moves going deeper than maxIn
                    if (g2 < -maxIn || (in2 < -maxIn && in2 < inside - 1e-5)) { this.bend(f, -stepDeg); cap = stepDeg / 2; if (cap < 0.05) break; continue; }
                    inside = in2;
                    if (g - g2 > 1e-6) rate = (g - g2) / stepDeg;
                    total += stepDeg; g = g2;
                }
                if (g < -maxIn) g = this.free(shape, f, maxIn, 25, 2, distalFree ? [0, 1, 1] : undefined);
                curled[f] = total;
            }
        }
        return { ...this.measure(shape), curled };
    }
}

/**
 * Keeps a free limb out of a solid: while any of its skin `verts` is more than `maxIn` inside `shape`, the limb's
 * top joint turns about itself (the hip for a leg) just enough to bring the deepest point out along the solid's
 * normal there. For a limb touching nothing (a leg hanging down a ledge's face whose thigh brushes the lip).
 */
export function limbClear(ch, joint, verts, shape, maxIn = 0.0009, iters = 3) {
    const deepest = () => {
        const pts = ch.skin(verts);
        let d = Infinity, at = null;
        for (const v of verts) { const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]; const x = shape.sdf(p); if (x < d) { d = x; at = p; } }
        return { d, at };
    };
    let cur = deepest();
    for (let it = 0; it < iters && cur.d < -maxIn; it++) {
        const e = 1e-4, at = cur.at;
        const n = M.norm([shape.sdf(M.add(at, [e, 0, 0])) - shape.sdf(M.add(at, [-e, 0, 0])), shape.sdf(M.add(at, [0, e, 0])) - shape.sdf(M.add(at, [0, -e, 0])), shape.sdf(M.add(at, [0, 0, e])) - shape.sdf(M.add(at, [0, 0, -e]))]);
        const arm = M.sub(at, P(joint));
        const dir = M.norm(arm);
        // three axes across the limb: the one that moves the deepest point straight out along the normal (when the
        // limb isn't pointing at the surface), and two across the limb's own line
        const e1 = M.norm(M.cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), e2 = M.cross(dir, e1);
        const axes = [e1, e2];
        const out = M.cross(arm, n);
        if (M.len(out) > 0.02 * M.len(arm)) axes.unshift(M.norm(out));
        const keep = joint.getLocalRotation().clone();
        let best = null;
        for (const deg of [0.5, 1, 2, 3, 4, 6, 8, 11, 14, 18]) {
            for (const ax of axes) for (const sgn of [1, -1]) {
                turn(joint, M.qAxisAngle(ax, sgn * deg));
                const r = deepest();
                joint.setLocalRotation(keep);
                if (!best || r.d > best.d + 1e-6) best = { d: r.d, q: M.qAxisAngle(ax, sgn * deg), deg };
            }
            if (best && best.d >= -maxIn) break;   // the smallest turn that clears it
        }
        if (!best || best.d <= cur.d) break;
        turn(joint, best.q);
        cur = deepest();
    }
    return cur.d;
}

/**
 * A foot standing on a bar (a rung): the boot lifted along the bar's normal, by the leg's two-bone solve with
 * the foot's turn kept, until none of it is more than `maxIn` inside the bar.
 */
export function settleFootOnBar(ch, side, bar, sole, maxIn = 0.0008) {
    for (let it = 0; it < 3; it++) {
        const pts = ch.skin(sole.boot);
        let min = Infinity, at = null;
        for (const v of sole.boot) { const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]; const d = bar.sdf(p); if (d < min) { min = d; at = p; } }
        if (min >= -maxIn) return min;
        const c = bar.closest(at);
        let n = M.norm(M.sub(at, c));
        if (n[1] < 0.2) n = M.norm([n[0], 0.2, n[2]]);   // lift mostly up: a boot on a rung rests on top of it
        const fq = R(sole.foot);
        const target = M.add(P(sole.foot), M.scale(n, (-maxIn - min) + 0.0002));
        twoBone(sole.thigh, sole.calf, sole.foot, target, poleOf(sole.thigh, sole.calf, sole.foot, M.qRotate(R(ch.root), [1, 0, 0])), 0.995);
        setWorldRot(sole.foot, fq);
    }
    return null;
}

/**
 * Where a hand goes to hold a bar the way the rig's own grip holds one (the characters README, "Hand IK, for
 * example a hand on a ladder rung"): the palm socket turned so its bar direction runs along the bar, its palm
 * toward it, and placed so the bar's centre line passes through the grip's point in the socket's axes.
 * `grip` = { dir, at } in the socket's axes (the README's table). Returns the hand joint's world target.
 */
export function gripTarget(hs, bar, grip) {
    const sock = hs.socket, hand = hs.hand;
    const k = (() => { const m = sock.getWorldTransform().data; return Math.hypot(m[0], m[1], m[2]); })();
    const Rcur = R(sock), ps0 = P(sock);
    const dw = M.qRotate(Rcur, grip.dir);
    const a = M.dot(dw, bar.u) < 0 ? M.scale(bar.u, -1) : bar.u;
    let Rs = M.qMul(M.qFromTo(dw, a), Rcur);
    const perp = (v) => M.sub(v, M.scale(a, M.dot(v, a)));
    const c0 = bar.closest(ps0);
    const off = perp(M.qRotate(Rs, grip.at)), want = perp(M.sub(c0, ps0));
    if (M.len(off) > 1e-6 && M.len(want) > 1e-6) Rs = M.qMul(M.qFromTo(off, want), Rs);
    const ps = M.sub(c0, M.scale(M.qRotate(Rs, grip.at), k));
    // the hand joint from the socket's fixed place in the hand
    const lp = sock.getLocalPosition(), lr = sock.getLocalRotation();
    const handRot = M.qMul(Rs, M.qConj([lr.x, lr.y, lr.z, lr.w]));
    const kh = (() => { const m = hand.getWorldTransform().data; return Math.hypot(m[0], m[1], m[2]); })();
    const handPos = M.sub(ps, M.scale(M.qRotate(handRot, [lp.x, lp.y, lp.z]), kh));
    return { pos: handPos, rot: handRot };
}

/** Puts a hand at a world target (blended from where the clip has it by w), the arm solved, the twist bones sharing the turn. */
export function placeHand(hs, target, w = 1) {
    const pos = M.lerp3(P(hs.hand), target.pos, w);
    const rot = M.qSlerp(R(hs.hand), target.rot, w);
    twoBone(hs.upper, hs.fore, hs.hand, pos, poleOf(hs.upper, hs.fore, hs.hand, [0, -1, 0], 0.002), 0.9995);
    // the forearm twist bones take half and all of the hand's turn about the forearm (the README's step 4)
    const foreQ = R(hs.fore);
    const axis = M.norm(M.sub(P(hs.hand), P(hs.fore)));
    const before = M.qMul(M.qConj(foreQ), R(hs.hand));
    setWorldRot(hs.hand, rot);
    const after = M.qMul(M.qConj(foreQ), rot);
    const delta = M.qMul(after, M.qConj(before));
    const twist = M.qTwistDeg(delta, M.qRotate(M.qConj(foreQ), axis));
    const t1 = hs.ch.nodes.get(`${hs.side}_ForearmTwist01`), t2 = hs.ch.nodes.get(`${hs.side}_ForearmTwist02`);
    if (t1 && Math.abs(twist) > 0.01) {
        turn(t1, M.qAxisAngle(axis, twist / 2));
        if (t2) turn(t2, M.qAxisAngle(axis, twist / 2));
    }
}
