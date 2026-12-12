// The sky is the one owner of the scene's light (the look-and-light skill, step 3.1: "One owner writes the scene
// light every frame: sun direction, colour and strength, sky, haze, mist and the engine's ambient light. Everything
// else reads it."). It writes, every frame the sky is shown:
//   - the sun: one directional light along the light's sun, its colour and strength, casting the island's shadows
//     in cascades whose reach follows the camera (look-and-light step 4.1);
//   - the sky's own light: the sky drawn here baked into the engine's light atlas (env.ts), and its strength;
//   - the air: the game's haze on every lit surface (air.ts), its uniforms for this light;
//   - the sunset line: how high the sun's last light reaches at dusk (sun-line.ts), on the sun's light.
// The fog type, the shadow type and the tone mapping are set once, when the sky is made, and never change after,
// so no material's shader is ever rebuilt as the light changes (look-and-light, step 4.3: keep the fog type,
// shadow type and material features the same at every time of day).
//
// What the graphics chip made (the light atlas) is made again after a lost device (the playcanvas-web skill,
// step 9: "remake everything the graphics chip drew once").
import {
    Color, Entity, LAYERID_WORLD, SHADOW_PCF3_16F, SHADOW_PCF5_16F, TONEMAP_NEUTRAL, type AppBase, type CameraComponent
} from 'playcanvas';
import { sub, type Rgb } from '../../core/sky/vec.ts';
import { AirUniforms, installAir } from './air.ts';
import { CloudShade } from './cloud-shade.ts';
import { SkyEnv } from './env.ts';
import { engineIntensity, type AirLight } from './look.ts';
import { SunLine } from './sun-line.ts';

/** A linear colour as PlayCanvas takes a light's colour: to the power 1/2.2 (aw-env-sky's README). */
export function engineColour(c: Rgb, out = new Color()): Color {
    return out.set(Math.pow(Math.max(0, c[0]), 1 / 2.2), Math.pow(Math.max(0, c[1]), 1 / 2.2), Math.pow(Math.max(0, c[2]), 1 / 2.2), 1);
}

/** The sun's shadows on each tier. */
export interface ShadowLook {
    readonly resolution: number;
    readonly cascades: number;
    /** How the cascades share the reach: 0 even, 1 crowded near the camera. */
    readonly distribution: number;
    readonly type: number;
    /** The reach when the camera is in the town (metres); from afar it stretches to cover the whole island. */
    readonly nearReach: number;
    readonly bias: number;
    readonly normalBias: number;
    /** How much of a cascade's far edge blends into the next (no line where they meet). */
    readonly blend: number;
}

export const SHADOW_LOOK: Record<'high' | 'low', ShadowLook> = {
    high: { resolution: 2048, cascades: 4, distribution: 0.72, type: SHADOW_PCF5_16F, nearReach: 170, bias: 0.18, normalBias: 0.045, blend: 0.12 },
    low: { resolution: 1024, cascades: 2, distribution: 0.6, type: SHADOW_PCF3_16F, nearReach: 120, bias: 0.25, normalBias: 0.06, blend: 0 }
};

export interface SkyLight {
    readonly sun: Entity;
    readonly env: SkyEnv;
    /** The drifting cloud shadows on the sun's light (null when the sky was made without them). */
    readonly clouds: CloudShade | null;
    /** The sunset line on the sun's light (sun-line.ts). */
    readonly line: SunLine;
    /** Writes the light (each frame the sky is shown). `eye`: the camera; `island`: the island's middle and radius;
     *  `dt`: game seconds since the last frame; `timeSec`: the game time; `wind`: the sky clouds' drift (metres a
     *  second), which the cloud shadows follow. */
    apply(l: AirLight, eye: { x: number; y: number; z: number }, island: { x: number; z: number; radius: number }, dt: number, timeSec?: number, wind?: readonly [number, number]): void;
    /** The light when the sky is put away: the sun off and no air (the light atlas stays, so no shader changes). */
    off(): void;
    /** Makes the light atlas again after a lost graphics device. */
    remake(): void;
    destroy(): void;
}

export function createSkyLight(app: AppBase, camera: CameraComponent, layerIds: readonly number[], tier: 'high' | 'low', options: { readonly cloudShadows?: boolean; readonly cloudShadeRepeat?: number } = {}): SkyLight {
    const scene = app.scene;
    const device = app.graphicsDevice;
    // set once, never changed after (see the top of this file)
    installAir(device, scene);
    // the drifting cloud shadows: one line in the engine's sun, installed before any lit shader is built
    // (cloud-shade.ts); left out entirely only when asked (to price them against a sun without them)
    const clouds = options.cloudShadows === false ? null : new CloudShade(device, tier, undefined, options.cloudShadeRepeat ?? 1);
    // the sunset line: one more factor in the engine's sun, installed after the cloud shadows so the two multiply
    const line = new SunLine(device);
    camera.toneMapping = TONEMAP_NEUTRAL;
    const air = new AirUniforms(device);
    // the sky's light: a smaller cube and atlas on the low tier (the 2020 iPad), baked again less often
    const env = new SkyEnv(device, tier === 'low' ? { cube: 32, atlas: 256, step: 0.02 } : { cube: 64, atlas: 512, step: 0.01 });
    const look = SHADOW_LOOK[tier];

    const sun = new Entity('aw-sky-sun');
    sun.addComponent('light', {
        type: 'directional',
        color: new Color(1, 1, 1),
        intensity: 1,
        castShadows: true,
        shadowType: look.type,
        shadowResolution: look.resolution,
        numCascades: look.cascades,
        cascadeDistribution: look.distribution,
        shadowDistance: look.nearReach,
        shadowBias: look.bias,
        normalOffsetBias: look.normalBias,
        layers: [LAYERID_WORLD, ...layerIds]
    });
    sun.light!.cascadeBlend = look.blend;
    sun.enabled = false;
    app.root.addChild(sun);
    let atlasSet = false;

    const colour = new Color();
    // The light atlas's strength is the engine's skyboxIntensity. Its setter also marks every material's shader for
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
        env,
        clouds,
        line,
        apply(l, eye, island, dt, timeSec = 0, wind = [0, 0]) {
            sun.enabled = true;
            const li = sun.light!;
            // the light shines along -toSun: turn the entity's -Y (a directional light's direction) onto it
            const [x, y, z] = l.toSun;
            const pitch = (Math.acos(Math.max(-1, Math.min(1, y))) * 180) / Math.PI;
            const yaw = (Math.atan2(x, z) * 180) / Math.PI;
            sun.setEulerAngles(0, 0, 0);
            sun.rotateLocal(0, yaw, 0);
            sun.rotateLocal(pitch, 0, 0);
            li.color = engineColour(l.sunColour, colour);
            li.intensity = engineIntensity(l.sunIntensity);
            // the shadows reach over the whole island from afar, and crowd near the camera in the town
            const fromMiddle = Math.hypot(eye.x - island.x, eye.z - island.z) + Math.max(0, eye.y - 20) * 0.6;
            li.shadowDistance = Math.max(look.nearReach, Math.min(900, fromMiddle + island.radius * 1.1));
            air.write(l);
            // The GLSL dome and cloud sea use separate vec3 inputs for these sky colours.
            if (!device.isWebGPU) {
                device.scope.resolve('aw_toSun').setValue(l.toSun);
                device.scope.resolve('aw_zenith').setValue(l.zenith);
                device.scope.resolve('aw_horizon').setValue(l.horizon);
                device.scope.resolve('aw_below').setValue(l.below);
                device.scope.resolve('aw_horizonGlow').setValue(sub(l.horizonSun, l.horizon));
                device.scope.resolve('aw_sunGlow').setValue(l.sunGlow);
                device.scope.resolve('aw_skyLight').setValue(l.upper);
            }
            clouds?.write(l.toSun, wind, timeSec);
            line.write(l.sunLine, l.sunLineSoft, l.sunLineGround);
            env.update(l, dt);
            if (!atlasSet) {
                scene.envAtlas = env.shown;
                atlasSet = true;
            }
            writeEnv(l.envIntensity);
        },
        off() {
            sun.enabled = false;
            air.clear();
            clouds?.clear();
            line.clear();
        },
        remake() {
            env.invalidate();
            clouds?.bind();
            line.bind();
        },
        destroy() {
            clouds?.destroy();
            line.destroy();
            sun.destroy();
            if (scene.envAtlas === env.shown) scene.envAtlas = null;
            env.destroy();
        }
    };
}
