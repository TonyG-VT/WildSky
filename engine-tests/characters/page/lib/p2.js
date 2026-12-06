// P2: feet planted on slopes. Each character stands (its idle) and walks (its walk, moved at the walk's own
// stride speed) up, down and across slopes of 0 to 35 degrees; FeetOnGround puts the feet on the ground each
// frame; the boots are skinned from the engine's bone matrices and measured against the exact slope.
import * as pc from 'playcanvas';
import * as M from './m.js';
import { Ground } from './shapes.js';
import { FeetOnGround, plantedWindows, plantWeight, strideSpeed, Sole, P, R } from './ik.js';

const LEG = ['Thigh', 'Calf', 'Foot', 'ToeBase'];
const dirVec = { up: [1, 0, 0], down: [-1, 0, 0], across: [0, 0, 1] };

const cache = new Map();
/** The planted windows and stride speed of a character's clip, worked out once. */
export function clipFacts(ch, clip, speedOverride = null) {
    const key = ch.glb.name + ':' + clip + ':' + (ch.shareKey || '');
    if (cache.has(key)) return cache.get(key);
    const moving = /walk|run|push/.test(clip);
    const speed = speedOverride ?? (moving ? strideSpeed(ch, clip) : 0);
    const win = plantedWindows(ch, clip, speed);
    const f = { clip, speed, win, duration: ch.tracks.get(clip).duration, loop: true };
    cache.set(key, f);
    return f;
}

/** One character on one slope, one clip, one way: stepped by the proof, frame by frame. */
export class SlopeScene {
    constructor(ctx, ch, { slope, dir, clip, start = null }) {
        this.ch = ch;
        this.ground = Ground.slope(slope, [1, 0, 0]);
        this.slope = slope;
        this.dir = dirVec[dir];
        this.dirName = dir;
        this.facts = clipFacts(ch, clip);
        this.feet = new FeetOnGround(ch);
        this.start = start || [-this.dir[0] * this.facts.speed * 3.5, 0, -this.dir[2] * this.facts.speed * 3.5];
        this.clip = clip;
    }
    rootAt(t) {
        const d = this.dir, v = this.facts.speed;
        const x = this.start[0] + d[0] * v * t, z = this.start[2] + d[2] * v * t;
        return [x, this.ground.heightAt(x, z), z];
    }
    /** Poses the character for game time t (seconds) and lays its feet on the ground. */
    step(t, dt = 1 / 60) {
        const ch = this.ch, f = this.facts;
        const p = this.rootAt(t);
        ch.root.setPosition(p[0], p[1], p[2]);
        ch.root.setEulerAngles(0, Math.atan2(-this.dir[2], this.dir[0]) * M.DEG, 0);
        const ct = t % f.duration;
        ch.pose([{ clip: f.clip, time: ct }]);
        const before = {};
        for (const s of ['L', 'R']) before[s] = { foot: R(ch.need(`${s}_Foot`)), knee: kneeDir(ch, s) };
        const w = {};
        for (const s of ['L', 'R']) {
            const plant = plantWeight(f.win[s].planted, f.win.fps, ct, f.loop, 0.15, 0.12);
            const lock = plantWeight(f.win[s].heelDown, f.win.fps, ct, f.loop, 0.0, 0.12);
            const ball = plantWeight(f.win[s].planted, f.win.fps, ct, f.loop, 0.0, 0.12);
            w[s] = { plant, lock, ball, heelMin: f.win[s].heelMin, fix: this.fix === false ? null : f.win[s].fix };
        }
        const info = this.feet.apply(this.ground, w, dt);
        info.slope = this.feet.lastSlope;
        const fi = Math.round(ct * f.win.fps);
        return { info, before, w, planted: { L: f.win.L.planted[fi], R: f.win.R.planted[fi] }, mid: { L: f.win.L.mid[fi], R: f.win.R.mid[fi] } };
    }
}

/** Which way the knee points: out from the hip-ankle line through the knee (null when the leg is nearly straight). */
function kneeDir(ch, s) {
    const a = P(ch.need(`${s}_Thigh`)), b = P(ch.need(`${s}_Calf`)), c = P(ch.need(`${s}_Foot`));
    const ac = M.sub(c, a);
    const t = M.dot(M.sub(b, a), ac) / Math.max(1e-9, M.dot(ac, ac));
    const off = M.sub(b, M.add(a, M.scale(ac, t)));
    return M.len(off) < 0.01 ? null : M.norm(off);
}

/** The plane of a sole: the least-squares plane through its skinned rigid heel-to-arch bottom points. */
function solePlane(sole, pts) {
    const heel = sole.bottom.filter((b) => !b.onToe && b.wf >= 0.9).map((b) => [pts[b.v * 3], pts[b.v * 3 + 1], pts[b.v * 3 + 2]]);
    const fit = M.planeNormal(heel);
    let n = fit.n;
    if (M.dot(n, sole.up(R(sole.foot))) < 0) n = M.scale(n, -1);
    return { n, c: fit.c };
}

/**
 * How far the skin touching the ground slides along it: boot points within 2 mm of the ground on two
 * frames in a row, their move along the ground between the frames (the median of them, so a foot rolling
 * over its ball, whose touching points stay put, reads as still).
 */
export function contactSlide(ground, boot, pts, prev) {
    const now = new Map();
    for (const v of boot) {
        const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]];
        if (ground.sdf(p) <= 0.002) now.set(v, p);
    }
    let step = null;
    if (prev) {
        const moves = [];
        for (const [v, p] of now) {
            const q = prev.get(v);
            if (!q) continue;
            const d = M.sub(p, q);
            const n = ground.n;
            const along = M.sub(d, M.scale(n, M.dot(d, n)));
            moves.push(M.len(along));
        }
        if (moves.length) { moves.sort((a, b) => a - b); step = moves[Math.floor(moves.length / 2)]; }
    }
    return { now, step };
}

/** Runs one scene and measures it against P2's marks. */
export function measureScene(ctx, sc, seconds) {
    const ch = sc.ch;
    const soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    const boot = Int32Array.from([...soles.L.boot, ...soles.R.boot]);
    const height = /rafi/.test(ch.glb.name) ? 1.10 : 1.25;
    const frames = Math.round(seconds * 60);
    const m = { frames, plantedFrames: 0, contactLow: Infinity, contactHigh: -Infinity, contactMiss: 0, bootDeepest: Infinity, tiltWorst: 0, tiltOver4: 0,
        slideWorst: 0, addPitchWorst: 0, addRollWorst: 0, ankle: { dorsi: 0, plantar: 0, roll: 0 }, shareWorst: 0, kneeOffWorst: 0, jointJumpWorst: 0, dropStepWorst: 0, dropMin: 0 };
    const stance = { L: null, R: null };
    let prevRot = null, prevDrop = null;
    for (let i = 0; i < frames; i++) {
        const t = i / 60;
        const r = sc.step(t);
        const pts = ch.skin(boot);
        // the deepest point of either boot, on every frame
        for (const v of boot) { const d = sc.ground.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]); if (d < m.bootDeepest) m.bootDeepest = d; }
        for (const s of ['L', 'R']) {
            const sole = soles[s];
            const after = R(sole.foot);
            const add = M.qMul(after, M.qConj(r.before[s].foot));
            const fwdW = sole.fwd(after), upW = sole.up(after), latW = M.norm(M.cross(upW, fwdW));
            m.addPitchWorst = Math.max(m.addPitchWorst, Math.abs(M.qTwistDeg(add, latW)));
            m.addRollWorst = Math.max(m.addRollWorst, Math.abs(M.qTwistDeg(add, fwdW)));
            const sl = r.info.slope && r.info.slope[s];
            if (sl) { m.slopePitchWorst = Math.max(m.slopePitchWorst || 0, sl.pitch * r.w[s].plant); m.slopeRollWorst = Math.max(m.slopeRollWorst || 0, sl.roll * r.w[s].plant); }
            const a = sole.ankle();
            m.ankle.dorsi = Math.max(m.ankle.dorsi, a.pitch); m.ankle.plantar = Math.min(m.ankle.plantar, a.pitch); m.ankle.roll = Math.max(m.ankle.roll, Math.abs(a.roll));
            m.shareWorst = Math.max(m.shareWorst, r.info.legs[s].used);
            const kn = kneeDir(ch, s);
            if (kn && r.before[s].knee) m.kneeOffWorst = Math.max(m.kneeOffWorst, M.angleBetween(kn, r.before[s].knee));
            if (r.planted[s]) {
                m.plantedFrames++;
                let low = Infinity;
                for (const v of sole.boot) low = Math.min(low, sc.ground.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]));
                m.contactLow = Math.min(m.contactLow, low); m.contactHigh = Math.max(m.contactHigh, low);
                if (low < -0.002 || low > 0.005) m.contactMiss++;
                const plane = solePlane(sole, pts);
                const tilt = M.angleBetween(plane.n, sc.ground.n);
                if (r.mid[s]) {
                    m.midFrames = (m.midFrames || 0) + 1;
                    if (sc.slope <= 30) { m.tiltWorst = Math.max(m.tiltWorst, tilt); if (tilt > 4) m.tiltOver4++; }
                    else m.tiltWorst35 = Math.max(m.tiltWorst35 || 0, tilt);
                }
                if (!stance[s]) stance[s] = { path: 0, prev: null };
                const cs = contactSlide(sc.ground, sole.boot, pts, stance[s].prev);
                if (cs.step !== null) stance[s].path += cs.step;
                stance[s].prev = cs.now;
                m.slideWorst = Math.max(m.slideWorst, stance[s].path);
            } else stance[s] = null;
        }
        // pops: leg joints' turn from the last frame, and the hips' drop
        const rot = {};
        for (const s of ['L', 'R']) for (const j of LEG) rot[`${s}_${j}`] = R(ch.need(`${s}_${j}`));
        if (prevRot) for (const k in rot) { const a = M.qAngle(rot[k], prevRot[k]); if (a > m.jointJumpWorst) { m.jointJumpWorst = a; m.jumpAt = { frame: i, joint: k, w: JSON.stringify(r.w) }; } }
        prevRot = rot;
        if (prevDrop !== null) m.dropStepWorst = Math.max(m.dropStepWorst, Math.abs(r.info.drop - prevDrop));
        prevDrop = r.info.drop;
        m.dropMin = Math.min(m.dropMin, r.info.drop);
    }
    const mm = (x) => M.round(x * 1000, 2);
    const out = {
        slope: sc.slope, dir: sc.dirName, clip: sc.clip, speed: M.round(sc.facts.speed, 3), frames, plantedFrames: m.plantedFrames, midFrames: m.midFrames || 0,
        fileTiltDeg: { L: sc.facts.win.L.fixDeg, R: sc.facts.win.R.fixDeg },
        contactMm: [mm(m.contactLow), mm(m.contactHigh)], contactMissFrames: m.contactMiss, bootDeepestMm: mm(m.bootDeepest),
        tiltWorstDeg: M.round(m.tiltWorst, 2), tiltOver4Frames: m.tiltOver4, tiltWorst35Deg: m.tiltWorst35 !== undefined ? M.round(m.tiltWorst35, 2) : null,
        slideWorstMm: mm(m.slideWorst), slideLimitMm: mm(0.01 * height),
        addPitchWorstDeg: M.round(m.addPitchWorst, 1), addRollWorstDeg: M.round(m.addRollWorst, 1),
        slopePitchWorstDeg: M.round(m.slopePitchWorst || 0, 1), slopeRollWorstDeg: M.round(m.slopeRollWorst || 0, 1),
        ankleDeg: { dorsi: M.round(m.ankle.dorsi, 1), plantar: M.round(m.ankle.plantar, 1), roll: M.round(m.ankle.roll, 1) },
        legShareWorst: M.round(m.shareWorst, 4), kneeOffWorstDeg: M.round(m.kneeOffWorst, 1), jointJumpWorstDeg: M.round(m.jointJumpWorst, 2),
        dropStepWorstMm: mm(m.dropStepWorst), dropDeepestMm: mm(m.dropMin), jumpAt: m.jumpAt
    };
    out.marks = {
        '2.1': m.contactMiss === 0 && m.bootDeepest >= -0.002,
        '2.2': sc.slope > 30 ? null : m.tiltOver4 === 0,
        '2.3': m.slideWorst <= 0.01 * height,
        '2.4': m.addPitchWorst <= 30 && m.addRollWorst <= 25 && m.shareWorst <= 0.995 + 1e-6 && m.kneeOffWorst <= 45,
        '2.4slope': (m.slopePitchWorst || 0) <= 30.01 && (m.slopeRollWorst || 0) <= 25.01 && m.shareWorst <= 0.995 + 1e-6 && m.kneeOffWorst <= 45,
        '2.5': m.jointJumpWorst <= 20 && m.dropStepWorst <= 0.015 + 1e-9
    };
    return out;
}

export async function p2_slopes(ctx, { id = 'skywright', slopes = [0, 10, 20, 30, 35], dirs = ['up', 'down', 'across'], clips = ['idle', 'walk'], idleSeconds = 4, walkCycles = 3, shareFrom = null } = {}) {
    await ctx.ensure(id).catch(() => {});
    const ch = ctx.make(id, id + '-p2');
    ch.lean();
    if (shareFrom) {
        // the source rig's clips shared onto this one (P6), played in their place
        const { shareClip } = await import('./p6.js');
        const named = [];
        for (const c of clips) named.push(await shareClip(ctx, shareFrom, ch, c));
        clips = named;
        ch.shareKey = shareFrom;
    }
    const runs = [];
    for (const clip of clips) {
        const facts = clipFacts(ch, clip);
        const seconds = /^idle/.test(clip) ? idleSeconds : walkCycles * facts.duration;
        for (const slope of slopes) for (const dir of dirs) {
            if (slope === 0 && dir !== 'up') continue;   // flat ground has one way
            const sc = new SlopeScene(ctx, ch, { slope, dir, clip });
            runs.push(measureScene(ctx, sc, seconds));
        }
    }
    ch.root.destroy();
    const all = (k) => runs.every((r) => r.marks[k] !== false);
    return { id, shareFrom, runs: runs.length, marks: { '2.1': all('2.1'), '2.2': all('2.2'), '2.3': all('2.3'), '2.4': all('2.4'), '2.4slope': all('2.4slope'), '2.5': all('2.5') }, list: runs };
}
