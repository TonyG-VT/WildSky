#!/usr/bin/env node
// TEST FIXTURE ONLY: builds the mock build (kit/harness/DESIGN.md §11), the harness's hook-conformance stub.
// It is not an example of good work. `npm run build:mock` (in kit/harness/node) writes, next to this file:
//
//   dist/index.html, mock.css, src/*.js   the page (the CSP meta first in the head, /m1-kit/probe.js first)
//   dist/roost-core.mjs                   a copy of kit/roost-core/roost-core.mjs, the roost math it runs
//   dist/world.json                       the world, from kit data: anchors, numbers and the solids
//   dist/m1-report.yaml                   a test report naming the graphics path
//   dist/csp-wide/                        the same build with connect-src * (the csp-wide fault)
//
//   node build.mjs [--out DIR] [--kit-data FILE]
//
// The solids: with the real kit (kit/assets/ and kit/routes/), every collision shape from loadScene
// (node/vis/visible.mjs, DESIGN.md §9.2), as triangles. While kit data is a placeholder there are no
// shapes, so this file makes stand-ins (TEST VALUES), placed from the placeholder ground's nodes
// (fixtures/placeholder/anchors.json) and laid out so the placeholder routes and bot paths work on them.
// Each solid carries the kit's word on whether it moves (kit data colliders[].moves: door, barrel or null)
// and whether the movement measure's sweep walks into it (g14: one of kit/routes/g14.json's solids).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKitData } from '../../node/kitdata/generate.mjs';
import { defaults, fromRepo, repoRel } from '../../node/lib/paths.mjs';
import { FAULT_NAMES } from './src/faults.js';
import { box, bounds, cylinder, heightField } from './src/shapes.js';

const here = dirname(fileURLToPath(import.meta.url));
/** DESIGN.md §11's faults: the page's own (src/faults.js) and csp-wide, which is dist/csp-wide/, a copy of the page. */
export const FAULTS = Object.freeze([...FAULT_NAMES, 'csp-wide']);
export const CSP = "default-src 'self' blob: data:";
export const CSP_WIDE = "default-src 'self' blob: data:; connect-src *";

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

// ---- the placeholder's stand-in solids (TEST VALUES) -------------------------------------------------------

function rotY(p, deg) {
  const r = (deg * Math.PI) / 180;
  return [p[0] * Math.cos(r) + p[2] * Math.sin(r), p[1], -p[0] * Math.sin(r) + p[2] * Math.cos(r)];
}

/** A prop node's world position: place.<prop> applied to the prop's own node (layout.placing). */
function placed(nodes, prop, name) {
  const pl = nodes.ground.nodes[`place.${prop}`];
  const local = nodes.props[prop]?.[name];
  if (!pl || !local) throw new Error(`the placeholder ground has no ${prop} ${name}`);
  const r = rotY(local.p, pl.yaw);
  return [pl.p[0] + r[0], pl.p[1] + r[1], pl.p[2] + r[2]];
}

function standIns(kit, placeholderDir) {
  const nodes = JSON.parse(readFileSync(join(placeholderDir, 'anchors.json'), 'utf8'));
  const A = (id) => kit.anchors[`anchor.${id}`].p;
  const G = (name) => nodes.ground.nodes[name].p;
  const solids = [];
  const add = (id, node, role, tris, extra = {}) => solids.push({ id, node, role, ...extra, tris: tris.map((v) => Math.round(v * 1e6) / 1e6) });

  // The ground: the plateau at y 0 out to the edge points' lines (x 23, z -34) and a west and north edge of
  // this file's own; a terrace to the south-east, between the edge points' lower stretch (z -28 to -12 on
  // x 23) and the ledge just past the jump spots; and a ramp from the plateau down to the terrace along the
  // edge walk (anchor.edge_walk_start to edge_walk_end). The terrace is 1 m down, not the edge points' 3 m:
  // g10-falls walks straight from anchor.grass_far to each edge point, across the terrace's edges both ways,
  // and the player auto-mantles a 1 m ledge (player.movement.auto_mantle_ledge_m, 0.5 to 1.3) but not a 3 m one.
  const xMax = Math.max(...kit.edge_points.map((p) => p[0]));
  const zMin = Math.min(...kit.edge_points.map((p) => p[2]));
  const ewEnd = A('edge_walk_end');
  const lowEdge = kit.edge_points.filter((p) => p[1] < 0);
  const terraceZ0 = Math.min(...lowEdge.map((p) => p[2]));
  const terraceY = -1;
  const ledgeZ = -12.5; // bot.json's jump spots stand at z -12 heading -Z, 0.5 m before this ledge
  const rampTop = -4; // the edge walk's route walks the ramp from z -4 (R4-edge.json)
  const rampBottom = rampTop + ((ewEnd[2] - rampTop) * terraceY) / ewEnd[1]; // at the edge walk's slope, down to the terrace
  const xs = [-40, 14, 21, xMax];
  const zs = [zMin, terraceZ0, ledgeZ, rampBottom, rampTop, 24];
  const top = (i, j) => {
    if (i === 0 || j === 0 || j === 4) return { y: 0 };
    if (j === 1) return { y: terraceY }; // the terrace, below the ledge
    if (i === 1) return { y: 0 }; // the jump spots' shelf, above the ledge
    return j === 2 ? { y: terraceY } : { ramp: [rampBottom, terraceY, rampTop, 0] }; // the edge walk's strip
  };
  add('haven-ground', 'haven-ground.collision', 'ground', heightField(xs, zs, top, -6));
  const outline = [[-40, zMin], [xMax, zMin], [xMax, 24], [-40, 24]];

  // The ground's own wall node (wall.collision).
  const wall = G('wall.collision');
  add('wall', 'wall.collision', 'solid', box(wall[0] - 0.5, wall[0] + 0.5, -0.5, 2.5, wall[2] - 10, wall[2] + 10));

  // The collision post: 0.15 m radius (test_hook.marks[m1:first-play].check), sunk 0.3 m into the ground.
  const post = placed(nodes, 'collision-post', 'collision-post.collision');
  add('collision-post', 'collision-post.collision', 'solid', cylinder(post[0], post[2], 0.15, -0.3, 1.5, 24));

  // The walkable bakery (piece.walk_in), between the roof corners: four walls round the one room, up to 0.1 m
  // under the roof's top, with the door's gap in the wall the door's hinge (kit data bakery.door) stands on,
  // from the hinge toward that wall's middle; the door leaf (door.collision, which moves), standing open into
  // the room against the gap's hinge side; the roof's walkable part, a slab between the corners; the rest of
  // the roof, eaves past the corners on the three sides away from the trellis; the room's floor, flush with
  // the ground; and a box on each piece of furniture's node, a floor pivot (assets.details.marked_nodes).
  // TEST VALUES: the walls 0.2 m thick, the gap 1.1 m wide and 2.2 m high, the leaf 1.1 m wide, 2.1 m high
  // and 5 cm thick, the eaves 0.3 m, and the furniture's sizes.
  const corners = [1, 2, 3, 4].map((k) => placed(nodes, 'bakery', `roof.corner.${k}`));
  const bx0 = Math.min(...corners.map((c) => c[0]));
  const bx1 = Math.max(...corners.map((c) => c[0]));
  const bz0 = Math.min(...corners.map((c) => c[2]));
  const bz1 = Math.max(...corners.map((c) => c[2]));
  const roofY = corners[0][1];
  const wallTop = roofY - 0.1;
  const T = 0.2;
  const DOOR_W = 1.1;
  const DOOR_H = 2.2;
  const hinge = kit.bakery.door.p;
  // the walls, each [axis it stands across, where]: x walls at bx0 and bx1, z walls between them
  const sides = [
    { axis: 0, at: bx0, lo: bx0, hi: bx0 + T },
    { axis: 0, at: bx1, lo: bx1 - T, hi: bx1 },
    { axis: 2, at: bz0, lo: bz0, hi: bz0 + T },
    { axis: 2, at: bz1, lo: bz1 - T, hi: bz1 },
  ];
  const doorSide = sides.reduce((a, b) => (Math.abs(hinge[b.axis] - b.at) < Math.abs(hinge[a.axis] - a.at) ? b : a));
  const alongAxis = doorSide.axis === 0 ? 2 : 0;
  const alongMid = alongAxis === 2 ? (bz0 + bz1) / 2 : (bx0 + bx1) / 2;
  const openDir = Math.sign(alongMid - hinge[alongAxis]) || 1;
  const gap = [Math.min(hinge[alongAxis], hinge[alongAxis] + openDir * DOOR_W), Math.max(hinge[alongAxis], hinge[alongAxis] + openDir * DOOR_W)];
  const wallTris = [];
  for (const w of sides) {
    // along the wall: an x wall runs bz0 to bz1; a z wall runs between the x walls' inner faces
    const span = w.axis === 0 ? [bz0, bz1] : [bx0 + T, bx1 - T];
    const piece = (a0, a1, y0, y1) => (w.axis === 0 ? box(w.lo, w.hi, y0, y1, a0, a1) : box(a0, a1, y0, y1, w.lo, w.hi));
    if (w !== doorSide) wallTris.push(...piece(span[0], span[1], -0.5, wallTop));
    else wallTris.push(...piece(span[0], gap[0], -0.5, wallTop), ...piece(gap[1], span[1], -0.5, wallTop), ...piece(gap[0], gap[1], DOOR_H, wallTop));
  }
  add('bakery-walls', 'bakery-walls.collision', 'solid', wallTris);
  {
    // the leaf: from the hinge into the room, across the wall, on the far side of the hinge from the gap
    const inward = doorSide.at === (doorSide.axis === 0 ? bx0 : bz0) ? 1 : -1;
    const a = [hinge[doorSide.axis], hinge[doorSide.axis] + inward * DOOR_W];
    const b = [hinge[alongAxis] - openDir * 0.05, hinge[alongAxis]];
    const [x, z] = doorSide.axis === 0 ? [a, b] : [b, a];
    add('door', 'door.collision', 'solid', box(Math.min(...x), Math.max(...x), 0, DOOR_H - 0.1, Math.min(...z), Math.max(...z)));
  }
  add('bakery-roof', 'bakery-roof.collision', 'solid', box(bx0, bx1, wallTop, roofY, bz0, bz1));

  // The trellis: a 0.1 m panel on the wall it stands against, 1.2 m wide about anchor.trellis_bottom, up to
  // just under anchor.trellis_top. It faces away from the wall (toward the yard).
  const tb = A('trellis_bottom');
  const tt = A('trellis_top');
  const into = [Math.sign(tt[0] - tb[0]), Math.sign(tt[2] - tb[2])]; // walking into it climbs (bot.ts, into)
  if (into[1] !== 0 || into[0] === 0) throw new Error('the stand-in trellis expects anchor.trellis_top straight along -X or +X of the bottom');
  const face = into[0] < 0 ? bx1 + 0.1 : bx0 - 0.1; // the panel's outer face
  const wallFace = into[0] < 0 ? bx1 : bx0;
  const trellis = { face, wall: wallFace, into, z0: tb[2] - 0.6, z1: tb[2] + 0.6, y0: tb[1], y1: tt[1], top: tt, bottom: tb };
  add('trellis', 'trellis.collision', 'trellis', box(Math.min(face, wallFace), Math.max(face, wallFace), 0, tt[1], trellis.z0, trellis.z1));

  {
    const E = 0.3;
    const eaves = [];
    if (wallFace !== bx0) eaves.push(...box(bx0 - E, bx0, wallTop, roofY, bz0 - E, bz1 + E));
    if (wallFace !== bx1) eaves.push(...box(bx1, bx1 + E, wallTop, roofY, bz0 - E, bz1 + E));
    eaves.push(...box(bx0, bx1, wallTop, roofY, bz0 - E, bz0), ...box(bx0, bx1, wallTop, roofY, bz1, bz1 + E));
    add('bakery-roof-rest', 'bakery-roof-rest.collision', 'solid', eaves);
  }
  add('bakery-floor', 'bakery-floor.collision', 'solid', box(bx0 + T, bx1 - T, -0.3, 0, bz0 + T, bz1 - T));
  // half width, height and half depth in the bakery's own frame, turned with place.bakery (a quarter turn
  // at a time)
  const FURNITURE = { oven: [0.4, 1.4, 0.4], counter: [0.7, 0.9, 0.3], shelves: [0.2, 1.8, 0.6], table: [0.3, 0.75, 0.45] };
  const turn = (((nodes.ground.nodes['place.bakery'].yaw % 360) + 360) % 360) / 90;
  if (!Number.isInteger(turn)) throw new Error('the stand-in furniture expects place.bakery turned a quarter turn at a time');
  for (const [name, [hx, h, hz]] of Object.entries(FURNITURE)) {
    const c = placed(nodes, 'bakery', `bakery-${name}.collision`);
    const [ex, ez] = turn % 2 ? [hz, hx] : [hx, hz];
    add(`bakery-${name}`, `bakery-${name}.collision`, 'solid', box(c[0] - ex, c[0] + ex, c[1], c[1] + h, c[2] - ez, c[2] + ez));
  }

  // The yard (piece.walk_in.yard), between the trellis's wall and anchor.yard_gate: paving flush with the
  // ground, enclosed by a low wall 0.8 m high, with the one gate gap at the gate's node, the wall's middle
  // line through it. TEST VALUES: the wall 0.2 m thick, the gap 1.6 m wide (the kit's "about 1.5 m": at 1.5 m
  // the placeholder's walks through it would pass 8 cm from the gap's side), and the yard 0.5 m past the
  // bakery on the far side from the trellis and 1.5 m on the trellis's side, where the followers wait while
  // the player is up the trellis (piece.js, gearlings.following).
  const gate = A('yard_gate');
  const YT = 0.2;
  const YH = 0.8;
  const GAP = 1.6;
  const back = wallFace + (into[0] < 0 ? -T : T); // the bakery wall's inner face, the yard's back line
  const gateWall = [gate[0] - YT / 2, gate[0] + YT / 2];
  const zIn = [bz0 - 0.5, bz1 + 1.5];
  const gz = [gate[2] - GAP / 2, gate[2] + GAP / 2];
  const yx = into[0] < 0 ? [wallFace, gateWall[1]] : [gateWall[0], wallFace]; // the paving, out to the gate wall's far face
  const sx = into[0] < 0 ? [back, gateWall[0]] : [gateWall[1], back]; // the side walls, from the back line to the gate wall
  add('bakery-yard', 'bakery-yard.collision', 'solid', box(yx[0], yx[1], -0.3, 0, zIn[0] - YT, zIn[1] + YT));
  add('bakery-yard-wall', 'bakery-yard-wall.collision', 'solid', [
    ...box(gateWall[0], gateWall[1], -0.2, YH, zIn[0] - YT, gz[0]),
    ...box(gateWall[0], gateWall[1], -0.2, YH, gz[1], zIn[1] + YT),
    ...box(sx[0], sx[1], -0.2, YH, zIn[0] - YT, zIn[0]),
    ...box(sx[0], sx[1], -0.2, YH, zIn[1], zIn[1] + YT),
    // closing the yard's back past the bakery's corners
    ...box(Math.min(back, wallFace), Math.max(back, wallFace), -0.2, YH, zIn[0], bz0),
    ...box(Math.min(back, wallFace), Math.max(back, wallFace), -0.2, YH, bz1, zIn[1]),
  ]);

  // The roost frame: two posts and a top beam behind the perch spots, open between (a player behind the
  // roost still shows through it).
  const spots = kit.perch_spots;
  const sx0 = Math.min(...spots.map((s) => s[0])) - 0.42;
  const sx1 = Math.max(...spots.map((s) => s[0])) + 0.42;
  const sz = Math.min(...spots.map((s) => s[2])) - 0.26;
  const syTop = Math.max(...spots.map((s) => s[1]));
  add('roost-frame', 'roost-frame.collision', 'solid', [
    ...box(sx0 - 0.12, sx0, -0.3, syTop + 0.7, sz - 0.12, sz),
    ...box(sx1, sx1 + 0.12, -0.3, syTop + 0.7, sz - 0.12, sz),
    ...box(sx0 - 0.12, sx1 + 0.12, syTop + 0.58, syTop + 0.7, sz - 0.12, sz),
  ]);
  // A perch at each perch spot (perch.collision): a 0.44 m shelf whose top is the spot.
  const perchBoxes = spots.map((s) => [s[0] - 0.22, s[0] + 0.22, s[1] - 0.06, s[1], s[2] - 0.22, s[2] + 0.22]);
  perchBoxes.forEach((b, i) => add(kit.ids.perches[i], 'perch.collision', 'perch', box(...b)));

  // The chalk board, its front face 5 mm behind its tally-area and number-area nodes.
  const ta = placed(nodes, 'chalk-board', 'tally-area');
  const na = placed(nodes, 'chalk-board', 'number-area');
  const cb = G('place.chalk-board');
  const front = ta[2] - 0.005;
  add('chalk-board', 'chalk-board.collision', 'solid', [
    ...box(cb[0] - 0.65, cb[0] + 0.65, 0.6, 1.6, front - 0.075, front),
    ...box(cb[0] - 0.6, cb[0] - 0.54, -0.2, 0.6, front - 0.07, front - 0.01),
    ...box(cb[0] + 0.54, cb[0] + 0.6, -0.2, 0.6, front - 0.07, front - 0.01),
  ]);

  // The dock: the placeholder's place.dock sits on the island's edge and its crane node lies past it, so a
  // dock at those nodes would turn falls at the edge points there into walks (a spec gap). The stand-in's
  // deck stays on the island, between the barrel's corner and the edge, with low rails along both sides
  // (low enough to step over: gates G14 calls them "the dock's low rails" and leaves them off its sweep).
  const barrel = A('barrel');
  const dk = G('place.dock');
  const dx0 = barrel[0] + 0.8;
  const dx1 = Math.min(dk[0], xMax);
  const dz0 = barrel[2] + 0.8;
  const dz1 = dk[2] + 1.4;
  add('dock-deck', 'dock-deck.collision', 'solid', box(dx0, dx1, -0.3, 0.05, dz0, dz1));
  add('dock-rails', 'dock-rails.collision', 'solid', [...box(dx0, dx1, 0.05, 0.28, dz1 - 0.1, dz1), ...box(dx0 + 1, dx1, 0.05, 0.28, dz0, dz0 + 0.1)]);

  // The islet, out of reach.
  const islet = G('place.islet');
  add('islet', 'islet.collision', 'solid', box(islet[0] - 3, islet[0] + 3, islet[1] - 2, islet[1], islet[2] - 3, islet[2] + 3));

  const roof = { x0: bx0, x1: bx1, z0: bz0, z1: bz1, y: roofY };
  const tallyArea = { centre: ta, w: 0.6, h: 0.3 }; // TEST VALUES: the placeholder has no area mesh
  const numberArea = { centre: na, w: 0.3, h: 0.2 };
  marked(kit, solids);
  return { solids, outline, trellis, roof, tallyArea, numberArea, barrel: { at: barrel, r: 0.4, h: 0.9 }, perchBoxes, gearlingBox: GEARLING_BOX, standIns: true };
}

/**
 * Marks each solid with moves (kit data colliders[].moves for its node: door, barrel or null) and g14
 * (whether kit/routes/g14.json lists it among the movement measure's solids).
 */
function marked(kit, solids) {
  const moves = new Map(kit.colliders.map((c) => [c.node, c.moves]));
  const g14File = kit.route_files?.g14 ? JSON.parse(readFileSync(fromRepo(kit.route_files.g14), 'utf8')) : { solids: [] };
  const g14 = new Set(g14File.solids.map((s) => s.id));
  for (const s of solids) {
    s.moves = moves.get(s.node) ?? null;
    s.g14 = g14.has(s.id);
  }
}

// TEST VALUES: the Gearling stand-in, a knee-high box on its feet (kit.shapes.gearlings is empty for the
// placeholder); the e2e visibility checks use the same box.
const GEARLING_BOX = Object.freeze({ lo: [-0.12, 0, -0.12], hi: [0.12, 0.3, 0.12] });

/** The real kit's shapes, through the report unit's loadScene (DESIGN.md §9.2). Not run yet: no kit/assets/. */
async function realShapes(kit, assetsDir) {
  const { loadScene } = await import('../../node/vis/visible.mjs');
  const scene = loadScene(kit, assetsDir);
  const per = new Map();
  for (let i = 0; i * 9 < scene.bvh.tris.length; i++) {
    const k = scene.bvh.objects[i];
    if (!per.has(k)) per.set(k, []);
    const t = per.get(k);
    for (let c = 0; c < 9; c++) t.push(scene.bvh.tris[i * 9 + c]);
  }
  const solids = [];
  for (const [k, tris] of per) {
    const o = scene.objects[k];
    const role = o.kind === 'perch' ? 'perch' : /haven-ground/.test(o.id) ? 'ground' : o.id === 'trellis' ? 'trellis' : o.id === 'barrel' ? 'barrel' : 'solid';
    solids.push({ id: o.id, node: o.id, role, tris: tris.map((v) => Math.round(v * 1e6) / 1e6) });
  }
  marked(kit, solids);
  const tb = kit.anchors['anchor.trellis_bottom'].p;
  const tt = kit.anchors['anchor.trellis_top'].p;
  const tr = solids.find((s) => s.role === 'trellis');
  const b = tr ? bounds(tr.tris) : { lo: [tb[0] - 0.1, 0, tb[2] - 0.6], hi: [tb[0], tt[1], tb[2] + 0.6] };
  const into = [Math.sign(tt[0] - tb[0]), Math.sign(tt[2] - tb[2])];
  const trellis = { face: into[0] < 0 ? b.hi[0] : b.lo[0], wall: into[0] < 0 ? b.lo[0] : b.hi[0], into, z0: b.lo[2], z1: b.hi[2], y0: tb[1], y1: tt[1], top: tt, bottom: tb };
  const bak = solids.find((s) => /bakery/.test(s.id));
  const bb = bak ? bounds(bak.tris) : { lo: [tt[0] - 4, 0, tt[2] - 2], hi: [tt[0], tt[1] + 0.1, tt[2] + 2] };
  const pts = kit.edge_points;
  return {
    solids,
    outline: pts.map((p) => [p[0], p[2]]),
    trellis,
    roof: { x0: bb.lo[0], x1: bb.hi[0], z0: bb.lo[2], z1: bb.hi[2], y: bb.hi[1] },
    tallyArea: { centre: kit.anchors['anchor.chalk_board'].p, w: 0.6, h: 0.3 },
    numberArea: { centre: kit.anchors['anchor.chalk_board'].p, w: 0.3, h: 0.2 },
    barrel: { at: kit.anchors['anchor.barrel'].p, r: 0.4, h: 0.9 },
    perchBoxes: scene.perches.map((p) => [p.lo[0], p.hi[0], p.lo[1], p.hi[1], p.lo[2], p.hi[2]]),
    gearlingBox: GEARLING_BOX, // the kit's Gearling shapes would replace it once they are in (not done yet)
    standIns: false,
  };
}

// ---- the build -----------------------------------------------------------------------------------------------

export async function buildMock({ out = join(here, 'dist'), kitDataPath = null } = {}) {
  let kit;
  if (kitDataPath) kit = JSON.parse(readFileSync(kitDataPath, 'utf8'));
  else {
    const r = await generateKitData();
    if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message ?? JSON.stringify(e)).join('; ')}`);
    kit = r.data;
  }
  const d = defaults();
  const parts = kit.placeholder ? standIns(kit, resolve(d.placeholder)) : await realShapes(kit, resolve(d.assets));
  const kitText = JSON.stringify(kit);
  const world = {
    format: 'm1-mock-world/1',
    about: 'TEST FIXTURE ONLY: the mock build\'s world (kit/harness/DESIGN.md §11), made from kit data by fixtures/mock-build/build.mjs. While kit data is a placeholder, the solids are TEST VALUES stand-ins named after the kit\'s collision nodes.',
    placeholder: kit.placeholder,
    stand_ins: parts.standIns,
    kit_sha256: createHash('sha256').update(kitText).digest('hex'),
    hook_version: kit.hook_version,
    title: kit.title,
    start_background: kit.start_background,
    n: kit.n,
    ids: kit.ids,
    inputs: kit.inputs,
    setups: kit.setups,
    anchors: kit.anchors,
    perch_spots: kit.perch_spots,
    edge_points: kit.edge_points,
    sound_ms: kit.sound_ms,
    shapes: { player: kit.shapes.player, tassel: kit.shapes.tassel, rafi: kit.shapes.rafi },
    outline: parts.outline,
    trellis: parts.trellis,
    roof: parts.roof,
    tally_area: parts.tallyArea,
    number_area: parts.numberArea,
    barrel: parts.barrel,
    perch_boxes: parts.perchBoxes,
    gearling_box: parts.gearlingBox,
    faults: FAULTS,
    solids: parts.solids,
  };

  rmSync(out, { recursive: true, force: true });
  const write = (dir, csp) => {
    mkdirSync(join(dir, 'src'), { recursive: true });
    const html = readFileSync(join(here, 'index.html'), 'utf8');
    if (!html.includes(`content="${CSP}"`)) throw new Error('index.html has lost its CSP meta tag');
    writeFileSync(join(dir, 'index.html'), html.replace(`content="${CSP}"`, `content="${csp}"`));
    cpSync(join(here, 'mock.css'), join(dir, 'mock.css'));
    cpSync(join(here, 'src'), join(dir, 'src'), { recursive: true });
    cpSync(fromRepo('kit/roost-core/roost-core.mjs'), join(dir, 'roost-core.mjs'));
    writeFileSync(join(dir, 'world.json'), `${JSON.stringify(world)}\n`);
    writeFileSync(join(dir, 'm1-report.yaml'), report(csp));
  };
  write(out, CSP);
  write(join(out, 'csp-wide'), CSP_WIDE);
  return { out, world };
}

function report(csp) {
  return [
    '# TEST FIXTURE ONLY: the mock build\'s test report (kit/harness/DESIGN.md §11). It names the graphics',
    '# path the mock draws through, for the harness\'s own checks (G4). It is not a team\'s report.',
    'test_fixture: true',
    'build:',
    '  engine: none (the harness\'s mock build, hand-written WebGPU with a WebGL2 fallback)',
    '  graphics_api:',
    '    chrome: WebGPU',
    '    safari: WebGPU',
    '  folder: kit/harness/fixtures/mock-build/dist',
    '  command: npm run build:mock (in kit/harness/node)',
    `  csp: "${csp}"`,
    '  csp_exceptions: []',
    '',
  ].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(arg('--out', join(here, 'dist')));
  const kitDataPath = arg('--kit-data');
  const r = await buildMock({ out, kitDataPath });
  const n = r.world.solids.reduce((s, x) => s + x.tris.length / 9, 0);
  console.log(`mock build: ${repoRel(r.out) ?? r.out} (${r.world.placeholder ? 'placeholder kit, stand-in solids' : 'real kit'}; ${r.world.solids.length} solids, ${n} triangles)`);
}
