// nav.mjs: click or tap to walk. A 2.5D grid over the world (or over a ride frame, in its own coordinates),
// sampled lazily from the physics world: each cell's ground height under a reference height, whether the
// child's capsule fits standing there, and edges between cells by what the controller can do: walk (steps up to
// 0.3 m and slopes up to 35 degrees), climb onto a ledge (0.5 to 1.335 m up), drop (down to 4 m), and the
// trellis (an explicit link). A* over it, then the straight stretches pulled tight.
//
// Why not the library's rh-walk-grid: it is 2D (one walkable flag per spot), so it can't tell a step from a wall
// or a roof from the ground under it, and has no ledges or links. Its walker (rh-walker) steers the result.
import { toWorld, toLocal, IDENTITY, tiltOf, DEG } from './math.mjs';

const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    push(item, score) {
        const a = this.a; a.push([score, item]);
        let i = a.length - 1;
        while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
    }
    pop() {
        const a = this.a; const top = a[0]; const last = a.pop();
        if (a.length) {
            a[0] = last; let i = 0;
            for (;;) {
                const l = 2 * i + 1, r = l + 1; let m = i;
                if (l < a.length && a[l][0] < a[m][0]) m = l;
                if (r < a.length && a[r][0] < a[m][0]) m = r;
                if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m;
            }
        }
        return top[1];
    }
}

export class NavGrid {
    /**
     * world: an AmmoWorld; pose(): the frame's current pose (identity for the ground); bounds in frame coords;
     * links: [{ a: {x,y,z}, b: {x,y,z}, act: 'climb-up', back: 'climb-down', cost }].
     */
    constructor(world, { pose = () => IDENTITY, bounds, cell = 0.2, radius = 0.28, height = 1.25, stepUp = 0.3, maxSlope = 35, mantle = [0.5, 1.335], drop = 4.0, mask, links = [], skin = 0.004 }) {
        Object.assign(this, { w: world, pose, bounds, cell, radius, height, stepUp, maxSlope, mantle, drop, mask, links, skin });
        this.nx = Math.ceil((bounds.maxX - bounds.minX) / cell);
        this.nz = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
        this.cache = new Map();
        this.reads = 0;
    }
    cx(i) { return this.bounds.minX + (i + 0.5) * this.cell; }
    cz(j) { return this.bounds.minZ + (j + 0.5) * this.cell; }
    cellOf(x, z) { return [Math.floor((x - this.bounds.minX) / this.cell), Math.floor((z - this.bounds.minZ) / this.cell)]; }

    /** The ground at frame point (x, z) found under refY: { y, ok } or null. Cached by cell and height band. */
    sample(i, j, refY) {
        const band = Math.round(refY / 0.25);
        const key = `${i},${j},${band}`;
        let s = this.cache.get(key);
        if (s !== undefined) return s;
        this.reads++;
        const P = this.pose();
        const x = this.cx(i), z = this.cz(j);
        const top = band * 0.25 + 2.0, bottom = band * 0.25 - this.drop - 0.2;
        const hit = this.w.ray(toWorld(P, [x, top, z]), toWorld(P, [x, bottom, z]), this.mask);
        s = null;
        if (hit.hit) {
            const lp = toLocal(P, hit.point);
            const nl = toLocal({ pos: [0, 0, 0], rot: P.rot }, hit.normal);
            const y = lp[1];
            const tilt = tiltOf(nl);
            let ok = tilt <= this.maxSlope + 0.5;
            if (ok) {
                // does the child fit standing here? (a contact test of its capsule resting on the ground: on a
                // slope its round foot touches higher up the slope, so it stands a little higher)
                const rest = this.radius * (1 / Math.cos(tilt * DEG) - 1);
                const c = toWorld(P, [x, y + this.skin * 2 + rest + this.height / 2, z]);
                ok = this.w.depth(c, this.radius, this.height, this.mask) <= 0.0005;
            }
            if (ok) {
                // and is there ground to stand on all round its feet, not a rail's thin top?
                const q = this.radius * 0.5;
                for (const [dx, dz] of [[q, 0], [-q, 0], [0, q], [0, -q]]) {
                    const g = this.w.ray(toWorld(P, [x + dx, y + 0.35, z + dz]), toWorld(P, [x + dx, y - 0.35, z + dz]), this.mask);
                    if (!g.hit) { ok = false; break; }
                }
            }
            s = { y, ok };
        }
        this.cache.set(key, s);
        return s;
    }

    /** Can a body stand at the frame point p (on the ground under p.y + 0.5)? Returns the ground height or null. */
    groundAt(x, z, refY) {
        const [i, j] = this.cellOf(x, z);
        if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return null;
        const s = this.sample(i, j, refY);
        return s && s.ok ? s.y : null;
    }

    edge(ya, yb, diag) {
        const slope = this.cell * (diag ? Math.SQRT2 : 1) * Math.tan(this.maxSlope * DEG);
        const d = yb - ya;
        if (Math.abs(d) <= this.stepUp + slope + 0.01) return 'walk';
        if (d >= this.mantle[0] - 0.01 && d <= this.mantle[1] + 0.01) return 'mantle';
        if (-d > this.stepUp && -d <= this.drop) return 'drop';
        return null;
    }

    /** A path from one frame point to another: corners [{x, y, z, act}], act being how to reach that corner.
     * Ends at the reachable spot nearest the goal when the goal can't be reached. */
    findPath(from, to, { maxOpen = 60000 } = {}) {
        const [si, sj] = this.cellOf(from.x, from.z);
        const s0 = this.sample(si, sj, from.y);
        if (!s0) return null;
        const startKey = `${si},${sj},${Math.round(s0.y / 0.05)}`;
        const nodes = new Map();
        const open = new Heap();
        const [gi, gj] = this.cellOf(to.x, to.z);
        const h = (i, j, y) => Math.hypot((i - gi) * this.cell, (j - gj) * this.cell) + Math.max(0, Math.abs(y - to.y) - 0.3) * 0.5;
        nodes.set(startKey, { i: si, j: sj, y: s0.y, g: 0, prev: null, act: 'walk', closed: false });
        open.push(startKey, h(si, sj, s0.y));
        let best = startKey, bestH = h(si, sj, s0.y);
        let opened = 0;
        while (open.size && opened < maxOpen) {
            const k = open.pop();
            const n = nodes.get(k);
            if (n.closed) continue;
            n.closed = true;
            opened++;
            const hn = h(n.i, n.j, n.y);
            if (hn < bestH) { bestH = hn; best = k; }
            if (n.i === gi && n.j === gj && Math.abs(n.y - to.y) < 0.4) { best = k; break; }
            const relax = (i, j, y, cost, act) => {
                const key = `${i},${j},${Math.round(y / 0.05)}`;
                const g = n.g + cost;
                const m = nodes.get(key);
                if (m && (m.closed || m.g <= g)) return;
                nodes.set(key, { i, j, y, g, prev: k, act, closed: false });
                open.push(key, g + h(i, j, y));
            };
            for (const [di, dj] of N8) {
                const i = n.i + di, j = n.j + dj;
                if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
                const s = this.sample(i, j, n.y);
                if (!s || !s.ok) continue;
                const diag = di !== 0 && dj !== 0;
                if (diag) {
                    // no cutting a corner
                    const a = this.sample(n.i + di, n.j, n.y), b = this.sample(n.i, n.j + dj, n.y);
                    if (!a || !a.ok || !b || !b.ok) continue;
                }
                const act = this.edge(n.y, s.y, diag);
                if (!act) continue;
                // ledges and drops are met square on, so the climb starts head on
                if (diag && act !== 'walk') continue;
                const len = this.cell * (diag ? Math.SQRT2 : 1);
                const cost = len + (act === 'mantle' ? 3 : act === 'drop' ? 1.5 : 0);
                relax(i, j, s.y, cost, act);
            }
            // ledges and drops a cell or more away: the cells right at a face are too close for the body to
            // stand, so the climb or the drop spans them (square on, up to 1 m)
            for (const [di, dj] of N8.slice(0, 4)) {
                for (let kk = 2; kk <= 5; kk++) {
                    const i = n.i + di * kk, j = n.j + dj * kk;
                    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) break;
                    let clear = true;
                    for (let m = 1; m < kk; m++) {
                        const sm = this.sample(n.i + di * m, n.j + dj * m, n.y);
                        if (sm && sm.ok && this.edge(n.y, sm.y, false) === 'walk') { clear = false; break; }
                    }
                    if (!clear) break;
                    const s = this.sample(i, j, n.y);
                    if (!s || !s.ok) continue;
                    const act = this.edge(n.y, s.y, false);
                    if (act === 'mantle' || act === 'drop') { relax(i, j, s.y, this.cell * kk + (act === 'mantle' ? 3 : 1.5), act); break; }
                    // a step up or down whose riser leaves cells too close to it for the body on both levels
                    if (act === 'walk' && Math.abs(s.y - n.y) > 0.05) {
                        // a riser: only as high as a step (the slope's allowance is for walking up a surface)
                        if (Math.abs(s.y - n.y) <= this.stepUp + 0.002) relax(i, j, s.y, this.cell * kk, "walk");
                        break;
                    }
                    if (act === 'walk') break;
                }
            }
            // links (the trellis)
            for (const L of this.links) {
                for (const [p, q, act] of [[L.a, L.b, L.act], [L.b, L.a, L.back]]) {
                    const [pi, pj] = this.cellOf(p.x, p.z);
                    if (pi === n.i && pj === n.j && Math.abs(n.y - p.y) < 0.3) {
                        const [qi, qj] = this.cellOf(q.x, q.z);
                        const sq = this.sample(qi, qj, q.y);
                        if (sq && sq.ok) relax(qi, qj, sq.y, L.cost, act);
                    }
                }
            }
        }
        this.lastOpened = opened;
        // back from the best node
        const chain = [];
        for (let k = best; k; k = nodes.get(k).prev) chain.push(nodes.get(k));
        chain.reverse();
        const pts = chain.map((n) => ({ x: this.cx(n.i), y: n.y, z: this.cz(n.j), act: n.act }));
        const reached = best !== startKey || (si === gi && sj === gj);
        // the goal itself, when it was reached and stands free
        const last = chain[chain.length - 1];
        if (last.i === gi && last.j === gj) {
            const g = this.groundAt(to.x, to.z, last.y);
            if (g !== null) pts[pts.length - 1] = { x: to.x, y: g, z: to.z, act: pts[pts.length - 1].act };
        }
        pts[0] = { x: from.x, y: from.y, z: from.z, act: 'start' };
        return { corners: this.pull(pts), reachedGoal: last.i === gi && last.j === gj, reached };
    }

    /** Can the child walk straight from a to b (flat walking only, every sample free)? */
    straight(a, b) {
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        const n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
        let y = a.y;
        for (let k = 1; k <= n; k++) {
            const t = k / n;
            const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
            const [i, j] = this.cellOf(x, z);
            const s = this.sample(i, j, y);
            if (!s || !s.ok) return false;
            if (Math.abs(s.y - y) > this.stepUp + this.cell * 0.5 * Math.tan(this.maxSlope * DEG) + 0.01) return false;
            y = s.y;
        }
        return true;
    }

    /** Pulls the path tight: keeps action corners, drops walk corners a straight walk can skip. */
    pull(pts) {
        if (pts.length <= 2) return pts.slice(1);
        const out = [];
        let anchor = pts[0];
        let i = 1;
        while (i < pts.length) {
            if (pts[i].act !== 'walk' && pts[i].act !== 'start') {
                // the corner before an action stays, so the child meets the ledge or link head on
                if (pts[i - 1] !== anchor) out.push(pts[i - 1]);
                out.push(pts[i]);
                anchor = pts[i];
                i++;
                continue;
            }
            // extend as far as a straight walk reaches
            let j = i;
            while (j + 1 < pts.length && pts[j + 1].act === 'walk' && this.straight(anchor, pts[j + 1])) j++;
            out.push(pts[j]);
            anchor = pts[j];
            i = j + 1;
        }
        return out;
    }
}
