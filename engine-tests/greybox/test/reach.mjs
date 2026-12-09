// reach.mjs: can the child get everywhere the demo needs, and back? A flood over the island's nav grid (the
// movement proof's own sampling: the 1.25 m x 0.56 m capsule fits on the ground there, and the moves between cells
// are the controller's: walk and steps to 0.3 m, slopes to 35 degrees, climbing onto ledges 0.5 to 1.335 m, drops
// to 4 m, the plank gap jumped, the trellis climbed). From the roost: every cell it reaches, then a flood back along
// the same moves reversed. A cell reached but with no way back to the roost is a trap. Every spot must be reached.
//
//   node engine-tests/greybox/test/reach.mjs [--cell 0.4] [--out DIR]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { GreySim } from '../src/world.mjs';
import { readGlb } from '../../movement/src/ammo-world.mjs';
import { islandNav, ISLAND_BOUNDS } from '../src/route.mjs';
import { controllerReturns } from './controller-returns.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const CELL = Number(opt('cell', '0.4'));
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/checks')));
fs.mkdirSync(OUT, { recursive: true });

import built from '../tools/read-world.mjs';
const Ammo = await loadAmmo();
const barrelGlb = readGlb(fs.readFileSync(new URL('../../movement/library/aw-barrel/barrel.glb', import.meta.url)));
const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { docked: true } });
const nav = islandNav(sim, { cell: CELL });
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const key = (i, j, y) => `${i},${j},${Math.round(y / 0.05)}`;

/** The moves out of a cell: the router's own (GreyNav.neighbours). */
const expand = (n, cb) => nav.neighbours(n, cb);

const t0 = performance.now();
const hub = sim.spots['roost.front'].pos;
const [hi, hj] = nav.cellOf(hub[0], hub[2]);
const h0 = nav.sample(hi, hj, hub[1]);
if (!h0 || !h0.ok) throw new Error('the roost\'s front cell isn\'t walkable');
const nodes = new Map();          // key -> { i, j, y, out: [keys], acts: [] }
const start = key(hi, hj, h0.y);
nodes.set(start, { i: hi, j: hj, y: h0.y, out: [] });
const queue = [start];
const actsUsed = {};
while (queue.length) {
    const k = queue.pop();
    const n = nodes.get(k);
    expand(n, (i, j, y, act) => {
        const k2 = key(i, j, y);
        n.out.push(k2);
        actsUsed[act] = (actsUsed[act] ?? 0) + 1;
        if (!nodes.has(k2)) { nodes.set(k2, { i, j, y, out: [] }); queue.push(k2); }
    });
}
const tFwd = performance.now() - t0;
// back to the roost: the same moves, reversed
const back = new Map();
for (const [k, n] of nodes) for (const k2 of n.out) { if (!back.has(k2)) back.set(k2, []); back.get(k2).push(k); }
const canReturn = new Set([start]);
const q2 = [start];
while (q2.length) { const k = q2.pop(); for (const p of back.get(k) ?? []) if (!canReturn.has(p)) { canReturn.add(p); q2.push(p); } }
const flagged = [...nodes.keys()].filter((k) => !canReturn.has(k)).map((k) => nodes.get(k));
// Keep floor levels separate under decks and roofs. A nearby cell at a different height
// provides no route home. Every flagged start must have its own uninterrupted replay.
const levels = new Map();
for (const k of canReturn) {
    const n = nodes.get(k), cell = n.i + n.j * nav.nx;
    if (!levels.has(cell)) levels.set(cell, []);
    levels.get(cell).push(n.y);
}
const proveReturn = controllerReturns(sim, hub, pos => {
    const [i, j] = nav.cellOf(pos[0], pos[2]);
    return levels.get(i + j * nav.nx)?.some(y => Math.abs(pos[1] - y) < 0.3) ?? false;
}, CELL);
console.log(`Haven ${built.tier}: ${nodes.size} reached cells, ${flagged.length} physical returns to verify`);
function replay(n) {
    const from = [nav.cx(n.i), n.y, nav.cz(n.j)];
    try { return proveReturn(from); }
    catch (error) { return { ok: false, start: from, why: error.message }; }
}
const replays = flagged.map((n, i) => {
    const proof = replay(n);
    if (!proof.ok) console.error('Unresolved controller return:', proof.start, proof.why ?? 'no clear route');
    if ((i + 1) % 50 === 0) console.log(`Replayed ${i + 1}/${flagged.length} starts`);
    return proof;
});
const traps = [];
for (const [i, n] of flagged.entries()) {
    // Neighbouring successful run-ups may have been found later in the flood traversal.
    // An observed body penetration or invalid spawn is a failure even if another path works.
    if (!replays[i].ok && !replays[i].why) replays[i] = replay(n);
    if (replays[i].ok) canReturn.add(key(n.i, n.j, n.y));
    else traps.push(n);
}
fs.writeFileSync(path.join(OUT, 'controller-returns.json'), JSON.stringify(replays));
// group the traps into places
const groups = [];
for (const t of traps) {
    const x = nav.cx(t.i), z = nav.cz(t.j);
    let g = groups.find((gg) => Math.hypot(gg.x - x, gg.z - z) < 3 && Math.abs(gg.y - t.y) < 1);
    if (!g) { g = { x, y: t.y, z, cells: 0 }; groups.push(g); }
    g.cells++;
}
// every spot reached?
const byCell = new Map();
for (const n of nodes.values()) { const c = `${n.i},${n.j}`; if (!byCell.has(c)) byCell.set(c, []); byCell.get(c).push(n.y); }
const spots = [];
for (const [name, s] of Object.entries(sim.spots)) {
    if (s.frame === 'ferry' || s.who) continue;
    const [i, j] = nav.cellOf(s.pos[0], s.pos[2]);
    let found = false, nearest = Infinity;
    for (const [di, dj] of [[0, 0], ...N8]) {
        for (const y of byCell.get(`${i + di},${j + dj}`) ?? []) { const d = Math.abs(y - s.pos[1]); nearest = Math.min(nearest, d); if (d < 0.35) found = true; }
    }
    spots.push({ name, reached: found, pos: s.pos.map((v) => +v.toFixed(2)), nearestLevel: Number.isFinite(nearest) ? +nearest.toFixed(2) : null });
}
const missed = spots.filter((s) => !s.reached);
const area = nodes.size * CELL * CELL;
const out = {
    cell: CELL, bounds: ISLAND_BOUNDS, from: 'roost.front', cells: nodes.size, walkable_m2: Math.round(area), ms: Math.round(performance.now() - t0), msForward: Math.round(tFwd),
    tier: built.tier, controllerReturns: { flagged: flagged.length, returned: replays.filter(r => r.ok).length, deepestMm: Math.max(0, ...replays.map(r => r.deepestMm ?? 0)) },
    moves_between_cells: actsUsed, traps: { cells: traps.length, places: groups.map((g) => ({ at: [+g.x.toFixed(1), +g.y.toFixed(2), +g.z.toFixed(1)], cells: g.cells })) },
    spots: { total: spots.length, reached: spots.length - missed.length, missed },
};
fs.writeFileSync(path.join(OUT, 'reach.json'), JSON.stringify(out, null, 1));
// the reached cells, for the town map (one byte per cell: 0 not reached, 1 reached, 2 a trap)
const grid = new Uint8Array(nav.nx * nav.nz);
for (const n of nodes.values()) grid[n.j * nav.nx + n.i] = Math.max(grid[n.j * nav.nx + n.i], canReturn.has(key(n.i, n.j, n.y)) ? 1 : 2);
fs.writeFileSync(path.join(OUT, 'reach-grid.json'), JSON.stringify({ cell: CELL, bounds: ISLAND_BOUNDS, nx: nav.nx, nz: nav.nz, data: Buffer.from(grid).toString('base64') }));
console.log(JSON.stringify({ ...out, spots: { total: out.spots.total, reached: out.spots.reached, missed: missed.map((m) => m.name) } }, null, 1));
const ok = traps.length === 0 && missed.length === 0;
console.log(ok ? 'PASS: every spot reached, no traps' : 'FAIL');
process.exit(ok ? 0 : 1);
