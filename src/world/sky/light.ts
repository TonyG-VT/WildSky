// The sky is the one owner of the scene's light (the look-and-light skill, step 3.1: "One owner writes the scene
// light every frame: sun direction, colour and strength, sky, haze, mist and the engine's ambient light. Everything
// else reads it."). It writes, every frame the sky is shown:
//   - the sun: a directional light along the daylight's sun, its colour and strength;
//   - the light map: the day sky's measured map (aw-env-sky@1.0.0, day-sky-256.hdr) made into the engine's
//     environment atlas once, and its strength for the time of day;
//   - the air: the engine's EXP2 fog, its colour and density for the time of day.
// The fog's type and the camera's tone mapping are set once, when the sky is made, and never change after, so no
// material's shader is ever rebuilt as the light changes (look-and-light, step 4.3: keep the fog type and material
// features the same at every time of day). The tone mapping is Khronos PBR Neutral, the neutral light's own
// (drop-in spec rule 41), at exposure 1.
//
// What the graphics chip made (the environment atlas) is made again after a lost device (the playcanvas-web skill,
// step 9: "remake everything the graphics chip drew once").
import {
    Asset, Color, Entity, EnvLighting, FOG_EXP2, LAYERID_WORLD, TONEMAP_NEUTRAL, type AppBase, type CameraComponent, type Texture
} from 'playcanvas';
import type { Daylight } from '../../core/sky/daylight.ts';
import type { Rgb } from '../../core/sky/vec.ts';

/** The day sky's light map, copied into the game with `library use aw-env-sky` (256 x 128, for lighting). */
const DAY_SKY_URL = new URL('../../../library/aw-env-sky/day-sky-256.hdr', import.meta.url).href;

/** A linear colour as PlayCanvas takes a light's or the fog's colour: to the power 1/2.2 (aw-env-sky's README). */
export function engineColour(c: Rgb, out = new Color()): Color {
    return out.set(Math.pow(Math.max(0, c[0]), 1 / 2.2), Math.pow(Math.max(0, c[1]), 1 / 2.2), Math.pow(Math.max(0, c[2]), 1 / 2.2), 1);
}

/** Loads the day sky's light map as a texture (an HDR, RGBE). */
function loadDaySky(app: AppBase): Promise<Texture> {
    return new Promise((resolve, reject) => {
        const asset = new Asset('aw-day-sky', 'texture', { url: DAY_SKY_URL }, { mipmaps: false });
        asset.once('load', () => resolve(asset.resource as Texture));
        asset.once('error', (err: unknown) => reject(new Error(`sky: the day sky's light map didn't load (${String(err)})`)));
        app.assets.add(asset);
        app.assets.load(asset);
    });
}

export interface SkyLight {
    readonly sun: Entity;
    /** Writes the light for this daylight (each frame the sky is shown). */
    apply(d: Daylight): void;
    /** The light when the sky is put away: the sun off and no air (the light map stays, so no shader changes). */
    off(): void;
    /** Makes the environment atlas again after a lost graphics device. */
    remake(): void;
    destroy(): void;
}

export async function createSkyLight(app: AppBase, camera: CameraComponent, layerIds: readonly number[]): Promise<SkyLight> {
    const scene = app.scene;
    // set once, never changed after (see the top of this file)
    scene.fog.type = FOG_EXP2;
    scene.fog.density = 0;
    camera.toneMapping = TONEMAP_NEUTRAL;

    const daySky = await loadDaySky(app);
    let source: Texture | null = null;
    let atlas: Texture | null = null;
    const makeAtlas = (): void => {
        const oldSource = source;
        const oldAtlas = atlas;
        source = EnvLighting.generateLightingSource(daySky, { size: 128 });
        atlas = EnvLighting.generateAtlas(source);
        scene.envAtlas = atlas;
        oldSource?.destroy();
        if (oldAtlas && oldAtlas !== atlas) oldAtlas.destroy();
    };
    makeAtlas();

    const sun = new Entity('aw-sky-sun');
    sun.addComponent('light', {
        type: 'directional',
        color: new Color(1, 1, 1),
        intensity: 1,
        castShadows: false,
        layers: [LAYERID_WORLD, ...layerIds]
    });
    sun.enabled = false;
    app.root.addChild(sun);

    const colour = new Color();
    // The light map's strength is the engine's skyboxIntensity. Its setter also marks every material's shader for
    // a fresh look-up (Scene._resetSkyMesh sets updateShaders), which costs every frame of a glide; the value
    // itself is read each frame into a uniform, so the sky writes the field the setter writes (PlayCanvas 2.24.0,
    // pinned: Scene._skyboxIntensity) and falls back to the setter only if that field isn't there.
    const writeEnv = (v: number): void => {
        const s = scene as unknown as { _skyboxIntensity?: number };
        if (typeof s._skyboxIntensity === 'number') s._skyboxIntensity = v;
        else if (Math.abs(scene.skyboxIntensity - v) > 1 / 512) scene.skyboxIntensity = v;
    };

    return {
        sun,
        apply(d) {
            sun.enabled = true;
            const l = sun.light!;
            // the light shines along -toSun: turn the entity's -Y (a directional light's direction) onto it
            const [x, y, z] = d.toSun;
            const pitch = (Math.acos(Math.max(-1, Math.min(1, y))) * 180) / Math.PI;
            const yaw = (Math.atan2(x, z) * 180) / Math.PI;
            sun.setEulerAngles(0, 0, 0);
            sun.rotateLocal(0, yaw, 0);
            sun.rotateLocal(pitch, 0, 0);
            l.color = engineColour(d.sunColour, colour);
            l.intensity = d.sunIntensity;
            writeEnv(d.envIntensity);
            engineColour(d.haze, scene.fog.color);
            scene.fog.density = d.hazeDensity;
        },
        off() {
            sun.enabled = false;
            scene.fog.density = 0;
        },
        remake() {
            makeAtlas();
        },
        destroy() {
            sun.destroy();
            if (scene.envAtlas === atlas) scene.envAtlas = null;
            source?.destroy();
            atlas?.destroy();
        }
    };
}
