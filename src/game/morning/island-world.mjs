// A fresh Bullet heap belongs to each visit. The game and the Node probes use this same builder.
import { buildColliders, GreyWorld, trellisOf } from '../../../engine-tests/greybox/src/world.mjs';
import { structureCollision } from '../../../engine-tests/greybox/src/world-collision.mjs';
import { stairRamp } from './stair-ramp.mjs';

// The v25 island draws eighteen separate, axis-aligned planted beds in one soil mesh.
// Join faces across texture seams, then give each plot its own box so its paths stay open.
function addPlantedBeds(world, soil) {
    const { positions, indices } = soil;
    const parent = new Int32Array(positions.length / 3);
    const vertexAt = new Map();
    const root = (i) => {
        while (parent[i] !== i) i = parent[i] = parent[parent[i]];
        return i;
    };
    for (let i = 0; i < parent.length; i++) {
        const key = positions.subarray(i * 3, i * 3 + 3).join(',');
        parent[i] = vertexAt.get(key) ?? i;
        vertexAt.set(key, parent[i]);
    }
    for (let i = 0; i < indices.length; i += 3) {
        const a = root(indices[i]);
        parent[root(indices[i + 1])] = a;
        parent[root(indices[i + 2])] = a;
    }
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

export function buildIslandWorld(Ammo, collision, bytes, island, extra, lanes) {
    const parts = structureCollision(collision, bytes).filter(
        (p) => lanes.includes(p.place) &&
            (p.name === 'square.well.keep-out' || !/keep[-.]?(?:out|in)/.test(p.name)),
    );
    const steps = island.filter((p) => p.name === 'island.steps.collision');
    const ramps = island.filter((p) => p.name === 'island.steps.ramp.collision');
    for (const p of island) {
        if (!steps.includes(p) && !ramps.includes(p) && p.name !== 'island.beds.soil')
            parts.push({ ...p, col: 'trimesh', place: 'island', tag: 'ground' });
    }
    if (!ramps.length && steps.length) ramps.push(stairRamp(steps));
    for (const surface of ramps) {
        parts.push({ ...surface, name: 'island.steps.ramp', col: 'trimesh', place: 'island', tag: 'stairs' });
    }
    const obstacles = [...parts, ...extra].map(part =>
        /^(?:square\.lamp\.|dock\.lamp-|map_room\.lamp_post$)|_sign_board$/.test(part.name)
            ? { ...part, group: 'thin' } : part);
    const world = new GreyWorld(Ammo);
    const { ids } = buildColliders(world, obstacles, { trellis: trellisOf() });
    world.ids = ids;
    if (!island.some(p => p.name === 'island.beds.collision')) {
        for (const soil of island.filter(p => p.name === 'island.beds.soil')) addPlantedBeds(world, soil);
    }
    return world;
}
