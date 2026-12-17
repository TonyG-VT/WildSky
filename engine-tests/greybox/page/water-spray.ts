// water-spray.ts (v13, piece 5): the spray thrown up where falling water lands.
//
// The side file's spray_drops lists every landing line (where a strand of a fall meets the water below: its two ends, the
// way out from the fall, how high it throws). From each line this file throws drops, and moves them itself:
//   - each drop flies under gravity (spray_drops.g, 0.55 of real) and air drag (spray_drops.drag a second), from the game
//     clock alone: where a drop is comes from a formula of the seconds, not from adding up steps, so the same second always
//     gives the same drops and nothing jumps when a clock starts, stops or starts again (no fluid simulation, no bake);
//   - a drop leaves its line at root(2 x g x rise) m/s at most, leaning 8 to 45 degrees from straight up and out from the
//     fall, climbs, slows, and sinks back to the water, where it fades; then it is thrown again from a new place on its line;
//   - two sizes: tufts (bursts of beads, thrown low) and drops (a third of the size, thrown higher);
//   - each is one card turned to the camera. (Stage 03c's note 1) It is drawn out only by the part of its flight that goes
//     up or down the screen (at most 1 + spray_drops.stretch times as long as wide; round at the top of its flight), with
//     its long axis along its flight but never leaning further from straight up than spray_drops.lean; its shader (after
//     Riverheart's splash, src/render/effects.ts) breaks it into beads as long as wide on the card,
//     with outlines that never reach the card's edge, fewer and narrower as it ages, the fine detail fading
//     out where a drop is only a few pixels wide; no opacity outside the strands, a strand's middle at spray_drops.alpha
//     (22 to 35%), its rim 0.6 of that; white along each strand's crest (sun x (0.12 + 0.8 x lit^2) + sky x 0.6), the
//     sky's blue-grey toward its rim; (stage 03b's note 1) outlines that blend over about four pixels, and sunlit white at
//     spray_drops.glint opacity along a strand's thickest middle.
// All the drops are one mesh and one draw; it writes no depth.
import { BLEND_NORMAL, CULLFACE_NONE, Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, SHADERLANGUAGE_WGSL, StandardMaterial, type GraphicsDevice, type Vec3 } from 'playcanvas';

export interface SprayLine {
    a: number[]; b: number[]; out: number[]; h: number; rise: number; fall?: string; spread?: number;
    // (job water v13b, piece 5: "a ring where water meets stone") a line along a stone's waterline has its own number of drops
    // (n: they are not taken from the falls' share), its own share of tufts, and rests between throws (pause: a throw's loop, times this)
    n?: number; tufts?: number; pause?: number; ring?: boolean;
    // (job water v13b, stage 01's notes 2 and 4) burst: its drops leave `burst` at a time from one spot; bead: a single drop's size,
    // times this; more: its share of the drops, times this
    burst?: number; bead?: number; more?: number;
    // (stage 01b's note 3: the mill's spray stayed behind its trough's wall) lift: a tuft's launch speed, times this (tufts are thrown
    // low: 0.55 to 0.85 of the line's speed; at 1.3 they rise as high as its single drops)
    // tone: its tufts' opacity, times this (the file's `tuft` if not given)
    lift?: number; tone?: number; tuftSize?: number; holdBead?: boolean; froth?: boolean;
    // (job water v13b, stage 01b's notes 2 and 3) off: a drop leaves this far off the line, metres (from, to); lean: the widest its
    // drops lean from straight up, degrees (the file's if not given); long: the most its single drops are drawn out along their
    // flight (the file's solo[0] if not given); dim: its single drops' opacity, times this (the file's `drop` if not given); bias:
    // where on the line its drops leave: 1 evenly, more than 1 crowded toward its a end, less than 1 toward its b end. A line with
    // more drops than one burst (n over burst) throws its bursts in turn, evenly through one loop: with two, one is always in the air
    off?: number[]; lean?: number; long?: number; dim?: number; bias?: number;
    // (job water v13b, stage 03zg) first: the number its first drop carries. Every throw's moment, place, lean and speed are drawn by
    // its drop's number, and the drops are numbered through the whole list: the same line in two lists of different length throws at
    // other moments. With the other list's number (and as many drops, by `more`) it throws the same drops at the same moments. The
    // lines after it count on from there. No line gives one: every drop's number is its place in the list, as before
    first?: number;
}
export interface SprayDrops {
    g: number;                  // gravity on a drop, m/s2
    drag: number;               // air drag, a second
    count: number;              // how many drops, shared out over the lines by length x height
    alpha: [number, number];    // a drop's opacity at its thickest: from, to
    stretch: number;            // how much longer than wide a fast drop is drawn, at most (added to 1)
    far: [number, number];      // metres from the eye between which the drops fade out
    lines: SprayLine[];
    sun?: number; sky?: number; // the sun's and the sky's share of a drop's light
    gain?: number;              // all the drops' opacity, times this
    size?: number;              // all the drops' size, times this
    tufts?: number;             // the share of the drops that are tufts (0.3 if not given)
    lean?: number;              // (stage 03b's note 1) the widest a drop leans from straight up, degrees (45 if not given); a tuft leans two thirds of that
    glint?: number;             // (stage 03b's note 1) the opacity of the sunlit white along a strand's thickest middle (0 = none, as it was)
    white?: number;             // (stage 03c's note 1) the whitest a drop is drawn: its colour is held at or under this (1 if not given)
    // (job water v13b: stage 03e's note 1, stage 08's note 4, stage 08c's note 3: single drops stayed round) a drop is drawn
    // solo[0] times as long as wide at most (a tuft solo[3] times), reached as the up-or-down part of its flight on the screen goes
    // from solo[1] to solo[2] of its launch speed: long while it climbs and while it falls back, round where it turns over. Not
    // given: as before (1 + stretch at most, by metres a second)
    solo?: number[];
    crest?: number;             // (job water v13b, stage 03e's note 1) on a drop small on the screen, how full the sunlit white middle is, 0 to 1: it starts up to 0.2 earlier and no longer needs the bead's sunward side (0 if not given: as it was)
    ramp?: number;              // (job water v13b) how a drop's outline blends: 0 an S-shaped ramp (if not given: as it was), 1 a straight one over the same width, a third gentler at its steepest
    core?: number;              // (the same notes: "crisper eye-height streak cores") a drop wide on the screen blends its outline over this share of the usual width (1 if not given)
    // (job water v13b, stage 01's note 1: "spray crosses the stones") every stone near a landing as a rounded block: x, y, z of its
    // middle at the water's level, its long way (x, z), half its length, half its width, its height over the water. No drop is
    // drawn across one: a drop fades out where the line from the eye through it goes on into a stone
    stones?: number[][];
    feather?: number;           // (stage 01's note 3) the outline's blend, times this (1 if not given)
    thin?: number;              // (stage 01's note 3) how much higher up a tuft's thickness its white middle starts: thin crests on a see-through body (0 if not given)
    breakup?: number;           // (stage 01's note 3) how far a single drop breaks into beads along its flight as it falls, 0 to 1 (0 if not given)
    // (job water v13b, stage 01b's note 1) drop: a single drop's opacity, times this (1 if not given); part: the share of its flight at
    // which a single drop starts to break into beads (0.4 if not given; whole a quarter of the flight later); under: a tuft's
    // see-through body under its strands, its opacity at the tuft's middle (none if not given); lump: how far a tuft too small on the
    // screen to hold strands is broken into lumps, 0 to 1 (0 if not given: one round bead); fill: the share of `crest` a tuft takes (1);
    // tuft: a tuft's opacity, times this (1 if not given)
    drop?: number; part?: number; under?: number; lump?: number; fill?: number; tuft?: number;
}

const SPRAY_WGSL = /* wgsl */ `
#ifndef _AW_SPRAY_INCLUDED_
#define _AW_SPRAY_INCLUDED_
uniform aw_spraySun: vec4f;      // the way to the sun in the camera's frame (right, up, back); w all the drops' opacity, times this
uniform aw_sprayLight: vec4f;    // the sun's light on the spray; w a drop's opacity at its thickest, from
uniform aw_spraySky: vec4f;      // the sky's light on the spray; w a drop's opacity at its thickest, to
uniform aw_sprayGlint: vec4f;    // x the opacity of the sunlit white along a strand's thickest middle (0 = none); y the whitest a drop is drawn; z on a drop wide on the screen, the white middle's edge blends over this share of the usual width; w on a small drop how full the white middle is (0 as it was, 1 the whole middle whichever way it faces)
uniform aw_sprayRamp: f32;      // the outline's blend: 0 an S-shaped ramp, 1 a straight one (at its steepest a third gentler)
uniform aw_sprayMore: vec4f;    // x the outline's blend, times this; y how much higher up a tuft's thickness its white middle starts; z how far a falling single drop breaks into beads (0 to 1)
uniform aw_sprayTuft: vec4f;    // (stage 01b's note 1) x a tuft's see-through body under its strands: its opacity at the tuft's middle (0 = none); y how far a tuft too small on the screen for strands is broken into lumps (0 = one round bead); z the share of the small drop's white fill (aw_sprayGlint.w) a tuft takes; w the share of its flight at which a single drop starts to break into beads
fn awSHash(p: vec2f) -> f32 {
    var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
    p3 = p3 + dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
fn awSNoise(p: vec2f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    return mix(mix(awSHash(i), awSHash(i + vec2f(1.0, 0.0)), u.x), mix(awSHash(i + vec2f(0.0, 1.0)), awSHash(i + vec2f(1.0, 1.0)), u.x), u.y);
}
var<private> awSDone: bool = false;
var<private> awSOut: vec4f = vec4f(0.0);
// a drop at this pixel: its colour and how much of the pixel it covers. vUv1: the place on the drop's card, x along its
// flight (1 the head, -1 the tail), y across. vVertexColor: r how strong the drop is now (it fades in as it leaves, out as
// it sinks back, and with distance), g its age (0 thrown .. 1 gone), b its own number, a the way it flies on the screen
// (a card never points down the screen, so the upper half of that byte is free: 128 added marks a tuft)
fn awSpray() -> vec4f {
    // UV1 spans a two-unit square. Additional ranges encode stone beads and
    // mill froth in the same draw, retaining all eight bits of the noise seed.
    let band = floor((vUv1.x + 2.0) * 0.25);
    let q = vUv1 - vec2f(band * 4.0, 0.0);
    let ringBead = band == 1.0;
    let froth = band == 2.0;
    let px = length(vec2f(dpdx(q.y), dpdy(q.y)));      // taken before any branch (WGSL allows a screen slope only there)
    let cover = vVertexColor.r * select(1.0, 1.5, froth);
    let age = vVertexColor.g;
    let sd = vVertexColor.b * 43.0;
    let a8 = floor(vVertexColor.a * 255.0 + 0.5);
    let tuft = step(127.5, a8);
    let ang = (a8 - 128.0 * tuft) * (6.2831853 / 256.0);
    let axis = vec2f(cos(ang), sin(ang));
    // the fine noise only where the drop is wide enough on the screen for a fine bead to be five pixels or more ((stage 03c's
    // note 1) finer beads than that, and the fine turn of the light on them, stepped 30 to 40 points from one pixel to the next)
    // (stage 03d's note 1: round snowballs) the fine beads are back on drops of eye-height size: with a see-through body (opacity
    // 0.3 to 0.45, it was nearly solid) a fine bead steps less than 15 points from one pixel to the next
    let detail = smoothstep(10.0, 32.0, 1.0 / max(px, 0.0001));
    // (stage 03c's note 1: long flat sticks) the card itself carries all of a drop's length now (at most 1 + stretch times its
    // width, and round at the top of its flight), so the beads are as long as wide on the card. The narrow end trails: below
    // while the drop rises, above once it falls (its age tells which; no taper while it turns over)
    let way = 1.0 - 2.0 * smoothstep(0.35, 0.6, age);
    let taper = mix(0.6, 1.0, smoothstep(-1.0, 0.5, q.x * way));
    let yy = q.y / taper + 0.06 * sin(q.x * 4.7 + sd * 2.3);      // the beads waver a little along the flight
    let s1 = awSNoise(vec2f(q.x * 4.6 + sd, yy * 4.0 + sd * 0.61));
    let s2 = awSNoise(vec2f(q.x * 9.4 - sd * 0.37, yy * 8.2 + sd * 1.7));
    let strand = mix(s1, s1 * 0.55 + s2 * 0.45, detail);      // beads, and finer ones where the drop is wide enough on the screen
    // how thick the water is here: a round body, densest at its middle and nothing by the card's own edge (no straight edge can
    // show), times the strands, which cut right through it (nothing where a strand is weak)
    let body = (1.0 - smoothstep(0.1, 0.9, length(vec2f(q.x, yy)))) * (1.0 - smoothstep(0.7, 0.98, max(abs(q.x), abs(q.y))));
    // (stage 03b's note 1) a strand narrower than about four pixels cannot have a soft edge: on a drop too small on the screen to
    // hold strands that wide, the strands fade out and the drop is one soft bead
    let wide = smoothstep(14.0, 32.0, 1.0 / max(px, 0.0001));      // (stage 03d's note 1) strands on drops from 14 px wide (from 28, every drop at eye height was one round bead)
    // (job water v13b, stage 01's note 3: single drops were smooth grains) a single drop breaks into two or three beads along
    // its flight as it falls: its thickness dips between them, and the dips open as the cut rises with its age
    let beads = 0.5 - 0.5 * cos(6.2831853 * (q.x * (1.0 + 0.4 * fract(sd * 0.173)) + fract(sd * 0.619)));
    // (stage 01b's note 1: "start bead-splitting near 40% flight") from aw_sprayTuft.w of its flight, whole a quarter of the flight
    // later (from 0.4, whole by 0.65, it showed mostly while the drop faded: still a solid grain; from 0.27 it is half parted at 0.4)
    let splitAt = select(uniform.aw_sprayTuft.w, 0.7, ringBead);
    let parted = uniform.aw_sprayMore.z * (1.0 - tuft) * smoothstep(splitAt, splitAt + 0.25, age);
    // (stage 01b's note 1: round cotton puffs far off on the low tier) a tuft too small on the screen to hold strands is no longer
    // one round bead where aw_sprayTuft.y asks: a coarse noise (two or three lumps across the card, each wide enough for a soft
    // edge) takes bites out of it
    let coarse = awSNoise(vec2f(q.x * 2.1 + sd * 1.3, yy * 2.1 - sd * 0.47));
    let small = mix(0.75, 0.2 + 1.1 * coarse, select(uniform.aw_sprayTuft.y, 0.84, froth) * tuft);
    let thick = body * 1.3 * mix(small, smoothstep(0.3, 0.7, strand), wide) * (1.0 - parted * (1.0 - beads));
    let fw = fwidth(thick);      // how much the thickness changes from one pixel to the next (also before any branch)
    if (awSDone) { return awSOut; }
    awSDone = true;
    // (stage 03's note 1: soft cards washed a milky fog over the pool) crisp, broken water instead of a soft body: there is
    // water only where it is thicker than a line that rises as the drop ages (the weaker strands go first, the rest narrow:
    // it breaks up as it falls). No opacity at all outside it: no halo to pile up.
    // (stage 03b's note 1: the strands cut in one pixel, like shreds of paper) its outline blends over about four pixels,
    // measured on the screen from the thickness's own change a pixel; never over less than a strand's usual change in four pixels
    // (a thin sliver along a ridge stays soft), and never wider than the cut itself (still nothing at all where there is no
    // water: no card outline). A drop only a few pixels wide becomes a soft dot.
    let cutAt = mix(0.3, 0.62, age);
    let e = clamp(max(2.0 * fw, 5.0 * px) * uniform.aw_sprayMore.x, 0.02, cutAt);      // (stage 01's note 3) the low tier's blends twice as wide (dark holes cut into its tufts)
    // (job water v13b) a straight ramp where asked (aw_sprayRamp 1): with the fuller white middle the low tier's beads stepped
    // over 15 points a pixel on 1.17% of their pixel pairs (0.97% before); straight, 0.85% or so, the outline as wide as it was
    let inside = mix(smoothstep(cutAt - e, cutAt + e, thick), clamp((thick - cutAt + e) / (2.0 * e), 0.0, 1.0), uniform.aw_sprayRamp);
    let crest = smoothstep(cutAt, cutAt + 0.4, thick);      // 0 at a strand's rim, 1 along its middle
    let peak = mix(uniform.aw_sprayLight.w, uniform.aw_spraySky.w, fract(vVertexColor.b * 7.31));
    let body2 = inside * mix(0.6, 1.0, crest) * peak;      // a strand's rim 0.6 of its middle
    // lit as a round strand: its normal turns across the flight
    let ny = clamp(yy * 0.8 + (s2 - 0.5) * 0.5 * detail, -0.95, 0.95);      // the fine turn only where the drop is wide enough to show it (it flickered from pixel to pixel on a small one)
    let sn = normalize(vec3f(vec2f(-axis.y, axis.x) * ny + axis * ((s1 - 0.5) * 0.4), sqrt(1.0 - ny * ny)));
    let lit = 0.35 + 0.65 * clamp((dot(sn, uniform.aw_spraySun.xyz) + 0.4) / 1.4, 0.0, 1.0);      // drops pass light on: even the side away from the sun is a third lit
    let sky = uniform.aw_spraySky.rgb;
    let white = uniform.aw_sprayLight.rgb * (0.12 + 0.8 * lit * lit) + sky * 0.6;
    let thin = sky * vec3f(0.8, 0.95, 1.06) + uniform.aw_sprayLight.rgb * (0.15 * lit);      // thin water: more of the sky's colour
    // (stage 03b's note 1: flat grey plateaus) sunlit white along the thickest middle of a strand where it faces the sun, blended
    // in over about five pixels; a drop only a few pixels wide is a white bead nearly all through
    // (job water v13b, stage 03e's note 1: crests over the low tier's dark pool 71%, asked 75 or more) on a drop too small on the
    // screen for fine beads, aw_sprayGlint.w (0 to 1) fills the white middle: it starts up to 0.2 earlier and shows whichever way
    // the bead faces (it was white only on its sunward side, about half strength from the film's camera); a wide drop is as before
    let fill = uniform.aw_sprayGlint.w * smoothstep(3.0, 7.0, 1.0 / max(px, 0.0001)) * (1.0 - detail) * mix(1.0, uniform.aw_sprayTuft.z, tuft);      // not on a bead under about six pixels wide: a white middle that small steps 20 points or more a pixel over dark water
    // (stage 01's note 3: the low tier's tufts were white blobs) on a tuft the white starts aw_sprayMore.y higher up its thickness: thin crests
    let gAt = cutAt + mix(0.34 - 0.2 * fill, 0.42, detail) + uniform.aw_sprayMore.y * tuft;      // (stage 03d's note 1) a thin crest on a small drop too (from 0.1 the white filled the bead: an opaque marble)
    // (job water v13b, stage 03e's note 1: "crisper eye-height streak cores") on a drop wide enough on the screen to hold strands, the
    // white middle's edge blends over a narrower band (aw_sprayGlint.z of the usual: about five pixels for seven)
    let eg = clamp(max(3.0 * fw, 7.0 * px) * mix(1.0, uniform.aw_sprayGlint.z, wide), 0.03, gAt);
    // a straight ramp: at its steepest a third gentler than an S-shaped one of the same width
    let glint = clamp((thick - gAt + eg) / (2.0 * eg), 0.0, 1.0) * mix(smoothstep(0.3, 0.95, lit), 1.0, fill) * uniform.aw_sprayGlint.x;
    // (stage 01b's note 1: the low tier's tufts were white rims round dark holes) a see-through body under a tuft's strands, in the
    // thin water's colour: a haze with no outline at all, fullest at the tuft's middle and thinning steadily to nothing by half
    // the card's width, uneven inside (the coarse noise), and gone as the tuft thins out with age. (Tried and dropped: a body
    // with an outline of its own, however soft, read as an egg-shaped bubble; a skirt round each strand filled the card to a
    // hard-edged disc with pinholes)
    let haze = min(body * body * (0.5 + coarse), 1.0);
    let under = uniform.aw_sprayTuft.x * tuft * haze * (1.0 - smoothstep(0.5, 0.9, age));
    let alpha = clamp(max(mix(body2, 1.0, glint), under) * cover * uniform.aw_spraySun.w, 0.0, 1.0);
    let sunlit = uniform.aw_sprayLight.rgb + sky * 0.25;
    // (stage 03c's note 1) held at or under the whitest white asked: less white, the same hue
    awSOut = vec4f(min(mix(mix(thin, white, 0.2 + 0.8 * crest), sunlit, glint), vec3f(uniform.aw_sprayGlint.y)), alpha);      // white along each strand's crest, blue-grey shade toward its rim
    // The mill's tufts are torn into soft uprights, so they read as mist and never as smooth white lobes.
    if (froth && tuft > 0.5) {
        let torn = awSNoise(vec2f(q.x * 1.6 + sd, q.y * 3.4 - sd * 0.7));
        awSOut = vec4f(awSOut.rgb, awSOut.a * (0.16 + 0.80 * smoothstep(0.30, 0.72, torn)));
    }
    // Each impact strand now has a separate launch and trajectory.
    // Taper across its own strip and let the widths follow launch time.
    if (band > 2.5) {
        let pulse = vVertexColor.b;
        let breadth = (0.53 + 0.43*pulse) * (1.0-0.33*smoothstep(0.32,0.74,age));
        let centre = 0.084*sin(19.0*age + 4.1*pulse);
        let waterJet = 1.0-smoothstep(0.04,breadth,abs(q.y-centre));
        awSOut = vec4f(vec3f(0.94,0.99,1.0)*(1.38+0.16*pulse),cover*waterJet*(0.59+0.21*pulse));
    }
    return awSOut;
}
#endif
`;
const SPRAY_DIFFUSE_WGSL = /* wgsl */ `
#include "awSprayPS"
fn getAlbedo() {
    dAlbedo = vec3f(0.0);
}
`;
const SPRAY_OPACITY_WGSL = /* wgsl */ `
#include "awSprayPS"
fn getOpacity() {
    dAlpha = awSpray().a;
}
`;
const SPRAY_EMISSION_WGSL = /* wgsl */ `
#include "awSprayPS"
fn getEmission() {
    dEmission = awSpray().rgb;
}
`;

const RAD = Math.PI / 180;
const sstep = (a: number, b: number, x: number): number => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
// a number 0..1 from a drop's number, its throw's number and which of its numbers this is: the same everywhere, every time
const hash = (i: number, n: number, k: number): number => {
    let x = (Math.imul(i + 1, 0x9E3779B1) ^ Math.imul(n + 0x7F4A7C15, 0x85EBCA6B) ^ Math.imul(k + 1, 0xC2B2AE35)) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 0x7FEB352D); x ^= x >>> 15; x = Math.imul(x, 0x846CA68B); x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
};

interface Line { fork?: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number; ox: number; oz: number; dx: number; dz: number; u: number; size: number; spread: number; tufts: number; pause: number; ring: boolean; bead: number; burst: number; lift: number; tone: number; tuftSize: number; band: number; len: number; stones: number[][]; off0: number; off1: number; lean: number; long: number; dim: number; bias: number }
interface Drop { line: Line; li: number; no: number; gi: number; tuft: boolean; period: number; phase: number; cycle: number; x0: number; y0: number; z0: number; vx: number; vy: number; vz: number; v0: number; life: number; seed: number }

/** Makes the spray's drops and returns what to call each frame: the game's seconds, the camera, the way to the sun (the sun
 *  entity's up) and, if the day's light changes, the sun's tint (1, 1, 1 at midday).
 *  opts.keep leaves lines out (the wheel's, where there is no mill); opts.bucket is the draw order (after the water). */
export interface SprayFrame {
    (seconds: number, cam: Entity, toSun: Vec3, tint?: number[]): void;
    peek: () => number[][];
    lines: () => Array<{ fall: string; ring: boolean; a: number[]; b: number[]; out: number[]; rise: number }>;
}
export function bindSpray(device: GraphicsDevice, root: Entity, data: SprayDrops, opts: { gain?: number; bucket?: number; keep?: (line: SprayLine) => boolean; solo?: number; stones?: boolean } = {}): SprayFrame {
    const g = data.g, k = data.drag, widest = data.lean ?? 45;
    const tuftTone = data.tuft ?? 1;      // (stage 01b's note 1) a tuft's opacity, times this
    const solo = opts.solo === 0 ? undefined : opts.solo && data.solo ? [opts.solo, data.solo[1]!, data.solo[2]!, Math.min(opts.solo, data.solo[3] ?? opts.solo)] : data.solo;      // opts.solo: 0 = single drops as they were, N = drawn out N times at most      // (stage 03b's note 1) thrown less far out where the side file says so
    const tilt = Math.tan(widest * RAD);      // (stage 03c's note 1) and no card is drawn leaning further than that
    const src = data.lines.filter((l) => (opts.keep ? opts.keep(l) : true));
    const lines: Line[] = src.map((l) => {
        const dx = l.b[0]! - l.a[0]!, dz = l.b[2]! - l.a[2]!, len = Math.hypot(dx, dz) || 1, ol = Math.hypot(l.out[0]!, l.out[1]!) || 1;
        return { ax: l.a[0]!, ay: l.a[1]!, az: l.a[2]!, bx: l.b[0]!, by: l.b[1]!, bz: l.b[2]!, ox: l.out[0]! / ol, oz: l.out[1]! / ol, dx: dx / len, dz: dz / len,
            u: Math.sqrt(2 * g * l.rise), size: Math.min(Math.max(0.42 * l.rise + 0.03, 0.08), 0.4) * (data.size ?? 1), spread: l.spread ?? 1, tufts: l.tufts ?? data.tufts ?? 0.3, pause: l.pause ?? 1, ring: !!l.ring, bead: l.bead ?? 1, burst: l.burst ?? 0, lift: l.lift ?? 1, tone: l.tone ?? tuftTone, tuftSize: l.tuftSize ?? 1, band: l.fall === 'water.fall.rim' ? 3 : l.holdBead ? 1 : l.froth ? 2 : 0, len,
            off0: l.off ? l.off[0]! : 0.05, off1: l.off ? l.off[1]! : l.burst ? 0.15 : 0.05, lean: (l.lean ?? widest) * RAD, long: l.long ?? 0, dim: l.dim ?? data.drop ?? 1, bias: l.bias ?? 1,
            // (stage 01's note 1) the stones a drop of this line could be drawn across: those within 12 m of its middle
            stones: opts.stones === false ? [] : (data.stones ?? []).filter((S) => Math.hypot(S[0]! - (l.a[0]! + l.b[0]!) / 2, S[2]! - (l.a[2]! + l.b[2]!) / 2) < 12) };      // (stage 03's note 1) cards less than half as big as first made (0.9 x rise + 0.05, up to 0.85)
    });
    // the drops shared out over the lines by length x height (two a line at least); a line with its own number (a stone's ring) keeps out of the sharing
    const weight = src.map((l) => (l.n ? 0 : Math.max(Math.hypot(l.b[0]! - l.a[0]!, l.b[2]! - l.a[2]!), 0.4) * l.h * l.h)), total = weight.reduce((a, b) => a + b, 0) || 1;
    const drops: Drop[] = [];
    let next = 0;      // the next drop's number
    lines.forEach((line, li) => {
        next = src[li]!.first ?? next;
        const nl = src[li]!.n ?? Math.max(2, Math.round(data.count * weight[li]! / total * (src[li]!.more ?? 1)));
        if (line.band === 3) {
            // Retain the original numbers for every other source. The
            // three lines split the launch into a core and shorter throws.
            for (let fork=0; fork<3; fork++) {
                const strand = { ...line, fork };
                const count = fork ? Math.min(nl,46) : nl;
                const period = count * (fork ? 0.068 : 0.047);
                for (let j=0; j<count; j++) {
                    const i = next+j;
                    drops.push({ line:strand, li, no:i, gi:next, tuft:false, period,
                        phase:(j+0.13*hash(i,-1,9))/count + hash(next,-1,6+fork),
                        cycle:NaN, x0:0,y0:0,z0:0,vx:0,vy:1,vz:0,v0:1,life:1,seed:0 });
                }
            }
            next += nl;
            return;
        }
        for (let j = 0; j < nl; j++) {
            const i = next++, longest = 2 * line.u * 1.1 / g, gi = line.burst ? i - (j % line.burst) : i;      // a burst's drops share its first drop's place (each leaves up to a tenth of a flight later)
            // (stage 01b's note 2: "overlap low-tier bursts") a line's bursts share one loop and leave in turn, evenly through it
            const g0 = line.burst ? i - j : i, turn = line.burst ? Math.floor(j / line.burst) / Math.ceil(nl / line.burst) : 0;
            drops.push({ line, li, no: i, gi, tuft: hash(i, -1, 8) < line.tufts, period: longest * (1.05 + 0.6 * hash(g0, -1, 7)) * line.pause, phase: hash(g0, -1, 6) + turn + (line.burst ? 0.1 * hash(i, -1, 9) / (1.35 * line.pause) : 0), cycle: NaN, x0: 0, y0: 0, z0: 0, vx: 0, vy: 1, vz: 0, v0: 1, life: 1, seed: 0 });
        }
    });
    // Keep the original landing ranges. Only the cloud-sea splash is
    // watched from a distant ferry, well beyond the brook fade distance.
    const distanceLimit = src.map(l => l.fall === 'water.fall.rim' ? [245, 340] as const : data.far);
    const n = drops.length;
    // Each side has its own loop of launch times. Link the next older
    // point on that side, including when the index rolls back to zero.
    const nextJet = new Int32Array(n);
    for (let end = 0; end < n;) {
        const start = end, line = drops[start]!.line;
        while (end < n && drops[end]!.line === line) end++;
        if (line.band === 3) {
            for (let i = start; i < end; i++) nextJet[i] = i + 1 === end ? start : i + 1;
        }
    }
    const height = (vy: number, t: number): number => (vy + g / k) * (1 - Math.exp(-k * t)) / k - g * t / k;
    const launch = (D: Drop, i: number, cycle: number): void => {      // a new throw: where on its line, which way, how fast, and how long until it is back on the water
        const rim = D.line.band === 3;
        const beadIndex = i;
        if (rim) i = D.gi;
        const startTime = (cycle - D.phase) * D.period;
        const fork = D.line.fork ?? 0;
        const angle = startTime * (1.34+0.41*fork) + D.li * 2.2 + fork*2.71;
        const L = D.line, h1 = rim ? 0.48 + (fork === 1 ? 0.052 : fork === 2 ? -0.073 : 0) + 0.035 * Math.sin(0.73 * angle) : L.burst ? Math.min(Math.max(hash(D.gi, cycle, 1) + (hash(i, cycle, 10) - 0.5) * 0.1 / L.len, 0), 1) : L.bias === 1 ? hash(i, cycle, 1) : Math.pow(hash(i, cycle, 1), L.bias), lean = rim ? ((fork === 1 ? 0.97 : fork === 2 ? 0.685 : 0.84) + 0.03*Math.cos(angle)) * L.lean : (D.tuft ? 0.18 + 0.49 * hash(i, cycle, 2) : 0.22 + 0.78 * hash(i, cycle, 2)) * L.lean, turn = rim ? 0.063 * Math.sin(angle) + 0.039 * Math.sin(3.14*angle) : (hash(i, cycle, 3) - 0.5) * 140 * RAD * L.spread;
        const speed = L.u * (rim ? ((fork === 1 ? 0.92 : fork === 2 ? 0.79 : 0.98) + 0.044*Math.sin(0.82*angle) + 0.024*Math.sin(3.12*angle)) : D.tuft ? (0.55 + 0.3 * hash(i, cycle, 4)) * L.lift : L.burst ? 0.87 + 0.23 * hash(i, cycle, 4) : 0.75 + 0.35 * hash(i, cycle, 4));
        const off = L.off0 + (L.off1 - L.off0) * hash(i, cycle, 11);      // a fall's drops leave 5 cm off their line; a ring's beads 5 to 15 cm, or what the line's `off` says
        const ct = Math.cos(turn), st = Math.sin(turn), sl = Math.sin(lean);
        D.x0 = L.ax + (L.bx - L.ax) * h1 + L.ox * off; D.y0 = L.ay + (L.by - L.ay) * h1 + 0.02; D.z0 = L.az + (L.bz - L.az) * h1 + L.oz * off;
        D.vx = speed * sl * (L.ox * ct + L.dx * st); D.vy = speed * Math.cos(lean); D.vz = speed * sl * (L.oz * ct + L.dz * st); D.v0 = speed;
        let lo = Math.log(1 + k * D.vy / g) / k, hi = 2 * D.vy / g + 0.05;      // between its highest point and its flight time without air
        for (let j = 0; j < 20; j++) { const m = 0.5 * (lo + hi); if (height(D.vy, m) > 0) lo = m; else hi = m; }
        D.life = 0.5 * (lo + hi); D.seed = hash(beadIndex, cycle, 5); D.cycle = cycle;
    };
    const pos = new Float32Array(n * 12), nrm = new Float32Array(n * 12), uv0 = new Float32Array(n * 8), uv1 = new Float32Array(n * 8), col = new Uint8Array(n * 16), idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < 4; c++) nrm[(i * 4 + c) * 3 + 1] = 1;
        uv1.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
        idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const mesh = new Mesh(device);
    mesh.clear(true, false);
    mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setUvs(0, uv0); mesh.setUvs(1, uv1); mesh.setColors32(col); mesh.setIndices(idx); mesh.update(PRIMITIVE_TRIANGLES);
    const mat = new StandardMaterial();
    mat.useLighting = false; mat.diffuse.set(0, 0, 0); mat.emissive.set(1, 1, 1);
    (mat as StandardMaterial & { forceUv1: boolean }).forceUv1 = true;      // the place on the card reaches the shader as vUv1
    mat.diffuseVertexColor = true;      // and the drop's own numbers as vVertexColor
    mat.blendType = BLEND_NORMAL; mat.depthWrite = false; mat.cull = CULLFACE_NONE;
    const chunks = mat.getShaderChunks(SHADERLANGUAGE_WGSL);
    chunks.set('awSprayPS', SPRAY_WGSL); chunks.set('diffusePS', SPRAY_DIFFUSE_WGSL); chunks.set('opacityPS', SPRAY_OPACITY_WGSL); chunks.set('emissivePS', SPRAY_EMISSION_WGSL);
    mat.shaderChunksVersion = '2.24';
    const sun = data.sun ?? 0.95, sky = data.sky ?? 0.9, gain = (data.gain ?? 1) * (opts.gain ?? 1);
    mat.setParameter('aw_spraySun', [0, 1, 0, gain]);
    mat.setParameter('aw_sprayLight', [sun, 0.97 * sun, 0.9 * sun, data.alpha[0]]);
    mat.setParameter('aw_spraySky', [0.46 * sky, 0.55 * sky, 0.68 * sky, data.alpha[1]]);
    mat.setParameter('aw_sprayGlint', [data.glint ?? 0, data.white ?? 1, data.core ?? 1, data.crest ?? 0]);
    mat.setParameter('aw_sprayRamp', data.ramp ?? 0);
    mat.setParameter('aw_sprayMore', [data.feather ?? 1, data.thin ?? 0, data.breakup ?? 0, 0]);
    mat.setParameter('aw_sprayTuft', [data.under ?? 0, data.lump ?? 0, data.fill ?? 1, data.part ?? 0.4]);
    mat.update();
    const mi = new MeshInstance(mesh, mat); mi.castShadow = false; mi.drawBucket = opts.bucket ?? 121;
    const e = new Entity('water.spray.drops'); e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    root.addChild(e); e.setPosition(0, 0, 0);
    // each frame: every drop's place and speed from the seconds, then its card, far ones first
    const now = new Float32Array(n * 12), far = new Float32Array(n), order = Array.from({ length: n }, (_, i) => i);
    const frame = (seconds: number, cam: Entity, toSun: Vec3, tint?: number[]): void => {
        const R = cam.right, U = cam.up, F = cam.forward, C = cam.getPosition();
        const rx = R.x, ry = R.y, rz = R.z, ux = U.x, uy = U.y, uz = U.z;
        for (let i = 0; i < n; i++) {
            const D = drops[i]!, c = seconds / D.period + D.phase, cycle = Math.floor(c), t = (c - cycle) * D.period, o = i * 12;
            if (cycle !== D.cycle) launch(D, D.no, cycle);
            now[o + 9] = 0; now[o] = D.x0; now[o + 1] = D.y0; now[o + 2] = D.z0; far[i] = 0;
            if (t >= D.life) continue;
            const ex = Math.exp(-k * t), w = (1 - ex) / k, age = t / D.life;
            const x = D.x0 + D.vx * w, y = D.y0 + (D.vy + g / k) * w - g * t / k, z = D.z0 + D.vz * w;
            const vx = D.vx * ex, vy = (D.vy + g / k) * ex - g / k, vz = D.vz * ex;
            const d = Math.hypot(x - C.x, y - C.y, z - C.z);
            const sx = vx * rx + vy * ry + vz * rz, sy = vx * ux + vy * uy + vz * uz;      // its flight as the camera sees it
            // (stage 03c's note 1: long flat sticks) a card is drawn out only by the part of its flight that goes up or down the
            // screen, so it is round at the top of its flight, and it is at most 1 + stretch times as long as wide. Its long axis
            // follows its flight, but never leans further from straight up than a drop is thrown (the lean eases off through the
            // top of the flight, where the flight itself turns over: nothing lies flat, nothing snaps)
            // (job water v13b: single drops stayed round, 1.0 to 1.3 times as long as wide) a single drop is drawn out by how fast it
            // goes up or down the screen against its own launch speed, up to solo[0] times as long as wide: a streak while it climbs,
            // round where it turns over, a streak again as it falls back. A tuft the same, up to solo[3] (far off, where a tuft is
            // too small to show its strands, it was the round disc: the old measure, metres a second, left it 1.0 times as long as wide)
            const va = Math.abs(sy), jet = sstep(0.3, 2.5, va);
            const hem = D.line.band === 3;
            const stretch = hem ? 3.46 + 0.35 * sstep(0.1, 0.65, Math.hypot(sx, sy) / D.v0) : solo ? 1 + ((D.tuft ? solo[3] ?? solo[0]! : D.line.long || solo[0]!) - 1) * sstep(solo[1]!, solo[2]!, va / D.v0) : 1 + jet * Math.min(va * 0.3, data.stretch), rs = Math.sqrt(stretch);
            const lx = hem ? sx : (sy < 0 ? -1 : 1) * Math.min(Math.max(sx, -tilt * va), tilt * va), ly = hem ? sy : va + 0.5, ll = Math.hypot(lx, ly) || 1;
            // Scale with screen-space speed so slowed drops at the apex
            // keep the same separation as those just leaving the water.
            const size = hem ? (0.032 + 0.0235 * Math.hypot(sx, sy)) *
                (1.16 + 0.16*Math.sin((seconds-t)*5.4 + D.li)) :
                D.line.size * (D.tuft ? D.line.tuftSize : 0.3 * D.line.bead) * (0.8 + 0.3 * age);
            now[o] = x; now[o + 1] = y; now[o + 2] = z;
            now[o + 3] = lx / ll; now[o + 4] = ly / ll;
            now[o + 5] = size * rs; now[o + 6] = size / rs;
            now[o + 7] = age; now[o + 8] = hem ? 0.5 + 0.5*Math.sin(4.17*(seconds-t) + D.li*2.7) : D.seed; now[o + 10] = sy < 0 ? -1 : 1;
            now[o + 9] = sstep(0, 0.08, age) * (1 - sstep(D.line.band === 3 ? 0.88 : 0.65, 1, age)) * (1 - sstep(distanceLimit[D.li]![0], distanceLimit[D.li]![1], d)) * sstep(0.6, 2, d) * (D.tuft ? D.line.tone : D.line.dim);      // (stage 01b's note 1) a single drop's opacity cut
            // (job water v13b; stage 03c's note 1 and stage 03e's Keep: nothing stamped across a front stone) a stone's ring is not
            // drawn on the side of the stone that faces the camera: its drops would fly up across the stone's face. Thrown to the
            // side they show whole, thrown away from the camera the stone itself hides their start
            if (hem) {
                const fork = D.line.fork ?? 0, born = seconds-t;
                const beat = 0.5+0.32*Math.sin(born*(6.8+fork)+D.li*2.7+fork*1.81)
                    + 0.18*Math.sin(born*12.3+fork*2.72+D.li);
                now[o+8] = beat;
                // The strand lifts a thick tongue of water, stretches on
                // its return, then spreads where it touches the mist.
                const taper = 1.0-0.58*sstep(0.23,0.76,age);
                const landing = sstep(0.76,0.955,age);
                const pulse = 0.72+0.67*beat;
                const root = 0.09+0.095*(1-sstep(0.05,0.31,age));
                const weight = fork===1 ? 0.83 : fork===2 ? 0.67 : 1.0;
                now[o+6] = weight*(root*taper*pulse+0.149*landing*(0.63+beat));
                now[o+9] *= (1-sstep(56,142,d)) * (fork ? 0.28+0.69*sstep(0.18,0.76,beat) : 0.61+0.39*beat);
            }
            if (D.line.ring) { const cx = C.x - x, cz = C.z - z; now[o + 9] *= 1 - sstep(-0.1, 0.5, (D.line.ox * cx + D.line.oz * cz) / (Math.hypot(cx, cz) || 1)); }
            // (job water v13b, stage 01's note 1: "spray crosses the stones") no drop is drawn across a stone: it fades out where the
            // line from the eye through it goes on into a stone's rounded block above the water (grown by the drop's own size). Past
            // the stone's outline it shows whole; level with the stone's middle or behind it (a ring's beads at its flanks and its far
            // side) the line runs away from the stone and the stone itself hides what it should
            if (now[o + 9]! > 0) {
                const ex_ = x - C.x, ey_ = y - C.y, ez_ = z - C.z;
                for (const S of D.line.stones) {
                    const mx = x - S[0]!, my = y - S[1]!, mz = z - S[2]!, pad = size + 0.03, la = S[5]! + pad, lb = S[6]! + pad, lh = S[7]! + pad;
                    const px = (mx * S[3]! + mz * S[4]!) / la, pz = (mz * S[3]! - mx * S[4]!) / lb, py = my / lh;      // the drop in the stone's own frame, each way in its own half-size
                    const qx = (ex_ * S[3]! + ez_ * S[4]!) / la, qz = (ez_ * S[3]! - ex_ * S[4]!) / lb, qy = ey_ / lh;
                    // nearest the stone's middle on that line past the drop, no further than where it meets the water
                    const qq = qx * qx + qy * qy + qz * qz, ts = -(px * qx + py * qy + pz * qz) / qq;
                    if (ts <= 0) continue;
                    const tw = ey_ < 0 ? (S[1]! - y - size * rs - 0.03) / ey_ : Infinity, tn = Math.min(ts, tw);      // (the line through the card's top: a tall tuft low in front of a stone still reached across it)
                    const near = Math.hypot(px + qx * tn, py + qy * tn, pz + qz * tn);
                    if (near < 1.3) { now[o + 9] *= 1 - sstep(0, 0.25, ts * Math.sqrt(qq)) * (1 - sstep(1, 1.3, near)); if (!now[o + 9]) break; }
                }
            }
            now[o + 11] = D.tuft ? 128 : 0;
            far[i] = (x - C.x) * F.x + (y - C.y) * F.y + (z - C.z) * F.z;
        }
        order.sort((a, b) => far[b]! - far[a]!);
        for (let j = 0; j < n; j++) {
            const o = order[j]! * 12, ax = now[o + 3]!, ay = now[o + 4]!, along = now[o + 5]!, across = now[o + 6]!, cover = now[o + 9]!;
            const band = drops[order[j]!]!.line.band;
            if (band === 3) {
                const end = nextJet[order[j]!]! * 12;
                // Both faces use the same centre and cross-section at a
                // shared point. Never bridge a landing to the next launch.
                const live = cover > 0 && now[end + 9]! > 0 && now[end + 7]! > now[o + 7]!;
                for (let c = 0; c < 4; c++) {
                    const head = c === 1 || c === 2, u = live && head ? end : o;
                    const v = j * 4 + c, side = c >= 2 ? 1 : -1;
                    const radius = now[u + 6]!;
                    const flare = sstep(0.08, 0.57, now[u + 7]!);
                    const w = live ? side*radius*(2.02+0.4*flare) : 0;
                    const px = -now[u + 4]! * w, py = now[u + 3]! * w;
                    pos[v * 3] = now[u]! + rx * px + ux * py;
                    pos[v * 3 + 1] = now[u + 1]! + ry * px + uy * py;
                    pos[v * 3 + 2] = now[u + 2]! + rz * px + uz * py;
                    uv1[v * 2] = head ? 13 : 11;
                    col[v * 4] = live ? Math.round(255 * Math.min(1, now[u + 9]!)) : 0;
                    col[v * 4 + 1] = Math.round(255 * now[u + 7]!);
                    col[v * 4 + 2] = Math.round(255 * now[u + 8]!);
                    col[v * 4 + 3] = 0;
                }
                continue;
            }
            const lead = (along - across) * 0.85 * now[o + 10]!;      // the card trails behind the drop (below it while it rises, above once it falls)
            const ang = (Math.floor(((Math.atan2(ay, ax) / (2 * Math.PI) + 1) % 1) * 256) & 127) | now[o + 11]!;      // a card never points down the screen: the byte's upper half says whether it is a tuft
            for (let c = 0; c < 4; c++) {
                const qx = c === 1 || c === 2 ? 1 : -1, qy = c >= 2 ? 1 : -1, v = j * 4 + c;
                const px = cover > 0 ? ax * (qx * along - lead) - ay * (qy * across) : 0, py = cover > 0 ? ay * (qx * along - lead) + ax * (qy * across) : 0;
                pos[v * 3] = now[o]! + rx * px + ux * py; pos[v * 3 + 1] = now[o + 1]! + ry * px + uy * py; pos[v * 3 + 2] = now[o + 2]! + rz * px + uz * py;
                uv1[v * 2] = qx + 4 * band;
                col[v * 4] = Math.round(255 * Math.min(1, cover / (band === 2 ? 1.5 : 1))); col[v * 4 + 1] = Math.round(255 * now[o + 7]!); col[v * 4 + 2] = Math.round(255 * now[o + 8]!); col[v * 4 + 3] = ang;
            }
        }
        mesh.setPositions(pos); mesh.setUvs(1, uv1); mesh.setColors32(col); mesh.update(PRIMITIVE_TRIANGLES);
        // the way to the sun as the camera sees it (right, up, back)
        mat.setParameter('aw_spraySun', [toSun.x * rx + toSun.y * ry + toSun.z * rz, toSun.x * ux + toSun.y * uy + toSun.z * uz, -(toSun.x * F.x + toSun.y * F.y + toSun.z * F.z), gain]);
        if (tint) mat.setParameter('aw_sprayLight', [sun * tint[0]!, 0.97 * sun * tint[1]!, 0.9 * sun * tint[2]!, data.alpha[0]]);
    };
    // (job water v13b) every drop as last drawn, for the check that each arcs up and falls back (the page's hook sprayNow): its line,
    // whether it is a tuft, its place, how long and how wide its card is (half sizes, metres) and how strong it is (0 = not flying)
    frame.peek = (): number[][] => drops.map((D, i) => [D.li, D.tuft ? 1 : 0, now[i * 12]!, now[i * 12 + 1]!, now[i * 12 + 2]!, now[i * 12 + 5]!, now[i * 12 + 6]!, now[i * 12 + 9]!, now[i * 12 + 3]!, now[i * 12 + 4]!]);
    frame.lines = (): Array<{ fall: string; ring: boolean; a: number[]; b: number[]; out: number[]; rise: number }> => src.map((l) => ({ fall: l.fall ?? '', ring: !!l.ring, a: l.a, b: l.b, out: l.out, rise: l.rise }));
    return frame;
}
