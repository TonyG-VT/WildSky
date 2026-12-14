// Plants the town's grass: where each blade grows, and none by a porch.
import { createPorchMask, filterPorchTurf } from '../../../engine-tests/greybox/page/porch-mask.mjs';
import { plantGround, seedOf, type GroundData, type PlantResult } from '../../world/grass/plant.ts';
import type { GrassTier } from '../../world/grass/tiers.ts';

export interface Ask {
    surfaces: readonly GroundData[];
    tier: GrassTier;
    seed: number;
    reportRemoved?: boolean;
    porches: Parameters<typeof createPorchMask>[0];
}

export function plantAll({ surfaces, tier, seed, porches, reportRemoved }: Ask): (PlantResult & { removed?: number })[] {
    const mask = createPorchMask(porches);
    return surfaces.map((ground, place) => {
        const raw = plantGround(ground, { tier, seed: seedOf(seed, place) });
        const result = filterPorchTurf(raw, mask, { animatedMargin: true });
        return reportRemoved ? { ...result, removed: raw.blades - result.blades } : result;
    });
}
