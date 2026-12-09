import { Entity, AppBase, AppOptions, NullGraphicsDevice } from 'playcanvas';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { markersForTier } from '../../engine-tests/greybox/page/terrain-markers.ts';
import { springTreeGrowth } from '../../engine-tests/greybox/page/spring-tree.ts';

let app: AppBase;
beforeAll(() => {
    const device = new NullGraphicsDevice();
    app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    app.init(options);
});
afterAll(() => app.destroy());

it.each(['high', 'low'] as const)('uses the %s floor for markers and the whole trunk collider', tier => {
    const built = readWorld(tier);
    const terrain = built.collision.islandTiers[tier];
    const haven = new Entity('island');
    app.root.addChild(haven);
    const marker = new Entity('spot.water.fall-rim');
    haven.addChild(marker);
    const spots = markersForTier(haven, built, tier);
    expect(marker.getPosition().y).toBeCloseTo(terrain.spotFloors['water.fall-rim'], 6);
    expect(spots['water.fall-rim']!.pos[1]).toBeCloseTo(marker.getPosition().y, 6);
    const parts = worldCollision(built, built.collisionBytes, []);
    for (const tree of built.collision.trunks) {
        const trunk = parts.find((p: { name: string }) => p.name === tree.name);
        const y = trunk.faces.flat().map((p: number[]) => p[1]);
        const seated = tree.y + terrain.treeOffsets[tree.name];
        expect(Math.min(...y)).toBeCloseTo(seated - 0.20, 5);
        expect(Math.max(...y)).toBeCloseTo(seated + Math.min(tree.height, 4), 5);
    }
});

it('reveals root stages at their authored scales and preserves them through repeated toggles', () => {
    const tree = new Entity('young tree');
    app.root.addChild(tree);
    for (let i = 1; i <= 6; i++) tree.addChild(new Entity('AWST_Branch_00' + i));
    const roots = [1, 2, 3].map(i => new Entity('AWST_RootDepth_00' + i));
    for (const root of roots) tree.addChild(root);
    roots[0]!.setLocalScale(2, 3, 4);
    roots[1]!.setLocalScale(0, 0, 0);
    roots[2]!.setLocalScale(0, 0, 0);
    const growth = springTreeGrowth(tree, [
        { name: roots[1]!.name, extras: { aw_active_scale: [2, 1, 0.5] } },
        { name: roots[2]!.name, extras: { aw_active_scale: 0.75 } }
    ]);
    for (const depth of [3, 1, 2, 3]) {
        growth.setRootDepth(depth);
        expect(roots.map(root => root.enabled)).toEqual(roots.map((_, i) => i < depth));
    }
    expect(roots.map(root => root.getLocalScale().toArray())).toEqual([[2, 3, 4], [2, 1, 0.5], [0.75, 0.75, 0.75]]);
});
