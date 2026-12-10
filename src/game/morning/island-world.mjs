// A fresh Bullet heap belongs to each visit. The game and the Node probes use this same builder.
import { buildColliders, GreyWorld, trellisOf } from '../../../engine-tests/greybox/src/world.mjs';
import { structureCollision } from '../../../engine-tests/greybox/src/world-collision.mjs';
import { stairRamp } from './stair-ramp.mjs';

export function buildIslandWorld(Ammo, collision, bytes, island, extra, lanes) {
    const parts = structureCollision(collision, bytes).filter(
        (p) => lanes.includes(p.place) && !/keep[-.]?(?:out|in)|^water\./.test(p.name),
    );
    const steps = island.filter((p) => p.name === 'island.steps.collision');
    const ramps = island.filter((p) => p.name === 'island.steps.ramp.collision');
    for (const p of island) {
        if (!steps.includes(p) && !ramps.includes(p))
            parts.push({ ...p, col: 'trimesh', place: 'island', tag: 'ground' });
    }
    for (const surface of ramps.length ? ramps : [stairRamp(steps)]) {
        parts.push({ ...surface, name: 'island.steps.ramp', col: 'trimesh', place: 'island', tag: 'stairs' });
    }
    parts.push(...extra);
    const world = new GreyWorld(Ammo);
    const { ids } = buildColliders(world, parts, { trellis: trellisOf() });
    return Object.assign(world, { ids });
}
