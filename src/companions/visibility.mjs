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

export function findRejoinSpot({ world, child, camera, radius, reaches, ways, lift, maxSlopeDeg, maxDrop = Infinity, reserved = [], middle = null }) {
    const seen = visibilityOf(camera);
    const result = outOfView({
        from: { x: child[0], y: child[1], z: child[2] },
        radius,
        seen,
        walkable: (x, z) => {
            const ground = walkableGround(world, x, z, child[1], maxSlopeDeg);
            return !!ground && Math.abs(ground.y - child[1]) <= maxDrop
                && reserved.every((spot) => Math.hypot(x - spot.pos[0], z - spot.pos[2]) >= spot.gap);
        },
        heightAt: (x, z) => world.groundAt(x, z, child[1])?.y ?? child[1],
        middle: middle ?? camera?.middle ?? null,
        reach: reaches,
        ways,
        lift,
    });
    if (!result) return null;
    const point = [result.x, result.y, result.z];
    const centre = [point[0], point[1] + lift, point[2]];
    return sphereClear(world, centre, radius) ? point : null;
}
