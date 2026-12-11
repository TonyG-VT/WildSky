/**
 * @typedef {[number, number, number]} V3
 * @typedef {{ id: string, label: string, pos: V3, radius: number }} NextPlace
 * @typedef {{ t: number, pos: V3, vel: V3, yaw: number, grounded: boolean, onStairs: boolean, jumping: boolean, carrying: boolean }} ChildPose
 * @typedef {{ y: number, normal: V3, frame: object|null, id?: number }} GroundHit
 * @typedef {{ hit: boolean, fraction: number, point?: V3, normal?: V3, id?: number }} SweepHit
 * @typedef {{
 *   groundAt(x: number, z: number, aroundY?: number|null): GroundHit|null,
 *   sweepCapsule(from: V3, to: V3, radius: number, height: number): SweepHit,
 *   sweepSphere(from: V3, to: V3, radius: number): SweepHit,
 *   ray(from: V3, to: V3): SweepHit,
 *   rampPath?(from: V3, to: V3): V3[]|null,
 *   sphereClear?(at: V3, radius: number): boolean
 * }} CompanionWorld
 */

export function validateChild(child) {
    for (const key of ['t', 'yaw']) if (!Number.isFinite(child?.[key])) throw new Error(`child.${key} must be finite`);
    for (const key of ['pos', 'vel']) {
        if (!Array.isArray(child?.[key]) || child[key].length !== 3 || !child[key].every(Number.isFinite)) throw new Error(`child.${key} must be [x, y, z]`);
    }
    for (const key of ['grounded', 'onStairs', 'jumping', 'carrying']) if (typeof child?.[key] !== 'boolean') throw new Error(`child.${key} must be boolean`);
    return child;
}

export function validateNextPlace(nextPlace) {
    if (nextPlace === null) return null;
    if (!nextPlace || typeof nextPlace.id !== 'string' || typeof nextPlace.label !== 'string') throw new Error('NextPlace needs string id and label');
    if (!Array.isArray(nextPlace.pos) || nextPlace.pos.length !== 3 || !nextPlace.pos.every(Number.isFinite)) throw new Error('NextPlace.pos must be [x, y, z]');
    if (!(nextPlace.radius > 0) || !Number.isFinite(nextPlace.radius)) throw new Error('NextPlace.radius must be over 0');
    return nextPlace;
}
