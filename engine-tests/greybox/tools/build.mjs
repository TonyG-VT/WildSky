// build.mjs: writes the grey box as files other jobs and Blender open: art/3d/greybox/haven-greybox.glb (the island,
// static), art/3d/greybox/ferry-greybox.glb (the ferry, in its own frame: its root moves) and
// art/3d/greybox/layout.json (every spot, place, size and the sailing route, as numbers).
//
//   node engine-tests/greybox/tools/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { writeGlb } from '../src/glb.mjs';
import { bounds } from '../src/geom.mjs';
import * as L from '../src/layout.mjs';
import { displayFiles } from '../src/world-pieces.mjs';
import { ferryParts, FERRY, FERRY_SPOTS, BOARD_MARKS, HORN_PULL_DIRECTION, ROUTE_CTRL, ROUTE_LENGTH, SAIL, BERTH, routeAt, ferryMotion, ferryRot } from '../src/ferry.mjs';
import { qRot } from '../../movement/src/math.mjs';
import { spotsOf } from '../src/spots.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..', '..');
const OUT = path.join(REPO, 'art', '3d', 'greybox');
fs.mkdirSync(OUT, { recursive: true });
const built = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'built-pieces.json'), 'utf8'));
const landmarks = JSON.parse(fs.readFileSync(path.join(here, '../data/haven-landmarks.json'), 'utf8'));
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const P3 = (p) => p.map(r4);

// ------------------------------------------------------------------------------------------- the island
const haven = L.havenParts(built);
const spots = spotsOf(built);
const markers = [];
// the built roost corner's anchors and place nodes the demo uses, at their M1 places (world.json)
const M1 = {
    'anchor.roost': [[0, 0, 0], 0, 'the front middle of the roost at deck height; the roost faces +Z (the M1 frame\'s origin)'],
    'anchor.rafi': [[2.6, 0, 0.6], 0, 'where Rafi stands (M1)'],
    'anchor.trellis_bottom': [[-20.79, 0.03, -2.6], 90, 'the trellis\'s foot in the yard (M1)'],
    'anchor.trellis_top': [[-20.835, 3.61088, -2.6], 90, 'the trellis\'s top at the stone top\'s edge (M1)'],
    'anchor.yard_gate': [[-17.2, 0.03, 0], 90, 'the middle of the bakery yard\'s gate gap (M1)'],
    'anchor.barrel': [[26.262409, 1.026916, 13.042095], -90, 'where the barrel stands on the pier (M1: place.dock x spot.barrel)'],
    'anchor.chalk_board': [[3.622647, 0.822, 0.289687], -15, 'the middle of the chalk board\'s writing face (M1)'],
    'anchor.gearling.04': [[-21.535, 3.61088, -1.75], 90, 'Gearling 04 waits on the stone top (M1)'],
    'anchor.gearling.05': [[-21.334999, 3.61088, -3.4], 90, 'Gearling 05 waits on the stone top (M1)'],
    'anchor.gearling.07': [[-2.5, 0, -17.5], 20, 'Gearling 07 in the long grass (M1)'],
    'anchor.gearling.08': [[1.5, 0, -17.0], -25, 'Gearling 08 in the long grass (M1)'],
    'anchor.gearling.09': [[2.0, 0, -21.0], 10, 'Gearling 09 in the long grass (M1)'],
    'anchor.gearling.10': [[-1.5, 0, -21.5], -15, 'Gearling 10 in the long grass (M1)'],
    'anchor.grass_near': [[0, 0, -12.5], 180, 'the long grass\'s near side, toward the roost (M1)'],
    'anchor.grass_far': [[0, 0, -27.5], 0, 'the long grass\'s far side (M1)'],
    'anchor.sun': [[-22.725973, 38.302223, 22.725973], -45, 'its -Z points along the sunlight (M1, the neutral test light)'],
    'anchor.wind': [[0, 1.5, -20], 53.13, 'its -Z points the way the wind blows (M1)'],
    'place.roost-frame': [[0, 0, 0], 0, 'aw-roost-frame'],
    'place.chalk-board': [[3.6, 0, 0.2], -15, 'aw-chalk-board'],
    'place.bakery': [[-17, 0, 0], 90, 'aw-bakery (its yard faces the roost)'],
    'place.trellis': [[-20.79, 0.03, -2.6], 90, 'aw-trellis (place.bakery x the bakery\'s trellis.mount)'],
    'place.dock': [[24, 0, 13], 90, 'aw-dock (its stairs\' foot)'],
    'place.barrel': [[26.262409, 1.026916, 13.042095], -90, 'aw-barrel'],
};
for (const [name, [pos, yaw, what]] of Object.entries(M1)) markers.push({ name, pos, yaw, extras: { what, from: 'aetherwild/art/3d/m1/world/world.json' } });
// the new places' placement nodes
const newPlaces = {
    'place.ferry-berth': [BERTH.pos, BERTH.heading, 'where the ferry rests, docked: its deck\'s middle at deck height; its bow (its own +X) points west, its port side and gate to the pier'],
    'place.windmill': [[L.MILL.c[0], L.HILL.h, L.MILL.c[1]], 0, 'the windmill\'s foot middle on the hilltop; its door faces south (+Z)'],
    'place.water-wheel': [L.MILL.wheel.c, 90, 'the water wheel\'s axle middle (7 m across, its axle east-west)'],
    'place.spring': [landmarks.spring, 0, 'the summit spring eye, at its waterline'],
    'place.scaffold': [[(L.MILL.scaffold.x0 + L.MILL.scaffold.x1) / 2, L.HILL.h, (L.MILL.scaffold.z0 + L.MILL.scaffold.z1) / 2], 90, 'Mara\'s scaffold\'s foot middle (decks at 3 m and 6 m)'],
    'place.clock-tower': [[L.TOWER.c[0], 0, L.TOWER.c[1]], 90, 'Orin\'s clock tower\'s foot middle; its door faces the square (+X)'],
    'place.map-room': [[L.MAPROOM.c[0], 0, L.MAPROOM.c[1]], 180, 'Lio\'s map room\'s foot middle; its door faces the square (-Z)'],
    'place.square': [[(L.SQUARE.x0 + L.SQUARE.x1) / 2, 0, (L.SQUARE.z0 + L.SQUARE.z1) / 2], 0, 'the square\'s middle (30 x 26 m)'],
    'place.bea-stall': [[(L.BEA.stall.x0 + L.BEA.stall.x1) / 2, 0, L.BEA.stall.z1], 0, 'Bea\'s stall\'s front middle (3 m wide, against her house)'],
    'place.bea-scale': [L.BEA.scale, 0, 'Bea\'s balance scale\'s foot (a 1.6 m post, a 1.2 m beam, tipped)'],
    'place.well': [[-56, 0, 17], 0, 'the well\'s middle'],
    'place.bridge-footing': [[-116.8, 0, 1.6], 270, 'the bridge\'s stone footing on the west rim (the bridge is a later copy)'],
    'place.way-in.boardwalk': [[(L.WAY.board.x0 + L.WAY.board.x1) / 2, 0, 13], 270, `the boardwalk over the notch (its gap ${(L.WAY.board.gap[1] - L.WAY.board.gap[0]).toFixed(2)} m)`],
    'place.way-in.crates': [[(L.WAY.crates[2].x0 + L.WAY.crates[0].x1) / 2, 0, 13], 270, 'the three crate steps'],
    'place.way-in.bank': [[(L.WAY.bank.x0 + L.WAY.rise.x0) / 2, 0.9, 13], 270, 'the grassy bank to slide down (tagged slide)'],
};
for (const H of L.HOUSES) newPlaces[`place.${H.id}`] = [[H.x, 0, H.z], H.door, `house kind ${H.kind}${H.note ? ': ' + H.note : ''}; its door faces the way it turns`];
for (const [name, [pos, yaw, what]] of Object.entries(newPlaces)) markers.push({ name, pos, yaw, extras: { what } });
for (const [name, s] of Object.entries(spots)) if (s.frame === 'world') markers.push({ name: `spot.${name}`, pos: s.pos, yaw: s.yaw, extras: { what: s.what, moves: s.moves, ...(s.who ? { who: s.who } : {}) } });
// the sailing route, every 10 m, with its hold point
for (let s = 0, k = 0; s <= ROUTE_LENGTH; s += 10, k++) { const r = routeAt(s); markers.push({ name: `route.${String(k).padStart(3, '0')}`, pos: r.p, yaw: r.heading, extras: { s: r4(s), what: 'the ferry\'s route: its deck\'s middle; it faces (bow first) the way it flies' } }); }
const hold = routeAt(ROUTE_LENGTH - SAIL.holdBack);
markers.push({ name: 'route.hold', pos: hold.p, yaw: hold.heading, extras: { what: `where the ferry waits, ${SAIL.holdBack} m out, bow to the island, until the names are traded` } });
const havenRoot = {
    name: 'haven-greybox',
    extras: {
        what: 'Highwind Haven at game size, in grey: walkable ground and collision for the demo (job 12, world-greybox)',
        frame: 'metres, glTF axes (+Y up); the origin is anchor.roost (the built M1 roost corner\'s frame); +X east, +Z south',
        made_by: 'engine-tests/greybox/tools/build.mjs (the layout: engine-tests/greybox/src/layout.mjs)',
        collision: 'nodes ending .collision, never drawn: convex hulls, and the ground as a triangle mesh (its top, concave)',
        groups: 'static: the island; thin: rails, posts and keep-outs the camera sees through; keep-out: unseen (over water)',
    },
};
const havenBytes = writeGlb(haven, markers, havenRoot, { smooth: new Set(['haven.ground', 'haven.underside']) });
fs.writeFileSync(path.join(OUT, 'haven-greybox.glb'), havenBytes);

// A normal play session needs the placement markers and the visible pieces that have no replacement.
// The complete grey town remains a separate, on-demand comparison for the cost tool.
const installedPieces = Object.keys(built.pieces).filter(id => L.DRAWN[id]);
const prefixes = installedPieces.flatMap(id => L.DRAWN[id].replaces);
const retained = haven.filter(p => p.draw !== false && !prefixes.some(prefix => p.name.startsWith(prefix)));
const runtimeBytes = writeGlb(retained.map(part => ({ ...part, col: null })), markers, havenRoot);
fs.writeFileSync(path.join(OUT, 'haven-runtime.glb'), runtimeBytes);

// ------------------------------------------------------------------------------------------- the ferry
const ferry = ferryParts();
const fm = [];
for (const [name, s] of Object.entries(FERRY_SPOTS)) fm.push({ name: `spot.${name}`, pos: s.pos, yaw: s.yaw, extras: { what: s.what, moves: s.moves, frame: 'the ferry\'s own' } });
for (const [name, pos] of Object.entries(BOARD_MARKS)) {
    fm.push({ name, pos, yaw: 0, extras: name === 'horn.pull' ? { pullDirection: HORN_PULL_DIRECTION } : {} });
}
fm.push({ name: 'anchor.gale', pos: BOARD_MARKS['gale.stand'], yaw: 90, extras: { what: 'where Captain Gale stands at the wheel, facing the bow' } });
fm.push({ name: 'anchor.wheel', pos: [FERRY.wheel.x, FERRY.helm.top, FERRY.wheel.z], yaw: 90, extras: { what: 'the wheel\'s stand' } });
fm.push({ name: 'anchor.gate', pos: [(FERRY.gate.x0 + FERRY.gate.x1) / 2, 0, -2.5], yaw: 180, extras: { what: 'the gate in the port rail (its leaf and keep-in: nodes tagged gate; taken away once docked)' } });
fm.push({ name: 'anchor.cabin-door', pos: [FERRY.cabin.x1, 0, (FERRY.cabin.door[0] + FERRY.cabin.door[1]) / 2], yaw: 90, extras: { what: 'the cabin door\'s middle (1.2 m wide, 1.86 m at the crown)' } });
fm.push({ name: 'anchor.balloon', pos: FERRY.balloon.c, yaw: 90, extras: { what: `the balloon's middle; it is ${FERRY.balloon.r[0] * 2} m long and ${FERRY.balloon.r[1] * 2} m across, raised up and back` } });
for (const s of [-1, 1]) fm.push({ name: `anchor.rotor.${s < 0 ? 'port' : 'starboard'}`, pos: [FERRY.outrigger.x, FERRY.outrigger.y, s * FERRY.rotor.hub], yaw: 90, extras: { what: 'a rotor\'s hub (2.56 m across, its axle along the ship)' } });
fm.push({ name: 'anchor.bow', pos: [7.0, 0, 0], yaw: 90, extras: { what: 'the bow\'s tip (the bird stands outside it)' } });
const ferryRoot = {
    name: 'ferry-greybox',
    extras: {
        what: 'Captain Gale\'s sky-ferry at game size, in grey (the user\'s pick C1), for the movement proof\'s ride frame',
        frame: 'metres, glTF axes (+Y up). The root is the middle of the main deck at deck height and moves; +X is the bow (the way it flies), +Z starboard. A named exception to the drop-in spec\'s +Z facing: the movement proof\'s ride frame has its bow on +X.',
        made_by: 'engine-tests/greybox/tools/build.mjs (the ferry: engine-tests/greybox/src/ferry.mjs)',
        collision: 'every .collision node rides with the root (the deck-relative controller); keep-ins over the rails reach 5 m and are never drawn',
    },
};
const ferryBytes = writeGlb(ferry, fm, ferryRoot);
fs.writeFileSync(path.join(OUT, 'ferry-greybox.glb'), ferryBytes);

// ------------------------------------------------------------------------------------------- layout.json
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
/**
 * The berth: the gap from the docked ferry's side (along its gate) to the dock's walkable edge. The dock the game
 * uses here is this grey box's (`pier`, at the built dock's place): its deck collision runs to the drawn edge, 2.8 m
 * wide, and its cargo stands clear of the ferry's gate. aw-dock@1.0.0's own collision stops short of its drawn edge
 * on this side (its deck 2.24 m wide, a kerb, an edge beam with no collision) and its crate, rope coil and sack stand
 * where the gate opens, so it isn't the collision here (test/ferry.mjs measures the gap and walks the child across).
 */
function berthGap() {
    const side = qRot(ferryRot(BERTH.heading), [0, 0, -FERRY.beam / 2]);   // its port side (the gate's), from the deck's middle
    const sideZ = BERTH.pos[2] + side[2];
    return { ferry_side_z: r4(sideZ), dock_edge_z: L.PIER.z0, gap_m: r4(L.PIER.z0 - sideZ), dock_collision: 'pier (this grey box): to the drawn edge; aw-dock@1.0.0\'s own .collision nodes are not used at the berth' };
}
/** A drawn piece's game copies (paths from the grey box's folder): the high tier's, and the 2020 iPad tier's. */
function drawnOf(id, p) {
    const piece = L.DRAWN[id];
    const replacedGrey = haven.filter(part => part.draw !== false && piece.replaces.some(prefix => part.name.startsWith(prefix))).length;
    return { place: 'anchor.roost', ...piece, replacedGrey, ...displayFiles(id, p.files) };
}
const placeBounds = {};
for (const p of [...haven]) {
    if (!p.place) continue;
    const b = bounds(p);
    const k = p.place;
    if (!placeBounds[k]) placeBounds[k] = { lo: b.lo.slice(), hi: b.hi.slice() };
    for (let i = 0; i < 3; i++) { placeBounds[k].lo[i] = Math.min(placeBounds[k].lo[i], b.lo[i]); placeBounds[k].hi[i] = Math.max(placeBounds[k].hi[i], b.hi[i]); }
}
for (const k of Object.keys(placeBounds)) { placeBounds[k].lo = P3(placeBounds[k].lo); placeBounds[k].hi = P3(placeBounds[k].hi); }
const layout = {
    format: 'aetherwild.greybox.layout/1',
    made_by: 'engine-tests/greybox/tools/build.mjs',
    frame: havenRoot.extras.frame,
    files: {
        'haven-greybox.glb': { bytes: havenBytes.byteLength, sha256: sha(havenBytes), parts: haven.length, collision_nodes: haven.filter((p) => p.col).length },
        'haven-runtime.glb': { bytes: runtimeBytes.byteLength, sha256: sha(runtimeBytes), parts: retained.length, collision_nodes: 0 },
        'ferry-greybox.glb': { bytes: ferryBytes.byteLength, sha256: sha(ferryBytes), parts: ferry.length, collision_nodes: ferry.filter((p) => p.col).length },
    },
    built_pieces: Object.fromEntries(Object.entries(built.pieces).filter(([id]) => id !== 'aw-bakery').map(([id, p]) => [id, { version: p.version, sha256: p.sha256, ...(L.DRAWN[id] ? { drawn: drawnOf(id, p) } : {}) }])),
    built_world: { ...landmarks, collision: {
        file: built.collision.file, sha256: built.collision.sha256, bytes: built.collision.bytes,
        islandTiers: Object.fromEntries(Object.entries(built.collision.islandTiers).map(([tier, data]) =>
            [tier, { file: data.file, sha256: data.sha256, bytes: data.bytes,
                scatterHeights: { file: data.scatterHeights.file, sha256: data.scatterHeights.sha256, bytes: data.scatterHeights.bytes },
            }])),
    } },
    sizes: {
        island: { across_m: 150, outline: L.OUTLINE_CTRL, town_y: 0, underside_tip_y: -110 },
        hill: L.HILL, mill: { ...L.MILL, wheel: L.MILL.wheel }, channel: { points: L.CHANNEL, ...L.CHANNEL_W },
        // where the channel's water goes over the rim (the channel's crossing of the rim, at the water's top), the way
        // it falls (x, z), and the drawn fall's shape: out from the rim by out0 + out1 * sqrt(depth / drop)
        fall: { rim: P3(L.fallLine().rim), dir: L.fallLine().dir.map((v) => Math.round(v * 1e6) / 1e6), ...L.FALL_SHAPE },
        way_in: L.WAY, spur: L.SPUR, pier: L.PIER, berth: berthGap(), square: L.SQUARE, bea: L.BEA, clock_tower: L.TOWER, map_room: L.MAPROOM,
        house_kinds: L.HOUSE_KINDS, houses: L.HOUSES, roost: L.ROOST, paths: L.PATHS, trees: L.TREES, orchard: L.ORCHARD,
        ferry: FERRY,
    },
    route: { control: ROUTE_CTRL, length_m: r4(ROUTE_LENGTH), cruise_m_s: SAIL.cruise, hold_back_m: SAIL.holdBack, slow_over_m: SAIL.dockSlow, bob: SAIL.bob, berth: BERTH, arrives_after_s_when_going_in_at_once: r4(ferryMotion({ start: 0, goAt: 0 }).arriveAt) },
    spots: Object.fromEntries(Object.entries(spots).map(([k, s]) => [k, { ...s, pos: P3(s.pos) }])),
    places: placeBounds,
};
fs.writeFileSync(path.join(OUT, 'layout.json'), JSON.stringify(layout, null, 1));
console.log('haven-greybox.glb', havenBytes.byteLength, 'bytes;', haven.length, 'parts;', markers.length, 'markers');
console.log('ferry-greybox.glb', ferryBytes.byteLength, 'bytes;', ferry.length, 'parts;', fm.length, 'markers');
console.log('layout.json', fs.statSync(path.join(OUT, 'layout.json')).size, 'bytes');
