// The grass's own shader parts, in WGSL. They plug into PlayCanvas's lit material at its hook points, so the
// grass keeps the engine's real sun, shadows and sky light like every other surface (Riverheart's way:
// riverheart/docs/GRASS.md, "It takes the look for free"). The game draws only with WebGPU (the direction,
// section 8; src/stage/boot.ts refuses WebGL2), so there is no GLSL copy.
//
// Grassworks' ways, rebuilt here (vendor/grassworks, read for how it works; nothing copied):
//   - one blade shape drawn many times, each instance its own place, facing, size and random value;
//   - blades turned a little toward the camera, so none vanishes edge-on;
//   - a resting bend for every blade, and the wind's bend on top, both bending the blade as an arc that keeps
//     its length, stiff at the root and bending most toward the tip;
//   - wind from noise travelling with the wind, so gusts press streaks through the field;
//   - characters pressing it aside through a small top-down map;
//   - levels of detail that thin blade by blade (each blade fades on its own rank, so nothing pops), with a
//     soft round edge where the grass ends;
//   - colour from root to tip, varied blade by blade and in patches, darker at the root, a sheen near the
//     tips and light through the blades.
// And what Grassworks lacks (kit/m1-roost.yaml grass.fixes): blades planted on the ground's own triangles (F1),
// trails that bend away along a path and rise back slowly (F2), and blades leaning with the slope (F3).
//
// The instance is 24 bytes (plant.ts): aw_root (x, y, z, length), aw_shape (facing, width, rank, random),
// aw_ground (slope x, slope z, kind, rest lean). The engine's own instancing chunk is replaced so it reads
// these instead of a 64-byte matrix.
import { SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13, SHADERLANGUAGE_WGSL, type StandardMaterial } from 'playcanvas';
import { LEAN_MAX, WIDTH_MAX } from './plant.ts';

export const CHUNKS_VERSION = '2.24';

const instancingVS = /* wgsl */ `
attribute aw_root: vec4f;
attribute aw_shape: vec4f;
attribute aw_ground: vec4f;
fn getModelMatrix() -> mat4x4f {
    return uniform.matrix_model;
}
`;

const declVS = /* wgsl */ `
uniform aw_time: f32;
uniform aw_eye: vec3f;
uniform aw_lod: vec4f;
uniform aw_lod2: vec4f;
uniform aw_wind: vec4f;
uniform aw_streak: vec4f;
uniform aw_jolt: vec4f;
uniform aw_jolt2: vec4f;
uniform aw_trailBox: vec4f;
uniform aw_trailScale: vec4f;
uniform aw_rip0: vec4f;
uniform aw_rip1: vec4f;
uniform aw_rip2: vec4f;
uniform aw_rip3: vec4f;
uniform aw_rip4: vec4f;
uniform aw_rip5: vec4f;
uniform aw_ripInfo: vec4f;
uniform aw_bend: vec4f;
uniform aw_colRoot: vec3f;
uniform aw_colBase: vec3f;
uniform aw_colTip: vec3f;
uniform aw_colDry: vec3f;
uniform aw_colLawn: vec3f;
uniform aw_colSeed: vec3f;
var aw_windCurve: texture_2d<f32>;
var aw_windCurveSampler: sampler;
var aw_trails: texture_2d<f32>;
var aw_trailsSampler: sampler;
`;

// Uniforms, as the grass sets them (grass.ts):
//   aw_lod:      near, far, share kept far away, reach (where the grass ends)
//   aw_lod2:     detail (the governor's 0..1), the tall group's flag (1 tall, 0 lawn), the camera turn, 0
//   aw_wind:     the wind's direction x and z, the gust's speed, the curve's loop in seconds
//   aw_streak:   the streaks' frequency along and across the wind, their low and high scale (wind.ts)
//   aw_jolt:     the jolt's origin x and z, the game time it set off, its strength (0: none)
//   aw_jolt2:    its speed, how long it presses, 0, 0
//   aw_trailBox: the trail map's valid window (min x, min z, max x, max z)
//   aw_trailScale: 1 / the map's span, 0, 0, 0
//   aw_rip0..5:  the ripple's path points (x, z, metres along), aw_ripInfo: front, half width, strength, 0
//   aw_bend:     radians of bend: per unit of wind, the trails' most, the ripple's, the flutter
const codeVS = /* wgsl */ `
const AW_WIDTH_MAX: f32 = ${WIDTH_MAX.toFixed(4)};
const AW_LEAN_MAX: f32 = ${LEAN_MAX.toFixed(4)};
fn awHash(p: vec2f) -> f32 {
    var q = fract(vec3f(p.x, p.y, p.x) * 0.1031);
    q = q + dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
fn awNoise(p: vec2f) -> f32 {
    let i = floor(p);
    let f = p - i;
    let u = f * f * (3.0 - 2.0 * f);
    let a = awHash(i);
    let b = awHash(i + vec2f(1.0, 0.0));
    let c = awHash(i + vec2f(0.0, 1.0));
    let d = awHash(i + vec2f(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
// The island's gusts at a root (wind.ts, Wind.gust): the curve arriving with the wind, in streaks.
fn awGust(root: vec2f) -> f32 {
    let dir = uniform.aw_wind.xy;
    let along = dot(root, dir);
    let across = dot(root, vec2f(-dir.y, dir.x));
    let ct = uniform.aw_time - along / uniform.aw_wind.z;
    let loopT = fract(ct / uniform.aw_wind.w);
    let base = textureSampleLevel(aw_windCurve, aw_windCurveSampler, vec2f(loopT, 0.5), 0.0).r;
    let streak = awNoise(vec2f((along - uniform.aw_time * uniform.aw_wind.z) * uniform.aw_streak.x, across * uniform.aw_streak.y));
    return base * mix(uniform.aw_streak.z, uniform.aw_streak.w, streak);
}
// The windmill's jolt at a root (wind.ts, Wind.joltAt), as a push away from where it started.
fn awJolt(root: vec2f) -> vec2f {
    if (uniform.aw_jolt.w <= 0.0) { return vec2f(0.0); }
    let off = root - uniform.aw_jolt.xy;
    let dist = length(off);
    let since = uniform.aw_time - uniform.aw_jolt.z - dist / uniform.aw_jolt2.x;
    if (since <= 0.0 || since >= uniform.aw_jolt2.y + 1.2) { return vec2f(0.0); }
    let rise = smoothstep(0.0, 0.25, since);
    let fall = 1.0 - smoothstep(uniform.aw_jolt2.y, uniform.aw_jolt2.y + 1.2, since);
    let chop = 0.62 + 0.38 * awNoise(vec2f(uniform.aw_time * 3.1 + root.x * 0.37, root.y * 0.37 + 17.0));
    let away = select(uniform.aw_wind.xy, off / max(dist, 0.0001), dist > 0.000001);
    return away * (uniform.aw_jolt.w * rise * fall * chop);
}
// The ripple's band at a root (ripple.ts, rippleBand): returns the push (x, z) and the glint.
fn awRipSeg(p: vec2f, a: vec4f, b: vec4f, best: ptr<function, vec4f>) {
    let ab = b.xy - a.xy;
    let l2 = dot(ab, ab);
    if (l2 < 0.000001) { return; }
    let u = clamp(dot(p - a.xy, ab) / l2, 0.0, 1.0);
    let q = a.xy + ab * u;
    let off = p - q;
    let d = length(off);
    if (d < (*best).w) {
        let dir = ab / sqrt(l2);
        let side = sign(dir.x * off.y - dir.y * off.x);
        *best = vec4f(a.z + (b.z - a.z) * u, side * d, atan2(dir.y, dir.x), d);
    }
}
fn awRipple(root: vec2f) -> vec3f {
    let info = uniform.aw_ripInfo;
    if (info.z <= 0.0) { return vec3f(0.0); }
    var best = vec4f(0.0, 0.0, 0.0, 1e9);
    awRipSeg(root, uniform.aw_rip0, uniform.aw_rip1, &best);
    awRipSeg(root, uniform.aw_rip1, uniform.aw_rip2, &best);
    awRipSeg(root, uniform.aw_rip2, uniform.aw_rip3, &best);
    awRipSeg(root, uniform.aw_rip3, uniform.aw_rip4, &best);
    awRipSeg(root, uniform.aw_rip4, uniform.aw_rip5, &best);
    if (best.w > info.y) { return vec3f(0.0); }
    let d = best.x - info.x;
    let ahead = select(1.0, 1.0 - min(1.0, d / 0.35), d > 0.0);
    let wake = select(1.0, exp(d / 1.6), d < 0.0);
    let edge = 1.0 - clamp((abs(best.y) - info.y * 0.55) / (info.y * 0.45), 0.0, 1.0);
    let band = max(ahead, 0.0) * wake * edge * edge * (3.0 - 2.0 * edge) * info.z;
    let fwd = vec2f(cos(best.z), sin(best.z));
    let outward = vec2f(-fwd.y, fwd.x) * sign(best.y + 0.0001);
    let push = normalize(fwd + outward * 0.45 * clamp(abs(best.y) / info.y, 0.0, 1.0)) * band;
    return vec3f(push, band);
}
// A point up the blade's centre line, for a bend angle and a blade length: (along the bend, up).
// The bend grows toward the tip (theta(u) = angle * u^1.5): Simpson's rule over the arc keeps its length.
fn awArc(t: f32, angle: f32, len: f32) -> vec2f {
    let tm = t * 0.5;
    let a1 = angle * tm * sqrt(tm);
    let a2 = angle * t * sqrt(t);
    let h = len * t / 6.0 * (4.0 * sin(a1) + sin(a2));
    let v = len * t / 6.0 * (1.0 + 4.0 * cos(a1) + cos(a2));
    return vec2f(h, v);
}
`;

// At the end of the vertex shader: the whole blade, from its instance and the vertex's place on it
// (vertex_position.x: -1..1 across the blade, .y: 0 at the root to 1 at the tip).
const endVS = /* wgsl */ `
{
    let awRootP = aw_root.xyz;
    let awLen0 = aw_root.w;
    let awYaw = aw_shape.x * 6.2831853;
    let awWidth0 = aw_shape.y * AW_WIDTH_MAX;
    let awRank = aw_shape.z;
    let awSeed = aw_shape.w;
    let awStalk = aw_ground.z > 0.5;
    let awLean = aw_ground.w * AW_LEAN_MAX;
    let awT = clamp(vertex_position.y, 0.0, 1.0);
    let awSide = vertex_position.x;

    // the ground's slope: the blade's foot leans half way from straight up toward it (F3)
    let awGx = aw_ground.x * 2.0 - 1.0;
    let awGz = aw_ground.y * 2.0 - 1.0;
    let awGround = vec3f(awGx, sqrt(max(0.0, 1.0 - awGx * awGx - awGz * awGz)), awGz);
    let awUp = normalize(mix(vec3f(0.0, 1.0, 0.0), awGround, 0.5));

    // thinning with distance: only the low ranks stay far away, and the ones that stay grow wider
    let awToEye = uniform.aw_eye - awRootP;
    let awDist = length(awToEye);
    let awKeep = mix(1.0, uniform.aw_lod.z, smoothstep(uniform.aw_lod.x, uniform.aw_lod.y, awDist))
        * (1.0 - smoothstep(uniform.aw_lod.w * 0.8, uniform.aw_lod.w, awDist)) * uniform.aw_lod2.x;
    let awIn = 1.0 - smoothstep(awKeep - 0.08, awKeep, awRank);
    let awWide = mix(1.0, inverseSqrt(max(awKeep, 0.05)), 0.85);
    let awLen = awLen0 * awIn;

    // the wind at the root: the island's gusts, any jolt, and the blade's own flutter
    let awRoot2 = awRootP.xz;
    let awGustS = awGust(awRoot2);
    var awWindV = uniform.aw_wind.xy * awGustS + awJolt(awRoot2);
    let awWindS = length(awWindV);
    let awPhase = awSeed * 6.2831853;
    let awFlut = sin(uniform.aw_time * (5.5 + awSeed * 4.5) + awPhase);
    let awSway = awNoise(awRoot2 * 0.55 + vec2f(uniform.aw_time * 0.9, uniform.aw_time * 0.4)) - 0.5;
    let awWindDir = select(uniform.aw_wind.xy, awWindV / max(awWindS, 0.0001), awWindS > 0.0001);
    let awAcross = vec2f(-awWindDir.y, awWindDir.x);
    // stiffness: stalks and the short lawn bend less than the long leaves
    let awGive = select(select(0.55, 1.0, awLen0 > 0.16), 0.6, awStalk);

    // the blade's facing (its width axis), turned a little toward the camera so it never shows edge-on
    var awFace2 = vec2f(cos(awYaw), sin(awYaw));
    let awEye2 = normalize(awToEye.xz + vec2f(0.0001, 0.0));
    let awEyeSide = vec2f(-awEye2.y, awEye2.x);
    let awTurn = uniform.aw_lod2.z;
    awFace2 = normalize(mix(awFace2, awEyeSide * sign(dot(awFace2, awEyeSide) + 0.0001), awTurn));
    let awFlat = vec2f(-awFace2.y, awFace2.x);

    // the bend, as an angle along a direction (radians across the ground): rest lean, wind, flutter
    let awRestSign = select(-1.0, 1.0, fract(awSeed * 7.31) > 0.5);
    var awBendV = awFlat * awRestSign * awLean;
    awBendV = awBendV + awWindV * uniform.aw_bend.x * awGive;
    awBendV = awBendV + (awWindDir * awSway * 0.5 + awAcross * awFlut * 0.35) * uniform.aw_bend.w * (0.35 + awWindS) * awGive;

    // the trails (characters, the barrel, a Gearling): pressed blades lie over the way they were pushed
    var awGlint = 0.0;
    let awBox = uniform.aw_trailBox;
    if (awRoot2.x > awBox.x && awRoot2.x < awBox.z && awRoot2.y > awBox.y && awRoot2.y < awBox.w) {
        let awTr = textureSampleLevel(aw_trails, aw_trailsSampler, awRoot2 * uniform.aw_trailScale.x, 0.0);
        let awPress = awTr.xy * 2.0 - 1.0;
        let awSt = clamp(awTr.z, 0.0, 1.0);
        if (awSt > 0.003) {
            let awPl = length(awPress);
            let awPd = select(awWindDir, awPress / max(awPl, 0.0001), awPl > 0.0001);
            awBendV = mix(awBendV, awPd * uniform.aw_bend.y, awSt);
            awGlint = awGlint + awSt * 0.25;
        }
    }
    // the ripple toward a goal
    let awRip = awRipple(awRoot2);
    awBendV = awBendV + awRip.xy * uniform.aw_bend.z * awGive;
    awGlint = awGlint + awRip.z;

    let awBendL = length(awBendV);
    let awAngle = min(awBendL, 1.45);
    let awDir2 = select(awFlat, awBendV / max(awBendL, 0.0001), awBendL > 0.0001);

    // the blade's frame: up (with the slope), the bend's way and the width's way, square to the up
    let awBendDir = normalize(vec3f(awDir2.x, 0.0, awDir2.y) - awUp * dot(vec3f(awDir2.x, 0.0, awDir2.y), awUp) + vec3f(0.00001, 0.0, 0.0));
    let awWidthDir = normalize(cross(awUp, awBendDir) * sign(dot(cross(awUp, awBendDir), vec3f(awFace2.x, 0.0, awFace2.y)) + 0.0001));

    // where this vertex is on the blade's centre line, and how wide the blade is here
    let awArcP = awArc(awT, awAngle, awLen);
    let awCentre = awRootP + awUp * awArcP.y + awBendDir * awArcP.x;
    var awProfile: f32;
    if (awStalk) {
        // a thin stalk with a seed head near its top (grass/plant.ts SHAPES.stalk)
        let awHead = smoothstep(0.74, 0.84, awT) * (1.0 - smoothstep(0.93, 1.0, awT));
        awProfile = mix(1.0, 3.2, awHead) * (1.0 - smoothstep(0.96, 1.0, awT) * 0.9);
    } else {
        // a leaf: a little narrower at the foot, widest a quarter of the way up, to a point
        awProfile = (0.78 + 0.22 * smoothstep(0.0, 0.25, awT)) * (1.0 - pow(awT, 1.8)) + 0.02;
    }
    let awHalfW = 0.5 * awWidth0 * awWide * awIn * awProfile;
    let awPos = awCentre + awWidthDir * (awSide * awHalfW);

    // shading normal: between the blade's face and the ground's up, rounded across the blade
    let awTan = normalize(awUp * cos(awAngle * awT * sqrt(awT)) + awBendDir * sin(awAngle * awT * sqrt(awT)));
    var awFaceN = normalize(cross(awTan, awWidthDir));
    awFaceN = awFaceN * sign(dot(awFaceN, awToEye) + 0.0001);
    let awN = normalize(mix(awFaceN, awUp, 0.55) + awWidthDir * (awSide * 0.3));

    output.vPositionW = awPos;
    output.position = uniform.matrix_viewProjection * vec4f(awPos, 1.0);
    #ifdef NORMALS
        output.vNormalW = awN;
    #endif
    #ifdef LINEAR_DEPTH
        output.vLinearDepth = -(uniform.matrix_view * vec4f(awPos, 1.0)).z;
    #endif
    #ifdef VERTEX_COLOR
        // colour: dark at the root, brighter to the tip, varied blade by blade and in patches; seed heads gold
        let awPatch = awNoise(awRoot2 * 0.09 + vec2f(11.0, 3.0));
        let awFine = awNoise(awRoot2 * 0.8 + vec2f(5.0, 9.0));
        let awTall = select(0.0, 1.0, awLen0 > 0.16);
        let awTipC = mix(uniform.aw_colLawn, uniform.aw_colTip, awTall);
        var awCol = mix(uniform.aw_colBase, awTipC, pow(awT, 1.3));
        awCol = mix(awCol, uniform.aw_colDry * (0.55 + 0.45 * awT), smoothstep(0.55, 0.9, awPatch) * 0.5 * awTall);
        awCol = awCol * mix(0.82, 1.16, awSeed) * (0.9 + 0.2 * awFine);
        if (awStalk) {
            let awHeadC = smoothstep(0.7, 0.8, awT);
            awCol = mix(uniform.aw_colBase * 1.15, uniform.aw_colSeed * mix(0.85, 1.15, awSeed), awHeadC);
        }
        // the root sits in the shade of the blades round it
        let awShade = mix(0.38, 1.0, smoothstep(0.0, 0.42, awT));
        awCol = mix(uniform.aw_colRoot, awCol, awShade);
        // pressed or rippling blades show their lighter side
        awCol = awCol * (1.0 + clamp(awGlint, 0.0, 1.0) * 0.55 * smoothstep(0.15, 0.7, awT));
        output.vVertexColor = vec4f(awCol, awT);
    #endif
}
`;

// The grass's emission, in place of the engine's (grass has no emissive map): the sun glowing through the blades
// when it is behind them (most of what makes a low sun look right; riverheart/docs/GRASS.md) and a faint sheen on
// the tips at a glancing view. It runs in the material's front end, after the albedo and the view direction are
// known and before the lighting is summed, so it goes through the same exposure and tone curve as the rest of the
// picture. It doesn't know the sun's shadow (the front end can't see it), so it is kept small.
const emissivePS = /* wgsl */ `
uniform aw_sunDir: vec3f;
uniform aw_sunLight: vec3f;
fn getEmission() {
    let awThrough0 = max(dot(-dViewDirW, uniform.aw_sunDir), 0.0);
    let awThrough = awThrough0 * awThrough0 * awThrough0;
    let awTipMask = smoothstep(0.2, 1.0, vVertexColor.a);
    let awSheen = pow(1.0 - clamp(abs(dot(dVertexNormalW, dViewDirW)), 0.0, 1.0), 4.0) * smoothstep(0.6, 1.0, vVertexColor.a);
    dEmission = uniform.aw_sunLight * dAlbedo * (awThrough * awTipMask * 0.45) + uniform.aw_sunLight * (awSheen * 0.03);
}
`;

/** Puts the grass's parts on a lit material, and its instance attributes on their slots. */
export function applyGrassChunks(material: StandardMaterial): void {
    const wgsl = material.getShaderChunks(SHADERLANGUAGE_WGSL);
    wgsl.set('transformInstancingVS', instancingVS);
    wgsl.set('litUserDeclarationVS', declVS);
    wgsl.set('litUserCodeVS', codeVS);
    wgsl.set('litUserMainEndVS', endVS);
    wgsl.set('emissivePS', emissivePS);
    material.setAttribute('aw_root', SEMANTIC_ATTR11);
    material.setAttribute('aw_shape', SEMANTIC_ATTR12);
    material.setAttribute('aw_ground', SEMANTIC_ATTR13);
    material.shaderChunksVersion = CHUNKS_VERSION;
}
