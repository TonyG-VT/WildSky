// world_checks.mjs: plain-number checks and helpers for a game world laid out in code.
// No engine, no dependencies: import it from a game's own tests (vitest, node:test) or scripts,
// hand it the game's own functions (ground height, walkable) and plain positions and sizes.
//
//   import * as W from '~/.claude/skills/world-building/scripts/world_checks.mjs'   (copy it into the game's tools first)
//   node world_checks_selftest.mjs        proves every function below on made-up ground (prints "selftest passed")
//
// Units are whatever the game uses; x and z are the ground plane, y is up, yaw is degrees about +y, 0 faces +z.
//
// Where each piece comes from (Riverheart, read only, 2026-11-26; made general here):
//   ratios        test/world/places/plan.test.ts and test/world/valley.test.ts (sizes as ratios to the user)
//   seatFlat      src/world/places/plan.ts groundUnder() + src/world/places/house.ts addCottage() (floor on the
//                 highest ground under the footprint, footing drawn down past the lowest)
//   seatStone     src/world/rocks.ts seat() (a stone bedded into a slope so its downhill side never hangs)
//   contacts      test/world/valley.test.ts "stands them on the ground", test/world/places/plan.test.ts life spots
//   spacing       test/world/places/plan.test.ts "is spread out, not piled together"
//   pushOut       src/world/places/plan.ts settle(): offTrails (3 passes), offColumns, offRoots
//   scatter       src/world/valley.ts nearTrees() (jittered grid, chance, keep-outs) + src/world/trees.ts stream()
//                 (each item its own random stream, so adding or removing one leaves the rest unchanged)
//   hull, ring    src/world/places/plan.ts villageGround() (Andrew's monotone chain round 12-point rings)
//   walkFit       src/player/grid.ts rule as copied by test/world/whole-land.test.ts and plan.test.ts (flood fill)
//   leanOverEdge  /private/tmp/fix3/lean.mjs (fix3-land, 2026-11-26): how near a grid walker's middle gets to no-walk ground
//   edgeFlush     test/world/valley.test.ts "the ground comes up flush to its back and sides"

const RAD = Math.PI / 180;

// ---------- sizes ----------

/**
 * Size rules as ratios to whoever uses the thing. rows: [{ what, value, per, min?, max? }]
 * (value / per must be > min and < max). Returns the rows that fail, each with its ratio.
 * Example: { what: 'door height / user height', value: 1.95, per: 1.65, min: 1, max: 1.5 }.
 */
export function ratios(rows) {
    const fails = [];
    for (const r of rows) {
        const ratio = r.value / r.per;
        const ok = Number.isFinite(ratio) && (r.min === undefined || ratio > r.min) && (r.max === undefined || ratio < r.max);
        if (!ok) fails.push({ ...r, ratio });
    }
    return fails;
}

// ---------- footprints and the ground under them ----------

/** A footprint is { x, z, r } (a disk) or { x, z, yaw, w, d } (a rectangle w across, d deep, turned by yaw). */
function footprintPoints(f, n) {
    const out = [];
    if (f.r !== undefined) {
        out.push({ x: f.x, z: f.z });
        for (const k of [0.5, 1]) for (let i = 0; i < n * 4; i++) {
            const a = (i / (n * 4)) * 2 * Math.PI;
            out.push({ x: f.x + Math.sin(a) * f.r * k, z: f.z + Math.cos(a) * f.r * k });
        }
        return out;
    }
    const s = Math.sin((f.yaw ?? 0) * RAD), c = Math.cos((f.yaw ?? 0) * RAD);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const lx = (i / (n - 1) - 0.5) * f.w, lz = (j / (n - 1) - 0.5) * f.d;
        out.push({ x: f.x + lx * c + lz * s, z: f.z - lx * s + lz * c });
    }
    return out;
}

/** The lowest and highest ground under a footprint, read on an n x n lattice (n = 3 is Riverheart's 3x3). */
export function groundUnder(groundAt, f, n = 3) {
    let low = Infinity, high = -Infinity;
    for (const p of footprintPoints(f, n)) { const h = groundAt(p.x, p.z); low = Math.min(low, h); high = Math.max(high, h); }
    return { low, high };
}

/**
 * Where a flat-floored thing stands on uneven ground: its floor on the highest ground under it (plus a
 * small lift) so no part of the floor is buried, and its footing drawn down past the lowest ground so
 * no corner hangs in the air. Returns { floor, footingTo, drop }: build the footing from footingTo up.
 */
export function seatFlat(groundAt, f, { lift = 0.02, into = 0, n = 3 } = {}) {
    const { low, high } = groundUnder(groundAt, f, n);
    return { floor: high + lift, footingTo: low - into, drop: high - low };
}

/**
 * Where a stone of radius r sits (the y of its middle's base): on flat ground, the ground under its
 * middle; bedded in a slope, lowered by up to 0.3 r the steeper the slope, so its downhill side is
 * in the ground, not hanging. Riverheart's rocks.ts seat(), with the ground function passed in.
 */
export function seatStone(groundAt, x, z, r, bedded = true) {
    const y = groundAt(x, z);
    if (!bedded) return y;
    let low = y;
    for (let k = 0; k < 8; k++) low = Math.min(low, groundAt(x + Math.cos((k * Math.PI) / 4) * r * 0.7, z + Math.sin((k * Math.PI) / 4) * r * 0.7));
    return Math.min(y, low - r * 0.3 * smooth(0.2, 0.7, (y - low) / (r * 0.7)));
}

/**
 * The contact check. items: [{ id, base, ...footprint, footing?, setIn? }]: base is the y its underside
 * stands at; footing (optional) is how far below base its footing or plinth reaches; setIn marks things
 * meant to stand in the ground (posts, bedded rocks), which may be buried. Returns one row per item:
 * hang (the biggest gap between its underside, or its footing's foot, and the ground under it) and
 * buried (how far the ground rises over its underside). Fails when hang > maxHang, or buried > maxBury
 * for an item not set in.
 */
export function contacts(items, groundAt, { maxHang = 0.05, maxBury = 0.05, n = 3 } = {}) {
    return items.map((it) => {
        const { low, high } = groundUnder(groundAt, it, n);
        const bottom = it.base - (it.footing ?? 0);
        const hang = Math.max(0, bottom - low), buried = Math.max(0, high - it.base);
        const ok = hang <= maxHang && (it.setIn === true || buried <= maxBury);
        return { id: it.id, hang, buried, ok };
    });
}

/** Ground that should meet a structure flush: |groundAt - top| at each edge point. Returns { worst, fails }. */
export function edgeFlush(groundAt, points, top, tol) {
    let worst = 0;
    const fails = [];
    for (const p of points) {
        const d = Math.abs(groundAt(p.x, p.z) - top);
        worst = Math.max(worst, d);
        if (d >= tol) fails.push({ ...p, off: d });
    }
    return { worst, fails };
}

// ---------- spacing and keep-outs ----------

/** Pairs closer than ra + rb + gap (footprints as disks). Returns [{ a, b, distance, short }] for every failing pair. */
export function spacing(items, gap = 0) {
    const fails = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j], d = Math.hypot(a.x - b.x, a.z - b.z), need = a.r + b.r + gap;
        if (d <= need) fails.push({ a: a.id ?? i, b: b.id ?? j, distance: d, short: need - d });
    }
    return fails;
}

/** Distance from a point to a polyline [{x,z},...]. */
export function toLine(points, x, z) {
    let best = Infinity;
    for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i], b = points[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L));
        best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
    }
    return best;
}

/**
 * Pushes a spot (of radius room) out of keep-outs, as Riverheart's settle() does: away from each line
 * to its clear distance (several passes, since one push can land on another line), then out of each
 * disk to its r + room + margin. lines: [{ points, clear }], disks: [{ x, z, r }]. Returns the new spot.
 * Re-check the result with the same rules: a push can still land somewhere else that is kept out.
 */
export function pushOut(at, { lines = [], disks = [], room = 0, margin = 0, passes = 3 } = {}) {
    let p = { x: at.x, z: at.z };
    for (let pass = 0; pass < passes; pass++) {
        for (const line of lines) {
            for (let i = 0; i + 1 < line.points.length; i++) {
                const a = line.points[i], b = line.points[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz || 1;
                const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L));
                const cx = a.x + dx * t, cz = a.z + dz * t, d = Math.hypot(p.x - cx, p.z - cz), clear = line.clear + room;
                if (d >= clear) continue;
                // straight onto the line: push to its left side
                const nx = d > 1e-6 ? (p.x - cx) / d : -dz / Math.sqrt(L), nz = d > 1e-6 ? (p.z - cz) / d : dx / Math.sqrt(L);
                p = { x: cx + nx * clear, z: cz + nz * clear };
            }
        }
        for (const c of disks) {
            const d = Math.hypot(p.x - c.x, p.z - c.z), clear = c.r + room + margin;
            if (d < clear) p = d > 1e-6 ? { x: c.x + ((p.x - c.x) / d) * clear, z: c.z + ((p.z - c.z) / d) * clear } : { x: c.x, z: c.z - clear };
        }
    }
    return p;
}

// ---------- scattering with stable random streams ----------

/** A small seeded random stream (mulberry32). */
export function stream(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A whole-number hash of a grid cell and a seed: each cell gets its own stream. */
export function cellSeed(ix, iz, seed, salt = 0) {
    let h = (Math.imul(ix | 0, 73856093) ^ Math.imul(iz | 0, 19349663) ^ Math.imul((seed | 0) + salt * 101, 83492791)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Scatters things on a jittered grid (Riverheart's trees: one candidate per cell, a chance that can
 * depend on the spot, keep-outs round every feature). Every candidate draws from its own cell's stream
 * and rolls every number whether it is kept or not, so a new keep-out, a moved feature or a changed
 * chance removes only the things it touches: the rest come out as they were.
 *   bounds { minX, minZ, maxX, maxZ }, cell, seed, jitter (0..1, share of the cell), chance(x, z) 0..1,
 *   make(rnd, x, z) -> extra fields (size and so on; draw a fixed count of numbers), keep(item) -> bool.
 */
export function scatter({ bounds, cell, seed, jitter = 0.6, chance = () => 1, make = () => ({}), keep = () => true }) {
    const out = [];
    for (let iz = Math.floor(bounds.minZ / cell); iz * cell < bounds.maxZ; iz++) {
        for (let ix = Math.floor(bounds.minX / cell); ix * cell < bounds.maxX; ix++) {
            const rnd = stream(cellSeed(ix, iz, seed));
            const x = (ix + (1 - jitter) / 2 + jitter * rnd()) * cell, z = (iz + (1 - jitter) / 2 + jitter * rnd()) * cell;
            const roll = rnd();
            const item = { x, z, ix, iz, ...make(rnd, x, z) };
            if (x < bounds.minX || x >= bounds.maxX || z < bounds.minZ || z >= bounds.maxZ) continue;
            if (roll > chance(x, z)) continue;
            if (!keep(item)) continue;
            out.push(item);
        }
    }
    return out;
}

// ---------- one no-walk shape round a cluster ----------

/** n points round a circle, pushed out by 1/cos(pi/n) so the polygon holds the whole circle. */
export function ring(c, r, n = 12) {
    const out = [], R = r / Math.cos(Math.PI / n);
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; out.push({ x: c.x + Math.sin(a) * R, z: c.z + Math.cos(a) * R }); }
    return out;
}

/** The convex hull (Andrew's monotone chain), counter-clockwise; and a test for a point inside it. */
export function hull(points) {
    const pts = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
    const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
    const half = (list) => {
        const chain = [];
        for (const p of list) {
            while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], p) <= 0) chain.pop();
            chain.push(p);
        }
        chain.pop();
        return chain;
    };
    const h = [...half(pts), ...half([...pts].reverse())];
    const inside = (x, z) => {
        if (h.length < 3) return false;
        for (let i = 0; i < h.length; i++) if (cross(h[i], h[(i + 1) % h.length], { x, z }) < 0) return false;
        return true;
    };
    return { points: h, inside };
}

// ---------- the walker's own rule: who fits where, and what can be reached ----------

/**
 * A copy of a grid path finder's rule (Riverheart's src/player/grid.ts): squares `cellFactor` x radius
 * across, each read once at its middle; the walker fits in a square when every square any part of
 * which lies within its radius reads walkable. Use the same numbers as the game's own walker, or this
 * proves nothing about it. phase (0..1) shifts the grid by a share of a cell, to try other alignments.
 */
export function walkGrid({ walkable, bounds, radius, cellFactor = 0.8, phase = 0 }) {
    const cell = Math.max(0.25, radius * cellFactor), ox = bounds.minX + phase * cell, oz = bounds.minZ + phase * cell;
    const nx = Math.max(1, Math.ceil((bounds.maxX - ox) / cell)), nz = Math.max(1, Math.ceil((bounds.maxZ - oz) / cell));
    const raw = new Uint8Array(nx * nz), fit = new Uint8Array(nx * nz);
    const k = Math.ceil(radius / cell), disk = [];
    for (let dz = -k; dz <= k; dz++) for (let dx = -k; dx <= k; dx++) {
        const ex = Math.max(0, Math.abs(dx) - 0.5) * cell, ez = Math.max(0, Math.abs(dz) - 0.5) * cell;
        if (ex * ex + ez * ez <= radius * radius) disk.push([dx, dz]);
    }
    const inside = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz;
    const middle = (i, j) => ({ x: ox + (i + 0.5) * cell, z: oz + (j + 0.5) * cell });
    const open = (i, j) => {
        if (!inside(i, j)) return false;
        const q = j * nx + i;
        if (!raw[q]) { const m = middle(i, j); raw[q] = walkable(m.x, m.z) ? 1 : 2; }
        return raw[q] === 1;
    };
    const fits = (i, j) => {
        if (!inside(i, j)) return false;
        const q = j * nx + i;
        if (!fit[q]) fit[q] = disk.every(([dx, dz]) => open(i + dx, j + dz)) ? 1 : 2;
        return fit[q] === 1;
    };
    const cellOf = (x, z) => ({ i: Math.floor((x - ox) / cell), j: Math.floor((z - oz) / cell) });
    return { cell, nx, nz, disk, open, fits, middle, cellOf, fitsAt: (x, z) => { const c = cellOf(x, z); return fits(c.i, c.j); } };
}

/**
 * Flood fill over the squares the walker fits in, from `start`, 8 ways (as an A* over the same grid
 * moves). Returns { reached: { name: bool }, fitsAt: { name: bool }, count }: a place is reached when its
 * square was flooded. Run it after every change to a no-walk rule: widening one can shut a named place.
 */
export function walkFit(opts, start, places) {
    const g = walkGrid(opts);
    const s = g.cellOf(start.x, start.z);
    const seen = new Uint8Array(g.nx * g.nz);
    let count = 0;
    if (g.fits(s.i, s.j)) {
        const todo = [s];
        seen[s.j * g.nx + s.i] = 1;
        while (todo.length) {
            const c = todo.pop();
            count++;
            for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
                const i = c.i + a, j = c.j + b;
                if ((a || b) && i >= 0 && j >= 0 && i < g.nx && j < g.nz && !seen[j * g.nx + i] && g.fits(i, j)) { seen[j * g.nx + i] = 1; todo.push({ i, j }); }
            }
        }
    }
    const reached = {}, fitsAt = {};
    for (const [name, p] of Object.entries(places)) {
        const c = g.cellOf(p.x, p.z);
        reached[name] = c.i >= 0 && c.j >= 0 && c.i < g.nx && c.j < g.nz && seen[c.j * g.nx + c.i] === 1;
        fitsAt[name] = g.fits(c.i, c.j);
    }
    return { reached, fitsAt, count, grid: g };
}

/**
 * How near such a walker's middle can come to the edge of a round no-walk patch (/private/tmp/fix3/lean.mjs's
 * method): random disks of radius rMin..rMax, the ground read on a landCell grid (0 = exact), every square
 * the walker fits in, the nearest point of that square to the disk. worst < radius means the walker's
 * body can overlap what the patch stands for: pad every no-walk patch by at least radius - worst.
 */
export function leanOverEdge({ radius, cellFactor = 0.8, landCell = 1, trials = 4000, rMin = 4, rMax = 18, seed = 12345 }) {
    const rnd = stream(seed);
    let worst = Infinity, sum = 0;
    // one fixed grid; the disks land anywhere on it, so every alignment of disk and cells is tried
    const bounds = { minX: -100, minZ: -100, maxX: 100 + 40 + rMax, maxZ: 100 + 40 + rMax };
    for (let k = 0; k < trials; k++) {
        const R = rMin + rnd() * (rMax - rMin), cx = rnd() * 40, cz = rnd() * 40;
        const snap = (v) => (landCell > 0 ? Math.floor(v / landCell) * landCell + landCell / 2 : v);
        const walkable = (x, z) => (snap(x) - cx) ** 2 + (snap(z) - cz) ** 2 >= R * R;
        const g = walkGrid({ walkable, bounds, radius, cellFactor });
        const a = g.cellOf(cx - R - radius * 3, cz - R - radius * 3), b = g.cellOf(cx + R + radius * 3, cz + R + radius * 3);
        let near = Infinity;
        for (let j = a.j; j <= b.j; j++) for (let i = a.i; i <= b.i; i++) {
            if (!g.fits(i, j)) continue;
            const m = g.middle(i, j), h = g.cell / 2;
            const px = Math.max(m.x - h, Math.min(m.x + h, cx)), pz = Math.max(m.z - h, Math.min(m.z + h, cz));
            near = Math.min(near, Math.hypot(px - cx, pz - cz) - R);
        }
        worst = Math.min(worst, near);
        sum += near;
    }
    return { worst, mean: sum / trials, padAtLeast: Math.max(0, radius - worst) };
}

function smooth(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
}
