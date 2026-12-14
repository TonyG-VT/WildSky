import type { Entity } from 'playcanvas';
import type { Grass } from '../../../src/world/grass/index.ts';

export function applyIslandLook(island: Entity, grass: Grass | null, colours: Parameters<Grass['setColours']>[0] | null): {
    rockMaterials: string[];
    tuftInstances: number;
    v40: string[];
};
