// Version 11 (Fable, 10 December): the water moves along its own current.
//
// What this is: a replacement for two of the game water's shader chunks, `awWaterPS` (the ripple
// height) and `normalMapPS` (the lighting slope). It keeps the game's function names and uniforms,
// so the game's own colour, opacity and glow chunks, and version 10's `water-plus.ts`, keep working
// on top of it unchanged. The colours, opacity, gloss and sheen are not touched.
//
// What changes on screen:
//   - streams: version 10 slid one ripple pattern along ONE straight line per piece. Here the ripples
//     ride the current stored at each point of the mesh (TEXCOORD_1, metres a second east and south),
//     so they bend with the brook, speed up in the chutes, slow by the banks and part round the stones.
//   - pools: rings and boils sit at every place a fall lands (the low tier's one mesh of eight ledge
//     pools gets all eight; version 10 could give it one), and the light surface ripple drifts with
//     the pool's slow current toward its lip.
//
// How the ripples are carried (the usual flow-map way): each ripple size is drawn twice, half a
// cycle apart. Each copy is pushed along the current for one cycle, then fades out while the other
// is at full strength, and starts again as a new pattern. The two are mixed so the height keeps the
// same spread as version 10's (mean 0.5, deviation 0.138), which is what pins the colour mix and the
// foam cover: measured 0.393 against 0.394 and 4.31% against 4.27% (work/fable-v11/tmp/hdist.py).
//
// What keeps the pushed pattern from stretching into hard streaks: where the current changes sharply
// from one point to the next (a lip, a chute, a tight bend), a pattern pushed along it for half a cycle
// is pulled apart or folded over. So the version 11 game files store, in each water body's vertex
// colour alpha, how much of the current the ripples ride there (1 nearly everywhere, less where the
// current changes too fast: v11/src/carry.py works it out and proves nothing folds). The longest cycle
// is LIFE x the piece's ripple size, and carry.py uses the same LIFE numbers: change them together.
// A small pool between a still bank and a fast lip needs a shorter life to ride its current at all, so
// the side file gives the ledge pools their own (`ripple_life`: 0.92 against the pool's usual 1.8):
// PASS IT IN AS `opts.life`, or those pools are told to ride more than this code can carry without streaks.
// THE GAME FILES, THE SIDE FILE AND THIS CODE ARE ONE SET (version 10's files have something else in alpha).
//
// Cost: one evaluation a pixel (the height and its slope together, kept for the four chunks that
// ask for it), 11 noise lookups on a stream and 6 on a pool, where version 10 did 18.

import { SHADERLANGUAGE_WGSL, type GraphicsDevice, type StandardMaterial } from 'playcanvas';

export interface FlowRing {
    /** Where the rings start, world x and z (glTF frame). */
    x: number;
    z: number;
    /** How far they reach, metres. */
    reach: number;
    /** The water level they belong to (so one mesh of several pools keeps each pool's own rings). */
    y?: number;
    what?: string;
}

export interface FlowOptions {
    /** Places where a fall lands or a spring wells up: up to eight. */
    rings?: readonly FlowRing[] | undefined;
    /** Version 10's single centre, used when there is no `rings` list. */
    centre?: readonly [number, number] | undefined;
    /** 0..1: how much the ripples calm by the banks and in slow water (lesson 7.08). Default 1. */
    calm?: number | undefined;
    /** 0..1: strength of the rings drawn on a stream piece (lighting only). Default 0.6. */
    streamRings?: number | undefined;
    /** A pool's ripple life, seconds per unit of ripple size: the side file's `ripple_life`. Default 1.8. */
    life?: number | undefined;
    /** (v12) A stream's ripples in fast straight water (a flume): [their life x, drawn out along the current x, 0..1 the finest ripples left out, 0..1 softer, (v13) the share of ripple left where the piece's water begins (0 = no smooth start), the metres from its beginning (COLOR_0 red) at which the ripples are full]. Default [1, 1, 0, 0, 0, 0]. */
    streak?: readonly number[] | undefined;
    /** (v13) The bank's feather: [no water up to this many metres from the waterline, full opacity from here, the metres COLOR_0 red spans either side (0 = no feather), the least light the water is drawn with, linear, before the tone map (0 = as it comes)]: the side file's `bank_edge`. Default: none. */
    edge?: readonly number[] | undefined;
}

const MAX_RINGS = 8;

/** The ripple height and its slope, carried by the stored current. */
export const FLOW_WGSL = /* wgsl */ `
#ifndef _AW_WATER_INCLUDED_
#define _AW_WATER_INCLUDED_
fn awWHash(p: vec2f) -> f32 {
    var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
    p3 = p3 + dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
fn awWNoise(p: vec2f) -> f32 {
    let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f);
    let a = awWHash(i); let b = awWHash(i + vec2f(1.0, 0.0)); let c = awWHash(i + vec2f(0.0, 1.0)); let d = awWHash(i + vec2f(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
uniform aw_waterClock: vec4f;
uniform aw_waterFlow: vec4f;
uniform aw_waterLook: vec4f;
uniform aw_waterCentre: vec4f;
uniform aw_waterDeep: vec3f;
uniform aw_waterShallow: vec3f;
uniform aw_waterFoam: vec3f;
// x: 1 = the stored current carries the ripples; y: calm by the banks 0..1; z: how many ring sources; w: ring strength on a stream
uniform aw_waterFlowOn: vec4f;
// x, y: how long a pool's two ripple sizes live, seconds per unit of ripple size (1.8 and 1.1 unless the piece gives its own)
// z, w: (v13) a stream that starts smooth: the share of ripple left where its water begins (0 = off), and the metres from there at which the ripples are full
uniform aw_waterFlowLife: vec4f;
uniform aw_waterFlowStreak: vec4f;     // (v12) a stream: ripple life x (0 = 1), drawn out along the current x (0 = 1), the finest ripples left out 0..1, softer 0..1
// (v13) the bank's feather, from the distance to the waterline stored in COLOR_0 red: x: no water up to here, metres; y: full opacity from here;
// z: the metres red spans (0 = no feather); w: the darkest the water is drawn, in linear light before the tone map (0 = as it comes; 0.026 shows as about 11% of white)
uniform aw_waterFlowEdge: vec4f;
// x: the angle one pixel covers, radians (set once a frame for all water)
uniform aw_waterFlowView: vec4f;
// each: x, z, the water level y, the reach in metres
uniform aw_waterRings: array<vec4f, 8>;

fn awWaterCoords(p: vec3f) -> vec2f {
    let f = normalize(vec2f(uniform.aw_waterFlow.x, uniform.aw_waterFlow.y) + vec2f(1e-5, 0.0));
    if (uniform.aw_waterFlow.w > 2.5) { return vec2f(-p.y, dot(p.xz, vec2f(-f.y, f.x))); }
    return vec2f(dot(p.xz, f), dot(p.xz, vec2f(-f.y, f.x)));
}

// Value noise and its slope together (x: the value, yz: its slope), with the smoother fifth-order blend
// so the lighting shows no creases along the noise grid.
fn awWNoiseD(p: vec2f) -> vec3f {
    let i = floor(p); let f = p - i;
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    let a = awWHash(i); let b = awWHash(i + vec2f(1.0, 0.0)); let c = awWHash(i + vec2f(0.0, 1.0)); let d = awWHash(i + vec2f(1.0, 1.0));
    let k1 = b - a; let k2 = c - a; let k4 = a - b - c + d;
    return vec3f(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du.x * (k1 + k4 * u.y), du.y * (k2 + k4 * u.x));
}

var<private> awFDone: bool = false;
var<private> awFH: f32 = 0.5;
var<private> awFG: vec2f = vec2f(0.0);

// The current at this pixel, metres a second along world x and z.
fn awFlowVel() -> vec2f {
    return vec2f(vUv1.x, vUv1.y - 1.0);
}

// One of eight fixed directions, 22.5 degrees apart (a ripple stretched along a line looks the same turned half way round).
fn awFlowAxis(k: f32) -> vec2f {
    let a = k * 0.39269908;
    return vec2f(cos(a), sin(a));
}

// One look-up of streaks lying along the direction e: (value - 0.5, slope x, slope z).
fn awFlowTap(xa: vec2f, e: vec2f, inv: vec2f, o: vec2f) -> vec3f {
    let s = vec2f(-e.y, e.x);
    let n = awWNoiseD(vec2f(dot(xa, e) * inv.x, dot(xa, s) * inv.y) + o);
    return vec3f(n.x - 0.5, e * (n.y * inv.x) + s * (n.z * inv.y));
}

// One ripple size of a stream: streaks along the current, carried by it. Two copies half a cycle apart, each on the
// two fixed directions nearest the current. Returns (value - 0.5, slope x, slope z) with the spread of one noise.
fn awFlowStreaks(x: vec2f, vel: vec2f, k0: f32, k1: f32, wk: f32, inv: vec2f, ph: f32, period: f32, seed: f32) -> vec3f {
    let e0 = awFlowAxis(k0); let e1 = awFlowAxis(k1);
    let o0 = k0 * vec2f(17.31, 9.73); let o1 = k1 * vec2f(17.31, 9.73);
    var acc = vec3f(0.0); var w2 = 0.0;
    for (var j = 0; j < 2; j = j + 1) {
        let pj = ph + 0.5 * f32(j);
        let f = fract(pj); let n = floor(pj);
        let w = 1.0 - abs(2.0 * f - 1.0);
        let xa = x - vel * ((f - 0.5) * period);
        let o = fract(vec2f(n * 0.6180339 + seed, n * 0.7548777 + seed * 1.7)) * 53.0 + vec2f(f32(j) * 11.3, 0.0);
        acc = acc + awFlowTap(xa, e0, inv, o + o0) * (w * (1.0 - wk)) + awFlowTap(xa, e1, inv, o + o1) * (w * wk);
        w2 = w2 + w * w;
    }
    return acc / sqrt(max(w2 * ((1.0 - wk) * (1.0 - wk) + wk * wk), 1e-4));
}

// One ripple size with no direction of its own, carried by the current.
fn awFlowFine(x: vec2f, vel: vec2f, inv: f32, ph: f32, period: f32, seed: f32) -> vec3f {
    var acc = vec3f(0.0); var w2 = 0.0;
    for (var j = 0; j < 2; j = j + 1) {
        let pj = ph + 0.5 * f32(j);
        let f = fract(pj); let n = floor(pj);
        let w = 1.0 - abs(2.0 * f - 1.0);
        let xa = x - vel * ((f - 0.5) * period);
        let o = fract(vec2f(n * 0.6180339 + seed, n * 0.7548777 + seed * 1.7)) * 53.0 + vec2f(f32(j) * 11.3, 0.0);
        let s = awWNoiseD(xa * inv + o);
        acc = acc + vec3f(s.x - 0.5, s.yz * inv) * w;
        w2 = w2 + w * w;
    }
    return acc / sqrt(max(w2, 1e-4));
}

// Rings and boils where a fall lands or the spring wells up: (height, slope x, slope z).
fn awFlowRings(p: vec3f, t: f32) -> vec3f {
    let count = i32(uniform.aw_waterFlowOn.z + 0.5);
    var ring = vec3f(0.0); var boil = 0.0; var boilG = vec2f(0.0);
    for (var i = 0; i < count; i = i + 1) {
        let s = uniform.aw_waterRings[i];
        let own = 1.0 - smoothstep(0.2, 0.3, abs(p.y - s.z));      // only on this source's own water level
        let dv = p.xz - s.xy;
        let r = sqrt(dot(dv, dv) + 0.0064);
        if (own <= 0.0 || r > s.w * 3.0) { continue; }
        let rd = dv / r;
        let k = 1.54 / s.w;
        let env = 0.35 * own * exp(-r * k);
        let a = r * 5.5 - t * 3.4;
        ring = ring + vec3f(sin(a) * env, rd * (cos(a) * 5.5 * env - sin(a) * env * k));
        let kb = 2.05 / s.w;
        let eb = 0.6 * own * exp(-r * kb);
        boil = boil + eb; boilG = boilG - rd * (eb * kb);
    }
    if (boil > 0.002) {
        let nb = awWNoiseD(p.xz * 1.7 + vec2f(t * 0.9, -t * 0.7));
        ring = ring + vec3f((nb.x - 0.5) * boil, nb.yz * (1.7 * boil) + boilG * (nb.x - 0.5));
    }
    return ring;
}

fn awFlowEval(p: vec3f) {
    awFDone = true;
    let t = uniform.aw_waterClock.x;
    let kind = uniform.aw_waterFlow.w;
    let s = uniform.aw_waterLook.y;
    let x = p.xz;

    // how much ground one pixel covers here: across the view, and along it on the nearly flat water
    let toEye = uniform.view_position - p;
    let dist = max(length(toEye), 1e-3);
    let px = dist * max(uniform.aw_waterFlowView.x, 1e-5);
    let along = px / max(abs(toEye.y) / dist, 0.06);

    var vel = awFlowVel();
    // the part of the current the ripples ride (vertex colour alpha, from carry.py)
    var velc = vel * clamp(vVertexColor.a, 0.0, 1.0);
    if (uniform.aw_waterFlowOn.x < 0.5) { vel = vec2f(uniform.aw_waterFlow.x, uniform.aw_waterFlow.y) * uniform.aw_waterFlow.z; velc = vel; }
    let spd = length(vel);

    // each place starts its cycles at its own moment, so the water never renews everywhere at once
    // (kept gentle: a steep change of the starting moment would itself squeeze the pattern in fast water)
    let pn = awWNoise(x * 0.09 + vec2f(3.1, 7.7)) * 0.4;

    // Filter the two fast, short wavelengths on the light setting at the ford.
    // Let long crests reflect the sun. Keep fine ripples where a pixel spans less than 8 mm.
    var ford = 0.0;
    if (uniform.aw_waterFlowEdge.w > 0.0 && kind < 1.5) {
        ford = (1.0 - smoothstep(4.2, 11.0, distance(p.xz, vec2f(-41.0, -64.5)))) * smoothstep(0.008, 0.0110, along);
    }
    var h = 0.5; var g = vec2f(0.0);
    if (kind < 0.5) {
        // a stream: three ripple sizes, the two larger lying along the current
        let fallbackDir = uniform.aw_waterFlow.xy;
        let localDir = vel / max(spd, 1e-4);
        var d = select(fallbackDir, localDir, spd > 0.02);
        let ang = fract(atan2(d.y, d.x) / 3.14159265 + 1.0) * 8.0;
        let k0 = floor(ang);
        let wk0 = ang - k0;
        let wk = wk0 * wk0 * (3.0 - 2.0 * wk0);
        let k1 = k0 + 1.0 - 8.0 * step(7.5, k0 + 1.0);
        let skv = uniform.aw_waterFlowStreak;      // (v12) fast straight water: ripples that last longer and are drawn out along the current slide past and never flash
        let skLife = select(1.0, skv.x, skv.x > 0.0); let skLong = select(1.0, skv.y, skv.y > 0.0); let skFine = 1.0 - clamp(skv.z, 0.0, 1.0); let skSoft = 1.0 - clamp(skv.w, 0.0, 1.0);
        let i1 = vec2f(0.9 / skLong, 2.4) / s; let i2 = vec2f(2.3 / skLong, 4.1) / s; let i3 = 7.28 / s;
        // each size lives for a time in step with its own size (LIFE 1.43 for the largest; carry.py has the same number)
        let l1 = 1.43 * s * skLife; let l2 = 0.93 * s * skLife; let l3 = 0.57 * s * skLife;
        let o1 = awFlowStreaks(x, velc, k0, k1, wk, i1, t / l1 + pn, l1, 0.13);
        let o2 = awFlowStreaks(x, velc * 1.08, k0, k1, wk, i2, t / l2 + pn * 1.7 + 0.31, l2, 0.57);
        let o3 = awFlowFine(x, velc, i3, t / l3 + pn * 2.3 + 0.62, l3, 0.91);
        h = 0.5 + 0.948 * skSoft * (0.55 * o1.x + 0.3 * o2.x + 0.15 * skFine * o3.x);
        let f1 = 1.0 - smoothstep(0.8, 3.0, along * i1.y);
        let f2 = 1.0 - smoothstep(0.8, 3.0, along * i2.y);
        let f3 = 1.0 - smoothstep(0.25, 1.0, along * i3);
        g = 0.917 * skSoft * (0.55 * f1 * o1.yz + 0.3 * f2 * o2.yz * (1.0 - 0.23 * ford) + 0.15 * skFine * f3 * o3.yz * (1.0 - 0.33 * ford));
        if (uniform.aw_waterFlowOn.z > 0.5 && uniform.aw_waterFlowOn.w > 0.0) {
            g = g + awFlowRings(p, t).yz * uniform.aw_waterFlowOn.w;
        }
    } else if (kind < 1.5) {
        // a pool: rings and boils where the falls land, and a light ripple drifting with the slow current
        let rb = awFlowRings(p, t);
        let fl = normalize(vec2f(uniform.aw_waterFlow.x, uniform.aw_waterFlow.y) + vec2f(1e-5, 0.0));
        let drift = (fl * -0.15 + vec2f(-fl.y, fl.x) * -0.1) * s;
        let i1 = 2.0 / s; let i2 = 6.0 / s;
        // a pool's ripple life: 1.8 (and 1.1 for the small size) unless the piece gives its own (carry.py used the same number)
        let l1 = max(uniform.aw_waterFlowLife.x, 0.05) * s; let l2 = max(uniform.aw_waterFlowLife.y, 0.05) * s;
        let o1 = awFlowFine(x, velc + drift, i1, t / l1 + pn, l1, 0.23);
        let o2 = awFlowFine(x, velc + fl * (0.083 * s), i2, t / l2 + pn * 1.7 + 0.4, l2, 0.71);
        h = rb.x + 0.21 + 0.948 * (0.3 * o1.x + 0.12 * o2.x);
        let f1 = 1.0 - smoothstep(0.8, 3.0, along * i1);
        let f2 = 1.0 - smoothstep(0.25, 1.0, along * i2);
        g = rb.yz * (1.0 - smoothstep(1.5, 5.0, along)) + 0.917 * (0.3 * f1 * o1.yz + 0.12 * f2 * o2.yz * (1.0 - 0.29 * ford));
    } else {
        // still water keeps version 10's slow drift (no stored current is used)
        let q = awWaterCoords(p) / s;
        let a = awWNoiseD(q * 1.3 + vec2f(t * 0.05, t * 0.03));
        let b = awWNoiseD(q * 3.7 - vec2f(t * 0.07, 0.0));
        let fl = normalize(vec2f(uniform.aw_waterFlow.x, uniform.aw_waterFlow.y) + vec2f(1e-5, 0.0));
        let fs = vec2f(-fl.y, fl.x);
        h = a.x * 0.6 + b.x * 0.4;
        let gq = a.yz * (0.6 * 1.3 / s) + b.yz * (0.4 * 3.7 / s) * (1.0 - smoothstep(0.25, 1.0, along * 3.7 / s));
        g = fl * gq.x + fs * gq.y;
    }

    // calmer by the banks and in slow, shallow water (the lighting slope only: the colour mix is left alone)
    let calm = uniform.aw_waterFlowOn.y;
    if (calm > 0.0 && kind < 1.5) {
        let bank = smoothstep(0.0, 0.7, vVertexColor.b);
        let quick = smoothstep(0.25, 1.9, spd);
        let lively = select(0.55 + 0.45 * bank, (0.5 + 0.5 * bank) * (0.72 + 0.5 * quick), kind < 0.5);
        g = g * mix(1.0, lively, calm);
    }
    // (v13, piece 4) a stream that starts smooth where it leaves a pool (the flume's mouth: the nearest, most steeply seen water flashed a white
    // sun glint on a ripple's crest): the ripples grow from a share at the piece's beginning to full over its first metres. Slope and colour alike.
    let begin = uniform.aw_waterFlowLife.zw;
    if (begin.x > 0.0 && kind < 0.5 && uniform.aw_waterFlowEdge.z > 0.0) {
        let grown = mix(begin.x, 1.0, smoothstep(0.6 * begin.y, begin.y, (vVertexColor.r - 0.5) * uniform.aw_waterFlowEdge.z));
        g = g * grown; h = 0.5 + (h - 0.5) * grown;
    }
    g = g * (1.0 - 0.216 * ford);
    h = mix(h, 0.5, 0.19 * ford);
    // Limit tiny specular flashes just in front of the viewer.
    // Away from the eye keep the short and medium ripples.
    g *= 1.0 - 0.31 * ford * (1.0 - smoothstep(0.0026, 0.0054, px));
    // Damp short waves along the river margins where grass breaks the
    // reflection into small, fast flashes. Preserve open-water glints.
    let shore = (vVertexColor.r - 0.5) * uniform.aw_waterFlowEdge.z;
    let marginFord = ford * (1.0 - smoothstep(0.28, 1.28, shore));
    g *= 1.0 - 0.68 * marginFord;
    h = mix(h, 0.5, marginFord * 0.4);
    awFH = h;
    awFG = g;
}

// The game's two entry points, unchanged in name and meaning. The height is worked out once a pixel, at the pixel itself.
fn awWaterHeight(p: vec3f, fade: f32) -> f32 {
    if (!awFDone) { awFlowEval(vPositionW); }
    return awFH;
}
fn awWaterFoamAt(p: vec3f, h: f32) -> f32 {
    let kind = uniform.aw_waterFlow.w;
    let amount = uniform.aw_waterLook.x;
    if (kind > 2.5) {
        let drop = clamp((uniform.aw_waterCentre.z - p.y) / 18.0, 0.0, 1.0);
        return clamp(smoothstep(0.38, 0.68, h) * 1.15, 0.0, 1.0) * amount * mix(0.25, 1.0, drop);
    }
    if (kind > 0.5 && kind < 1.5) {
        // foam only near a landing: the nearest ring source on this pool's own level
        var near = 0.0;
        let count = i32(uniform.aw_waterFlowOn.z + 0.5);
        for (var i = 0; i < count; i = i + 1) {
            let s = uniform.aw_waterRings[i];
            let own = 1.0 - smoothstep(0.2, 0.3, abs(p.y - s.z));
            near = max(near, own * exp(-length(p.xz - s.xy) * (1.71 / s.w)));
        }
        return smoothstep(0.55, 0.85, h) * amount * near;
    }
    var foam = smoothstep(0.62, 0.9, h) * amount;
    if (uniform.aw_waterFlowEdge.w > 0.048) {
        // Catch only higher ripples of the stored tail current. Keep
        // the grass margin calm on both tiers.
        let openWater = smoothstep(0.32, 0.85, (vVertexColor.r - 0.5) * uniform.aw_waterFlowEdge.z);
        foam += openWater * 0.092 * smoothstep(0.60, 0.82, h);
    }
    return foam;
}
#endif
`;

/** The lighting slope: taken straight from the height's own slope (no neighbouring look-ups). */
export const FLOW_NORMAL_WGSL = /* wgsl */ `
#include "awWaterPS"
fn getNormal() {
    let n0 = dVertexNormalW;
    let h = awWaterHeight(vPositionW, 1.0);
    let g = vec3f(awFG.x, 0.0, awFG.y) * uniform.aw_waterLook.z;
    let gt = g - n0 * dot(g, n0);
    dNormalW = normalize(n0 - gt);
}
`;

/**
 * (v13) The bank's feather and the dark floor, in place of the engine's `outputAlphaPS` (which runs last, on the finished colour).
 * Versions 10 to 12 cut a sheet hard where the ground rises through it; here the sheet's opacity (its highlights with it) fades in
 * over the first 20 cm from the waterline, whose distance the bake stores in COLOR_0 red (v13/src/bank_edge.py). The floor lifts
 * the darkest water toward a least light in the water's own deep hue (the low tier's near-black water); tones over twice the
 * floor are untouched and the order of tones is kept. The colour here is linear light: the game's CameraFrame tone map and the
 * screen's curve come after, so a floor of 0.026 shows as about 11% of white.
 */
export const FLOW_EDGE_WGSL = /* wgsl */ `
#if LIT_BLEND_TYPE == NORMAL || LIT_BLEND_TYPE == ADDITIVEALPHA || defined(LIT_ALPHA_TO_COVERAGE)
	{
		let awEdge = uniform.aw_waterFlowEdge;
		let awFade = select(1.0, smoothstep(awEdge.x, awEdge.y, (vVertexColor.r - 0.5) * awEdge.z), awEdge.z > 0.0);
		let awGrey = vec3f(0.2126, 0.7152, 0.0722);
		let awUp = 1.0 - clamp(dot(output.color.rgb, awGrey) / max(2.0 * awEdge.w, 0.0001), 0.0, 1.0);
		let awHue = uniform.aw_waterDeep / max(dot(uniform.aw_waterDeep, awGrey), 0.02);
		output.color = vec4f(output.color.rgb + awHue * (awEdge.w * awUp * awUp), litArgs_opacity * awFade);
        // The tail bends into a narrowing trough. Suppress sharp
        // specular bands in the last 28 cm before the grass.
        if (awEdge.w > 0.048) {
            let edgeZone = 1.0 - smoothstep(0.13, 0.41, (vVertexColor.r - 0.5) * awEdge.z);
            let exitZone = 1.0 - smoothstep(2.8, 4.7, length(vPositionW.xz - vec2f(-78.7, -46.7)));
            let reflected = dot(output.color.rgb, awGrey);
            let edgeSoft = edgeZone * exitZone;
            output.color = vec4f(output.color.rgb * (1.0 - edgeSoft * 0.61 * smoothstep(0.08, 0.39, reflected)),
                output.color.a * (1.0 - 0.53 * edgeSoft));
        }
        // Keep sun glints in the open part of the low ford. Use the
        // existing bright crests and keep their location and timing.
        if (awEdge.w > 0.0 && uniform.aw_waterFlow.w < 1.5) {
            let mid = 1.0 - smoothstep(4.2, 10.0, distance(vPositionW.xz, vec2f(-41.0, -64.5)));
            let bank = smoothstep(0.27, 1.30, (vVertexColor.r - 0.5) * awEdge.z);
            let sheen = smoothstep(0.49, 0.70, dot(output.color.rgb, awGrey));
            output.color = vec4f(output.color.rgb * (1.0 + 0.88 * mid * bank * sheen), output.color.a);
        }
        // Grazing views foreshorten the wet bank to less than a pixel.
        // Only the cascade pools have this short ripple period.
        if (abs(uniform.aw_waterFlowLife.x - 0.92) < 0.001) {
            let levelView = abs(normalize(uniform.view_position - vPositionW).y);
            let lipDist = (vVertexColor.r - 0.5) * awEdge.z;
            let trim = select(0.0, 0.18, awEdge.w > 0.0);
            let narrow = (1.0 - smoothstep(0.08, 0.32, levelView)) * (1.0 - smoothstep(0.2 + trim, 0.78 + trim, lipDist));
            output.color.a *= 1.0 - select(0.98, 0.8, awEdge.w > 0.0) * narrow;
            // From below, a flat pool would be visible as a horizontal
            // strip through the falling lanes. Ease that underside away.
            let sightY = normalize(uniform.view_position - vPositionW).y;
            output.color.a *= smoothstep(-0.046, 0.024, sightY);
            if (vPositionW.y > 4.05 && vPositionW.y < 9.15) {
                // The sheet falls onto a broken patch of churn. A thinner
                // moving film on the pool softens the holes between lobes.
                if (abs(vPositionW.y - 8.42) < 0.12) {
                    let base = vPositionW.xz - vec2f(-61.20, -73.97);
                    let span = dot(base, vec2f(0.663, -0.749));
                    let fromFall = dot(base, vec2f(0.749, 0.663));
                    let spray = awWNoise(vec2f(3.5 * span, 3.2 * fromFall - uniform.aw_waterClock.x * 1.8));
                    let line = smoothstep(-0.71, -0.31, fromFall)
                             * (1.0 - smoothstep(-0.06, 0.32, fromFall + (spray - 0.5) * 0.17));
                    let edges = smoothstep(-1.52, -0.96, span) * (1.0 - smoothstep(0.52, 1.02, span));
                    // Let the pool retain its own colour beyond the landing.
                    // Low has no long trailing patch. Put a narrow collar at
                    // its measured contact with the water. Leave the outer
                    // pool and the wake around the rock clear.
                    let contact = abs(fromFall + 0.184 + 0.113 * span + 0.107 * (spray - 0.5));
                    let collar = 1.0 - smoothstep(0.045, 0.306, contact);
                    // Keep a narrow moving underlayer along the impact
                    // instead of bleaching the whole downstream pool.
                    let pulse = smoothstep(0.16, 0.85, spray);
                    let amount = select(0.202 + 0.171 * pulse, 0.154 + 0.375 * smoothstep(0.245, 0.755, spray), awEdge.w > 0.0);
                    let local = smoothstep(-1.44, -0.86, span) * (1.0 - smoothstep(0.87, 1.29, span));
                    let veil = edges * line * (0.094 + 0.063 * spray) + amount * local * collar * select(1.0 - smoothstep(-0.105, 0.145, fromFall), 1.0, awEdge.w > 0.0);
                    output.color = vec4f(mix(output.color.rgb, uniform.aw_waterFoam, veil),
                                         max(output.color.a, 1.4 * veil));
                }
                // The lowermost shelf turns away under the waterfall.
                // Fade the visible approach at shallow angles from the valley.
                if (vPositionW.y < 4.35) {
                    let lowerView = smoothstep(0.37, 0.68, sightY);
                    let rim = smoothstep(0.32, 0.91, lipDist);
                    output.color.a *= mix(0.009 + 0.095 * rim, 1.0, lowerView);
                }
                // Narrow the projected pool against the ridge line.
                let shallow = 1.0 - smoothstep(0.19, 0.46, sightY);
                output.color.a *= mix(1.0, smoothstep(0.08, 0.37, sightY)
                                    * smoothstep(0.15, 0.54, lipDist), shallow);
            }
        }
	}
#elif LIT_BLEND_TYPE == PREMULTIPLIED
	output.color = vec4f(output.color.rgb * litArgs_opacity, litArgs_opacity);
#else
	output.color = vec4f(output.color.rgb, 1.0);
#endif
`;

/**
 * Turn a game water material (stream, pool or still) into moving water that follows the stored current.
 * Call after `Water.add()` (each call there makes its own material), and after `applyPlus` if that is used.
 * `level` is the piece's own water height (metres, glTF y): a ring with no `y` of its own uses it.
 */
export function applyFlow(material: StandardMaterial, kind: 'stream' | 'pool' | 'still', opts: FlowOptions = {}, level = 0): void {
    // `forceUv1` is a real StandardMaterial switch in PlayCanvas 2.24 (standard-material.js defines it and rebuilds the shader when it
    // changes), but the engine's type file lists it only on the options object: hence the cast.
    (material as StandardMaterial & { forceUv1: boolean }).forceUv1 = true;     // the stored current reaches the shader as vUv1
    material.diffuseVertexColor = true;     // the bank distance (blue) and how much of the current the ripples ride (alpha) reach it as vVertexColor; the game's own colour chunk ignores them
    const chunks = material.getShaderChunks(SHADERLANGUAGE_WGSL);
    chunks.set('awWaterPS', FLOW_WGSL);
    chunks.set('normalMapPS', FLOW_NORMAL_WGSL);
    chunks.set('outputAlphaPS', FLOW_EDGE_WGSL);
    material.shaderChunksVersion = '2.24';
    material.setParameter('aw_waterFlowEdge', [opts.edge?.[0] ?? 0, opts.edge?.[1] ?? 0, 2 * (opts.edge?.[2] ?? 0), opts.edge?.[3] ?? 0]);
    const list: FlowRing[] = opts.rings?.length ? [...opts.rings] : (kind === 'pool' && opts.centre ? [{ x: opts.centre[0], z: opts.centre[1], reach: 3.42 }] : []);
    const rings = new Float32Array(MAX_RINGS * 4);
    const count = Math.min(list.length, MAX_RINGS);
    for (let i = 0; i < count; i++) {
        const r = list[i]!;
        rings.set([r.x, r.z, r.y ?? level, Math.max(r.reach, 0.2)], i * 4);
    }
    material.setParameter('aw_waterRings[0]', rings);
    const life = opts.life ?? 1.8;
    material.setParameter('aw_waterFlowLife', [life, life * (1.1 / 1.8), opts.streak?.[4] ?? 0, opts.streak?.[5] ?? 0]);
    material.setParameter('aw_waterFlowStreak', [opts.streak?.[0] ?? 1, opts.streak?.[1] ?? 1, opts.streak?.[2] ?? 0, opts.streak?.[3] ?? 0]);
    material.setParameter('aw_waterFlowOn', [kind === 'still' ? 0 : 1, opts.calm ?? 1, count, kind === 'stream' ? (opts.streamRings ?? 0.6) : 1]);
    material.update();
}

const viewValue = new Float32Array(4);

/** Once a frame, before the water is drawn: tell the water how much one pixel covers. */
export function flowFrame(device: GraphicsDevice, fovDegrees: number): void {
    viewValue[0] = (2 * Math.tan((fovDegrees * Math.PI) / 360)) / Math.max(device.height, 1);
    device.scope.resolve('aw_waterFlowView').setValue(viewValue);
}
