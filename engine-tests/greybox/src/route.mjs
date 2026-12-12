// route.mjs: a bot that plays the grey box with the real controller, the way the child's keys would: it finds a
// route on the movement proof's nav grid (walk, step, slopes, climbing onto ledges, drops, and two links: the
// plank gap, jumped, and the trellis, climbed), then walks it step by step on the physics clock, doing each move
// the route needs at the place it's needed (run and jump at the gap's edge, press Action at a ledge or the
// trellis, walk down the bank and slide, walk into the barrel and push). Every move the
// controller makes is logged, so each spot's check can say which moves reached it.
import { NavGrid } from '../../movement/src/nav.mjs';
import { toWorld as tw2, toLocal as tl2, tiltOf } from '../../movement/src/math.mjs';
import { G } from '../../movement/src/ammo-world.mjs';
import { CHAR_MASK } from '../../movement/src/controller.mjs';
import { toWorld, toLocal, dirToWorld, headingOf, normH, sub, dot } from '../../movement/src/math.mjs';
import { WAY } from './layout.mjs';

export const ISLAND_BOUNDS = { minX: -129, maxX: 36, minZ: -106, maxZ: 74 };
export const WALK = 0.8, RUN = 3.5;

/** The plank gap's link (jumped both ways) and the trellis's (climbed both ways). */
export function linksOf(sim) {
    const tr = sim.trellis;
    const c = sim.ch.o.climb;
    const foot = toWorld(tr.pose, [0, 0, c.footBack]);
    const roof = toWorld(tr.pose, [0, tr.top, -c.roofBack]);
    const gz = (WAY.z0 + WAY.z1) / 2;
    return [
        { a: { x: WAY.board.gap[1] + 0.55, y: 0, z: gz }, b: { x: WAY.board.gap[0] - 0.55, y: 0, z: gz }, act: 'jump', back: 'jump', cost: 3 },
        { a: { x: foot[0], y: foot[1] - 0.03, z: foot[2] }, b: { x: roof[0], y: roof[1], z: roof[2] }, act: 'climb-up', back: 'climb-down', cost: 8 },
    ];
}

/**
 * The movement proof's nav grid, made a little stricter for a whole town: a cell counts only when there is ground
 * under the whole body (feet rays at 0.9 of its radius, not half: so a wall's 0.5 m top or a counter is never a
 * place to stand, as the controller itself refuses), and a lip lower than half a step under the feet (a door's
 * threshold) doesn't stop the body fitting (the controller steps over it).
 */
export class GreyNav extends NavGrid {
    sample(i, j, refY) {
        const band = Math.round(refY / 0.25);
        const key = `${i},${j},${band}`;
        let s = this.cache.get(key);
        if (s !== undefined) return s;
        this.reads++;
        const P = this.pose();
        const x = this.cx(i), z = this.cz(j);
        // look down from just above the highest ledge a child can climb onto, not 2 m up: under a low roof (the
        // ferry's cabin) a look from 2 m up starts above the roof and never sees the floor
        const top = band * 0.25 + this.mantle[1] + 0.12, bottom = band * 0.25 - this.drop - 0.2;
        const hit = this.w.ray(tw2(P, [x, top, z]), tw2(P, [x, bottom, z]), this.mask);
        s = null;
        if (hit.hit) {
            const lp = tl2(P, hit.point);
            const nl = tl2({ pos: [0, 0, 0], rot: P.rot }, hit.normal);
            const y = lp[1];
            const tilt = tiltOf(nl);
            let ok = tilt <= this.maxSlope + 0.5;
            if (ok) {
                // the body from a step's height up: anything lower under it (a riser, a lip, a kerb) the controller
                // steps over, so it doesn't stop the body fitting here
                const rest = this.radius * (1 / Math.cos(tilt * Math.PI / 180) - 1);
                const L = this.stepUp - 0.02;
                const c = tw2(P, [x, y + this.skin * 2 + rest + L + (this.height - L) / 2, z]);
                ok = this.w.depth(c, this.radius, this.height - L, this.mask) <= 0.0005;
            }
            if (ok) {
                const q = this.radius * 0.9;
                for (const [dx, dz] of [[q, 0], [-q, 0], [0, q], [0, -q]]) {
                    const g = this.w.ray(tw2(P, [x + dx, y + 0.35, z + dz]), tw2(P, [x + dx, y - 0.35, z + dz]), this.mask);
                    if (!g.hit) { ok = false; break; }
                }
            }
            const roughSlope = this.w.infoOf(hit.id)?.part === 'island.ground' ? tilt : 0;
            s = { y, ok, roughSlope };
        }
        this.cache.set(key, s);
        return s;
    }

    /** Is the move from one cell to another clear for the body? Lifted over the higher of the two floors (plus a
     * hair), the capsule is swept from one to the other: a step's face lets it pass, a wall doesn't. */
    clearMove(a, b, act) {
        const P = this.pose();
        const r = this.radius, h = this.height;
        const lift = 0.04;
        const yTop = Math.max(a.y, b.y) + lift;
        const from = tw2(P, [a.x, yTop + h / 2, a.z]), to = tw2(P, [b.x, yTop + h / 2, b.z]);
        if (act === 'mantle') {
            // A height difference across open terrain is not necessarily a climbable ledge.
            // Match the controller's front face and 15 cm landing probe before choosing it.
            const fromFace=tw2(P,[a.x,a.y+this.stepUp+0.03,a.z]);
            const toFace=tw2(P,[b.x,a.y+this.stepUp+0.03,b.z]);
            const face=this.w.ray(fromFace,toFace,this.mask);
            if (!face.hit || face.normal[1]>0.45) return false;
            const length=Math.hypot(face.normal[0],face.normal[2]);
            if (length<0.5) return false;
            const x=face.point[0]-0.15*face.normal[0]/length, z=face.point[2]-0.15*face.normal[2]/length;
            const ledge=this.w.ray([x,fromFace[1]+this.mantle[1],z],[x,fromFace[1]-0.05,z],this.mask);
            if (!ledge.hit || tiltOf(ledge.normal)>this.maxSlope+0.5) return false;
            // straight up beside the face, then over (the controller's own way up)
            const start = tw2(P, [a.x, a.y + this.skin + h / 2 + 0.02, a.z]);
            if (this.w.sweepCapsule(start, from, r * 0.9, h, this.mask).hit) return false;
        }
        if (act === 'drop') {
            // over the edge at the upper floor's height, then down
            const down = tw2(P, [b.x, b.y + this.skin + h / 2 + 0.02, b.z]);
            if (this.w.sweepCapsule(to, down, r * 0.9, h, this.mask).hit) return false;
        }
        return !this.w.sweepCapsule(from, to, r * 0.9, h, this.mask).hit;
    }

    /** Every move out of a cell n ({ i, j, y }): cb(i, j, y, act). The movement proof's own moves (walk, steps,
     * slopes, ledges to climb onto, drops, links), with the spans across a step's or ledge's face checked by a
     * sweep, so no span passes through a wall. The reach flood and the route finder share it. */
    neighbours(n, cb) {
        const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
        for (const [di, dj] of N8) {
            const i = n.i + di, j = n.j + dj;
            if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
            const s = this.sample(i, j, n.y);
            if (!s || !s.ok) continue;
            const diag = di !== 0 && dj !== 0;
            if (diag) { const a = this.sample(n.i + di, n.j, n.y), b = this.sample(n.i, n.j + dj, n.y); if (!a || !a.ok || !b || !b.ok) continue; }
            const act = this.edge(n.y, s.y, diag);
            if (!act || (diag && act !== 'walk')) continue;
            if (act === 'mantle' && !this.clearMove(
                { x: this.cx(n.i), z: this.cz(n.j), y: n.y }, { x: this.cx(i), z: this.cz(j), y: s.y }, act)) continue;
            cb(i, j, s.y, act);
        }
        for (const [di, dj] of N8.slice(0, 4)) {
            for (let kk = 2; kk <= 5; kk++) {
                const i = n.i + di * kk, j = n.j + dj * kk;
                if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) break;
                let clear = true;
                for (let m = 1; m < kk; m++) { const sm = this.sample(n.i + di * m, n.j + dj * m, n.y); if (sm && sm.ok && this.edge(n.y, sm.y, false) === 'walk') { clear = false; break; } }
                if (!clear) break;
                const s = this.sample(i, j, n.y);
                if (!s || !s.ok) continue;
                const act = this.edge(n.y, s.y, false);
                const a = { x: this.cx(n.i), y: n.y, z: this.cz(n.j) }, b = { x: this.cx(i), y: s.y, z: this.cz(j) };
                if (act === 'mantle' || act === 'drop') { if (this.clearMove(a, b, act)) cb(i, j, s.y, act); break; }
                if (act === 'walk' && Math.abs(s.y - n.y) > 0.05) { if (Math.abs(s.y - n.y) <= this.stepUp + 0.002 && this.clearMove(a, b, 'walk')) cb(i, j, s.y, 'walk'); break; }
                if (act === 'walk') break;
            }
        }
        for (const L of this.links) for (const [p, q, act] of [[L.a, L.b, L.act], [L.b, L.a, L.back]]) {
            const [pi, pj] = this.cellOf(p.x, p.z);
            if (pi === n.i && pj === n.j && Math.abs(n.y - p.y) < 0.3) { const [qi, qj] = this.cellOf(q.x, q.z); const sq = this.sample(qi, qj, q.y); if (sq && sq.ok) cb(qi, qj, sq.y, act); }
        }
    }

    /** The movement proof's A*, over neighbours(). */
    findPath(from, to, { maxOpen = 60000 } = {}) {
        const [si, sj] = this.cellOf(from.x, from.z);
        const s0 = this.sample(si, sj, from.y);
        if (!s0) return null;
        const key = (i, j, y) => `${i},${j},${Math.round(y / 0.05)}`;
        const startKey = key(si, sj, s0.y);
        const nodes = new Map();
        const open = new MinHeap();
        let [gi, gj] = this.cellOf(to.x, to.z);
        // A door marker can stand between grid centres beside a jamb. Route from a neighbouring
        // supported centre only when the final short movement to the actual marker is clear.
        if (!this.sample(gi, gj, to.y)?.ok) {
            const targetFloor = this.w.ray(tw2(this.pose(),[to.x,to.y+0.35,to.z]),tw2(this.pose(),[to.x,to.y-0.35,to.z]),this.mask);
            if (!targetFloor.hit) return null;
            const candidates=[];
            for (let di=-1;di<=1;di++) for (let dj=-1;dj<=1;dj++) {
                const i=gi+di, j=gj+dj, x=this.cx(i), z=this.cz(j), cell=this.sample(i,j,to.y);
                if (cell?.ok && this.clearMove({x,y:cell.y,z},to,'walk')) candidates.push({i,j,d:Math.hypot(x-to.x,z-to.z)});
            }
            candidates.sort((a,b)=>a.d-b.d);
            if (!candidates.length) return null;
            ({i:gi,j:gj}=candidates[0]);
        }
        const h = (i, j, y) => Math.hypot((i - gi) * this.cell, (j - gj) * this.cell) + Math.max(0, Math.abs(y - to.y) - 0.3) * 0.5;
        nodes.set(startKey, { i: si, j: sj, y: s0.y, g: 0, prev: null, act: 'walk', closed: false });
        open.push(startKey, h(si, sj, s0.y));
        let best = startKey, bestH = h(si, sj, s0.y), opened = 0;
        while (open.size && opened < maxOpen) {
            const k = open.pop();
            const n = nodes.get(k);
            if (n.closed) continue;
            n.closed = true;
            opened++;
            const hn = h(n.i, n.j, n.y);
            if (hn < bestH) { bestH = hn; best = k; }
            if (n.i === gi && n.j === gj && Math.abs(n.y - to.y) < 0.4) { best = k; break; }
            this.neighbours(n, (i, j, y, act) => {
                const dist = Math.hypot((i - n.i) * this.cell, (j - n.j) * this.cell);
                // Follow the paved switchback where the bare hillside is steep enough that
                // neighbouring rock facets can push the controller downhill between cell centres.
                const roughSlope = this.sample(i, j, n.y)?.roughSlope ?? 0;
                const slopeCost = Math.max(0, roughSlope - 18) / 5;
                // Prefer a walk around market furniture; required ledges still have their climb edge.
                const cost = dist * (1 + slopeCost) + (act === 'mantle' ? 12 : act === 'drop' ? 1.5 : act === 'jump' ? 3 : act === 'climb-up' || act === 'climb-down' ? 8 : 0);
                const k2 = key(i, j, y);
                const g = n.g + cost;
                const m = nodes.get(k2);
                if (m && (m.closed || m.g <= g)) return;
                nodes.set(k2, { i, j, y, g, prev: k, act, closed: false });
                open.push(k2, g + h(i, j, y));
            });
        }
        this.lastOpened = opened;
        const chain = [];
        for (let k = best; k; k = nodes.get(k).prev) chain.push(nodes.get(k));
        chain.reverse();
        const pts = chain.map((n) => ({ x: this.cx(n.i), y: n.y, z: this.cz(n.j), act: n.act }));
        const last = chain[chain.length - 1];
        if (last.i === gi && last.j === gj) {
            const g = this.groundAt(to.x, to.z, last.y);
            if (g !== null) pts[pts.length - 1] = { x: to.x, y: g, z: to.z, act: pts[pts.length - 1].act };
        }
        pts[0] = { x: from.x, y: from.y, z: from.z, act: 'start' };
        return { corners: this.pull(pts), reachedGoal: last.i === gi && last.j === gj && Math.abs(last.y - to.y) < 0.4, reached: best !== startKey };
    }
}
class MinHeap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(item, score) { const a = this.a; a.push([score, item]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
    pop() { const a = this.a; const top = a[0]; const last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top[1]; }
}

export function islandNav(sim, { cell = 0.25 } = {}) {
    return new GreyNav(sim.w, { bounds: ISLAND_BOUNDS, cell, mask: CHAR_MASK & ~G.FERRY, links: linksOf(sim) });
}
export function ferryNav(sim, { cell = 0.15 } = {}) {
    return new GreyNav(sim.w, { pose: () => sim.ferryFrame.pose, bounds: { minX: -7.2, maxX: 7.2, minZ: -2.6, maxZ: 2.6 }, cell, mask: G.FERRY | G.THIN });
}

/** The bot. */
export class Bot {
    constructor(sim, { nav = null } = {}) {
        this.sim = sim;
        this.nav = nav ?? islandNav(sim);
        this.events = [];
        this.maxDepth = 0;
        this.depthAt = null;
    }
    get ch() { return this.sim.ch; }
    /** One physics step with these controls; keeps the deepest the body went into anything. */
    step(input) {
        const ch = this.sim.step(input);
        if (!Number.isFinite(ch.depth)) throw new Error('Non-finite capsule penetration at ' + ch.pos.join(', '));
        if (ch.depth > this.maxDepth) { this.maxDepth = ch.depth; this.depthAt = { t: +this.sim.t.toFixed(3), pos: ch.pos.map((v) => +v.toFixed(3)), mode: ch.mode }; }
        return ch;
    }
    /** Moves the controller logged since `from` (its event list's index). */
    movesSince(from) {
        const kinds = new Set();
        for (const e of this.ch.events.slice(from)) {
            if (e.type === 'jump') kinds.add('jump');
            if (e.type === 'mantle') kinds.add('mantle');
            if (e.type === 'climb') kinds.add('climb');
            if (e.type === 'push') kinds.add('push');
            if (e.type === 'slide') kinds.add('slide');
            if (e.type === 'land' && e.kind) kinds.add('land');
        }
        return [...kinds];
    }

    /** Walks (or runs) straight toward a point (world, or the ferry's frame), sliding along what it meets. */
    walkTo(target, { frame = 'world', speed = WALK, tol = 0.22, maxT = 90, yTol = 0.6, keepGoing = false, pullUp = false } = {}) {
        const sim = this.sim;
        const t0 = sim.t;
        let best = Infinity, bestT = sim.t;
        // A long straight leg gets the time it needs: twice its length at this speed, plus 10 s, and never less than maxT.
        // (2026-12-08: with the town's L-shaped walls gone, the roost-to-mill route became one leg of about 100 m, and a
        // fixed 90 s failed it as "too long" though nothing was in the way.)
        {
            const tw0 = frame === 'ferry' ? toWorld(sim.ferryFrame.pose, target) : target;
            const d0 = Math.hypot(tw0[0] - this.ch.pos[0], tw0[2] - this.ch.pos[2]);
            maxT = Math.max(maxT, (d0 / Math.max(0.3, speed)) * 2 + 10);
        }
        for (;;) {
            const ch = this.ch;
            const tw = frame === 'ferry' ? toWorld(sim.ferryFrame.pose, target) : target;
            const d = [tw[0] - ch.pos[0], tw[2] - ch.pos[2]];
            const dist = Math.hypot(d[0], d[1]);
            if (!ch.task && dist <= tol && Math.abs(tw[1] - ch.pos[1]) <= yTol && ch.mode === 'ground') return { ok: true, t: sim.t - t0, d: dist };
            if (dist < best - 0.05) { best = dist; bestT = sim.t; }
            if (!ch.task && sim.t - bestT > 2.5) return { ok: false, why: 'stuck', t: sim.t - t0, d: dist, pos: ch.pos.slice(), mode: ch.mode };
            if (sim.t - t0 > maxT) return { ok: false, why: 'too long', t: sim.t - t0, d: dist, pos: ch.pos.slice() };
            const v = keepGoing ? speed : Math.min(speed, dist / sim.ch.o.radius * 0.6 + 0.3);
            const wish = dist > 1e-6 ? [(d[0] / dist) * v, (d[1] / dist) * v] : [0, 0];
            const action = pullUp && ch.availableAction() === 'mantle';
            this.step({ wish, action });
            if (action) pullUp = false;
        }
    }

    /** Runs at an edge and jumps it at the last moment, landing past it. */
    jumpTo(target, { speed = RUN, maxT = 6 } = {}) {
        const sim = this.sim;
        const t0 = sim.t;
        let jumped = false, airborne = false;
        for (;;) {
            const ch = this.ch;
            const d = [target[0] - ch.pos[0], target[2] - ch.pos[2]];
            const dist = Math.hypot(d[0], d[1]);
            const u = [d[0] / (dist || 1), d[1] / (dist || 1)];
            if (ch.mode === 'air') airborne = true;
            if (airborne && ch.mode === 'ground' && dist < 0.8) return { ok: jumped, t: sim.t - t0, d: dist, why: jumped ? null : 'never jumped' };
            if (sim.t - t0 > maxT) return { ok: false, why: 'too long', t: sim.t - t0, d: dist, pos: ch.pos.slice() };
            // the edge: no ground 0.3 m ahead of the body within a metre down
            let jump = false;
            if (!jumped && ch.mode === 'ground') {
                const ahead = [ch.pos[0] + u[0] * (ch.o.radius + 0.12), ch.pos[1] + 0.2, ch.pos[2] + u[1] * (ch.o.radius + 0.12)];
                const g = sim.w.ray(ahead, [ahead[0], ahead[1] - 1.2, ahead[2]], ch.mask);
                if (!g.hit) { jump = true; jumped = true; }
            }
            this.step({ wish: [u[0] * speed, u[1] * speed], jump });
        }
    }

    /** Press Action once at the trellis, then keep climbing to the other end. */
    climb(dir = 1, { maxT = 40 } = {}) {
        const sim = this.sim, tr = sim.trellis;
        const t0 = sim.t;
        const into = dir > 0 ? [-tr.face[0], -tr.face[2]] : [tr.face[0], tr.face[2]];
        let pressed = false, started = false;
        for (;;) {
            const ch = this.ch;
            if (ch.task?.kind === 'climb') started = true;
            if (started && !ch.task) return { ok: true, t: sim.t - t0, where: ch.events.filter((e) => e.type === 'climb-end').slice(-1)[0]?.where };
            if (sim.t - t0 > maxT) return { ok: false, why: started ? 'climb never ended' : 'never started', t: sim.t - t0, pos: ch.pos.slice() };
            const action = !pressed && ch.availableAction() === 'climb';
            this.step({ wish: started ? [0, 0] : [into[0] * WALK, into[1] * WALK], action, climb: started ? dir : 0 });
            pressed ||= action;
        }
    }

    /** Walks into the barrel and pushes it `metres` along `dir`. */
    push(dir, metres, { maxT = 20 } = {}) {
        const sim = this.sim;
        const t0 = sim.t;
        let started = false, moved = 0;
        for (;;) {
            const ch = this.ch;
            if (ch.task?.kind === 'push') { started = true; moved = ch.task.moved; }
            if (started && moved >= metres) {
                for (let i = 0; i < 3; i++) this.step({ wish: [0, 0], release: true });
                return { ok: true, t: sim.t - t0, moved };
            }
            if (sim.t - t0 > maxT) return { ok: false, why: started ? 'blocked' : 'never started', moved, t: sim.t - t0 };
            this.step({ wish: [dir[0] * WALK, dir[2] * WALK] });
        }
    }

    /** Stands still for a while (the ferry sails on). */
    wait(seconds) { const n = Math.round(seconds * 60); for (let i = 0; i < n; i++) this.step({ wish: [0, 0] }); }

    /** Finds a route on the island and plays it. Returns { ok, legs, moves, why }. */
    go(goal, { speed = WALK, replans = 1 } = {}) {
        const r = this.goOnce(goal, { speed });
        if (r.ok || replans <= 0 || !/stuck/.test(r.why ?? '')) return r;
        // snagged on the way (a corner cut too close): plan again from here, once
        const r2 = this.go(goal, { speed, replans: replans - 1 });
        return { ...r2, replanned: true, firstTry: r.why };
    }
    goOnce(goal, { speed = WALK } = {}) {
        const ch = this.ch;
        const from = { x: ch.pos[0], y: ch.pos[1], z: ch.pos[2] };
        const res = this.nav.findPath(from, { x: goal[0], y: goal[1], z: goal[2] }, { maxOpen: 400000 });
        if (!res || !res.reachedGoal) return { ok: false, why: 'no route', reached: res?.reached ?? false };
        const legs = [];
        const corners = res.corners;
        for (let i = 0; i < corners.length; i++) {
            const c = corners[i];
            const p = [c.x, c.y, c.z];
            let r;
            if (c.act === 'jump') r = this.jumpTo(p);
            else if (c.act === 'climb-up') r = this.climb(1);
            else if (c.act === 'climb-down') r = this.climb(-1);
            else if (c.act === 'drop') r = this.walkTo(p, { speed, tol: 0.35, yTol: 0.6 });
            else if (c.act === 'mantle') r = this.walkTo(p, { speed, tol: 0.35, yTol: 0.4, pullUp: true });
            else r = this.walkTo(p, { speed, tol: i === corners.length - 1 ? 0.22 : 0.3, yTol: 0.6 });
            legs.push({ act: c.act, to: p.map((v) => +v.toFixed(2)), ok: r.ok, t: +r.t.toFixed(2), why: r.why ?? null });
            if (!r.ok) return { ok: false, why: `${c.act} leg failed: ${r.why}`, legs, at: this.ch.pos.map((v) => +v.toFixed(2)) };
        }
        return { ok: true, legs };
    }

    /** Finds a route on the ferry's deck (its own frame) and plays it while the ferry sails. */
    goFerry(goal, { speed = WALK, nav } = {}) {
        const sim = this.sim;
        const here = sim.onBoard();
        const res = nav.findPath({ x: here[0], y: here[1], z: here[2] }, { x: goal[0], y: goal[1], z: goal[2] }, { maxOpen: 200000 });
        if (!res || !res.reachedGoal) return { ok: false, why: 'no route on deck' };
        const legs = [];
        for (let i = 0; i < res.corners.length; i++) {
            const c = res.corners[i];
            const r = this.walkTo([c.x, c.y, c.z], { frame: 'ferry', speed, tol: i === res.corners.length - 1 ? 0.2 : 0.3,
                yTol: 0.6, pullUp: c.act === 'mantle' });
            legs.push({ act: c.act, to: [c.x, c.y, c.z].map((v) => +v.toFixed(2)), ok: r.ok, why: r.why ?? null });
            if (!r.ok) return { ok: false, why: `${c.act} leg failed: ${r.why}`, legs };
        }
        return { ok: true, legs };
    }
}

/** The route's own check: is the child standing at the goal (on the right level)? */
export function standingAt(ch, goal, tol = 0.6) {
    return ch.mode === 'ground' && Math.hypot(ch.pos[0] - goal[0], ch.pos[2] - goal[2]) <= tol && Math.abs(ch.pos[1] - goal[1]) < 0.5;
}
