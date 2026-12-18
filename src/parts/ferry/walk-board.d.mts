import type { IslandWalk, WalkFrame } from '../../game/morning/island-walk.mjs';
import type { MorningWorld } from '../../game/morning/island-world.mjs';

export function deckWalk(ammo: unknown): {
    world: MorningWorld;
    walk: Pick<IslandWalk, 'place' | 'child'> & {
        step(dt: number, input: Parameters<IslandWalk['step']>[1]): WalkFrame;
    };
    openGate(): void;
    closeGate(): void;
    shutBerth(): void;
};
