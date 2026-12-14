// The air: one haze on every lit surface, and the one sky colour everything shares (the look-and-light skill, step
// 5.1: "Use your own haze with the engine's fog off, so the air can change with the time of day without rebuilding
// shaders, and start it some way out so near things stay clear"; step 3.2: "Every lit material joins one haze").
//
// How it reaches every surface: the engine's own fog chunk (fogPS) is replaced in the device's chunk registry, for
// every material that hasn't replaced it itself, and the scene's fog type is set to this file's own name, once, so
// the lit shader's FOG define switches it on. A material made by anyone (the grey box, a built piece, a character,
// the grass) takes the haze with no change of its own. Its uniforms are set on the device's scope each frame, so
// they cost nothing to change and no shader is ever rebuilt as the light glides. (PlayCanvas's own DynamicSkyEffect
// reaches its haze the same way: playcanvas.mjs 2.24.0, setupFogChunk.)
//
// The layers of air (CG Boost's Master 3D Environments, lessons 155-157, as the atmosphere-layers fresh build tried
// them, courses/_fresh/look/atmosphere-layers-scene: "nothing within 0.02 S of the camera, full from 0.30 S,
// thinning by e every 0.045 S above the ground"; and the lone-mountain-lake rebuild: "an even floor of air on the far
// land that thins with height"):
//   1. the near view clear: no haze within `start` metres, fading in over `fade`;
//   2. air that thickens toward the cloud sea: its density falls by e every `falloff` metres above the sea's tops,
//      integrated exactly along each line of sight, so the island's underside melts into the sea's air while the
//      town stays clear and far islands sink into it the lower they hang;
//   3. a thin floor of air at every height, so far things high up still fade with distance;
//   4. its colour is the sky's own just behind the thing (so far things melt into the sky with no seam), warmed
//      toward the sun (dawn's golden air);
//   5. it never covers a thing entirely (`most`).
import { SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL, ShaderChunks, type GraphicsDevice, type Scene } from 'playcanvas';
import { hazeOf, type AirLight } from './look.ts';

/** The scene's fog type that turns the game's haze on (the FOG define becomes AWHAZE). */
export const AIR_FOG = 'awhaze';

/**
 * The shared sky and air, WGSL: the sky's colour in a direction (gradient, the warm horizon toward the sun, the
 * pink belt away from it, where the cloud sea meets the sky, the sun's glow and halo; no disc, no clouds), and the
 * haze between an eye and a point. Included by the lit shaders' fog (below), the dome, the cloud sea, the cards and
 * threads, and the bake of the sky's light, so every one of them shows the same air.
 */
export const AIR_WGSL = /* wgsl */ `
#ifndef _AW_AIR_INCLUDED_
#define _AW_AIR_INCLUDED_
uniform aw_airSunDir: vec4f;
uniform aw_airZenith: vec4f;
uniform aw_airUpper: vec4f;
uniform aw_airHorizon: vec4f;
uniform aw_airHorizonSun: vec4f;
uniform aw_airBelt: vec4f;
uniform aw_airBelow: vec4f;
uniform aw_airSunGlow: vec4f;
uniform aw_airSunHalo: vec4f;
uniform aw_airHazeA: vec4f;
uniform aw_airHazeB: vec4f;
uniform aw_airHazeSun: vec4f;
uniform aw_airWater: vec4f;
fn awSky(dIn: vec3f) -> vec3f {
    let d = normalize(dIn);
    let h = d.y;
    let up = clamp(h, 0.0, 1.0);
    var sky = mix(uniform.aw_airHorizon.rgb, uniform.aw_airUpper.rgb, smoothstep(0.0, uniform.aw_airHorizon.a, up));
    sky = mix(sky, uniform.aw_airZenith.rgb, smoothstep(0.2, uniform.aw_airZenith.a, up));
    let flatLen = max(length(d.xz), 1e-4);
    let sunLen = max(length(uniform.aw_airSunDir.xz), 1e-4);
    let side = dot(d.xz / flatLen, uniform.aw_airSunDir.xz / sunLen);
    let low = exp(-max(h, 0.0) * 4.5);
    let toward = pow(max(side, 0.0), 2.5) * low;
    sky = mix(sky, uniform.aw_airHorizonSun.rgb, clamp(toward, 0.0, 1.0));
    let away = pow(max(-side, 0.0), 1.2) * exp(-abs(h - 0.07) * 8.0) * uniform.aw_airBelt.a;
    sky = mix(sky, uniform.aw_airBelt.rgb, clamp(away, 0.0, 1.0));
    sky = mix(sky, uniform.aw_airBelow.rgb, 1.0 - smoothstep(-0.07, 0.0, h));
    let cs = max(dot(d, uniform.aw_airSunDir.xyz), 0.0);
    sky = sky + uniform.aw_airSunGlow.rgb * pow(cs, uniform.aw_airSunGlow.a) + uniform.aw_airSunHalo.rgb * pow(cs, uniform.aw_airSunHalo.a);
    return sky;
}
fn awHazeAmount(eye: vec3f, p: vec3f) -> f32 {
    let dist = distance(eye, p);
    let k = uniform.aw_airHazeA.y;
    let e0 = exp(-(eye.y - uniform.aw_airHazeA.z) * k);
    let x = (p.y - eye.y) * k;
    var mean = e0 * (1.0 - 0.5 * x);
    if (abs(x) >= 1e-3) {
        mean = e0 * (1.0 - exp(-x)) / x;
    }
    let near = clamp((dist - uniform.aw_airHazeB.x) * uniform.aw_airHazeB.y, 0.0, 1.0);
    let fadeIn = near * near * (3.0 - 2.0 * near);
    let tau = dist * (uniform.aw_airHazeA.x * mean + uniform.aw_airHazeA.w) * fadeIn;
    return min(uniform.aw_airHazeB.z, 1.0 - exp(-tau));
}
fn awHazeColour(view: vec3f) -> vec3f {
    let v = normalize(view);
    let behind = normalize(vec3f(v.x, max(v.y, 0.012), v.z));
    let cs = max(dot(v, uniform.aw_airSunDir.xyz), 0.0);
    return awSky(behind) + uniform.aw_airHazeSun.rgb * (uniform.aw_airHazeSun.a * pow(cs, uniform.aw_airHazeB.w));
}
fn awAirMix(color: vec3f, eye: vec3f, p: vec3f) -> vec3f {
    return mix(color, awHazeColour(p - eye), awHazeAmount(eye, p));
}
#endif
`;

/** The lit shaders' fog, replaced: the game's haze when the fog type is AIR_FOG, the engine's own otherwise. */
const FOG_WGSL = /* wgsl */ `
#if (FOG == AWHAZE)
    var<private> dBlendModeFogFactor : f32 = 1.0;
    #if defined(LIT_BLEND_TYPE)
        #include "awAirPS"
        fn addFog(color: vec3f) -> vec3f {
            let a = awHazeAmount(uniform.view_position, vPositionW);
            return mix(color, awHazeColour(vPositionW - uniform.view_position) * dBlendModeFogFactor, vec3f(a));
        }
    #elif defined(VERTEXSHADER)
        fn addFog(color: vec3f, depth: f32) -> vec3f {
            return color;
        }
    #else
        fn addFog(color: vec3f) -> vec3f {
            return color;
        }
    #endif
#else
    #include "awSceneFogPS"
#endif
`;

// The WebGL2 preview uses the same AirUniforms for the sky-light bake and the haze on lit surfaces.
const AIR_GLSL = /* glsl */ `
#ifndef _AW_AIR_INCLUDED_
#define _AW_AIR_INCLUDED_
uniform vec4 aw_airSunDir;
uniform vec4 aw_airZenith;
uniform vec4 aw_airUpper;
uniform vec4 aw_airHorizon;
uniform vec4 aw_airHorizonSun;
uniform vec4 aw_airBelt;
uniform vec4 aw_airBelow;
uniform vec4 aw_airSunGlow;
uniform vec4 aw_airSunHalo;
uniform vec4 aw_airHazeA;
uniform vec4 aw_airHazeB;
uniform vec4 aw_airHazeSun;
uniform vec4 aw_airWater;
vec3 awSky(vec3 dIn) {
    vec3 d = normalize(dIn);
    float h = d.y;
    float up = clamp(h, 0.0, 1.0);
    vec3 sky = mix(aw_airHorizon.rgb, aw_airUpper.rgb, smoothstep(0.0, aw_airHorizon.a, up));
    sky = mix(sky, aw_airZenith.rgb, smoothstep(0.2, aw_airZenith.a, up));
    float flatLen = max(length(d.xz), 1e-4);
    float sunLen = max(length(aw_airSunDir.xz), 1e-4);
    float side = dot(d.xz / flatLen, aw_airSunDir.xz / sunLen);
    float toward = pow(max(side, 0.0), 2.5) * exp(-max(h, 0.0) * 4.5);
    sky = mix(sky, aw_airHorizonSun.rgb, clamp(toward, 0.0, 1.0));
    float away = pow(max(-side, 0.0), 1.2) * exp(-abs(h - 0.07) * 8.0) * aw_airBelt.a;
    sky = mix(sky, aw_airBelt.rgb, clamp(away, 0.0, 1.0));
    sky = mix(sky, aw_airBelow.rgb, 1.0 - smoothstep(-0.07, 0.0, h));
    float cs = max(dot(d, aw_airSunDir.xyz), 0.0);
    return sky + aw_airSunGlow.rgb * pow(cs, aw_airSunGlow.a) + aw_airSunHalo.rgb * pow(cs, aw_airSunHalo.a);
}
float awHazeAmount(vec3 eye, vec3 p) {
    float dist = distance(eye, p);
    float k = aw_airHazeA.y;
    float e0 = exp(-(eye.y - aw_airHazeA.z) * k);
    float x = (p.y - eye.y) * k;
    float mean = abs(x) < 1e-3 ? e0 * (1.0 - 0.5 * x) : e0 * (1.0 - exp(-x)) / x;
    float fadeIn = smoothstep(0.0, 1.0, (dist - aw_airHazeB.x) * aw_airHazeB.y);
    float tau = dist * (aw_airHazeA.x * mean + aw_airHazeA.w) * fadeIn;
    return min(aw_airHazeB.z, 1.0 - exp(-tau));
}
vec3 awHazeColour(vec3 view) {
    vec3 v = normalize(view);
    vec3 behind = vec3(v.x, max(v.y, 0.012), v.z);
    float cs = max(dot(v, aw_airSunDir.xyz), 0.0);
    return awSky(behind) + aw_airHazeSun.rgb * (aw_airHazeSun.a * pow(cs, aw_airHazeB.w));
}
#endif
`;

const FOG_GLSL = /* glsl */ `
#if (FOG == AWHAZE)
    float dBlendModeFogFactor = 1.0;
    #ifdef VERTEXSHADER
        vec3 addFog(vec3 color, float depth) { return color; }
    #elif defined(LIT_BLEND_TYPE)
        #include "awAirPS"
        vec3 addFog(vec3 color) {
            float a = awHazeAmount(view_position, vPositionW);
            return mix(color, awHazeColour(vPositionW - view_position) * dBlendModeFogFactor, a);
        }
    #else
        vec3 addFog(vec3 color) { return color; }
    #endif
#else
    #include "awSceneFogPS"
#endif
`;

/**
 * Puts the air into the device's chunk registry and the scene's fog type. Once per device, before the first lit
 * shader with this fog type is built (it is harmless to call again).
 */
export function installAir(device: GraphicsDevice, scene: Scene): void {
    const chunks = ShaderChunks.get(device, device.isWebGPU ? SHADERLANGUAGE_WGSL : SHADERLANGUAGE_GLSL);
    const fog = device.isWebGPU ? FOG_WGSL : FOG_GLSL;
    chunks.set('awAirPS', device.isWebGPU ? AIR_WGSL : AIR_GLSL);
    if (chunks.get('fogPS') !== fog) {
        chunks.set('awSceneFogPS', chunks.get('fogPS') ?? '');
        chunks.set('fogPS', fog);
    }
    scene.fog.type = AIR_FOG;
    scene.fog.density = 0;
}

type V4 = [number, number, number, number];

/** Writes the air's uniforms on the device's scope (each frame the light is applied). */
export class AirUniforms {
    private readonly ids: Record<string, { setValue(v: Float32Array | number[] | number): void }>;
    private readonly buf = new Map<string, Float32Array>();

    constructor(device: GraphicsDevice) {
        const names = ['aw_airSunDir', 'aw_airZenith', 'aw_airUpper', 'aw_airHorizon', 'aw_airHorizonSun', 'aw_airBelt', 'aw_airBelow',
            'aw_airSunGlow', 'aw_airSunHalo', 'aw_airHazeA', 'aw_airHazeB', 'aw_airHazeSun', 'aw_airWater'];
        this.ids = Object.fromEntries(names.map((n) => [n, device.scope.resolve(n)]));
        for (const n of names) this.buf.set(n, new Float32Array(4));
    }

    private set(name: string, v: V4): void {
        const b = this.buf.get(name)!;
        b[0] = v[0]; b[1] = v[1]; b[2] = v[2]; b[3] = v[3];
        this.ids[name]!.setValue(b);
    }

    /** The values the shaders read, for a light (also used by tests and the bake). */
    static values(l: AirLight): Record<string, V4> {
        const h = hazeOf(l);
        return {
            aw_airSunDir: [l.toSun[0], l.toSun[1], l.toSun[2], 0],
            aw_airZenith: [...l.zenith, l.zenithBand],
            aw_airUpper: [...l.upper, 0],
            aw_airHorizon: [...l.horizon, l.horizonBand],
            aw_airHorizonSun: [...l.horizonSun, 0],
            aw_airBelt: [...l.belt, l.beltStrength],
            aw_airBelow: [...l.below, 0],
            aw_airSunGlow: [...l.sunGlow, l.sunGlowPower],
            aw_airSunHalo: [...l.sunHalo, l.sunHaloPower],
            aw_airHazeA: [h.density, 1 / h.falloff, h.base, h.floor],
            aw_airHazeB: [h.start, 1 / Math.max(1e-3, h.fade), h.most, l.hazeSunPower],
            aw_airHazeSun: [...l.hazeSun, l.hazeSunStrength],
            // the sky's light on the water's body (the upper sky's colour, times how much the look gives it)
            aw_airWater: [l.upper[0] * l.waterSky, l.upper[1] * l.waterSky, l.upper[2] * l.waterSky, l.waterSky]
        };
    }

    write(l: AirLight): void {
        for (const [name, v] of Object.entries(AirUniforms.values(l))) this.set(name, v);
    }

    /** No air: the haze off (the sky put away). The sky colours stay as they were. */
    clear(): void {
        this.set('aw_airHazeA', [0, 1 / 100, 0, 0]);
    }
}
