// walk-grid.mjs: a path finder over a character's walkable ground, with no engine and no packages.
//
// What it does: a grid laid over the ground. A cell is free when the ground is walkable everywhere
// within the character's radius of the cell's middle, so a path through free cells keeps the body
// off edges. Cells are read from the world only when a search reaches them (or when warm() reads
// ahead), and cached. findPath runs 8-way A* with no corner cutting, then string-pulls the
// cell-by-cell way into the few corners the character really turns at. An unreachable end gives the
// way to the reachable cell nearest it.
//
// How to run it: import it (Node 18+ or a browser bundler).
//   import { WalkGrid } from './walk-grid.mjs';
//   const grid = new WalkGrid({ bounds: { minX, minZ, maxX, maxZ }, radius, walkable: (x, z) => bool });
//   const corners = grid.findPath({ x, z }, { x, z });   // [] = already as near as it gets; null = boxed in
//   grid.warm(x, z, budget);                             // once a frame: reads `budget` cells nearest (x, z) first
//   grid.forget();                                       // when the walkable ground changes
// Units are the world's: x and z on the ground. `radius` is the character's body radius in those units.
//
// Know before you use it: the grid sees the world only at cell middles. A no-walk shape narrower than
// a cell, or one whose edge falls between middles, can be crossed or clipped (see the skill's
// Pitfalls: "walks through things"). Pad no-walk shapes by the drawn size plus one cell, or test it.
//
// Where it came from: Riverheart's src/player/grid.ts (TonyG-VT/riverheart, main 87bc55b,
// 2026-11-26), ported from TypeScript to plain JavaScript. Changed: the cell size defaults to
// 0.8 x radius with no world-unit floor (Riverheart's had max(0.25, 0.8 x radius); its radius was
// 3.6 units, so the floor never applied there), and a zero radius needs an explicit cell.
// Proven by selftest.mjs (Riverheart's own grid tests, ported, plus the thin-wall pitfall).

const UNKNOWN = 0, YES = 1, NO = 2;
const SQRT2 = Math.SQRT2;
const NEIGHBOURS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2]
];

/** A small binary heap of cell indices, by score. */
class Heap {
    constructor() { this.items = []; this.scores = []; }
    get size() { return this.items.length; }
    clear() { this.items.length = 0; this.scores.length = 0; }
    push(item, score) {
        const items = this.items, scores = this.scores;
        let i = items.length;
        items.push(item);
        scores.push(score);
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (scores[parent] <= score) break;
            items[i] = items[parent];
            scores[i] = scores[parent];
            i = parent;
        }
        items[i] = item;
        scores[i] = score;
    }
    pop() {
        const items = this.items, scores = this.scores;
        const top = items[0];
        const lastItem = items.pop(), lastScore = scores.pop();
        const n = items.length;
        if (n > 0) {
            let i = 0;
            for (;;) {
                const l = 2 * i + 1, r = l + 1;
                let m = i, best = lastScore;
                if (l < n && scores[l] < best) { m = l; best = scores[l]; }
                if (r < n && scores[r] < best) { m = r; }
                if (m === i) break;
                items[i] = items[m];
                scores[i] = scores[m];
                i = m;
            }
            items[i] = lastItem;
            scores[i] = lastScore;
        }
        return top;
    }
}

export class WalkGrid {
    /**
     * @param {{ bounds: {minX:number,minZ:number,maxX:number,maxZ:number}, radius: number,
     *           cell?: number, walkable: (x:number, z:number) => boolean, maxOpen?: number }} options
     *   bounds: the rectangle the walking stays inside. radius: the body's radius.
     *   cell: the cell size (default 0.8 x radius). maxOpen: the most cells one search opens before it
     *   settles for the nearest it got (default 60000, Riverheart's).
     */
    constructor(options) {
        this.bounds = options.bounds;
        this.radius = Math.max(0, options.radius);
        const cell = options.cell ?? this.radius * 0.8;
        if (!(cell > 0)) throw new RangeError('walk-grid: give a cell size when the radius is 0');
        this.cell = cell;
        this.walkable = options.walkable;
        this.maxOpen = options.maxOpen ?? 60_000;
        const { minX, minZ, maxX, maxZ } = options.bounds;
        this.nx = Math.max(1, Math.ceil((maxX - minX) / this.cell));
        this.nz = Math.max(1, Math.ceil((maxZ - minZ) / this.cell));
        const n = this.nx * this.nz;
        this.raw = new Uint8Array(n);      // is the ground walkable at the cell's middle
        this.fits = new Uint8Array(n);     // does the body fit at the cell (walkable all round, out to the radius)
        this.cost = new Float32Array(n);
        this.from = new Int32Array(n);
        this.stamp = new Uint32Array(n);
        this.closed = new Uint32Array(n);
        this.search = 0;
        this.heap = new Heap();
        this.warmFrom = null;
        const k = Math.ceil(this.radius / this.cell);
        const disk = [];
        for (let dz = -k; dz <= k; dz++) {
            for (let dx = -k; dx <= k; dx++) {
                // a cell counts when any of it is within the radius
                const ex = Math.max(0, Math.abs(dx) - 0.5) * this.cell, ez = Math.max(0, Math.abs(dz) - 0.5) * this.cell;
                if (ex * ex + ez * ez <= this.radius * this.radius) disk.push([dx, dz]);
            }
        }
        this.disk = disk;
    }

    /** Reads up to `budget` more cells, nearest (x, z) first, so a later search finds them ready. Returns how many it read. */
    warm(x, z, budget) {
        const cx = this.cellX(x), cz = this.cellZ(z);
        let w = this.warmFrom;
        // moved well away from where the warming began: start again around here
        if (!w || Math.max(Math.abs(w.cx - cx), Math.abs(w.cz - cz)) > 24) w = this.warmFrom = { cx, cz, ring: 0, i: 0 };
        const most = Math.max(this.nx, this.nz);
        let read = 0;
        while (read < budget && w.ring <= most) {
            const side = 2 * w.ring;
            const count = w.ring === 0 ? 1 : 4 * side;
            if (w.i >= count) { w.ring++; w.i = 0; continue; }
            let dx, dz;
            const k = w.i;
            if (w.ring === 0) { dx = 0; dz = 0; }
            else if (k < side) { dx = -w.ring + k; dz = -w.ring; }
            else if (k < 2 * side) { dx = w.ring; dz = -w.ring + (k - side); }
            else if (k < 3 * side) { dx = w.ring - (k - 2 * side); dz = w.ring; }
            else { dx = -w.ring; dz = w.ring - (k - 3 * side); }
            w.i++;
            const ix = w.cx + dx, iz = w.cz + dz;
            if (!this.inside(ix, iz)) continue;
            if (this.raw[iz * this.nx + ix] === UNKNOWN) {
                this.ground(ix, iz);
                read++;
            }
        }
        return read;
    }

    /** Forgets everything read from the world: call it when the walkable ground changes. */
    forget() {
        this.raw.fill(UNKNOWN);
        this.fits.fill(UNKNOWN);
        this.warmFrom = null;
    }

    cellX(x) { return Math.floor((x - this.bounds.minX) / this.cell); }
    cellZ(z) { return Math.floor((z - this.bounds.minZ) / this.cell); }

    middle(index) {
        const ix = index % this.nx, iz = (index - ix) / this.nx;
        return { x: this.bounds.minX + (ix + 0.5) * this.cell, z: this.bounds.minZ + (iz + 0.5) * this.cell };
    }

    inside(ix, iz) { return ix >= 0 && iz >= 0 && ix < this.nx && iz < this.nz; }

    ground(ix, iz) {
        if (!this.inside(ix, iz)) return false;
        const i = iz * this.nx + ix;
        let v = this.raw[i];
        if (v === UNKNOWN) {
            const x = this.bounds.minX + (ix + 0.5) * this.cell, z = this.bounds.minZ + (iz + 0.5) * this.cell;
            v = this.walkable(x, z) ? YES : NO;
            this.raw[i] = v;
        }
        return v === YES;
    }

    /** True when the body fits at a cell. */
    free(ix, iz) {
        if (!this.inside(ix, iz)) return false;
        const i = iz * this.nx + ix;
        let v = this.fits[i];
        if (v === UNKNOWN) {
            v = YES;
            if (!this.ground(ix, iz)) v = NO;
            else {
                for (const [dx, dz] of this.disk) {
                    if (!this.ground(ix + dx, iz + dz)) { v = NO; break; }
                }
            }
            this.fits[i] = v;
        }
        return v === YES;
    }

    /** True when the body fits at a point. */
    freeAt(x, z) { return this.free(this.cellX(x), this.cellZ(z)); }

    /** True when the body can go straight from a to b (sampled every half cell). */
    lineFree(a, b) {
        const dx = b.x - a.x, dz = b.z - a.z;
        const length = Math.hypot(dx, dz);
        const steps = Math.max(1, Math.ceil(length / (this.cell * 0.5)));
        for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            if (!this.freeAt(a.x + dx * t, a.z + dz * t)) return false;
        }
        return true;
    }

    /** The free cell nearest a point, searching out to `within` world units (default 12 x radius). null: none. */
    nearestFree(p, within = this.radius * 12) {
        const cx = this.cellX(p.x), cz = this.cellZ(p.z);
        if (this.free(cx, cz)) return cz * this.nx + cx;
        const rings = Math.ceil(within / this.cell);
        let best = null, bestD = Infinity;
        for (let ring = 1; ring <= rings; ring++) {
            if ((ring - 1) * this.cell > Math.sqrt(bestD)) break;
            for (let dz = -ring; dz <= ring; dz++) {
                for (let dx = -ring; dx <= ring; dx++) {
                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
                    const ix = cx + dx, iz = cz + dz;
                    if (!this.free(ix, iz)) continue;
                    const m = this.middle(iz * this.nx + ix);
                    const d = (m.x - p.x) ** 2 + (m.z - p.z) ** 2;
                    if (d < bestD) { bestD = d; best = iz * this.nx + ix; }
                }
            }
        }
        return best;
    }

    /** The nearest point the body fits at: p itself when it fits there. null: nowhere near. */
    nearestFreePoint(p, within) {
        if (this.freeAt(p.x, p.z)) return { x: p.x, z: p.z };
        const i = this.nearestFree(p, within);
        return i === null ? null : this.middle(i);
    }

    /**
     * The way from start to end, as corners to walk to in turn (start left out, end last). When the end
     * can't be reached: the way to the reachable point nearest it. [] when no move gets nearer.
     * null: boxed in, or nowhere near the start fits.
     */
    findPath(start, end) {
        const nx = this.nx;
        const s = this.free(this.cellX(start.x), this.cellZ(start.z)) ? this.cellZ(start.z) * nx + this.cellX(start.x) : this.nearestFree(start);
        if (s === null) return null;
        const endFits = this.freeAt(end.x, end.z);
        const g = endFits ? this.cellZ(end.z) * nx + this.cellX(end.x) : this.nearestFree(end);
        const goal = g ?? -1;
        const goalPoint = g === null ? end : endFits ? end : this.middle(g);
        const gx = this.cellX(goalPoint.x), gz = this.cellZ(goalPoint.z);

        this.search = (this.search + 1) >>> 0 || 1;
        const id = this.search;
        const heap = this.heap;
        heap.clear();
        // octile distance, a hair over 1 so ties break toward the goal
        const h = (i) => {
            const ix = i % nx, iz = (i - ix) / nx;
            const dx = Math.abs(ix - gx), dz = Math.abs(iz - gz);
            return (Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz)) * 1.001;
        };
        this.stamp[s] = id;
        this.cost[s] = 0;
        this.from[s] = -1;
        heap.push(s, h(s));
        let best = s, bestH = h(s), opened = 0, reached = -1;
        while (heap.size > 0) {
            const i = heap.pop();
            if (this.closed[i] === id) continue;
            this.closed[i] = id;
            if (i === goal) { reached = i; break; }
            const hi = h(i);
            if (hi < bestH) { bestH = hi; best = i; }
            if (++opened > this.maxOpen) break;
            const ix = i % nx, iz = (i - ix) / nx;
            for (const [dx, dz, step] of NEIGHBOURS) {
                const jx = ix + dx, jz = iz + dz;
                if (!this.free(jx, jz)) continue;
                // no cutting a corner past something the body doesn't fit by
                if (dx !== 0 && dz !== 0 && (!this.free(ix + dx, iz) || !this.free(ix, iz + dz))) continue;
                const j = jz * nx + jx;
                if (this.closed[j] === id) continue;
                const c = this.cost[i] + step;
                if (this.stamp[j] === id && this.cost[j] <= c) continue;
                this.stamp[j] = id;
                this.cost[j] = c;
                this.from[j] = i;
                heap.push(j, c + h(j));
            }
        }
        const last = reached >= 0 ? reached : best;
        const cells = [];
        for (let i = last; i !== -1; i = this.stamp[i] === id ? this.from[i] : -1) {
            cells.push(i);
            if (i === s) break;
        }
        cells.reverse();
        const corners = cells.map((i) => this.middle(i));
        if (reached >= 0) corners[corners.length - 1] = goalPoint;
        if (reached < 0 && last === s) return [];
        return this.pull(start, corners);
    }

    /** Straightens a cell-by-cell way: from each corner, aim at the farthest later corner in a clear line. */
    pull(start, corners) {
        const out = [];
        let from = start;
        // where she stands may be just off the free cells (a teleport, a changed world)
        const startFree = this.freeAt(start.x, start.z);
        let i = 0;
        while (i < corners.length) {
            let far = i;
            if (startFree || out.length > 0) {
                for (let j = corners.length - 1; j > i; j--) {
                    if (this.lineFree(from, corners[j])) { far = j; break; }
                }
            }
            out.push(corners[far]);
            from = corners[far];
            i = far + 1;
        }
        return out;
    }
}
