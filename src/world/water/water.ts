// Highwind Haven's water, in the game: the channel from the spring by the mill along the north side (it flows), the
// spring itself (the user's 2026-12-06 words: "The water source is magical and bubbles up from within the island"),
// the well's still water, and the long fall over the rim into the open sky.
//
// One lit material per kind of water, the engine's own (so the water takes the one sun, its shadows, the sky's own
// light in its reflections and the same haze as everything else: the look-and-light skill, step 5.3, "One lit
// material for everything"), with three of its chunks replaced for this material only:
//   - the normal (normalMapPS): ripples worked out from the world place and the game clock, moving along the water's
//     own flow (each piece of channel flows its own way, set on its mesh), so the sun's glints and the sky's
//     reflection break up and travel downstream; three sizes of ripple, the fine ones fading out with distance
//     before they could shimmer (CG Boost's Master 3D Environments, lessons 128-137, as the calm-animated-ocean fresh
//     build rebuilt them: "three sizes of ripple that fade with distance from the camera");
//   - the colour (diffusePS): the water's body, deep in the middle and lighter at the shallows, with foam where it is
//     broken (on the fall, in the spring's boil, in streaks on the fast channel), lit like the rest;
//   - how see-through it is (opacityPS): clear water shows its bed; foam doesn't.
// The water's reflections stay at full strength where the body is see-through (opacityFadesSpecular off), as water
// does, and it is a little glossier than anything else on the island, so the sun's path on it is the brightest
// thing on the ground (under the sun's disc, look.ts's glow budget).
//
// WGSL only: the game draws only with WebGPU (src/stage/boot.ts).
import {
    BLEND_NORMAL, CULLFACE_BACK, CULLFACE_NONE, SHADERLANGUAGE_WGSL, StandardMaterial, type GraphicsDevice, type MeshInstance
} from 'playcanvas';
import { displayToScene } from '../sky/look.ts';

export type WaterKind = 'stream' | 'pool' | 'still' | 'fall';
const KIND_ID: Record<WaterKind, number> = { stream: 0, pool: 1, still: 2, fall: 3 };

/** How each kind of water looks, display colours as the frames show water, and its surface. */
export interface WaterLook {
    /** The body in the middle, where it is deepest, and at its shallow edges (display colours). */
    readonly deep: string;
    readonly shallow: string;
    readonly foam: string;
    /** How see-through the body is (1 solid), and how glossy its surface. */
    readonly opacity: number;
    readonly gloss: number;
    /** How strong its ripples are (a slope), their biggest size in metres, how much foam it carries (0 to 1). */
    readonly ripple: number;
    readonly scale: number;
    readonly foamAmount: number;
    /** How fast it moves, metres a second (the channel's flow, the fall's drop). */
    readonly speed: number;
}

export const WATER_LOOK: Record<WaterKind, WaterLook> = {
    stream: { deep: '#2f6a7c', shallow: '#5d9ba3', foam: '#e9f1f2', opacity: 0.84, gloss: 0.9, ripple: 0.34, scale: 1.6, foamAmount: 0.16, speed: 1.4 },
    pool: { deep: '#2d6e84', shallow: '#6aa9b1', foam: '#eef5f5', opacity: 0.88, gloss: 0.92, ripple: 0.3, scale: 0.9, foamAmount: 0.5, speed: 0.6 },
    still: { deep: '#2b4f5a', shallow: '#3f6c74', foam: '#dfe8e8', opacity: 0.96, gloss: 0.94, ripple: 0.06, scale: 1.2, foamAmount: 0, speed: 0.05 },
    fall: { deep: '#6f9fb4', shallow: '#a9c9d4', foam: '#f2f6f7', opacity: 0.3, gloss: 0.8, ripple: 0.5, scale: 2.2, foamAmount: 0.95, speed: 7.5 }
};

const NOISE_WGSL = /* wgsl */ `
#ifndef _AW_WATER_INCLUDED_
#define _AW_WATER_INCLUDED_
fn awWHash(p: vec2f) -> f32 {
    var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
    p3 = p3 + dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
fn awWNoise(p: vec2f) -> f32 {
    let i = floor(p);
    let f = p - i;
    let u = f * f * (3.0 - 2.0 * f);
    let a = awWHash(i);
    let b = awWHash(i + vec2f(1.0, 0.0));
    let c = awWHash(i + vec2f(0.0, 1.0));
    let d = awWHash(i + vec2f(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
uniform aw_waterClock: vec4f;
uniform aw_waterFlow: vec4f;
uniform aw_waterLook: vec4f;
uniform aw_waterCentre: vec4f;
uniform aw_waterDeep: vec3f;
uniform aw_waterShallow: vec3f;
uniform aw_waterFoam: vec3f;
// the water's own frame at a point: along its flow, across it (metres), and the surface's height there, for its kind.
// kind 0 a flowing stream, 1 the bubbling spring, 2 still water, 3 the fall (along is down).
fn awWaterCoords(p: vec3f) -> vec2f {
    let f = normalize(vec2f(uniform.aw_waterFlow.x, uniform.aw_waterFlow.y) + vec2f(1e-5, 0.0));
    if (uniform.aw_waterFlow.w > 2.5) {
        return vec2f(-p.y, dot(p.xz, vec2f(-f.y, f.x)));
    }
    return vec2f(dot(p.xz, f), dot(p.xz, vec2f(-f.y, f.x)));
}
fn awWaterHeight(p: vec3f, fade: f32) -> f32 {
    let t = uniform.aw_waterClock.x;
    let kind = uniform.aw_waterFlow.w;
    let s = uniform.aw_waterLook.y;
    let speed = uniform.aw_waterFlow.z;
    let q = awWaterCoords(p) / s;
    var h = 0.0;
    if (kind < 0.5) {
        // a stream: streaks drawn out along the flow, carried downstream, three sizes
        h = awWNoise(vec2f(q.x * 0.9 - t * speed / s * 0.9, q.y * 2.4)) * 0.55;
        h = h + awWNoise(vec2f(q.x * 2.3 - t * speed / s * 2.5, q.y * 4.1 + 5.1)) * 0.3;
        h = h + awWNoise(vec2f(q.x * 6.1 - t * speed / s * 6.0, q.y * 8.7 + 1.7)) * 0.15 * fade;
    } else if (kind < 1.5) {
        // the spring: rings running out from where it wells up, boils over the middle, a breeze on top
        let c = uniform.aw_waterCentre.xy;
        let r = length(p.xz - c);
        #ifdef AW_SPRING_EYE
            // Uneven, short crests radiate from the upwelling. A single
            // concentric slope mirrors the dawn sky as a bright solid hoop.
            let current = awWNoise(p.xz * 0.9 + vec2f(t * 0.13, -t * 0.11));
            h = sin(r * 6.4 - t * 3.4 + current * 3.2) * (0.035 + 0.085 * current) * exp(-r * 0.53);
        #else
            h = sin(r * 5.5 - t * 3.4) * 0.35 * exp(-r * 0.45);
        #endif
        h = h + (awWNoise(p.xz * 1.7 + vec2f(t * 0.9, -t * 0.7)) - 0.5) * 0.6 * exp(-r * 0.6);
        h = h + awWNoise(q * 2.0 + vec2f(t * 0.3, t * 0.2)) * 0.3;
        h = h + awWNoise(q * 6.0 - vec2f(t * 0.5, 0.0)) * 0.12 * fade;
    } else if (kind < 2.5) {
        // still water: a faint breeze
        h = awWNoise(q * 1.3 + vec2f(t * 0.05, t * 0.03)) * 0.6 + awWNoise(q * 3.7 - vec2f(t * 0.07, 0.0)) * 0.4 * fade;
    } else {
        // the fall: long ropes of water racing down, broken by fast-falling clumps
        h = awWNoise(vec2f(q.y * 3.1, q.x * 0.22 - t * speed / s * 0.22)) * 0.6;
        h = h + awWNoise(vec2f(q.y * 7.3 + 3.0, q.x * 0.6 - t * speed / s * 0.62)) * 0.3;
        h = h + awWNoise(vec2f(q.y * 15.0 + 9.0, q.x * 1.5 - t * speed / s * 1.6)) * 0.1 * fade;
    }
    return h;
}
// how much of the surface is foam here (0 to 1)
fn awWaterFoamAt(p: vec3f, h: f32) -> f32 {
    let kind = uniform.aw_waterFlow.w;
    let amount = uniform.aw_waterLook.x;
    if (kind > 2.5) {
        // the fall: glassy where it leaves the rim, breaking into white ropes as it drops (aw_waterCentre.z is the
        // rim's height); clear water between the ropes (the look-and-light skill: strands with gaps, 30 points of
        // gray or more from strand to gap, or it reads as frosted glass)
        let drop = clamp((uniform.aw_waterCentre.z - p.y) / 18.0, 0.0, 1.0);
        return clamp(smoothstep(0.38, 0.68, h) * 1.15, 0.0, 1.0) * amount * mix(0.25, 1.0, drop);
    }
    if (kind > 0.5 && kind < 1.5) {
        let r = length(p.xz - uniform.aw_waterCentre.xy);
        return smoothstep(0.55, 0.85, h) * amount * exp(-r * 0.5);
    }
    return smoothstep(0.62, 0.9, h) * amount;
}
#endif
`;

/** The ripples' slope, by differences, as the surface's normal. */
const NORMAL_WGSL = /* wgsl */ `
#include "awWaterPS"
fn getNormal() {
    let n0 = dVertexNormalW;
    let p = vPositionW;
    // the finest ripples fade out where a pixel is bigger than they are
    let footprint = length(fwidth(p));
    let fade = 1.0 - smoothstep(0.03, 0.12, footprint / max(uniform.aw_waterLook.y, 1e-3));
    // two directions on the surface: along the flow (down the fall) and across it
    var along = vec3f(uniform.aw_waterFlow.x, 0.0, uniform.aw_waterFlow.y);
    if (uniform.aw_waterFlow.w > 2.5) {
        along = vec3f(0.0, -1.0, 0.0);
    }
    var tA = normalize(along - n0 * dot(along, n0) + vec3f(1e-5, 0.0, 0.0));
    let tB = normalize(cross(n0, tA));
    let e = 0.06 * uniform.aw_waterLook.y;
    let h0 = awWaterHeight(p, fade);
    let hA = awWaterHeight(p + tA * e, fade);
    let hB = awWaterHeight(p + tB * e, fade);
    let slope = vec2f(hA - h0, hB - h0) / e * uniform.aw_waterLook.z;
    dNormalW = normalize(n0 - tA * slope.x - tB * slope.y);
}
`;

const DIFFUSE_WGSL = /* wgsl */ `
#include "awWaterPS"
fn getAlbedo() {
    let p = vPositionW;
    let h = awWaterHeight(p, 1.0);
    let foam = awWaterFoamAt(p, h);
    let body = mix(uniform.aw_waterDeep, uniform.aw_waterShallow, smoothstep(0.3, 0.8, h));
    dAlbedo = mix(body, uniform.aw_waterFoam, foam);
}
`;

const OPACITY_WGSL = /* wgsl */ `
#include "awWaterPS"
uniform material_opacity: f32;
fn getOpacity() {
    let p = vPositionW;
    let h = awWaterHeight(p, 1.0);
    let foam = awWaterFoamAt(p, h);
    dAlpha = mix(uniform.material_opacity, 1.0, foam);
    if (uniform.aw_waterFlow.w > 2.5) {
        // the fall thins away into the air before its lowest edge (it meets the cloud sea's churn, never an edge)
        let below = uniform.aw_waterCentre.z - p.y;
        dAlpha = dAlpha * (1.0 - smoothstep(uniform.aw_waterCentre.w * 0.72, uniform.aw_waterCentre.w * 0.97, below));
    }
}
`;

/**
 * The water's own light (the look-and-light skill, sky-air-water.md section 6: water seen without ray tracing "shows
 * the dark zenith: give it its own light (a pale body, a sky sheen by angle, glints)"): the sky drawn here (awSky, the
 * same sky the dome and the haze show) mirrored by angle with Schlick's Fresnel, over the body where it isn't foam,
 * and a little of the sky's light carried in the foam, so broken water stays white in shade (the fall hangs in the
 * island's shadow by day). The sun's glints are the engine's own specular from the sun. The material's own sky
 * reflections are off, so the sky isn't mirrored twice (the light atlas is the dimmer sky that lights things).
 */
const EMISSION_WGSL = /* wgsl */ `
#include "awWaterPS"
#include "awAirPS"
uniform aw_waterSheen: vec4f;
fn getEmission() {
    let p = vPositionW;
    let v = normalize(uniform.view_position - p);
    let n = dNormalW;
    let r = reflect(-v, n);
    let cosV = clamp(dot(v, n), 0.0, 1.0);
    let fres = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
    let h = awWaterHeight(p, 1.0);
    let foam = awWaterFoamAt(p, h);
    let sky = awSky(normalize(vec3f(r.x, max(r.y, 0.03), r.z)));
    // the sky's own light inside the water's body (the look's waterSky, 0 unless the time asks: a sun too low to
    // light deep water); the body colour is the albedo the front end made just before
    let inside = dAlbedo * uniform.aw_airWater.rgb * (1.0 - foam);
    dEmission = sky * (fres * uniform.aw_waterSheen.x * (1.0 - foam)) + uniform.aw_waterFoam * (foam * uniform.aw_waterSheen.y) + inside;
    #ifdef AW_SPRING_EYE
        // The open, shallow pool receives diffuse skylight at the banks too;
        // reserve the warm light for the small eye and the rising bubbles.
        dEmission += mix(uniform.aw_waterDeep, uniform.aw_waterShallow, 0.50) * (0.22 + 0.17 * h);
    #endif
}
`;

/** One kind of water's material, with its own chunks. The look's colours are display colours (see look.ts). */
export function waterMaterial(kind: WaterKind, look: WaterLook = WATER_LOOK[kind]): StandardMaterial {
    const m = new StandardMaterial();
    m.name = `aw-water-${kind}`;
    m.useMetalness = true;
    m.metalness = 0;
    m.gloss = look.gloss;
    // water reflects about 2% straight on (the engine's default is 4% for every surface it calls non-metal)
    m.specularityFactor = 0.5;
    m.opacity = look.opacity;
    m.blendType = BLEND_NORMAL;
    m.depthWrite = false;
    m.opacityFadesSpecular = false;
    m.cull = kind === 'fall' ? CULLFACE_NONE : CULLFACE_BACK;
    m.twoSidedLighting = kind === 'fall';
    const chunks = m.getShaderChunks(SHADERLANGUAGE_WGSL);
    chunks.set('awWaterPS', NOISE_WGSL);
    chunks.set('normalMapPS', NORMAL_WGSL);
    chunks.set('diffusePS', DIFFUSE_WGSL);
    chunks.set('opacityPS', OPACITY_WGSL);
    chunks.set('emissivePS', EMISSION_WGSL);
    m.shaderChunksVersion = '2.24';
    // the emission path must be on for the chunk to run (its own colour is ignored by the chunk above)
    m.emissive.set(1, 1, 1);
    m.emissiveIntensity = 1;
    m.useSkybox = false;
    m.setParameter('aw_waterSheen', [kind === 'fall' ? 0.6 : 0.9, kind === 'fall' ? 0.42 : 0.18, 0, 0]);
    const deep = displayToScene(look.deep), shallow = displayToScene(look.shallow), foam = displayToScene(look.foam);
    m.setParameter('aw_waterDeep', [...deep]);
    m.setParameter('aw_waterShallow', [...shallow]);
    m.setParameter('aw_waterFoam', [...foam]);
    m.setParameter('aw_waterLook', [look.foamAmount, look.scale, look.ripple, 0]);
    m.setParameter('aw_waterCentre', [0, 0, 0, 0]);
    m.setParameter('aw_waterFlow', [1, 0, look.speed, KIND_ID[kind]]);
    m.update();
    return m;
}

export interface WaterPiece {
    readonly kind: WaterKind;
    readonly material: StandardMaterial;
    readonly meshInstances: readonly MeshInstance[];
}

/**
 * The water of one place. Each mesh flows its own way: `flow` gives it its direction across the ground (x, z), or
 * for the spring, the middle it wells up from.
 */
export class Water {
    readonly pieces: WaterPiece[] = [];
    private readonly clockId;
    private readonly clock = new Float32Array(4);

    constructor(device: GraphicsDevice) {
        this.clockId = device.scope.resolve('aw_waterClock');
    }

    /** The materials, for the warm-up behind the loading cover. */
    get materials(): StandardMaterial[] {
        return this.pieces.map((p) => p.material);
    }

    /** Makes `meshInstances` this kind of water, flowing along `flow` (x, z) at the look's speed. */
    add(kind: WaterKind, meshInstances: readonly MeshInstance[], flow: (mi: MeshInstance) => { readonly x: number; readonly z: number; readonly centre?: readonly [number, number]; readonly rim?: number; readonly drop?: number }, look?: WaterLook): WaterPiece {
        const material = waterMaterial(kind, look);
        const l = look ?? WATER_LOOK[kind];
        for (const mi of meshInstances) {
            mi.material = material;
            const f = flow(mi);
            const len = Math.hypot(f.x, f.z) || 1;
            mi.setParameter('aw_waterFlow', [f.x / len, f.z / len, l.speed, KIND_ID[kind]]);
            if (f.centre || f.rim !== undefined) mi.setParameter('aw_waterCentre', [f.centre?.[0] ?? 0, f.centre?.[1] ?? 0, f.rim ?? 0, f.drop ?? 1]);
            mi.castShadow = false;
        }
        const piece = { kind, material, meshInstances: [...meshInstances] };
        this.pieces.push(piece);
        return piece;
    }

    /** Once a frame: the water's clock (game seconds). */
    update(seconds: number): void {
        this.clock[0] = seconds % 3600;
        this.clockId.setValue(this.clock);
    }
}
