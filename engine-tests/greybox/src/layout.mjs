// layout.mjs: Highwind Haven at game size, as plain data and parts (no engine). The demo's island: the ground and
// its rim, the way in from the dock (the plank gap, the crates, the grassy bank), Rafi's roost, Plum's bakery and
// its trellis, the long grass, the square with Bea's market and scale, Orin's clock tower, Lio's map room, the
// houses, the walls and gates, the windmill's hill with the mill, its water wheel, the spring, Mara's scaffold, the
// channel across the island and the long fall over the north rim.
//
// Where each size comes from (every one traced; "choice" marks this job's own, for the lead):
// - The frame and the roost corner: the built M1 piece (aetherwild/art/3d/m1/world/world.json, ASSEMBLY.md): the
//   roost at the origin, the bakery at place.bakery, the trellis at place.trellis, the dock at place.dock, the
//   chalk board, the long grass, the walls' lines, the gates' places (the look-art town map, tools/look/town_map.mjs).
// - Where the rest of the town stands: the town map (tools/look/town_map.mjs, the look5-windmill version with the
//   water) and the passed village pictures (~/ai-runs/aetherwild-demo/look/island-refs/, "I approve the images of
//   the village", 2026-12-06): an island about 150 m across, the hill about 12 m above the town at the north-west,
//   the water along the north side and over the north rim, the dock on the east edge, at least twenty houses.
// - The way in: the passed dock and way-in drawings (03a to 03c): a boardwalk about 2 m wide and 4 m long over a
//   notch in the rim with a gap of about 0.8 m, three crate steps 0.6 m each up to the rise's top at 1.8 m, a grassy
//   bank of about 30 degrees down to the path.
// - The square, stalls, scale and well, the houses (four kinds), the map room: the passed drawings' words
//   (island-refs work/codex-square, codex-houses-*, codex-maproom prompts).
// - The clock tower: 30 m to the roof's tip, 5 m wide, clock faces 3 m across at 20.5 m ("Yes, make it 30 m" and
//   "pass", 2026-12-06).
// - The windmill: the passed flat views (look5-windmill, "Yes those look good"): about 16 m to the finial, 8 m
//   across at its foot, sails about 9 m, a water wheel about 7 m across on the side facing the town, the spring on a
//   mound behind the wheel with its brass rim level with the wheel's top, a flume onto the wheel, the scaffold on the
//   other side, two decks and a ladder.
// - The movement ranges every walkable shape keeps to: the M1 kit's (step 0.3 m, slopes to 35 degrees, ledges to
//   climb onto 0.5 to 1.335 m, drops to 4 m, a jump 0.8 m high), as the movement proof (engine-tests/movement) ran.
import {
    C, part, box, block, prism, cyl, cone, ellipsoid, hull, wall, wedge, movePart, tf, inside, edgeDistance,
    clipToRect, earcut2, outlineFrom, fixWinding, boxFaces, DEG, openCurve, softRamp,
} from './geom.mjs';

// ------------------------------------------------------------------------------------------------ the island
/** The island's rim, control points [x, z, sharp]: the town map's outline, with the bay round the dock's spur. */
export const OUTLINE_CTRL = [
    [25, -38], [27, -12], [24.6, -1.5], [24.4, 6, 1], [19, 6, 1], [19, 20, 1], [23.6, 20, 1], [23.2, 27],
    [22, 38], [8, 57], [-20, 65], [-55, 63], [-88, 51], [-110, 27], [-119, -4], [-113, -37], [-97, -63],
    [-70, -78], [-40, -73], [-18, -58], [2, -45],
];
export const OUTLINE = outlineFrom(OUTLINE_CTRL, 0.5);

/** The dock's spur: a block of rock in the bay, joined to the island only by the boardwalk (and the pier). */
export const SPUR = { x0: 21, x1: 25, z0: 10.5, z1: 15.5, y: 0 };
/** The windmill's hill: its middle, the flat top's radius and height, and where its slope reaches the town. */
export const HILL = { c: [-86, -48], top: 9.5, h: 12, foot: 34, k0: 0.12, k1: 0.04 };
/** The M1 bank on the east rim, north of the dock (world.json layout.bank). */
export const BANK = { x0: 11, x1: 22, drop: 3, z0: -36, z1: -3 };

const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

/** The ground's height at (x, z): the town at 0, the windmill's hill, the M1 bank. */
export function groundHeight(x, z) {
    let h = 0;
    // the hill: a flat top, then a slope of about 26 degrees with rounded shoulders down to the town
    const r = Math.hypot(x - HILL.c[0], z - HILL.c[1]);
    const s = (HILL.foot - r) / (HILL.foot - HILL.top);
    if (s > -HILL.k0) h = Math.max(h, HILL.h * softRamp(s, HILL.k0, HILL.k1));
    // the M1 bank: the ground steps down 3 m toward the east rim (falls toward +X), fading at its ends
    if (x > BANK.x0 && z > BANK.z0 - 4 && z < BANK.z1 + 4) {
        const w = smooth((z - (BANK.z0 - 4)) / 4) * smooth(((BANK.z1 + 4) - z) / 4);
        h -= BANK.drop * smooth((x - BANK.x0) / (BANK.x1 - BANK.x0)) * w;
    }
    return h;
}

/** The ground as one closed-top triangle mesh over the outline (1 m cells, clipped at the rim), with the cliff
 * skirt down from the rim. */
export function groundParts() {
    const parts = [];
    const cell = 1;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of OUTLINE) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    x0 = Math.floor(x0); z0 = Math.floor(z0);
    const faces = [];
    for (let x = x0; x < x1; x += cell) for (let z = z0; z < z1; z += cell) {
        const corners = [[x, z], [x + cell, z], [x + cell, z + cell], [x, z + cell]];
        const ins = corners.map(([a, b]) => inside(OUTLINE, a, b));
        let poly;
        if (ins.every(Boolean) && edgeDistance(OUTLINE, x + cell / 2, z + cell / 2) > cell) poly = corners;
        else if (!ins.some(Boolean) && !inside(OUTLINE, x + cell / 2, z + cell / 2) && edgeDistance(OUTLINE, x + cell / 2, z + cell / 2) > cell) continue;
        else poly = clipToRect(OUTLINE, x, z, x + cell, z + cell);
        if (poly.length < 3) continue;
        for (const [a, b, c] of earcut2(poly)) {
            const [pa, pb, pc] = [poly[a], poly[b], poly[c]];
            // skip slivers the rim's clipping leaves (no area: no normal)
            if (Math.abs((pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])) < 1e-7) continue;
            const P = [pa, pb, pc].map(([px, pz]) => [px, groundHeight(px, pz), pz]);
            faces.push(upward(P));
        }
    }
    parts.push(part('haven.ground', faces, { col: 'trimesh', tag: 'ground', colour: C.grass, place: 'island' }));
    // the cliff below the rim: a skirt 6 m deep, then the rock underside to its point about 110 m down
    const skirt = [], under = [];
    const tip = [-38, -110, 2];
    const n = OUTLINE.length;
    for (let i = 0; i < n; i++) {
        const [ax, az] = OUTLINE[i], [bx, bz] = OUTLINE[(i + 1) % n];
        const ha = groundHeight(ax, az), hb = groundHeight(bx, bz);
        skirt.push([[ax, ha, az], [ax, ha - 6, az], [bx, hb - 6, bz], [bx, hb, bz]]);
        under.push([[ax, ha - 6, az], [tip[0], tip[1], tip[2]], [bx, hb - 6, bz]]);
    }
    parts.push(part('haven.cliff', outwardSkirt(skirt), { col: 'trimesh', tag: 'wall', colour: C.rock, place: 'island' }));
    parts.push(part('haven.underside', outwardSkirt(under), { col: null, tag: 'decor', colour: C.rock, place: 'island' }));
    return parts;
}
function upward(tri) {
    const [a, b, c] = tri;
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    return ny >= 0 ? tri : [a, c, b];
}
function outwardSkirt(faces) {
    // the outline's own winding decides which side is out: test one face against the island's middle
    const mid = [-46, 0, 0];
    return faces.map((f) => {
        const e1 = [f[1][0] - f[0][0], f[1][1] - f[0][1], f[1][2] - f[0][2]];
        const e2 = [f[2][0] - f[0][0], f[2][1] - f[0][1], f[2][2] - f[0][2]];
        const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const out = [f[0][0] - mid[0], 0, f[0][2] - mid[2]];
        return n[0] * out[0] + n[2] * out[2] < 0 ? f.slice().reverse() : f;
    });
}

// ------------------------------------------------------------------------------------------------ the way in
// From the pier's land end on the spur: west over the boardwalk (its gap above the notch), the landing, three
// crate steps up against the rise's retaining face, the rise's flat top, and the grassy bank down to the path.
export const WAY = {
    z0: 12, z1: 14,                                  // the boardwalk's width (2 m), on the pier's line
    board: { x0: 18, x1: 22, y: 0, gap: [19.6, 20.4], rail: 12.0 },
    notch: { x0: 19, x1: 21 },                       // the cleft between the island and the spur
    landing: { x0: 15.9, x1: 19 },
    crates: [{ x0: 14.7, x1: 15.9, top: 0.6 }, { x0: 13.5, x1: 14.7, top: 1.2 }, { x0: 12.3, x1: 13.5, top: 1.8 }],
    cratesZ: [12, 14],
    rise: { top: 1.8, x0: 10.3, x1: 12.3, z0: 9, z1: 17 },
    arms: { n: [9, 11], s: [15, 17], x1: 19 },
    bank: { deg: 27, foot: 0 },
};
WAY.bank.x0 = WAY.rise.x0 - (WAY.rise.top - WAY.bank.foot) / Math.tan(WAY.bank.deg * DEG);

export function wayInParts() {
    const P = [];
    const W = WAY;
    const opt = (o) => ({ place: 'way-in', ...o });
    // the spur: rock under the pier's land end
    P.push(box('way.spur', [SPUR.x0, -2.0, SPUR.z0], [SPUR.x1, SPUR.y, SPUR.z1], opt({ tag: 'ground', colour: C.grass })));
    P.push(part('way.spur.rock', fixWinding(hullFacesOf([[SPUR.x0, -2, SPUR.z0], [SPUR.x1, -2, SPUR.z0], [SPUR.x1, -2, SPUR.z1], [SPUR.x0, -2, SPUR.z1], [23, -14, 13]])), opt({ col: null, tag: 'decor', colour: C.rock })));
    // the boardwalk: two lengths of planks with the gap between, over the notch; a low rail on its north side
    const t = 0.1;
    P.push(box('way.boardwalk.west', [W.board.x0, -t, W.z0], [W.board.gap[0], 0, W.z1], opt({ tag: 'ground', colour: C.wood })));
    P.push(box('way.boardwalk.east', [W.board.gap[1], -t, W.z0], [W.board.x1, 0, W.z1], opt({ tag: 'ground', colour: C.wood })));
    P.push(box('way.boardwalk.rail', [W.board.x0, 0, W.board.rail - 0.06], [W.board.x1, 0.9, W.board.rail], opt({ tag: 'thin', group: 'thin', colour: C.woodDark })));
    for (const x of [W.board.x0, W.board.gap[0] - 0.06, W.board.gap[1], W.board.x1 - 0.06]) P.push(box(`way.boardwalk.post.${x.toFixed(1)}`, [x, -1.2, W.board.rail - 0.08], [x + 0.08, 0.95, W.board.rail + 0.02], opt({ tag: 'thin', group: 'thin', colour: C.woodDark })));
    // the plank that hangs into the notch (drawn only)
    P.push(part('way.boardwalk.hanging-plank', movePart({ faces: boxFaces([-0.1, -1.1, -0.02], [0.1, 0, 0.02]) }, tf({ pos: [W.board.gap[0] + 0.05, -0.05, 13.6], yaw: 0, tiltZ: 18 })).faces, opt({ col: null, tag: 'decor', colour: C.wood })));
    // the crates, three steps up against the rise
    W.crates.forEach((c, i) => P.push(box(`way.crate.${i + 1}`, [c.x0, 0, W.cratesZ[0]], [c.x1, c.top, W.cratesZ[1]], opt({ tag: 'ground', colour: C.wood }))));
    // the rise: its flat top, two arms round the landing (retaining faces 1.8 m, too high to climb), the bank
    const R = W.rise;
    P.push(box('way.rise.top', [R.x0, -0.5, R.z0], [R.x1, R.top, R.z1], opt({ tag: 'ground', colour: C.grassDark })));
    P.push(box('way.rise.arm-north', [R.x1, -0.5, W.arms.n[0]], [W.arms.x1, R.top, W.arms.n[1]], opt({ tag: 'ground', colour: C.grassDark })));
    P.push(box('way.rise.arm-south', [R.x1, -0.5, W.arms.s[0]], [W.arms.x1, R.top, W.arms.s[1]], opt({ tag: 'ground', colour: C.grassDark })));
    P.push(wedge('way.bank', [[W.bank.x0, W.bank.foot, R.z0], [W.bank.x0, W.bank.foot, R.z1]], [[R.x0, R.top, R.z0], [R.x0, R.top, R.z1]], -0.5, opt({ tag: 'slide', colour: C.slide })));
    return P;
}
function hullFacesOf(points) { return hull('tmp', points).faces; }

// ------------------------------------------------------------------------------------------------ the dock
/** The pier, at the built dock's place (place.dock [24, 0, 13], yaw 90): its deck 1.027 m up, 2.8 m wide. */
export const PIER = { x0: 25, x1: 30.62, z0: 11.6, z1: 14.4, top: 1.027, stairs: { x0: 24.0, x1: 25.0, z0: 12.05, z1: 13.95, rises: 4 } };
export function dockParts() {
    const P = [];
    const D = PIER;
    const opt = (o) => ({ place: 'dock', ...o });
    P.push(box('dock.deck', [D.x0, D.top - 0.15, D.z0], [D.x1, D.top, D.z1], opt({ tag: 'ground', colour: C.wood })));
    // the stairs down to the spur: four rises of a quarter metre (the built dock's)
    const rise = D.top / D.stairs.rises, run = (D.stairs.x1 - D.stairs.x0) / (D.stairs.rises - 1);
    for (let k = 1; k < D.stairs.rises; k++) {
        const x0 = D.stairs.x0 + (k - 1) * run;
        P.push(box(`dock.stair.${k}`, [x0, 0, D.stairs.z0], [D.stairs.x1, k * rise, D.stairs.z1], opt({ tag: 'ground', colour: C.wood })));
    }
    // low kerbs along the sides and the far end (0.25 m: stepped over, as the built dock's)
    P.push(box('dock.kerb.south', [D.x0, D.top, D.z1 - 0.12], [D.x1, D.top + 0.25, D.z1], opt({ tag: 'thin', group: 'thin', colour: C.woodDark })));
    P.push(box('dock.kerb.end', [D.x1 - 0.12, D.top, D.z0], [D.x1, D.top + 0.25, D.z1], opt({ tag: 'thin', group: 'thin', colour: C.woodDark })));
    // mooring posts, the lamp post and the crane (the crane on the south side, its boom out over the drop)
    // at the deck's corners (the barrel stands 1.3 m in from the land end: the way past it stays 1 m wide)
    for (const [x, z, i] of [[25.17, 11.77, 1], [25.17, 14.23, 2], [30.45, 11.77, 3], [30.45, 14.23, 4]]) P.push(cyl(`dock.mooring-post.${i}`, x, z, 0.15, D.top, D.top + 1.0, opt({ tag: 'wall', colour: C.brass }), { sides: 12 }));
    P.push(cyl('dock.lamp-post', 27.6, 14.28, 0.08, D.top, D.top + 2.8, opt({ tag: 'thin', group: 'thin', colour: C.woodDark }), { sides: 8 }));
    P.push(cyl('dock.crane.post', 29.6, 14.0, 0.18, D.top, D.top + 3.4, opt({ tag: 'wall', colour: C.woodDark }), { sides: 10 }));
    P.push(part('dock.crane.boom', movePart({ faces: boxFaces([0, -0.1, -0.1], [3.2, 0.1, 0.1]) }, tf({ pos: [29.6, D.top + 3.1, 14.0], yaw: -53, tiltZ: 14 })).faces, opt({ col: null, tag: 'decor', colour: C.woodDark })));
    // cargo by the crane: a crate, two sacks, a coil of rope
    P.push(box('dock.cargo.crate', [28.4, D.top, 13.3], [29.1, D.top + 0.7, 14.1], opt({ tag: 'wall', colour: C.wood })));
    P.push(cyl('dock.cargo.rope', 27.6, 13.9, 0.32, D.top, D.top + 0.22, opt({ tag: 'thin', group: 'thin', colour: C.canvas }), { sides: 12 }));
    // the pier's legs and stone piers down the cliff (drawn only)
    for (const x of [26.2, 28.4, 30.4]) for (const z of [11.8, 14.2]) P.push(box(`dock.leg.${x}.${z}`, [x - 0.12, -6, z - 0.12], [x + 0.12, D.top - 0.15, z + 0.12], opt({ col: null, tag: 'decor', colour: C.woodDark })));
    return P;
}

// ------------------------------------------------------------------------------------------------ walls and gates
// Low stone walls between the parts ("low stone walls and gates between the parts", the passed island words), on
// the built roost corner's wall lines, with its two gates. 1.2 m tall and 0.5 m thick: too high to step or jump over
// (the jump lifts the feet 0.8 m) and too thin on top to climb onto.
export const WALLS = {
    h: 1.2, t: 0.5,
    west: { x: -38.3, z0: -44, z1: 20.3, gate: [7.6, 11.4] },
    south: { z: 20.3, x0: -38.3, x1: 18.4, gate: [-1.6, 1.6] },
};
export function wallParts() {
    const P = [], W = WALLS;
    const opt = (o) => ({ place: 'walls', tag: 'wall', colour: C.stone, ...o });
    // each run: a wall 1.0 m tall with a pitched stone coping to 1.25 m (too steep to stand on, too high to jump)
    const run = (name, a, b) => {
        P.push(wall(name, a, b, W.t, -0.3, 1.0, opt()));
        const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), nx = -dz / L * (W.t / 2 + 0.05), nz = dx / L * (W.t / 2 + 0.05);
        P.push(hull(`${name}.coping`, [[a[0] + nx, 1.0, a[1] + nz], [b[0] + nx, 1.0, b[1] + nz], [a[0] - nx, 1.0, a[1] - nz], [b[0] - nx, 1.0, b[1] - nz], [a[0], 1.0 + W.t / 2 + 0.05, a[1]], [b[0], 1.0 + W.t / 2 + 0.05, b[1]]], opt({ colour: C.stoneDark })));
    };
    run('wall.west.north', [W.west.x, W.west.z0], [W.west.x, W.west.gate[0]]);
    run('wall.west.south', [W.west.x, W.west.gate[1]], [W.west.x, W.west.z1 + W.t / 2]);
    run('wall.south.west', [W.south.x0, W.south.z], [W.south.gate[0], W.south.z]);
    run('wall.south.east', [W.south.gate[1], W.south.z], [W.south.x1, W.south.z]);
    for (const [x, z, n] of [[W.west.x, W.west.gate[0], 'west-gate.north'], [W.west.x, W.west.gate[1], 'west-gate.south'], [W.south.gate[0], W.south.z, 'south-gate.west'], [W.south.gate[1], W.south.z, 'south-gate.east']]) {
        P.push(block(`wall.pillar.${n}`, [x, -0.3, z], [0.7, 1.9, 0.7], 0, opt()));
    }
    return P;
}

// ------------------------------------------------------------------------------------------------ the roost corner
export const ROOST = {
    plaza: { x0: -5.5, x1: 5.5, z0: -5, z1: 4.2 },
    deck: { x0: -2.3, x1: 2.3, z0: -1.6, z1: 1.0 },
    longGrass: { x0: -10, x1: 10, z0: -27.5, z1: -12.5, r: 3 },
    rafi: [2.6, 0, 0.6],
};
/** Paths (drawn on the ground; they don't change how it collides). */
export const PATHS = [
    { name: 'path.roost-south-gate', w: 2.0, pts: [[0, 4.2], [0, 12], [0, 20.3], [-2, 30], [-14, 38], [-34, 36], [-49, 27]] },
    { name: 'path.roost-bakery', w: 2.0, pts: [[-5.5, 0.6], [-9, 1.4], [-13.2, 0.7], [-17.2, 0]] },
    { name: 'path.roost-way-in', w: 2.0, pts: [[5.2, 3.2], [6.4, 7.6], [WAY.bank.x0 - 0.4, 13]] },
    { name: 'path.roost-long-grass', w: 2.0, pts: [[-0.4, -5], [-1.0, -8.5], [-0.3, -12.5]] },
    { name: 'path.bakery-square', w: 2.4, pts: [[-6, 3.5], [-17, 8], [-27, 9.5], [-38.3, 9.5], [-49, 10]] },
    { name: 'path.square-hill', w: 2.0, pts: [[-75, -1], [-70, -10], [-67, -20], [-73, -30], [-81, -37], [-86, -42.6]] },
    { name: 'path.square-bridge', w: 2.0, pts: [[-79, 15], [-95, 14], [-108, 8], [-115, 3]] },
    { name: 'path.square-maproom', w: 2.0, pts: [[-63, 25], [-63, 27.5]] },
];

export function roostParts(built) {
    const P = [];
    const opt = (o) => ({ place: 'roost', ...o });
    // the deck the roost stands on (flush with the plaza: drawn, the ground carries it)
    const R = ROOST;
    P.push(box('roost.deck', [R.deck.x0, -0.05, R.deck.z0], [R.deck.x1, 0.01, R.deck.z1], opt({ col: null, tag: 'decor', colour: C.deck })));
    // the built roost frame and chalk board, from their own collision (exact)
    P.push(...builtParts(built, 'aw-roost-frame', { pos: [0, 0, 0], yaw: 0 }, 'roost', C.builtWood));
    P.push(...builtParts(built, 'aw-chalk-board', { pos: [3.6, 0, 0.2], yaw: -15 }, 'roost', C.stoneDark));
    // the new top beam with the cover on its roller, and the bell bar on it (the passed roost drawing's suggestions)
    P.push(box('roost.top-beam', [-1.95, 1.62, -0.42], [1.95, 1.76, -0.26], opt({ tag: 'wall', colour: C.wood })));
    P.push(box('roost.cover-roller', [-1.8, 1.50, -0.27], [1.8, 1.60, -0.17], opt({ col: null, tag: 'decor', colour: C.canvas })));
    P.push(box('roost.bell-bar', [-1.8, 1.76, -0.37], [1.8, 1.80, -0.31], opt({ col: null, tag: 'decor', colour: C.brass })));
    for (let i = 0; i < 10; i++) {
        const x = -1.62 + i * 0.34 + (i >= 5 ? 0.08 : 0) - 0.04;
        P.push(cone(`roost.bell.${String(i + 1).padStart(2, '0')}`, x, -0.34, 0.06, 1.62, 1.76, opt({ col: null, tag: 'decor', colour: C.brass }), 10));
    }
    return P;
}

/** A built piece's collision shapes, placed, as grey parts (each collides as its own hull, as the drop-in spec says
 * its pieces are made). */
export function builtParts(built, id, pose, place, colour, { only = null, skip = null, rename = (n) => n, edit = null } = {}) {
    const piece = built.pieces[id];
    if (!piece) throw new Error(`no built piece ${id}`);
    const f = tf(pose);
    const out = [];
    for (const c of piece.colliders) {
        if (only && !only(c.name)) continue;
        if (skip && skip(c.name)) continue;
        let tris = c.tris;
        if (edit) tris = edit(c.name, tris) ?? tris;
        const faces = tris.map((t) => t.map(f));
        out.push(part(rename(c.name.replace(/\.collision$/, '')), faces, { place, colour, tag: 'wall', col: 'hull', from: `${id}@${piece.version}` }));
    }
    return out;
}
/** A built piece's marker, placed: { pos, yaw }. */
export function builtMarker(built, id, name, pose) {
    const m = built.pieces[id].markers[name];
    if (!m) throw new Error(`${id} has no marker ${name}`);
    const f = tf(pose);
    const fwd = [m.m[8], m.m[9], m.m[10]];
    const p = f(m.pos);
    const fw = f([m.pos[0] + fwd[0], m.pos[1] + fwd[1], m.pos[2] + fwd[2]]);
    const yaw = Math.atan2(fw[0] - p[0], fw[2] - p[2]) / DEG;
    return { pos: p, yaw };
}

// ------------------------------------------------------------------------------------------------ the bakery
export const BAKERY = { place: { pos: [-17, 0, 0], yaw: 90 }, trellis: { pos: [-20.79, 0.03, -2.6], yaw: 90 } };
/** Turns the bakery's door leaf open (+88 degrees about its hinge, inward: the built file's own rule). */
function openDoor(built) {
    const hinge = built.pieces['aw-bakery'].markers['bakery.door'].pos;
    const a = 88 * DEG, c = Math.cos(a), s = Math.sin(a);
    return (name, tris) => name !== 'bakery.door.collision' ? null : tris.map((t) => t.map(([x, y, z]) => {
        const dx = x - hinge[0], dz = z - hinge[2];
        return [hinge[0] + dx * c + dz * s, y, hinge[2] - dx * s + dz * c];
    }));
}
export function bakeryParts(built) {
    const P = [];
    const tagOf = (n) => /roof_part/.test(n) ? 'roof' : /floor|yard|door_step|threshold/.test(n) ? 'ground' : 'wall';
    const parts = builtParts(built, 'aw-bakery', BAKERY.place, 'bakery', C.built, { edit: openDoor(built) });
    for (const p of parts) { p.tag = tagOf(p.name); if (/roof|ridge|chimney/.test(p.name) && !/roof_part/.test(p.name)) p.colour = C.roof; if (/door/.test(p.name)) p.colour = C.woodDark; }
    P.push(...parts);
    const tr = builtParts(built, 'aw-trellis', BAKERY.trellis, 'bakery', C.brass);
    for (const p of tr) p.tag = p.name === 'trellis' ? 'trellis' : 'trellis-rail';
    P.push(...tr);
    return P;
}

// ------------------------------------------------------------------------------------------------ the long grass
export function longGrassParts() {
    const G = ROOST.longGrass;
    const pts = [];
    const r = G.r;
    const corners = [[G.x1 - r, G.z1 - r, 0], [G.x0 + r, G.z1 - r, 90], [G.x0 + r, G.z0 + r, 180], [G.x1 - r, G.z0 + r, 270]];
    for (const [cx, cz, a0] of corners) for (let k = 0; k <= 6; k++) { const a = (a0 + k * 15) * DEG; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    return [prism('grass.long', pts, 0.0, 0.55, { col: null, tag: 'decor', colour: C.longGrass, opacity: 0.45, place: 'long-grass' })];
}

// ------------------------------------------------------------------------------------------------ the square
export const SQUARE = { x0: -79, x1: -49, z0: -1, z1: 25 };
export const BEA = { stall: { x0: -65.5, x1: -62.5, z0: -1, z1: 0.6 }, scale: [-64, 0, 3.6], spot: [-62.4, 0, 3.4] };
export function squareParts() {
    const P = [];
    const opt = (o) => ({ place: 'square', ...o });
    // Bea's stall: 3 m wide, 1.6 m deep, 2.6 m tall, its back against the house behind it; counter at 0.9 m
    const S = BEA.stall;
    P.push(...stall('square.bea-stall', S.x0, S.x1, S.z0, S.z1, C.awning, opt));
    P.push(...stall('square.cloth-stall', -58.6, -56.1, 0.2, 1.8, C.cloth, opt));
    P.push(...stall('square.flower-stall', -71.6, -69.1, 0.2, 1.8, C.flower, opt));
    // Bea's balance scale: a post 1.6 m tall, a beam 1.2 m long, two pans (tipped: the left one lower)
    const [sx, , sz] = BEA.scale;
    P.push(cyl('square.scale.post', sx, sz, 0.1, 0, 1.6, opt({ tag: 'wall', colour: C.wood }), { sides: 10 }));
    P.push(cyl('square.scale.foot', sx, sz, 0.32, 0, 0.18, opt({ tag: 'wall', colour: C.brass }), { sides: 12 }));
    P.push(part('square.scale.beam', movePart({ faces: boxFaces([-0.6, -0.03, -0.03], [0.6, 0.03, 0.03]) }, tf({ pos: [sx, 1.58, sz], tiltZ: -9 })).faces, opt({ col: null, tag: 'decor', colour: C.brass })));
    P.push(cyl('square.scale.pan-left', sx - 0.59, sz, 0.22, 0.95, 1.0, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 12 }));
    P.push(cyl('square.scale.pan-right', sx + 0.59, sz, 0.22, 1.13, 1.18, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 12 }));
    // the well: 1.4 m across, 0.8 m tall, a little tiled roof on two posts; a keep-out over its opening
    P.push(...well(-56, 17, opt));
    // lamp posts at the square's corners and bunting between them (bunting drawn only, overhead)
    for (const [x, z, n] of [[-78, 0, 'nw'], [-50, 0, 'ne'], [-78, 24, 'sw'], [-50, 24, 'se']]) P.push(cyl(`square.lamp.${n}`, x, z, 0.08, 0, 3.2, opt({ tag: 'thin', group: 'thin', colour: C.woodDark }), { sides: 8 }));
    for (const [a, b, n] of [[[-78, 0], [-50, 24], 1], [[-50, 0], [-78, 24], 2]]) P.push(part(`square.bunting.${n}`, wall('tmp', a, b, 0.02, 3.6, 3.75).faces, opt({ col: null, tag: 'decor', colour: C.awning })));
    return P;
}
function stall(name, x0, x1, z0, z1, awning, opt) {
    const P = [];
    // the counter at the front (0.9 m) with goods behind on shelves: its top too shallow to stand on
    P.push(box(`${name}.counter`, [x0, 0, z1 - 0.5], [x1, 0.9, z1], opt({ tag: 'wall', colour: C.wood })));
    P.push(box(`${name}.shelves`, [x0, 0, z0], [x1, 1.6, z0 + 0.45], opt({ tag: 'wall', colour: C.woodDark })));
    for (const [x, z, k] of [[x0, z1, 1], [x1 - 0.12, z1, 2], [x0, z0, 3], [x1 - 0.12, z0, 4]]) P.push(box(`${name}.post.${k}`, [x, 0, z - (k <= 2 ? 0.12 : 0)], [x + 0.12, 2.5, z + (k <= 2 ? 0 : 0.12)], opt({ tag: 'thin', group: 'thin', colour: C.woodDark })));
    P.push(hull(`${name}.awning`, [[x0 - 0.2, 2.6, z0], [x1 + 0.2, 2.6, z0], [x0 - 0.2, 2.25, z1 + 0.5], [x1 + 0.2, 2.25, z1 + 0.5], [x0 - 0.2, 2.55, z0], [x1 + 0.2, 2.55, z0], [x0 - 0.2, 2.2, z1 + 0.5], [x1 + 0.2, 2.2, z1 + 0.5]], opt({ col: null, tag: 'decor', colour: awning })));
    return P;
}
function well(x, z, opt) {
    const P = [];
    const sides = 16;
    for (let i = 0; i < sides; i++) {
        const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
        const ro = 0.7, ri = 0.48;
        const q = [[x + Math.cos(a0) * ro, z + Math.sin(a0) * ro], [x + Math.cos(a1) * ro, z + Math.sin(a1) * ro], [x + Math.cos(a1) * ri, z + Math.sin(a1) * ri], [x + Math.cos(a0) * ri, z + Math.sin(a0) * ri]];
        P.push(prism(`square.well.wall.${String(i + 1).padStart(2, '0')}`, q, 0, 0.8, opt({ tag: 'wall', colour: C.stone })));
    }
    P.push(cyl('square.well.keep-out', x, z, 0.5, 0.8, 6.0, opt({ draw: false, tag: 'keep-out', group: 'thin', colour: C.keepIn }), { sides: 12 }));
    P.push(cyl('square.well.water', x, z, 0.48, -0.6, -0.55, opt({ col: null, tag: 'decor', colour: C.water }), { sides: 16 }));
    for (const dx of [-0.62, 0.62]) P.push(box(`square.well.post.${dx > 0 ? 'east' : 'west'}`, [x + dx - 0.06, 0.8, z - 0.06], [x + dx + 0.06, 2.3, z + 0.06], opt({ tag: 'thin', group: 'thin', colour: C.woodDark })));
    P.push(hull('square.well.roof', [[x - 0.9, 2.2, z - 0.7], [x + 0.9, 2.2, z - 0.7], [x - 0.9, 2.2, z + 0.7], [x + 0.9, 2.2, z + 0.7], [x - 0.9, 2.75, z], [x + 0.9, 2.75, z]], opt({ col: null, tag: 'decor', colour: C.roof })));
    return P;
}

// ------------------------------------------------------------------------------------------------ the clock tower
// 30 m to the roof's tip, 5 m wide; clock faces about 3 m across with their middles at 20.5 m; the bell loft 22.6
// to 25.6 m; the spire to 30 m; the weathervane to 31.6 m (the clock-tower-30m job's measured boards, passed). Its
// door (shut) faces the square; the workshop shed against its right side seen from the square (north).
export const TOWER = { c: [-84.75, 8.75], w: 5, h: 30, clock: 20.5, door: 'east' };
export function towerParts() {
    const P = [];
    const opt = (o) => ({ place: 'clock-tower', ...o });
    const [cx, cz] = TOWER.c, h = TOWER.w / 2;
    P.push(box('tower.body', [cx - h, -0.3, cz - h], [cx + h, 22.6, cz + h], opt({ tag: 'wall', colour: C.stone })));
    P.push(box('tower.loft-floor', [cx - h, 22.6, cz - h], [cx + h, 22.9, cz + h], opt({ col: null, tag: 'decor', colour: C.stoneDark })));
    for (const [dx, dz, n] of [[-h, -h, 1], [h - 0.5, -h, 2], [-h, h - 0.5, 3], [h - 0.5, h - 0.5, 4]]) P.push(box(`tower.loft-pier.${n}`, [cx + dx, 22.9, cz + dz], [cx + dx + 0.5, 25.6, cz + dz + 0.5], opt({ col: null, tag: 'decor', colour: C.stone })));
    P.push(box('tower.loft-roof', [cx - h - 0.2, 25.6, cz - h - 0.2], [cx + h + 0.2, 25.9, cz + h + 0.2], opt({ col: null, tag: 'decor', colour: C.stoneDark })));
    P.push(hull('tower.spire', [[cx - h, 25.9, cz - h], [cx + h, 25.9, cz - h], [cx - h, 25.9, cz + h], [cx + h, 25.9, cz + h], [cx, 30, cz]], opt({ col: null, tag: 'decor', colour: C.roof })));
    P.push(cyl('tower.weathervane', cx, cz, 0.04, 30, 31.6, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 6 }));
    // the four clock faces, 3 m across, middles at 20.5 m
    for (const [nx, nz, n] of [[1, 0, 'east'], [-1, 0, 'west'], [0, 1, 'south'], [0, -1, 'north']]) {
        const f = cyl(`tower.clock.${n}`, 0, 0, 1.5, 0, 0.08, opt({ col: null, tag: 'decor', colour: C.canvas }), { sides: 24 });
        const yaw = Math.atan2(nx, nz) / DEG;
        P.push(movePart(f, (p) => tf({ pos: [cx + nx * (h + 0.0), TOWER.clock, cz + nz * (h + 0.0)], yaw })([p[0], p[2], p[1]])));
    }
    // the door (shut) on the square side, and the brass rungs up the south-east corner (to look at, not to climb)
    P.push(box('tower.door', [cx + h, 0, cz - 0.7], [cx + h + 0.08, 2.4, cz + 0.7], opt({ col: null, tag: 'decor', colour: C.woodDark })));
    for (let k = 0; k < 20; k++) P.push(box(`tower.rung.${String(k + 1).padStart(2, '0')}`, [cx + h, 2.5 + k * 0.9, cz + h - 0.5], [cx + h + 0.05, 2.53 + k * 0.9, cz + h], opt({ col: null, tag: 'decor', colour: C.brass })));
    // the workshop shed against its north side, its front (door shut, lit window) to the square
    P.push(box('tower.workshop', [cx - h + 0.3, -0.3, cz - h - 4], [cx + h - 0.3, 3.0, cz - h], opt({ tag: 'wall', colour: C.wood })));
    P.push(hull('tower.workshop.roof', [[cx - h + 0.1, 3.0, cz - h - 4.2], [cx + h - 0.1, 3.0, cz - h - 4.2], [cx - h + 0.1, 3.6, cz - h], [cx + h - 0.1, 3.6, cz - h], [cx - h + 0.1, 3.15, cz - h - 4.2], [cx + h - 0.1, 3.15, cz - h - 4.2], [cx - h + 0.1, 3.75, cz - h], [cx + h - 0.1, 3.75, cz - h]], opt({ col: null, tag: 'decor', colour: C.roof })));
    P.push(box('tower.workshop.window', [cx + h - 0.3, 1.0, cz - h - 3.2], [cx + h - 0.24, 2.0, cz - h - 2.2], opt({ col: null, tag: 'decor', colour: C.window })));
    // Orin's cart of spare bells
    P.push(box('tower.bell-cart', [cx + h + 1.2, 0, cz + 2.6], [cx + h + 2.8, 0.95, cz + 3.6], opt({ tag: 'wall', colour: C.wood })));
    return P;
}

// ------------------------------------------------------------------------------------------------ Lio's map room
export const MAPROOM = { c: [-63, 30.5], w: 7, d: 6, h: 9, door: 'north' };
export function mapRoomParts() {
    const P = [];
    const opt = (o) => ({ place: 'map-room', ...o });
    const [cx, cz] = MAPROOM.c, hw = MAPROOM.w / 2, hd = MAPROOM.d / 2;
    P.push(box('maproom.body', [cx - hw, -0.3, cz - hd], [cx + hw, 5.6, cz + hd], opt({ tag: 'wall', colour: C.stone })));
    P.push(hull('maproom.roof', [[cx - hw - 0.3, 5.6, cz - hd - 0.3], [cx + hw + 0.3, 5.6, cz - hd - 0.3], [cx - hw - 0.3, 5.6, cz + hd + 0.3], [cx + hw + 0.3, 5.6, cz + hd + 0.3], [cx - hw - 0.3, 9, cz], [cx + hw + 0.3, 9, cz]], opt({ col: null, tag: 'decor', colour: C.roof })));
    P.push(cyl('maproom.lookout', cx + 1.8, cz, 0.9, 7.2, 10.2, opt({ col: null, tag: 'decor', colour: C.stone }), { sides: 14 }));
    P.push(cone('maproom.lookout.roof', cx + 1.8, cz, 1.15, 10.2, 11.4, opt({ col: null, tag: 'decor', colour: C.roof }), 14));
    // the round window (2.2 m) on the front gable, warmly lit, and the shut door under it
    P.push(movePart(cyl('maproom.round-window', 0, 0, 1.1, 0, 0.06, opt({ col: null, tag: 'decor', colour: C.window }), { sides: 20 }), (p) => [cx + p[0], 6.6 + p[2], cz - hd - 0.06 + p[1]]));
    P.push(box('maproom.door', [cx - 0.6, 0, cz - hd - 0.08], [cx + 0.6, 2.3, cz - hd], opt({ col: null, tag: 'decor', colour: C.woodDark })));
    P.push(box('maproom.step', [cx - 0.9, 0, cz - hd - 0.6], [cx + 0.9, 0.15, cz - hd], opt({ tag: 'ground', colour: C.stone })));
    return P;
}

// ------------------------------------------------------------------------------------------------ the houses
// The four kinds from the passed drawings: A the cottage (7 x 5 m, one storey, eaves near head height), B the timber
// house (5 x 6 m, 8.5 m to its ridge), C the round house (5 m across, a cone roof), D the balcony house (8 x 6 m, two
// storeys). Doors shut, windows lit. Where each stands: the town map's eight, Bea's house behind her stall, and more
// over the west and south (at least twenty, the passed island words); each faces its nearest way (choice).
export const HOUSES = [
    { id: 'house.01', kind: 'D', x: -64, z: -4.0, door: 0, doorOff: 2.9, note: "Bea's house: her stall is built against its front, its door beside the stall" },
    { id: 'house.02', kind: 'B', x: -54, z: -9.5, door: 0 },
    { id: 'house.03', kind: 'A', x: -45.5, z: -8.5, door: 0 },
    { id: 'house.04', kind: 'A', x: -45, z: -20, door: 90 },
    { id: 'house.05', kind: 'B', x: -55, z: -18, door: 0 },
    { id: 'house.06', kind: 'C', x: -86, z: 39, door: 180 },
    { id: 'house.07', kind: 'D', x: -92, z: 26.5, door: 90 },
    { id: 'house.08', kind: 'C', x: -78, z: 33.5, door: 180 },
    { id: 'house.09', kind: 'B', x: -52, z: 36, door: 180 },
    { id: 'house.10', kind: 'A', x: -24, z: 43.5, door: 180 },
    { id: 'house.11', kind: 'D', x: -8.3, z: 47.3, door: 180 },
    { id: 'house.12', kind: 'C', x: -106, z: -6, door: 90 },
    { id: 'house.13', kind: 'A', x: -106, z: 22, door: 90 },
    { id: 'house.14', kind: 'B', x: -97, z: 41, door: 45 },
    { id: 'house.15', kind: 'A', x: -70, z: 45, door: 180 },
    { id: 'house.16', kind: 'C', x: -57, z: 51, door: 180 },
    { id: 'house.17', kind: 'D', x: -40, z: 50, door: 180 },
    { id: 'house.18', kind: 'B', x: -18, z: 29, door: -90 },
    { id: 'house.19', kind: 'A', x: -27, z: 27.5, door: 180 },
    { id: 'house.20', kind: 'C', x: 6, z: 42, door: -135 },
    { id: 'house.21', kind: 'D', x: -97, z: -2, door: 90 },
    { id: 'house.22', kind: 'B', x: -22, z: -52, door: 180 },
    { id: 'house.23', kind: 'A', x: -30, z: 16, door: 180 },
];
export const HOUSE_KINDS = {
    A: { w: 7, d: 5, eaves: 2.3, ridge: 5.2 },
    B: { w: 5, d: 6, eaves: 5.4, ridge: 8.5 },
    C: { r: 2.5, eaves: 4.2, ridge: 7.4 },
    D: { w: 8, d: 6, eaves: 5.6, ridge: 8.6 },
};
export function houseParts() {
    const P = [];
    for (const H of HOUSES) {
        const K = HOUSE_KINDS[H.kind];
        const opt = (o) => ({ place: H.id, ...o });
        const f = tf({ pos: [H.x, 0, H.z], yaw: H.door });
        if (H.kind === 'C') {
            P.push(cyl(`${H.id}.body`, H.x, H.z, K.r, -0.3, K.eaves, opt({ tag: 'wall', colour: C.stone }), { sides: 18 }));
            P.push(cone(`${H.id}.roof`, H.x, H.z, K.r + 0.4, K.eaves, K.ridge, opt({ col: null, tag: 'decor', colour: C.roof }), 18));
            P.push(movePart(part(`${H.id}.door`, boxFaces([-0.5, 0, K.r - 0.02], [0.5, 2.1, K.r + 0.06]), opt({ col: null, tag: 'decor', colour: C.woodDark })), f));
            P.push(movePart(part(`${H.id}.window`, boxFaces([0.9, 1.1, K.r - 0.25], [1.5, 1.8, K.r + 0.04]), opt({ col: null, tag: 'decor', colour: C.window })), f));
            continue;
        }
        const hw = K.w / 2, hd = K.d / 2;
        // the door is on the house's +Z face (its front), turned to face H.door
        P.push(movePart(part(`${H.id}.body`, boxFaces([-hw, -0.3, -hd], [hw, K.eaves, hd]), opt({ tag: 'wall', colour: H.kind === 'A' ? C.stone : C.plaster })), f));
        const roofPts = [[-hw - 0.4, K.eaves, -hd - 0.4], [hw + 0.4, K.eaves, -hd - 0.4], [-hw - 0.4, K.eaves, hd + 0.4], [hw + 0.4, K.eaves, hd + 0.4], [-hw - 0.4, K.ridge, 0], [hw + 0.4, K.ridge, 0]];
        P.push(movePart(hull(`${H.id}.roof`, roofPts, opt({ col: null, tag: 'decor', colour: C.roof })), f));
        const dOff = H.doorOff ?? 0;
        P.push(movePart(part(`${H.id}.door`, boxFaces([dOff - 0.5, 0, hd - 0.02], [dOff + 0.5, 2.1, hd + 0.06]), opt({ col: null, tag: 'decor', colour: C.woodDark })), f));
        for (const wx of [-hw + 1.2, hw - 1.6].filter((wx2) => Math.abs(wx2 + 0.3 - dOff) > 0.9)) P.push(movePart(part(`${H.id}.window.${wx < 0 ? 'left' : 'right'}`, boxFaces([wx, 1.1, hd - 0.02], [wx + 0.6, 1.8, hd + 0.05]), opt({ col: null, tag: 'decor', colour: C.window })), f));
        if (H.kind !== 'A') for (const wx of [-hw + 1.0, hw - 1.8]) P.push(movePart(part(`${H.id}.window.up-${wx < 0 ? 'left' : 'right'}`, boxFaces([wx, 3.4, hd - 0.02], [wx + 0.8, 4.4, hd + 0.05]), opt({ col: null, tag: 'decor', colour: C.window })), f));
        P.push(movePart(part(`${H.id}.chimney`, boxFaces([hw - 1.4, K.eaves, -0.4], [hw - 0.7, K.ridge + 0.8, 0.3]), opt({ col: null, tag: 'decor', colour: C.stoneDark })), f));
    }
    return P;
}
/** Where a house's door is (its front middle, on the ground). */
export function houseDoor(H) {
    const K = HOUSE_KINDS[H.kind];
    const d = H.kind === 'C' ? K.r : K.d / 2;
    const f = tf({ pos: [H.x, 0, H.z], yaw: H.door });
    const o = H.doorOff ?? 0;
    return { door: f([o, 0, d]), front: f([o, 0, d + 1.2]), yaw: H.door + 180 };
}

// ------------------------------------------------------------------------------------------------ the windmill
// On the hill's flat top. Its door faces south (toward the town); the water wheel on its east side (the side facing
// the town, the passed calls); the spring on a mound behind the wheel (north-east), its brass rim level with the
// wheel's top, a flume from it onto the wheel; the scaffold on the west side. The tower leans a little (drawn only).
export const MILL = {
    c: HILL.c, base: HILL.h, r0: 4.0, rEave: 2.7, eave: 12.6, finial: 16.0, stone: 4.0,
    door: { w: 1.2, h: 2.2 },
    hub: { up: 13.2, out: 3.4 }, sail: { len: 9.0, w: 1.8, turn: 20 },
    wheel: { r: 3.5, w: 0.9, axleUp: 3.3 },
    spring: { c: [HILL.c[0] + 6, HILL.c[1] - 6.6], r: 1.5, rimUp: 6.9, mound: 4.6 },
    scaffold: { x0: HILL.c[0] - 7.8, x1: HILL.c[0] - 4.0, z0: HILL.c[1] - 2.4, z1: HILL.c[1] + 2.4, decks: [3.0, 6.0] },
    lean: 2.5,
};
MILL.wheel.c = [MILL.c[0] + MILL.r0 + 0.65 + MILL.wheel.w / 2, MILL.base + MILL.wheel.axleUp, MILL.c[1] + 0.5];
export function millParts() {
    const P = [];
    const opt = (o) => ({ place: 'windmill', ...o });
    const [cx, cz] = MILL.c, y0 = MILL.base;
    // the tower: stone below, oak above (a frustum), its cap of tiles; it collides as an upright frustum
    P.push(cyl('mill.tower.stone', cx, cz, MILL.r0, y0 - 0.5, y0 + MILL.stone, opt({ tag: 'wall', colour: C.stone }), { r1: MILL.r0 - 0.3, sides: 24 }));
    const lean = (p) => tf({ pos: [0, 0, 0], tiltZ: -MILL.lean })([p[0] - cx, p[1] - y0, p[2] - cz]).map((v, k) => v + [cx, y0, cz][k]);
    const upper = cyl('mill.tower.oak', cx, cz, MILL.r0 - 0.3, y0 + MILL.stone, y0 + MILL.eave, opt({ tag: 'wall', colour: C.wood }), { r1: MILL.rEave, sides: 24 });
    P.push(movePart(upper, lean));
    P.push(movePart(cone('mill.cap', cx, cz, MILL.rEave + 0.5, y0 + MILL.eave, y0 + MILL.finial - 0.6, opt({ col: null, tag: 'decor', colour: C.roof }), 24), lean));
    P.push(movePart(cyl('mill.finial', cx, cz, 0.12, y0 + MILL.finial - 0.6, y0 + MILL.finial, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 8 }), lean));
    // the door (shut) on the south face, 2.2 m tall
    P.push(box('mill.door', [cx - MILL.door.w / 2, y0, cz + MILL.r0 - 0.1], [cx + MILL.door.w / 2, y0 + MILL.door.h, cz + MILL.r0 + 0.06], opt({ col: null, tag: 'decor', colour: C.woodDark })));
    // the four sails on the hub in front of the south face, 9 m long, high above anyone on the hilltop
    const hub = [cx, y0 + MILL.hub.up, cz + MILL.hub.out];
    P.push(movePart(cyl('mill.hub', 0, 0, 0.35, 0, 0.6, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 12 }), (p) => [hub[0] + p[0], hub[1] + p[2], hub[2] + p[1]]));
    for (let i = 0; i < 4; i++) {
        const a = (MILL.sail.turn + i * 90) * DEG;
        const sail = part(`mill.sail.${i + 1}`, boxFaces([1.2, -MILL.sail.w / 2, -0.06], [MILL.sail.len, MILL.sail.w / 2, 0.06]), opt({ col: null, tag: 'decor', colour: C.canvas }));
        P.push(movePart(sail, (p) => [hub[0] + p[0] * Math.cos(a) - p[1] * Math.sin(a), hub[1] + p[0] * Math.sin(a) + p[1] * Math.cos(a), hub[2] + 0.5 + p[2]]));
        const spar = part(`mill.spar.${i + 1}`, boxFaces([0, -0.09, -0.09], [MILL.sail.len + 0.3, 0.09, 0.09]), opt({ col: null, tag: 'decor', colour: C.woodDark }));
        P.push(movePart(spar, (p) => [hub[0] + p[0] * Math.cos(a) - p[1] * Math.sin(a), hub[1] + p[0] * Math.sin(a) + p[1] * Math.cos(a), hub[2] + 0.4 + p[2]]));
    }
    // the water wheel: 7 m across, its axle into the east wall, turning in a pit; a stone pier holds its outer end
    const W = MILL.wheel, [wx, wy, wz] = W.c;
    const wheel = cyl('mill.wheel', 0, 0, W.r, -W.w / 2, W.w / 2, opt({ tag: 'wall', colour: C.wood }), { sides: 28 });
    P.push(movePart(wheel, (p) => [wx + p[1], wy + p[2], wz + p[0]]));
    P.push(box('mill.wheel.pier', [wx + W.w / 2 + 0.1, y0 - 0.5, wz - 0.5], [wx + W.w / 2 + 0.9, wy + 0.3, wz + 0.5], opt({ tag: 'wall', colour: C.stone })));
    P.push(box('mill.wheel.pit', [wx - W.w / 2 - 0.3, y0 - 0.6, wz - W.r - 0.3], [wx + W.w / 2 + 0.1, y0 + 0.6, wz + W.r + 0.3], opt({ tag: 'wall', colour: C.stoneDark })));
    // the spring: a mound of rock behind the wheel, its basin's brass rim level with the wheel's top; the water wells
    // up from within the island (the user's words); a keep-out over the basin
    const S = MILL.spring, [sx, sz] = S.c, rim = wy + W.r;
    P.push(cyl('mill.spring.mound', sx, sz, S.mound, y0 - 2.5, rim - 0.8, opt({ tag: 'wall', colour: C.rock }), { r1: S.r + 0.4, sides: 18 }));
    P.push(cyl('mill.spring.basin', sx, sz, S.r + 0.25, rim - 0.8, rim, opt({ tag: 'wall', colour: C.stone }), { sides: 20 }));
    P.push(cyl('mill.spring.rim', sx, sz, S.r + 0.3, rim, rim + 0.05, opt({ col: null, tag: 'decor', colour: C.brass }), { sides: 20 }));
    P.push(cyl('mill.spring.water', sx, sz, S.r - 0.05, rim - 0.12, rim - 0.08, opt({ col: null, tag: 'decor', colour: C.spring, opacity: 0.9 }), { sides: 20 }));
    P.push(cyl('mill.spring.keep-out', sx, sz, S.r + 0.3, rim, rim + 6.0, opt({ draw: false, tag: 'keep-out', group: 'thin', colour: C.keepIn }), { sides: 12 }));
    // the flume from the basin's notch to the wheel's top, on a trestle
    const fz0 = sz + S.r + 0.2, fz1 = wz - 0.4;
    P.push(box('mill.flume', [wx - 0.35, rim - 0.1, fz0], [wx + 0.35, rim + 0.35, fz1 + 0.6], opt({ col: null, tag: 'decor', colour: C.wood })));
    P.push(box('mill.flume.water', [wx - 0.25, rim + 0.18, fz0], [wx + 0.25, rim + 0.3, fz1 + 0.6], opt({ col: null, tag: 'decor', colour: C.water, opacity: 0.85 })));
    P.push(box('mill.flume.trestle', [wx - 0.15, y0, (fz0 + fz1) / 2 - 0.15], [wx + 0.15, rim - 0.1, (fz0 + fz1) / 2 + 0.15], opt({ tag: 'thin', group: 'thin', colour: C.woodDark })));
    // Mara's scaffold on the west side: four posts, decks at 3 m and 6 m, one ladder (to look at: nobody climbs it in
    // the demo, so it isn't a climb); the lower deck is too high to climb onto
    const F = MILL.scaffold;
    for (const [x, z, k] of [[F.x0, F.z0, 1], [F.x1 - 0.16, F.z0, 2], [F.x0, F.z1 - 0.16, 3], [F.x1 - 0.16, F.z1 - 0.16, 4]]) P.push(box(`mill.scaffold.post.${k}`, [x, y0, z], [x + 0.16, y0 + F.decks[1] + 1.1, z + 0.16], opt({ tag: 'thin', group: 'thin', colour: C.wood })));
    for (const [y, k] of [[F.decks[0], 'lower'], [F.decks[1], 'upper']]) P.push(box(`mill.scaffold.deck.${k}`, [F.x0, y0 + y - 0.08, F.z0], [F.x1, y0 + y, F.z1], opt({ tag: 'ground', colour: C.wood })));
    P.push(box('mill.scaffold.rail', [F.x0, y0 + F.decks[1] + 0.95, F.z0], [F.x0 + 0.06, y0 + F.decks[1] + 1.05, F.z1], opt({ col: null, tag: 'decor', colour: C.woodDark })));
    P.push(part('mill.scaffold.ladder', movePart({ faces: boxFaces([-0.25, 0, -0.04], [0.25, F.decks[0] + 0.9, 0.04]) }, tf({ pos: [F.x0 - 0.5, y0, (F.z0 + F.z1) / 2], yaw: 90, tiltX: -14 })).faces, opt({ col: null, tag: 'decor', colour: C.woodDark })));
    return P;
}

// ------------------------------------------------------------------------------------------------ the water
// From the wheel's pit, a stone channel down the hill's north-east slope and along the north side to the rim, where
// the water falls in one long fall into the clouds (the passed pictures: "the water's whole way"; the route is the
// look5 town map's). The channel is sunk with low stone kerbs on both sides (0.35 m, more than a step), and a
// keep-out over its water, so nobody walks or jumps into it; it runs to the rim, so nothing is cut off by it.
export const CHANNEL = [[-80.4, -45.0], [-75, -49.5], [-66, -50.5], [-58, -55.5], [-50, -60], [-43, -63.6], [-37.5, -66.3], [-33.6, -68.6], [-31.4, -71.6]];
export const CHANNEL_W = { water: 1.5, kerb: 0.4, kerbUp: 0.35, sink: 0.5 };
export function channelPoints(step = 1.0) {
    // a smooth line through the channel's points, ending exactly where it crosses the rim
    const pts = openCurve(CHANNEL, step);
    const out = [];
    for (let i = 0; i < pts.length; i++) {
        if (inside(OUTLINE, pts[i][0], pts[i][1])) { out.push(pts[i]); continue; }
        // the rim between the last point inside and this one
        let a = pts[i - 1], b = pts[i];
        for (let k = 0; k < 30; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (inside(OUTLINE, m[0], m[1])) a = m; else b = m; }
        out.push(a);
        return out;
    }
    // it never reached the rim: carry on straight to it
    const [p, q] = [out[out.length - 2], out[out.length - 1]];
    const d = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(d[0], d[1]);
    let a = q, b = [q[0] + (d[0] / L) * 60, q[1] + (d[1] / L) * 60];
    for (let k = 0; k < 40; k++) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (inside(OUTLINE, m[0], m[1])) a = m; else b = m; }
    out.push(a);
    return out;
}
/** The fall's drawn shape: `drop` metres down, out from the rim by out0 + out1 * sqrt(t) at t = depth / drop. */
export const FALL_SHAPE = { drop: 130, out0: 1.2, out1: 6 };
/**
 * Where the water goes over the rim and which way it falls: the channel's crossing of the rim at the water's top
 * (0.25 m under the ground), and the channel's last direction there (x, z; unit). The sky keeps its fall's room here.
 */
export function fallLine(pts = channelPoints(1.5)) {
    const [lx, lz] = pts[pts.length - 1], [px, pz] = pts[pts.length - 2];
    const dx = lx - px, dz = lz - pz, L = Math.hypot(dx, dz);
    return { rim: [lx, groundHeight(lx, lz) - 0.25, lz], dir: [dx / L, dz / L] };
}
export function channelParts() {
    const P = [];
    const opt = (o) => ({ place: 'water', ...o });
    const pts = channelPoints(1.5);
    const W = CHANNEL_W;
    const yAt = (x, z) => groundHeight(x, z);
    for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
        const nx = -dz / L, nz = dx / L;
        const ya = yAt(ax, az), yb = yAt(bx, bz);
        const k = String(i + 1).padStart(3, '0');
        // the water and the bed (drawn), a keep-out over the water, and a kerb on each side
        const hw = W.water / 2;
        const quad = (off0, off1) => [[ax + nx * off0, az + nz * off0], [bx + nx * off0, bz + nz * off0], [bx + nx * off1, bz + nz * off1], [ax + nx * off1, az + nz * off1]];
        P.push(part(`water.channel.${k}`, [[[ax + nx * hw, ya - 0.25, az + nz * hw], [ax - nx * hw, ya - 0.25, az - nz * hw], [bx - nx * hw, yb - 0.25, bz - nz * hw], [bx + nx * hw, yb - 0.25, bz + nz * hw]]].map((f) => f.slice().reverse()), opt({ col: null, tag: 'water', colour: C.water, opacity: 0.85 })));
        const bed = quad(-hw - W.kerb, hw + W.kerb);
        P.push(hull(`water.bed.${k}`, [...bed.map(([x, z], j) => [x, (j === 0 || j === 3 ? ya : yb) - W.sink, z]), ...bed.map(([x, z], j) => [x, (j === 0 || j === 3 ? ya : yb) - W.sink - 0.3, z])], opt({ tag: 'wall', colour: C.stoneDark })));
        for (const [s, name] of [[1, 'left'], [-1, 'right']]) {
            const q = quad(s * hw, s * (hw + W.kerb));
            const pts3 = [...q.map(([x, z], j) => [x, (j === 0 || j === 3 ? ya : yb) + W.kerbUp, z]), ...q.map(([x, z], j) => [x, (j === 0 || j === 3 ? ya : yb) - W.sink, z])];
            P.push(hull(`water.kerb.${name}.${k}`, pts3, opt({ tag: 'wall', colour: C.stone })));
        }
        const ko = quad(-hw, hw);
        P.push(hull(`water.keep-out.${k}`, [...ko.map(([x, z], j) => [x, (j === 0 || j === 3 ? ya : yb) - 0.25, z]), ...ko.map(([x, z], j) => [x, (j === 0 || j === 3 ? ya : yb) + 6.0, z])], opt({ draw: false, tag: 'keep-out', group: 'thin', colour: C.keepIn })));
    }
    // the long fall: from the rim down past the island's point, into the clouds (drawn only)
    const { rim: [lx, y, lz], dir: [ux, uz] } = fallLine(pts);
    const nx = -uz, nz = ux;
    const fall = [];
    const steps = 24;
    for (let i = 0; i < steps; i++) {
        const t0 = i / steps, t1 = (i + 1) / steps;
        const at = (t) => { const d = FALL_SHAPE.drop * t; const out = FALL_SHAPE.out0 + FALL_SHAPE.out1 * Math.sqrt(t); const w = 0.75 + 2.2 * t; return [lx + ux * out, y - d, lz + uz * out, w]; };
        const [x0, y0, z0, w0] = at(t0), [x1, y1, z1, w1] = at(t1);
        fall.push([[x0 - nx * w0, y0, z0 - nz * w0], [x0 + nx * w0, y0, z0 + nz * w0], [x1 + nx * w1, y1, z1 + nz * w1], [x1 - nx * w1, y1, z1 - nz * w1]]);
        fall.push(fall[fall.length - 1].slice().reverse());
    }
    P.push(part('water.fall', fall, opt({ col: null, tag: 'water', colour: C.water, opacity: 0.6 })));
    return P;
}

// ------------------------------------------------------------------------------------------------ trees, the bridge's footing, the islet
export const TREES = [
    [-112, 12, 3.4], [-98, 18, 2.8], [-90, -14, 3], [-30, 52, 3.2], [-21, 56, 2.6], [10, 52, 3], [-8, -50, 3], [-28, -60, 3.4],
    [-46, -54, 2.8], [-62, 56, 3], [-108, -16, 2.6], [17, 44, 2.6], [-112, -28, 3.2], [-90, 46, 2.8], [-35, 60, 2.6],
    [20, -30, 3.6, 'the old tree at the rim'],
];
export const ORCHARD = { x0: 2, x1: 16, z0: 24, z1: 37, step: 4.4 };
export function treeParts() {
    const P = [];
    const add = (x, z, r, id) => {
        const y = groundHeight(x, z);
        const h = r * 1.5;
        P.push(cyl(`${id}.trunk`, x, z, Math.max(0.18, r * 0.09), y - 0.3, y + h * 0.55, { place: 'trees', tag: 'wall', colour: C.trunk }, { sides: 10 }));
        P.push(ellipsoid(`${id}.crown`, [x, y + h * 0.55 + r * 0.7, z], [r, r * 0.85, r], { place: 'trees', tag: 'decor', colour: C.tree }, 14, 8));
    };
    TREES.forEach(([x, z, r], i) => add(x, z, r, `tree.${String(i + 1).padStart(2, '0')}`));
    let k = 0;
    for (let x = ORCHARD.x0; x <= ORCHARD.x1; x += ORCHARD.step) for (let z = ORCHARD.z0; z <= ORCHARD.z1; z += ORCHARD.step) add(x, z, 1.6, `orchard.${String(++k).padStart(2, '0')}`);
    // the bridge's stone footing on the west rim (the bridge itself is a later copy)
    P.push(block('bridge.footing', [-116.8, -0.4, 1.6], [3.2, 1.1, 4.0], 90, { place: 'bridge', tag: 'wall', colour: C.stone }));
    // the small islet off the east rim, out of reach (drawn only)
    P.push(cyl('islet.top', 40, -24, 4, -11.8, -11.5, { col: null, place: 'islet', tag: 'decor', colour: C.grass }, { sides: 16 }));
    P.push(cone('islet.rock', 40, -24, 4, -11.8, -22, { col: null, place: 'islet', tag: 'decor', colour: C.rock }, 16));
    return P;
}

// ------------------------------------------------------------------------------------------------ everything on the island
export function havenParts(built) {
    return [
        ...groundParts(), ...wayInParts(), ...dockParts(), ...wallParts(), ...roostParts(built), ...bakeryParts(built),
        ...longGrassParts(), ...squareParts(), ...towerParts(), ...mapRoomParts(), ...houseParts(), ...millParts(),
        ...channelParts(), ...treeParts(),
    ];
}
