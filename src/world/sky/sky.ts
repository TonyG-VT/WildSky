// The sky, put together in PlayCanvas: dawn that turns to day as the ferry docks, the cloud sea moving under the
// ferry, far islands through cloud, and the threads of light between them, taut when healthy and slack when
// drifted, with one control for each (the job's words). The rules are src/core/sky (engine-free, tested in Node);
// this is the drawing and the one place that writes the scene's light.
//
// How a part of the game uses it (Copy A's roost, the arrival on the ferry):
//   const sky = await createSky(shell.stage, shell.clock, { tier: shell.params.tier });   // once, before the warm-up
//   shell.stage.warm(sky.materials, [sky.root]);                                          // its shaders behind the cover
//   place.enter: sky.show(); sky.setTimeOfDay(1)   (or, on the ferry: sky.setTimeOfDay(0); sky.followDocking(() => p))
//   place.leave: sky.hide()
// The sky draws on its own layer, after the world's solid things and before its see-through ones; it adds that layer
// to the one camera and takes the engine's own skybox layer off it (the drop-in spec, rule 41: "the skybox layer off
// the camera", so the light map is never drawn as a sky). It reaches out to 12 km, so it lifts the camera's far
// clip to that while shown.
import {
    LAYERID_SKYBOX, LAYERID_WORLD, Layer, SORTMODE_MANUAL, Asset, Entity, type ContainerResource, type Material
} from 'playcanvas';
import type { GameClock } from '../../../library/rh-game-clock/index.ts';
import type { DockingDaylightOptions } from '../../core/sky/daylight.ts';
import type { ThreadGlow } from '../../core/sky/palette.ts';
import type { ThreadShape } from '../../core/sky/threads.ts';
import type { FallSpot } from '../../core/sky/cloud-sea.ts';
import { fallColumn } from '../../core/sky/layout.ts';
import { SkyModel, type SkyModelOptions, type SkyState, type SkyTier } from '../../core/sky/model.ts';
import type { ShellStage } from '../../game/shell.ts';
import { createSkyLight, type SkyLight } from './light.ts';
import { CloudSea, Dome, FarIslands, SEA_LOOK, Threads } from './parts.ts';

/** The library's built far islands, copied in with `library use aw-world-far-islands`. */
const FAR_ISLANDS_URL = new URL('../../../library/aw-world-far-islands/far-islands.glb', import.meta.url).href;

/** How far the sky reaches: the camera's far clip while it shows, metres. */
export const SKY_REACH = 12000;

export interface SkyOptions extends SkyModelOptions {
    readonly tier: SkyTier;
    /** Load the library's four built far islands (default true). */
    readonly builtIslands?: boolean;
    readonly onError?: (message: string) => void;
}

export interface Sky {
    readonly model: SkyModel;
    readonly layer: Layer;
    /** Everything the sky draws (hidden while the sky is put away). */
    readonly root: Entity;
    /** The sun: one directional light, written by the sky every frame it shows. */
    readonly sun: Entity;
    /** Every material the sky draws with, for the warm-up behind the loading cover. */
    readonly materials: readonly Material[];
    show(): void;
    hide(): void;
    shown(): boolean;
    // ---- one control each
    setTimeOfDay(value: number): void;
    glideTimeOfDay(value: number, seconds: number): void;
    followDocking(progress: (() => number) | null, options?: DockingDaylightOptions): void;
    setDrift(metresPerSecond: number): void;
    setFalls(falls: readonly FallSpot[]): void;
    setVeil(value: number, seconds?: number): void;
    setSlack(id: string, value: number, seconds?: number): void;
    // ---- drop-ins
    /** The far islands' surfaces: plain grey (until their look is approved) or their own. */
    setIslandSurface(kind: 'grey' | 'own'): void;
    /** A lesson's island model in a stand-in's place (same spot). */
    useIslandModel(id: string, model: Entity): void;
    /** A lesson's cloud sea: a model repeating every `tile` metres, laid round the camera (see CloudSea.useTile). */
    useCloudSeaTile(template: Entity, tile: number, across?: number, keepFar?: boolean): void;
    /** A lesson's thread shape (how threads sag, sway and tangle), and the threads' glow once a look is approved. */
    useThreadShape(shape: ThreadShape): void;
    setThreadLook(look: Partial<ThreadGlow>): void;
    state(): SkyState & { readonly shown: boolean; readonly builtIslands: boolean };
    destroy(): void;
}

/** Puts the sky's layer into the scene: after the world's solid things, before its see-through ones. */
function addLayer(stage: ShellStage): Layer {
    const comp = stage.app.scene.layers;
    const existing = comp.getLayerByName('aw-sky');
    if (existing) return existing;
    const layer = new Layer({ name: 'aw-sky', opaqueSortMode: SORTMODE_MANUAL, transparentSortMode: SORTMODE_MANUAL });
    const world = comp.getLayerById(LAYERID_WORLD)!;
    const at = comp.getTransparentIndex(world);
    comp.insertOpaque(layer, at);
    comp.insertTransparent(layer, at + 1);
    return layer;
}

function loadContainer(stage: ShellStage, url: string): Promise<ContainerResource> {
    return new Promise((resolve, reject) => {
        const asset = new Asset('aw-sky-far-islands', 'container', { url });
        asset.once('load', () => resolve(asset.resource as ContainerResource));
        asset.once('error', (err: unknown) => reject(new Error(`sky: the far islands didn't load (${String(err)})`)));
        stage.app.assets.add(asset);
        stage.app.assets.load(asset);
    });
}

export async function createSky(stage: ShellStage, clock: GameClock, options: SkyOptions): Promise<Sky> {
    const app = stage.app;
    const device = stage.device;
    const camera = stage.camera.camera!;
    const model = new SkyModel(options);
    const layer = addLayer(stage);
    const root = new Entity('aw-sky');
    root.enabled = false;
    app.root.addChild(root);

    // the one camera draws the sky's layer, and never the engine's own skybox (the light map isn't a sky to see)
    camera.layers = [...camera.layers.filter((id) => id !== LAYERID_SKYBOX && id !== layer.id), layer.id];

    const light: SkyLight = await createSkyLight(app, camera, [layer.id]);
    const dome = new Dome(device, layer.id, root);
    const sea = new CloudSea(device, SEA_LOOK[options.tier], layer.id, root);
    const col = model.fall ? fallColumn(model.fall) : null;
    const islands = new FarIslands(device, model.islands, { wisps: options.tier === 'high' ? 6 : 3 }, col ? [{ x: col.x, z: col.z, radius: col.radius }] : [], layer.id, root);
    if (options.builtIslands !== false) {
        try {
            islands.addBuilt(await loadContainer(stage, FAR_ISLANDS_URL));
        } catch (err) {
            options.onError?.(err instanceof Error ? err.message : String(err));
        }
    }
    const threads = new Threads(device, model.frame(clock.now).threads.map((t) => t.spec), layer.id, root);

    let shown = false;
    let farClipBefore = camera.farClip;
    const draw = (): void => {
        if (!shown) return;
        const f = model.frame(clock.now);
        const eye = stage.camera.getPosition();
        light.apply(f.light);
        dome.update(f);
        sea.update(f, eye.x, eye.z);
        islands.update(f);
        threads.update(f);
    };
    // after every part of the game has moved the camera for this frame, before it is drawn
    app.on('prerender', draw);
    const stopRestore = stage.deviceWatch.onRestored(() => {
        light.remake();
        draw();
    });

    const materials: Material[] = [dome.material, ...sea.materials, ...islands.materials, ...threads.materials];
    const now = (): number => clock.now;

    return {
        model, layer, root, sun: light.sun, materials,
        show() {
            if (shown) return;
            shown = true;
            root.enabled = true;
            farClipBefore = camera.farClip;
            camera.farClip = Math.max(camera.farClip, SKY_REACH);
            draw();
        },
        hide() {
            if (!shown) return;
            shown = false;
            root.enabled = false;
            camera.farClip = farClipBefore;
            light.off();
        },
        shown: () => shown,
        setTimeOfDay: (v) => model.setTimeOfDay(v),
        glideTimeOfDay: (v, s) => model.glideTimeOfDay(v, s, now()),
        followDocking: (p, o) => model.followDocking(p, o ?? {}, now()),
        setDrift: (v) => model.setDrift(v, now()),
        setFalls: (falls) => model.setFalls(falls),
        setVeil: (v, s) => model.setVeil(v, s ?? 0, now()),
        setSlack: (id, v, s) => model.setSlack(id, v, s ?? 0, now()),
        setIslandSurface: (kind) => islands.setSurface(kind),
        useIslandModel: (id, m) => islands.useModel(id, m),
        useCloudSeaTile: (template, tile, across = 7, keepFar = true) => sea.useTile(template, tile, across, keepFar, layer.id, root),
        useThreadShape: (shape) => { threads.shape = shape; },
        setThreadLook: (look) => { threads.look = { ...threads.look, ...look }; },
        state: () => ({ ...model.state(now()), shown, builtIslands: islands.builtLoaded() }),
        destroy() {
            app.off('prerender', draw);
            stopRestore();
            root.destroy();
            light.destroy();
        }
    };
}
