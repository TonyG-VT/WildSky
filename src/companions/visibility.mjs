import { ballInView, frustumPlanes, outOfView } from '../../studio-skills/scene-staging/scripts/offstage.mjs';
import { sphereClear, walkableGround } from './world.mjs';

export function visibilityOf(camera) {
    if (!camera) return () => true;
    if (typeof camera.seen === 'function') return (point, radius) => camera.seen(point, radius);
    if (camera.viewProj) {
        const planes = frustumPlanes(camera.viewProj, { depth: camera.depth ?? 'gl' });
        return (point, radius) => {
            const p = Array.isArray(point) ? point : [point.x, point.y, point.z];
            return ballInView(planes, { x: p[0], y: p[1], z: p[2] }, radius);
        };
    }
    return () => true;
}

// A single ray can land on a shelf with the wheels over a steep edge.
function supported(world, x, y, z, radius, slope, drop) {
    return [[radius, 0], [-radius, 0], [0, radius], [0, -radius]].every(([dx, dz]) => {
        const ground = walkableGround(world, x + dx, z + dz, y, slope);
        return ground && Math.abs(ground.y - y) <= drop;
    });
}

export function findRejoinSpot({ world, child, camera, radius, bodyRadius = radius, reaches, ways, lift, maxSlopeDeg, maxDrop = Infinity, reserved = [], middle = null }) {
    const seen = visibilityOf(camera);
    const result = outOfView({
        from: { x: child[0], y: child[1], z: child[2] },
        radius,
        seen,
        walkable: (x, z) => {
            const ground = walkableGround(world, x, z, child[1], maxSlopeDeg);
            return !!ground && Math.abs(ground.y - child[1]) <= maxDrop
                && reserved.every((spot) => Math.hypot(x - spot.pos[0], z - spot.pos[2]) >= spot.gap)
                && sphereClear(world, [x, ground.y + bodyRadius + 0.08, z], bodyRadius)
                && (!world.staticGround || supported(world, x, ground.y, z, bodyRadius, maxSlopeDeg, maxDrop));
        },
        heightAt: (x, z) => world.groundAt(x, z, child[1])?.y ?? child[1],
        middle: middle ?? camera?.middle ?? null,
        reach: reaches,
        ways,
        lift,
    });
    return result ? [result.x, result.y, result.z] : null;
}
