import type { Entity } from 'playcanvas';
import { spotsOf } from '../src/spots.mjs';

type Spot = { frame: string; pos: [number, number, number] };

/** The comparison GLB stores the high-tier pose. Reseat its scene markers on the loaded ground. */
export function markersForTier(haven: Entity, built: object, tier: 'high' | 'low') {
    const spots = spotsOf({ ...built, tier }) as Record<string, Spot>;
    for (const [name, spot] of Object.entries(spots)) {
        if (spot.frame === 'world') haven.findByName('spot.' + name)?.setPosition(...spot.pos);
    }
    return spots;
}
