// water-pour.ts (v13, job water-v13, 10 December; v12's file with the changes marked "(v13)"): falling water that pours.
//
// The game's own fall shader (src/world/water/water.ts, kind 'fall') draws a noise fixed in the world, stretched fourteen
// times along the fall and slid down at one speed. Nothing in it lies across the flow, so the eye (and a measure) has
// nothing to follow: the art director measured 0.00 to 0.03 pixels a frame on every short fall, and no speeding up on
// the long one. This file draws the fall another way, in the page's own code (the game's code is not edited):
//
//   - every point of a fall mesh knows how far the water has dropped since its own lip (TEXCOORD_1.x, baked by
//     v13/src/pour_bake.py). From that, the speed there (v = sqrt(v0^2 + 2 g drop), settling at vt on a long fall) and
//     the time since the water left the lip. The pattern is drawn at (across, that time minus the clock): each lump
//     belongs to one bit of water and stays with it, so it races down, speeds up and stretches as the water does.
//   - the sheet is whole and glassy for a moment under the lip, then breaks white; the same water going faster is
//     thinner, so it opens into ropes with gaps, more at a strand's sides (COLOR_0 red) and toward the foot. Its sides
//     fray away before the mesh's own edge, and inside the white, brighter and dimmer lumps ride down as well.
//   - a long fall (foot < 1) frays away to nothing before its lower end; a veil (mist 1) is all soft mist.
//
// THE GAME FILES, THE SIDE FILE AND THIS CODE ARE ONE SET: applyPour() reads version 12's point data on fall meshes
// (TEXCOORD_1 = drop, across; COLOR_0 = side, top, strand, way down) and the side file's "pour" numbers.
//
// Use: after Water.add('fall', ...), call applyPour(device, piece.material, entry.pour). It replaces all five of the material's
// water chunks, so applyPlus() is not used on a fall that pours.
import { ADDRESS_REPEAT, CULLFACE_BACK, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, PIXELFORMAT_RGBA8, SHADERLANGUAGE_WGSL, Texture, type GraphicsDevice, type StandardMaterial } from 'playcanvas';
import { FOAM_TALL, FOAM_WIDE, paintFoam } from './water-paint.ts';

export interface PourOptions {
    g?: number;         // m/s2: how fast the fall gathers speed
    v0?: number;        // m/s at the lip
    vt?: number;        // m/s the fall settles at (air drag on a long fall); 0 = none
    foot?: number;      // the share of the way down where the fall starts thinning out to nothing (1 = never)
    mist?: number;      // 0 a sheet of water .. 1 a veil of mist
    size?: number;      // how big the ropes and lumps are (1 = the cascade's falls)
    glassy?: number;    // seconds after the lip that the sheet stays smooth
    glass?: [number, number, number];      // the smooth sheet's colour (linear)
    glassAlpha?: number;
    step?: number;      // a wheel's buckets: metres from board to board along the water's way (0 = none)
    stepAt?: number;    // metres along where the first board is (set it from the wheel's angle each frame if the wheel turns)
    stepEnd?: number;   // metres along where the boards end
    notch?: number;      // how deep the lip's rounded notches cut (0..1 of the mesh's top stretch, COLOR_0 green); under 0 or left out: the first way, a ragged first row
    notchFreq?: number;  // about how many notches a metre across
    boost?: number;      // 0..1: the lumps riding down open more of the gaps and shade deeper, so a fall shows its speed from far off
    alpha?: number;      // the whole fall's see-through (1 = none)
    back?: number;       // 0..1: a wheel's buckets: the smooth sheet's colour stands in the gaps of the white at this opacity (0 = gaps are gaps)
    spray?: number;      // 0..1: water thrown up where a fall lands, in drops from the start (the mesh's "drop" is then the seconds since it left the surface)
    lift?: number;      // how much brighter the lower part glows (a long fall against bright cloud)
    fray?: number;      // how far in the ragged sides reach (1 = the usual, 0 = straight sides)
    full?: number;      // how much of the sheet stays whole as it speeds up (0 = it thins into ropes and gaps, 1 = it stays a full sheet)
    mistFrom?: number;  // 1 = the mesh's strands numbered over 0.5 (COLOR_0 blue) are drawn as mist (a fall and its veil in one mesh)
    lip?: number;        // (v12, stage 01c) 0..1: the stream runs up to the lip as a clear sheet this opaque, on the mesh's rows above the lip (their drop is under 0: minus the metres still to go); 0 = none
    lipReach?: number;   // metres that clear sheet reaches up the stream (the mesh's apron is as long)
    lipEnd?: number;     // seconds below the lip by which the clear sheet has gone (the white has taken over)
    stretch?: number;    // how much longer the lumps, beads and streaks are drawn along the fall (1 = as they were)
    oneSided?: number;   // 1: only the fall's outer face is drawn (from up the stream the falling sheet showed through the pool's water as white tabs)
    crest?: number;      // (v13) 0..1: the smooth sheet over and under the lip is drawn as a bright crest of pale water (0 = as glass, which the island's shade leaves near black on the long fall)
    upFrom?: number;     // (v13, stage 02's note 5) above this height in the world a piece has other numbers: its opacity upAlpha, its spray upSpray, and no dim
    upAlpha?: number;    //   (the wheel's curtains: bright and whole while the buckets hold their water, dimmer and broken up once it has left the wheel)
    upSpray?: number;
    lumpBelow?: number;  // (v13) ... and only below this height in the world (the low tier's falls are one mesh: the big fall is its lowest part); not given: everywhere
    lump?: number;       // (v13) the lumps' contrast (1 = as it was): lower it on a fall whose ropes swing too far between grey and white (it cuts how far they open the sheet and their share of its shade)
    shadeMin?: number;   // (v13, stage 03's note 3) 0..1: the least the white's shade falls to, where the lumps' contrast number applies (0 = as it was)
    turnOver?: number;   // reach of the flowing bend, only the broad ledge of the fifth fall
    above?: number;      // (job water v13b, the lead's note of 11 December) 0..1: where the eye is over the lip and looks down on it, the fall's see-through top draws as clear water, so the drop's bare ground does not show as a band under the lip (0 = as it was)
    swayCut?: number;    // (v13, stage 03's note 3) 0..1: the share of the ropes' sideways sway taken away, where the lumps' contrast number applies (0 = as it was)
    vary?: number;       // (v13) 0..1: how much the lumps' length differs from lane to lane (0 = one length across the fall)
    dim?: number;        // (v13) 0..1: how much less bright the white water is (its hue is kept)
    veilTurn?: number;   // (v13) 1 = the mist (a veil, or the strands numbered over 0.5) fades out as the camera comes edge-on to it, so a fall and its veil never show as two lines
    veilWith?: number;   // (v13) the strand number (COLOR_0 blue) whose pattern the mist reads, so a veil lying over its sheet thickens the sheet's own lumps instead of filling its gaps; left out = the mist's own pattern
    veilShade?: number;  // (v13) 0..1: how much of its pattern's light and dark the mist carries (0 = one flat white, as before): with veilWith, a veil over its sheet then keeps the sheet's travelling marks
    sideSoft?: number;   // (v13, stage 01's note 2) the share of its side band (COLOR_0 red: 0 at the mesh's edge) over which a sheet's sides thin out, from the lip all the way down (0 = as before: hard sides until the sheet opens)
    veilFillIn?: number; // (v13, stage 01's note 1) 0..1: how much of that fill reaches the veil's middle too (0 = none: it fills in only toward its sides), so no lane between two ropes shows the dark cliff
    veilFill?: number;   // (v13, stage 01's note 1) the mist's opacity where it fills in toward its sides (0 = it doesn't): there the veil is a soft, nearly even cover instead of the pattern it reads with veilWith, so a rope at the sheet's side no longer stands apart from the fall
    crestWave?: number;  // (v13, stage 01's note 4) 0..1: how uneven the crest's start up the stream is (0 = one straight line across; 0.5 = it starts anywhere from 0.9 down to 0.4 of the lip's reach)
    crestLight?: number; // (v13, stage 01's note 4) how bright the crest is (left out = 0.72, as it was: dimmer than the white below it)
    wheel?: [number, number, number];          // (v13) water riding on the turning mill wheel: the axle's height and z, the water's metres from the axle
    froth?: number;      // (v13, stage 02b's note 1) that wheel's buckets spilling over: how white the froth is that pours over each board and down its bay (0 = none)
    frothReach?: number; // (v13) how far down the bay the froth's tongues run, as a share of the bay (each tongue runs its own way: from about a third of this to a third more)
    frothPile?: number;  // (v13) 0..1: the froth piled up against the next board
    frothWhite?: number; // (v13) the froth's own whiteness, as a share of the brightest white (1 = as bright as a fall's crests): lower is dimmer, the same hue
    wet?: [number, number, number, number];    // (v13) where that wheel is wet, degrees from the top where the point is now: from, fading in over, to, fading out over
}

export const POUR_WGSL = /* wgsl */ `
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
uniform aw_waterDeep: vec3f;
uniform aw_waterShallow: vec3f;
uniform aw_waterFoam: vec3f;
uniform aw_pour: vec4f;          // g, v0, vt, size
uniform aw_pourLook: vec4f;      // foot, mist, glassy seconds, the smooth sheet's opacity
uniform aw_pourGlass: vec4f;     // the smooth sheet's colour
uniform aw_pourStep: vec4f;      // a wheel's buckets: metres from board to board (0 = none), where the first board is, where the boards end; and spray (0..1: in drops from the start)
uniform aw_pourTop: vec4f;       // notch (under 0: the first way), notches a metre, boost, the whole fall's see-through
uniform aw_pourMore: vec4f;      // lift (how much brighter the lower part glows), fray (how far in the ragged sides reach, 0 = straight sides), mistFrom (1 = strands numbered over 0.5 are mist), full (how much of the sheet stays whole as it speeds up)
uniform aw_pourNew: vec4f;       // (v13) crest (the smooth sheet at the lip drawn bright), the lumps' contrast (1 = as it was), how much the lumps' length differs by lane, how much dimmer the white is
uniform aw_pourNew2: vec4f;      // (v13) 1 = mist fades out edge-on; the strand whose pattern the mist reads (-1 = its own); how much of that pattern's light and dark the mist carries (0 = one flat white); how much of the mist's fill reaches its middle (0 = only toward its sides)
uniform aw_pourNew4: vec4f;      // (v13) the height in the world below which the lumps' contrast number applies (1e6: everywhere); the height above which the piece has its upper numbers (1e6: nowhere), its opacity there, its spray there
uniform aw_pourNew3: vec4f;      // (v13, stage 01's notes) the share of the side band a sheet's sides thin out over (0 = hard until it opens); the mist's opacity where it fills in toward its sides (0 = it doesn't); how uneven the crest's start is; how bright the crest is
uniform aw_wheel: vec4f;         // (v13) water riding on the turning mill wheel: 1 = on, the axle's height and z, the water's metres from the axle
uniform aw_wheel2: vec4f;        // (v13) where the wheel is wet, in degrees from the top where the point is now: from, fading in over, to, fading out over
uniform aw_wheel3: vec4f;        // (v13) froth spilling over that wheel's boards: how white, how far down the bay (a share of it), how much piles against the next board, the froth's own whiteness
uniform aw_pourNew5: vec4f;      // (v13, stage 03's note 3) the least the white's shade falls to, where the lumps' contrast number applies (0 = as it was: all the way down to the shade colour); y the share of the ropes' sideways sway taken away there (0 = as it was); z short-fall coverage, w length factor on the fifth bend
uniform aw_pourLip: vec4f;       // the clear sheet at the lip: its opacity (0 = none), metres it reaches up the stream, seconds below the lip where it ends; and how much longer the lumps are drawn
// The mill wheel's foam, painted at load (water-paint.ts): the picture keeps the square root of a quarter of the thickness.
var aw_foamPaint: texture_2d<f32>;
var aw_foamPaintSampler: sampler;
fn awFoam(p: vec2f, lod: f32) -> vec4f {
    var c: vec4f = textureSampleLevel(aw_foamPaint, aw_foamPaintSampler, p, lod);
    return 4.0 * c * c;
}
fn awStroke(p: vec2f, lod: f32) -> f32 { return dot(awFoam(p, lod), vec4f(1.0, 0.6, 0.0, 0.0)); }
fn awFroth(p: vec2f, lod: f32) -> f32 { return awFoam(p, lod).z; }
fn awSheet(p: vec2f, lod: f32) -> f32 { return awFoam(p, lod).w; }
// One stream of the wheel's last fall: a soft band that sways, swells and thins with the water it was born with.
fn awStream(x: f32, born: f32, seed: f32, wide: f32) -> f32 {
    let swayS = awWNoise(vec2f(4.1 * born + seed, seed));
    let swellS = awWNoise(vec2f(8.4 * born + 2.0 * seed, 7.0 + seed));
    let offS = (x - 0.126 * (swayS - 0.5)) / (wide * (0.48 + 1.08 * swellS));
    return (0.24 + 1.42 * swellS) * exp(-offS * offS);
}
var<private> awPDone: bool = false;
var<private> awPlungeCool: f32 = 0.0;
var<private> awMillShade: f32 = 0.0;
var<private> awPaddleFoam: f32 = 0.0;
var<private> awFootLight: f32 = 0.0;
var<private> awDeepShade: f32 = 0.0;
var<private> awFarLanes: vec2f = vec2f(0.0);
var<private> awPlungeSpray: f32 = 0.0;
#ifdef AW_TWIN
var<private> awTwin: f32 = 0.0;      // 1 on the low file's last fall
var<private> awGap: f32 = 0.0;      // and 1 inside its middle sheet, where an open gap has ropes on both sides and only rock behind
#endif
var<private> awPOut: vec4f = vec4f(0.0);
// the fall at this pixel: x how white (0 the smooth sheet .. 1 broken water), y how bright the white is (0 thin and
// blue-grey .. 1 a rope's bright core), z how much of the pixel it covers (alpha), w the lower part's lift
fn awPour() -> vec4f {
    let pxWorld = length(fwidth(vPositionW));      // taken before any branch (WGSL allows a screen slope only there)
    let pxAcross = fwidth(vUv1.y);      // (v13) where a fall's pattern fans out with the water (the long fall's top) a pixel covers more of the pattern than its size in metres says
    if (awPDone) { return awPOut; }
    awPDone = true;
    let g = max(uniform.aw_pour.x, 0.1);
    let v0 = max(uniform.aw_pour.y, 0.05);
    let vt = uniform.aw_pour.z;
    let size = max(uniform.aw_pour.w, 0.05);
    let foot = uniform.aw_pourLook.x;
    let glassy = max(uniform.aw_pourLook.z, 0.01);
    let heRaw = vUv1.x;      // under 0 on the lip's apron: minus the metres still to go to the lip
    let he = max(heRaw, 0.0);
    // (v13) water riding on the turning mill wheel: the mesh turns with the wheel (its drop is metres round the rim, its COLOR_0 alpha
    // how far along its bay), and where it is wet is read from where the point is now, so the wet place stays still
    let ring = uniform.aw_wheel.x > 0.5;
    var wetRing = 1.0;
    var heWorld = 0.0;
    if (ring) {
        let wa = degrees(atan2(vPositionW.z - uniform.aw_wheel.z, vPositionW.y - uniform.aw_wheel.y));
        wetRing = clamp(min((wa - uniform.aw_wheel2.x) / max(uniform.aw_wheel2.y, 0.01), (uniform.aw_wheel2.z - wa) / max(uniform.aw_wheel2.w, 0.01)), 0.0, 1.0);
        heWorld = max(radians(wa - uniform.aw_wheel2.x) * uniform.aw_wheel.w, 0.0);
    }
    let side = clamp(vVertexColor.r, 0.0, 1.0);
    let top = clamp(vVertexColor.g, 0.0, 1.0) * wetRing;
#ifdef AW_TWIN
    // (v13b, stage 03ze) the low file stores its last fall as the same three strands as the high file, with the same metres along and
    // across at every point, but each strand carries another number, and the pattern is looked up by that number. These are the high
    // strands' numbers, so both files draw the same ropes in the same places. Only water.lite.falls is drawn out by more than 2.5.
    let tagOwn = vVertexColor.b;
    let twinA = 1.0 - step(0.0005, abs(tagOwn - 0.26161593));
    let twinB = 1.0 - step(0.0005, abs(tagOwn - 0.49767300));
    let twinC = 1.0 - step(0.0005, abs(tagOwn - 0.11570916));
    let twin = select(0.0, twinA + twinB + twinC, uniform.aw_pourLip.w > 2.5);
    awTwin = twin;
    // (stage 03zg) seen from the crossing, the rock beside the grey stone's lower end lies in this sheet's empty margin. There the gaps' light
    // starts to fade later. Close to, and from the stones, it fades slowly everywhere: that rock stands open, and more light shows as a band
    let awEye = length(uniform.view_position - vPositionW);
    let awLate = smoothstep(1.8, 2.0, vPositionW.y) * (1.0 - smoothstep(2.25, 2.45, vPositionW.y)) * smoothstep(5.0, 10.0, awEye) * (1.0 - smoothstep(14.0, 16.5, awEye));
    awGap = twin * twinB * smoothstep(20.2, 20.6, vUv1.y) * (1.0 - clamp((vUv1.y - 22.6 - 0.2 * awLate) * mix(1.8571, 4.3333, awLate), 0.0, 1.0)) * smoothstep(0.0, 0.5, heRaw) * smoothstep(0.9, 1.5, vPositionW.y);
    let strandOwn = mix(tagOwn, 0.74689860 * twinA + 0.36493477 * twinB + 0.98297093 * twinC, twin);
#else
    let strandOwn = vVertexColor.b;
#endif
    let mist = max(uniform.aw_pourLook.y, uniform.aw_pourMore.z * step(0.5, strandOwn));
    // (v13) a veil that hugs its sheet lies over it, and with a pattern of its own it filled the sheet's gaps with white: the marks
    // that show the fall's speed lost a quarter of their strength. With veilWith the mist reads the pattern of the sheet's own
    // strand instead, so it is thick where the sheet is thick and thin over its gaps, and the two ride down as one
    let strand = mix(strandOwn, uniform.aw_pourNew2.y, step(0.5, mist) * step(0.0, uniform.aw_pourNew2.y));
    let way = select(clamp(vVertexColor.a, 0.0, 1.0), 0.0, ring);
    // how fast the water is going here, and how long ago it left the lip
    var v = sqrt(v0 * v0 + 2.0 * g * he);
    var tau = (v - v0) / g;
    if (vt > 0.5) {
        // with the air's drag (as speed squared) the fall settles at vt; exact for a straight drop
        let r0 = min(v0 / vt, 0.98);
        let vv = sqrt(max(1.0 - (1.0 - r0 * r0) * exp(-2.0 * g * he / (vt * vt)), r0 * r0));
        v = vt * vv;
        tau = (vt / g) * log((1.0 + vv) / (1.0 + r0)) + he / vt;
    }
    tau = tau + min(heRaw, 0.0) / v0;      // on the apron the water is still on its way to the lip
#ifdef AW_CHUTE
    // The mouth and the first paddle share one continuous film. Flight time
    // is independent of height, including the nearly horizontal first rows.
    let tC = vUv1.x;
    let uC = vUv1.y;
    let slipC = 0.363*tC-uniform.aw_waterClock.x;
    let waveC = awWNoise(vec2f(5.6*uC+4.9,3.6*slipC));
    let rippleC = awWNoise(vec2f(17.0*uC+9.1,6.4*slipC+2.8));
    let driftC = uC+0.038*(waveC-0.5)+0.019*(rippleC-0.5);
    // Four uneven folds catch the sky. A soft shoulder around each
    // reflection keeps the clear body visible between passing highlights.
    let foldC = min(min(abs(driftC-0.133)*0.84,abs(driftC-0.397)*1.12),
                    min(abs(driftC-0.586)*0.75,abs(driftC-0.878)*1.04));
    let shoulderC = 1.0-smoothstep(0.012,0.102,foldC);
    let lineC = 1.0-smoothstep(0.002,0.026+0.38*pxAcross+0.018*waveC,foldC);
    let fleckC = awWNoise(vec2f(34.0*driftC+13.5,9.0*slipC+4.9));
    let crestC = 1.0-smoothstep(0.03,0.30,abs(tC-0.42+0.13*(waveC-0.5)));
    let clarityC = 1.0-smoothstep(0.034,0.095,pxAcross);
    let glintC = clarityC*(0.46*shoulderC+0.54*lineC)*(0.30+0.74*rippleC+0.43*fleckC);
    let catchC = smoothstep(0.41,0.80,rippleC+0.19*(fleckC-0.5))*shoulderC;
    let shineC = glintC*(0.64+0.21*crestC)+0.31*catchC;
    let edgeC = smoothstep(0.0,0.071,min(uC,1.0-uC)+0.022*(waveC-0.5));
    let endsC = smoothstep(0.0,0.21,tC)*(1.0-smoothstep(0.76,1.0,tC+0.057*(rippleC-0.5)));
    let lightC = 0.406+0.144*waveC+0.108*fleckC+0.106*crestC+0.396*shineC;
    let filmC = 0.367+0.090*waveC+0.059*crestC+0.213*shineC;
    awPaddleFoam = 1.01+0.78*shineC;
    awMillShade = lightC;
    awPOut = vec4f(1.0,lightC,edgeC*endsC*filmC,0.0);
    return awPOut;
#endif
    // The wheel's water: one see-through pour that turns to froth where it lands and spills over each paddle.
    // COLOR_0 blue: 0.706 pour, 0.78 froth standing on a lip, 0.86 landing, 0.92 last fall, 0.98 foam at the foot.
    if (uniform.aw_pourNew4.y < 16.0 && uniform.aw_pourNew4.y > 14.0 && vVertexColor.b > 0.675) {
        let clockW = uniform.aw_waterClock.x;
        let acrossW = vUv1.y-31.5;
        let outerW = min(acrossW,1.0-acrossW);
        let kindW = vVertexColor.b;
        let pathW = vVertexColor.a;
        let fineW = 1.0-smoothstep(0.022,0.050,pxAcross);
        let lodW = clamp(log2(max(256.0*pxAcross,0.001))-0.25,0.0,6.0);
        if (kindW > 0.95 && vVertexColor.g < 0.5) {
            // Froth thrown up where the last fall lands: the lips' painted moments again, larger and slower, at two depths.
            let midF = (acrossW-0.36)/0.26;
            let swayF = awWNoise(vec2f(4.0*acrossW+3.0,1.1*clockW+5.0));
            let edgeF = smoothstep(0.0,0.10,outerW+0.068*(swayF-0.5));
            let secondF = (acrossW-0.70)/0.19;
            let tallF = (0.27+0.61*exp(-midF*midF)+0.49*exp(-secondF*secondF)+0.32*(swayF-0.5))*(0.38+0.62*edgeF);
            let riseF = pathW/max(tallF,0.08);
            let rowF = clamp(7.5+50.0*riseF,3.0,60.0)/1024.0;
            let lodF = clamp(lodW-0.8,0.0,3.0);
            let beatF = 16.0*fract(1.17*clockW+0.31);
            let nowF = floor(beatF);
            let nextF = nowF+1.0-16.0*step(14.5,nowF);
            let sprayF = mix(awFroth(vec2f(0.42*acrossW+0.11,rowF+0.0625*nowF),lodF),awFroth(vec2f(0.42*acrossW+0.11,rowF+0.0625*nextF),lodF),beatF-nowF);
            let beatG = 16.0*fract(0.93*clockW+0.77);
            let nowG = floor(beatG);
            let nextG = nowG+1.0-16.0*step(14.5,nowG);
            let sprayG = mix(awFroth(vec2f(0.63-0.29*acrossW,rowF+0.0625*nowG),lodF),awFroth(vec2f(0.63-0.29*acrossW,rowF+0.0625*nextG),lodF),beatG-nowG);
            // Below the spray the foam heaps up in lumps that churn and rise, white on top with blue-grey shade under each.
            let churnF = awWNoise(vec2f(3.0*acrossW-0.7*clockW,2.2*pathW-0.8*clockW+9.0));
            let lumpX = 7.0*acrossW+3.2*(churnF-0.5)-0.8*clockW;
            let lumpY = 4.6*pathW+2.2*(churnF-0.5)-1.5*clockW;
            let bumpX = 2.4*lumpX+5.0;
            let bumpY = 2.3*lumpY+0.8*clockW;
            let bodyF = 0.60*awWNoise(vec2f(lumpX,lumpY))+0.40*awWNoise(vec2f(bumpX,bumpY));
            let bodyH = 0.60*awWNoise(vec2f(lumpX,lumpY+0.40))+0.40*awWNoise(vec2f(bumpX,bumpY+0.92));
            let fineF = awStroke(vec2f(0.30*pathW+0.34*(churnF-0.5)+0.10*(bodyF-0.5),0.36*acrossW-0.15*clockW+0.12*(bodyF-0.5)),lodW+0.7);
            let throwF = (1.0-smoothstep(0.85,1.05,riseF))*(0.95*sprayF+0.70*sprayG);
            let topF = 1.0-smoothstep(0.45,1.05,riseF+0.60*(bodyF-0.5));
            let rollF = topF*(1.0-smoothstep(0.17,0.52,riseF+0.25*(churnF-0.5)));
            let wakeF = smoothstep(0.03,0.33,pathW+0.16*(churnF-0.5));
            let laceF = smoothstep(0.41,0.68,bodyF+0.22*fineF);
            let ridgeF = (1.0-smoothstep(0.07,0.26,abs(pathW-0.46+0.09*(bodyF-0.5))))*smoothstep(0.0,0.115,outerW);
            let heapF = 2.40*ridgeF+mix(0.015+0.10*laceF,0.70,wakeF)*edgeF*(topF*(0.74+3.6*bodyF*bodyF+1.3*fineF)+(0.48+1.3*bodyF)*throwF+0.87*rollF);
            let litF = clamp(0.46+1.65*(bodyF-bodyH)+0.53*(bodyF-0.5)+0.45*fineF+0.30*throwF+0.21*rollF,0.0,1.0);
            let levelF = mix(0.41,0.87,litF)+0.18*ridgeF;
            awPaddleFoam = 1.4+0.6*litF;
            awMillShade = levelF;
            awPOut = vec4f(1.0, levelF, 1.0-exp(-heapF), 0.0);
            return awPOut;
        }
        if (kindW > 0.95) {
            // Foam on the race: the heap's lumps lying down, drifting away with the current and thinning as they go.
            let alongS = 2.0*acrossW-0.85*clockW;
            let overS = 1.25*pathW;
            let churnS = awWNoise(vec2f(1.9*alongS+7.0,2.1*overS+0.6*clockW));
            let swirlS = awWNoise(vec2f(2.2*alongS-5.0,1.8*overS-0.5*clockW+13.0));
            let lumpX = 3.4*alongS+2.4*(churnS-0.5);
            let lumpY = 4.2*overS+2.4*(swirlS-0.5);
            let bodyS = 0.60*awWNoise(vec2f(lumpX,lumpY))+0.40*awWNoise(vec2f(2.3*lumpX+11.0,2.3*lumpY+0.6*clockW));
            let bodyU = 0.60*awWNoise(vec2f(lumpX,lumpY+0.42))+0.40*awWNoise(vec2f(2.3*lumpX+11.0,2.3*lumpY+0.97+0.6*clockW));
            let fineS = awStroke(vec2f(0.17*overS+0.16*(churnS-0.5)+0.12*(swirlS-0.5),0.178*alongS+0.15*(swirlS-0.5)),lodW+0.9);
            let denseS = (1.0-smoothstep(0.41,1.0,acrossW+0.22*(churnS-0.5)))*smoothstep(0.0,0.14,acrossW)*smoothstep(0.0,0.51,pathW)*(1.0-smoothstep(0.78,1.0,pathW));
            // Advect broken windrows along the race. The blue between them
            // is the actual receiving water, visible through both foam layers.
            let curlS = 3.5*overS+0.42*swirlS+0.34*churnS+0.11*alongS;
            let laceS = 1.0-smoothstep(0.035,0.29,abs(fract(curlS)-0.5));
            let gapsS = mix(1.0,laceS,smoothstep(0.035,0.28,acrossW));
            let foamS = 1.0-exp(-denseS*gapsS*(0.08+3.8*bodyS*bodyS*(0.63+1.8*fineS)));
            let litS = clamp(0.25+2.0*(bodyS-bodyU)+0.50*(bodyS-0.5)+0.50*fineS,0.0,1.0);
            let milkS = 0.15*gapsS*smoothstep(0.18,0.8,denseS);
            let overAllS = foamS*0.90+(1.0-foamS*0.90)*milkS;
            let whiteS = mix(0.50,0.95,litS);
            let levelS = sqrt((0.90*foamS*whiteS*whiteS+(1.0-0.90*foamS)*milkS*0.23)/max(overAllS,0.001));
            // The surface sits over the submerged base of the upstanding splash.
            // Tint the troughs with the race's blue, leaving the crests bright.
            let clearS = (1.0-laceS)*smoothstep(0.31,0.55,acrossW)*smoothstep(0.03,0.47,pathW)*(1.0-smoothstep(0.73,0.98,pathW))*(1.0-smoothstep(0.72,0.96,acrossW));
            let coverS = overAllS+0.83*clearS*(1.0-overAllS);
            let shadeS = sqrt((levelS*levelS*overAllS+0.071*clearS*(1.0-overAllS))/max(0.001,coverS));
            awPaddleFoam = 1.0+foamS*litS; awMillShade = shadeS;
            awPOut = vec4f(1.0, shadeS, coverS, 0.0);
            return awPOut;
        }
        let looseW = step(0.89,kindW);
        let landW = step(0.83,kindW)*(1.0-looseW);
        let crestW = step(0.74,kindW)*(1.0-step(0.83,kindW));
        let pourW = 1.0-step(0.74,kindW);
        // A pour lasts under a third of a second, so a quarter more keeps an edge pixel from reading the board before.
        let boardW = mix(floor(vUv1.x+0.25),38.0,looseW);
        // Seconds since this water left its lip. Below zero it is still foaming across the paddle toward it.
        // The crest now carries the sheet coordinate at its actual position.
        // The mill's axle is parallel to X, centred at -80.925 m in both tiers.
        let axleW = abs(vPositionW.x+80.925);
        let leanW = crestW*clamp(2.0*(vUv1.x-boardW),0.0,1.0);
        let overW = acrossW;
        let ageW = mix(max(vUv1.x-boardW,0.0)*pourW-0.11*landW*(1.0-pathW)-1.18*crestW*(0.52*pathW-0.135),tau+0.16,looseW);
        var fellW = max(ageW,0.0)*(0.85+3.5*max(ageW,0.0));
        // Each bit of water keeps the pattern it was born with, so it travels with the water and stretches as it falls.
        let bornW = ageW-clockW;
        let wide0 = 1.7*overW+5.31*fract(0.618*boardW);
        let wideW = wide0+mix(0.10,0.22,looseW)*(awWNoise(vec2f(1.6*wide0+17.0,mix(3.4,3.0,looseW)*bornW+40.0))-0.5)+0.34*looseW*pathW*(awWNoise(vec2f(3.1*wide0+9.0,6.0*bornW+11.0))-0.5);
        // The painted foam (water-paint.ts): strands of fine hairs, and the soft sheet of water between them. The picture gives a
        // thickness, never a mask: thin places fall apart into single hairs and thick ones turn white, so no edge is ever cut.
        var clumpW = awWNoise(vec2f(4.6*wide0+3.0,8.0*bornW+21.0));
        var hairW = awStroke(vec2f(0.43*wideW+0.37,0.1953*bornW+0.53),lodW+1.0);
        var strokeW = awStroke(vec2f(0.2941*wideW,mix(0.1953,0.46,looseW)*bornW),lodW+0.45);
        var sheetW = awSheet(vec2f(0.2941*wideW+0.37,0.1953*bornW+0.21),lodW);
        var swayW = wideW-wide0;
        let sourceP = boardW-landW+30.0*landW*step(boardW,0.5);
        // Compressed crossings near the top are almost edge on. The green
        // channel already describes this part of the turn on both surfaces.
        let shallowW = smoothstep(0.10,0.65,vVertexColor.g);
        let exitW = smoothstep(0.0,0.35,pathW);
        let arriveW = landW*(1.0-smoothstep(0.0,0.76,pathW));
        if (landW > 0.5) {
            // Begin with the incoming water at its actual flight time. Blend
            // samples, so a change of blade cannot sweep the texture sideways.
            let flightP = max(vUv1.x-boardW,0.0);
            let bornP = flightP-clockW;
            let originP = 1.7*overW+5.31*fract(0.618*sourceP);
            let wideP = originP+0.10*(awWNoise(vec2f(1.6*originP+17.0,3.4*bornP+40.0))-0.5);
            swayW = mix(swayW,wideP-originP,arriveW);
            fellW = flightP*(0.85+3.5*flightP)*arriveW;
            clumpW = mix(clumpW,awWNoise(vec2f(4.6*originP+3.0,8.0*bornP+21.0)),arriveW);
            hairW = mix(hairW,awStroke(vec2f(0.43*wideP+0.37,0.1953*bornP+0.53),lodW+1.0),arriveW);
            strokeW = mix(strokeW,awStroke(vec2f(0.2941*wideP,0.1953*bornP),lodW+0.45),arriveW);
            sheetW = mix(sheetW,awSheet(vec2f(0.2941*wideP+0.37,0.1953*bornP+0.21),lodW),arriveW);
        }
        let breakW = 0.35+1.3*clumpW;
        // The last fall is one continuous body. Only its travelling foam
        // separates into ribbons. Higher up, both layers share clear margins.
        var ribbonW = 1.0;
        var coreW = 0.0;
        if (looseW > 0.5) {
            let roughL = awWNoise(vec2f(11.0*wide0+31.0,13.0*bornW));
            let raggedL = 0.062*(roughL-0.5)+0.064*(awWNoise(vec2f(4.2*wide0+9.0,7.0*bornW+11.0))-0.5);
            let streamL = awStream(acrossW-0.137+raggedL,bornW,3.0,0.087)+awStream(acrossW-0.36+raggedL,bornW,17.0,0.078)+awStream(acrossW-0.617+raggedL,bornW,29.0,0.106)+awStream(acrossW-0.88+raggedL,bornW,41.0,0.081);
            let fleckL = awFoam(vec2f(0.37*wideW+0.11,0.40*bornW+0.83),lodW+0.6).y;
            strokeW = streamL*(0.092+0.85*roughL*roughL+1.07*strokeW+2.8*fleckL)+0.10*strokeW+0.42*fleckL;
        } else {
            // Key the three persistent cores to the physical blade, including
            // the wrap at board zero. The outer fingers vary with the blade.
            let phaseP = 2.399963*sourceP;
            let pullW = overW+0.044*(clumpW-0.5)+0.18*swayW;
            var shiftA = sin(phaseP);
            var shiftB = sin(phaseP+1.41);
            var shiftC = sin(phaseP+2.62);
            var shiftD = sin(phaseP+3.64);
            let countP = fract(0.381966*sourceP+0.34);
            var gapD = step(countP,0.26);
            var gapE = step(countP,0.72);
            if (landW > 0.5 || (pourW > 0.5 && pathW < 0.25)) {
                // Continue the turn over the first quarter of the departing
                // ribbon. Match the offset and slope on both sides of the seam.
                // The fall itself keeps its original vertices and centres.
                let prevP = 2.399963*(boardW-1.0+30.0*step(boardW,0.5));
                let alongP = mix(pathW,1.0+2.0*pathW,pourW);
                let bendP = smoothstep(0.0,1.50,alongP);
                let exitP = 2.399963*boardW;
                let tipsP = fract(0.381966*boardW+0.34);
                // Round the outside of the bend towards the wood before the
                // sheet straightens. This offset dies at both ends of the turn.
                let roundP = smoothstep(0.0,1.0,alongP)*(1.0-smoothstep(1.0,1.5,alongP));
                shiftA = mix(sin(prevP),sin(exitP),bendP)+0.63*roundP*(1.0-shallowW);
                shiftB = mix(sin(prevP+1.41),sin(exitP+1.41),bendP);
                shiftC = mix(sin(prevP+2.62),sin(exitP+2.62),bendP);
                shiftD = mix(sin(prevP+3.64),sin(exitP+3.64),bendP);
                let prevTipsP = fract(0.381966*(boardW-1.0+30.0*step(boardW,0.5))+0.34);
                gapD = mix(step(prevTipsP,0.26),step(tipsP,0.26),bendP);
                gapE = mix(step(prevTipsP,0.72),step(tipsP,0.72),bendP);
            }
            let aP = abs(pullW-0.163-0.045*shiftA)/0.080;
            let bP = abs(pullW-0.377-0.048*shiftB)/0.084;
            let cP = abs(pullW-0.576-0.042*shiftC)/0.074;
            let dP = abs(pullW-0.759-0.043*shiftD)/0.068;
            let eP = abs(pullW-0.877-0.02*shiftA)/0.044;
            let distP = min(min(aP,bP),min(cP,min(dP+2.0*gapD,eP+2.0*gapE)));
            let sizeP = 0.87+0.24*clumpW+0.10*min(1.0,hairW);
            ribbonW = 1.0-smoothstep(0.44*sizeP,1.06*sizeP,distP);
            coreW = 1.0-smoothstep(0.05,(0.42+0.32*clumpW)*sizeP,distP);
            // A finger that appears on this board starts as a transparent
            // strand. Raising its distance instead would clip it from the sides.
            if (landW > 0.5 || (pourW > 0.5 && pathW < 0.25)) {
                let fingersP = max((1.0-gapD)*(1.0-smoothstep(0.44*sizeP,1.06*sizeP,dP)),(1.0-gapE)*(1.0-smoothstep(0.44*sizeP,1.06*sizeP,eP)));
                let fixedP = min(aP,min(bP,cP));
                ribbonW = max(1.0-smoothstep(0.44*sizeP,1.06*sizeP,fixedP),fingersP);
                coreW = min(coreW,ribbonW);
            }
            let reachP = 0.405+0.12*sin(phaseP+15.0*overW)+0.062*(clumpW-0.5);
            let tailP = 1.0-smoothstep(0.035,reachP,fellW);
            strokeW = (breakW*strokeW+0.42*exp(-5.0*fellW)*hairW)*(0.49+0.72*min(hairW,1.5));
            strokeW += coreW*(0.10+tailP*(0.26+1.05*clumpW+0.51*min(1.0,hairW)))*(1.0-0.78*vVertexColor.g);
        }
        var frayW = 0.0;
        if (looseW > 0.5) { frayW = 0.032*awWNoise(vec2f(9.0*step(0.5,acrossW),5.5*bornW+70.0)); }
        // Metres above the lip this water is heading for, and the across-the-wheel place that lip's froth uses.
        let leftW = 1.0-pathW;
        let nearW = leftW*(0.93-0.33*leftW);
        let frothX = 1.7*acrossW+5.31*fract(0.618*(boardW+pourW-30.0*step(29.5,boardW+pourW)));
        let frothY = (0.12+nearW)*pourW+0.12*leftW*landW+(0.52*pathW-0.135)*crestW;
        // Froth spills over each lip, thins to soft strands over clear water, and whitens again where it lands.
        let downW = mix(1.0-exp(-2.8*fellW),0.85,looseW);
        let landsW = mix(pourW*(1.0-smoothstep(0.12,0.36,frothY))+arriveW,0.8*smoothstep(0.91,1.0,pathW),looseW);
        let brimW = mix(smoothstep(0.01,0.14,min(overW,0.96-overW)+0.10*(sheetW-0.5)),smoothstep(-0.03,0.08,outerW-frayW+0.08*(sheetW-0.5))*smoothstep(0.0,0.03,outerW),looseW);
        let thickW = strokeW*brimW*(1.40-0.45*downW+0.75*landsW);
        let coverL = ribbonW*(1.0-exp(-thickW/(1.0+0.22*thickW)));
        let whiteL = mix(mix(0.52,0.46,looseW),mix(0.90,0.75,downW*(1.0-0.6*landsW)),smoothstep(0.10,2.0,thickW));
        if (crestW > 0.5) {
            // A translucent bead on the wood, fuller where individual strands arrive.
            let upB = boardW-1.0+30.0*step(boardW,0.5);
            let overU = overW-0.02-0.32*(1.0-leanW);
            let feed0 = 1.7*overU+5.31*fract(0.618*upB);
            let bornU = 0.31-clockW+0.33*(0.12-frothY);
            let feedX = feed0+0.10*(awWNoise(vec2f(1.6*feed0+17.0,3.4*bornU+40.0))-0.5);
            let feedC = 1.0-exp(-1.4*awStroke(vec2f(0.2941*feedX,0.1953*bornU),lodW+2.5));
            let swellC = awWNoise(vec2f(3.6*frothX+40.0,1.3*clockW+3.0*boardW));
            let farC = 1.0-smoothstep(0.10,0.50,acrossW);
            let sideC = smoothstep(0.0,0.16,0.5-axleW/0.78);
            let growC = (0.46+0.76*swellC+0.22*feedC)*(0.82+0.18*sideC)*(1.0-0.48*vVertexColor.g)*(1.27-0.35*leanW);
            // Sixteen painted moments of water thrown up off a ledge, each melting into the next; every board keeps its own time.
            let rowC = clamp(7.5+178.0*frothY/growC,3.0,60.0)/1024.0;
            let beatC = 16.0*fract(1.5625*clockW+0.382*boardW);
            let nowC = floor(beatC);
            let nextC = nowC+1.0-16.0*step(14.5,nowC);
            let sprayC = mix(awFroth(vec2f(0.2941*frothX,rowC+0.0625*nowC),min(lodW,3.0)),awFroth(vec2f(0.2941*frothX,rowC+0.0625*nextC),min(lodW,3.0)),beatC-nowC);

            let pillarC = awWNoise(vec2f(5.2*frothX+3.0*boardW,2.2*frothY-2.6*clockW));
            // Keep the base wet across the lip. Let the moving spray and
            // strand pattern break up only the brighter part of the bead.
            let beadC = smoothstep(0.12,0.88,awWNoise(vec2f(9.2*frothX+boardW,2.4*bornW+3.1*frothY)));
            let offsetC = 0.016*(swellC-0.5)+0.016*(pillarC-0.5)+0.022*(beadC-0.5);
            let bandC = 1.0-smoothstep(0.0,0.038+0.018*beadC,abs(frothY-0.009+offsetC));
            let veilC = smoothstep(-0.018,0.022,frothY)*(1.0-smoothstep(0.038,0.132,frothY));
            let heapC = sideC*(1.0-0.16*farC)*(bandC*(0.23+0.36*feedC+0.34*pillarC+0.29*ribbonW+0.55*beadC)+veilC*(0.12*pillarC+0.56*sprayC));
            let bankC = (1.0-exp(-heapC))*(1.0-0.27*vVertexColor.g);
            let whiteC = 0.39+0.19*smoothstep(0.32,1.64,heapC)+0.06*feedC+0.06*beadC;
            awPaddleFoam = 1.26+0.39*bankC;
            awMillShade = whiteC;
            awPOut = vec4f(1.0,whiteC,sqrt(sqrt(side))*bankC,0.0);
            return awPOut;
        }
        // The wet surface turns into a streak before leaving the board.
        let onOakW = 1.0-smoothstep(0.21,0.39,axleW);
        let seatW = landW*onOakW*(1.0-smoothstep(0.54,1.0,pathW));
        let streakW = mix(1.0,0.39+0.61*exitW,pourW);
        let turnW = mix(0.39-0.14*seatW,smoothstep(0.074,0.158,0.12),arriveW);
        let coverR = coverL*mix(mix(smoothstep(0.074,0.158,frothY),1.0,looseW)*streakW,turnW,landW);
        // Confine the soft bank to the board. Beyond it use streaks and
        // a transparent body, with a short blend at the incoming seam.
        let lumpW = awWNoise(vec2f(5.2*frothX+3.0,7.0*frothY-1.5*clockW));
        let richW = (1.0-smoothstep(0.0,0.30,frothY))*(1.0-looseW);
        let bankW = mix(1.0,mix(1.0,0.36*seatW,smoothstep(0.0,0.32,pathW)),landW);
        let coverT = ribbonW*richW*(0.38+0.44*lumpW)*smoothstep(0.0,0.26,min(acrossW,0.96-acrossW)+0.14*(lumpW-0.5))*bankW;
        let coverF = 1.0-(1.0-coverR)*(1.0-coverT);
        let mistW = 0.56+0.22*lumpW;
        let whiteW = sqrt((coverR*whiteL*whiteL+(1.0-coverR)*coverT*mistW*mistW)/max(coverF,0.001));
        // Both foam and water reach zero in the same valleys, even beside a board.
        let fallEnd = 1.0-pourW*smoothstep(0.84,1.06,pathW+0.08*(clumpW-0.5));
        let headW = 0.52+0.48*exitW;
        let tailW = 1.0-smoothstep(0.84,1.06,1.0+0.08*(clumpW-0.5));
        let filmW = ribbonW*fallEnd*mix(1.0,headW,pourW)*mix(1.0,mix(0.52-0.13*seatW,tailW,arriveW),landW);
        let wetW = (0.8+0.20*coreW)*(1.0-looseW);
        let endW = mix(2.0*(0.97-acrossW),1.0-acrossW,looseW);
        let coverB = clamp(mix(0.19,0.30,looseW)+0.21*wetW+mix(0.36,0.24,looseW)*(sheetW-0.35),0.37*wetW+0.205*looseW,0.63)*smoothstep(0.0,0.092,min(acrossW,endW)-frayW+0.038*(sheetW-0.4))*filmW;
        let bodyW = mix(0.298+0.046*coreW,0.36,looseW)+mix(0.10,0.14,looseW)*clamp(sheetW,0.0,1.0);
        let coverW = coverF+(1.0-coverF)*coverB;
        let levelW = sqrt((coverF*whiteW*whiteW+(1.0-coverF)*coverB*bodyW*bodyW)/max(coverW,0.001));
        let fillW = mix(side,sqrt(sqrt(side)),vVertexColor.g);
        let doneW = mix(1.0,smoothstep(0.012,0.217,pathW+0.052*(clumpW-0.5))*(1.0-smoothstep(0.95,1.01,pathW+0.05*(sheetW-0.4))),looseW);
        awPaddleFoam = 1.0+coverF*whiteW/max(coverW,0.001);
        awMillShade = levelW;
        // Let the backing show through the shallow overspill and the unsupported
        // edges of lower turns. Keep the incoming seam and free flight intact.
        let lipW = landW*smoothstep(0.0,0.24,pathW)+pourW*(1.0-exitW);
        let clearW = mix(0.27*(1.0-onOakW),0.61+0.06*(1.0-onOakW),shallowW);
        awPOut = vec4f(1.0, levelW, fillW*coverW*doneW*(1.0-lipW*clearW), 0.0);
        return awPOut;
    }
    // The old inlet under the flume (blue 0.64) would leave a second
    // diagonal strip behind the sheet. The moving spills above use 0.706+.
    if (uniform.aw_pourNew4.y < 16.0 && uniform.aw_pourNew4.y > 14.0 && vVertexColor.b > 0.53) {
        awPOut = vec4f(0.0);
        return awPOut;
    }
    // The same coordinates pin the two layers to one sheet. Use flight
    // time instead of height so that the lanes stretch as they accelerate.
    // Return before evaluating the short falls, overhangs and stone masks.
    if (vt > 0.5 && uniform.aw_pourNew2.x > 0.5 && he > 1.25) {
        let fallTime = uniform.aw_waterClock.x;
        let slip = tau - fallTime;
        let slower = tau - fallTime * 0.81;
        let fast = tau - fallTime * 1.09;
        let across = vUv1.y - 12.0;
        let flick = awWNoise(vec2f(across * 0.61 + 4.2, slip * 1.63));
        let sweep = across + (flick - 0.5) * 0.71;
        let folds = awWNoise(vec2f(sweep * 0.92 + 15.6, slower * 1.18));
        let ropes = awWNoise(vec2f(sweep * 2.03, slip * 3.63 + 2.76));
        let lace = awWNoise(vec2f(sweep * 5.7 + 3.7, fast * 6.35));
        let scaleFade = 1.0 - smoothstep(0.102, 0.297, pxAcross);
        let fleck = mix(0.5, lace, scaleFade);
        // A broad aerated face interrupted by thinner moving rivulets.
        // Keep narrow flecks on the fast layer, including over the pale body.
        let mass = 0.32 * folds + 0.41 * ropes + 0.27 * fleck;
        let foam = smoothstep(0.246, 0.59, mass);
        // A shorter travelling texture breaks up broad white highlights.
        // Suppress very fine detail as the fall recedes.
        let grain = awWNoise(vec2f(sweep * 4.6 - 1.9, fast * 10.8 + 4.75));
        let flecks = (grain - 0.5) * (1.0 - smoothstep(0.09, 0.24, pxAcross));
        let sparkle = smoothstep(0.58, 0.83, fleck * 0.58 + ropes * 0.42);
        let foamCore = max(foam, sparkle * 0.94);
        let shear = abs(across) / 6.8;
        let breeze = smoothstep(2.0, 56.0, he);
        let wind = (0.12 + 0.23 * breeze) * (0.32 * flick + 0.42 * ropes + 0.26 * fleck);
        let torn = 1.0 - smoothstep(0.79 - wind * 0.59, 1.0 - wind * 0.22, shear);
        let frothEdge = smoothstep(0.66, 0.94, shear) * smoothstep(0.48, 0.81, ropes * 0.62 + fleck * 0.38);
        let foamWhite = max(foamCore, frothEdge);
        // Stop the denser white at the old transition to airborne spray.
        let body = 1.0 - smoothstep(82.0, 112.0, he);
        let ripple = mix(smoothstep(0.27, 0.70, 0.37 * folds + 0.37 * ropes + 0.26 * fleck), foamWhite, body);
        let bubbles = max(max(ripple, sparkle * 0.94), frothEdge);
        let water = mix(0.46, 0.810, body);
        let tint = mix(0.28, 0.697, body);
        let feather = max(torn, frothEdge * (1.0 - smoothstep(0.92, 1.0, shear)));
        let front = abs(dot(normalize(uniform.view_position - vPositionW), normalize(vNormalW)));
        let endSpray = smoothstep(114.0, 149.0, he + 9.0 * (flick - 0.5));
        let wash = 1.0 - smoothstep(139.0 + 7.4 * ropes, 150.0, he);
        let veil = smoothstep(0.11, 0.43, front) * (0.06 + 0.22 * bubbles + 0.08 * endSpray);
        let wetBody = (0.70 + 0.28 * bubbles + 0.135 * body * (1.0 - bubbles)) * (1.0 - 0.58 * endSpray);
        // Disperse falling threads into the moving spray before losing
        // their coverage. Both layers share one noisy transition.
        let bank = smoothstep(0.18, 0.94, shear);
        let fallRange = smoothstep(54.0, 127.0, length(uniform.view_position - vPositionW));
        let disperse = mix(smoothstep(113.0,143.0,he+18.0*bank+(flick-0.5)*14.0),
                           smoothstep(132.0,150.0,he+9.0*bank+(flick-0.5)*8.0),fallRange);
        // At the cloud bank the light cools first. Keep the downward
        // motion on the lower strands until they spread out sideways.
        let coolSpray = smoothstep(57.0, 80.0, he + (flick - 0.5) * 7.5);
        // Break the outer margin with the travelling water. Keep the core
        // untouched. The free wisps beyond this edge share the spray batch.
        let rag = (0.56 * flick + 0.29 * folds + 0.15 * fleck) - 0.5;
        let rimSoft = 1.0 - smoothstep(0.67 + 0.24 * rag, 1.0 + 0.16 * rag, shear);
        let edgeAlpha = mix(feather, min(feather + 0.13 * frothEdge, rimSoft), breeze);
        let liquid = mix(wetBody, veil, mist) * edgeAlpha * wash;
        var thickness = liquid;
        // At impact moving droplets obscure the nearly vertical film.
        // Use the expanded span of this part of the fan in metres.
        // The two halves peel outwards. Differentiate them by phase,
        // with a smooth turn at the centre so there is no seam.
        if (he > 21.0) {
            let lateral = across * 1.55;
            let bend = awWNoise(vec2f(lateral * 0.24 + 38.0, he * 0.24 + fallTime * 0.32));
            let stream = sqrt(lateral * lateral + 0.32) + 0.37 * (bend - 0.5)
                + 0.55 * smoothstep(-1.8, 1.8, lateral) - fallTime * 1.03;
            let wisp = awWNoise(vec2f(stream * 0.91 + 22.7, he * 0.095 + fallTime * 0.061));
            let curl = awWNoise(vec2f(stream * 1.86 + 31.1, he * 0.154 + fallTime * 0.093));
            let vapor = smoothstep(0.205, 0.81, 0.74 * wisp + 0.26 * curl);
            let driftMask = 1.0 - smoothstep(0.69 + 0.15 * (vapor - 0.5), 1.0, shear);
            // Narrow wet strands run into a wider, sideways travelling
            // bank. Vary both shade and density to keep the curls visible
            // over a bright sky as well as over the darker fallback sky.
            let swirl = 0.83 * vapor + 0.17 * bubbles;
            let evaporate = 1.0 - smoothstep(131.0, 149.0, he + 8.0 * (0.5 - swirl));
            let haze = (0.67 + 0.32 * swirl) * driftMask * evaporate * mix(1.0, 0.24, mist);
            thickness = mix(liquid, haze, disperse);
            // A faster layer crosses the broad folds. Keep a cool base in
            // the troughs so the cloud cannot warm the sheet through them.
            let ribs = smoothstep(0.32, 0.611, 0.50 * folds + 0.37 * ropes + 0.13 * fleck);
            let run = smoothstep(49.0, 78.0, he) * (1.0 - disperse);
            let streakLight = mix(0.22 + 0.55 * ripple + 0.23 * mass,
                                  0.39 + 0.49 * ribs + 0.11 * sparkle, run);
            thickness = max(thickness, 0.92 * edgeAlpha * run * (1.0 - mist));
            awFootLight = mix(coolSpray,smoothstep(21.0,52.0,he),fallRange) * mix(streakLight, 0.31 + 0.69 * swirl, disperse);
            // The spray is additive in appearance. Keep contrast in the
            // ropes underneath it, right up to the last lateral drift.
            let deepWater = mix(smoothstep(63.0,95.0,he),smoothstep(21.0,52.0,he),fallRange) * (1.0 - smoothstep(143.0, 151.0, he));
            let deepRope = smoothstep(0.31, 0.61, 0.52 * folds + 0.35 * ropes + 0.13 * fleck);
            let longLane = awWNoise(vec2f(sweep * 0.76 + 18.1, slower * 0.63));
            let longFoam = smoothstep(0.30, 0.70, 0.46*longLane + 0.29*deepRope + 0.25*ropes);
            // Use shaded water in the gaps at both hours. Preserve the
            // lateral drift where the camera resolves the impact spray.
            let longGap = 1.0 - smoothstep(0.04,0.965,longFoam);
            awDeepShade = deepWater * mix(0.16+0.60*(1.0-deepRope),0.135+0.38*longGap,fallRange);
            awFarLanes = vec2f(fallRange*deepWater, (0.13*longFoam+0.47*smoothstep(0.13,0.85,mass)+0.24*ropes+0.16*fleck)*(1.0-0.068*smoothstep(74.0,125.0,he)));
            thickness *= 1.0 - fallRange*mist*smoothstep(24.0,59.0,he);
            awFootLight = mix(awFootLight, 0.48 + 0.445 * longFoam, deepWater * 0.59 * fallRange);
            thickness = max(thickness, deepWater * edgeAlpha * (1.0 - mist) * 0.98 * wash);
        }
        // Keep the lower mist inside the irregular silhouette. The
        // arcing splash and drifting close spray have separate draws.
        thickness *= 1.0 - fallRange*smoothstep(27.0,58.0,he)*smoothstep(0.62+rag*0.22,0.876+rag*0.20,shear);
        let blendIn = smoothstep(1.25, 3.9, he);
        let start = mix(0.94, 0.17 * smoothstep(0.1, 0.4, front), mist) * (1.0 - smoothstep(0.83, 1.0, shear));
        awPOut = vec4f(mix(0.95, water + (0.99 - water) * bubbles, blendIn),
                       mix(0.82, tint + (0.94 - tint) * bubbles + 0.06 * fleck, blendIn),
                       mix(start, thickness, blendIn), 0.11 * bubbles * breeze + body * (0.064 + 0.18 * flecks * bubbles) * blendIn);
        return awPOut;
    }
    // the pattern rides the water: it is drawn at (across, when this bit of water left the lip), so every lump keeps
    // to its own water, races down with it and stretches as it speeds up. Nothing here changes faster than about
    // eight times a second at one place, so thirty pictures a second can follow it.
    var tauRide = tau;
    if (ring) {
        // the marks ride on the wheel and run ahead of it at v0; how open and broken the water is follows where the point is now
        // (as on the still wheel: the time since the water came onto the wheel)
        tauRide = he / v0;
        v = sqrt(v0 * v0 + 2.0 * g * heWorld);
        tau = (v - v0) / g;
    }
    let born = tauRide - uniform.aw_waterClock.x + strand * 37.0;
    let a = (vUv1.y + strand * 91.0) / size;
    let px = max(pxWorld, pxAcross) / size;      // how much of the pattern one pixel covers
    let full = uniform.aw_pourMore.w;
    let boost = uniform.aw_pourTop.z;
    let up = smoothstep(uniform.aw_pourNew4.y - 0.3, uniform.aw_pourNew4.y + 0.3, vPositionW.y);      // (v13) 1 where the piece has its upper numbers
    let sprayN = mix(uniform.aw_pourStep.w, uniform.aw_pourNew4.w, up);
    let open = max(smoothstep(0.03, 0.3 + 0.25 * size, tau), sprayN);      // the sheet is whole at the lip and opens as it falls (spray is open from the start)
    let breakup = max(smoothstep(0.5, 1.05, tau) * (1.0 - full), sprayN);      // further down its ropes break into beads and drops
    // ropes: the lip's bumps part the water into lanes that keep their place across the fall, and sway a little as they ride down
#ifdef AW_TWIN
    let below = max(twin, 1.0 - smoothstep(uniform.aw_pourNew4.x - 0.15, uniform.aw_pourNew4.x + 0.15, vPositionW.y));      // 1 where the lumps' own numbers apply
#else
    let below = 1.0 - smoothstep(uniform.aw_pourNew4.x - 0.15, uniform.aw_pourNew4.x + 0.15, vPositionW.y);      // 1 where the lumps' own numbers apply
#endif
    // (v13, stage 03's note 3) on a strand narrower than a lane the sway carries the rope in and out of the strand: a wide
    // white rope one moment, a thin wisp 0.4 s later. aw_pourNew5.y takes that share of the sway away (0 = as it was)
    let sway = (awWNoise(vec2f(a * 0.9 + 5.0, born * 0.7)) - 0.5) * 0.3 * open * (1.0 - uniform.aw_pourNew5.y * below);
    let as_ = a + sway;
    let lane = awWNoise(vec2f(as_ * 2.1 + 41.0, strand * 13.0 + born * 0.1));
    let lane2 = awWNoise(vec2f(as_ * 6.3 + 7.0, strand * 5.0 + born * 0.27));
    // lumps, beads and streaks ride the water
#ifdef AW_TWIN
    let strch = mix(select(1.0, uniform.aw_pourLip.w, uniform.aw_pourLip.w > 0.0), 1.8, twin);      // 1.8: the high file's last fall
#else
    let strch = select(1.0, uniform.aw_pourLip.w, uniform.aw_pourLip.w > 0.0);
#endif
    var lump = awWNoise(vec2f(as_ * 4.5, born * (4.2 / strch) + 7.0));
    // (v13, Procedural Shading lesson 30: each lane its own length) a slow noise across picks, lane by lane, between
    // these lumps and a second set drawn 2.4 times longer. Both sets ride down in the water's own time, so no lane
    // slides against its neighbour (the lesson's own speed for each lane is right for drops on glass, wrong for a sheet)
#ifdef AW_TWIN
    let vary = uniform.aw_pourNew.z * (1.0 - twin);
#else
    let vary = uniform.aw_pourNew.z;
#endif
    if (vary > 0.0) {
        let longer = awWNoise(vec2f(as_ * 3.1 + 53.0, born * (1.75 / strch) + 19.0));
        lump = mix(lump, longer, vary * smoothstep(0.3, 0.7, awWNoise(vec2f(as_ * 1.3 + 77.0, strand * 9.0))));
    }
    let bead = awWNoise(vec2f(as_ * 11.0 + 3.0, born * (8.0 / strch)));
    let streak = awWNoise(vec2f(as_ * 21.0 + 23.0, born * (6.1 / strch)));
    let fLump = 1.0 - smoothstep(0.055, 0.14, px);
    let fLane2 = 1.0 - smoothstep(0.04, 0.1, px);
    let fBead = 1.0 - smoothstep(0.023, 0.057, px);
    let fStreak = 1.0 - smoothstep(0.012, 0.03, px);
    let drops = sprayN;      // spray has no lanes (they keep their place across, and would draw needles): lumps and beads only, flying with the thrown water
    let lumpC = mix(1.0, uniform.aw_pourNew.y, below);
    let d = 0.5 + ((lane - 0.5) * 0.7 + (lane2 - 0.5) * 0.34 * fLane2) * open * (1.0 - 0.75 * smoothstep(0.8, 1.0, full)) * (1.0 - drops) * (1.0 - 0.3 * boost)
        + (lump - 0.5) * (mix(0.36, 0.7, drops) + 0.25 * boost) * lumpC * fLump * mix(0.5, 1.0, open) + (bead - 0.5) * (0.1 + 0.55 * breakup) * fBead + (streak - 0.5) * 0.1 * fStreak;
    // a wheel's buckets: from each board the water pours to the next one, thick under a board and thin above the next
    var stepCover = 1.0;
    let stepLen = uniform.aw_pourStep.x;
    if (stepLen > 0.0) {
        let on = 1.0 - smoothstep(uniform.aw_pourStep.z - 0.08, uniform.aw_pourStep.z + 0.08, he);
        let f = fract((he - uniform.aw_pourStep.y) / stepLen);
        stepCover = mix(1.0, mix(1.0, 0.55, smoothstep(0.1, 0.95, f)), on);
    }
    let sideS = side * side * (3.0 - 2.0 * side);
    if (ring) { stepCover = mix(1.0, 0.55, smoothstep(0.1, 0.95, clamp(vVertexColor.a, 0.0, 1.0))); }      // (v13) thick under a board, thin above the next: the comb turns with the wheel
    let tail = smoothstep(foot, 1.0, way);
    let thin = pow(v0 / v, 0.75 * (1.0 - full));
    let cover = mix(0.3, 1.0, thin) * mix(1.0, mix(0.6, 1.0, sideS), open) * (1.0 - tail) * stepCover;
    let th = mix(0.9, 0.04, cover) + 0.12 * breakup;
    let soft = mix(0.07, 0.3, max(max(mist, tail), (1.0 - sideS) * 0.5 * open)) + px * 3.0;
    let mask = smoothstep(th - soft, th + soft, d);
    let core = smoothstep(th + 0.04, th + 0.36, d);
    // the sides: the water ends before the mesh's own edge, a little further in here and there (and that rides down too)
    let fray = awWNoise(vec2f(born * 1.6 + strand * 7.0, a * 0.7 + 3.0));
    let e0 = (0.04 + 0.4 * fray) * open * uniform.aw_pourMore.y;
    // (v13, stage 01's note 1) a veil that reads its sheet's pattern keeps the sheet's see-through lanes open too, and a rope at the
    // sheet's side then stood apart from the fall as a white blade. With veilFill the veil fills in toward its sides: over the outer
    // part of its side band it is a soft, nearly even cover (the pattern only a fifth of it), its own side a shorter ramp
    let fillOn = step(0.001, uniform.aw_pourNew3.y) * mist;
    let fillZ = fillOn * mix(uniform.aw_pourNew2.w, 1.0, 1.0 - smoothstep(0.75, 1.0, side));
    let edge = smoothstep(e0, e0 + mix(0.3, mix(0.9, 0.3, fillOn), mist) + px * 2.0, side + (1.0 - open * min(uniform.aw_pourMore.y * 8.0, 1.0)));
    // (v13, stage 01's note 2) until the sheet opens (the long fall's first 7.6 m) the sides above were the mesh's own hard edge: with
    // sideSoft a sheet thins out over that share of its side band from the lip all the way down
    let sideSoft = uniform.aw_pourNew3.x;
    let softA = mix(1.0, smoothstep(0.0, max(sideSoft, 0.01), side), step(0.001, sideSoft) * (1.0 - mist));
    // an uneven start
    // (stage 01b's note 3) or: here and there the lip holds the water back in a rounded notch, inside the mesh's top stretch
    let notched = uniform.aw_pourTop.x >= 0.0;
    let nOld = 0.55 * awWNoise(vec2f(a * 3.7 + 9.0, strand * 3.0));
    let nNew = uniform.aw_pourTop.x * max(smoothstep(0.3, 0.68, awWNoise(vec2f(a * uniform.aw_pourTop.y + 9.0, strand * 3.0))), 1.0 - smoothstep(0.0, 0.7, side));      // and rounded shoulders at a strand's sides
    let nt = select(nOld, nNew, notched);
#ifdef AW_TWIN
    let lowJoin = (1.0 - twin) * step(2.5, uniform.aw_pourLip.w) * step(0.01, uniform.aw_pourNew5.z)
#else
    let lowJoin = step(2.5, uniform.aw_pourLip.w) * step(0.01, uniform.aw_pourNew5.z)
#endif
                * smoothstep(3.05, 3.6, vPositionW.y) * (1.0 - smoothstep(4.55, 4.98, vPositionW.y))
                * smoothstep(19.91, 20.14, vUv1.y) * (1.0 - smoothstep(22.75, 23.1, vUv1.y));
    let notchB = nt * (1.0 - 0.31 * lowJoin);
    let topA = smoothstep(notchB, notchB + select(0.45, 0.14, notched) + 0.36 * lowJoin, top + select(0.0, 0.03, notched));
    // smooth for a moment under the lip, then white: sooner where a lane runs thick, and white threads from the lip itself
    let turn = tau * (0.5 + 1.5 * lane2 + 0.5 * awWNoise(vec2f(a * 1.9 + 17.0, born * 0.5)));
    let thread = smoothstep(0.6, 0.68, lane2 * 0.55 + streak * 0.45) * fLane2 * smoothstep(0.0, 0.3, top);
    let white = max(max(smoothstep(glassy * 0.45, glassy * 1.1, turn), thread), mist);
    // inside the white, brighter and dimmer lumps and streaks ride down too, so a full sheet still shows its speed
    // (v13, stage 03's note 3) the lumps' contrast number cut only how far they open the sheet: its shade still swung all the
    // way with each lump (a strand as long as a lump went from blue-grey to white and back). The number now cuts the lumps'
    // share of the shade as well (1 = as it was), and shadeMin is the least the shade falls to where that number applies
    let glint = mix(smoothstep(0.38, 0.62, 0.25 + bead * 0.5), smoothstep(0.38, 0.62, lump * 0.5 + bead * 0.5), lumpC);
    let line = smoothstep(0.35, 0.65, streak * 0.6 + lane2 * 0.4);
    let shade = clamp(0.4 * core + 0.55 * mix(0.5, glint, fBead) + 0.2 * mix(0.5, line, fStreak) - 0.08, 0.0, 1.0);
    let shadeB = max(clamp(0.5 + (shade - 0.5) * (1.0 + 0.6 * boost), 0.0, 1.0), uniform.aw_pourNew5.x * below);
    let misty = max(mist, tail * 0.8);
    let alphaWhite = mix(mix(0.78, 1.0, core), 0.42 * (1.0 - tail * 0.6), misty);
    // (v13, stage 02b's note 1) the wheel's buckets spill over: froth pours over each board and down its bay in tongues (each runs its own
    // way down, and they ride ahead of the wheel with the marks), and a little piles up against the next board. It is stored along the bay
    // (COLOR_0 alpha), so it turns with the wheel
    var froth = 0.0;
    if (ring) {
        let fb = clamp(vVertexColor.a, 0.0, 1.0);
        let tongue = awWNoise(vec2f(a * 2.6 + 5.0, strand * 9.0 + born * 0.35));
        let fine = awWNoise(vec2f(a * 9.0 + 13.0, born * 0.6));
        let reachF = uniform.aw_wheel3.y * (0.35 + 0.95 * tongue);
        let spill = 1.0 - smoothstep(reachF * 0.45, reachF, fb + (fine - 0.5) * 0.12);
        let pile = uniform.aw_wheel3.z * smoothstep(0.8, 0.98, fb + (fine - 0.5) * 0.2);
        froth = uniform.aw_wheel3.x * max(spill, pile) * wetRing * smoothstep(0.0, 0.25, side);
    }
    let back = uniform.aw_pourGlass.a;      // a wheel's buckets: water standing between the boards, under the white that spills over each lip
    // (stage 01c's notes 2 and 3) the lip: the stream runs up to it as a clear sheet (the mesh's rows above the lip lie on the stream)
    // and bends over it, its start up the stream uneven and its sides soft; the white starts below the lip
    let lipA = uniform.aw_pourLip.x;
    let reach = max(uniform.aw_pourLip.y, 0.01);
    let wob = (awWNoise(vec2f(vUv1.y * 1.3 + strand * 31.0, strand * 5.0 + 3.0)) - 0.5) * 0.2 * reach;      // (after stage 01d's notes) it was 0.7: each strand's clear sheet began at its own place, which showed as white bars lying on the stream; the sheet now fades in over its whole reach (it was full by 45% of it)
    // (v13, stage 01's note 4) the crest began on one straight line across the stream. With crestWave it starts further up the stream
    // here and nearer the lip there (two slow noises across), and comes in over a third of the reach
    let cwv = uniform.aw_pourNew3.z;
    let cwOn = step(0.001, cwv);
    let cn = awWNoise(vec2f(vUv1.y * 0.3 + 31.0, 2.5)) * 0.65 + awWNoise(vec2f(vUv1.y * 0.9 + 11.0, 6.5)) * 0.35;
    let startUp = reach * (1.0 - 0.1 * cwOn - cwv * smoothstep(0.25, 0.75, cn));
    let clearA = lipA * smoothstep(-startUp, mix(-0.05 * reach, -startUp + 0.35 * reach, cwOn), heRaw + wob) * (1.0 - smoothstep(0.0, max(uniform.aw_pourLip.z, 0.01), tau)) * smoothstep(0.0, 0.45, side);
    let lipSide = mix(1.0, mix(smoothstep(0.0, 0.3, side), 1.0, smoothstep(0.0, 0.4, tau)), step(0.001, lipA));
    // (v13, stage 06's note 4) seen edge-on a veil is a second line beside the sheet's: the mist fades out as the camera comes edge-on to it
    let facing = abs(dot(normalize(uniform.view_position - vPositionW), normalize(vNormalW)));
    let turnA = mix(1.0, smoothstep(0.1, 0.4, facing), uniform.aw_pourNew2.x * mist);
    let maskF = mix(mask, mix(0.8, 1.0, mask), fillZ);
    let alphaF = mix(alphaWhite, uniform.aw_pourNew3.y * (1.0 - tail * 0.6), fillZ);
    // The small cascade strands lose coverage at distance. Near the
    // shoulder, thin the white gradually before the clear water takes over.
    let smallFall = step(0.01, uniform.aw_pourNew5.z);
    let mergeFar = smoothstep(12.0, 22.0, length(uniform.view_position - vPositionW));
#ifdef AW_TWIN
    let lowerCost = (1.0 - twin) * step(2.5, uniform.aw_pourLip.w);
#else
    let lowerCost = step(2.5, uniform.aw_pourLip.w);
#endif
    let atTurn = (1.0 - smoothstep(0.08, 0.5, he)) * mix(0.25, 0.17, lowerCost) * smoothstep(4.9, 5.2, vPositionW.y);
    let coverage = 1.0 - smallFall * (atTurn + 0.34 * mergeFar * lowerCost);
    let aw = coverage * topA * edge * lipSide * softA * turnA * smoothstep(-0.03, 0.0, heRaw) * max(maskF * mix(uniform.aw_pourLook.w, alphaF, white) * mix(uniform.aw_pourTop.w, uniform.aw_pourNew4.z, up), back);
    // (v13, stage 02's note 2) the clear water under a lip is not for the wheel's dry side: there no time has passed since "the lip" (tau 0), so the whole
    // dry ring drew as clear dark water, a near-black smear on the rim from half past twelve to two
    // The broad ledge has a shallow approach. Its data supplies the
    // length over which the current rounds the turn. Use the upstream
    // level of that ledge for the entire bend, independent of eye range.
    let turnLength = uniform.aw_pourNew5.w;
    let overLip = smoothstep(0.01, 0.23, (uniform.view_position.y - 9.06) / max(length(uniform.view_position - vPositionW), 0.001));
    let reachB = heRaw / max(1.0, turnLength);
    // The fifth fall's arc coordinate is longer than the actual drop.
    // Follow its height so the moving lanes are visible on the face.
    let dropB = 9.06 - vPositionW.y;
    let liteB = step(1.1, turnLength);
    // The right bank curves inwards by half a metre below the lip.
    // Across-water coordinates at the two intersections come from the bake.
    let earthB = 21.79 + 0.285 * smoothstep(-0.12, 0.68, heRaw) + 0.27 * smoothstep(0.57, 1.12, heRaw);
    let edgeB = min(vUv1.y - earthB, 26.945 - vUv1.y);
    let bankEdgeB = min(smoothstep(0.0, 0.245, edgeB), smoothstep(0.0, 0.54, side));
    // Stay inside the bank throughout the turn. The release at the
    // waterline is independent of this lateral fade.
    let insideB = vUv1.y - earthB - mix(0.35, 0.18, liteB) * smoothstep(0.33, 0.58, dropB);
    let wallB = smoothstep(0.0, 0.245, insideB);
    let sealB = liteB * smoothstep(0.37, 0.53, dropB) * smoothstep(22.85, 23.65, vUv1.y);
    // The returning edge of the last tongue has its own UV origin.
    // Clip it against the rock in world space, including the back face.
    let shoreDist = dot(vPositionW.xz - vec2f(-60.03, -75.58), vec2f(-0.663, 0.749));
    let landB = mix(1.0, smoothstep(0.0, 0.235, shoreDist), smoothstep(0.13, 0.42, dropB));
    let shoreB = landB * min(wallB, mix(bankEdgeB, smoothstep(0.0, 0.19, side), sealB));
    // Hold water in the gaps between the fast lanes. On the longer
    // low mesh, lose the last cover before the sheet meets the pool.
    let fadeB = smoothstep(0.065, 0.245, dropB);
    let freeB = mix((1.0 - 0.65 * fadeB) * (1.0 - smoothstep(0.50, 0.64, dropB)),
                    1.0 - smoothstep(2.13, 2.77, heRaw), liteB);
    let fillB = uniform.aw_pourNew5.z * step(0.5, turnLength) * overLip * smoothstep(-0.62, -0.1, reachB)
              * shoreB * freeB;
    let floorB = (1.0 - liteB) * step(0.5, turnLength) * overLip * shoreB
               * smoothstep(0.01, 0.17, dropB) * (1.0 - smoothstep(0.60, 0.668, dropB));
    let closeA = wetRing * max(fillB, 0.97 * floorB);
    // On the combined low rim mesh, ease the clear apron and the crest
    // into the stream and lose the corners before the main sheet opens.
    let combined = uniform.aw_pourMore.z * (1.0 - mist);
    let crestEdge = smoothstep(0.0, 0.46, side) * smoothstep(-0.86, -0.08, heRaw);
    let crestFade = mix(1.0, crestEdge, combined * (1.0 - smoothstep(0.0, 0.56, he)));
    let bankB = mix(1.0, shoreB, step(0.5, turnLength) * overLip);
    // Viewed from below, the clear upstream apron would project as a
    // second straight shelf through the falling sheet. Keep the visible
    // surface above the lip, feather the apron when seen edge-on.
    let viewSlope = normalize(uniform.view_position - vPositionW).y;
    let exposed = smallFall * smoothstep(3.95, 4.12, vPositionW.y) * (1.0 - smoothstep(9.1, 9.35, vPositionW.y));
    let approachA = mix(1.0, mix(0.026, 1.0, smoothstep(0.02, 0.40, viewSlope)), exposed);
    // Feed the centre of the final curtain into its moving lanes.
    let valley = smallFall * (1.0 - smoothstep(4.55, 4.98, vPositionW.y));
    let offsetB = lowerCost * valley;
    let mainB = smoothstep(19.91 - 0.08 * offsetB, 20.14 - 0.12 * offsetB, vUv1.y)
              * (1.0 - smoothstep(22.75 - 0.57 * offsetB, 23.1 - 0.39 * offsetB, vUv1.y));
    let strandB = smoothstep(0.28, 0.72, 0.76 * lane2 + 0.24 * awWNoise(vec2f(vUv1.y * 3.7, born * 0.95)));
    let crestA = smoothstep(-0.08, 0.13, heRaw + 0.18 * (strandB - 0.5));
    // On the low final fall, follow the part of the shoulder that
    // crosses the rock arch. The separate right strand starts below 19.82.
    let rightB = lowerCost * valley * (1.0 - smoothstep(21.15, 22.08, vUv1.y));
    let shiftB = heRaw - 0.63 * rightB;
    let bridgeA = valley * mix(0.86, 1.0, lowerCost) * mainB * crestA
                * (1.0 - smoothstep(0.68 + 0.08 * lowerCost, 2.04, shiftB)) * smoothstep(0.0, 0.4, side);
    let apron = mix(approachA, smoothstep(0.38, 0.62, viewSlope), valley);
    let underside = step(0.5, turnLength) * (1.0 - smoothstep(-0.042, 0.005, viewSlope));
    let baseA = 1.0 - underside * (1.0 - smoothstep(0.50, 1.17, heRaw));
    // The low lanes meet the foam at different arc lengths. Release
    // the white over the final 29 cm of height, before the sheet can
    // write depth through the pond. Stagger the ends with the current.
    let frothDrift = awWNoise(vec2f(vUv1.y * 3.4, born * 2.4));
    let reachEnd = dropB + 0.154 * (frothDrift - 0.5);
    let meetB = 1.0 - liteB * overLip * smoothstep(0.315, 0.605, reachEnd);
    // Keep blue water behind the lanes right up to the pool. A
    // single fade here would expose the brown cliff through the sheet.
    let shallowB = liteB * overLip * shoreB * freeB * smoothstep(22.71, 23.33, vUv1.y)
                 * smoothstep(0.23, 0.38, dropB)
                 * (1.0 - smoothstep(0.585, 0.668, dropB + 0.058 * (frothDrift - 0.5)));
    let alpha = max(max(max(max(aw, clearA * wetRing * apron) * baseA * bankB, closeA) * meetB, shallowB), mix(0.23 + 0.30 * strandB, mix(0.36 + 0.14 * strandB, 0.98 + 0.02 * strandB, rightB), lowerCost) * bridgeA) * crestFade;
    let wf = white * mix(1.0, mask, step(0.001, back)) * clamp(aw / max(alpha, 0.001), 0.0, 1.0);
    // (v13, stage 06's note 4) the crest: where the sheet is still smooth (over the lip and for a moment under it) it
    // was drawn as glass, and the long fall's glass stood in the island's shade: near-black notches between the white
    // threads. With crest set, the smooth sheet is pale, lit water instead: it brightens up the stream's last stretch,
    // is brightest where it bends over the lip, and the white takes over from it lane by lane as before
    let cr = uniform.aw_pourNew.x * smoothstep(mix(-0.6 * reach, -startUp + 0.05 * reach, cwOn), mix(0.05, -startUp + 0.45 * reach, cwOn), heRaw);
    let wOut0 = max(wf, cr) * (1.0 - uniform.aw_pourNew.w * (1.0 - up));      // (v13) dim: less of the white, more of the water's own colour (the white's hue is kept)
    let wOut = max(wOut0, froth);      // (v13) and the froth spilling over a wheel's boards
    // (v13) a veil over its sheet was one flat white (0.8), and laid over the sheet's brighter and dimmer lumps it took a third off
    // the marks that show the fall's speed. With veilShade the mist carries the light and dark of the pattern it reads (the sheet's
    // own, with veilWith), so over the sheet it is the sheet's own colour and only softens its gaps and sides
    let mistyS = max(mist * (1.0 - uniform.aw_pourNew2.z * (1.0 - fillZ * (1.0 - mask))), tail * 0.8);      // where the veil fills in a lane it is the mist's own flat white; over a rope it stays the pattern's light and dark, so the marks keep their strength
    awPOut = vec4f(wOut, mix(mix(uniform.aw_pourNew3.w, mix(shadeB, 0.8, mistyS), clamp(wf / max(wOut0, 0.001), 0.0, 1.0)), mix(0.78, 1.0, mix(0.5, glint, fBead)) * uniform.aw_wheel3.w, froth), max(alpha, froth * 0.96), uniform.aw_pourMore.x * smoothstep(0.0, 0.3, way));
    // At a grazing angle a single pixel covers much of the width of
    // the rim sheet. Average those lanes into one soft profile. UV1.y
    // runs from 12 - RIM_FAN to 12 + RIM_FAN across that sheet.
    let profile = uniform.aw_pourNew2.x * (1.0 - mist) * (1.0 - smoothstep(0.04, 0.17, facing)) * smoothstep(6.0, 18.0, he);
    let band = 1.0 - smoothstep(0.12, 0.94, abs(vUv1.y - 12.0) / 6.8);
    awPOut = mix(awPOut, vec4f(0.98, 0.84, 0.84 * band, awPOut.w), profile);
    if (fillB > 0.0) {
        // Carry two ripple scales through the turn on the same clock as
        // the falling lanes. Blend the white in over about 20 cm of arc.
        let ride = awWNoise(vec2f(vUv1.y * 3.1, born * 6.2)) * 0.62
                 + awWNoise(vec2f(vUv1.y * 7.7 + 9.0, born * 12.3)) * 0.38;
        let crestBlue = 0.012 + 0.135 * smoothstep(0.22, 0.86, ride)
                      + liteB * 0.421 * (1.0 - smoothstep(0.16, 0.41, dropB)) * smoothstep(-0.13, 0.10, reachB);
        let frothB = smoothstep(0.12, 0.94, reachB + (ride - 0.5) * 0.17);
        let laneB = smoothstep(0.28, 0.76, shadeB);
        let pourB = mix(crestBlue, mix(0.29 + 0.54 * laneB, max(0.458 + 0.18 * ride + 0.11 * smoothstep(0.45, 0.61, dropB), awPOut.x), liteB), frothB);
        awPOut = vec4f(mix(awPOut.x, pourB, fillB), mix(awPOut.y, 0.38 + mix(0.14 + 0.44 * laneB, 0.48, liteB) * frothB, fillB), awPOut.z, awPOut.w);
    }
    let pondB = 1.0 - meetB;
    awPOut.x = mix(awPOut.x, 0.645 + 0.284 * frothDrift, pondB);
    awPOut.y = mix(awPOut.y, 0.701 + 0.208 * frothDrift, pondB);
    // Let moving blue lanes separate the foam on the downhill face.
    let faceB = step(0.5, turnLength) * (1.0 - liteB) * overLip * smoothstep(0.12, 0.25, dropB);
    let shineB = 0.81 - 0.15 * (1.0 - smoothstep(0.17, 0.74, shadeB));
    awPOut.x = max((0.735 + 0.05 * shadeB) * floorB, awPOut.x * mix(1.0, shineB, faceB));
    awPOut.y *= mix(1.0, 0.906, faceB);
    awPOut.y = max(awPOut.y, 0.44 * floorB);
    // The last 25 cm of the high landing overlap the pool.
    // Release each lane separately in height and keep the reflection
    // moving across the contact on both settings.
    let foot5 = step(0.5, turnLength) * overLip * smoothstep(0.225, 0.54, dropB) * shoreB;
    let run5 = smoothstep(0.184, 0.821, frothDrift);
    let grain5 = smoothstep(0.21, 0.79, shadeB);
    let crest5 = mix(0.46 + 0.153 * run5 + 0.213 * grain5, 0.687 + 0.107 * run5, liteB);
    let height5 = dropB + 0.079 * (run5 - 0.5);
    let flow5 = 1.0 - smoothstep(0.407, 0.68, height5);
    awPOut.x = mix(awPOut.x, crest5, foot5 * mix(0.037, 0.91, liteB));
    awPOut.y = mix(awPOut.y, mix(0.33 + 0.28 * grain5 + 0.08 * run5, 0.491 + 0.184 * run5, liteB), foot5 * mix(0.35, 1.0, liteB));
    awPOut.z *= 1.0 - (1.0 - liteB) * foot5 * (1.0 - flow5);
    // A transparent layer cannot hide the sloping bed. Keep coverage
    // up to the waterline while releasing the white independently.
    let bed5 = (1.0 - liteB) * foot5 * smoothstep(0.26, 0.39, dropB)
             * (1.0 - smoothstep(0.584, 0.666, dropB + 0.021 * (run5 - 0.5)));
    awPOut.z = max(awPOut.z, (0.882 + 0.083 * grain5) * bed5);
    awPOut.x = mix(awPOut.x, 0.675 + 0.075 * run5, bed5 * (1.0 - flow5) * 0.38);
    let skim5 = bed5 * (1.0 - flow5);
    awPOut.y = mix(awPOut.y, 0.534 + 0.146 * run5, skim5 * 0.56);
    let shore5 = smoothstep(0.457, 0.595, dropB) * foot5;
    awPOut.x = max(awPOut.x, (0.665 + 0.079 * run5) * shore5);
    awPOut.y = max(awPOut.y, (0.476 + 0.121 * run5) * shore5);
    // Keep the high strands cool as the low tier turns to mist.
    awPOut.y = mix(awPOut.y, min(awPOut.y, 0.64), foot5);
    // A moving drift bends the broader lanes. The ends of the lanes
    // slide up and down as the white breaks into the impact foam.
    let wake5 = awWNoise(vec2f(vUv1.y * 4.7 + 11.6, born * 2.3));
    let glints5 = awWNoise(vec2f(vUv1.y * 11.3 + (wake5 - 0.5) * 0.87, born * 2.17));
    let pulse5 = sin(6.1 * born + vUv1.y * 15.84 + wake5 * 3.0);
    let threads5 = smoothstep(0.17, 0.84, glints5) - 0.5 + mix(0.397, 0.208, liteB) * pulse5;
    let stagger5 = dropB + (wake5 - 0.5) * 0.238;
    let change5 = foot5 * (1.0 - smoothstep(0.549, 0.795, stagger5));
    let liftLane5 = mix(0.104, 0.092, liteB);
    awPOut.x = mix(awPOut.x, clamp(awPOut.x + liftLane5 + mix(0.314, 0.312, liteB) * threads5,
                                    mix(0.618, 0.686, liteB), mix(0.838, 0.909, liteB)), change5);
    awPOut.y = mix(awPOut.y, clamp(awPOut.y + 0.042 + 0.217 * threads5, 0.451, 0.683), change5);
    // Brighten the cool water underneath the moving white at the turn.
    let arc5 = step(0.5, turnLength) * liteB * overLip * shoreB
             * smoothstep(0.047, 0.166, dropB) * (1.0 - smoothstep(0.453, 0.61, dropB));
    awPOut.x = mix(awPOut.x, min(0.909, awPOut.x + 0.116 + 0.152 * threads5), arc5);
    awPOut.y = mix(awPOut.y, min(0.662, awPOut.y + 0.15), arc5);
    let toe5 = foot5 * smoothstep(0.472, 0.595, dropB);
    awPOut.x = max(awPOut.x, (0.802 - liteB * 0.014 + 0.068 * pulse5) * toe5);
    awPOut.y = max(awPOut.y, (0.611 + 0.071 * pulse5) * toe5);
    let joinB = valley * lowerCost * mainB * (1.0 - smoothstep(0.68, 1.92, heRaw));
    awPOut.x *= 1.0 - mix(0.54, 0.17, rightB) * joinB;
    awPOut.x = max(awPOut.x, bridgeA * mix(0.04 + 0.17 * strandB, mix(0.18 + 0.42 * strandB, 0.61 + 0.31 * strandB, rightB), lowerCost) * smoothstep(-0.19, 0.67, heRaw));
    awPOut.y = max(awPOut.y, bridgeA * mix(0.24 + 0.44 * strandB, mix(0.4 + 0.25 * strandB, 0.71 + 0.21 * strandB, rightB), lowerCost));
    // The arched opening lies below the first white shoulder. Continue
    // its right-middle lanes down the face, with a moving edge. Leave
    // both the separate right strand and the split on the left clear.
    // The next shelf up shares these arc and cross-water coordinates
    // at its foot. Only the middle strip of the bottom fall carries
    // the half-range strand tag, on both the raw and packed meshes.
    let lowerStrip = lowerCost * valley * (1.0 - smoothstep(0.03, 0.10, abs(vVertexColor.b - 0.5)));
    let archSpan = smoothstep(19.91, 20.30, vUv1.y) * (1.0 - smoothstep(21.55, 22.04, vUv1.y));
    let archRun = heRaw + (strandB - 0.5) * 0.28;
    let archCover = lowerStrip * archSpan * smoothstep(0.79, 1.39, archRun)
                  * (1.0 - smoothstep(2.78, 4.55, archRun + 0.53 * (0.5 - strandB))) * smoothstep(0.0, 0.24, side);
    awPOut.z = max(awPOut.z, (0.645 + 0.244 * strandB) * archCover);
    awPOut.x = max(awPOut.x, (0.201 + 0.625 * strandB) * archCover);
    awPOut.y = max(awPOut.y, (0.351 + 0.493 * strandB) * archCover);
    // On the low sheet the strip gets wider on its way down.
    // Dim the upper shoulder and taper its outside edge. Keep the
    // coverage over the opening, where the white separates into lanes.
    let face9 = lowerStrip * smoothstep(0.03, 0.50, heRaw) *
                (1.0 - smoothstep(2.97, 3.61, heRaw)) * (1.0 - smoothstep(21.89, 22.25, vUv1.y));
    let rim9 = 1.0 - smoothstep(19.98, 20.55, vUv1.y);
    let crown9 = lowerStrip * smoothstep(-0.13, 0.16, heRaw) *
                 (1.0 - smoothstep(0.91, 1.47, heRaw)) * smoothstep(20.27, 20.72, vUv1.y);
    awPOut.x *= (1.0 - 0.403 * crown9) * (1.0 - (0.23 - 0.133 * strandB) * face9);
    awPOut.y *= 1.0 - (0.145 - 0.087 * strandB) * face9;
    awPOut.z *= 1.0 - 0.42 * face9 * rim9;
    // Continue the same current under the arch where the bank
    // turns away. Increase the wet area only after the turn.
    let lower9 = lowerStrip * smoothstep(2.495, 3.25, heRaw) *
                 (1.0 - smoothstep(5.54, 6.16, archRun)) * smoothstep(0.01, 0.31, side);
    let bed9 = lower9 * smoothstep(20.21, 20.73, vUv1.y) * (1.0 - smoothstep(22.52, 23.04, vUv1.y));
    let froth9 = smoothstep(21.81, 22.47, vUv1.y);
    // Continue the fine lanes through the turn instead of leaving
    // a smooth layer over the open rock. The lane follows the sheet.
    let thread9 = smoothstep(0.27, 0.77, awWNoise(vec2f(vUv1.y * 8.93 + 0.4 * strandB, born * 1.83)));
    let rib9 = thread9 - 0.50;
    awPOut.z = max(awPOut.z, (0.635 + 0.235 * strandB + 0.13 * rib9) * bed9);
    awPOut.x = max(awPOut.x, (0.106 + 0.331 * strandB + 0.238 * froth9 + 0.526 * rib9) * bed9);
    awPOut.y = max(awPOut.y, (0.214 + 0.292 * strandB + 0.24 * froth9 + 0.226 * rib9) * bed9);
    let outer9 = lowerStrip * smoothstep(2.28, 3.18, heRaw) *
                 (1.0 - smoothstep(20.57, 21.04, vUv1.y));
    awPOut.z *= 1.0 - 0.412 * outer9;
    let flank9 = lowerStrip * (1.0 - smoothstep(20.55, 21.05, vUv1.y)) *
                 smoothstep(1.28, 2.17, heRaw) * (1.0 - smoothstep(3.48, 4.3, heRaw)) * smoothstep(0.015, 0.48, side);
    awPOut.x = mix(awPOut.x, min(0.84, awPOut.x + 0.306 + 0.191 * rib9), flank9);
    awPOut.y = mix(awPOut.y, min(0.784, awPOut.y + 0.153), flank9);
    awPOut.z = max(awPOut.z, (0.64 + 0.185 * rib9) * flank9);
    // Continue the narrow left strand below the split. It follows
    // the curved strip, leaving air between its crest and the rock.
    let sweep8 = vUv1.y + 0.047 * (strandB - 0.5);
    let ribbon8 = smoothstep(22.08, 22.35, sweep8) * (1.0 - smoothstep(22.532, 22.822, sweep8));
    // The exposed tip starts after the turn. Measure along the
    // centre of the arc to clear the lip even on the faster lanes.
    let tail8 = smoothstep(0.655, 0.959, heRaw) * (1.0 - smoothstep(2.31, 3.52, archRun));
    let thread8 = lowerStrip * ribbon8 * tail8 * smoothstep(0.06, 0.39, side);
    awPOut.z = max(awPOut.z, (0.71 + 0.22 * strandB) * thread8);
    awPOut.x = max(awPOut.x, (0.473 + 0.421 * strandB) * thread8);
    awPOut.y = max(awPOut.y, (0.58 + 0.29 * strandB) * thread8);
    // Where the ribbons begin to overlap, retain the thin body
    // of blue water in the troughs. More white here washes the long
    // lanes out, so transfer the pattern to the surface underneath.
    let meet10 = heRaw + 0.29 * (strandB - 0.5) + 0.235 * rib9;
    // The same arc distance is still more than a metre above the
    // pool on the low central sheet. Release these lanes at the actual
    // water surface instead. The separate high tongues keep their fade.
    let merged12 = uniform.aw_pourLip.w > 2.5;
    let height12 = vPositionW.y + 0.166 * (strandB - 0.5) + 0.094 * rib9;
    let surface12 = smoothstep(0.001, 0.415, height12);
    let base10 = lowerStrip * smoothstep(3.15, 4.27, meet10) *
                 select(1.0 - smoothstep(5.88, 6.52, heRaw), surface12, merged12) * smoothstep(0.0, 0.27, side);
    let water10 = base10 * smoothstep(20.51, 20.96, vUv1.y);
    let west10 = smoothstep(21.80, 22.32, vUv1.y);
    let lane10 = awWNoise(vec2f(vUv1.y * 13.3 + 0.23 * strandB, born * 1.56));
    let pale10 = smoothstep(0.32 - 0.051 * west10, 0.77, 0.51 * lane10 + 0.49 * thread9);
    awPOut.x = mix(awPOut.x, 0.409 + 0.029 * west10 + (0.431 - 0.057 * west10) * pale10, water10);
    awPOut.y = mix(awPOut.y, 0.451 + 0.033 * west10 + (0.313 - 0.054 * west10) * pale10, water10);
    awPOut.z = mix(awPOut.z, 0.785 + 0.141 * pale10, water10);
    // Only water.lite.falls uses 2.55. The separate high tongues and both rims use 2.50.
    if (uniform.aw_pourLip.w > 2.5 && lowerStrip > 0.0 && heRaw > 1.53 && heRaw < 6.1) {
        // All three layers turn at different heights. Give them one
        // outside edge, measured across the bent sheet of water.
        let turn11 = lowerStrip * smoothstep(1.85, 2.63, heRaw)
                   * (1.0 - smoothstep(4.29, 5.12, heRaw));
        let left11 = turn11 * smoothstep(22.23, 22.54, vUv1.y);
        let hem11 = 1.0 - smoothstep(22.41, 22.95, vUv1.y);
        awPOut.z = mix(awPOut.z, hem11 * 0.90, left11);
        awPOut.x = mix(awPOut.x, 0.737 + 0.135 * strandB, left11);
        awPOut.y = mix(awPOut.y, 0.737 + 0.095 * strandB, left11);
        // Carry highlights down the left lane. Keep the base layer
        // in the troughs and reduce the light on the right at the foot.
        let west11 = smoothstep(21.72, 22.33, vUv1.y);
        let fall11 = lowerStrip * smoothstep(2.12, 3.47, heRaw)
                   * (1.0 - smoothstep(5.44, 6.1, heRaw)) * smoothstep(20.47, 20.96, vUv1.y)
                   * (1.0 - smoothstep(22.35, 22.61, vUv1.y));
        let bottom11 = smoothstep(4.55, 5.12, heRaw) * (1.0 - west11);
        let flare11 = smoothstep(0.26, 0.81, 0.61 * lane10 + 0.39 * thread9);
        let mid11 = (1.0 - smoothstep(3.83, 4.52, heRaw)) * (1.0 - west11);
        let glint11 = (0.230 * flare11 - 0.024 + 0.038 * west11) * (1.0 - bottom11)
                    - (0.048 + 0.087 * pale10) * bottom11 + 0.179 * mid11 * (lane10 - 0.5);
        let strand11 = mid11 * smoothstep(2.37, 3.22, heRaw) * smoothstep(20.71, 21.14, vUv1.y);
        let ripple11 = smoothstep(0.25, 0.79, awWNoise(vec2f(vUv1.y * 19.75, born * 1.64))) - 0.5;
        let bend11 = lowerStrip * smoothstep(1.53, 1.84, heRaw)
                   * (1.0 - smoothstep(2.76, 3.35, heRaw))
                   * smoothstep(20.19, 20.72, vUv1.y) * (1.0 - smoothstep(21.31, 21.73, vUv1.y));
        let gleam11 = bend11 * (0.038 + 0.240 * strandB);
        awPOut.x = clamp(awPOut.x + gleam11 + (glint11 + 0.311 * strand11 * ripple11) * fall11, 0.0, 1.0);
        awPOut.y = clamp(awPOut.y + 0.68 * gleam11 + 0.71 * (glint11 + 0.311 * strand11 * ripple11) * fall11, 0.0, 1.0);
        awPOut.z = clamp(awPOut.z + 0.314 * gleam11 + 0.049 * (flare11 + 0.66 * west11) * fall11, 0.0, 1.0);
    }
    // A common bed of blue water underneath the bright low lanes.
    // Use metres across the sheet so the fill follows the bend.
    if (merged12 && lowerStrip > 0.0 && heRaw > 1.68 && heRaw < 5.85) {
        let along13 = heRaw;
        let cross13 = vUv1.y;
        let inner13 = lowerStrip * smoothstep(20.17,20.62,cross13) * (1.0 - smoothstep(22.52,22.70,cross13));
        let slope13 = smoothstep(1.68,2.17,along13) * (1.0 - smoothstep(2.94,3.61,along13));
        let crest13 = slope13 * inner13 * smoothstep(21.20,21.78,cross13);
        awPOut.x -= 0.062 * crest13;
        awPOut.y -= 0.072 * crest13;
        let shoulder13 = smoothstep(22.21,22.46,cross13) * inner13
                       * smoothstep(1.68,2.37,along13) * (1.0 - smoothstep(4.04,4.83,along13));
        let ripple13 = smoothstep(0.31,0.76,0.68 * lane10 + 0.32 * strandB) - 0.50;
        awPOut.x += (-0.004 + 0.753 * ripple13) * shoulder13;
        awPOut.y += (-0.087 + 0.496 * ripple13) * shoulder13;
        let bed13 = inner13 * smoothstep(2.94,3.44,along13) * (1.0 - smoothstep(4.49,5.31,along13));
        let join13 = bed13 * (1.0 - smoothstep(0.007,0.143,abs(cross13-21.866)));
        awPOut.x = mix(awPOut.x, 0.623 + 0.178 * ripple13, join13);
        awPOut.y = mix(awPOut.y, 0.566 + 0.152 * ripple13, join13);
        awPOut.z = mix(awPOut.z, 0.872, join13);
        let ridge13 = bed13 * smoothstep(21.87,22.06,cross13) * (1.0 - smoothstep(22.19,22.48,cross13))
                    * smoothstep(3.65,4.18,along13) * smoothstep(0.41,0.74,awPOut.x);
        awPOut.x = min(1.0, awPOut.x + 0.135 * ridge13);
        awPOut.y = min(1.0, awPOut.y + 0.104 * ridge13);
        let deep13 = bed13 * (1.0 - smoothstep(21.31,21.51,cross13));
        let right13 = inner13 * (1.0 - smoothstep(20.94,21.36,cross13))
                    * smoothstep(3.35,4.03,along13) * (1.0 - smoothstep(4.87,5.85,along13));
        let floor13 = max(deep13, right13);
        awPOut.x = mix(awPOut.x, max(awPOut.x, 0.556 + 0.043 * ripple13), floor13);
        awPOut.y = mix(awPOut.y, max(awPOut.y, 0.530 + 0.034 * ripple13), floor13);
        awPOut.z = mix(awPOut.z, max(awPOut.z, 0.764), floor13);
        awPOut.x = clamp(awPOut.x + (0.044 + 0.195 * ripple13) * right13, 0.0, 1.0);
        awPOut.y = clamp(awPOut.y + (0.031 + 0.153 * ripple13) * right13, 0.0, 1.0);

        // A highlight travels across the lower arc as well as down.
        // Preserve the water between two highlights on the inside curve.
        let arc16 = inner13 * smoothstep(2.55,3.39,along13)
                  * (1.0 - smoothstep(4.98,5.78,along13));
        let phase16 = tauRide - uniform.aw_waterClock.x;
        let drift16 = awWNoise(vec2f(4.81 * cross13, phase16 * 2.94)) - 0.5;
        let trace16 = cross13 + 0.212 * drift16 + 0.04 * rib9;
        let swing16 = awWNoise(vec2f(trace16 * 9.23, phase16 * 3.01));
        let mist16 = awWNoise(vec2f(trace16 * 15.78, phase16 * 4.54));
        let flash16 = smoothstep(0.270,0.748,0.62 * swing16 + 0.38 * mist16);
        let west16 = smoothstep(21.90,22.32,cross13);
        let turn16 = smoothstep(22.03,22.24,cross13) * (1.0 - smoothstep(22.41,22.61,cross13));
        let right16 = (1.0 - smoothstep(21.15,21.65,cross13));
        let width16 = 0.65 + 0.11 * turn16 + 0.06 * right16;
        let bed16 = 0.480 + 0.014 * west16 + 0.018 * right16;
        let crest16 = 0.438 + 0.082 * west16;
        let surface16 = clamp(awPOut.x, bed16, 0.91 + 0.07 * west16);
        let tone16 = mix(surface16, bed16 + crest16 * flash16, width16);
        awPOut.x = mix(awPOut.x, tone16, arc16);
        awPOut.y = mix(awPOut.y, 0.480 + 0.423 * flash16 + 0.041 * west16, arc16 * width16);
        awPOut.z = mix(awPOut.z, 0.788 + 0.136 * flash16, arc16);
        awPlungeCool = arc16 * (0.130 - 0.069 * west16 + 0.166 * right16 + 0.227 * (1.0 - flash16));
    }
    if (merged12 && lowerStrip > 0.0 && heRaw > 5.19) {
        let fill12 = smoothstep(5.19, 6.43, heRaw) * water10;
        let surges12 = smoothstep(0.221, 0.736, 0.51 * lane10 + 0.31 * thread9 + 0.18 * strandB);
        awPOut.x = mix(awPOut.x, 0.405 + 0.591 * surges12, fill12);
        awPOut.y = mix(awPOut.y, 0.485 + 0.485 * surges12, fill12);
        awPOut.z = mix(awPOut.z, 0.621 + 0.324 * surges12, fill12);
        awPOut.z *= 0.38 + 0.62 * smoothstep(0.02, 0.23, vPositionW.y);
        // A broken white foot softens into the stream before the spray.
        let turn12 = fill12 * (1.0 - smoothstep(0.37, 0.765, height12));
        awPOut.x = mix(awPOut.x, 0.795 + 0.195 * strandB, 0.92 * turn12);
        awPOut.y = mix(awPOut.y, 0.739 + 0.144 * strandB, 0.89 * turn12);
    }
    // The low central sheet bends out toward the camera. Open the
    // spaces between tongues as they accelerate through the last metre.
    if (merged12 && lowerStrip > 0.0 && heRaw > 5.66) {
        let phase15 = tauRide - uniform.aw_waterClock.x;
        let sway15 = awWNoise(vec2f(vUv1.y * 3.4, phase15 * 3.16)) - 0.5;
        let strand15 = vUv1.y + 0.167 * sway15 + 0.042 * rib9;
        let slip15 = awWNoise(vec2f(strand15 * 10.2, phase15 * 2.68));
        let fizz15 = awWNoise(vec2f(strand15 * 23.5, phase15 * 4.41));
        let stream15 = smoothstep(0.208,0.735,0.48 * slip15 + 0.263 * fizz15 + 0.257 * lane10);
        let open15 = smoothstep(0.024,0.429,stream15);
        let drop15 = smoothstep(5.66,6.49,heRaw) * lowerStrip * smoothstep(20.27,20.78,vUv1.y) * (1.0 - smoothstep(22.64,22.95,vUv1.y));
        let far15 = smoothstep(6.5,16.6,length(uniform.view_position - vPositionW));
        let level15 = vPositionW.y + 0.28 * sway15 + 0.12 * (fizz15 - 0.5);
        let spray15 = 1.0 - smoothstep(0.429,0.931,level15);
        let haze15 = smoothstep(-0.047,0.452,level15);
        let energy15 = 0.352 + 0.636 * stream15;
        let ice15 = 0.456 + 0.491 * stream15;
        awPOut.x = mix(awPOut.x,energy15 - 0.092 * far15 * stream15,drop15);
        awPOut.y = mix(awPOut.y,ice15 - 0.109 * far15,drop15);
        let film15 = (0.162 + 0.749 * open15) * (1.0 - 0.662 * spray15 - 0.014 * far15);
        awPOut.z = mix(awPOut.z,film15 * smoothstep(0.02,0.39,side),drop15);
        awPOut.z *= haze15;
        let mist15 = (1.0 - far15) * drop15 * smoothstep(0.064,0.24,level15)
                     * (1.0 - smoothstep(0.282,0.494,level15)) * smoothstep(0.077,0.664,slip15);
        awPOut.x = mix(awPOut.x,0.963,mist15);
        awPOut.y = mix(awPOut.y,0.911,mist15);
        awPOut.z = mix(awPOut.z,0.828,mist15) * smoothstep(0.0,0.183,vPositionW.y);
        awPlungeSpray = mist15;
        awPlungeCool = drop15 * (0.17 + 0.52 * (1.0 - stream15));
    }
    // White threads on the four short ledge faces. The underlying
    // glass, the first row and the foot of each fall keep their fade.
    if (vPositionW.y > 9.85 && vPositionW.y < 19.70 && vPositionW.z < -64.0 && vPositionW.x < -63.5) {
        // Fade at all four bounds. The foam shelf ends at 17.57 m
        // but the top fall continues up to its 19.32 m crest.
        let endBounds = smoothstep(9.85, 10.37, vPositionW.y) * (1.0 - smoothstep(19.12, 19.70, vPositionW.y));
        let sideBounds = smoothstep(64.0, 65.2, -vPositionW.z) * smoothstep(63.5, 64.6, -vPositionW.x);
        let downStep = smoothstep(0.05, 0.39, heRaw) * smoothstep(0.10, 0.55, awPOut.z) * endBounds * sideBounds;
        let bubbles = smoothstep(0.26, 0.75, 0.26 * lump + 0.27 * lane2 + 0.17 * mix(0.5, streak, fStreak) + 0.30 * awWNoise(vec2f(vUv1.y * 8.7, born * 5.3)));
        awPOut.x = mix(awPOut.x, 0.30 + 0.68 * bubbles, downStep * 0.83);
        awPOut.y = mix(awPOut.y, 0.21 + 0.76 * bubbles, downStep * 0.83);
        awPOut.z *= 1.0 - 0.24 * downStep * (1.0 - bubbles);
    }
    return awPOut;
}
#endif
`;

export const POUR_NORMAL_WGSL = /* wgsl */ `
#include "awWaterPS"
#include "awAirPS"
fn getNormal() {
    dNormalW = normalize(dVertexNormalW);
    // Froth scatters light from every side, so it takes the low sun even where its sheet stands edge-on
    // to it. The engine runs this after getAlbedo, which has already marked the wheel's water.
    if (awPaddleFoam > 0.5) {
        dNormalW = normalize(mix(dNormalW,uniform.aw_airSunDir.xyz,0.65*smoothstep(0.58,0.90,uniform.aw_airSunDir.z)));
    }
}
`;

export const POUR_DIFFUSE_WGSL = /* wgsl */ `
#include "awWaterPS"
#include "awAirPS"
fn getAlbedo() {
    let s = awPour();
    // thin white water is a little blue-grey (the look-and-light skill's splash recipe: shade between strands), a rope's core white
    let wet = mix(uniform.aw_waterFoam * mix(vec3f(0.5, 0.74, 1.0), vec3f(0.32, 0.58, 0.98), uniform.aw_pourTop.z), uniform.aw_waterFoam, s.y);
    // up the stream from the lip the clear sheet is the stream's own blue; it pales to the glass colour at the lip
    dAlbedo = mix(uniform.aw_pourGlass.rgb * mix(vec3f(0.62, 0.8, 0.92), vec3f(1.0), smoothstep(-0.7 * uniform.aw_pourLip.y, -0.05, vUv1.x)), wet, s.x);
    // Reduce the warm diffuse response as airborne droplets replace
    // the sheet. Their skylight is already included in emission.
    if (awMillShade > 0.0) { dAlbedo *= 0.028; }
    // The mill's wall is in shade at dawn and midday. From the afternoon on the sun comes round
    // to it, and the wheel's water takes that light as the wood behind it does.
    if (awPaddleFoam > 0.5) {
        let roundW = smoothstep(0.58,0.90,uniform.aw_airSunDir.z);
        dAlbedo += vec3f(0.24,0.25,0.26)*(roundW*awMillShade*awMillShade);
    }
    dAlbedo *= 1.0 - smoothstep(0.0, 0.46, awFootLight);
#ifdef AW_TWIN
    dAlbedo *= s.z / max(max(s.z, 0.06 * awGap), 0.0001);
#endif
}
`;

export const POUR_OPACITY_WGSL = /* wgsl */ `
#include "awWaterPS"
fn getOpacity() {
    dAlpha = awPour().z;
#ifdef AW_TWIN
    dAlpha = max(dAlpha, 0.06 * awGap);      // an open gap keeps a thin cover that carries no water, only the light added in getEmission
#endif
}
`;

export const POUR_EMISSION_WGSL = /* wgsl */ `
#include "awWaterPS"
#include "awAirPS"
uniform aw_waterSheen: vec4f;
fn getEmission() {
    let s = awPour();
    // Froth is a neutral white and the thin water a light blue-grey, as in the design.
    // No sky reflection: the water's own cover says how much of each shows.
    if (awPaddleFoam > 0.5) {
        let frostW = clamp(awPaddleFoam-1.0,0.0,1.0);
        dEmission = mix(vec3f(0.63,0.94,1.33),vec3f(0.99,1.0,1.015),frostW) * (awMillShade*awMillShade);
        return;
    }
    let p = vPositionW;
    let v = normalize(uniform.view_position - p);
    let n = dNormalW;
    let r = reflect(-v, n);
    let cosV = clamp(abs(dot(v, n)), 0.0, 1.0);
    let fres = 0.02 + 0.98 * pow(1.0 - cosV, 5.0);
    let sky = awSky(normalize(vec3f(r.x, max(r.y, 0.03), r.z)));
    let inside = dAlbedo * uniform.aw_airWater.rgb * (1.0 - s.x);
    // the game's own light for falling water: the sky's sheen on the smooth sheet, the white water's own light (so it
    // stays white in the island's shade), a rope's core brighter than its thin edges; the lower part of a long fall
    // glows a cool white, so it reads as mist against bright cloud and not as grey
    let glow = uniform.aw_waterFoam * mix(mix(vec3f(0.42, 0.66, 0.95), vec3f(0.28, 0.52, 0.93), uniform.aw_pourTop.z), vec3f(1.0), s.y) * (s.x * uniform.aw_waterSheen.y * mix(mix(0.62, 0.5, uniform.aw_pourTop.z), 1.0, s.y)) + vec3f(0.86, 0.95, 1.0) * (s.x * s.w * mix(0.55, 1.0, s.y));
    dEmission = sky * (fres * uniform.aw_waterSheen.x * (1.0 - s.x)) + glow + inside;
    dEmission *= mix(vec3f(1.0), vec3f(0.52, 0.813, 1.118), awPlungeCool);
    dEmission += vec3f(0.253, 0.345, 0.453) * awPlungeSpray;
    if (awMillShade > 0.0) {
        dEmission = mix(vec3f(0.013,0.021,0.030),vec3f(1.02,1.09,1.15),awMillShade*awMillShade);
        // The timber contributes warm reflected light to the
        // descending water. Keep the four outlet ropes in skylight.
        let clearW = 1.0-smoothstep(0.39,0.79,awMillShade);
        dEmission *= mix(vec3f(1.0),vec3f(0.94,1.005,1.065),clearW);
    }
    // The long fall alone carries this signal. Keep the sky and
    // other water unchanged, including the rim and upper fringe.
    if (awFootLight > 0.0) {
        dEmission = mix(dEmission, mix(vec3f(0.88,1.01,1.17),vec3f(0.96,0.99,1.08),smoothstep(54.0,127.0,length(uniform.view_position-vPositionW))) * (0.41 + 1.21 * awFootLight),
                        smoothstep(0.0, 0.365, awFootLight));
        dEmission *= 1.0 - awDeepShade;
        // Early light boosts the whole scene. Use the game's actual
        // sun direction so the same grey channels survive that change.
        let earlyLight = smoothstep(0.54,0.90,-uniform.aw_airSunDir.x)
                       * (1.0-smoothstep(0.13,0.54,uniform.aw_airSunDir.y));
        // Dawn exposure rises against the pale sky. Lower only the
        // shaded parts of the distant streams, before the cloud fade.
        let dawnDepth = earlyLight*smoothstep(54.0,118.0,vUv1.x);
        let floorLight = mix(0.377,0.16,earlyLight) - 0.063*dawnDepth;
        let laneLight = mix(awFarLanes.y,smoothstep(0.084,0.94,awFarLanes.y),dawnDepth);
        let topLight = mix(1.06,0.785,earlyLight);
        dEmission = mix(dEmission,vec3f(0.94,0.986,1.065)*mix(floorLight,topLight,laneLight),awFarLanes.x);
    }
#ifdef AW_TWIN
    // the game draws a faint glow over the whole picture on the high tier only (src/world/sky/tone.ts); this is what it adds to this fall
    let hold = max(max(s.z, 0.06 * awGap), 0.0001);
    dEmission = mix(inside, dEmission, s.z / hold);
    dEmission += vec3f(0.044, 0.047, 0.048) * (awTwin * max(min(s.z / 0.25, 1.0), smoothstep(0.35, 1.0, awGap)) / hold);
#endif
    if (uniform.aw_pourNew5.w > 0.5) {
        let over = smoothstep(0.01, 0.23, (uniform.view_position.y - 9.06) / max(length(uniform.view_position - p), 0.001));
        dEmission += vec3f(0.0, 0.003, 0.037) * over * (1.0 - s.x) * (1.0 - smoothstep(0.32, 1.0, vUv1.x));
    }
}
`;

/**
 * Turn a game fall material into water that pours. Call after `Water.add('fall', ...)` (each call there makes its own
 * material); do not call applyPlus on the same material. Needs version 12's game files (see the top of this file).
 */
// The wheel's painted foam. The picture is made from numbers kept in memory, so a restored graphics device gets it back by itself.
const foamPaint = new WeakMap<GraphicsDevice, Texture>();
function foamTexture(device: GraphicsDevice): Texture {
    let texture = foamPaint.get(device);
    if (!texture) {
        texture = new Texture(device, { name: 'aww-foam-strokes', width: FOAM_WIDE, height: FOAM_TALL, format: PIXELFORMAT_RGBA8, mipmaps: true, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT,
            minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR, levels: [paintFoam()] });
        foamPaint.set(device, texture);
    }
    return texture;
}

export function applyPour(device: GraphicsDevice, material: StandardMaterial, opts: PourOptions = {}, chute = false): void {
    (material as StandardMaterial & { forceUv1: boolean }).forceUv1 = true;     // the drop below the lip and the place across reach the shader as vUv1
    material.diffuseVertexColor = true;     // side, top, strand and the way down reach it as vVertexColor (these chunks use them their own way)
    material.alphaTest = (opts.veilTurn ?? 0) > 0.5 ? 0.0006 : 0.02;      // the gaps between ropes write no depth, so what is drawn later (white water, mist, spray) shows through them
    const chunks = material.getShaderChunks(SHADERLANGUAGE_WGSL);
    // Retain the scene's air above the spray. The suspended water in
    // the last stretch scatters skylight locally, as the impact mist does.
    // The game translates this material hook on the WebGL path.
    if ((opts.vt ?? 0) > 0.5 && (opts.veilTurn ?? 0) > 0.5) {
        chunks.set('fogPS', /* wgsl */ `
#if (FOG == AWHAZE)
    var<private> dBlendModeFogFactor: f32 = 1.0;
    #include "awAirPS"
    fn addFog(color: vec3f) -> vec3f {
        let veilAir = 1.0 - 0.99 * mix(smoothstep(59.0,81.0,vUv1.x),smoothstep(21.0,52.0,vUv1.x),smoothstep(54.0,127.0,length(uniform.view_position-vPositionW)));
        let airAmount = awHazeAmount(uniform.view_position, vPositionW) * veilAir;
        return mix(color, awHazeColour(vPositionW - uniform.view_position) * dBlendModeFogFactor, vec3f(airAmount));
    }
#else
    #include "awSceneFogPS"
#endif
`);
    }
    chunks.set('awWaterPS', POUR_WGSL);
    chunks.set('normalMapPS', POUR_NORMAL_WGSL);
    chunks.set('diffusePS', POUR_DIFFUSE_WGSL);
    chunks.set('opacityPS', POUR_OPACITY_WGSL);
    chunks.set('emissivePS', POUR_EMISSION_WGSL);
    material.shaderChunksVersion = '2.24';
    material.setDefine('AW_CHUTE', chute);
    material.setDefine('AW_TWIN', (opts.stretch ?? 1) > 2.5);      // only the low file's falls (water.lite.falls) are drawn out by more than 2.5
    material.setParameter('aw_foamPaint', foamTexture(device));
    material.setParameter('aw_pour', [opts.g ?? 7.0, opts.v0 ?? 1.1, opts.vt ?? 0, opts.size ?? 1]);
    material.setParameter('aw_pourLook', [opts.foot ?? 0.92, opts.mist ?? 0, opts.glassy ?? 0.24, opts.glassAlpha ?? 0.62]);
    material.setParameter('aw_pourGlass', [...(opts.glass ?? [0.2, 0.5, 0.57]), opts.back ?? 0]);
    material.setParameter('aw_pourStep', [opts.step ?? 0, opts.stepAt ?? 0, opts.stepEnd ?? 0, opts.spray ?? 0]);
    material.setParameter('aw_pourTop', [opts.notch ?? -1, opts.notchFreq ?? 1.5, opts.boost ?? 0, opts.alpha ?? 1]);
    material.setParameter('aw_pourMore', [opts.lift ?? 0, opts.fray ?? 1, opts.mistFrom ?? 0, opts.full ?? 0]);
    material.setParameter('aw_pourLip', [opts.lip ?? 0, opts.lipReach ?? 0.5, opts.lipEnd ?? 0.3, opts.stretch ?? 1]);
    material.setParameter('aw_pourNew', [opts.crest ?? 0, opts.lump ?? 1, opts.vary ?? 0, opts.dim ?? 0]);
    material.setParameter('aw_pourNew2', [opts.veilTurn ?? 0, opts.veilWith ?? -1, opts.veilShade ?? 0, opts.veilFillIn ?? 0]);
    material.setParameter('aw_pourNew4', [opts.lumpBelow ?? 1e6, opts.upFrom ?? 1e6, opts.upAlpha ?? opts.alpha ?? 1, opts.upSpray ?? opts.spray ?? 0]);
    material.setParameter('aw_pourNew3', [opts.sideSoft ?? 0, opts.veilFill ?? 0, opts.crestWave ?? 0, opts.crestLight ?? 0.72]);
    material.setParameter('aw_pourNew5', [opts.shadeMin ?? 0, opts.swayCut ?? 0, opts.above ?? 0, opts.turnOver ?? 0]);
    material.setParameter('aw_wheel', [opts.wheel ? 1 : 0, opts.wheel?.[0] ?? 0, opts.wheel?.[1] ?? 0, opts.wheel?.[2] ?? 1]);
    material.setParameter('aw_wheel2', opts.wet ?? [0, 1, 360, 1]);
    material.setParameter('aw_wheel3', [opts.froth ?? 0, opts.frothReach ?? 0.6, opts.frothPile ?? 0, opts.frothWhite ?? 1]);
    if (opts.oneSided) { material.cull = CULLFACE_BACK; material.twoSidedLighting = false; }
    material.update();
}
