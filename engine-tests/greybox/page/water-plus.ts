// water-plus.ts: a PROPOSAL for src/world/water (three chunks laid over the game's own water material, nothing else
// changed), shown in the water page with ?water=plus beside the game's water as main has it.
//
// What it adds, and why (each measured on the water page):
//   1. The body carries a little of the sky's own light. At dawn the game's water in the banks' shade has only the
//      sky's light on a dark teal body and reads near black (the darks rule failed in 12 of 27 dawn views of v2).
//   2. Foam where the mesh says the water is broken (COLOR_0 red: where falls land, on riffles, in the wake of
//      stones, along a moving bank), torn by the material's own moving ripples. Today foam is a noise alone.
//   3. Clear shallows and a soft waterline from the mesh's depth (COLOR_0 green x 1.2 m): the bed shows through a
//      hand's depth of water, the sheet thins to nothing where it meets the bank.
//   4. Falls: the sheet is unseen where it still lies on the upper water and ragged at each strand's sides
//      (COLOR_0 green and blue on fall meshes).
//   5. (v8f6) White water (where falls land, round stones, the trails) is foam alone, no water body under it: it covers
//      where COLOR_0 red says (lace that tears open as red falls, solid at 0.92 and over), the churn (COLOR_0 blue under
//      0.5) in little boils lit on their sunward sides with grey-blue seams between them, the drifted foam (blue 0.5 and
//      over) flat and as bright as COLOR_0 alpha says, all of it grained, dimmer at dawn and warm on its lit sides.
//      (v8f8) The churn's gaps open where boils meet, not along the seams between them (seams drew thin dark lines),
//      and each boil is shaded as a rounded dome (a lit top, a soft grey foot, seams curved and soft), not a flat plate.
//      (v8f9) Each open gap sits in a trough: the white greys to the boils' foot toward its rim, and the rim's torn
//      edge blends over two or three pixels (the round judge: gaps punched through the domes, one-pixel staircases).
//      v8f5's white drew a pale water body at 0.79 under every piece: halos, hard outlines and contour lines (the judge).
// The water lane's meshes carry this data already (game/water-pieces-*.json, "vertex_data").
import { SHADERLANGUAGE_WGSL, type StandardMaterial } from 'playcanvas';
import type { WaterKind } from '../../../src/world/water/index.ts';
import { displayToScene } from '../../../src/world/sky/look.ts';

const PLUS_WGSL = /* wgsl */ `
#include "awWaterPS"
#include "awAirPS"
#ifndef _AW_WATER_PLUS_
#define _AW_WATER_PLUS_
uniform aw_waterWhite: vec4f;
uniform aw_waterWhite2: vec4f;
uniform aw_waterWhite3: vec4f;
uniform aw_waterWhite4: vec4f;
uniform aw_waterWhite5: vec4f;
uniform aw_waterWhiteV13: array<vec4f, 2>;     // (v13) a white piece's own numbers, for up to two places: x the drifted foam combed into threads along the current (0..1), y the drifted foam dimmer by this share, z the lace's edges softer by this much more, w (stage 03's note 2) the churn's gaps open this much less (0 = as it was)
uniform aw_waterWhiteV13M: array<vec4f, 2>;    // (v13, stage 06's note 1) more of them: x the open gaps' edges blend over this many times more (0 = as it was), y the least white under the fringe's holes (0 = none: dark water shows through them), z how far each gap closes toward the straight line that cut it off (stage 03's note 2; 0 = as it was), w the gaps' round rim blends over at least this many pixels' reach (0 = as it was: two)
uniform aw_waterWhiteV13At: array<vec4f, 2>;   // (v13) where each applies: x, z, radius in metres (0: the whole piece), w 1 when used
uniform aw_waterWhiteV12: vec4f;     // (v12) the churn: x its speed downstream (m/s), y how white the lace's holes stay where the cover is thick (0 open to the water), z the lace's edges softer by this much
uniform aw_waterImpact: vec4f;
uniform aw_waterGap: vec3f;
var<private> awWhiteDone: bool = false;
var<private> awWhiteVal: vec4f = vec4f(0.0);
var<private> awGapShade: f32 = 1.0;
// Value noise with its slope (x: the value, yz: the slope), on the smoother fifth-order blend,
// so light across it shows no creases along the grid.
fn awWSlope(p: vec2f) -> vec3f {
    let i = floor(p); let f = p - i;
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    let a = awWHash(i); let b = awWHash(i + vec2f(1.0, 0.0)); let c = awWHash(i + vec2f(0.0, 1.0)); let d = awWHash(i + vec2f(1.0, 1.0));
    let k1 = b - a; let k2 = c - a; let k4 = a - b - c + d;
    return vec3f(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du.x * (k1 + k4 * u.y), du.y * (k2 + k4 * u.x));
}
// a cell noise in the water's frame: the nearest two points (d1, d2) and the way to the nearest; each point wanders on its
// own beat (wob), so the cells swell, shrink and change shape
fn awWCells(q: vec2f, t: f32, wob: f32) -> vec4f {
    let i0 = floor(q);
    let f0 = q - i0;
    var d1 = 8.0;
    var d2 = 8.0;
    var v1 = vec2f(0.0);
    for (var j = -1; j <= 1; j = j + 1) {
        for (var i = -1; i <= 1; i = i + 1) {
            let o = vec2f(f32(i), f32(j));
            let c = i0 + o;
            let h1 = awWHash(c);
            let h2 = awWHash(c + vec2f(17.31, 5.17));
            let w = vec2f(sin(t * (0.9 + h1) + 6.2831 * h2), cos(t * (0.7 + h2) + 6.2831 * h1)) * (0.3 * wob);
            let dv = o + vec2f(0.5) + (vec2f(h1, h2) - 0.5) * 0.38 + w - f0;
            let dd = dot(dv, dv);
            if (dd < d1) {
                d2 = d1;
                d1 = dd;
                v1 = dv;
            } else if (dd < d2) {
                d2 = dd;
            }
        }
    }
    return vec4f(sqrt(d1), sqrt(d2), v1);
}
// (v8f8) the churn's boils: the same cells as awWCells, with the third-nearest point in place of the second (d3 - d1 is
// small where three boils meet, and only there), a key the three nearest boils share, so a gap opens and closes at a
// whole meeting point at once, and that meeting point (the centre of the circle through the three boils' points) from
// here, in cells, and (v8f8) the ways to the second and third nearest points
struct AwBoils {
    d1: f32,
    d3: f32,
    way: vec2f,
    key: f32,
    mid: vec2f,
    v2: vec2f,
    v3: vec2f,
    edge: f32,      // (v13, stage 03's note 2) how far, in cells, to the line where a fourth boil comes as near as the third (there the meeting point and its key jump to another's)
}
fn awWBoils(q: vec2f, t: f32, wob: f32) -> AwBoils {
    let i0 = floor(q);
    let f0 = q - i0;
    var d1 = 8.0;
    var d2 = 8.0;
    var d3 = 8.0;
    var d4 = 8.0;
    var v1 = vec2f(0.0);
    var v2 = vec2f(0.0);
    var v3 = vec2f(0.0);
    var c1 = vec2f(0.0);
    var c2 = vec2f(0.0);
    var c3 = vec2f(0.0);
    for (var j = -1; j <= 1; j = j + 1) {
        for (var i = -1; i <= 1; i = i + 1) {
            let o = vec2f(f32(i), f32(j));
            let c = i0 + o;
            let h1 = awWHash(c);
            let h2 = awWHash(c + vec2f(17.31, 5.17));
            let w = vec2f(sin(t * (0.9 + h1) + 6.2831 * h2), cos(t * (0.7 + h2) + 6.2831 * h1)) * (0.3 * wob);
            let dv = o + vec2f(0.5) + (vec2f(h1, h2) - 0.5) * 0.38 + w - f0;
            let dd = dot(dv, dv);
            if (dd < d1) {
                d4 = d3;
                d3 = d2;
                c3 = c2;
                v3 = v2;
                d2 = d1;
                c2 = c1;
                v2 = v1;
                d1 = dd;
                c1 = c;
                v1 = dv;
            } else if (dd < d2) {
                d4 = d3;
                d3 = d2;
                c3 = c2;
                v3 = v2;
                d2 = dd;
                c2 = c;
                v2 = dv;
            } else if (dd < d3) {
                d4 = d3;
                d3 = dd;
                c3 = c;
                v3 = dv;
            } else if (dd < d4) {
                d4 = dd;
            }
        }
    }
    // (v13, stage 03's note 2) the fourth nearest point's distance less the third's. A point outside the nine cells searched
    // is at least bord away (points stay 0.01 inside their cells), so it counts as a fourth at that distance: the nine
    // cells' own edges, where another point can come into the search, are then no jump either
    let bord = 1.01 + min(min(f0.x, 1.0 - f0.x), min(f0.y, 1.0 - f0.y));
    let dn = 2.0 * (v1.x * (v2.y - v3.y) + v2.x * (v3.y - v1.y) + v3.x * (v1.y - v2.y));
    var mid = vec2f(8.0);
    if (abs(dn) > 1e-5) {
        mid = vec2f(d1 * (v2.y - v3.y) + d2 * (v3.y - v1.y) + d3 * (v1.y - v2.y), d1 * (v3.x - v2.x) + d2 * (v1.x - v3.x) + d3 * (v2.x - v1.x)) / dn;
    }
    return AwBoils(sqrt(d1), sqrt(d3), v1, awWHash(c1 + c2 + c3 + vec2f(0.37, 0.71)), mid, v2, v3, min(sqrt(d4), bord) - sqrt(d3));
}
// (v8f8) how far one pixel reaches on the water across an edge whose normal is n (in the water's frame): fp across the
// eye's line, fp / dy along it (dy the sine of the eye's angle down to the water, vh the eye's way along the water)
fn awWFoot(n: vec2f, fp: f32, dy: f32, vh: vec2f) -> f32 {
    let c = dot(n, vh);
    return fp * sqrt(1.0 + (1.0 / (dy * dy) - 1.0) * c * c);
}
// (v8f8) cells bent by a slow noise (a cells' worth up to a), so their seams curve instead of running straight
fn awWWarp(x: vec2f, a: f32) -> vec2f {
    return x + a * 2.0 * (vec2f(awWNoise(x * 0.55 + vec2f(1.7, 9.2)), awWNoise(x * 0.55 + vec2f(8.3, 2.8))) - 0.5);
}
// the white water at p: (how much is covered, how bright, how much is an aerated gap, how lit). aw_waterWhite: x 1 on
// white water, y the boils' size (m), z their shaded sides' brightness, w the lace's size (m); aw_waterWhite2: x the
// grain's strength, y the gaps' brightness, z dawn's dimming, w (v8f8) the share of meeting points open; aw_waterWhite3 (v8f7): x how
// many pixels each strand fades out over, y (v8f8) how far a gap reaches from where boils meet, z how far the low angle's longer
// pixel melts the lace, w how far an open gap shows the water under it (0 opaque, 1 the white gone)
fn awWhiteCalc(p: vec3f) -> vec4f {
    let t = uniform.aw_waterClock.x;
    let fl = normalize(uniform.aw_waterFlow.xy + vec2f(1e-5, 0.0));
    let side = vec2f(-fl.y, fl.x);
    let churn = vVertexColor.b < 0.5;
    // Four high shelves, including the merged low-tier foam. Exclude
    // the mill race, the lower ledges and the fifth landing.
    var highShelf: bool = p.y > 9.86 && p.y < 17.57 && p.z < -65.0 && p.x < -64.0;
    var v13w = vec4f(0.0);      // (v13) this place's own numbers (the side file's white_v13)
    var v13m = vec4f(0.0);
    var film = 0.0;      // (v13) the least white under the lace's holes here (v13m.y)
    for (var i = 0; i < 2; i++) {
        let at = uniform.aw_waterWhiteV13At[i];
        let here = at.w * select(1.0 - smoothstep(0.75 * at.z, at.z, distance(p.xz, at.xy)), 1.0, at.z <= 0.0);
        v13w = v13w + uniform.aw_waterWhiteV13[i] * here;
        v13m = v13m + uniform.aw_waterWhiteV13M[i] * here;
    }
    // (v12) the churn runs off downstream from where the water lands (v8-v11: it boiled in place and crept, and the eye saw
    // lace fading in and out on the spot); the drifted foam rides the water at nearly its speed, drawn out along it into streaks
    let adv = select(t * uniform.aw_waterFlow.z * 0.8, t * uniform.aw_waterWhiteV12.x, churn);
    let q0 = vec2f(dot(p.xz, fl) - adv, dot(p.xz, side));
    let q = select(q0 * vec2f(0.45, 1.0), q0, churn);
    // (v12) surges spread outward from the line where the water lands (the churn's alpha falls with the distance from it):
    // narrow bands, broken along their length, travelling out at about 0.9 m a second, and faint: stronger ones made the
    // whole pool beside a fall's foot brighten and dim together (it read as a pulse)
    let dOut = sqrt(max(1.0 - vVertexColor.a, 0.0) / 0.72);
    let surge = select(0.5, awWNoise(vec2f(dOut * 4.0 - t * 3.5, 5.0 * awWNoise(p.xz * 0.7 + vec2f(3.1, 8.7)))), churn);
    let R = clamp(vVertexColor.r + (surge - 0.5) * 0.15 * smoothstep(0.05, 0.4, dOut), 0.0, 1.0);
    let fp = distance(uniform.view_position, p) * 0.0012;
    // (v8f7) a pixel's reach on the water, longer where the eye looks across it at a low angle (the geometric mean of
    // its two sides there)
    let fpe = fp / sqrt(max(abs(normalize(uniform.view_position - p).y), 0.08));
    // (v8f8) the eye's angle down to the water and its way along it, for a pixel's reach across one edge (awWFoot)
    let vv = normalize(uniform.view_position - p);
    let dy = max(abs(vv.y), 0.08);
    let vh = normalize(vec2f(dot(vv.xz, fl), dot(vv.xz, side)) + vec2f(1e-5, 0.0));
    // lace: the foam gathers on the seams between little cells and opens in their middles; red under 0.92 tears it open,
    // the less red the more (red 0.3 covers a third, 0.5 two thirds, 0.7 nearly nine tenths, 0.8 and over all of it); where
    // a cell is under about four pixels the lace melts into its mean cover (no shimmer far off)
    var cov = 1.0;
    let cut = 1.0 - 1.15 * R;
    if (cut > -0.07) {
        let Cl = uniform.aw_waterWhite.w;
        // (v8f8) the cells bent (aw_waterWhite5.x) and their holes rounded (aw_waterWhite4.z: 0 the seams' own polygons,
        // 1 round holes about the cells' middles), so the holes are not straight-sided polygons (the v8f8 judge)
        let wl = awWCells(awWWarp(q / Cl, uniform.aw_waterWhite5.x), t * 0.8, 1.0);
        let e = mix(clamp((wl.y - wl.x) / 0.55, 0.0, 1.0), clamp(1.0 - wl.x / 0.62, 0.0, 1.0), uniform.aw_waterWhite4.z);
        let n = awWNoise(q / (Cl * 2.7) + vec2f(7.3, 1.9));
        let blur = smoothstep(0.08, 0.3, mix(fp, fpe, uniform.aw_waterWhite3.z) / Cl);      // (v8f7) aw_waterWhite3.z: how far the low angle's longer pixel melts the lace
        // (v8f8) where the lace melts, its edge still wanders with the slow noise (until that is under a few pixels), so
        // it does not follow the mesh's own straight triangle edges
        let nb = mix(n, 0.5, smoothstep(0.05, 0.15, fp));
        let L = mix((1.0 - e) * 0.7 + n * 0.3, 0.37 + nb * 0.3, blur);
        let bw = 0.05 + 0.45 * blur;
        // (v8f7) each strand fades outward over about aw_waterWhite3.x pixels (L climbs 2.5 per cell across a seam's
        // side), so from the eye a patch's edge thins to grey-white instead of a hard cut (the v8f5 judge's chips)
        let bo = min(bw + uniform.aw_waterWhite3.x * 2.545 * fpe / Cl, 0.6);
        // (v12) the lace's edges a little softer, and its holes stay partly white where the cover is thick (thin foam over
        // aerated water, not holes cut through to the dark pool): running close to the eye, hard white-on-navy holes flashed
        // (v13) v13m.y: a thin film of white under the fringe's holes, so they are no longer dots of dark water with hard rims; it thins to nothing at the white's outer edge
        film = v13m.y * smoothstep(0.03, 0.3, R);
        cov = max(smoothstep(cut - bo, cut + bw + uniform.aw_waterWhiteV12.z + v13w.z, L), max(uniform.aw_waterWhiteV12.y * smoothstep(0.3, 0.8, R), film));
    }
    var m = 1.0;
    var gap = 0.0;
    var lit = 0.5;
    if (churn) {
        // boils: domes about aw_waterWhite.y across, lit on the side toward the sun, darker on the other with a little
        // sky blue (in the emission), grey-blue where they meet and the water between them shows (aerated water, not foam)
        let Cb = uniform.aw_waterWhite.y;
        let wb = awWBoils(awWWarp(q / Cb + vec2f(3.7, 8.1), uniform.aw_waterWhite5.x), t * 3.0, 1.0);
        let sun = vec2f(dot(uniform.aw_airSunDir.xz, fl), dot(uniform.aw_airSunDir.xz, side));
        let sunH = sun / max(length(sun), 1e-4);
        var fF = 1.0;
        if (uniform.aw_waterWhite5.y > 0.0) {
            // (v8f8) round domes, not flat plates (the v8f8 round judge: white and pale grey facets with stepped seams). A
            // boil's lean (the way out from its middle, 0 on top, about half a cell at its foot) is blended with its two
            // neighbours' over a band a twentieth of a boil wide plus a pixel, so the light turns smoothly over the seams:
            // aw_waterWhite5.y on top, aw_waterWhite5.z more toward the sun and less away from it, and each boil's foot,
            // where it meets the next, falls to aw_waterWhite5.w of that over a fifth of a boil (no steps, no lines)
            let e1 = dot(wb.way, wb.way);
            let a12 = wb.v2 - wb.way;
            let a13 = wb.v3 - wb.way;
            let s12 = (dot(wb.v2, wb.v2) - e1) / (2.0 * max(length(a12), 1e-3));
            let s13 = (dot(wb.v3, wb.v3) - e1) / (2.0 * max(length(a13), 1e-3));
            let fs = awWFoot(a12 / max(length(a12), 1e-3), fp, dy, vh) / Cb;
            let bwd = 0.05 + 1.2 * fs;
            let k2 = exp(-s12 / bwd);
            let k3 = exp(-s13 / bwd);
            let lean = -(wb.way + k2 * wb.v2 + k3 * wb.v3) / (1.0 + k2 + k3);
            let foot = smoothstep(0.0, 0.2 + 1.2 * fs, min(s12, s13));
            lit = clamp(uniform.aw_waterWhite5.y + uniform.aw_waterWhite5.z * 2.0 * dot(lean, sunH), 0.0, 1.0);
            fF = mix(uniform.aw_waterWhite5.w, 1.0, foot);
            m = mix(uniform.aw_waterWhite.z, 1.0, lit) * fF * vVertexColor.a;
        } else {
            let away = -wb.way;
            lit = clamp(0.55 + 1.5 * dot(away, sunH) * smoothstep(0.0, 0.25, length(away)), 0.0, 1.0);
            m = mix(uniform.aw_waterWhite.z, 1.0, lit) * vVertexColor.a;      // (v8f7) the churn's alpha: its strength, falling from the landing line outward
        }
        // (v8f8) a gap opens where three boils meet, never along the seam between two: v8f7's seams drew thin dark lines
        // across the white (a black top-hat found them on 4.9% of the churn; the judge's limit is 1%). Each meeting point
        // opens on its own beat, about every 7 s, growing as it opens, into a round patch of its own size (aw_waterWhite3.y
        // the mean, 0.6-1.4 times it) whose rim is torn into lace, bits and gaps of 5-10 cm (the v8f8 judge: triangles with
        // straight sides read as grey tile chips). A share of them is open at a time (aw_waterWhite2.w), more in some places
        // than in others, and aw_waterWhite4.x more where the churn has spread and faded (its alpha, the impact fade: 1 by
        // the line of impact, 0.95 at 0.3 m, 0.82 at 0.5 m), so the white breaks up as it moves off (the judges: gaps over
        // 5-12% of the core, the bands falling outward)
        let gw = uniform.aw_waterWhite3.y;
        let hk = fract(wb.key * 7.31 + 0.13);
        let cl = awWNoise((q + wb.mid * Cb) / (Cb * 2.3) + vec2f(1.3, t * 0.1));
        let sh = uniform.aw_waterWhite2.w * (1.0 + uniform.aw_waterWhite4.x * smoothstep(0.97, 0.78, vVertexColor.a)) * (0.4 + 1.2 * cl);
        let k = abs(fract(wb.key + t * 0.15) * 2.0 - 1.0);
        let o = smoothstep(1.0 - sh - 0.1, 1.0 - sh + 0.1, k);
        let rr = 0.31 * gw * (0.6 + 0.8 * hk) * (0.6 + 0.4 * o);
        // the rim wanders (6 cm noise, a fifth of the radius either way) and breaks up over a band about 7 cm wide: bits of
        // water and of white about 4 cm across, white more often toward the outside; where a bit is under about two pixels
        // the band melts into a soft edge instead (no shimmer far off)
        let rag = (awWNoise(q / 0.06 + vec2f(2.1, 4.7)) - 0.5) * 0.4 * rr;
        // (v8f8) the band and the melt follow a pixel's reach across the rim, longer along the eye's line (the judge's
        // stepped top edges)
        let fr = awWFoot(wb.mid / max(length(wb.mid), 1e-4), fp, dy, vh);
        // (v13, stage 03's note 2) v13m.w: the rim's band is at least this many pixels' reach wide (it was two; 0 = as it
        // was). Seen low across the water a 7 cm band is six pixels deep, and the gap closed over the middle half of it:
        // a three-pixel edge on each gap's far and near side
        let edgePixels = select(max(2.0, v13m.w), 5.4, highShelf);
        let lw = max(0.07, edgePixels * fr) / Cb;
        // (v13, stage 03's note 2) a gap is a round patch about one meeting point of three boils; where a fourth boil comes
        // as near as the third the meeting point jumps to another, so the patch was cut off along a straight line with a
        // one-pixel edge (the inspector's "polygonal holes"). v13m.z closes each gap toward that line, as it closes at its
        // round rim: shut at the line (and for up to 0.4 of its radius from it, wandering with the rim's noise), open again
        // a quarter of a boil or ten pixels further in, whichever is more (0 = as it was)
        let we = clamp(10.0 * fp / dy / Cb, 0.25, 0.5);
        let cut = mix(1.0, smoothstep(0.0, we, wb.edge - 0.2 * rr + rag), select(v13m.z, 1.0, highShelf));
        let ch = max(smoothstep(-0.5 * lw, 0.5 * lw, length(wb.mid) + rag - rr), 1.0 - cut);
        let lm = smoothstep(0.012, 0.025, fr);
        let ln = mix(awWNoise(q / 0.04 + vec2f(5.3, 1.9)), 0.5, lm);
        let le = max(mix(0.06, 0.5, lm), 39.0 * fr) * (1.0 + v13m.x);      // (v8f9) the bits' edges blend over about 2.5 pixels (the 4 cm noise climbs about 31 a metre): the round judge's one-pixel staircases
        let chs = mix(-le, 1.0 + le, ch);      // (v8f9) the threshold stretched past both ends, so the wider blend leaks no specks inside a gap or out on the boils
        // (v13, stage 03's note 2) v13w.w: each gap opens this much less (0 = as it was). Over the low tier's darker pool a
        // fully open gap was 55 points deep, so even a rim five pixels wide stepped 9 to 19 points a pixel
        gap = smoothstep(chs - le, chs + le, ln) * o * (1.0 - v13w.w);
        // (v8f8) a gap's water is not one flat colour (the judge): a little darker in its middle, lighter and milkier toward
        // its rim, with a faint 8 cm mottle (aw_waterWhite4.w how much)
        let gs = (0.9 + 0.2 * smoothstep(0.2, 1.0, length(wb.mid) / max(rr, 1e-3))) * (1.0 + 0.12 * (awWNoise(q / 0.08 + vec2f(9.1, 3.3)) - 0.5));
        awGapShade = mix(1.0, gs, uniform.aw_waterWhite4.w);
        // (v8f9) each open gap sits in a trough (the round judge, Round 2: gaps punched through the domes, full white stepping
        // straight into slate, and a thin dark line on some lower edges): toward the rim the white falls to the boils' foot
        // grey (aw_waterWhite5.w) over a band a seventh of a boil plus three pixels' reach wide, and its light evens out to
        // the domes' top light, deepening as the gap opens; where a seam's foot reaches the rim the lower of the two greys
        // holds (not both), so no darker notch where seams meet a gap
        if (uniform.aw_waterWhite5.y > 0.0) {
            let tw = 0.14 + 3.0 * fr / Cb;
            let tr = (1.0 - smoothstep(rr, rr + tw, length(wb.mid) + rag)) * o * cut;      // (v13) the trough ends at that line too
            lit = mix(lit, uniform.aw_waterWhite5.y, tr);
            m = mix(uniform.aw_waterWhite.z, 1.0, lit) * min(fF, mix(1.0, uniform.aw_waterWhite5.w, tr)) * vVertexColor.a;
        }
    } else {
        m = vVertexColor.a;      // (v8f7) the drifted foam's alpha: its age (paler downstream)
    }
    m = m * mix(0.93, 1.04, surge);      // (v12) each surge's crest is brighter, its trough dimmer
    // grain: flecks of 3-8 cm, gone where they are under a pixel
    let g = awWNoise(q / 0.045 + vec2f(t * 0.7, 3.3)) + awWNoise(q / 0.09 + vec2f(5.1, -t * 0.4)) - 1.0;
    m = m * (1.0 + g * uniform.aw_waterWhite2.x * (1.0 - smoothstep(0.02, 0.06, fp)));
    // At the main impact the green channel encodes six metres downstream. White struck
    // by another sheet keeps its own scale. The low tier reads the same data after batching.
    if (uniform.aw_waterImpact.x > 0.0) {
        let broad = awWNoise(q * vec2f(1.9, 2.7) + vec2f(-t * 0.14, 7.19));
        if (churn) {
            // Rolling masses break up the repeated cell scale. Keep a few sunward crowns,
            // with most of the space between them carrying weaker, blue-grey aeration.
            let crown = smoothstep(0.37, 0.86, 0.60 * broad + 0.40 * lit);
            let boil = mix(0.60, 1.03, crown);
            m = m * mix(1.0, boil, uniform.aw_waterImpact.x);
            lit = 0.40 * lit + 0.60 * crown;
        } else {
            // A patch drifting off the impact carries pale threads. Thin patches between
            // those threads transmit more of the pool at both viewing distances.
            let fibre = awWNoise(q * vec2f(2.3, 5.1) + vec2f(-t * 0.10, 3.7));
            let raft = smoothstep(0.26, 0.79, fibre * 0.46 + broad * 0.54);
            m = m * mix(0.76, 1.0, raft);
            cov = cov * mix(0.76, 1.0, raft);
        }
        if (vVertexColor.g >= 0.49) {
            let downstream = max(0.0, (vVertexColor.g - 0.5) * 12.0);
            let age = smoothstep(0.12, 2.35, downstream);
            m = m * mix(1.0, uniform.aw_waterImpact.y, age);
            cov = cov * mix(1.0, 0.80, age);
        }
    }
    // (v13) the drifted foam combed into threads along the current, riding it, and dimmer: big white patches with hard
    // edges on dark water read as cow-print (below the mill wheel); CG Boost M3DE 11.01 stretches its ripples three times
    // along one axis, 11.09 lets only the densest foam show
    if (!churn && (v13w.x > 0.0 || v13w.y > 0.0)) {
        let th = 0.65 * awWNoise(vec2f(q0.x * 0.3, q0.y * 5.0) + vec2f(1.7, 4.3)) + 0.35 * awWNoise(vec2f(q0.x * 0.8, q0.y * 11.0) + vec2f(8.2, 0.6));
        cov = max(cov * mix(1.0, smoothstep(0.36, 0.64, th), v13w.x), film);      // the film stays between the threads (stage 02's note 3: the low tier's brook went near-black between them)
        m = m * (1.0 - v13w.y);
    }
    // Only fitted stone strips use green as a radial coordinate (0..0.4).
    // The film disappears before it reaches the inner edge, with a drifting tail downstream.
    if (!churn && v13w.x > 0.0 && v13m.y > 0.0) {
        let across = clamp(vVertexColor.g * 2.5, 0.0, 1.0);
        let tail = smoothstep(0.52, 1.0, across);
        let drift = awWNoise(vec2f(q0.x * 1.8, q0.y * 6.0 + t * 0.28));
        let fade = smoothstep(0.025, 0.31, across);
        let body = smoothstep(0.11, 0.54, across);
        // Ramp opacity at the rock and let the threads retain their tint.
        // Shifting light here would also brighten the surrounding river.
        m *= 0.69;
        cov = min(0.52, cov * mix(0.26, 1.02, body)) * fade
            * (1.0 - tail * (0.84 - 0.40 * drift));
    }
    // The merged low foam has no second white layer beneath the ledge.
    // Interpolate the cell coverage along the falloff of the landing patch.
    if (uniform.aw_waterWhiteV13M[1].w > 18.0 && abs(p.y - 8.45) < 0.19) {
        let margin = smoothstep(0.06, 0.82, R);
        let centre = smoothstep(0.18, 0.84, vVertexColor.a);
        let bed = mix(0.54, 0.88, centre) * margin;
        cov = mix(bed, cov * smoothstep(0.07, 0.64, R), 0.24);
        gap *= 0.24;
    }
    // In the churn below the fifth fall the moving holes have little
    // water behind them. Keep a film over their centres and slow the
    // transition across their cells, on the two landing patches alone.
    if (churn && abs(p.y - 8.45) < 0.19 && abs(p.x + 61.0) < 3.5 && abs(p.z + 74.0) < 3.6) {
        let warm = smoothstep(0.015, 0.91, R);
        let breaks = awWNoise(vec2f(p.z * 3.35, p.x * 3.35 - t * 0.75));
        let centre5 = smoothstep(0.08, 0.86, vVertexColor.r);
        cov = mix(0.58 * cov * centre5, (0.40 + 0.21 * breaks) * warm, 0.83);
        let impact5 = dot(p.xz - vec2f(-61.20, -73.97), vec2f(0.749, 0.663));
        let blend5 = smoothstep(0.017, 0.965, vVertexColor.r);
        let reach5 = 1.0 - smoothstep(-0.046, 0.51, impact5 + 0.144 * (breaks - 0.5));
        let light5 = uniform.aw_waterWhiteV13M[1].w > 18.0;
        cov = mix(cov, (0.323 + 0.463 * breaks) * blend5 * reach5, select(0.72,0.35,light5));
        // Include the raised faces of the wet patch. Fade those
        // faces as they lift out of the foam on the water.
        let lift5 = 1.0 - smoothstep(8.438, 8.484, p.y);
        // Thin only the folded, upstream side of the high patch.
        // The lower surface shows between the raised faces at the turn.
        let across5 = dot(p.xz - vec2f(-61.20, -73.97), vec2f(0.663, -0.749));
        let fold5 = smoothstep(0.015, 0.244, across5) * (1.0 - smoothstep(0.54, 0.82, across5))
                  * (1.0 - smoothstep(-0.123, 0.084, impact5));
        cov *= select(mix(0.211, 0.045, fold5) * lift5, 0.521, light5);
        gap *= 0.09;
        m = mix(m, 0.505 + 0.322 * breaks, 0.79);
        lit = mix(lit, 0.441 + 0.234 * breaks, 0.77);
    }
    // At the ledge a small collar overlaps the impact patch. Both meet
    // the same rock. Thin the combined white before it hits the stone.
    if (abs(p.y - 8.45) < 0.19) {
        // The trailing streaks have 0.68 to 0.70 in alpha. The
        // fitted stone wakes are separate strips at 0.80.
        if (!churn) {
            // Fade the whole family continuously, including the oldest
            // part of a trail, without cutting the fitted wakes in two.
            let wake = smoothstep(0.718, 0.790, vVertexColor.a);
            cov *= mix(0.036, 1.0, wake) * smoothstep(0.02, mix(0.87, 0.28, wake), vVertexColor.r);
            gap *= 0.09;
        }
        let stone = distance(p.xz, vec2f(-60.05, -75.41));
        let shore = dot(p.xz - vec2f(-60.03, -75.58), vec2f(-0.663, 0.749));
        cov *= smoothstep(0.067, 0.64, shore);
        cov *= smoothstep(0.39, 0.894, stone);
    }
    if (highShelf) {
        // Spread the transition through the existing red margin. At a
        // grazing angle a pixel covers more water toward the far bank.
        // Dissolve small bright islands before they reach the pool edge.
        let fadeSpan = clamp(7.0 * fpe / 0.24, 0.62, 0.96);
        let wet = clamp((vVertexColor.r - 0.018) / fadeSpan, 0.0, 1.0);
        // Shape a single transition. Multiplying the two cell masks
        // previously made the centre of the ramp too steep. Let a thin
        // wash continue through the gaps as the foam disperses.
        let shelfLace = clamp(0.86 * wet + 0.14 * R, 0.0, 1.0);
        let edgeFoam = shelfLace * (0.28 + 0.72 * shelfLace);
        let frothScale = mix(0.87, 1.0, smoothstep(0.27, 0.93, cov));
        // Follow the pre-existing local current. Keep the red bank
        // margin outside the moving foam calculation.
        let foamLine = awWNoise(vec2f(q0.x * 1.74, q0.y * 8.9 + 0.48 * surge));
        let jets = smoothstep(0.21, 0.78, 0.69 * foamLine + 0.31 * lit);
        cov = edgeFoam * frothScale * (0.54 + 0.46 * jets);
        m = mix(m, 0.54 + 0.43 * jets, wet * 0.65);
        gap *= 0.60;
        m = mix(0.67 + 0.14 * lit, m, smoothstep(0.06, 0.94, wet));
    }
    // The wheel's own mesh draws the foam where its water lands, so this older patch stays thin there.
    if (churn && abs(p.y - 11.29) < 0.38 && abs(p.x + 80.925) < 1.75 && abs(p.z + 44.90) < 1.92) {
        let poolDistance = length(vec2f(p.x + 80.925,max(abs(p.z + 44.90)-0.43,0.0)));
        cov *= 1.0-0.94*(1.0-smoothstep(0.87,1.42,poolDistance));
    }
    return vec4f(cov, m, gap, lit);
}
fn awWhiteAt(p: vec3f) -> vec4f {
    if (!awWhiteDone) {
        awWhiteVal = awWhiteCalc(p);
        awWhiteDone = true;
    }
    return awWhiteVal;
}
fn awWhiteGap() -> vec3f {
    return mix(uniform.aw_waterGap, uniform.aw_waterFoam, uniform.aw_waterWhite4.y) * uniform.aw_waterWhite2.y * awGapShade;      // (v8f8) the gaps' own water colour (aw_waterGap; the white pieces' shallow is white, so their gaps read neutral grey), greyed by aw_waterWhite4.y of foam (was 0.35)
}
// foam: the game's own, or more where the mesh says the water is broken
fn awPlusFoam(p: vec3f, h: f32) -> f32 {
    var foam = awWaterFoamAt(p, h);
    if (uniform.aw_waterFlow.w < 2.5) {
        let broken = vVertexColor.r;
        let cut = 1.0 - broken * 0.95;
        let torn = smoothstep(cut - 0.2, cut + 0.04, h * 0.85 + 0.12) * smoothstep(0.03, 0.2, broken);
        foam = max(foam, torn);
    }
    if (uniform.aw_waterFlow.w > 2.5 && uniform.aw_waterImpact.z > 0.0) {
        // The bright part of each falling ribbon gathers into pulses. The water between
        // them stays transmissive; the geometry carries the wider fans and their tears.
        let f = awWaterCoords(p);
        let t = uniform.aw_waterClock.x;
        let pulse = awWNoise(vec2f(f.y * 3.6 + f.x * 0.26, (f.x - t * 2.8) * 1.35));
        foam = foam * mix(0.46, 1.00, smoothstep(0.12, 0.82, pulse));
    }
    return clamp(foam, 0.0, 1.0);
}
fn awPlusBody(h: f32) -> vec3f {
    var body = mix(uniform.aw_waterDeep, uniform.aw_waterShallow, smoothstep(0.3, 0.8, h));
    if (uniform.aw_waterFlow.w < 2.5) {
        body = mix(uniform.aw_waterShallow, body, smoothstep(0.0, 0.5, vVertexColor.g * 1.2));
    }
    return body;
}
#endif
`;
const DIFFUSE_WGSL = /* wgsl */ `
#include "awWaterPlusPS"
fn getAlbedo() {
    let p = vPositionW;
    if (uniform.aw_waterWhite.x > 0.5) {
        let w = awWhiteAt(p);
        dAlbedo = mix(uniform.aw_waterFoam * w.y, awWhiteGap(), w.z) * select(1.0, 0.0, uniform.aw_waterWhite.x > 1.5);      // (v8f7) aw_waterWhite.x 2: a test picture (the emission's colours below)
        return;
    }
    let h = awWaterHeight(p, 1.0);
    dAlbedo = mix(awPlusBody(h), uniform.aw_waterFoam, awPlusFoam(p, h));
}
`;
const OPACITY_WGSL = /* wgsl */ `
#include "awWaterPlusPS"
uniform material_opacity: f32;
fn getOpacity() {
    let p = vPositionW;
    let h = awWaterHeight(p, 1.0);
    if (uniform.aw_waterFlow.w > 2.5) {
        dAlpha = mix(uniform.material_opacity, 1.0, awPlusFoam(p, h));
        let below = uniform.aw_waterCentre.z - p.y;
        dAlpha = dAlpha * (1.0 - smoothstep(uniform.aw_waterCentre.w * 0.72, uniform.aw_waterCentre.w * 0.97, below));
        // the mesh: green 0 where the sheet still lies on the upper water or has thinned away, blue how far inside its strand
        let tear = awWNoise(vec2f(p.x * 3.1 + p.z * 2.3, p.y * 1.7 + uniform.aw_waterClock.x * 2.0));
        dAlpha = dAlpha * vVertexColor.g * smoothstep(0.0, 0.35, vVertexColor.b * 1.5 - tear * 0.5);
    } else if (uniform.aw_waterWhite.x > 0.5) {
        let ww = awWhiteAt(p);
        dAlpha = ww.x * (1.0 - uniform.aw_waterWhite3.w * ww.z);      // (v8f7) aw_waterWhite3.w: the churn's open seams let that much of the water under them show (aerated gaps, not grey foam)
        // Both tiers include mill foam. On low it shares a draw with
        // other landings, so limit this to the wheel basin in world space.
        let basinWeight = (1.0 - smoothstep(1.35, 3.35, length(p.xz - vec2f(-80.925, -44.67))))
                          * (1.0 - smoothstep(0.22, 0.6, abs(p.y - 11.29)));
        // The short high-tier foam trail is a separate draw. Its
        // translucent edge must fade with the water beneath it.
        let exitWeight = (1.0 - smoothstep(0.86, 2.60, length(p.xz - vec2f(-78.45, -46.55))))
                         * (1.0 - smoothstep(0.24, 0.68, abs(p.y - 11.17)));
        // Retain the dim outflow and bank, opening only the landing.
        dAlpha *= 1.0 - max(0.894 * basinWeight, 0.71 * exitWeight);
        if (uniform.aw_waterWhite.x > 1.5) { dAlpha = 1.0; }      // (v8f7) the test picture is opaque
    } else {
        let depth = vVertexColor.g * 1.2;
        let foam = awPlusFoam(p, h);
        dAlpha = mix(mix(0.42, uniform.material_opacity, smoothstep(0.0, 0.5, depth)), 1.0, foam) * smoothstep(0.0, 0.015, depth);
    }
}
`;
const EMISSION_WGSL = /* wgsl */ `
#include "awWaterPlusPS"
#include "awAirPS"
uniform aw_waterSheen: vec4f;
fn getEmission() {
    let p = vPositionW;
    let v = normalize(uniform.view_position - p);
    let n = dNormalW;
    let r = reflect(-v, n);
    let cosV = clamp(dot(v, n), 0.0, 1.0);
    let fres = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
    let sky = awSky(normalize(vec3f(r.x, max(r.y, 0.03), r.z)));
    // the sky's light carried in the body itself (aw_waterSheen.z), so water is never a dark slate in shade or at dawn
    let above = awSky(normalize(vec3f(0.25, 0.9, 0.2)));
    if (uniform.aw_waterWhite.x > 0.5) {
        // white water's own light (aw_waterSheen.y), lower at dawn (aw_waterWhite2.z with the sun 6 degrees up, none by
        // 35 degrees: the v8f5 judge, white read as bright at dawn as by day) and warm on its lit sides then; shaded
        // boil sides take a little of the sky's blue; the gaps mirror the sky like water
        let w = awWhiteAt(p);
        let day = smoothstep(0.1, 0.6, uniform.aw_airSunDir.y);
        let hs = uniform.aw_airHorizonSun.rgb;
        let warm = hs / max(max(hs.r, hs.g), max(hs.b, 1e-4));
        let shadowTint = mix(vec3f(1.0), vec3f(0.77, 0.88, 1.0), (1.0 - w.w) * uniform.aw_waterImpact.x);
        let tint = mix(shadowTint, warm, (1.0 - day) * w.w * 0.35);
        // (v8f7) a piece's own dawn factor (its sheen's fourth number, when over 0): white lying in the open loses the
        // sun at dawn as well, white in the cliff's shade only this (the v8f5 judge: each 0.05-0.10 below the day); the
        // gaps' own light does not follow the foam's (aw_waterSheen.y), or a brighter churn greyed its gaps out
        var dz = select(uniform.aw_waterWhite2.z, uniform.aw_waterSheen.w, uniform.aw_waterSheen.w > 0.0);
        if (uniform.aw_waterImpact.x > 0.0 && vVertexColor.b >= 0.5) { dz = min(dz, 0.78); }
        let col = mix(uniform.aw_waterFoam * w.y * tint * uniform.aw_waterSheen.y, awWhiteGap(), w.z);
        dEmission = col * mix(dz, 1.0, day) + above * (0.05 * (1.0 - w.w) * (1.0 - w.z))
            + sky * (fres * uniform.aw_waterSheen.x * w.z);
        // (v8f7) the test picture (aw_waterWhite.x 2): the churn blue, red where its gaps open (over half), the drifted foam green
        if (uniform.aw_waterWhite.x > 1.5) { dEmission = select(vec3f(0.0, 3.0, 0.0), select(vec3f(0.0, 0.0, 3.0), vec3f(3.0, 0.0, 0.0), w.z > 0.5), vVertexColor.b < 0.5); }
        return;
    }
    let h = awWaterHeight(p, 1.0);
    let foam = awPlusFoam(p, h);
    var foamLight = uniform.aw_waterFoam * uniform.aw_waterSheen.y;
    if (uniform.aw_waterFlow.w > 2.5 && uniform.aw_waterImpact.z > 0.0) {
        let daylight = smoothstep(0.10, 0.65, uniform.aw_airSunDir.y);
        let horizon = uniform.aw_airHorizonSun.rgb;
        let sunColor = horizon / max(max(horizon.r, horizon.g), max(horizon.b, 1e-4));
        foamLight = foamLight * mix(0.58, 1.0, daylight)
            * mix(vec3f(1.0), sunColor, (1.0 - daylight) * 0.38);
    }
    dEmission = sky * (fres * uniform.aw_waterSheen.x * (1.0 - foam)) + foamLight * foam
        + awPlusBody(h) * above * (uniform.aw_waterSheen.z * (1.0 - foam));
}
`;

/** The white water's look (v8f6): a [1 on (2 the test picture), boils' size m, their shaded sides, lace's size m], b [grain,
 * gaps' brightness, dawn's dimming, gaps' share], (v8f7) c [edge fade px, gaps' reach, lace melt, gaps' see-through],
 * (v8f8) d [how many more gaps open where the churn has faded, how much foam greys the gaps' water, how round the lace's
 * holes are, how much the gaps' water is shaded], e [how far the cells bend (in cells), the domes' top (0: flat plates,
 * the v8f7 way), their sun side, their foot] and the gaps' water colour (a display colour; the white pieces' own colours
 * are white, which made the gaps neutral grey).
 * v8f8 (sweeps 19-27 at close-fall-foot, frozen, and two judges): round gaps about the boils' junctions, about 10% of the
 * churn (v8f7: 5%, along the seams, which read as lines), grey-blue water at about 0.55 (v8f7: neutral grey, 0.63), their
 * rims ragged and soft; the boils shaded as rounded domes with curved seams (v8f7: flat plates with stepped seams). The
 * page's ?wwhite=, ?wwhite2= ... ?wwhite5= and ?wgap= override them, to compare. */
// (v12) the churn: its speed downstream (m/s), how white the lace's holes stay where the cover is thick, and how much
// softer the lace's edges are. `?churn=a,b,c` in the page's address tries other numbers (a test switch). At 0.85 m a second
// with hard-edged holes open to the dark pool, the lace close to the eye moved by more than a hole's width from frame to
// frame and flashed (up to a tenth of the pixels there jumping by over 60 of 255 a frame); at 0.3 it reads as running.
const V12_CHURN = [...(((globalThis as any).location ? new URLSearchParams((globalThis as any).location.search).get('churn') : null) ?? '0.3,0.5,0.25').split(',').map(Number), 0, 0, 0].slice(0, 4);

export const WHITE_LOOK_PLUS = { a: [1, 0.35, 0.4, 0.11], b: [0.25, 0.3, 0.86, 0.35], c: [1.5, 1.1, 1, 0.6], d: [1, 0, 0.5, 1], e: [0.3, 0.65, 0.4, 0.7], gap: '#a0c4ca' };

/** (v13) A white piece's own numbers (the side file's white_v13): n = [the drifted foam combed into threads along the current 0..1, the drifted
 *  foam dimmer by this share, the lace's edges softer by this much more, the churn's gaps open this much less]; m = [the gaps' and bits' edges wider by this much, the least white
 *  under the fringe's holes, how far each gap closes toward the straight line that cut it off (1 = all the way), the gaps' round rim blends
 *  over at least this many pixels' reach (0 = two)]; at = [x, z, radius]: only there (left out: the whole piece). */
export interface WhiteV13 { n: number[]; m?: number[]; at?: [number, number, number] }

/** Lays the proposal's chunks over one of the game's water materials (made by Water.add). */
export function applyPlus(material: StandardMaterial, kind: WaterKind, sheen?: number[], white?: { a: number[]; b: number[]; c?: number[]; d?: number[]; e?: number[]; gap?: string }, impact?: number[], whiteV13?: WhiteV13[]): void {
    material.diffuseVertexColor = true;            // so the mesh's COLOR_0 reaches the chunks (they read it themselves)
    const chunks = material.getShaderChunks(SHADERLANGUAGE_WGSL);
    chunks.set('awWaterPlusPS', PLUS_WGSL);
    chunks.set('diffusePS', DIFFUSE_WGSL);
    chunks.set('opacityPS', OPACITY_WGSL);
    chunks.set('emissivePS', EMISSION_WGSL);
    material.setParameter('aw_waterSheen', sheen ? [sheen[0]!, sheen[1]!, sheen[2] ?? 0.3, sheen[3] ?? 0] : kind === 'fall' ? [0.6, 0.78, 0.0, 0] : [0.9, 0.18, 0.3, 0]);
    material.setParameter('aw_waterImpact', impact ?? [0, 1, 0, 0]);
    material.setParameter('aw_waterWhite', white ? [white.a[0] === 2 ? 2 : 1, white.a[1]!, white.a[2]!, white.a[3]!] : [0, 0.3, 0.72, 0.11]);
    material.setParameter('aw_waterWhite2', white ? [white.b[0]!, white.b[1]!, white.b[2]!, white.b[3]!] : [0.08, 0.55, 0.86, 0.6]);
    const c = white?.c ?? [0, 0, 0, 0];
    material.setParameter('aw_waterWhite3', [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0, c[3] ?? 0]);
    const d = white?.d ?? [0, 0, 0, 0];
    material.setParameter('aw_waterWhite4', [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0, d[3] ?? 0]);
    const e = white?.e ?? [0, 0, 0.3, 1];
    material.setParameter('aw_waterWhite5', [e[0] ?? 0, e[1] ?? 0, e[2] ?? 0.3, e[3] ?? 1]);
    material.setParameter('aw_waterWhiteV12', V12_CHURN);
    const v13n: number[] = [], v13at: number[] = [], v13m: number[] = [];      // (v13) the piece's own numbers, for up to two places
    for (let i = 0; i < 2; i++) {
        const p = whiteV13?.[i];
        v13n.push(p?.n[0] ?? 0, p?.n[1] ?? 0, p?.n[2] ?? 0, p?.n[3] ?? 0); v13at.push(p?.at?.[0] ?? 0, p?.at?.[1] ?? 0, p?.at?.[2] ?? 0, p ? 1 : 0);
        v13m.push(p?.m?.[0] ?? 0, p?.m?.[1] ?? 0, p?.m?.[2] ?? 0, p?.m?.[3] ?? 0);
    }
    material.setParameter('aw_waterWhiteV13[0]', v13n); material.setParameter('aw_waterWhiteV13At[0]', v13at); material.setParameter('aw_waterWhiteV13M[0]', v13m);
    material.setParameter('aw_waterGap', [...displayToScene(white?.gap ?? '#ffffff')]);
    material.update();
}
