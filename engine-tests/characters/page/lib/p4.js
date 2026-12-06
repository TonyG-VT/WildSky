// P4: hands meeting the barrel. A character pushes the game's barrel (aw-barrel) 3 m over flat ground with
// the push clip (the Skywright's own; Rafi's is the Skywright's shared to him, P6); the engine settles each palm
// onto the barrel's curved face every frame, turned to it, the fingers laid on it; the feet are placed as in P2.
import * as pc from 'playcanvas';
import * as M from './m.js';
import { Ground, MeshShape } from './shapes.js';
import { FeetOnGround, HandSettle, Sole, P, R, plantedWindows, plantWeight, strideSpeed } from './ik.js';
import { accessor } from './gltf.js';
import { FINGERS } from './rig.js';
import { contactSlide } from './p2.js';

/** The barrel's drawn surface (its 'barrel.wood' mesh) as an exact shape, in the barrel's own frame. */
export function barrelShape(glb) {
    const j = glb.json;
    const node = j.nodes.find((n) => n.name === 'barrel.wood');
    const prim = j.meshes[node.mesh].primitives[0];
    const pos = accessor(glb, prim.attributes.POSITION).data;
    const idx = accessor(glb, prim.indices).data;
    // the node may carry a transform of its own under the barrel root
    const t = node.translation || [0, 0, 0], r = node.rotation || [0, 0, 0, 1], s = node.scale || [1, 1, 1];
    const m = M.mat4FromTRS(t, r, s);
    const P2 = new Float64Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) { const q = M.mat4Point(m, [pos[i], pos[i + 1], pos[i + 2]]); P2[i] = q[0]; P2[i + 1] = q[1]; P2[i + 2] = q[2]; }
    return new MeshShape(P2, idx, 0.04, 'barrel');
}

/** A shape carried by an entity: points go into the entity's frame (no scale) before the shape reads them. */
export class Placed {
    constructor(shape, entity) { this.shape = shape; this.e = entity; this.name = shape.name; }
    toLocal(p) {
        const ep = this.e.getPosition(), eq = this.e.getRotation();
        return M.qRotate([-eq.x, -eq.y, -eq.z, eq.w], [p[0] - ep.x, p[1] - ep.y, p[2] - ep.z]);
    }
    toWorld(l) {
        const ep = this.e.getPosition(), eq = this.e.getRotation();
        return M.add([ep.x, ep.y, ep.z], M.qRotate([eq.x, eq.y, eq.z, eq.w], l));
    }
    sdf(p, reach = 0.06) { return this.shape.sdf(this.toLocal(p), reach); }
}

/** How far the barrel's face is from its axis at a height, toward a direction (the drawn mesh, by marching in). */
function radiusAt(shape, y, dir) {
    let lo = 0.1, hi = 0.6;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        const d = shape.sdf([dir[0] * mid, y, dir[2] * mid], 0.6);
        if (d > 0) hi = mid; else lo = mid;
    }
    return (lo + hi) / 2;
}

/**
 * Where a push clip puts the palms, on this body: the median over the clip's keys of the palm skin's most forward
 * point (+X, the built people's forward) and of the palm sockets' height, the root at the origin.
 */
export function palmPlane(ch, clip, hands) {
    const keepP = ch.root.getPosition().clone(), keepR = ch.root.getRotation().clone();
    ch.root.setPosition(0, 0, 0); ch.root.setRotation(pc.Quat.IDENTITY);
    const n = Math.round(ch.tracks.get(clip).duration * 30);
    const xs = [], ys = [];
    for (let i = 0; i <= n; i++) {
        ch.pose([{ clip, time: i / 30 }]);
        for (const s of ['L', 'R']) {
            const hs = hands[s];
            const pts = ch.skin(hs.palmVerts);
            let fx = -Infinity;
            for (const v of hs.palmVerts) fx = Math.max(fx, pts[v * 3]);
            xs.push(fx);
            ys.push(P(hs.socket)[1]);
        }
    }
    ch.root.setPosition(keepP); ch.root.setRotation(keepR);
    const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
    return { x: med(xs), y: med(ys), spreadX: Math.max(...xs) - Math.min(...xs) };
}

export class PushScene {
    /**
     * @param ch the character; clip: its push clip name (its own 'push' or a shared one)
     */
    constructor(ctx, ch, { clip = 'push', metres = 3, wallM = 0.309 } = {}) {
        this.ctx = ctx;
        this.ch = ch;
        this.clip = clip;
        this.ground = new Ground([0, 0, 0], [0, 1, 0]);
        this.barrel = ctx.stage.prop('barrel');
        this.shape = new Placed(barrelShape(ctx.glbs.barrel), this.barrel);
        this.hands = { L: new HandSettle(ch, 'L'), R: new HandSettle(ch, 'R') };
        // the push clip plants its palms on an upright plane in front of the origin (the characters README: 0.309 m
        // ahead, palm sockets 0.82 m up, for the Skywright's own push). The game stands a character where its own
        // clip puts its palms, so the plane is measured from the clip as played on this body (a shared clip on a
        // smaller body reaches less far than the hip ratio says), and the barrel's face is stood on it
        this.palms = palmPlane(ch, clip, this.hands);
        const r = radiusAt(this.shape.shape, this.palms.y, [-1, 0, 0]);
        this.dist = this.palms.x + r;   // character origin to the barrel's axis
        this.facts = (() => {
            const speed = strideSpeed(ch, clip);
            return { speed, win: plantedWindows(ch, clip, speed), duration: ch.tracks.get(clip).duration };
        })();
        this.seconds = metres / Math.max(0.05, this.facts.speed);
        this.feet = new FeetOnGround(ch);
        this.start = [-1.5, 0, 0];
        // each palm pinned where it lands on the barrel (in the barrel's frame), the arm bending to it: the body
        // may sink a little for a foot (the hips ease down 12 mm at Rafi's push seam) without the hands sliding
        this.arrive = 0.3;
        this.pin = { L: null, R: null };
    }
    step(t) {
        const ch = this.ch, f = this.facts;
        const x = this.start[0] + f.speed * t;
        ch.root.setPosition(x, 0, this.start[2]);
        ch.root.setEulerAngles(0, 0, 0);   // the built people face +X: push along +X
        this.barrel.setPosition(x + this.dist, 0, this.start[2]);
        this.barrel.setEulerAngles(0, 0, 0);
        const ct = t % f.duration;
        ch.pose([{ clip: this.clip, time: ct }]);
        const w = {};
        for (const s of ['L', 'R']) {
            const plant = plantWeight(f.win[s].planted, f.win.fps, ct, true, 0.15, 0.12);
            w[s] = { plant, lock: 0, ball: plant, heelMin: f.win[s].heelMin, fix: f.win[s].fix };
        }
        const feet = this.feet.apply(this.ground, w, 1 / 60);
        // the palms onto the barrel's face: the hand turned to the face, moved onto it, the fingers laid on it
        const hands = {};
        for (const s of ['L', 'R']) {
            const hs = this.hands[s];
            this.orient(hs);
            if (this.pin[s]) hs.shift(M.sub(this.shape.toWorld(this.pin[s]), P(hs.socket)));
            hands[s] = hs.settle(this.shape, { palmGap: 0.0015, fingerGap: 0.0022, maxIn: 0.0008, maxShift: 0.04 });
            if (!this.pin[s] && t >= this.arrive - 1e-9) this.pin[s] = this.shape.toLocal(P(hs.socket));
        }
        return { feet, hands, w, ct };
    }
    /** Turns a hand so its palm faces the barrel's face where it presses (at most 40 degrees past the clip's). */
    orient(hs) {
        const sock = P(hs.socket);
        const e = 1e-4;
        const sd = (p) => this.shape.sdf(p, 0.2);
        const n = M.norm([sd(M.add(sock, [e, 0, 0])) - sd(M.add(sock, [-e, 0, 0])), sd(M.add(sock, [0, e, 0])) - sd(M.add(sock, [0, -e, 0])), sd(M.add(sock, [0, 0, e])) - sd(M.add(sock, [0, 0, -e]))]);
        if (!Number.isFinite(n[0])) return;
        const out = M.qRotate(R(hs.socket), [0, 0, 1]);   // straight out of the palm
        let q = M.qFromTo(out, M.scale(n, -1));
        const ang = 2 * Math.acos(Math.min(1, Math.abs(q[3]))) * M.DEG;
        if (ang > 40) q = M.qSlerp([0, 0, 0, 1], q, 40 / ang);
        const hq = R(hs.hand);
        const hp = P(hs.hand), sp = sock;
        // turn about the palm's centre, not the wrist, so the palm stays where it was
        const newHq = M.qMul(q, hq);
        const newHp = M.add(sp, M.qRotate(q, M.sub(hp, sp)));
        hs.shift(M.sub(newHp, hp));
        hs.hand.setRotation(new pc.Quat(newHq[0], newHq[1], newHq[2], newHq[3]));
    }
}

function elbowInfo(ch, s) {
    const a = P(ch.need(`${s}_Upperarm`)), b = P(ch.need(`${s}_Forearm`)), c = P(ch.need(`${s}_Hand`));
    const bend = 180 - M.angleBetween(M.sub(a, b), M.sub(c, b));
    const ac = M.sub(c, a);
    const t = M.dot(M.sub(b, a), ac) / Math.max(1e-9, M.dot(ac, ac));
    const off = M.sub(b, M.add(a, M.scale(ac, t)));
    const dir = M.len(off) > 0.005 ? M.norm(off) : null;
    const share = M.len(ac) / (M.dist(a, b) + M.dist(b, c));
    return { bend, dir, share };
}

export async function p4_push(ctx, { id = 'skywright', clip = 'push', metres = 3, shareFrom = null } = {}) {
    const ch = ctx.make(id, id + '-p4');
    ch.lean();
    const label = shareFrom ? `${id} with ${shareFrom}'s ${clip}` : null;
    if (shareFrom) {
        const { shareClip } = await import('./p6.js');
        clip = await shareClip(ctx, shareFrom, ch, clip);
    }
    const sc = new PushScene(ctx, ch, { clip, metres });
    const frames = Math.round(sc.seconds * 60);
    const height = /rafi/.test(ch.glb.name) ? 1.10 : 1.25;
    const all = null;
    const handSets = { L: sc.hands.L, R: sc.hands.R };
    const other = (() => {
        const hv = new Set([...handSets.L.handVerts, ...handSets.R.handVerts]);
        const out = [];
        for (let v = 0; v < ch.sd.count; v++) if (!hv.has(v)) out.push(v);
        return Int32Array.from(out);
    })();
    const soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    const m = { bootDeepest: Infinity, contactMiss: 0, worstIn: 0, worstPalm: 0, worstFinger: Object.fromEntries(FINGERS.map((f) => [f, 0])), otherWorst: 0, drift: { L: 0, R: 0 }, elbow: { min: 180, max: 0, up: 0, back: 0 }, share: 0, feetContactMiss: 0, feetSlide: 0, samples: [] };
    const land = { L: null, R: null };
    const arrive = Math.round(0.3 * 60);
    const stance = { L: null, R: null };
    for (let i = 0; i <= frames; i++) {
        const st = sc.step(i / 60);
        const pts = ch.skin(all);
        if (i >= arrive) {
            for (const s of ['L', 'R']) {
                const hs = handSets[s];
                const g = (list) => { let mn = Infinity; for (const v of list) mn = Math.min(mn, sc.shape.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]])); return mn; };
                const deepest = g(hs.handVerts), palm = g(hs.palmVerts);
                const fingers = Object.fromEntries(FINGERS.map((f) => [f, g(hs.fingerVerts[f])]));
                const miss = deepest < -0.001 || palm > 0.003 || FINGERS.some((f) => fingers[f] > 0.003);
                if (miss) { m.contactMiss++; if (m.samples.length < 30) m.samples.push({ i, s, inMm: M.round(-deepest * 1000, 2), palmMm: M.round(palm * 1000, 2), fingersMm: Object.fromEntries(FINGERS.map((f) => [f, M.round(fingers[f] * 1000, 2)])) }); }
                m.worstIn = Math.max(m.worstIn, -deepest * 1000);
                m.worstPalm = Math.max(m.worstPalm, palm * 1000);
                for (const f of FINGERS) m.worstFinger[f] = Math.max(m.worstFinger[f], fingers[f] * 1000);
                // the palm's centre held where it landed, in the barrel's frame
                const local = sc.shape.toLocal(P(hs.socket));
                if (!land[s]) land[s] = local;
                m.drift[s] = Math.max(m.drift[s], M.dist(local, land[s]) * 1000);
                const e = elbowInfo(ch, s);
                m.elbow.min = Math.min(m.elbow.min, e.bend); m.elbow.max = Math.max(m.elbow.max, e.bend);
                m.share = Math.max(m.share, e.share);
                if (e.dir) {
                    if (e.dir[1] > 0.05) m.elbow.up++;
                    // backward through the body: pointing behind and toward the middle
                    const fwd = M.qRotate(R(ch.root), [1, 0, 0]), outward = M.qRotate(R(ch.root), [0, 0, s === 'L' ? -1 : 1]);
                    if (M.dot(e.dir, fwd) < -0.5 && M.dot(e.dir, outward) < 0) m.elbow.back++;
                }
            }
            let ow = Infinity;
            for (const v of other) ow = Math.min(ow, sc.shape.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]], 0.02));
            m.otherWorst = Math.min(m.otherWorst, ow * 1000);
        }
        // the feet on the flat ground (P2's marks 1 and 3)
        for (const s of ['L', 'R']) {
            const pl = sc.facts.win[s].planted[Math.round(st.ct * 30)];
            let low = Infinity;
            for (const v of soles[s].boot) low = Math.min(low, pts[v * 3 + 1]);
            if (low < m.bootDeepest) m.bootDeepest = low;
            if (!pl) { stance[s] = null; continue; }
            if (low < -0.002 || low > 0.005) m.feetContactMiss++;
            if (!stance[s]) stance[s] = { path: 0, prev: null };
            const cs = contactSlide(sc.ground, soles[s].boot, pts, stance[s].prev);
            if (cs.step !== null) stance[s].path += cs.step;
            stance[s].prev = cs.now;
            m.feetSlide = Math.max(m.feetSlide, stance[s].path);
        }
    }
    ch.root.destroy();
    sc.barrel.destroy();
    const r2 = (x) => M.round(x, 2);
    const out = {
        id: label || id, clip, frames, seconds: r2(sc.seconds), speed: M.round(sc.facts.speed, 3), barrelAxisM: M.round(sc.dist, 4),
        palmPlane: { aheadM: M.round(sc.palms.x, 4), upM: M.round(sc.palms.y, 4), spreadMm: r2(sc.palms.spreadX * 1000) },
        handContactMissFrames: m.contactMiss, worstInsideMm: r2(m.worstIn), worstPalmGapMm: r2(m.worstPalm), worstFingerGapMm: Object.fromEntries(FINGERS.map((f) => [f, r2(m.worstFinger[f])])),
        otherSkinWorstMm: r2(m.otherWorst), palmDriftMm: { L: r2(m.drift.L), R: r2(m.drift.R) },
        elbowBendDeg: [r2(m.elbow.min), r2(m.elbow.max)], elbowUpFrames: m.elbow.up, elbowBackFrames: m.elbow.back, armShareWorst: M.round(m.share, 4),
        feetContactMissFrames: m.feetContactMiss, bootDeepestMm: r2(m.bootDeepest * 1000), feetSlideMm: r2(m.feetSlide * 1000), slideLimitMm: r2(height * 10), samples: m.samples
    };
    out.marks = {
        '4.1': m.contactMiss === 0,
        '4.2': m.otherWorst >= -2,
        '4.3': m.drift.L <= 10 && m.drift.R <= 10,
        '4.4': m.elbow.min >= 5 && m.elbow.max <= 150 && m.elbow.up === 0 && m.elbow.back === 0 && m.share <= 0.98,
        '4.5': m.feetContactMiss === 0 && m.bootDeepest >= -0.002 && m.feetSlide <= 0.01 * height
    };
    return out;
}
