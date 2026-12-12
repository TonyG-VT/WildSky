declare module '*/aw-haven-square-v16/square-v38-game.mjs' {
    import type { AppBase, ContainerResource, Entity } from 'playcanvas';
    export function mountMarket(
        app: AppBase,
        container: ContainerResource,
        walk: unknown,
        readTime: () => { position: number },
    ): { entity: Entity; cut: { surfaces: { terrain: string; changed_triangles: number }[] } };
}
declare module '*/bakery-depth.mjs' {
    export function bakeryJamb(root: import('playcanvas').Entity, tier: 'low' | 'high'): number;
}
declare module '*/market-edge.mjs' {
    import type { AppBase, Entity } from 'playcanvas';
    export function dressMarketEdge(app: AppBase, root: Entity): void;
}
