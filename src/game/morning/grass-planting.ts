// Plants the town's grass: where each blade grows, and none by a porch.
import { createPorchMask, filterPorchTurf } from '../../../engine-tests/greybox/page/porch-mask.mjs';
import { plantGround, seedOf, type GroundData, type PlantResult } from '../../world/grass/plant.ts';
import type { GrassTier } from '../../world/grass/tiers.ts';

export interface Ask {
    surfaces: readonly GroundData[];
    tier: GrassTier;
    seed: number;
    porches: Parameters<typeof createPorchMask>[0];
}

export function plantAll({ surfaces, tier, seed, porches }: Ask): PlantResult[] {
    const mask = createPorchMask(porches);
    return surfaces.map((ground, place) =>
        filterPorchTurf(plantGround(ground, { tier, seed: seedOf(seed, place) }), mask, { animatedMargin: true }));
}
