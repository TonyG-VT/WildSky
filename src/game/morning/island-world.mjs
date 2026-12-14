// A fresh Bullet heap belongs to each visit. The game and the Node probes use this same builder.
import { buildColliders, GreyWorld, trellisOf } from '../../../engine-tests/greybox/src/world.mjs';
import { structureCollision } from '../../../engine-tests/greybox/src/world-collision.mjs';
import { G } from '../../../engine-tests/movement/src/ammo-world.mjs';
import { finish } from '../../core/slices.ts';
import { stairRampSteps } from './stair-ramp.mjs';
import { block } from '../../../engine-tests/greybox/src/geom.mjs';

// Shared by the live controller and the offline return grid. The way-in
// continues to supply the deck and cobbles. Layout 94a398c replaces the
// old frame and moves the entire chalk board, including its post and foot.
function replacedRoostPart(p) {
    return p.place === 'way-in' && (p.name.startsWith('roost-frame.') || p.name.startsWith('chalk-board.') ||
        p.name === 'roost.top-beam' || /^roost\.[^.]+\.pads$/.test(p.name));
}

export function roostSolids() {
    const solid = (name, foot, size, yaw = 0) =>
        block('roost.' + name, foot, size, yaw, { place: 'way-in', tag: 'wall' });
    return [
        solid('climb', [0.956, 0.116, -0.01], [0.11, 1.034, 0.11], 0),
        solid('east.foot', [1.66, 0.116, -0.323], [0.335, 0.16, 0.304], 0),
        solid('east.post', [1.66, 0.116, -0.286], [0.238, 1.74, 0.224], 0),
        solid('lower.pads', [0, 0.192, -0.284], [3, 0.208, 0.22], 0),
        solid('rack', [-4.33, 0.06, 0.195], [1.94, 1.268, 0.253], 0),
        solid('slate', [4.101, 0.06, 0.222], [0.453, 1.126, 0.112], 0),
        solid('upper.pads', [0, 0.992, -0.284], [3, 0.208, 0.22], 0),
        solid('watch.fence', [3.225, 0.06, -1.65], [1.55, 0.84, 0.1], 0),
        solid('west.foot', [-1.66, 0.116, -0.323], [0.335, 0.16, 0.304], 0),
        solid('west.post', [-1.66, 0.116, -0.286], [0.238, 1.74, 0.224], 0),
    ];
}

// Find each disconnected piece of a batched mesh. The soil also needs the
// duplicate vertices at its texture seams joined before the flood.
function connectedParts({ positions, indices }, weld = false) {
    const parent = Int32Array.from({ length: positions.length / 3 }, (_, i) => i);
    if (weld) {
        const vertexAt = new Map();
        for (let i = 0; i < parent.length; i++) {
            const key = positions.subarray(i * 3, i * 3 + 3).join(',');
            parent[i] = vertexAt.get(key) ?? i;
            vertexAt.set(key, parent[i]);
        }
    }
    const root = (i) => {
        while (parent[i] !== i) i = parent[i] = parent[parent[i]];
        return i;
    };
    for (let i = 0; i < indices.length; i += 3) {
        const a = root(indices[i]);
        parent[root(indices[i + 1])] = a;
        parent[root(indices[i + 2])] = a;
    }
    return root;
}

// The v25 island draws eighteen separate, axis-aligned planted beds in one soil mesh.
// Join faces across texture seams, then give each plot its own box so its paths stay open.
function addPlantedBeds(world, soil) {
    const { positions, indices } = soil;
    const root = connectedParts(soil, true);
    const beds = new Map();
    for (const i of indices) {
        const k = root(i);
        if (!beds.has(k)) beds.set(k, { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
        const { lo, hi } = beds.get(k);
        for (let axis = 0; axis < 3; axis++) {
            const value = positions[i * 3 + axis];
            lo[axis] = Math.min(lo[axis], value);
            hi[axis] = Math.max(hi[axis], value);
        }
    }
    for (const { lo, hi } of beds.values()) {
        // Soil is inset 6 cm from the timber centreline. Corner posts are 11 cm wide.
        // Fill down to the foot of the boards and up through the compact crop row.
        lo[0] -= 0.115; hi[0] += 0.115;
        lo[2] -= 0.115; hi[2] += 0.115;
        lo[1] -= 0.35; hi[1] += 0.22;
        const pos = lo.map((v, i) => (v + hi[i]) / 2);
        const name = 'garden bed ' + pos[0].toFixed(1) + ', ' + pos[2].toFixed(1);
        const id = world.add(world.box(lo.map((v, i) => (hi[i] - v) / 2)), {
            pos, tag: 'garden-bed', info: { part: name, place: 'island' },
        });
        world.ids.set(name, id);
    }
}

// Each c18 triangle stays solid for the child. Keep the camera's different
// treatment of hanging flags and narrow timbers within their packed meshes.
function splitFaces(part, suffix, group, select) {
    const { indices } = part;
    const solid = [], selected = [];
    for (let i = 0; i < indices.length; i += 3) {
        const face = indices.subarray(i, i + 3);
        (select(face) ? selected : solid).push(...face);
    }
    return [
        { ...part, indices: Uint32Array.from(solid) },
        { ...part, name: part.name + suffix, indices: Uint32Array.from(selected), group },
    ];
}

function cameraGroups(part) {
    const { positions } = part;
    if (part.name === 'square.solid.dressing-rope') {
        // Only the strings above the aisle fade at the lens. Preserve the lamp ties.
        return splitFaces(part, '.overhead', 'walkOnly', face => face.every(i => positions[3 * i + 1] > 2));
    }
    if (part.name === 'windmill_scaffold_hewn_pine') {
        // The upper ladder's rungs and east rail form a screen at the brake.
        // Keep them solid for the camera arm. The spaced posts catch only the lens.
        const root = connectedParts(part);
        const ladder = new Set();
        for (let i = 0; i < positions.length / 3; i++) {
            const x = positions[3 * i], z = positions[3 * i + 2];
            if (x > -92.5 && z > -46.2 && z < -45.9) ladder.add(root(i));
        }
        return splitFaces(part, '.posts', 'thin', face => !ladder.has(root(face[0])));
    }
    if (part.name === 'windmill_works_pine') {
        // In v32 six diagonal braces start within half a metre above the brake
        // deck. Their full lengths catch the lens. Both decks and joists are static.
        const root = connectedParts(part);
        const braces = new Set();
        for (let i = 0; i < positions.length / 3; i++) {
            const y = positions[3 * i + 1];
            if (y > 15 && y < 15.5) braces.add(root(i));
        }
        return splitFaces(part, '.braces', 'thin', face => braces.has(root(face[0])));
    }
    return [part];
}

export function buildIslandWorld(...args) {
    return finish(islandWorldSteps(...args));
}

// The same work, yielding after each solid so the game can build the world in slices.
export function* islandWorldSteps(Ammo, collision, bytes, island, extra, lanes) {
    // The morning allows entry into the stream (11 Dec decision). Omit only
    // the water access barriers. Keep the banks, well cover and other guards.
    const parts = structureCollision(collision, bytes).filter(
        p => lanes.includes(p.place) && !(p.place === 'water' && p.tag === 'keep-out') && !replacedRoostPart(p),
    );
    if (lanes.includes('way-in')) parts.push(...roostSolids());
    const steps = island.filter((p) => p.name === 'island.steps.collision');
    const ramps = island.filter((p) => p.name === 'island.steps.ramp.collision');
    for (const p of island) {
        if (!steps.includes(p) && !ramps.includes(p) && p.name !== 'island.beds.soil')
            parts.push({ ...p, col: 'trimesh', place: 'island', tag: 'ground' });
    }
    if (!ramps.length && steps.length) ramps.push(yield* stairRampSteps(steps));
    for (const surface of ramps) {
        parts.push({ ...surface, name: 'island.steps.ramp', col: 'trimesh', place: 'island', tag: 'stairs' });
    }
    const obstacles = [...parts.flatMap(cameraGroups), ...extra.filter(p => !p.cameraOnly)].map(part =>
        // Scaffold posts and lines should catch the lens but not retract the entire camera arm.
        /^windmill_scaffold_(?:hewn_rope|v4_(?:pine|rope))$/.test(part.name) ||
        /^(?:square\.lamp\.|dock\.lamp-|map_room\.lamp_post$)|_sign_board$/.test(part.name)
            ? { ...part, group: 'thin' } : part);
    yield;
    const world = new GreyWorld(Ammo);
    const trellis = trellisOf();
    world.ids = new Map();
    for (const part of obstacles) {
        for (const [name, id] of buildColliders(world, [part], { trellis }).ids) world.ids.set(name, id);
        yield;
    }
    if (!island.some(p => p.name === 'island.beds.collision')) {
        for (const soil of island.filter(p => p.name === 'island.beds.soil')) addPlantedBeds(world, soil);
    }
    // Keep the render-only faces out of the character and navigation masks.
    for (const part of extra.filter(p => p.cameraOnly)) {
        world.add(world.trimesh(part), { group: G.CAMERA_ONLY, info: { part: part.name } });
        world.hasCameraFaces = true;
        yield;
    }
    return world;
}
