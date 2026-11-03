// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's world. world.json, which build.mjs writes
// from the kit data (the anchors, ids, numbers, lines and the collision shapes, or their TEST VALUES stand-ins
// while the kit is a placeholder); the collision world the player and the camera use; and what is drawn:
// the solids as flat-shaded boxes once per device, and every frame the player, Rafi, Tassel, the Gearlings,
// the barrel, the perches' glow and the tally, each where state() says it is. The faults that take collisions
// away are marked FAULT where they act. Not an example of good work: it exists so the harness has a build to
// prove itself on.

import { CollisionWorld } from './collide.js';
import { MeshBuilder } from './gpu.js';
import * as SH from './shapes.js';
import { dirOf } from './util.js';

/** world.json, next to the page. */
export async function loadWorld() {
  const res = await fetch(new URL('../world.json', import.meta.url), { cache: 'no-store' });
  return res.json();
}

export const anchorOf = (world, id) => world.anchors[`anchor.${id}`].p;

/** The collision world: every solid but the barrel (the piece keeps the barrel's own shape as it moves). */
export function makeCollisions(world, faults) {
  const coll = new CollisionWorld(world.solids.filter((s) => s.role !== 'barrel'));
  if (faults.has('walk-through')) coll.off.add('collision-post'); // FAULT walk-through: the post has no collision
  if (faults.has('fall-through')) {
    // FAULT fall-through: no ground collision within 1 m of anchor.grass_near
    const g = anchorOf(world, 'grass_near');
    coll.skipGroundNear = { x: g[0], z: g[2], r: 1 };
  }
  return coll;
}

// ---- what is drawn -------------------------------------------------------------------------------------------

const ROLE_COLOUR = { ground: [0.42, 0.6, 0.36], perch: [0.58, 0.42, 0.26], trellis: [0.72, 0.56, 0.2], barrel: [0.52, 0.34, 0.2] };
const ID_COLOUR = {
  wall: [0.56, 0.56, 0.6],
  'collision-post': [0.86, 0.46, 0.2],
  'bakery-walls': [0.82, 0.72, 0.56],
  'bakery-roof': [0.62, 0.3, 0.25],
  'bakery-yard': [0.62, 0.62, 0.6],
  'bakery-yard-wall': [0.5, 0.5, 0.52],
  'roost-frame': [0.4, 0.28, 0.18],
  'chalk-board': [0.16, 0.2, 0.18],
  islet: [0.4, 0.55, 0.35],
};
const GROUP_COLOUR = { home: [0.95, 0.75, 0.3], roof: [0.9, 0.45, 0.6], barrel: [0.6, 0.85, 0.95], 'long-grass': [0.55, 0.9, 0.45] };

/** The solids' vertices, uploaded once per device. */
export function staticMesh(world) {
  const mb = new MeshBuilder(1 << 15);
  for (const s of world.solids) {
    if (s.role === 'barrel') continue;
    mb.tris(s.tris, ID_COLOUR[s.id] ?? ROLE_COLOUR[s.role] ?? (s.id.startsWith('dock') ? [0.5, 0.38, 0.25] : [0.6, 0.6, 0.6]));
  }
  return mb.view().slice();
}

function boxAt(mb, c, lo, hi, color) {
  mb.tris(SH.box(c[0] + lo[0], c[0] + hi[0], c[1] + lo[1], c[1] + hi[1], c[2] + lo[2], c[2] + hi[2]), color);
}

/** The seven segments of a digit, as [x0, y0, x1, y1] in a 1 × 2 cell. */
const SEGMENTS = { a: [0, 1.85, 1, 2], b: [0.85, 1, 1, 2], c: [0.85, 0, 1, 1], d: [0, 0, 1, 0.15], e: [0, 0, 0.15, 1], f: [0, 1, 0.15, 2], g: [0, 0.925, 1, 1.075] };
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];

/**
 * The moving parts of one frame, drawn where state s says they are: the player (a cylinder of the capsule's
 * size, with a nose for its facing), Rafi, Tassel's bead and tail, the Gearlings, the barrel (its collision
 * shape, upright or tipped), the empty perches' glow, the tally marks and the number under them, and the help
 * scaffold. W is the piece's world state.
 */
export function drawMovers(mb, s, { world, coll, W }) {
  const shapes = world.shapes;
  const groupOf = (id) => Object.entries(world.ids.groups).find(([, l]) => l.includes(id))?.[0] ?? 'home';
  const GB = world.gearling_box;
  const p = s.player.position;
  mb.tris(SH.cylinder(p[0], p[2], shapes.player.r, p[1], p[1] + shapes.player.h, 12), [0.25, 0.4, 0.85]);
  const [fx, fz] = dirOf(s.player.facing);
  boxAt(mb, [p[0] + fx * 0.27, p[1] + 0.9, p[2] + fz * 0.27], [-0.06, 0, -0.06], [0.06, 0.12, 0.06], [0.1, 0.1, 0.2]);
  const rafi = anchorOf(world, 'rafi');
  mb.tris(SH.cylinder(rafi[0], rafi[2], shapes.rafi.r, rafi[1], rafi[1] + shapes.rafi.h, 12), [0.55, 0.35, 0.7]);
  const t = s.tassel.position;
  boxAt(mb, t, [-0.06, -0.06, -0.06], [0.06, 0.06, 0.06], [1, 0.85, 0.2]);
  const tail = s.tassel.tail;
  for (let k = 1; k <= 4; k++) boxAt(mb, [t[0] + tail[0] * 0.07 * k, t[1] + tail[1] * 0.07 * k, t[2] + tail[2] * 0.07 * k], [-0.02, -0.02, -0.02], [0.02, 0.02, 0.02], [1, 0.6, 0.1]);
  for (const g of s.gearlings) boxAt(mb, g.position, GB.lo, GB.hi, GROUP_COLOUR[groupOf(g.id)]);
  const barrel = coll.dynamic.get('barrel');
  if (barrel) mb.tris(barrel.tris, ROLE_COLOUR.barrel);
  world.perch_boxes.forEach((b, i) => {
    if (!s.perches[i].glowing) return;
    const y = b[3] + 0.004;
    mb.quad([b[0] + 0.04, y, b[4] + 0.04], [b[1] - 0.04, y, b[4] + 0.04], [b[1] - 0.04, y, b[5] - 0.04], [b[0] + 0.04, y, b[5] - 0.04], [1, 0.95, 0.55]);
  });
  for (const m of s.tally.drawn) mb.quad(m.corners[0], m.corners[1], m.corners[2], m.corners[3], [0.96, 0.96, 0.92]);
  const na = world.number_area;
  const digits = String(s.tally.number);
  const cw = 0.07;
  const ch = 0.07;
  digits.split('').forEach((d, k) => {
    const x0 = na.centre[0] - (digits.length * (cw + 0.03)) / 2 + k * (cw + 0.03);
    const y0 = na.centre[1] - ch;
    const z = na.centre[2];
    for (const seg of DIGITS[Number(d)] ?? '') {
      const [a, b, c, e] = SEGMENTS[seg];
      mb.quad([x0 + a * cw, y0 + b * ch, z], [x0 + c * cw, y0 + b * ch, z], [x0 + c * cw, y0 + e * ch, z], [x0 + a * cw, y0 + e * ch, z], [0.96, 0.96, 0.92]);
    }
  });
  // the help scaffold (level 4): a ring of short posts round the goal Tassel shows
  if (W.helpOn && W.tassel.helpAt) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      boxAt(mb, [W.tassel.helpAt[0] + Math.sin(a) * 0.8, 0, W.tassel.helpAt[2] + Math.cos(a) * 0.8], [-0.03, 0, -0.03], [0.03, 0.05, 0.03], [1, 1, 1]);
    }
  }
}
