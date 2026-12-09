// The drifting cloud shadows, drawn: the map (cloud-shade-map.ts) as a small texture, and one line in the engine's
// sun so every lit surface takes them with no change of its own (the look-and-light skill's sky-air-water.md,
// section 4: "a scrolling grey texture multiplied into the sun term").
//
// How it reaches every surface (the same way the air does, air.ts): two of the engine's own chunks are changed in the
// device's chunk registry, once, before any lit shader is built:
//   - `lightingPS` (included once by every lit shader that has lights) gets this file's function, awCloudShade;
//   - `lightFunctionLightPS` (the engine's per-light code) starts a directional light's attenuation at
//     awCloudShade(vPositionW) instead of 1.0, so the sun's diffuse light, its glints and the light through thin
//     things all dim together under a cloud, while the sky's own light (the shade) stays as it is.
// The map is read with textureSampleLevel at its full size (no slope needed, so it is safe anywhere in the shader;
// its pixels are 3 m on the ground, larger than a screen pixel out to several kilometres, so it can't shimmer).
// Its uniforms and texture are set on the device's scope each frame, so nothing is ever rebuilt as the light moves.
// WGSL only: the game draws only with WebGPU (src/stage/boot.ts).
//
// PlayCanvas 2.24.0 is pinned (package.json); the two places changed are checked by their text when installed, and
// a changed engine stops with a plain message instead of drawing the sun wrong.
import {
    ADDRESS_REPEAT, FILTER_LINEAR, PIXELFORMAT_R8, SHADERLANGUAGE_WGSL, ShaderChunks, Texture, type GraphicsDevice
} from 'playcanvas';
import type { V3 } from '../../core/sky/vec.ts';
import { CLOUD_SHADE, cloudShadeStrength, makeCloudShadeMap, type CloudShadeLook, type CloudShadeMap } from './cloud-shade-map.ts';

/**
 * The cloud shadows' function, WGSL: the sun's share left at a world place. The map lies on the ground's level (the
 * town's, y = 0) and drifts with the wind; a place above or below that level takes the shadow of the ground point on
 * its line to the sun, so a wall and the ground at its foot share one cloud's shadow as the sun puts it. (Laying the
 * map on the cloud layer itself would add a shift of the whole pattern that grows as the sun sinks: a time-of-day
 * glide then swept the shadows across the island at hundreds of metres a second, a 1.58% jump between frames; the
 * pattern is random, so leaving that shift out changes nothing else.) Its uniforms are prefixed aw_cshade (uniform
 * names share the device's scope with every other system's: the cloud sea already has an aw_cloudShade of its own).
 */
export const CLOUD_SHADE_WGSL = cloudShadeWgsl(1);

/**
 * The function's text. `repeat` above 1 is for pricing only (the grey-box page's ?clouds=xN): the map is read that
 * many times at nearby places and averaged, so the cost of one reading shows above the noise as a slope; the game
 * always uses 1, which is the plain function.
 */
export function cloudShadeWgsl(repeat: number): string {
    const n = Math.max(1, Math.round(repeat));
    const read = n === 1
        ? '    let c = textureSampleLevel(aw_cshadeMap, aw_cshadeMapSampler, q, 0.0).r;'
        : `    var c = 0.0;
    for (var i = 0; i < ${n}; i = i + 1) {
        c = c + textureSampleLevel(aw_cshadeMap, aw_cshadeMapSampler, q + vec2f(f32(i) * 0.00137, f32(i) * 0.00071), 0.0).r;
    }
    c = c / ${n}.0;`;
    return /* wgsl */ `
#ifndef _AW_CSHADE_INCLUDED_
#define _AW_CSHADE_INCLUDED_
uniform aw_cshadeA: vec4f;
uniform aw_cshadeSun: vec4f;
uniform aw_cshadeFlow: vec4f;
var aw_cshadeMap: texture_2d<f32>;
var aw_cshadeMapSampler: sampler;
fn awCloudShade(p: vec3f) -> f32 {
    let s = uniform.aw_cshadeSun.xyz;
    let k = (uniform.aw_cshadeA.z - p.y) / max(s.y, 0.08);
    let q = (p.xz + s.xz * k + uniform.aw_cshadeFlow.xy) * uniform.aw_cshadeA.y;
${read}
    return 1.0 - uniform.aw_cshadeA.x * c;
}
#endif
`;
}

/** The level the cloud shadows' map lies on: the town's (metres, the island's frame). */
export const GROUND_LEVEL = 0;

/** The line in PlayCanvas 2.24.0's WGSL lightFunctionLightPS where a directional light's attenuation starts (as the
 *  engine has it, or as the sunset line has changed it: src/world/sky/sun-line.ts). */
const SUN_ANCHOR = /(dLightDirNormW = uniform\.light\{i\}_direction;\s*)dAtten = (1\.0|awSunLine\(vPositionW\));/;
/** Where the function goes in lightingPS: before the per-light functions are made. */
const LIGHTING_ANCHOR = '#ifdef LIGHT_COUNT > 0';

/** Puts the cloud shadows' function in the registry (and harmless stand-in values on the scope) if it isn't there. */
export function ensureCloudShadeChunk(device: GraphicsDevice): void {
    const wgsl = ShaderChunks.get(device, SHADERLANGUAGE_WGSL);
    if (!wgsl.get('awCloudShadePS')) wgsl.set('awCloudShadePS', CLOUD_SHADE_WGSL);
    const scope = device.scope;
    if (scope.resolve('aw_cshadeA').value === undefined || scope.resolve('aw_cshadeA').value === null) {
        scope.resolve('aw_cshadeA').setValue(new Float32Array([0, 1 / 1536, 0, 0]));
        scope.resolve('aw_cshadeSun').setValue(new Float32Array([0, 1, 0, 0]));
        scope.resolve('aw_cshadeFlow').setValue(new Float32Array([0, 0, 0, 0]));
    }
    if (!scope.resolve('aw_cshadeMap').value) scope.resolve('aw_cshadeMap').setValue(blankMap(device));
}

let blank: { device: GraphicsDevice; texture: Texture } | null = null;
function blankMap(device: GraphicsDevice): Texture {
    if (blank && blank.device === device) return blank.texture;
    const texture = new Texture(device, {
        name: 'aw-cloud-shade-blank', width: 1, height: 1, format: PIXELFORMAT_R8, mipmaps: false,
        minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT,
        levels: [new Uint8Array([0])]
    });
    blank = { device, texture };
    return texture;
}

/**
 * Changes the engine's sun so it takes the cloud shadows (once per device, before the first lit shader is built;
 * harmless to call again).
 */
export function installCloudShade(device: GraphicsDevice, repeat = 1): void {
    ensureCloudShadeChunk(device);
    const wgsl = ShaderChunks.get(device, SHADERLANGUAGE_WGSL);
    wgsl.set('awCloudShadePS', cloudShadeWgsl(repeat));
    const lighting = wgsl.get('lightingPS') ?? '';
    if (!lighting.includes('awCloudShadePS')) {
        if (!lighting.includes(LIGHTING_ANCHOR)) throw new Error('cloud shadows: the engine\'s lightingPS has changed (PlayCanvas is pinned at 2.24.0); the cloud shadows can\'t be added');
        wgsl.set('lightingPS', lighting.replace(LIGHTING_ANCHOR, `#include "awCloudShadePS"\n${LIGHTING_ANCHOR}`));
    }
    const light = wgsl.get('lightFunctionLightPS') ?? '';
    if (!light.includes('awCloudShade(vPositionW)')) {
        const hits = light.match(new RegExp(SUN_ANCHOR.source, 'g'))?.length ?? 0;
        if (hits !== 1) throw new Error('cloud shadows: the engine\'s lightFunctionLightPS has changed (PlayCanvas is pinned at 2.24.0); the cloud shadows can\'t be added');
        wgsl.set('lightFunctionLightPS', light.replace(SUN_ANCHOR, (_all: string, head: string, start: string) => `${head}dAtten = ${start === '1.0' ? '' : `${start} * `}awCloudShade(vPositionW);`));
    }
}

/** What the cloud shadows are doing, for the test hooks. */
export interface CloudShadeState {
    readonly installed: boolean;
    readonly on: boolean;
    /** How strong they are this frame (0 none: off, or the sun too low). */
    readonly strength: number;
    /** How far they have drifted (x, z metres, wrapped to the map) and whether that is held still for a check. */
    readonly drift: readonly [number, number];
    readonly held: boolean;
    readonly map: { readonly size: number; readonly period: number; readonly cover: number; readonly ms: number };
}

/**
 * The cloud shadows on one device: the map as a texture, and its values on the scope each frame. Made by the sky's
 * light (light.ts), which owns the sun.
 */
export class CloudShade {
    readonly device: GraphicsDevice;
    readonly look: CloudShadeLook;
    readonly map: CloudShadeMap;
    readonly texture: Texture;
    private on = true;
    private held: readonly [number, number] | null = null;
    private drift: [number, number] = [0, 0];
    private strength = 0;
    private readonly a = new Float32Array(4);
    private readonly sun = new Float32Array(4);
    private readonly flow = new Float32Array(4);

    constructor(device: GraphicsDevice, tier: 'high' | 'low', look: CloudShadeLook = CLOUD_SHADE, repeat = 1) {
        this.device = device;
        // the low tier (the 2020 iPad) makes the same clouds at half the size: a quarter of the work at start
        this.look = tier === 'low' ? { ...look, size: Math.max(64, Math.round(look.size / 2)) } : look;
        installCloudShade(device, repeat);
        this.map = makeCloudShadeMap(this.look);
        this.texture = new Texture(device, {
            name: 'aw-cloud-shade', width: this.map.size, height: this.map.size, format: PIXELFORMAT_R8, mipmaps: false,
            minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT,
            levels: [this.map.data]
        });
        this.bind();
    }

    /** Sets the map on the scope (again after a lost device). */
    bind(): void {
        this.device.scope.resolve('aw_cshadeMap').setValue(this.texture);
    }

    /** Turns the cloud shadows on or off (off: the sun as it was, with nothing taken away). */
    setOn(on: boolean): void {
        this.on = on;
    }

    /** Holds the drift at a place (metres) for a check's picture, or lets it drift again (null). */
    hold(drift: readonly [number, number] | null): void {
        this.held = drift;
    }

    /**
     * Writes this frame's values: the sun's way, how strong (by the sun's height), and how far the clouds have
     * drifted with the wind (`wind` metres a second, at game time `timeSec`). The map lies on the ground's level
     * (GROUND_LEVEL), not the clouds' own height, so the shadows never sweep when the sun moves (see above).
     */
    write(toSun: V3, wind: readonly [number, number], timeSec: number): void {
        const P = this.map.period;
        const wrap = (v: number): number => ((v % P) + P) % P;
        if (this.held) this.drift = [wrap(this.held[0]), wrap(this.held[1])];
        else this.drift = [wrap(wind[0] * timeSec), wrap(wind[1] * timeSec)];
        this.strength = this.on ? cloudShadeStrength(toSun, this.look) : 0;
        this.a[0] = this.strength; this.a[1] = 1 / P; this.a[2] = GROUND_LEVEL; this.a[3] = 0;
        this.sun[0] = toSun[0]; this.sun[1] = toSun[1]; this.sun[2] = toSun[2]; this.sun[3] = 0;
        this.flow[0] = this.drift[0]; this.flow[1] = this.drift[1]; this.flow[2] = 0; this.flow[3] = 0;
        const scope = this.device.scope;
        scope.resolve('aw_cshadeA').setValue(this.a);
        scope.resolve('aw_cshadeSun').setValue(this.sun);
        scope.resolve('aw_cshadeFlow').setValue(this.flow);
    }

    /** No cloud shadows this frame (the sky put away). */
    clear(): void {
        this.strength = 0;
        this.a[0] = 0;
        this.device.scope.resolve('aw_cshadeA').setValue(this.a);
    }

    state(): CloudShadeState {
        return {
            installed: true, on: this.on, strength: this.strength, drift: [this.drift[0], this.drift[1]], held: this.held !== null,
            map: { size: this.map.size, period: this.map.period, cover: this.map.cover, ms: Math.round(this.map.ms) }
        };
    }

    destroy(): void {
        this.clear();
        this.device.scope.resolve('aw_cshadeMap').setValue(blankMap(this.device));
        this.texture.destroy();
    }
}
