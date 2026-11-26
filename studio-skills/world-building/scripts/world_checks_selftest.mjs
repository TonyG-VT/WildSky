// Self-test for world_checks.mjs: every check is run on made-up ground with a planted fault it must
// catch and a clean case it must pass. Plain Node, no packages, under a second:
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node ~/.claude/skills/world-building/scripts/world_checks_selftest.mjs
// Prints each case and "selftest passed", or exits 1 at the first case that comes out wrong.
import * as W from './world_checks.mjs';

let n = 0;
function ok(cond, what) {
    n++;
    if (!cond) { console.error(`FAIL ${what}`); process.exit(1); }
    console.log(`ok   ${what}`);
}
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// ground: flat at 0 for x < 0, then a slope rising 0.5 per unit (steep enough to matter)
const slope = (x) => (x < 0 ? 0 : 0.5 * x);
const ground = (x, z) => slope(x);
const flat = () => 0;

// 1. sizes as ratios to the user
ok(W.ratios([{ what: 'door / user', value: 1.95, per: 1.65, min: 1, max: 1.5 }]).length === 0, 'ratios: a door 1.18 times its user passes (1 to 1.5)');
ok(W.ratios([{ what: 'door / user', value: 1.5, per: 1.65, min: 1, max: 1.5 }]).length === 1, 'ratios: a door shorter than its user fails');
ok(W.ratios([{ what: 'tree / user', value: 20, per: 30.4, min: 5 }]).length === 1, 'ratios: a tree smaller than the user fails a "many times taller" rule');

// 2. a flat-floored house on the slope: floor on the high side, footing down past the low side
const house = { x: 2, z: 0, yaw: 30, w: 4, d: 3 };
const seated = W.seatFlat(ground, house, { lift: 0.02, into: 0.1 });
const { low, high } = W.groundUnder(ground, house);
ok(near(seated.floor, high + 0.02) && near(seated.footingTo, low - 0.1) && seated.drop > 1, `seatFlat: floor on the highest ground (+0.02), footing to the lowest (-0.1); drop ${seated.drop.toFixed(2)}`);
const withFooting = W.contacts([{ id: 'house', ...house, base: seated.floor, footing: seated.floor - seated.footingTo }], ground)[0];
ok(withFooting.ok, `contacts: the house with its footing neither hangs (${withFooting.hang.toFixed(3)}) nor is buried (${withFooting.buried.toFixed(3)})`);
const noFooting = W.contacts([{ id: 'house', ...house, base: seated.floor }], ground)[0];
ok(!noFooting.ok && near(noFooting.hang, seated.drop + 0.02, 1e-6), `contacts: the same house with no footing hangs ${noFooting.hang.toFixed(2)} at its low corner and fails`);
const sunk = W.contacts([{ id: 'house', ...house, base: low }], ground)[0];
ok(!sunk.ok && sunk.buried > 1, `contacts: a floor set at the lowest ground is buried ${sunk.buried.toFixed(2)} on the high side and fails`);

// 3. props: a floating crate, a crate on flat ground, a post set into the ground on purpose
const props = W.contacts([
    { id: 'crate-floating', x: -5, z: 0, r: 0.5, base: 0.3 },
    { id: 'crate-on-ground', x: -5, z: 3, r: 0.5, base: 0.0 },
    { id: 'post-set-in', x: -5, z: 6, r: 0.2, base: -0.5, setIn: true },
    { id: 'post-sunk-by-mistake', x: -5, z: 9, r: 0.2, base: -0.5 }
], ground);
ok(!props[0].ok && near(props[0].hang, 0.3), 'contacts: a crate 0.3 over the ground fails');
ok(props[1].ok, 'contacts: a crate on the ground passes');
ok(props[2].ok, 'contacts: a post marked setIn may be buried');
ok(!props[3].ok, 'contacts: the same post not marked setIn fails as buried');

// 4. stones: on flat ground they sit on it; on a steep slope their middle comes level with the downhill ground
ok(W.seatStone(flat, 3, 3, 2) === 0, 'seatStone: on flat ground a stone sits on the ground');
// a slope of 1 in 1 is past the full bedding (from a rise of 0.7 over 0.7 r); 0.5 in 1 is part way
const steep = (x) => (x < 0 ? 0 : x);
const r = 2, sx = 6, sz = 0;
const downhillOf = (g) => { let d = Infinity; for (let k = 0; k < 8; k++) d = Math.min(d, g(sx + Math.cos((k * Math.PI) / 4) * r * 0.7, sz + Math.sin((k * Math.PI) / 4) * r * 0.7)); return d; };
const ySteep = W.seatStone(steep, sx, sz, r, true);
ok(near(ySteep + 0.3 * r, downhillOf(steep), 1e-9), `seatStone: on a 1-in-1 slope it is lowered ${(steep(sx, sz) - ySteep).toFixed(2)}, so a stone drawn 0.3 r up from there has its middle level with the downhill ground`);
const yGentle = W.seatStone(ground, sx, sz, r, true);
ok(yGentle < downhillOf(ground) && yGentle > downhillOf(ground) - 0.3 * r, `seatStone: on a 1-in-2 slope it is lowered part way (${(ground(sx, sz) - yGentle).toFixed(2)})`);
ok(W.seatStone(ground, sx, sz, r, false) === ground(sx, sz), 'seatStone: not bedded, it stands on the ground under its middle');

// 5. ground meeting a structure flush: a slab with top 0.3
const slabTop = 0.3;
const edge = Array.from({ length: 10 }, (_, i) => ({ x: -10 + i, z: 5.5 }));
ok(W.edgeFlush((x, z) => (z > 5 ? 0.3 + 0.01 * Math.sin(x) : 0), edge, slabTop, 0.1).fails.length === 0, 'edgeFlush: ground within 0.1 of the slab passes');
ok(W.edgeFlush((x, z) => (z > 5 ? 0.1 : 0), edge, slabTop, 0.1).fails.length === 10, 'edgeFlush: a 0.2 step at the slab\'s edge fails at every point');

// 6. spacing
ok(W.spacing([{ id: 'a', x: 0, z: 0, r: 2 }, { id: 'b', x: 5, z: 0, r: 2 }], 2.25).length === 1, 'spacing: two houses 5 apart, 2 in radius, need 6.25: fails');
ok(W.spacing([{ id: 'a', x: 0, z: 0, r: 2 }, { id: 'b', x: 7, z: 0, r: 2 }], 2.25).length === 0, 'spacing: 7 apart passes');

// 7. keep-outs: a spot dropped on a path and on a tree is pushed clear of both
const path = { points: [{ x: -20, z: 0 }, { x: 20, z: 0 }], clear: 8 };
const tree = { x: 1, z: 9, r: 2 };
const moved = W.pushOut({ x: 0, z: 1 }, { lines: [path], disks: [tree], room: 2, margin: 1 });
ok(W.toLine(path.points, moved.x, moved.z) >= 10 - 1e-9 && Math.hypot(moved.x - tree.x, moved.z - tree.z) >= 5 - 1e-9,
    `pushOut: (0, 1) moved to (${moved.x.toFixed(2)}, ${moved.z.toFixed(2)}), clear of the path (10) and the tree (5)`);
const onLine = W.pushOut({ x: 3, z: 0 }, { lines: [path] });
ok(near(W.toLine(path.points, onLine.x, onLine.z), 8, 1e-9), 'pushOut: a spot right on the line goes to one side');

// 8. scattering: same seed, same things; a new keep-out removes only what it covers
const bounds = { minX: 0, minZ: 0, maxX: 700, maxZ: 700 };
const make = (rnd) => ({ height: 170 + 180 * rnd(), kind: rnd() < 0.5 ? 'a' : 'b' });
const a1 = W.scatter({ bounds, cell: 70, seed: 7, chance: () => 0.6, make });
const a2 = W.scatter({ bounds, cell: 70, seed: 7, chance: () => 0.6, make });
ok(a1.length > 20 && JSON.stringify(a1) === JSON.stringify(a2), `scatter: the same seed gives the same ${a1.length} things`);
const pond = { x: 350, z: 350, r: 120 };
const kept = (t) => Math.hypot(t.x - pond.x, t.z - pond.z) > pond.r + 10;
const b = W.scatter({ bounds, cell: 70, seed: 7, chance: () => 0.6, make, keep: kept });
const outside = a1.filter(kept);
ok(b.length < a1.length && JSON.stringify(b) === JSON.stringify(outside), `scatter: a new keep-out removed ${a1.length - b.length} and left the other ${b.length} exactly as they were`);
const c = W.scatter({ bounds, cell: 70, seed: 8, chance: () => 0.6, make });
ok(JSON.stringify(c) !== JSON.stringify(a1), 'scatter: another seed gives another layout');

// 9. one hull round a cluster: it covers everything between its members
const left = [{ x: 0, z: 0 }, { x: 6, z: 2 }], right = [{ x: 60, z: 0 }, { x: 66, z: 3 }];
const all = W.hull([...left, ...right].flatMap((p) => W.ring(p, 4)));
const each = [W.hull(left.flatMap((p) => W.ring(p, 4))), W.hull(right.flatMap((p) => W.ring(p, 4)))];
ok(all.inside(33, 1) && !each.some((h) => h.inside(33, 1)), 'hull: one hull round two clusters covers the ground between them; one hull per cluster leaves it open');
let holds = true;
for (const p of left) for (let i = 0; i < 36; i++) { const ang = (i / 36) * 2 * Math.PI; if (!each[0].inside(p.x + Math.sin(ang) * 3.999, p.z + Math.cos(ang) * 3.999)) holds = false; }
ok(holds, 'ring: the 12-point ring pushed out by 1/cos(15 degrees) holds the whole circle');

// 10. the walker's own rule: a gap narrower than the body shuts the way; a thin solid smaller than a cell is missed
const R = 3.6;
const wall = (gap, half = 3) => (x, z) => !(Math.abs(x) < half && Math.abs(z) > gap / 2);
const fitOpts = (walkable, phase = 0) => ({ walkable, bounds: { minX: -40, minZ: -40, maxX: 40, maxZ: 40 }, radius: R, cellFactor: 0.8, phase });
ok(W.walkFit(fitOpts(wall(14)), { x: -20, z: 0 }, { far: { x: 20, z: 0 } }).reached.far === true, 'walkFit: a gap of 14 in a wall 6 thick lets a body of radius 3.6 through');
ok(W.walkFit(fitOpts(wall(5)), { x: -20, z: 0 }, { far: { x: 20, z: 0 } }).reached.far === false, 'walkFit: a gap of 5 (under the body\'s 7.2) shuts the way');
ok(W.walkFit(fitOpts(wall(0, 1)), { x: -20, z: 0 }, { far: { x: 20, z: 0 } }).reached.far === true, `walkFit: a solid wall 2 thick with no gap at all is walked through: it is thinner than a cell (${(R * 0.8).toFixed(2)}), so no cell middle lands in it`);
const post = (rr) => (x, z) => Math.hypot(x - 0.37, z - 0.21) >= rr;
let missed = 0;
for (const phase of [0, 0.37, 0.71]) if (W.walkGrid(fitOpts(post(0.6), phase)).fitsAt(0.37, 0.21)) missed++;
ok(missed >= 1, `walkFit: a solid post of radius 0.6 (cells are ${(R * 0.8).toFixed(2)}) is missed at ${missed} of 3 grid alignments: the walker can stand on it`);
const lean = W.leanOverEdge({ radius: R, cellFactor: 0.8, landCell: 1, trials: 400 });
let caught = 0;
for (const phase of [0, 0.37, 0.71]) if (!W.walkGrid(fitOpts(post(0.6 + lean.padAtLeast), phase)).fitsAt(0.37, 0.21)) caught++;
ok(caught === 3, `walkFit: padded by radius - lean (${lean.padAtLeast.toFixed(2)}), the post is no-walk at every alignment`);

// 11. lean: Riverheart's numbers (radius 0.12 x 30.4, cells 0.8 x radius, the land read on 1-unit squares)
const rh = W.leanOverEdge({ radius: 0.12 * 30.4, cellFactor: 0.8, landCell: 1, trials: 4000 });
ok(rh.worst > 0.5 && rh.worst < 1.2, `leanOverEdge: a walker of radius 3.65 gets its middle within ${rh.worst.toFixed(2)} of a no-walk edge (fix3-land measured about 0.8 on the real grid); pad by ${rh.padAtLeast.toFixed(2)}`);

console.log(`selftest passed (${n} cases)`);
