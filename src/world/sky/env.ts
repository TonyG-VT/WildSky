// The sky's own light on everything: the sky drawn here (and the bright cloud sea below it) baked into the engine's
// light atlas, so the shade, the undersides and every reflection take the same sky and the same air as the picture
// (the look-and-light skill, step 3: "one sun and one air"). It replaces the studio's measured day sky map
// (aw-env-sky@1.0.0), which had a dark world below its horizon: an island hanging over a sunlit sea of cloud gets its
// undersides lit from below, as the passed frames show them (dawn: the far island's rock in shade at 57% gray,
// #9a9094; day: the underside melting into blue at 72%, #92bcef), never near black.
//
// How (PlayCanvas 2.24.0's own DynamicSkyEffect bakes its light the same way, playcanvas.mjs _bakeLighting): the
// six faces of a small cube are drawn with one quad shader each (the sky's colour for the face's directions), then
// EnvLighting.generateAtlas makes the atlas the lit material reads (reflections at every roughness, and the ambient
// light). A new bake starts when the light has moved enough; the atlas then glides from the old bake to the new one
// over the time since the last bake (so a sky gliding from dawn to day lights everything smoothly, with no step).
// After a lost device the cube and atlases are drawn again (the playcanvas-web skill, step 9).
import {
    ADDRESS_CLAMP_TO_EDGE, BlendState, ChunkUtils, EnvLighting, PIXELFORMAT_RGBA16F, PIXELFORMAT_RGBA32F, PIXELFORMAT_RGBA8, RENDERTARGET_ORIGIN_BOTTOM,
    RenderPassShaderQuad, RenderTarget, SEMANTIC_POSITION, SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL, ShaderChunks, ShaderUtils, TEXTUREPROJECTION_EQUIRECT,
    TEXTURETYPE_DEFAULT, TEXTURETYPE_RGBP, Texture, type GraphicsDevice, type Shader
} from 'playcanvas';
import type { AirLight } from './look.ts';

/**
 * One face of the bake: the sky's colour (awSky, shared with the dome and the haze) above the horizon; below it
 * the cloud sea seen from above, sunlit, fading into the air at the horizon. The engine looks its cube up with x
 * turned round (DynamicSkyEffect evaluates its sky at (-x, y, z) for the same reason), so the face's direction is
 * turned before the sky is asked.
 */
const BAKE_WGSL = /* wgsl */ `
varying vUv0: vec2f;
uniform aw_bakeFace: f32;
uniform aw_bounce: vec4f;
#include "encodePS"
#include "awAirPS"
fn awFaceDirection(uv: vec2f) -> vec3f {
    let st = uv * 2.0 - 1.0;
    let face = uniform.aw_bakeFace;
    var v: vec3f;
    if (face == 0.0) {
        v = vec3f(1.0, -st.y, -st.x);
    } else if (face == 1.0) {
        v = vec3f(-1.0, -st.y, st.x);
    } else if (face == 2.0) {
        v = vec3f(st.x, 1.0, st.y);
    } else if (face == 3.0) {
        v = vec3f(st.x, -1.0, -st.y);
    } else if (face == 4.0) {
        v = vec3f(st.x, -st.y, 1.0);
    } else {
        v = vec3f(-st.x, -st.y, -1.0);
    }
    return normalize(v);
}
@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;
    let f = awFaceDirection(input.vUv0);
    let d = vec3f(-f.x, f.y, f.z);
    var c = awSky(d);
    // below the horizon: the cloud sea's sunlit tops, brightest straight down, into the air at the horizon
    let down = clamp(-d.y, 0.0, 1.0);
    c = mix(c, uniform.aw_bounce.rgb, smoothstep(0.02, 0.35, down));
    // the light keeps only some of the sky's colour (aw_bounce.w: 1 all of it, 0 grey)
    let grey = dot(c, vec3f(0.2126, 0.7152, 0.0722));
    c = mix(vec3f(grey), c, uniform.aw_bounce.w);
    output.color = {AW_ENCODE_FUNC}(c);
    return output;
}
`;

/** Blends the previous atlas into the latest by a weight (both stored RGBP). */
const BLEND_WGSL = /* wgsl */ `
var aw_envPrevious: texture_2d<f32>;
var aw_envLatest: texture_2d<f32>;
uniform aw_envWeight: f32;
#include "decodePS"
#include "encodePS"
@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;
    let texel = vec2i(pcPosition.xy);
    let a = decodeRGBP(textureLoad(aw_envPrevious, texel, 0));
    let b = decodeRGBP(textureLoad(aw_envLatest, texel, 0));
    output.color = encodeRGBP(mix(a, b, vec3f(uniform.aw_envWeight)));
    return output;
}
`;

// PlayCanvas's GLSL encodePS expects saturate, normally provided by the lit material.
const ENCODE_GLSL = /* glsl */ `
#ifndef saturate
    #define saturate(x) clamp(x, 0.0, 1.0)
#endif
#include "encodePS"
`;

const BAKE_GLSL = /* glsl */ `
varying vec2 vUv0;
uniform float aw_bakeFace;
uniform vec4 aw_bounce;
${ENCODE_GLSL}
#include "awAirPS"
vec3 awFaceDirection(vec2 uv) {
    vec2 st = uv * 2.0 - 1.0;
    if (aw_bakeFace == 0.0) return vec3(1.0, -st.y, -st.x);
    if (aw_bakeFace == 1.0) return vec3(-1.0, -st.y, st.x);
    if (aw_bakeFace == 2.0) return vec3(st.x, 1.0, st.y);
    if (aw_bakeFace == 3.0) return vec3(st.x, -1.0, -st.y);
    if (aw_bakeFace == 4.0) return vec3(st.x, -st.y, 1.0);
    return vec3(-st.x, -st.y, -1.0);
}
void main(void) {
    vec3 f = normalize(awFaceDirection(vUv0));
    vec3 d = vec3(-f.x, f.y, f.z);
    vec3 c = mix(awSky(d), aw_bounce.rgb, smoothstep(0.02, 0.35, -d.y));
    float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(grey), c, aw_bounce.w);
    gl_FragColor = {AW_ENCODE_FUNC}(c);
}
`;

const BLEND_GLSL = /* glsl */ `
uniform sampler2D aw_envPrevious;
uniform sampler2D aw_envLatest;
uniform float aw_envWeight;
#include "decodePS"
${ENCODE_GLSL}
void main(void) {
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    vec3 a = decodeRGBP(texelFetch(aw_envPrevious, pixel, 0));
    vec3 b = decodeRGBP(texelFetch(aw_envLatest, pixel, 0));
    gl_FragColor = encodeRGBP(mix(a, b, aw_envWeight));
}
`;

export interface SkyEnvOptions {
    /** The cube's faces, pixels (default 64: the light map wants the sky's broad shapes, not its detail). */
    readonly cube?: number;
    /** The atlas, pixels (default 512, as the engine's own sky uses). */
    readonly atlas?: number;
    /** Bake again when the time of day has moved this much (default 0.01). */
    readonly step?: number;
}

/** How far apart two lights are, for deciding to bake again: the time of day, and the sun's place. */
function moved(a: AirLight, b: AirLight): number {
    const d = Math.hypot(a.toSun[0] - b.toSun[0], a.toSun[1] - b.toSun[1], a.toSun[2] - b.toSun[2]);
    return Math.max(Math.abs(a.t - b.t), d);
}

export class SkyEnv {
    readonly device: GraphicsDevice;
    /** The atlas the scene reads (scene.envAtlas): the one that is shown. */
    shown!: Texture;
    private source!: Texture;
    private faces: RenderTarget[] = [];
    private latest!: Texture;
    private previous!: Texture;
    private shownTarget!: RenderTarget;
    private readonly bakeShader: Shader;
    private readonly blendShader: Shader;
    private readonly bakePass: RenderPassShaderQuad;
    private readonly blendPass: RenderPassShaderQuad;
    private readonly faceId;
    private readonly bounceId;
    private readonly cubeSize: number;
    private readonly atlasSize: number;
    private readonly step: number;
    private baked: AirLight | null = null;
    private weight = 1;
    private blendSeconds = 0;
    private sinceBake = 0;
    /** How many bakes so far (for the test hooks and the cost readings). */
    bakes = 0;

    constructor(device: GraphicsDevice, options: SkyEnvOptions = {}) {
        this.device = device;
        this.cubeSize = options.cube ?? 64;
        this.atlasSize = options.atlas ?? 512;
        this.step = options.step ?? 0.01;
        this.makeTargets();
        const chunks = ShaderChunks.get(device, device.isWebGPU ? SHADERLANGUAGE_WGSL : SHADERLANGUAGE_GLSL);
        chunks.set('awSkyBakePS', device.isWebGPU ? BAKE_WGSL : BAKE_GLSL);
        chunks.set('awEnvBlendPS', device.isWebGPU ? BLEND_WGSL : BLEND_GLSL);
        const defines = new Map<string, string>();
        defines.set('{AW_ENCODE_FUNC}', ChunkUtils.encodeFunc(this.source.encoding));
        this.bakeShader = ShaderUtils.createShader(device, {
            uniqueName: 'aw-sky-bake', attributes: { vertex_position: SEMANTIC_POSITION },
            vertexChunk: 'reprojectVS', fragmentChunk: 'awSkyBakePS', fragmentDefines: defines
        });
        this.blendShader = ShaderUtils.createShader(device, {
            uniqueName: 'aw-env-blend', attributes: { aPosition: SEMANTIC_POSITION },
            vertexChunk: 'quadVS', fragmentChunk: 'awEnvBlendPS'
        });
        this.bakePass = new RenderPassShaderQuad(device);
        this.bakePass.name = 'aw-sky-bake';
        this.bakePass.shader = this.bakeShader;
        this.blendPass = new RenderPassShaderQuad(device);
        this.blendPass.name = 'aw-env-blend';
        this.blendPass.shader = this.blendShader;
        this.faceId = device.scope.resolve('aw_bakeFace');
        this.bounceId = device.scope.resolve('aw_bounce');
    }

    private makeTargets(): void {
        const device = this.device;
        const format = device.textureHalfFloatRenderable ? PIXELFORMAT_RGBA16F : device.textureFloatRenderable ? PIXELFORMAT_RGBA32F : PIXELFORMAT_RGBA8;
        this.source = new Texture(device, {
            name: 'aw-sky-light-cube', cubemap: true, width: this.cubeSize, height: this.cubeSize, format,
            type: format === PIXELFORMAT_RGBA8 ? TEXTURETYPE_RGBP : TEXTURETYPE_DEFAULT,
            addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, mipmaps: true
        });
        this.faces = [0, 1, 2, 3, 4, 5].map((face) => new RenderTarget({ name: `aw-sky-light-face${face}`, colorBuffer: this.source, face, depth: false, origin: RENDERTARGET_ORIGIN_BOTTOM }));
        const atlas = (name: string): Texture => new Texture(device, {
            name, width: this.atlasSize, height: this.atlasSize, format: PIXELFORMAT_RGBA8, type: TEXTURETYPE_RGBP,
            projection: TEXTUREPROJECTION_EQUIRECT, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, mipmaps: false
        });
        this.shown = atlas('aw-sky-light');
        this.latest = atlas('aw-sky-light-latest');
        this.previous = atlas('aw-sky-light-previous');
        this.shownTarget = new RenderTarget({ name: 'aw-sky-light', colorBuffer: this.shown, depth: false });
    }

    /** Bakes the sky's light now (blended from what is shown over `blendSeconds`, or at once when 0). */
    bake(l: AirLight, blendSeconds: number): void {
        const device = this.device;
        // the uniforms the sky's colour reads are the air's own (set on the scope by the sky's light this frame)
        this.bounceId.setValue([l.bounce[0], l.bounce[1], l.bounce[2], l.envSaturation]);
        device.setBlendState(BlendState.NOBLEND);
        device.scope.resolve('uvMod').setValue([1, 1, 0, 0]);
        for (let face = 0; face < 6; face++) {
            this.faceId.setValue(face);
            this.bakePass.init(this.faces[face]!);
            this.bakePass.render();
        }
        const blend = blendSeconds > 0 && this.baked !== null;
        if (blend) this.previous.copy(this.shown, { sourceRenderTarget: this.shownTarget });
        EnvLighting.generateAtlas(this.source, { target: blend ? this.latest : this.shown, size: this.atlasSize, numReflectionSamples: 256, numAmbientSamples: 512 });
        if (blend) {
            this.weight = 0;
            this.blendSeconds = blendSeconds;
        } else {
            this.weight = 1;
        }
        this.baked = l;
        this.sinceBake = 0;
        this.bakes++;
    }

    /**
     * Once a frame, with the light about to be drawn: bakes again when the light has moved enough, and carries
     * on any glide between bakes. `dt` is game seconds since the last frame.
     */
    update(l: AirLight, dt: number): void {
        this.sinceBake += dt;
        if (!this.baked) {
            this.bake(l, 0);
            return;
        }
        if (moved(l, this.baked) >= this.step) {
            // glide over the time the light took to get here (at most a second, at least a tenth)
            this.bake(l, Math.min(1, Math.max(0.1, this.sinceBake)));
        }
        if (this.weight < 1) {
            this.weight = Math.min(1, this.weight + (this.blendSeconds > 0 ? dt / this.blendSeconds : 1));
            this.blendNow();
        }
    }

    private blendNow(): void {
        const device = this.device;
        device.setBlendState(BlendState.NOBLEND);
        device.scope.resolve('aw_envPrevious').setValue(this.previous);
        device.scope.resolve('aw_envLatest').setValue(this.latest);
        device.scope.resolve('aw_envWeight').setValue(this.weight);
        this.blendPass.init(this.shownTarget);
        this.blendPass.render();
    }

    /** Bake again at the next update (after a lost device the atlases come back empty). */
    invalidate(): void {
        this.baked = null;
        this.weight = 1;
    }

    destroy(): void {
        this.bakePass.destroy();
        this.blendPass.destroy();
        for (const f of this.faces) f.destroy();
        this.shownTarget.destroy();
        this.source.destroy();
        this.latest.destroy();
        this.previous.destroy();
        this.shown.destroy();
    }
}
