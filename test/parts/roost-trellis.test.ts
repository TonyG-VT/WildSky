import { AppBase, AppOptions, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { expect, it, vi } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { shapes } from '../../src/game/morning/props.ts';
import { trellisGuide } from '../../src/parts/roost/trellis.ts';

it.each(['high', 'low'])('places the two boot prints where the island offers a climb (%s)', async tier => {
    const built = readWorld(tier);
    const land = worldCollision(built, built.collisionBytes, []).filter((p: {place: string}) => p.place === 'island');
    const walk = new IslandWalk(buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, land, [], ['bakery','way-in']));
    const device = new NullGraphicsDevice(), app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    app.init(options);
    try {
        const guide = trellisGuide(app.root, shapes());
        const prints = app.root.findByName('Trellis footsteps')!;
        function check(down: boolean) {
            expect(prints.enabled).toBe(true);
            const toe = prints.findByName('toe')!.getPosition(), heel = prints.findByName('heel')!.getPosition();
            const tip = prints.findByName('brass tip')!.getPosition();
            const face = down ? 1 : -1;
            expect((toe.x - heel.x) * face).toBeGreaterThan(0);
            expect((tip.x - toe.x) * face).toBeGreaterThan(0);
            const {x,y,z} = prints.getPosition();
            walk.place([x,y,z], face * 90);
            expect(walk.child.findAction()).toMatchObject({kind:'climb', descending:down});
        }
        guide([0,.06,1.8], false, true);
        expect(prints.enabled).toBe(false);
        // The blind player tried E at this pose just short of the first rung.
        guide([-20.086,.032,-2.387], false, false);
        expect(prints.enabled).toBe(false);
        guide([-20.086,.032,-2.387], false, true);
        check(false);
        guide([-20.49,1.85,-2.6], false, true);
        expect(prints.enabled).toBe(false);
        guide([-21.21,3.613,-2.6], true, false);
        check(true);
        vi.stubGlobal('document', {querySelector: () => ({})});
        guide([-21.21,3.613,-2.6], true, false);
        expect(prints.enabled).toBe(false);
    } finally {
        vi.unstubAllGlobals();
        app.destroy();
    }
});
