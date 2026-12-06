// The proof's parts, one function per mark group. Each returns plain numbers for the runner.
import * as M from './m.js';
import { p2_slopes } from './p2.js';
import { p3_climb } from './p3.js';
import { p4_push } from './p4.js';
import { p5_mantle } from './p5.js';
import { p6_shared } from './p6.js';
import { p1_gpu_pose, p1_gpu_done, p1_iou, p1_cost } from './p1b.js';
import { film } from './film.js';

export { p1_gpu_pose, p1_gpu_done, p1_iou, p1_cost, p2_slopes, p3_climb, p4_push, p5_mantle, p6_shared, film };

const BODY = (name) => !name.startsWith('hand_');

/** P1.1 and P1.2: the path drawn on, the bones bound, every clip's curves bound. */
export async function p1_load(ctx) {
    const out = { device: window.__proof.device, characters: {} };
    for (const id of ['skywright', 'rafi']) {
        const ch = ctx.make(id, id + '-load');
        const clips = [];
        for (const [name, track] of ch.tracks) {
            const paths = track.curves.reduce((s, c) => s + c.paths.length, 0);
            const before = ch.unbound.length;
            ch.clip(name);
            ch.pose([{ clip: name, time: 0 }]);
            clips.push({ name, paths, unbound: ch.unbound.length - before, duration: M.round(track.duration, 4) });
        }
        out.characters[id] = {
            bones: ch.skinInstance.bones.length,
            jointsInFile: ch.sd.jointNames.length,
            meshInstances: ch.meshInstances.length,
            vertices: ch.sd.count,
            triangles: ch.sd.index.length / 3,
            clips: clips.length,
            allCurvesBound: clips.every((c) => c.unbound === 0 && c.paths === 246),
            clipList: clips
        };
        ch.root.destroy();
    }
    return out;
}

/**
 * P1.3: on every 1/30 s frame of every clip, the engine's joint world positions and rotations against
 * the reference evaluator reading the file's own keys.
 */
export async function p1_faithful(ctx, { id, lean = false }) {
    const ch = ctx.make(id, id + '-faithful');
    const leanCounts = lean ? ch.lean() : null;
    ch.root.setPosition(0.37, 0, -0.21);
    ch.root.setEulerAngles(0, 23, 0);
    const ref = ctx.refs[id];
    const names = ch.sd.jointNames;
    const nodeIndex = names.map((n) => ref.graph.byName.get(n).index);
    const per = [];
    let worstPos = 0, worstRot = 0, frames = 0, where = null;
    for (const [name, track] of ch.tracks) {
        const n = Math.round(track.duration * 30);
        let clipPos = 0, clipRot = 0;
        for (let f = 0; f <= n; f++) {
            const t = Math.min(f / 30, track.duration);
            ch.pose([{ clip: name, time: t }]);
            const root = Float64Array.from(ch.armature.parent.getWorldTransform().data);
            const worlds = ref.worlds(name, t, root);
            for (let j = 0; j < names.length; j++) {
                const W = worlds[nodeIndex[j]];
                const node = ch.jointNodes[j];
                const p = node.getPosition();
                const q = node.getRotation();
                const dp = Math.hypot(p.x - W[12], p.y - W[13], p.z - W[14]) * 1000;
                const dr = M.qAngle([q.x, q.y, q.z, q.w], M.mat4Quat(W));
                if (dp > clipPos) clipPos = dp;
                if (dr > clipRot) clipRot = dr;
                if (dp > worstPos) { worstPos = dp; where = { clip: name, frame: f, joint: names[j], kind: 'position' }; }
                if (dr > worstRot) { worstRot = dr; }
            }
            frames++;
        }
        per.push({ clip: name, frames: n + 1, worstMm: M.round(clipPos, 5), worstDeg: M.round(clipRot, 5) });
    }
    ch.root.destroy();
    return { id, lean, leanCounts, frames, clips: per.length, worstMm: M.round(worstPos, 5), worstDeg: M.round(worstRot, 5), where, perClip: per,
        pass: worstPos <= 0.1 && worstRot <= 0.05 };
}

export { BODY };

/** Debug: the joints whose world position differs between the full and the lean track of a clip. */
export async function debug_lean(ctx, { id = 'skywright', clip = 'walk', frame = 10 }) {
    const a = ctx.make(id, 'full'), b = ctx.make(id, 'lean');
    b.lean();
    a.pose([{ clip, time: frame / 30 }]);
    b.pose([{ clip, time: frame / 30 }]);
    const diffs = [];
    for (const n of a.sd.jointNames) {
        const pa = a.pos(n), pb = b.pos(n);
        const d = M.dist(pa, pb) * 1000;
        if (d > 0.01) diffs.push([n, M.round(d, 3)]);
    }
    const hipA = a.need('Hip').getLocalPosition(), hipB = b.need('Hip').getLocalPosition();
    const rootA = a.need('BoneRoot').getLocalRotation(), rootB = b.need('BoneRoot').getLocalRotation();
    const restRoot = a.rest.get('BoneRoot').r;
    const out = { diffs: diffs.slice(0, 20), count: diffs.length, hipA: [hipA.x, hipA.y, hipA.z], hipB: [hipB.x, hipB.y, hipB.z], rootA: [rootA.x, rootA.y, rootA.z, rootA.w], rootB: [rootB.x, rootB.y, rootB.z, rootB.w], restRoot: [restRoot.x, restRoot.y, restRoot.z, restRoot.w] };
    // which curves were dropped for BoneRoot and Hip
    const full = a.tracks.get(clip), lean = b.leanTracks.get(clip);
    const names = (t) => t.curves.map((c) => c.paths.map((p) => p.entityPath[p.entityPath.length - 1] + '.' + p.propertyPath[0]).join(','));
    const fn = new Set(names(full)), ln = new Set(names(lean));
    out.droppedSample = [...fn].filter((x) => !ln.has(x) && /BoneRoot|Hip|Armature|L_Thigh/.test(x));
    a.root.destroy(); b.root.destroy();
    return out;
}

/** Debug: the sole data each file gives (how many bottom points, the rigid ones' spread and rest tilt). */
export async function debug_soles(ctx, { ids = ['skywright', 'rafi', 'sky_full', 'rafi_full'] } = {}) {
    const { Sole } = await import('./ik.js');
    const out = {};
    for (const id of ids) {
        await ctx.ensure(id).catch(() => {});
        const ch = ctx.make(id, id + '-soles');
        for (const s of ['L', 'R']) {
            const sole = new Sole(ch, s);
            const rigid = sole.bottom.filter((b) => !b.onToe && b.wf >= 0.9).map((b) => ch.bindPos(b.v));
            const xs = rigid.map((p) => p[0]), zs = rigid.map((p) => p[2]), ys = rigid.map((p) => p[1]);
            const all = sole.bottom.map((b) => ch.bindPos(b.v));
            out[`${id}.${s}`] = { boot: sole.boot.length, bottom: sole.bottom.length, onToe: sole.bottom.filter((b) => b.onToe).length, rigid: rigid.length,
                spreadX: M.round(Math.max(...xs) - Math.min(...xs), 3), spreadZ: M.round(Math.max(...zs) - Math.min(...zs), 3), spreadY: M.round(Math.max(...ys) - Math.min(...ys), 4),
                allX: [M.round(Math.min(...all.map((p) => p[0])), 3), M.round(Math.max(...all.map((p) => p[0])), 3)], restTiltDeg: M.round(sole.restTiltDeg, 2) };
        }
        ch.root.destroy();
    }
    return out;
}

/** Debug: frame by frame, one foot of one walk on flat ground. */
export async function debug_walk(ctx, { id = 'sky_full', side = 'L', frames = 150, slope = 0, dir = 'up', clip = 'walk' } = {}) {
    await ctx.ensure(id).catch(() => {});
    const { SlopeScene } = await import('./p2.js');
    const { Sole, P } = await import('./ik.js');
    const ch = ctx.make(id, id + '-dbg');
    ch.lean();
    const sc = new SlopeScene(ctx, ch, { slope, dir, clip });
    const sole = new Sole(ch, side);
    const rows = [];
    let prev = null;
    for (let i = 0; i < frames; i++) {
        const r = sc.step(i / 60);
        const pts = ch.skin(sole.boot);
        const contact = [];
        let low = Infinity;
        for (const v of sole.boot) { const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]; const d = sc.ground.sdf(p); low = Math.min(low, d); if (d <= 0.002) contact.push([v, p]); }
        let step = null;
        if (prev) { const ms = []; const pm = new Map(prev); for (const [v, p] of contact) { const q = pm.get(v); if (q) ms.push(Math.hypot(p[0] - q[0], p[2] - q[2])); } if (ms.length) { ms.sort((a, b) => a - b); step = ms[Math.floor(ms.length / 2)]; } }
        prev = contact;
        const lk = sc.feet.lock[side];
        const ank = P(ch.need(`${side}_Foot`));
        rows.push([i, r.planted[side] ? 1 : 0, M.round(r.w[side].plant, 2), M.round(r.w[side].lock, 2), M.round(r.w[side].ball, 2), lk ? (lk.mode || lk.idx) : '-', contact.length, step === null ? null : M.round(step * 1000, 2), M.round(low * 1000, 2), M.round(ank[0], 4), M.round(P(ch.root)[0], 4)]);
    }
    ch.root.destroy();
    return { cols: ['frame', 'planted', 'plant', 'lock', 'ball', 'mode', 'contacts', 'stepMm', 'lowMm', 'ankleX', 'rootX'], speed: sc.facts.speed, rows };
}

/** Debug: at the first held frame of each segment's hand contacts, the palm socket's distance to its listed bar. */
export async function debug_climb_place(ctx, { id = 'skywright' } = {}) {
    const { ClimbScene } = await import('./p3.js');
    const ch = ctx.make(id, id + '-cp');
    const sc = new ClimbScene(ctx, ch);
    const out = [];
    let acc = 0;
    for (const seg of sc.segs) {
        for (const hand of ['L_hand', 'R_hand']) {
            const c = (seg.contacts[hand] || []).find((x) => x.kind === 'rung' || x.kind === 'rail');
            if (!c) continue;
            const f = c.held[0];
            sc.step(acc + f / 30);
            const p = ch.pos(hand[0] + '_PalmSocket');
            const bar = c.kind === 'rung' ? sc.shapes.rungs[c.rung + seg.rungShift - 1] : sc.shapes.rails[c.rung === 'L' ? 0 : 1];
            out.push({ clip: seg.clip, offset: M.round(seg.offset, 4), hand, kind: c.kind, rung: c.rung, shift: seg.rungShift, f, palmToBarAxisMm: M.round((bar.sdf(p) + bar.r) * 1000, 1), palm: p.map((x) => M.round(x, 3)) });
        }
        acc += seg.duration;
    }
    ch.root.destroy();
    return { out };
}

/** Debug: the climb's worst clearance per part and clip, with the bone each worst point rides, and the worst grips. */
export async function debug_climb(ctx, { id = 'skywright' } = {}) {
    const { ClimbScene, TRELLIS } = await import('./p3.js');
    const ch = ctx.make(id, id + '-dc');
    ch.lean();
    const sc = new ClimbScene(ctx, ch);
    const sh = sc.shapes;
    const worst = {};
    const owner = (v) => { let b = 0, w = 0; for (let i = 0; i < 4; i++) if (ch.sd.weights[v * 4 + i] > w) { w = ch.sd.weights[v * 4 + i]; b = ch.sd.joints[v * 4 + i]; } return ch.sd.jointNames[b]; };
    const frames = Math.round(sc.total * 60);
    for (let i = 0; i <= frames; i++) {
        const st = sc.step(Math.min(i / 60, sc.total - 1e-6));
        const pts = ch.skin();
        for (let v = 0; v < ch.sd.count; v++) {
            const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]];
            const parts = [];
            if (p[1] > TRELLIS.roofTop - TRELLIS.slab - 0.05 && p[2] < TRELLIS.copingZ + 0.05) parts.push(['roof', sh.roof.sdf(p)]);
            if (p[2] < TRELLIS.wallZ + 0.05) parts.push(['wall', sh.wall.sdf(p)]);
            if (Math.abs(p[2]) < 0.06) {
                for (const b of [...sh.rungs, ...sh.rails]) { const d = b.sdf(p); if (d < -0.002) parts.push([b.name, d]); }
            }
            for (const [name, d] of parts) {
                const key = `${st.seg.clip}:${name}:${owner(v)}`;
                if (!worst[key] || d < worst[key].d) worst[key] = { d, frame: i, f: M.round(st.f, 1), v, bone: owner(v), p: p.map((x) => M.round(x, 3)) };
            }
        }
    }
    ch.root.destroy();
    return { worst: Object.fromEntries(Object.entries(worst).filter(([, w]) => w.d < 0.002).map(([k, w]) => [k, { ...w, d: M.round(w.d * 1000, 2) }])) };
}

export async function debug_grab(ctx, { id = 'skywright' } = {}) {
    const { ClimbScene } = await import('./p3.js');
    const ch = ctx.make(id, id + '-dg');
    ch.lean();
    const sc = new ClimbScene(ctx, ch);
    const out = sc.segs.map((s) => ({ clip: s.clip, L: s.grab.L.filter(Boolean).length, R: s.grab.R.filter(Boolean).length, firstL: s.grab.L.indexOf(true), firstR: s.grab.R.indexOf(true) }));
    ch.root.destroy();
    return { out };
}

export async function debug_grab2(ctx, { id = 'skywright' } = {}) {
    const p3 = await import('./p3.js');
    const { HandSettle } = await import('./ik.js');
    const ch = ctx.make(id, id + '-dg2');
    ch.lean();
    const segs = p3.climbChain(ch);
    const shapes = p3.trellisShapes();
    const hs = new HandSettle(ch, 'L');
    const seg = segs[0];
    ch.root.setPosition(0, seg.offset, 0); ch.root.setEulerAngles(0, 90, 0);
    const out = [];
    for (const fr of [20, 23, 25, 27, 30, 35, 40, 45]) {
        ch.pose([{ clip: seg.clip, time: fr / 30 }]);
        const bar = shapes.rungs[4];
        const m = hs.measure(bar);
        out.push({ fr, palm: M.round(m.palm * 1000, 2), deepest: M.round(m.deepest * 1000, 2), fingers: Object.fromEntries(Object.entries(m.fingers).map(([k, v]) => [k, M.round(v * 1000, 2)])), contacts: JSON.stringify(seg.contacts.L_hand) });
    }
    ch.root.destroy();
    return { out, palmVerts: hs.palmVerts.length, handVerts: hs.handVerts.length };
}

export async function debug_settle(ctx, { id = 'skywright', seg = 0, f = 27, side = 'L' } = {}) {
    const p3 = await import('./p3.js');
    const { HandSettle } = await import('./ik.js');
    const ch = ctx.make(id, id + '-ds');
    ch.lean();
    const sc = new p3.ClimbScene(ctx, ch, { engine: false });
    const s0 = sc.segs[seg];
    ch.root.setPosition(0, s0.offset, 0); ch.root.setEulerAngles(0, 90, 0);
    ch.pose([{ clip: s0.clip, time: f / 30 }]);
    const hs = new HandSettle(ch, side);
    const bar = sc.shapes.rungs[4];
    const log = [];
    const mm = (x) => M.round(x * 1000, 2);
    let m = hs.measure(bar);
    log.push(['start', mm(m.palm), mm(m.body), mm(m.deepest)]);
    for (let it = 0; it < 4; it++) {
        const want = Math.min(m.palm - 0.0024, m.body + 0.0009);
        const near = hs.gaps(bar, hs.palmVerts).at;
        const e = 1e-4;
        const n = M.norm([bar.sdf(M.add(near, [e, 0, 0])) - bar.sdf(M.add(near, [-e, 0, 0])), bar.sdf(M.add(near, [0, e, 0])) - bar.sdf(M.add(near, [0, -e, 0])), bar.sdf(M.add(near, [0, 0, e])) - bar.sdf(M.add(near, [0, 0, -e]))]);
        const before = ch.pos(`${side}_Hand`);
        hs.shift(M.scale(n, -want));
        const after = ch.pos(`${side}_Hand`);
        m = hs.measure(bar);
        log.push([`it${it}`, 'want', mm(want), 'moved', mm(M.dist(before, after)), 'palm', mm(m.palm), 'body', mm(m.body), 'deep', mm(m.deepest), 'n', n.map((x) => M.round(x, 2))]);
    }
    ch.root.destroy();
    return { log };
}

export async function debug_scene_frame(ctx, { id = 'skywright', f = 27, side = 'L', rung = 5 } = {}) {
    const p3 = await import('./p3.js');
    const { HandSettle } = await import('./ik.js');
    const out = {};
    for (const engine of [false, true]) {
        const ch = ctx.make(id, id + '-dsf' + engine);
        ch.lean();
        const sc = new p3.ClimbScene(ctx, ch, { engine });
        const hs = new HandSettle(ch, side);
        const bar = sc.shapes.rungs[rung - 1];
        const mm = (x) => M.round(x * 1000, 2);
        const rows = [];
        for (let k = 0; k < f - 1; k++) sc.step(k / 30);   // the frames before, in order, as the proof steps them
        for (const ff of [f - 1, f, f + 1]) {
            const st = sc.step(ff / 30);
            const m = hs.measure(bar);
            rows.push({ f: ff, palm: mm(m.palm), body: mm(m.body), deep: mm(m.deepest), settled: st.settled[side] ? { palm: mm(st.settled[side].palm), body: mm(st.settled[side].body) } : null });
        }
        out[engine ? 'engine' : 'clip'] = rows;
        ch.root.destroy();
    }
    return out;
}

/** Debug: one frame of the barrel push, a finger's gap per segment and what extra curl does to it. */
export async function debug_push(ctx, { id = 'skywright', i = 100, side = 'L', finger = 'Mid' } = {}) {
    const { PushScene } = await import('./p4.js');
    const { P } = await import('./ik.js');
    const ch = ctx.make(id, id + '-dp');
    ch.lean();
    const sc = new PushScene(ctx, ch, {});
    let st;
    for (let k = 0; k <= i; k++) st = sc.step(k / 60);
    const hs = sc.hands[side];
    const mm = (x) => M.round(x * 1000, 2);
    const seg = (k) => ch.verticesOn([`${side}_${finger}${k}`], 0.5);
    const gapsBySeg = () => [1, 2, 3].map((k) => { const l = seg(k); return l.length ? mm(hs.gaps(sc.shape, l).min) : null; });
    const out = { settled: { curled: st.hands[side].curled, palm: mm(st.hands[side].palm), fingers: Object.fromEntries(Object.entries(st.hands[side].fingers).map(([k, v]) => [k, mm(v)])) } };
    out.segGaps = gapsBySeg();
    out.tip = P(ch.need(`${side}_${finger}3`)).map((x) => M.round(x, 4));
    out.palmSocket = P(hs.socket).map((x) => M.round(x, 4));
    out.barrel = P(sc.barrel).map((x) => M.round(x, 4));
    const tries = [];
    for (let d = 0; d < 60; d += 5) {
        if (d) hs.bend(finger, 5);
        tries.push({ extraDeg: d, segs: gapsBySeg(), min: mm(hs.gaps(sc.shape, hs.fingerVerts[finger]).min) });
    }
    hs.bend(finger, -55);
    for (let d = 5; d <= 30; d += 5) { hs.bend(finger, -5); tries.push({ extraDeg: -d, segs: gapsBySeg(), min: mm(hs.gaps(sc.shape, hs.fingerVerts[finger]).min) }); }
    out.tries = tries;
    ch.root.destroy(); sc.barrel.destroy();
    return out;
}

/** Debug: the palm sockets' place in the barrel's frame over a push, before and after the hands are settled. */
export async function debug_push_drift(ctx, { id = 'rafi', shareFrom = 'skywright', every = 6, frames = 400 } = {}) {
    const { PushScene } = await import('./p4.js');
    const { P } = await import('./ik.js');
    const ch = ctx.make(id, id + '-dd');
    ch.lean();
    let clip = 'push';
    if (shareFrom) { const { shareClip } = await import('./p6.js'); clip = await shareClip(ctx, shareFrom, ch, 'push'); }
    const sc = new PushScene(ctx, ch, { clip });
    const rows = [];
    for (let i = 0; i <= Math.min(frames, Math.round(sc.seconds * 60)); i++) {
        const st = sc.step(i / 60);
        if (i % every) continue;
        const loc = (s) => sc.shape.toLocal(P(sc.hands[s].socket)).map((x) => M.round(x * 1000, 1));
        rows.push([i, M.round(st.ct, 3), ...loc('L'), ...loc('R'), M.round(P(ch.root)[0] * 1000, 1), M.round(P(sc.barrel)[0] * 1000, 1)]);
    }
    ch.root.destroy(); sc.barrel.destroy();
    return { cols: ['i', 'clipT', 'Lx', 'Ly', 'Lz', 'Rx', 'Ry', 'Rz', 'rootX', 'barrelX'], speed: sc.facts.speed, duration: sc.facts.duration, rows };
}

/** Debug: the mantle as authored, frame by frame at 30 a second, root at the origin. */
export async function debug_mantle(ctx, { id = 'skywright', shareFrom = null, every = 1, fps = 30, from = 0, to = 1e9 } = {}) {
    const { Sole, P, R } = await import('./ik.js');
    const ch = ctx.make(id, id + '-dm');
    ch.lean();
    let clip = 'mantle', k = 1;
    if (shareFrom) { const { shareClip } = await import('./p6.js'); clip = await shareClip(ctx, shareFrom, ch, 'mantle'); k = ch.shareRatio; }
    const top = 1.335 * k, lip = 0.45 * k;
    const soles = { L: new Sole(ch, 'L'), R: new Sole(ch, 'R') };
    const palmJ = { L: ch.verticesOn(['L_Hand'], 0.5), R: ch.verticesOn(['R_Hand'], 0.5) };
    const n = Math.round(ch.tracks.get(clip).duration * fps);
    const rows = [];
    let prev = null;
    for (let f = Math.max(0, from); f <= Math.min(n, to); f++) {
        ch.pose([{ clip, time: Math.min(f / fps, ch.tracks.get(clip).duration) }]);
        const pts = ch.skin(null);
        const row = { f };
        const hip = P(ch.need('Hip'));
        row.hip = hip.map((x) => M.round(x, 3));
        const br = R(ch.need('BoneRoot'));
        row.rootTurn = M.round(2 * Math.acos(Math.min(1, Math.abs(br[3]))) * M.DEG, 1);
        for (const s of ['L', 'R']) {
            let low = Infinity, cx = 0, cz = 0, c = 0;
            for (const v of soles[s].boot) { if (pts[v * 3 + 1] < low) low = pts[v * 3 + 1]; }
            for (const b of soles[s].bottom) { if (b.onToe) continue; cx += pts[b.v * 3]; cz += pts[b.v * 3 + 2]; c++; }
            cx /= c; cz /= c;
            const sup = cx > lip + 0.005 && low > top - 0.12 ? top : 0;
            row[s + 'foot'] = [M.round((low - sup) * 1000, 1), sup ? 'T' : 'G', M.round(cx, 3)];
            const sock = P(ch.need(`${s}_PalmSocket`));
            let hlow = Infinity;
            for (const v of palmJ[s]) { const x = pts[v * 3], y = pts[v * 3 + 1]; if (x > lip) hlow = Math.min(hlow, y - top); }
            row[s + 'hand'] = [M.round(sock[0], 3), M.round((sock[1] - top) * 1000, 1), hlow === Infinity ? null : M.round(hlow * 1000, 1)];
        }
        // deepest skin into the ledge block
        let deep = 0, at = null;
        for (let v = 0; v < ch.sd.count; v++) {
            const x = pts[v * 3], y = pts[v * 3 + 1];
            if (x > lip && y < top) { const d = Math.min(x - lip, top - y); if (d > deep) { deep = d; at = v; } }
        }
        row.ledgeIn = M.round(deep * 1000, 1);
        if (at !== null) { let b = 0, w = 0; for (let i = 0; i < 4; i++) if (ch.sd.weights[at * 4 + i] > w) { w = ch.sd.weights[at * 4 + i]; b = ch.sd.joints[at * 4 + i]; } row.ledgeInBone = ch.sd.jointNames[b]; }
        if (f % every === 0) rows.push(row);
    }
    ch.root.destroy();
    return { top, lip, k, frames: n + 1, rows };
}

/** Debug: the mantle scene frame by frame: the hips' drop, each foot's weights, the deepest skin in the ledge. */
export async function debug_mantle_run(ctx, { id = 'skywright', shareFrom = null, from = 120, to = 140, hands = false } = {}) {
    const { MantleScene, mantleContacts, LEDGE } = await import('./p5.js');
    const { P } = await import('./ik.js');
    const ch = ctx.make(id, id + '-dmr');
    ch.lean();
    let clip = 'mantle', k = 1, handsFrom = null;
    if (shareFrom) {
        const { shareClip } = await import('./p6.js');
        clip = await shareClip(ctx, shareFrom, ch, 'mantle');
        k = ch.shareRatio;
        const src = ctx.make(shareFrom, `${shareFrom}-dmrsrc`); src.lean(); src.root.enabled = false;
        handsFrom = mantleContacts(src, 'mantle', LEDGE.top, LEDGE.lip, 60); src.root.destroy();
    }
    const sc = new MantleScene(ctx, ch, { clip, k, handsFrom });
    const rows = [];
    const owner = (v) => { let b = 0, w = 0; for (let i = 0; i < 4; i++) if (ch.sd.weights[v * 4 + i] > w) { w = ch.sd.weights[v * 4 + i]; b = ch.sd.joints[v * 4 + i]; } return ch.sd.jointNames[b]; };
    for (let i = 0; i <= to; i++) {
        const t = i / 60;
        const st = sc.pose(t);
        const hipBefore = P(ch.need('Hip'));
        const pl = sc.place(t, st);
        if (i < from) continue;
        const pts = ch.skin(null);
        let deep = 0, at = -1;
        for (let v = 0; v < ch.sd.count; v++) { const d = sc.box.sdf([pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]); if (d < deep) { deep = d; at = v; } }
        const hip = P(ch.need('Hip'));
        const row = { i, phase: st.phase, drop: M.round(sc.feet.drop * 1000, 2), hipMoveMm: M.round(M.dist(hip, hipBefore) * 1000, 2), legs: pl.feet && pl.feet.legs ? Object.fromEntries(Object.entries(pl.feet.legs).map(([k, v]) => [k, M.round(v.used, 4)])) : null, inMm: M.round(deep * 1000, 2), bone: at >= 0 ? owner(at) : null, atW: at >= 0 ? [0, 1, 2, 3].map((q) => [ch.sd.jointNames[ch.sd.joints[at * 4 + q]], M.round(ch.sd.weights[at * 4 + q], 2)]).filter((x) => x[1] > 0) : null };
        if (hands) for (const s of ['L', 'R']) {
            const h = pl.hands[s];
            if (!h) continue;
            const hs = sc.hands[s];
            const a = P(hs.upper), b = P(hs.fore), c = P(hs.hand);
            row[s] = { w: M.round(h.weight, 2), curled: h.curled, fingers: Object.fromEntries(Object.entries(h.fingers).map(([k, v]) => [k, M.round(v * 1000, 2)])), fit: h.fit, deep: M.round(h.deepest * 1000, 2), body: M.round(h.body * 1000, 2), palm: M.round(h.palm * 1000, 2), share: M.round(M.dist(a, c) / (M.dist(a, b) + M.dist(b, c)), 4) };
        }
        rows.push(row);
    }
    ch.root.destroy();
    return { rows };
}

/** Debug: one stretch of a climb segment, key by key and half-frame by half-frame: each hand's depth in the bars. */
export async function debug_climb_between(ctx, { id = 'skywright', clip = 'climb_on_top', from = 124, to = 129, side = 'R' } = {}) {
    const p3 = await import('./p3.js');
    const { P } = await import('./ik.js');
    const ch = ctx.make(id, id + '-dcb');
    ch.lean();
    const sc = new p3.ClimbScene(ctx, ch, {});
    const index = sc.segs.findIndex((x) => x.clip === clip);
    let acc = 0;
    for (let k = 0; k < index; k++) acc += sc.segs[k].duration;
    const seg = sc.segs[index];
    const bars = [...sc.shapes.rungs, ...sc.shapes.rails];
    const hs = sc.hands[side];
    const depth = () => {
        const pts = ch.skin(hs.handVerts);
        let d = Infinity, bn = null, vb = null;
        for (const v of hs.handVerts) { const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]; for (const b of bars) { const x = b.sdf(p); if (x < d) { d = x; bn = b.name; vb = v; } } }
        return { mm: M.round(d * 1000, 2), bar: bn };
    };
    const rows = [];
    for (let f2 = from * 2; f2 <= to * 2; f2++) {
        const f = f2 / 2;
        const t = acc + f / 30;
        const st = sc.step(t);
        const grab = seg.grab[side][Math.round(f)] ? 1 : 0;
        const held = seg.contacts[`${side}_hand`].filter((c) => f >= c.held[0] && f <= c.held[1]).map((c) => `${c.kind}${c.rung}`);
        const foot = (fs) => { const sole = sc.soles[fs]; const pts = ch.skin(sole.boot); let d = Infinity, bn = null; for (const v of sole.boot) { const p = [pts[v * 3], pts[v * 3 + 1], pts[v * 3 + 2]]; for (const b of bars) { const x = b.sdf(p); if (x < d) { d = x; bn = b.name; } } } return [M.round(d * 1000, 2), bn]; };
        rows.push({ f, grabFlag: grab, held: held.join(','), socket: P(hs.socket).map((x) => M.round(x, 3)), ...depth(), w: JSON.stringify(st.feetW && st.feetW[side] ? { plant: st.feetW[side].plant, skip: st.feetW[side].skip } : null), footIn: foot(side), footContacts: JSON.stringify((seg.contacts[`${side}_foot`] || []).filter((c) => f >= c.frames[0] - 3 && f <= c.frames[1] + 3)) });
    }
    ch.root.destroy();
    return { index, contacts: seg.contacts[`${side}_hand`], rows };
}
