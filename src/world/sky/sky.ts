// The sky, put together in PlayCanvas: dawn that turns to day as the ferry docks, the cloud sea moving under the
// ferry, far islands through cloud, and the threads of light between them, taut when healthy and slack when
// drifted, with one control for each (the job's words). The rules are src/core/sky (engine-free, tested in Node);
// this is the drawing and the one place that writes the scene's light.
//
// How a part of the game uses it (Copy A's roost, the arrival on the ferry):
//   const sky = await createSky(shell.stage, shell.clock, { tier: shell.params.tier });   // once, before the warm-up
//   shell.stage.warm(sky.materials, [sky.root]);                                          // its shaders behind the cover
//   place.enter: sky.show(); sky.setTime('midday')   (or, on the ferry: sky.setTime('dawn'); sky.followDocking(() => p))
//   later, when the story moves the day on: sky.glideTime('midday', 20)   (the light glides there over 20 game seconds)
//   place.leave: sky.hide()
// The time of day is the story's to pick, per part of the game (src/world/sky/times.ts): dawn, midday, the
// afternoon, golden hour and dusk all passed for now on 9 December 2026. By day the island also
// takes the sky's drifting cloud shadows (cloud-shade.ts).
// The sky draws on its own layer, after the world's solid things and before its see-through ones; it adds that layer
// to the one camera and takes the engine's own skybox layer off it (the drop-in spec, rule 41: "the skybox layer off
// the camera", so the light map is never drawn as a sky). It reaches out to 12 km, so it lifts the camera's far
// clip to that while shown.
import {
    SHADERLANGUAGE_WGSL, ShaderChunks, LAYERID_SKYBOX, LAYERID_WORLD, Layer, SORTMODE_MANUAL, Asset, Entity, type ContainerResource, type Material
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
import { DAWN_AIR, DAY_AIR, type AirLight, type AirRecord } from './look.ts';
import { DaylitMaterials, leafSunShader } from './material-light.ts';
import type { CloudShadeState } from './cloud-shade.ts';
import { airOnDay, DAY_RECORDS, StoryTime, type DayRecords, type StoryTimeState, type TimeName } from './times.ts';
import { createSkyTone, type SkyTone } from './tone.ts';
import { CloudSea, Dome, FarIslands, SEA_LOOK, Threads, type AirFrame } from './parts.ts';

/** The library's built far islands, copied in with `library use aw-world-far-islands`. */
const FAR_ISLANDS_URL = new URL('../../../library/aw-world-far-islands/far-islands.glb', import.meta.url).href;

/** How far the sky reaches: the camera's far clip while it shows, metres. */
export const SKY_REACH = 12000;

export interface SkyOptions extends SkyModelOptions {
    readonly tier: SkyTier;
    /** Load the library's four built far islands (default true). */
    readonly builtIslands?: boolean;
    /** Draw through the sky's camera frame (tone curve, grade, multisampling, bloom; default true). */
    readonly frame?: boolean;
    /** Allow previews of future proposed times on a page that takes their
     *  pictures for the user. The story can't pick them until the user passes them (default false). */
    readonly proposedTimes?: boolean;
    /** The drifting cloud shadows by day (default true; false leaves them out of the shaders entirely). */
    readonly cloudShadows?: boolean;
    /** For pricing only: the cloud map read this many times per pixel (cloud-shade.ts; the game uses 1). */
    readonly cloudShadeRepeat?: number;
    readonly onError?: (message: string) => void;
}

export interface Sky {
    readonly model: SkyModel;
    readonly layer: Layer;
    /** Everything the sky draws (hidden while the sky is put away). */
    readonly root: Entity;
    /** The sun: one directional light, written by the sky every frame it shows. */
    readonly sun: Entity;
    /** The sky's own light on everything (its bake into the engine's light atlas). */
    readonly light: SkyLight;
    /** The picture's finish (null when made without the camera frame). */
    readonly tone: SkyTone | null;
    /** Every material the sky draws with, for the warm-up behind the loading cover. */
    readonly materials: readonly Material[];
    show(): void;
    hide(): void;
    shown(): boolean;
    // ---- one control each
    /** The time of day the story picks, at once (a cut nobody sees: a place opening behind the cover). */
    setTime(name: TimeName): void;
    /** The time of day the story picks, the light gliding there along the day over `seconds` of game time. */
    glideTime(name: TimeName, seconds: number): void;
    /** Where the time of day is and where it is heading. */
    time(): StoryTimeState;
    /** The time of day as the sky has always taken it: 0 dawn to 1 midday (set or glided). */
    setTimeOfDay(value: number): void;
    glideTimeOfDay(value: number, seconds: number): void;
    followDocking(progress: (() => number) | null, options?: DockingDaylightOptions): void;
    setDrift(metresPerSecond: number): void;
    setFalls(falls: readonly FallSpot[]): void;
    setVeil(value: number, seconds?: number): void;
    setSlack(id: string, value: number, seconds?: number): void;
    // ---- drop-ins
    /** Register the finished materials of a model loaded after the sky was shown. */
    addWorldMaterials(model: Entity): void;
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
    /** The light and air being drawn now (the look at the current time of day). */
    air(): AirLight;
    /** The two looks the time of day glides between (src/world/sky/look.ts; for tuning and checks). */
    setLooks(dawn: AirRecord, day: AirRecord): void;
    looks(): { readonly dawn: AirRecord; readonly day: AirRecord };
    /** Every time's look (times.ts), and one changed for tuning (dawn and midday are the same as setLooks'). */
    timeLooks(): DayRecords;
    setTimeLook(name: TimeName, look: AirRecord): void;
    /** The drifting cloud shadows: on or off (they show only by day either way). */
    setCloudShadows(on: boolean): void;
    /** Holds the cloud shadows' drift at a place (metres) for a check's picture, or lets them drift again (null). */
    holdCloudShadows(drift: readonly [number, number] | null): void;
    cloudShadows(): CloudShadeState | { readonly installed: false };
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

    const light: SkyLight = createSkyLight(app, camera, [layer.id], options.tier, { cloudShadows: options.cloudShadows !== false, cloudShadeRepeat: options.cloudShadeRepeat });
    const tone: SkyTone | null = options.frame === false ? null : createSkyTone(app, camera, options.tier);
    const dome = new Dome(device, layer.id, root, options.tier === 'low' ? 3 : 5);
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
    const threads = new Threads(device, model.frame(clock.now).threads.map((t) => t.spec), layer.id, root, options.tier === 'low');

    let shown = false;
    let farClipBefore = camera.farClip;
    // The horizon also tints distant surfaces. Keep one dawn for the dome, reflections,
    // cloud sea and islands, easing back to the original midday as the ferry docks.
    const dawn: AirRecord = {
        ...DAWN_AIR,
        zenith: '#6490cc', upper: '#729fd9', horizon: '#a6b7db', below: '#b3acc0',
        horizonSun: '#e9a77d', belt: '#dbacba', beltStrength: 0.68,
        // Keep peach around the low sun without washing out the diagonal above it.
        sunGlow: [0.55, 0.26, 0.12], sunGlowPower: 36,
        sunHalo: [0.15, 0.08, 0.04], sunHaloPower: 4.6,
        hazeStart: 72, hazeFade: 130, hazeDensity: 0.00106, hazeFloor: 0.00008,
        hazeSun: '#eca883', hazeSunStrength: 0.28,
        cloudLit: '#f0c3ac', cloudShade: '#8e88a7', cloudDeep: '#6b6b8e', cloudRim: '#ffdaa9',
        skyCloudLit: '#efc4b7', skyCloudShade: '#a18fae', wisp: '#cbb6c1',
        // Give shaded wood and clothing the light of the cloud sea. Keep camera glow modest.
        bounce: [0.48, 0.40, 0.41], envIntensity: 0.81, bloom: 0.0195
    };
    let records: DayRecords = { ...DAY_RECORDS, dawn, midday: DAY_AIR };
    // the time of day: a position on the day line the story sets (times.ts), except while the ferry's docking drives
    // it (dawn turning to day as the ferry ties up: the model's own rule, src/core/sky/daylight.ts)
    const story = new StoryTime(Math.max(0, Math.min(1, options.timeOfDay ?? 1)), { proposed: options.proposedTimes === true });
    let docking = false;
    const now = (): number => clock.now;
    const positionAt = (ms: number): number => (docking ? model.timeOfDayAt(ms) : story.positionAt(ms));
    let lastMs: number | null = null;
    let current: AirLight = airOnDay(positionAt(clock.now), records);
    const sunLight = ShaderChunks.get(device, SHADERLANGUAGE_WGSL).get('lightFunctionLightPS') ?? '';
    const daylitMaterials = new DaylitMaterials(leafSunShader(sunLight), threads.tether);
    const island = { x: model.haven.at[0], z: model.haven.at[2], radius: model.haven.across / 2 };
    const draw = (): void => {
        if (!shown) return;
        const f0 = model.frame(clock.now);
        // the light and air: the look at the time of day's place on the day line (times.ts: from 0 to 1 exactly the
        // passed dawn-to-day glide of look.ts), in place of the model's placeholder
        current = airOnDay(positionAt(clock.now), records);
        const f: AirFrame = { ...f0, light: current };
        const eye = stage.camera.getPosition();
        const dt = lastMs === null ? 0 : Math.max(0, (clock.now - lastMs) / 1000);
        lastMs = clock.now;
        light.apply(current, eye, island, dt, f0.timeSec, dome.cloudWind);
        daylitMaterials.apply(current);
        tone?.apply(current);
        dome.update(f);
        sea.update(f, eye.x, eye.z);
        islands.update(f);
        threads.update(f, eye);
    };
    // after every part of the game has moved the camera for this frame, before it is drawn
    app.on('prerender', draw);
    const stopRestore = stage.deviceWatch.onRestored(() => {
        light.remake();
        draw();
    });

    const materials: Material[] = [dome.material, ...sea.materials, ...islands.materials, ...threads.materials];
    /** Stops following the docking (the light stays where the docking had got it). */
    const leaveDocking = (): void => {
        if (!docking) return;
        const p = model.timeOfDayAt(now());
        model.followDocking(null, {}, now());
        docking = false;
        story.setPosition(p);
    };

    return {
        model, layer, root, sun: light.sun, light, tone, materials,
        show() {
            if (shown) return;
            shown = true;
            root.enabled = true;
            daylitMaterials.addModel(app.root);
            farClipBefore = camera.farClip;
            camera.farClip = Math.max(camera.farClip, SKY_REACH);
            draw();
        },
        hide() {
            if (!shown) return;
            shown = false;
            root.enabled = false;
            camera.farClip = farClipBefore;
            daylitMaterials.apply({});
            light.off();
        },
        shown: () => shown,
        setTime(name) {
            leaveDocking();
            story.set(name);
            model.setTimeOfDay(Math.min(1, story.positionAt(now())));
        },
        glideTime(name, seconds) {
            leaveDocking();
            story.glideTo(name, seconds, now());
            model.setTimeOfDay(Math.min(1, story.positionAt(now())));
        },
        time: () => story.state(now(), docking, docking ? model.timeOfDayAt(now()) : 0),
        setTimeOfDay(v) {
            docking = false;
            model.setTimeOfDay(v);
            story.setPosition(Math.max(0, Math.min(1, v)));
        },
        glideTimeOfDay(v, s) {
            leaveDocking();
            model.glideTimeOfDay(v, s, now());
            story.glideToPosition(Math.max(0, Math.min(1, v)), s, now());
        },
        followDocking(p, o) {
            if (p === null) { leaveDocking(); return; }
            model.followDocking(p, o ?? {}, now());
            docking = true;
        },
        setDrift: (v) => model.setDrift(v, now()),
        setFalls: (falls) => model.setFalls(falls),
        setVeil: (v, s) => model.setVeil(v, s ?? 0, now()),
        setSlack: (id, v, s) => model.setSlack(id, v, s ?? 0, now()),
        setIslandSurface: (kind) => islands.setSurface(kind),
        addWorldMaterials: (model) => daylitMaterials.addModel(model),
        useIslandModel(id, model) {
            islands.useModel(id, model);
            daylitMaterials.addModel(model);
        },
        useCloudSeaTile: (template, tile, across = 7, keepFar = true) => sea.useTile(template, tile, across, keepFar, layer.id, root),
        useThreadShape: (shape) => { threads.shape = shape; },
        setThreadLook: (look) => { threads.look = { ...threads.look, ...look }; },
        state: () => {
            const p = positionAt(now());
            return { ...model.state(now()), timeOfDay: Math.min(1, p), shown, builtIslands: islands.builtLoaded() };
        },
        air: () => current,
        setLooks(dawn, day) {
            records = { ...records, dawn, midday: day };
            light.env.invalidate();
            draw();
        },
        looks: () => ({ dawn: records.dawn, day: records.midday }),
        timeLooks: () => records,
        setTimeLook(name, look) {
            records = { ...records, [name]: look };
            light.env.invalidate();
            draw();
        },
        setCloudShadows: (on) => light.clouds?.setOn(on),
        holdCloudShadows: (drift) => light.clouds?.hold(drift),
        cloudShadows: () => light.clouds?.state() ?? { installed: false as const },
        destroy() {
            app.off('prerender', draw);
            stopRestore();
            daylitMaterials.destroy();
            threads.tether.destroy();
            root.destroy();
            tone?.destroy();
            light.destroy();
        }
    };
}
