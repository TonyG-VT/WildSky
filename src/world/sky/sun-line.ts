// The sunset line: how high the sun's last light reaches (dusk's "the sun's last orange-red light touches only the
// high points: the tower top, the roofs and the windmill. Everything below is in cool blue-violet shade"). Below a
// height the sun is gone (behind the far cloud bank on the horizon), above it the sun shines as before; a soft band
// joins the two. As the sun sinks the line climbs: a time's record sets its height (look.ts sunLine), and the day line
// mixes it with the rest of the light, so a glide sweeps it smoothly up the island's rock and walls.
//
// The height is measured from the world's level, or from the ground under each point (look.ts sunLineGround, 0 to
// 1): followed fully, the line keeps the last light on what stands high above its own ground, so the windmill's sails
// catch it on the hill as the roofs do in the town, and the hill's own grass is in shade like the streets. The ground
// is a small height map the world gives the sky (SunLine.setGround: one texel a metre or so, half floats, sampled
// smoothly); where there is none, or off its edges, the ground is 0 and the line is level.
//
// It reaches every surface the way the cloud shadows do (cloud-shade.ts): two of the engine's own chunks are changed
// in the device's chunk registry, once, before any lit shader is built:
//   - `lightingPS` gets this file's function, awSunLine;
//   - `lightFunctionLightPS` starts a directional light's attenuation at awSunLine(vPositionW) (times the cloud
//     shadows' awCloudShade when they are installed), so the sun's diffuse light, its glints and the light through
//     thin things all go together, and the sky's own light (the shade) stays as it is.
// The grass (its own sun term, src/world/grass/shader.ts) and the sun's disc on the sky dome (shaders.ts: hidden when
// the eye is below the line) take it too. One uniform on the device's scope, written each frame by the sky's light
// (light.ts), so nothing is ever rebuilt as it moves; a few sums and one texture read per pixel, the same on both
// tiers. The ground map is set once by the world, on the scope too (a blank map of 0 until then).
// WGSL only: the game draws only with WebGPU (src/stage/boot.ts). PlayCanvas 2.24.0 is pinned (package.json); the
// places changed are checked by their text when installed, and a changed engine stops with a plain message.
import {
    ADDRESS_CLAMP_TO_EDGE, FILTER_LINEAR, FloatPacking, PIXELFORMAT_R16F, SHADERLANGUAGE_WGSL, ShaderChunks, Texture,
    type GraphicsDevice
} from 'playcanvas';
import { NO_SUN_LINE } from './look.ts';

export { NO_SUN_LINE, sunLineShare } from './look.ts';

/**
 * The sun's share at a point, WGSL: 0 below the line, 1 above it, a smooth step `soft` metres either side (on the
 * CPU: look.ts sunLineShare). aw_sunLine: x the line's height (metres, the island's frame), y the soft half-width
 * (metres), z how much of the ground's height under the point the height is measured from (0 to 1). aw_sunGround:
 * the ground map's place in the world, x and y its corner (world x and z, metres), z and w one over its size.
 */
export const SUN_LINE_WGSL = /* wgsl */ `
#ifndef _AW_SUNLINE_INCLUDED_
#define _AW_SUNLINE_INCLUDED_
uniform aw_sunLine: vec4f;
uniform aw_sunGround: vec4f;
var aw_sunGroundMap: texture_2d<f32>;
var aw_sunGroundMapSampler: sampler;
fn awSunGround(p: vec3f) -> f32 {
    let uv = (p.xz - uniform.aw_sunGround.xy) * uniform.aw_sunGround.zw;
    return textureSampleLevel(aw_sunGroundMap, aw_sunGroundMapSampler, uv, 0.0).r;
}
fn awSunLine(p: vec3f) -> f32 {
    let h = p.y - uniform.aw_sunLine.z * awSunGround(p);
    return smoothstep(uniform.aw_sunLine.x - uniform.aw_sunLine.y, uniform.aw_sunLine.x + uniform.aw_sunLine.y, h);
}
#endif
`;

/** Where the ground map lies in the world: its corner (smallest world x and z) and its size (metres). */
export interface GroundRect {
    readonly x0: number;
    readonly z0: number;
    readonly sizeX: number;
    readonly sizeZ: number;
}

/** A blank ground (0 everywhere, over a 1 m square at the origin): the map on the scope until the world sets one. */
const BLANK_RECT = new Float32Array([0, 0, 1, 1]);
let blank: { device: GraphicsDevice; texture: Texture } | null = null;
function blankGround(device: GraphicsDevice): Texture {
    if (blank && blank.device === device) return blank.texture;
    const texture = groundTexture(device, 'aw-sun-ground-blank', 1, 1, new Uint16Array([0]));
    blank = { device, texture };
    return texture;
}

/** A ground map texture: half floats, one channel, sampled smoothly, its edge texels held beyond its edges. */
function groundTexture(device: GraphicsDevice, name: string, width: number, height: number, data: Uint16Array): Texture {
    return new Texture(device, {
        name, width, height, format: PIXELFORMAT_R16F, mipmaps: false,
        minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE,
        levels: [data]
    });
}

/**
 * The ground's heights as the map's half floats: `heights` row by row, `width` texels along world x in each row and
 * `height` rows along world z, each texel the ground at its centre (metres). A height that is not a number (off the
 * island) counts as 0, so the line is level there.
 */
export function groundHalfFloats(heights: ArrayLike<number>, width: number, height: number): Uint16Array {
    if (!(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0) || heights.length !== width * height) {
        throw new Error(`sunset line: a ground map of ${width} by ${height} needs ${width * height} heights, not ${heights.length}`);
    }
    const out = new Uint16Array(width * height);
    for (let i = 0; i < out.length; i++) {
        const v = heights[i];
        out[i] = FloatPacking.float2Half(Number.isFinite(v) ? v : 0);
    }
    return out;
}

/** Where the function goes in lightingPS: before the per-light functions are made (cloud-shade.ts uses it too). */
const LIGHTING_ANCHOR = '#ifdef LIGHT_COUNT > 0';
/** A directional light's attenuation as PlayCanvas 2.24.0 starts it, or as the cloud shadows have changed it. */
const SUN_ANCHOR = /(dLightDirNormW = uniform\.light\{i\}_direction;\s*)dAtten = (1\.0|awCloudShade\(vPositionW\));/;

/** Puts the line's function in the registry (and the no-line value and a blank ground on the scope) if it isn't there. */
export function ensureSunLineChunk(device: GraphicsDevice): void {
    const wgsl = ShaderChunks.get(device, SHADERLANGUAGE_WGSL);
    if (!wgsl.get('awSunLinePS')) wgsl.set('awSunLinePS', SUN_LINE_WGSL);
    const scope = device.scope;
    const v = scope.resolve('aw_sunLine');
    if (v.value === undefined || v.value === null) v.setValue(new Float32Array([NO_SUN_LINE[0], NO_SUN_LINE[1], 0, 0]));
    const r = scope.resolve('aw_sunGround');
    if (r.value === undefined || r.value === null) r.setValue(BLANK_RECT);
    if (!scope.resolve('aw_sunGroundMap').value) scope.resolve('aw_sunGroundMap').setValue(blankGround(device));
}

/**
 * Changes the engine's sun so it takes the line (once per device, before the first lit shader is built; harmless to
 * call again). Install it after the cloud shadows (cloud-shade.ts), so the two multiply.
 */
export function installSunLine(device: GraphicsDevice): void {
    ensureSunLineChunk(device);
    const wgsl = ShaderChunks.get(device, SHADERLANGUAGE_WGSL);
    const lighting = wgsl.get('lightingPS') ?? '';
    if (!lighting.includes('awSunLinePS')) {
        if (!lighting.includes(LIGHTING_ANCHOR)) throw new Error('sunset line: the engine\'s lightingPS has changed (PlayCanvas is pinned at 2.24.0); the sunset line can\'t be added');
        wgsl.set('lightingPS', lighting.replace(LIGHTING_ANCHOR, `#include "awSunLinePS"\n${LIGHTING_ANCHOR}`));
    }
    const light = wgsl.get('lightFunctionLightPS') ?? '';
    if (!light.includes('awSunLine(vPositionW)')) {
        const hits = light.match(new RegExp(SUN_ANCHOR.source, 'g'))?.length ?? 0;
        if (hits !== 1) throw new Error('sunset line: the engine\'s lightFunctionLightPS has changed (PlayCanvas is pinned at 2.24.0); the sunset line can\'t be added');
        wgsl.set('lightFunctionLightPS', light.replace(SUN_ANCHOR, (_all: string, head: string, start: string) => `${head}dAtten = awSunLine(vPositionW)${start === '1.0' ? '' : ` * ${start}`};`));
    }
}

/** The line's value and ground map on the scope: one per device, the line written each frame by the sky's light. */
export class SunLine {
    readonly device: GraphicsDevice;
    private readonly v = new Float32Array([NO_SUN_LINE[0], NO_SUN_LINE[1], 0, 0]);
    private readonly rect = new Float32Array(BLANK_RECT);
    private ground: Texture | null = null;

    constructor(device: GraphicsDevice) {
        this.device = device;
        installSunLine(device);
        this.clear();
    }

    /** This frame's line: its height and soft half-width (metres), and how much it follows the ground (0 to 1). */
    write(line: number, soft: number, ground = 0): void {
        this.v[0] = line;
        this.v[1] = Math.max(0.01, soft);
        this.v[2] = Math.min(1, Math.max(0, ground));
        this.device.scope.resolve('aw_sunLine').setValue(this.v);
    }

    /** No line (the sky put away, or a time without one). */
    clear(): void {
        this.write(NO_SUN_LINE[0], NO_SUN_LINE[1], 0);
    }

    /**
     * The ground the line follows: `heights` (metres) row by row, `width` texels along world x and `height` rows
     * along world z, each texel the ground at its centre, over `rect` (texel (i, j)'s centre is at x0 + (i + 0.5) *
     * sizeX / width, z0 + (j + 0.5) * sizeZ / height). Not a number counts as 0. Replaces any map set before.
     */
    setGround(heights: ArrayLike<number>, width: number, height: number, rect: GroundRect): void {
        if (!(rect.sizeX > 0 && rect.sizeZ > 0 && Number.isFinite(rect.x0) && Number.isFinite(rect.z0))) {
            throw new Error('sunset line: the ground map needs a place in the world with a size above 0');
        }
        const data = groundHalfFloats(heights, width, height);
        this.ground?.destroy();
        this.ground = groundTexture(this.device, 'aw-sun-ground', width, height, data);
        this.rect[0] = rect.x0;
        this.rect[1] = rect.z0;
        this.rect[2] = 1 / rect.sizeX;
        this.rect[3] = 1 / rect.sizeZ;
        this.bind();
    }

    /** Sets the ground map on the scope (again after a lost device). */
    bind(): void {
        const scope = this.device.scope;
        scope.resolve('aw_sunGround').setValue(this.ground ? this.rect : BLANK_RECT);
        scope.resolve('aw_sunGroundMap').setValue(this.ground ?? blankGround(this.device));
    }

    /** No ground map any more: the blank one back on the scope, the map's texture freed. */
    destroy(): void {
        this.clear();
        this.ground?.destroy();
        this.ground = null;
        this.bind();
    }
}
