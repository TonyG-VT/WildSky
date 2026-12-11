// The island from straight above, for the small map's picture. tools/small-map/render-island.mjs drives it
// through window.__smallMapRender and takes the pictures; nothing here is part of the game.
//
// It draws what the morning scene draws (src/game/morning/workshop.ts: the morning models from the
// morning-assets plugin, both visits' pieces together, and the grey box's trees and orchard), in the world's own
// frame, with the game's own stage, sun, sky light, tone and grade at midday, and the island's ground and rock
// the way the walking island draws them (engine-tests/greybox/page/main.ts: the ground's grass amounts are not
// a colour; island-look.mjs). Left out for a clean map: the grass blades, the sky's own drawings (dome, cloud
// sea, far islands), the haze (it is measured from the eye, and this eye hangs 160 m up), the drifting cloud
// shadows and the faint bloom.
//
// The camera looks straight down through an orthographic lens: the picture's top is north (-z) and its right is
// east (+x), and a world point (x, z) lands at
//   u = (x - west) / (east - west) * width,   v = (z - north) / (south - north) * height.
import {
    Asset, Color, Entity, FOG_NONE, PROJECTION_ORTHOGRAPHIC, PROJECTION_PERSPECTIVE, StandardMaterial,
    type ContainerResource, type RenderComponent
} from 'playcanvas';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { startStage, type StartedStage } from '../../src/stage/stage.ts';
import { createSky } from '../../src/world/sky/sky.ts';
import townUrl from '../../art/3d/greybox/haven-greybox.glb?url';
// the walking island's own look for the island (rock shade), as engine-tests/greybox draws it
import { applyIslandLook } from '../greybox/page/island-look.mjs';

/** The morning scene's pieces, plus the bakery and the way in (the picture had holes where those stand).
 *  tools/small-map/render-island.mjs lists the same keys when it records what the picture was made from. */
const PIECES = ['island', 'tower', 'mill', 'water', 'tree', 'square', 'houses', 'bakery', 'wayIn'] as const;

const q = new URLSearchParams(location.search);
const num = (name: string, fallback: number): number => {
    const v = Number(q.get(name));
    return q.has(name) && Number.isFinite(v) ? v : fallback;
};
/** The picture's middle (world metres) and its half width. */
const FRAME = { x: num('x', -45), z: num('z', -15), half: num('half', 100) };
/** More models to draw, as served paths (?also=/a.glb,/b.glb): new pieces the island gets later. */
const ALSO = (q.get('also') ?? '').split(',').map((s) => s.trim()).filter((s) => s.startsWith('/'));

const errors: string[] = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String((e.reason as Error)?.message ?? e.reason)));

interface Hook {
    ready: boolean;
    failed?: string;
    errors: string[];
    info: Record<string, unknown>;
    /** The clear colour behind the island (0..1), then a few frames so the picture settles. */
    setBackground(rgb: [number, number, number]): Promise<void>;
    /** Hides the island and draws a white disc of `radius` metres at each point, high above everything. */
    markers(points: [number, number][], radius: number): Promise<void>;
    /** For looking only: a perspective eye at `eye` looking at `target` (world metres), the sky drawn again. */
    view(eye: [number, number, number], target: [number, number, number]): Promise<void>;
    /** What is drawn over a world spot: each shown mesh whose bounds hold (x, z), highest first. */
    probe(x: number, z: number): { node: string; material: string; top: number; bottom: number }[];
}
const hook: Hook = {
    ready: false, errors, info: {},
    setBackground: () => Promise.reject(new Error('not ready')),
    markers: () => Promise.reject(new Error('not ready')),
    probe: () => [],
    view: () => Promise.reject(new Error('not ready'))
};
(window as unknown as { __smallMapRender: Hook }).__smallMapRender = hook;

function loadContainer(stage: StartedStage, url: string): Promise<ContainerResource> {
    return new Promise((resolve, reject) => {
        const asset = new Asset(url, 'container', { url });
        stage.app.assets.add(asset);
        asset.once('load', () => resolve(asset.resource as ContainerResource));
        asset.once('error', (e: unknown) => reject(new Error(`${url}: ${String(e)}`)));
        stage.app.assets.load(asset);
    });
}

/** A flat colour for the map picture. The water mesh stores shader weights in COLOR_0; drawn as a colour they streak. */
function flatColour(r: number, g: number, b: number): StandardMaterial {
    const m = new StandardMaterial();
    m.diffuse = new Color(r, g, b);
    m.diffuseVertexColor = false;
    m.emissiveVertexColor = false;
    m.emissive = new Color(0, 0, 0);
    m.useLighting = true;
    m.update();
    return m;
}

/** Water as a plain colour: blue for the body, off-white for the foam. Glow, beads, mist and spray stay hidden. */
function calmWater(root: Entity): void {
    const body = flatColour(0.42, 0.66, 0.78);
    const foam = flatColour(0.93, 0.95, 0.96);
    for (const r of root.findComponents('render') as RenderComponent[]) {
        const name = r.entity.name;
        if (/glow|bead|mist|spray|puff|card/i.test(name)) {
            r.enabled = false;
            continue;
        }
        const mat = /foam|white|tongue|splash|churn/i.test(name) ? foam : body;
        for (const mi of r.meshInstances) mi.material = mat;
    }
}

/** A model as the morning scene shows it: collision and keep-out shapes hidden (props.ts loadModel). */
async function model(stage: StartedStage, url: string): Promise<Entity> {
    const root = (await loadContainer(stage, url)).instantiateRenderEntity();
    for (const r of root.findComponents('render') as RenderComponent[]) {
        if (/collision|keepout/i.test(r.entity.name)) r.enabled = false;
    }
    return root;
}

async function main(): Promise<void> {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    const clock = new GameClock({ onError: (err: unknown) => errors.push(`clock: ${String(err)}`) });
    const stage = await startStage(canvas, clock, {
        still: true, maxPixelRatio: 2, base: '/',
        onDeviceFailed: (why) => errors.push(`device: ${why}`),
        onError: (m) => errors.push(m)
    });
    const { app } = stage;
    const sky = await createSky(stage, clock, {
        tier: 'high', builtIslands: false, cloudShadows: false, onError: (m) => errors.push(m)
    });
    sky.setTime('midday');
    sky.show();
    // the sky's light and tone stay; its own drawings go (the greybox page's ?hide=sky does the same)
    sky.root.enabled = false;
    sky.tone?.setBloom(false);
    // one shadow map over the whole island: the engine can't split an orthographic lens's shadows into cascades
    const sun = sky.sun.light!;
    sun.numCascades = 1;
    sun.shadowResolution = 4096;
    // no haze: it is measured from the eye, which hangs far above the island here
    app.scene.fog.type = FOG_NONE;

    const world = new Entity('small-map island');
    app.root.addChild(world);
    const loaded: Entity[] = [];
    for (const key of PIECES) {
        const piece = await model(stage, `/morning-assets/${key}.glb`);
        piece.name = key;
        loaded.push(piece);
        world.addChild(piece);
    }
    for (const url of ALSO) world.addChild(await model(stage, url));
    const town = await model(stage, townUrl);
    world.addChild(town);
    for (const r of town.findComponents('render') as RenderComponent[]) {
        r.enabled = /^(tree|orchard)\./.test(r.entity.name) && !r.entity.name.endsWith('.collision');
    }
    // The ground's COLOR_0 holds how much grass grows there, not a colour: drawn as a colour it turns the paths,
    // the plaza and the building plots black (src/world/grass/ground.ts). The walking island
    // (engine-tests/greybox/page/main.ts) switches it off, and so does this picture.
    const island = loaded[0]!;
    calmWater(loaded[PIECES.indexOf('water')]!);
    let grounds = 0;
    for (const node of island.find((e) => e.name === 'island.ground') as Entity[]) {
        for (const r of node.findComponents('render') as RenderComponent[]) {
            for (const mi of r.meshInstances) {
                const mat = mi.material as StandardMaterial;
                mat.diffuseVertexColor = false;
                mat.update();
                grounds++;
            }
        }
    }
    if (!grounds) throw new Error('the island has no island.ground mesh to draw without its grass amounts');
    applyIslandLook(island, null, null);
    sky.addWorldMaterials(world);

    const cam = stage.camera;
    const lens = cam.camera!;
    lens.projection = PROJECTION_ORTHOGRAPHIC;
    lens.orthoHeight = FRAME.half;
    lens.nearClip = 1;
    lens.farClip = 400;
    cam.setPosition(FRAME.x, 160, FRAME.z);
    cam.setEulerAngles(-90, 0, 0);
    lens.clearColor = new Color(0, 0, 0, 1);

    const settle = async (): Promise<void> => {
        // the far clip again (the sky sets its own while it shows), then frames for the shadows and the light map
        lens.farClip = 400;
        await stage.frames.waitFrames(12);
    };
    hook.setBackground = async (rgb) => {
        lens.clearColor = new Color(rgb[0], rgb[1], rgb[2], 1);
        await settle();
    };
    hook.markers = async (points, radius) => {
        world.enabled = false;
        const ink = new StandardMaterial();
        ink.useLighting = false;
        ink.diffuse = new Color(0, 0, 0);
        ink.emissive = new Color(1, 1, 1);
        ink.update();
        for (const [x, z] of points) {
            const disc = new Entity('marker');
            disc.addComponent('render', { type: 'cylinder', material: ink, castShadows: false, receiveShadows: false });
            disc.setLocalScale(radius * 2, 0.2, radius * 2);
            disc.setPosition(x, 60, z);
            app.root.addChild(disc);
        }
        lens.clearColor = new Color(0, 0, 0, 1);
        await settle();
    };

    hook.view = async (eye, target) => {
        lens.projection = PROJECTION_PERSPECTIVE;
        lens.fov = 50;
        lens.nearClip = 0.1;
        sky.root.enabled = true;
        cam.setPosition(eye[0], eye[1], eye[2]);
        cam.lookAt(target[0], target[1], target[2]);
        await stage.frames.waitFrames(12);
    };
    hook.probe = (x, z) => {
        const found: { node: string; material: string; top: number; bottom: number }[] = [];
        for (const r of world.findComponents('render') as RenderComponent[]) {
            if (!r.enabled || !r.entity.enabled) continue;
            for (const mi of r.meshInstances) {
                const b = mi.aabb, lo = b.getMin(), hi = b.getMax();
                if (x < lo.x || x > hi.x || z < lo.z || z > hi.z) continue;
                found.push({ node: mi.node.name, material: mi.material?.name ?? "", top: hi.y, bottom: lo.y });
            }
        }
        return found.sort((a, b) => b.top - a.top);
    };

    stage.cover.lift();
    await settle();
    await stage.frames.waitFrames(30);
    hook.info = {
        deviceType: stage.device.deviceType, renderer: stage.renderer(), frame: FRAME,
        canvas: [canvas.width, canvas.height], pieces: [...PIECES, 'haven-greybox.glb (trees, orchard)', ...ALSO]
    };
    hook.ready = true;
}

main().catch((err: unknown) => {
    hook.failed = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
});
