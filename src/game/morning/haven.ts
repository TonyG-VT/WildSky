import { Entity, StandardMaterial, type RenderComponent } from 'playcanvas';
import { applyIslandLook } from '../../../engine-tests/greybox/page/island-look.mjs';
import { createPorchMask, filterPorchTurf } from '../../../engine-tests/greybox/page/porch-mask.mjs';
import { bindHavenWater, type HavenWaterData } from '../../../engine-tests/greybox/page/haven-water.ts';
import { Water } from '../../world/water/index.ts';
import { installHavenGL } from './haven-gl.mjs';
import { loadPlants } from './plants.ts';
import { Grass, groundDataOf } from '../../world/grass/index.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { fadeBuntingAtLens } from './bunting.ts';
import { loadModel } from './props.ts';

const base = import.meta.env.BASE_URL + 'morning-assets/';
export interface Haven {
    root: Entity;
    installed: Entity[];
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

    const { app, camera } = shell.stage;
    const { colours, porches } = await data('grass.json');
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
    return grass;
}

async function data(name: string) {
    const response = await fetch(base + name);
    if (!response.ok) throw new Error('Haven could not load ' + name);
    return response.json();
}

async function waterLook(shell: Shell, sky: Sky, root: Entity, river: Entity) {
    const { app, device } = shell.stage;
    const water = new Water(device);
    const bindings: HavenWaterData = await data('water-pieces-v10.json');
    const animate = bindHavenWater(shell.stage, sky, water, river, shell.params.tier, bindings, true);
    const update = () => {
        const seconds = shell.clock.now / 1000;
        water.update(seconds);
        animate(seconds);
    };
    app.on('prerender', update);
    root.once('destroy', () => {
        app.off('prerender', update);
        for (const material of water.materials) material.destroy();
    });
}

// The chooser and direct visits use the same scenery. Attach it only when all the pieces are ready.
export async function loadHaven(shell: Shell, sky: Sky): Promise<Haven> {
    const { app } = shell.stage;
    const root = new Entity('Morning in Highwind Haven');
    const installed: Entity[] = [];
    const tier = shell.params.tier;
    const url = (name: string, paired = true) => base + name + (paired && tier === 'low' ? '-low.glb' : '.glb');
    async function add(name: string, paired = true) {
        const entity = await loadModel(app, url(name, paired), tier);
        root.addChild(entity);
        installed.push(entity);
        return entity;
    }
    try {
        // Keep the island first. Walking and the sight tests read it separately.
        const island = await add('island');
        await add('tower', false);
        await add('mill', false);
        const river = await add('water');
        const springTree = await add('tree', false);
        const square = await add('square', false);
        fadeBuntingAtLens(square);
        await add('houses');
        const lamp = await add('path-lamp-v37', false);
        const { ground } = await data('path-lamp-seats.json');
        lamp.translate(0, ground[tier].offsetY, 0);
        const bakery = await add('bakery', false);
        bakery.findByName('bakery.door')?.rotateLocal(0, 88, 0);
        await add('wayIn', false);
        await loadPlants(shell, root, springTree, url('plants'));
        await waterLook(shell, sky, root, river);
        // Grass attaches to the live scene. Install its GLSL instancing shader
        // before yielding to the next frame, even during the loading cover.
        const grass = await groundLook(shell, sky, island, root);
        installHavenGL(shell.stage.device, root, grass);
        return { root, installed };
    } catch (error) {
        root.destroy();
        throw error;
    }
}
