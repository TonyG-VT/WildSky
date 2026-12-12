// The part of the crew kit's PlayCanvas player used by the game.
import type { AppBase, Asset, ContainerResource, Entity, AnimTrack } from 'playcanvas';

export interface Rig {
    id: string;
    slug: string;
    clips: Record<string, { length: number; ground_speed_mps?: number; turn_deg_per_s?: number }>;
}

interface Loaded {
    asset: Asset;
    container: ContainerResource;
    tracks: Map<string, AnimTrack>;
}

export function loadContainer(app: AppBase, url: string, name: string): Promise<Loaded>;

export class Gearling {
    constructor(app: AppBase, loaded: Loaded, rig: Rig, options: {
        name: string;
        seed: number;
        parent: Entity;
        cullBoxes: Record<string, { min: number[]; max: number[] }>;
    });
    readonly entity: Entity;
    readonly rig: Rig;
    play(name: string, options?: { at?: number; speed?: number; fade?: number }): this;
    setRate(speed: number, at?: number): void;
    rest(): this;
    setFold(amount: number): this;
    update(time: number): void;
    destroy(): void;
}
