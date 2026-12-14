import { clamp, DEG } from './math.mjs';

export function assertWorld(world) {
    for (const name of ['groundAt', 'sweepCapsule', 'sweepSphere', 'ray']) {
        if (typeof world?.[name] !== 'function') throw new Error(`CompanionWorld needs ${name}()`);
    }
    return world;
}

export function groundAt(world, x, z, aroundY = null) {
    return world.groundAt(x, z, aroundY);
}

export function walkableGround(world, x, z, aroundY, maxSlopeDeg = 35) {
    const ground = world.groundAt(x, z, aroundY);
    if (!ground) return null;
    const normalLength = Math.hypot(...ground.normal) || 1;
    const slope = Math.acos(clamp(ground.normal[1] / normalLength, -1, 1)) / DEG;
    return slope <= maxSlopeDeg ? ground : null;
}

export function sphereClear(world, at, radius) {
    if (world.sphereClear) return world.sphereClear(at, radius);
    const probes = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    return probes.every((d) => !world.sweepSphere(at, [at[0] + d[0] * 1e-5, at[1] + d[1] * 1e-5, at[2] + d[2] * 1e-5], radius).hit);
}
