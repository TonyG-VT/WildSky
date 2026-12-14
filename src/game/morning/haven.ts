import { Entity, Mesh, SEMANTIC_NORMAL, TYPE_INT8, StandardMaterial, type RenderComponent } from 'playcanvas';
import { applyIslandLook } from '../../../engine-tests/greybox/page/island-look.mjs';
import { bindHavenWater, useRiverStones, type HavenWaterData } from '../../../engine-tests/greybox/page/haven-water.ts';
import { Water } from '../../world/water/index.ts';
import { installHavenGL } from './haven-gl.mjs';
import { loadPlants } from './plants.ts';
import { Grass, GRASS_TIERS, groundDataOf } from '../../world/grass/index.ts';
import { plantAside } from './grass-aside.ts';
import { breathe, inSlices } from '../../stage/slices.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { Shell } from '../shell.ts';
import { fadeBuntingAtLens } from './bunting.ts';
import { containerFor, containersAhead, loadModel } from './props.ts';
import { applyWorldAnisotropy } from '../../world/texture-filtering.ts';
import { joinFarShadows } from '../../world/far-shadows.ts';
export { joinedUnder } from '../../world/far-shadows.ts';
import { mountMarket } from '../../../engine-tests/greybox/library/aw-haven-square-v16/square-v38-game.mjs';
import { bakeryJamb } from './bakery-depth.mjs';
import { dressMarketEdge } from './market-edge.mjs';
import { meshPositions } from './mesh-positions.ts';
import { hideLegacy, showRoostState } from './roost.mjs';

const base = import.meta.env.BASE_URL + 'morning-assets/';
export interface Haven {
    root: Entity;
    /** The grass stands beside the town, not under its root. Hidden until whoever shows the town shows it too. */
    grass: Entity;
    installed: Entity[];
    wheelDegreesPerSecond: number;
}

/** Reads the ground and has its grass planted while the town's other pieces come. Gives back what puts the grass in:
 *  that waits its turn, because where two things lie equally deep, the engine's picture goes by the order they were made in. */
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
    // Include the enlarged shop and the paved yard in the existing grass exclusion.
    porches.components.push({"id": "bakery-7x8", "house": "bakery", "kind": "threshold", "polygons": [[[-29.65, -0.9], [-20.95, -0.9], [-20.95, 6.8], [-29.65, 6.8]], [[-20.95, -3.8], [-17, -3.8], [-17, 5.9], [-20.95, 5.9]]]});
    const how = { tier: GRASS_TIERS[shell.params.tier], seed: 1 };
    const planted = await plantAside({ surfaces, ...how, porches });
    return async () => {
        const grass = new Grass(app, how);
        grass.root.enabled = false;
        const update = () => grass.update(camera.getPosition(), shell.clock.now / 1000);
        root.once('destroy', () => {
            app.off('prerender', update);
            grass.destroy();
        });
        applyIslandLook(island, grass, colours);
        await inSlices(grass.plantSteps(surfaces, { planted }));
        grass.followSun(sky.sun);
        app.on('prerender', update);
        return grass;
    };
}

async function data(name: string) {
    const response = await fetch(base + name);
    if (!response.ok) throw new Error('Haven could not load ' + name);
    return response.json();
}

async function waterLook(shell: Shell, sky: Sky, root: Entity, river: Entity, mill: Entity) {
    const { app, device } = shell.stage;
    const water = new Water(device);
    const bindings: HavenWaterData = await data('water-pieces-v13.json');
    const wheelData = bindings.tiers[shell.params.tier === 'low' ? 'lite' : 'high'].wheel;
    if (!wheelData) throw new Error('Missing wheel flow data');
    const wheel = mill.findByName(wheelData.node);
    if (!(wheel instanceof Entity)) throw new Error('Missing windmill wheel');
    const animate = bindHavenWater(shell.stage, sky, water, river, shell.params.tier, bindings, true, wheel);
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
    return { water, wheelDegreesPerSecond: wheelData.deg_per_s };
}

// v38 cuts only the displayed ground. Its new mesh uses separate vertex streams.
// Unlike WebGPU, WebGL keeps v40's signed normals in a three-byte field. Expand
// that field before the cut so each normal starts on an aligned boundary.
function alignGroundNormals(island: Entity) {
    const ground = island.findByName('island.ground') as Entity;
    for (const render of ground.findComponents('render') as RenderComponent[]) {
        for (const instance of render.meshInstances) {
            const source = instance.mesh;
            const fields = source?.vertexBuffer?.format.elements;
            if (!source || !fields?.some(f => f.name === SEMANTIC_NORMAL && f.dataType === TYPE_INT8 && f.numComponents === 3))
                continue;
            const aligned = new Mesh(source.device);
            for (const field of fields) {
                const data: number[] = [];
                source.getVertexStream(field.name, data);
                if (field.name === SEMANTIC_NORMAL) aligned.setNormals(data.map(x => Math.max(-1, x / 127)));
                else aligned.setVertexStream(field.name, data, field.numComponents, undefined, field.dataType, field.normalize, field.asInt);
            }
            const indices: number[] = [];
            source.getIndices(indices);
            aligned.setIndices(indices);
            aligned.update();
            instance.mesh = aligned;
        }
    }
}

function marketMaterials(root: Entity) {
    for (const render of root.findComponents('render') as RenderComponent[]) {
        for (const { material } of render.meshInstances) {
            if (!material?.getParameter('marketResponse')) continue;
            material.shaderChunksVersion = '2.24';
            // The market declares this uniform for every receiver. Only the
            // paving actually reads it and receives live values from the clock.
            if (!material.getParameter('marketDawn')) material.setParameter('marketDawn', 0);
        }
    }
}

// What the game finds by name and moves or changes: these keep their own shadows far off.
const MOVES = /^(clock_tower_(bell|hand)_.+|SQ_scale_(beam|pan_.+)|windmill_(sails|wheel)|AWST_.+|bakery\.door|Market slate|Chalk face)$|well.*water/i;

/** The far shadows of all that stands still under the town's root, in a few joined pieces. Again for what a visit adds.
 *  It only saves time: should it fail, what isn't joined yet goes on casting its own. */
export const joinShadows = (shell: Shell, sky: Sky, root: Entity) =>
    joinFarShadows(shell.stage.app, sky.sun, root, MOVES, breathe).catch((e) => shell.onError('Far shadows: ' + String(e)));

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
    // While one piece is unpacked, the next ones are on their way. Last come the visit's two, for whoever opens one.
    const waterName = tier === 'low' ? 'water-game-lite-v13' : 'water-game-v13';
    root.once('destroy', containersAhead(app, [
        url('island'), url('tower'), url('mill'), url(waterName, false), url('river-stones'),
        url('tree', false), url('square'), url('houses'),
        url('path-lamp-v37', false), ...['bakery', 'wayIn', 'map-room', 'plants'].map((name) => url(name)),
    ], [base + 'child.glb', base + 'tassel.glb']));
    try {
        // Keep the island first. Walking and the sight tests read it separately.
        const island = await add('island');
        const putIn = groundLook(shell, sky, island, root);
        putIn.catch(() => undefined); // (It is said below, where the grass is put in.)
        await add('tower');
        const mill = await add('mill');
        const river = await add(waterName, false);
        useRiverStones(river, await loadModel(app, url('river-stones'), tier), tier);
        const springTree = await add('tree', false);
        const square = await containerFor(app, url('square'));
        applyWorldAnisotropy(square, tier, app.graphicsDevice.maxAnisotropy);
        const walk = await data('square-v38-walk.json');
        await add('houses');
        const lamp = await add('path-lamp-v37', false);
        const { ground } = await data('path-lamp-seats.json');
        lamp.translate(0, ground[tier].offsetY, 0);
        const bakery = await add('bakery');
        bakeryJamb(bakery, tier);
        bakery.findByName('bakery.door')?.rotateLocal(0, 88, 0);
        const wayIn = await add('wayIn');
        const roost = await add('roost');
        hideLegacy(wayIn, meshPositions);
        showRoostState(roost, 'open', 'blank');
        await add('map-room');
        await loadPlants(shell, root, springTree, url('plants'));
        const { water, wheelDegreesPerSecond } = await waterLook(shell, sky, root, river, mill);
        // Grass attaches to the live scene, hidden. Install its GLSL instancing
        // shader before it is drawn for the first time.
        const grass = await (await putIn)();
        // v38 fits the visible paving against island.ground by searching app.root.
        // Give it the island synchronously, after grass sampling. The chooser
        // takes ownership of the detached town. The walk floor stays in c18.
        if (app.graphicsDevice.isWebGL2) alignGroundNormals(island);
        app.root.addChild(root);
        try {
            const market = mountMarket(app, square, walk, () => sky.time());
            market.entity.reparent(root);
            if (!market.cut.surfaces.some(s => s.changed_triangles > 0)) throw new Error('Missing market ground fit');
            installed.push(market.entity);
            marketMaterials(market.entity);
            dressMarketEdge(app, market.entity);
            fadeBuntingAtLens(market.entity);
            const wells = market.entity.find(n => /well.*water/i.test(n.name)) as Entity[];
            for (const well of wells) {
                if (well.render) water.add('still', well.render.meshInstances, () => ({ x: 1, z: 0 }));
            }
        } finally {
            app.root.removeChild(root);
        }
        installHavenGL(shell.stage.device, root, grass);
        await joinShadows(shell, sky, root);
        return { root, grass: grass.root, installed, wheelDegreesPerSecond };
    } catch (error) {
        root.destroy();
        throw error;
    }
}
