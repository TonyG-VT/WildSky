import type { PlantResult } from '../../../src/world/grass/plant.ts';

export function createPorchMask(document: { components: { polygons: number[][][] }[] }): {
    overlaps(x0: number, z0: number, x1: number, z1: number): boolean;
    match(x: number, z: number, radius?: number): object | null;
};
export function filterPorchTurf(result: PlantResult, mask: ReturnType<typeof createPorchMask>, options?: { animatedMargin?: boolean }): PlantResult;
