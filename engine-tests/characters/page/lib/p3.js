// P3: hands meeting the trellis rungs. The Skywright's six climb clips, chained the way the game plays them
// (on the bottom, up five loops, off at the top, on at the top, down five loops, off at the bottom), on the
// game's trellis (aw-trellis) with the wall and roof slab its spec gives. Every 60 Hz frame is skinned from the
// engine's bone matrices and measured against the exact rungs, rails, wall and roof.
import * as pc from 'playcanvas';
import * as M from './m.js';
import { Bar, Box, Ground } from './shapes.js';
import { FINGERS } from './rig.js';
import { FeetOnGround, HandSettle, Sole, middleHalf, plantWeight, settleFootOnBar, gripTarget, placeHand, limbClear, P, R } from './ik.js';

/** The rig's own grip on a 3 cm bar, in each palm socket's axes (art/3d/characters/README.md, Sockets table). */
export const GRIPS = {
    skywright: { L: { dir: [-0.99, 0.17, 0], at: [0, 0.028, 0.004] }, R: { dir: [0.99, 0.16, 0], at: [0, 0.031, 0.003] } },
    rafi: { L: { dir: [-0.93, 0.38, 0], at: [0, 0.024, 0.011] }, R: { dir: [0.92, 0.38, 0], at: [0, 0.023, 0.016] } }
};
import { filterTrack, fingerJoints } from './rig.js';

export const TRELLIS = { spacing: 0.21064, first: 0.19564, r: 0.015, rungs: 17, railX: 0.25, railTop: 4.31788, roofTop: 3.58088, slab: 0.08, wallZ: -0.16, copingZ: -0.045 };

/** The trellis's solid parts in its own frame (the climber on +Z facing -Z, the rung axes in the plane z = 0). */
export function trellisShapes() {
    const T = TRELLIS;
    const rungs = [];
    for (let k = 1; k <= T.rungs; k++) { const y = T.first + (k - 1) * T.spacing; rungs.push(new Bar([-T.railX, y, 0], [T.railX, y, 0], T.r, `rung.${k}`)); }
    const rails = [new Bar([-T.railX, 0, 0], [-T.railX, T.railTop, 0], T.r, 'rail.L'), new Bar([T.railX, 0, 0], [T.railX, T.railTop, 0], T.r, 'rail.R')];
    const wall = Box.aabb([-1.6, 0, T.wallZ - 2.3], [1.6, T.roofTop - T.slab, T.wallZ], 'wall');
    const roof = Box.aabb([-1.6, T.roofTop - T.slab, T.wallZ - 2.4], [1.6, T.roofTop, T.copingZ], 'roof');
    const ground = new Ground([0, 0, 0], [0, 1, 0]);
    return { rungs, rails, wall, roof, ground };
}

/** The game's chain of climb clips with the height the character's root stands at for each. */
export function climbChain(ch) {
    const T = TRELLIS;
    const facts = (name) => ch.glb.json.animations.find((a) => a.name === name).extras;
    const rise = facts('climb_up').rise_per_cycle_m;
    const segs = [];
    segs.push({ clip: 'climb_on_bottom', offset: 0, loopIndex: null });
    for (let k = 0; k < 5; k++) segs.push({ clip: 'climb_up', offset: k * rise, loopIndex: k, loop: true });
    // the top clips were placed on the test trellis by their own keys (placed_offset_m is already in them)
    segs.push({ clip: 'climb_off_top', offset: 0, loopIndex: null });
    segs.push({ clip: 'climb_on_top', offset: 0, loopIndex: null });
    for (let k = 0; k < 5; k++) segs.push({ clip: 'climb_down', offset: (4 - k) * rise, loopIndex: k, loop: true, down: true });
    segs.push({ clip: 'climb_off_bottom', offset: 0, loopIndex: null });
    for (const s of segs) {
        const track = ch.tracks.get(s.clip);
        const ex = facts(s.clip);
        s.contacts = JSON.parse(ex.contacts_json);
        // a loop plays its 42 frames and hands over at its 43rd, which is the next loop's first plus the rise
        s.duration = s.loop ? (track.duration * 42 / 42) - 1 / 30 + 1 / 30 : track.duration;
        if (s.loop) s.duration = 42 / 30;
        s.placedRungs = ex.placed_offset_rungs || 0;
        s.rungShift = s.loop ? Math.round(s.offset / T.spacing) : 0;
    }
    return segs;
}

/** Which bar a hand holds at a clip frame, from the clip's own contact list (null when it holds none). */
function heldBar(seg, hand, f, shapes) {
    for (const c of seg.contacts[hand] || []) {
        if (f < c.held[0] - 1e-6 || f > c.held[1] + 1e-6) continue;
        if (c.kind === 'rung') return shapes.rungs[c.rung + seg.rungShift - 1];
        if (c.kind === 'rail') return c.rung === 'L' ? shapes.rails[0] : shapes.rails[1];
        return null;
    }
    return null;
}

/** The rung a foot stands on at a clip frame (its own contact list), or null. */
function footBar(seg, foot, f, shapes) {
    for (const c of seg.contacts[foot] || []) {
        if (f < c.held[0] - 1e-6 || f > c.held[1] + 1e-6) continue;
        if (c.kind === 'rung') return shapes.rungs[c.rung + seg.rungShift - 1];
        return null;
    }
    return null;
}

/** The bar of the hold nearest frame f (for the grab's ease just outside a hold). */
function lastBar(seg, hand, f, shapes) {
    let best = null, bd = Infinity;
    for (const c of seg.contacts[hand] || []) {
        if (c.kind !== 'rung' && c.kind !== 'rail') continue;
        const d = f < c.held[0] ? c.held[0] - f : f > c.held[1] ? f - c.held[1] : 0;
        if (d < bd) { bd = d; best = c; }
    }
    if (!best) return null;
    return best.kind === 'rung' ? shapes.rungs[best.rung + seg.rungShift - 1] : shapes.rails[best.rung === 'L' ? 0 : 1];
}

/** How far into a hold the clip is: 0 outside it, rising to 1 over its first 0.1 s, falling over 0.1 s after it ends. */
function holdWeight(seg, hand, f) {
    let w = 0;
    for (const c of seg.contacts[hand] || []) {
        if (c.kind !== 'rung' && c.kind !== 'rail') continue;
        const a = c.held[0], b = c.held[1];
        if (f >= a && f <= b) w = Math.max(w, Math.min(1, (f - a) / 3 + 0.34));
        else if (f > b && f < b + 3) w = Math.max(w, 1 - (f - b) / 3);
    }
    return w;
}

/** Skin vertex groups of a hand: the whole hand, the palm, and each finger. */
function handGroups(ch, side) {
    const fingers = {};
    for (const f of FINGERS) fingers[f] = ch.verticesOn([1, 2, 3].map((k) => `${side}_${f}${k}`), 0.5);
    const hand = ch.verticesOn([`${side}_Hand`, ...FINGERS.flatMap((f) => [1, 2, 3].map((k) => `${side}_${f}${k}`))], 0.5);
    const palmAll = ch.verticesOn([`${side}_Hand`], 0.5);
    return { hand, palmAll, fingers };
}

/**
 * The palm: hand-bone points on the palm's side (their rest normal turned within 70 degrees of the palm
 * socket's +Z, which points straight out of the palm).
 */
function palmSide(ch, side, palmAll) {
    const j = ch.sd.jointNames.indexOf(`${side}_PalmSocket`);
    const ibm = ch.sd.ibm.subarray(j * 16, j * 16 + 16);
    const bind = M.mat4Invert(Float64Array.from(ibm));
    const z = M.norm(M.mat4Dir(bind, [0, 0, 1]));
    const out = [];
    for (const v of palmAll) {
        const n = [ch.sd.nrm[v * 3], ch.sd.nrm[v * 3 + 1], ch.sd.nrm[v * 3 + 2]];
        if (M.dot(n, z) > Math.cos(70 * M.RAD)) out.push(v);
    }
    return Int32Array.from(out);
}

/**
 * For each segment and foot: the frames the clip's own contact list has that foot standing on the roof or the
 * ground, the file's constant foot tilt there (from the middle of those windows) and its lowest heel point
 * against that floor, read once from the clip.
 */
function floorFacts(ch, seg) {
    const T = TRELLIS;
    const track = ch.tracks.get(seg.clip);
    const n = Math.round(track.duration * 30);
    const out = {};
    const soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    const keep = { p: ch.root.getPosition().clone(), r: ch.root.getRotation().clone() };
    ch.root.setPosition(0, seg.offset, 0);
    ch.root.setEulerAngles(0, 90, 0);
    const rots = { L: [], R: [] }, poss = { L: [], R: [] };
    for (let f = 0; f <= n; f++) {
        ch.pose([{ clip: seg.clip, time: Math.min(f / 30, track.duration) }]);
        for (const s of ['L', 'R']) { rots[s].push(R(soles[s].foot)); poss[s].push(P(soles[s].foot)); }
    }
    for (const s of ['L', 'R']) {
        const planted = new Array(n + 1).fill(false);
        let floorY = null;
        for (const c of seg.contacts[`${s}_foot`] || []) {
            if (c.kind !== 'roof' && c.kind !== 'ground') continue;
            floorY = c.kind === 'roof' ? T.roofTop : 0;
            for (let f = c.held[0]; f <= Math.min(n, c.held[1]); f++) planted[f] = true;
        }
        if (floorY === null) { out[s] = null; continue; }
        // a one-shot clip doesn't go round: its windows' middles from the runs as they are
        const mid = planted.map(() => false);
        let f = 0;
        while (f <= n) { if (!planted[f]) { f++; continue; } let e = f; while (e + 1 <= n && planted[e + 1]) e++; const len = e - f + 1; for (let k = f + Math.ceil(len * 0.25); k <= e - Math.ceil(len * 0.25); k++) mid[k] = true; f = e + 1; }
        let acc = [0, 0, 0], k = 0;
        mid.forEach((x, i) => { if (x) { acc = M.add(acc, M.qRotate(M.qConj(rots[s][i]), [0, 1, 0])); k++; } });
        const fix = k ? M.qFromTo(soles[s].upLocal, M.norm(acc)) : [0, 0, 0, 1];
        let heelMin = Infinity;
        planted.forEach((x, i) => { if (x) for (const p of soles[s].heelPoints(poss[s][i], M.qMul(rots[s][i], fix))) heelMin = Math.min(heelMin, p[1] - floorY); });
        out[s] = { planted, floorY, fix, fixDeg: M.round(2 * Math.acos(Math.min(1, Math.abs(fix[3]))) * M.DEG, 2), heelMin };
    }
    ch.root.setPosition(keep.p); ch.root.setRotation(keep.r);
    return out;
}

export class ClimbScene {
    constructor(ctx, ch, opts = {}) {
        this.ch = ch;
        this.segs = climbChain(ch);
        this.shapes = trellisShapes();
        this.total = this.segs.reduce((s, x) => s + x.duration, 0);
        this.engine = opts.engine !== false;   // the engine's feet on floors and hands settled on bars
        if (this.engine) {
            for (const seg of this.segs) seg.floors = floorFacts(ch, seg);
            // the rig's own grip, laid on one hand's fingers while it holds (a finger mask over the clip)
            for (const s of ['L', 'R']) {
                const keep = new Set(fingerJoints(s));
                ch.addTrack(filterTrack(ch.tracks.get('hand_grip'), (j) => keep.has(j), `grip.${s}`));
            }
            this.soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
            this.grip = GRIPS[/rafi/.test(ch.glb.name) ? 'rafi' : 'skywright'];
            const hs = { L: new HandSettle(ch, 'L'), R: new HandSettle(ch, 'R') };
            for (const seg of this.segs) {
                // read at the clip's own keys (30 a second)
                const n = Math.round(ch.tracks.get(seg.clip).duration * 30);
                seg.grab = { L: new Array(n + 1).fill(false), R: new Array(n + 1).fill(false) };
                ch.root.setPosition(0, seg.offset, 0); ch.root.setEulerAngles(0, 90, 0);
                for (let fr = 0; fr <= n; fr++) {
                    const bars = { L: heldBar(seg, 'L_hand', fr, this.shapes), R: heldBar(seg, 'R_hand', fr, this.shapes) };
                    if (!bars.L && !bars.R) continue;
                    ch.pose([{ clip: seg.clip, time: Math.min(fr / 30, ch.tracks.get(seg.clip).duration) }]);
                    for (const s of ['L', 'R']) {
                        if (!bars[s]) continue;
                        const m = hs[s].measure(bars[s]);
                        // not holding it: the palm or a finger more than 6 mm off it, or the hand 3 mm into it
                        seg.grab[s][fr] = m.palm > 0.006 || m.deepest < -0.003 || Object.values(m.fingers).some((g) => g > 0.006);
                    }
                }
            }
            this.feet = new FeetOnGround(ch, { noDrop: true });
            this.keyCache = new Map();
            this.legVerts = Object.fromEntries(['L', 'R'].map((s) => [s, ch.verticesOn(['Thigh', 'Calf', 'Foot', 'ToeBase'].map((j) => `${s}_${j}`), 0.5)]));
            this.hands = { L: new HandSettle(ch, 'L'), R: new HandSettle(ch, 'R') };
            this.floors = { roof: new Ground([0, TRELLIS.roofTop, 0], [0, 1, 0]), ground: new Ground([0, 0, 0], [0, 1, 0]) };
        }
    }
    /** The segment and its local time at chain time t. */
    at(t) {
        let acc = 0;
        for (let i = 0; i < this.segs.length; i++) {
            const s = this.segs[i];
            if (t < acc + s.duration - 1e-9 || i === this.segs.length - 1) return { seg: s, index: i, local: Math.min(t - acc, s.duration) };
            acc += s.duration;
        }
        return null;
    }
    /** The clip at its local time with the grip laid on each grabbing hand's fingers. */
    poseAt(seg, local) {
        const ch = this.ch;
        ch.root.setPosition(0, seg.offset, 0);
        ch.root.setEulerAngles(0, 90, 0);   // the clips face +X; the trellis's climber faces -Z
        const layers = [{ clip: seg.clip, time: local }];
        const grabW = { L: 0, R: 0 };
        if (this.engine) {
            for (const s of ['L', 'R']) {
                grabW[s] = plantWeight(seg.grab[s], 30, local, false, 0.1, 0.1);
                if (grabW[s] > 0) layers.push({ clip: `grip.${s}`, time: 0, weight: grabW[s] });
            }
        }
        ch.pose(layers);
        return grabW;
    }
    /** The hands at frame f of a segment: a holding hand gripped and settled on its bar, a free hand kept out of the bars near it. */
    placeHands(seg, f, grabW) {
        const settled = {};
        for (const s of ['L', 'R']) {
            const bar = heldBar(seg, `${s}_hand`, f, this.shapes) || (grabW[s] > 0 ? lastBar(seg, `${s}_hand`, f, this.shapes) : null);
            if (bar && grabW[s] > 0) placeHand(this.hands[s], gripTarget(this.hands[s], bar, this.grip[s]), grabW[s]);
            if (heldBar(seg, `${s}_hand`, f, this.shapes)) settled[s] = this.hands[s].settle(bar);
            else this.clearFree(s);
        }
        return settled;
    }
    clearFree(s) {
        const sp = P(this.hands[s].socket);
        const near = [...this.shapes.rungs, ...this.shapes.rails].filter((b) => b.sdf(sp) < 0.12);
        for (const b of near) this.hands[s].clear(b);
    }
    /**
     * Each hand as placed at one of a segment's keys (cached): its world place and turn and its fingers' turns.
     * Between two keys the game blends a hand between these two placed states in the trellis's space, the arm
     * solved to it: blending the clip's joint turns along the arm swung a holding hand through its rung between two
     * keys that each held it (6.7 mm into rung 16 at climb_off_top's frame 34.5).
     */
    handsAtKey(index, k) {
        const key = `${index}:${k}`;
        let h = this.keyCache.get(key);
        if (h) return h;
        const seg = this.segs[index];
        const local = Math.min(k / 30, this.ch.tracks.get(seg.clip).duration);
        const grabW = this.poseAt(seg, local);
        this.placeHands(seg, k, grabW);
        h = {};
        for (const s of ['L', 'R']) {
            const hs = this.hands[s];
            h[s] = { pos: P(hs.hand), rot: R(hs.hand), fingers: fingerJoints(s).map((n) => { const q = this.ch.need(n).getLocalRotation(); return [q.x, q.y, q.z, q.w]; }) };
        }
        this.keyCache.set(key, h);
        return h;
    }
    step(t) {
        const { seg, index, local } = this.at(t);
        const ch = this.ch;
        const f = local * 30;
        const k0 = Math.floor(f + 1e-6), between = this.engine && f - k0 > 1e-4;
        const A = between ? this.handsAtKey(index, k0) : null;
        const B = between ? this.handsAtKey(index, Math.min(k0 + 1, Math.round(ch.tracks.get(seg.clip).duration * 30))) : null;
        const grabW = this.poseAt(seg, local);
        let settled = {};
        if (this.engine) {
            // feet standing on the roof or the ground: P2's placement (the other foot, on a rung or in the air, left as the clip has it)
            const w = {};
            let floor = null;
            for (const s of ['L', 'R']) {
                const ff = seg.floors[s];
                if (!ff) { w[s] = { skip: true }; continue; }
                const plant = plantWeight(ff.planted, 30, local, false, 0.15, 0.12);
                if (plant <= 0) { w[s] = { skip: true }; continue; }
                w[s] = { plant, lock: 0, ball: plant, fix: ff.fix, heelMin: ff.heelMin, floorY: ff.floorY };
                floor = ff.floorY > 1 ? this.floors.roof : this.floors.ground;
            }
            this.lastW = w;
            if (floor) this.feet.apply(floor, w, 1 / 60);
            else { this.feet.lock.L = this.feet.lock.R = null; }
            // feet standing on a rung: lifted out of it; a leg touching nothing kept out of the bars near its foot (between
            // keys a foot swinging past the trellis can pass through a rail: the toe 8.6 mm into rail.R at climb_off_top 172.5)
            for (const s of ['L', 'R']) {
                const bar = footBar(seg, `${s}_foot`, f, this.shapes);
                if (bar) { settleFootOnBar(ch, s, bar, this.soles[s]); continue; }
                if (w[s] && !w[s].skip && w[s].plant >= 0.999) continue;   // a foot still easing onto a floor still swings
                const fp = P(this.soles[s].foot);
                const near = [...this.shapes.rungs, ...this.shapes.rails].filter((b) => b.sdf(fp) < 0.3);
                if (near.length) limbClear(ch, this.soles[s].thigh, this.legVerts[s], { sdf: (p) => Math.min(...near.map((b) => b.sdf(p))) }, 0.0009);
            }
            // hands holding a bar (the clip's own held windows): where the clip's hand isn't on it, the grab (the
            // rig's grip placed on the bar, eased in); then every holding hand settled onto it. Between keys, each
            // hand blended between its two placed key states, then checked the same way.
            if (!between) settled = this.placeHands(seg, f, grabW);
            else {
                const u = f - k0;
                const bars = [...this.shapes.rungs, ...this.shapes.rails];
                const setHand = (hs, s, pos, rot, fingers) => {
                    placeHand(hs, { pos, rot }, 1);
                    fingerJoints(s).forEach((n, j) => { const q = fingers[j]; ch.need(n).setLocalRotation(q[0], q[1], q[2], q[3]); });
                };
                const deepestIn = (hs) => {
                    const sp = P(hs.socket);
                    const near = bars.filter((b) => b.sdf(sp) < 0.15);
                    if (!near.length) return 0;
                    const pts = ch.skin(hs.handVerts);
                    let d = 0;
                    for (const v of hs.handVerts) { const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]; for (const b of near) d = Math.min(d, b.sdf(p)); }
                    return d;
                };
                for (const s of ['L', 'R']) {
                    const hs = this.hands[s];
                    setHand(hs, s, M.lerp3(A[s].pos, B[s].pos, u), M.qSlerp(A[s].rot, B[s].rot, u), A[s].fingers.map((q, j) => M.qSlerp(q, B[s].fingers[j], u)));
                    const bar = heldBar(seg, `${s}_hand`, f, this.shapes);
                    const gripOk = (m) => m.deepest >= -0.0009 && m.palm <= 0.0029 && Object.values(m.fingers).every((g) => g <= 0.0029);
                    let bad;
                    if (bar) {
                        const m = hs.measure(bar);
                        settled[s] = gripOk(m) ? { ...m, curled: {} } : hs.settle(bar);
                        bad = !gripOk(settled[s]);
                    } else { this.clearFree(s); bad = deepestIn(hs) < -0.0015; }
                    // a hand still off its grip or in a bar after that: the nearer key's placed state (clear of every
                    // bar), for this one frame. Between keys 126 and 127 of climb_on_top the free right hand travels
                    // 6 cm while it turns over rung 16, and any blend of the two keys cuts through the rung
                    if (bad) {
                        const K = u < 0.5 ? A : B;
                        setHand(hs, s, K[s].pos, K[s].rot, K[s].fingers);
                        if (bar) { const m = hs.measure(bar); settled[s] = { ...m, curled: {}, heldFromKey: true }; }
                        this.held = (this.held || 0) + 1;
                    }
                }
            }
        }
        return { seg, index, local, f, settled, feetW: this.lastW };
    }
}

export async function p3_climb(ctx, { id = 'skywright', fps = 60, engine = true } = {}) {
    const ch = ctx.make(id, id + '-p3');
    ch.lean();
    const sc = new ClimbScene(ctx, ch, { engine });
    const shapes = sc.shapes;
    const groups = { L: handGroups(ch, 'L'), R: handGroups(ch, 'R') };
    for (const s of ['L', 'R']) groups[s].palm = palmSide(ch, s, groups[s].palmAll);
    const all = null;
    const frames = Math.round(sc.total * fps);
    const T = TRELLIS;
    const owner = (v) => { let b = 0, w = 0; for (let q = 0; q < 4; q++) if (ch.sd.weights[v * 4 + q] > w) { w = ch.sd.weights[v * 4 + q]; b = ch.sd.joints[v * 4 + q]; } return ch.sd.jointNames[b]; };
    const clearList = [];
    let prevPts = null, prevSeg = -1, prevDisp = 0;
    const disp = [];
    const joinFrames = [];
    const res = { frames, held: 0, worstInsideHeldMm: 0, worstFingerGapMm: {}, worstPalmGapMm: 0, gripMiss: 0, clearWorstMm: 0, clearWhere: null, perLoop: {}, grips: [] };
    for (const f of FINGERS) res.worstFingerGapMm[f] = 0;
    for (let i = 0; i <= frames; i++) {
        const t = Math.min(i / fps, sc.total - 1e-6);
        const st = sc.step(t);
        const pts = ch.skin(all);
        // P3.2: no skin more than 2 mm inside a rung, a rail, the wall or the roof
        for (let v = 0; v < ch.sd.count; v++) {
            const x = pts[v * 3], y = pts[v * 3 + 1], z = pts[v * 3 + 2];
            if (Math.abs(z) < 0.06 && Math.abs(x) <= T.railX + 0.02) {
                const k = Math.round((y - T.first) / T.spacing);
                for (let kk = k - 1; kk <= k + 1; kk++) {
                    if (kk < 0 || kk >= T.rungs) continue;
                    const d = shapes.rungs[kk].sdf([x, y, z]);
                    if (d < res.clearWorstMm / 1000) { res.clearWorstMm = d * 1000; res.clearWhere = { frame: i, clip: st.seg.clip, part: `rung.${kk + 1}`, v }; }
                }
            }
            if (Math.abs(z) < 0.06 && Math.abs(Math.abs(x) - T.railX) < 0.06) {
                const d = shapes.rails[x < 0 ? 0 : 1].sdf([x, y, z]);
                if (d < res.clearWorstMm / 1000) { res.clearWorstMm = d * 1000; res.clearWhere = { frame: i, clip: st.seg.clip, part: x < 0 ? 'rail.L' : 'rail.R', v }; }
            }
            if (z < T.wallZ + 0.03) {
                const d = shapes.wall.sdf([x, y, z]);
                if (d < res.clearWorstMm / 1000) { res.clearWorstMm = d * 1000; res.clearWhere = { frame: i, clip: st.seg.clip, part: 'wall', v }; }
            }
            if (y > T.roofTop - T.slab - 0.03 && z < T.copingZ + 0.03) {
                const d = shapes.roof.sdf([x, y, z]);
                if (d < res.clearWorstMm / 1000) { res.clearWorstMm = d * 1000; res.clearWhere = { frame: i, clip: st.seg.clip, part: 'roof', v }; }
            }
        }
        if (res.clearWhere && res.clearWhere.frame === i && !res.clearWhere.bone) { res.clearWhere.bone = owner(res.clearWhere.v); res.clearWhere.f = M.round(st.f, 1); }
        // P3.1: grips on held frames
        for (const s of ['L', 'R']) {
            const bar = heldBar(st.seg, `${s}_hand`, st.f, shapes);
            if (!bar) continue;
            res.held++;
            const g = groups[s];
            let deepest = Infinity;
            for (const v of g.hand) deepest = Math.min(deepest, bar.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]));
            const gap = (list) => { let m = Infinity; for (const v of list) m = Math.min(m, bar.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]])); return m; };
            const fingerGap = {};
            for (const f of FINGERS) fingerGap[f] = gap(g.fingers[f]);
            const palmGap = gap(g.palm);
            const inside = -deepest > 0.001, palmFar = palmGap > 0.003, fingerFar = FINGERS.filter((f) => fingerGap[f] > 0.003);
            const miss = inside || palmFar || fingerFar.length > 0;
            if (miss) {
                res.gripMiss++;
                const kind = inside ? 'inside' : fingerFar.length ? 'finger' : 'palm';
                res.missKinds = res.missKinds || {};
                const mk = res.missKinds[kind] || (res.missKinds[kind] = { frames: 0, byClip: {}, worst: null });
                mk.frames++;
                mk.byClip[st.seg.clip] = (mk.byClip[st.seg.clip] || 0) + 1;
                const score = inside ? -deepest : fingerFar.length ? Math.max(...fingerFar.map((f) => fingerGap[f])) : palmGap;
                if (!mk.worst || score > mk.worst.score) mk.worst = { score, frame: i, clip: st.seg.clip, f: M.round(st.f, 1), hand: s, bar: bar.name, insideMm: M.round(-deepest * 1000, 2), palmMm: M.round(palmGap * 1000, 2), fingersMm: Object.fromEntries(FINGERS.map((f) => [f, M.round(fingerGap[f] * 1000, 2)])) };
            }
            res.worstInsideHeldMm = Math.max(res.worstInsideHeldMm, -deepest * 1000);
            for (const f of FINGERS) res.worstFingerGapMm[f] = Math.max(res.worstFingerGapMm[f], fingerGap[f] * 1000);
            res.worstPalmGapMm = Math.max(res.worstPalmGapMm, palmGap * 1000);
            if (st.seg.loopIndex !== null && st.seg.loopIndex !== undefined) {
                const key = `${st.seg.clip}:${st.seg.loopIndex}`;
                const L = res.perLoop[key] || (res.perLoop[key] = { inside: 0, finger: 0, palm: 0 });
                L.inside = Math.max(L.inside, -deepest * 1000);
                L.finger = Math.max(L.finger, ...FINGERS.map((f) => fingerGap[f] * 1000));
                L.palm = Math.max(L.palm, palmGap * 1000);
            }
            if (miss && st.seg.clip === 'climb_on_bottom' && !res.dbg) {
                const hs = sc.hands ? sc.hands[s] : null;
                res.dbg = { i, t: i / fps, f: st.f, local: st.local, hsPalm: hs ? M.round(hs.measure(bar).palm * 1000, 3) : null, palmGap: M.round(palmGap * 1000, 3), palmCount: g.palm.length, hsCount: hs ? hs.palmVerts.length : null, settled: st.settled[s] ? M.round(st.settled[s].palm * 1000, 3) : null };
            }
            if (miss && res.grips.length < 200) res.grips.push({ settledPalm: st.settled[s] ? M.round(st.settled[s].palm * 1000, 2) : 'none', settledDeep: st.settled[s] ? M.round(st.settled[s].deepest * 1000, 2) : 'none', frame: i, clip: st.seg.clip, f: M.round(st.f, 1), hand: s, bar: bar.name, insideMm: M.round(-deepest * 1000, 2), palmMm: M.round(palmGap * 1000, 2), fingersMm: Object.fromEntries(FINGERS.map((f) => [f, M.round(fingerGap[f] * 1000, 2)])) });
        }
        // P3.4: how far the skin moves this frame, against the frames on either side at a join or seam
        if (prevPts) {
            let mx = 0;
            for (let k = 0; k < pts.length; k += 3) { const d = Math.hypot(pts[k] - prevPts[k], pts[k + 1] - prevPts[k + 1], pts[k + 2] - prevPts[k + 2]); if (d > mx) mx = d; }
            disp.push(mx);
            if (st.index !== prevSeg) joinFrames.push({ at: disp.length - 1, from: prevSeg, to: st.index, clip: st.seg.clip });
        } else disp.push(0);
        prevPts = Float32Array.from(pts);
        prevSeg = st.index;
    }
    const joins = joinFrames.map((j) => {
        const a = disp[j.at - 1] ?? 0, b = disp[j.at + 1] ?? 0;
        return { to: j.clip, from: j.from, frame: j.at, moveMm: M.round(disp[j.at] * 1000, 2), excessMm: M.round((disp[j.at] - Math.max(a, b)) * 1000, 2) };
    });
    // P3.3: first loop against last, each way
    const loopKeys = (clip) => [0, 1, 2, 3, 4].map((k) => res.perLoop[`${clip}:${k}`]).filter(Boolean);
    const drift = {};
    for (const clip of ['climb_up', 'climb_down']) {
        const L = loopKeys(clip);
        if (L.length >= 2) drift[clip] = { insideMm: M.round(L[L.length - 1].inside - L[0].inside, 3), fingerMm: M.round(L[L.length - 1].finger - L[0].finger, 3), palmMm: M.round(L[L.length - 1].palm - L[0].palm, 3) };
    }
    ch.root.destroy();
    const r = (x) => M.round(x, 2);
    const out = {
        id, engine, frames, seconds: M.round(sc.total, 2), heldHandFrames: res.held, gripMissFrames: res.gripMiss,
        worstInsideHeldMm: r(res.worstInsideHeldMm), worstPalmGapMm: r(res.worstPalmGapMm), worstFingerGapMm: Object.fromEntries(FINGERS.map((f) => [f, r(res.worstFingerGapMm[f])])),
        clearWorstMm: r(res.clearWorstMm), clearWhere: res.clearWhere, handFramesFromNearerKey: sc.held || 0, drift, joins, missKinds: res.missKinds, dbg: res.dbg, worstJoinExcessMm: Math.max(...joins.map((j) => j.excessMm)), gripSamples: res.grips
    };
    out.marks = {
        '3.1': res.gripMiss === 0,
        '3.2': res.clearWorstMm >= -2,
        '3.3': Object.values(drift).every((d) => Math.abs(d.insideMm) < 0.5 && Math.abs(d.fingerMm) < 0.5 && Math.abs(d.palmMm) < 0.5),
        '3.4': joins.every((j) => j.excessMm <= 20)
    };
    return out;
}
