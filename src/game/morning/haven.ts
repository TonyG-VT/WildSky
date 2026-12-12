import { Entity, StandardMaterial, type RenderComponent } from 'playcanvas';
import { applyIslandLook } from '../../../engine-tests/greybox/page/island-look.mjs';
import { createPorchMask, filterPorchTurf } from '../../../engine-tests/greybox/page/porch-mask.mjs';
import townUrl from '../../../art/3d/greybox/haven-greybox.glb?url';
import { Grass, groundDataOf } from '../../world/grass/index.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { fadeBuntingAtLens } from './bunting.ts';
import { loadModel } from './props.ts';

const base = import.meta.env.BASE_URL + 'morning-assets/';
export interface Haven {
    root: Entity;
    installed: Entity[];
    town: Entity;
}

async function groundLook(shell: Shell, sky: Sky, island: Entity, root: Entity) {
    const ground = island.findByName('island.ground');
    if (!(ground instanceof Entity)) throw new Error('Missing island.ground');
    const surfaces = groundDataOf(ground);
    if (!surfaces.length) throw new Error('Missing island grass coverage');
    // The red channel is planting density. Multiplying the baked maps by it blacks out
    // bare paths. Leave the other models' painted vertex colours alone.
    for (const render of ground.findComponents('render') as RenderComponent[]) {
        for (const { material } of render.meshInstances) {
            if (material instanceof StandardMaterial && material.diffuseVertexColor) {
                material.diffuseVertexColor = false;
                material.update();
            }
        }
    }

    // The walking island's grass is a WebGPU shader. Its colour and porch footprints
    // belong to the same locked island as the density channel.
    const { app, camera, device } = shell.stage;
    if (!device.isWebGPU) return;
    const response = await fetch(base + 'grass.json');
    if (!response.ok) throw new Error('Haven grass data did not load');
    const { colours, porches } = await response.json();
    const mask = createPorchMask(porches);
    const grass = new Grass(app, { tier: shell.params.tier });
    const update = () => grass.update(camera.getPosition(), shell.clock.now / 1000);
    root.once('destroy', () => {
        app.off('prerender', update);
        grass.destroy();
    });
    applyIslandLook(island, grass, colours);
    grass.plant(surfaces, { filterPlanted: (raw) => filterPorchTurf(raw, mask, { animatedMargin: true }) });
    grass.followSun(sky.sun);
    app.on('prerender', update);
}

// The chooser and direct visits use the same scenery. Attach it only when all the pieces are ready.
export async function loadHaven(shell: Shell, sky: Sky): Promise<Haven> {
    const { app } = shell.stage;
    const root = new Entity('Morning in Highwind Haven');
    const installed: Entity[] = [];
    try {
        for (const model of ['island', 'tower', 'mill', 'water', 'tree', 'square', 'houses', 'bakery', 'wayIn']) {
            const file = model === 'island' && shell.params.tier === 'low' ? 'island-low' : model;
            const e = await loadModel(app, base + file + '.glb', shell.params.tier);
            root.addChild(e);
            if (model === 'square') fadeBuntingAtLens(e);
            if (model === 'bakery') e.findByName('bakery.door')?.rotateLocal(0, 88, 0);
            installed.push(e);
        }
        const town = await loadModel(app, townUrl, shell.params.tier);
        root.addChild(town);
        for (const r of town.findComponents('render') as RenderComponent[])
            r.enabled = /^(tree|orchard)\./.test(r.entity.name) && !r.entity.name.endsWith('.collision');
        await groundLook(shell, sky, installed[0], root);
        return { root, installed, town };
    } catch (error) {
        root.destroy();
        throw error;
    }
}
