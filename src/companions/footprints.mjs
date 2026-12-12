// In pass order. Radius covers the furthest horizontal corner of the authored
// .collision box about the floor pivot, rounded up to a centimetre. Reach fits the moving
// capsule to the longer of the fore/aft extents. Sight also covers the
// visible tools and rotors around a point 25 cm up.
// engine-tests/companions/test/footprints.test.mjs checks both game copies.
export const FOLLOWERS = Object.freeze([
    { slug: 'digger',     radius: 0.29, reach: 0.22, sight: 0.60 },
    { slug: 'grabber',    radius: 0.33, reach: 0.28, sight: 0.52 },
    { slug: 'tractor',    radius: 0.34, reach: 0.28, sight: 0.53 },
    { slug: 'paddleboat', radius: 0.46, reach: 0.41, sight: 0.52 },
    { slug: 'flyer',      radius: 0.43, reach: 0.36, sight: 0.59 },
    { slug: 'rover',      radius: 0.33, reach: 0.27, sight: 0.42 },
]);

// The same controller is used by all followers. Keep its lower bounds for the
// stand-ins and fit a capsule around each passed body's horizontal footprint.
export function fitFlock(settings, count) {
    if (count === 10) settings.outerArcExtra = Math.max(settings.outerArcExtra, 0.75);
    const bodies = Array.from({ length: count }, (_, index) => {
        const model = FOLLOWERS[index];
        const radius = Math.max(settings.capsuleRadius, model?.reach ?? 0);
        return {
            ...settings,
            capsuleRadius: radius,
            separation: model?.radius ?? 0.17, // 15 cm x 8 cm half-extents at the stand-in wheels
            capsuleHeight: Math.max(settings.capsuleHeight, 2 * radius),
            rejoinRadius: Math.max(settings.rejoinRadius, model?.sight ?? 0),
        };
    });
    // Leave 3 cm to steer before contact. At ten the second arc needs
    // 75 cm of room behind the inner one. Other counts use one arc.
    for (const a of bodies) {
        a.gaps = bodies.map(b => Math.max(settings.peerClearance, a.separation + b.separation + 0.03));
    }
    return bodies;
}
