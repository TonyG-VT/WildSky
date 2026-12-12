declare module '*/aw-haven-plants/plant-collision.mjs' {
    type Offsets = Record<string, number>;
    export function plantCollision(
        walk: unknown,
        seats: { treeOffsets: Offsets; bushOffsets: Offsets; windfallOffsets: Offsets },
    ): import('./island-world.mjs').Surface[];
}
