// The sky's own shaders, in GLSL (WebGL2) and WGSL (WebGPU), as PlayCanvas 2.24 takes them (the playcanvas-web
// skill, step 4; Riverheart's src/render/lantern-glass.ts shows the same layout working on WebGPU). The game draws
// only with WebGPU, but both are written so the materials stay whole if a check ever asks for WebGL2.
//
// Rules kept (the playcanvas-web and look-and-light skills' pitfalls): no sine hash (it goes blocky on WebKit's
// WebGPU; the sine-free hash below instead); smoothstep always with the low edge first; colours worked in linear
// light and handed to the camera's own tone mapping and gamma (toneMap, gammaCorrectOutput), so the sky is
// tone-mapped exactly like the lit world. Every far thing fades into the same air as the engine's EXP2 fog:
// 1 - exp(-(distance x density)^2), with the air's colour and density from the sky's one daylight record.

// ------------------------------------------------------------------------------------- shared pieces

const HASH_GLSL = /* glsl */ `
float awHash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
// value noise with its slope (x: value 0..1, yz: slope), smooth to the second step
vec3 awNoised(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    float a = awHash12(i);
    float b = awHash12(i + vec2(1.0, 0.0));
    float c = awHash12(i + vec2(0.0, 1.0));
    float d = awHash12(i + vec2(1.0, 1.0));
    float k1 = b - a;
    float k2 = c - a;
    float k4 = a - b - c + d;
    return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * (vec2(k1, k2) + k4 * u.yx));
}
float awHaze(vec3 world, vec3 eye, float density) {
    float d = length(world - eye) * density;
    return 1.0 - exp(-d * d);
}
`;

const HASH_WGSL = /* wgsl */ `
fn awHash12(p: vec2f) -> f32 {
    var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
    p3 = p3 + dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
fn awNoised(p: vec2f) -> vec3f {
    let i = floor(p);
    let f = p - i;
    let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    let a = awHash12(i);
    let b = awHash12(i + vec2f(1.0, 0.0));
    let c = awHash12(i + vec2f(0.0, 1.0));
    let d = awHash12(i + vec2f(1.0, 1.0));
    let k1 = b - a;
    let k2 = c - a;
    let k4 = a - b - c + d;
    return vec3f(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * (vec2f(k1, k2) + k4 * u.yx));
}
`;

/** Shader sources for one material, both languages. */
export interface ShaderPair {
    readonly vertexGLSL: string;
    readonly fragmentGLSL: string;
    readonly vertexWGSL: string;
    readonly fragmentWGSL: string;
}

// ------------------------------------------------------------------------------------------ the dome

/**
 * The sky you see: a gradient from the horizon to straight up, a darker band below the horizon where the cloud sea
 * meets it, a warm glow along the horizon on the sun's side (dawn), the glow round the sun and its disc. Drawn at
 * the far plane after everything solid, so it fills only what nothing else covers. A faint dither keeps the wide
 * gradients from banding.
 */
export const DOME: ShaderPair = dome(5);

/** The dome with its sky clouds worked to `octaves` sizes (5 on the high tier, 3 on the low). */
export function dome(octaves: number): ShaderPair {
    const o = Math.max(2, Math.min(6, Math.round(octaves)));
    return {
    vertexGLSL: /* glsl */ `
attribute vec3 vertex_position;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
varying vec3 vDir;
void main(void) {
    vDir = vertex_position;
    vec4 p = matrix_viewProjection * vec4(view_position + vertex_position * 100.0, 1.0);
    gl_Position = p.xyww;
}`,
    fragmentGLSL: /* glsl */ `
#include "tonemappingPS"
#include "gammaPS"
uniform vec3 aw_toSun;
uniform vec3 aw_zenith;
uniform vec3 aw_horizon;
uniform vec3 aw_below;
uniform vec3 aw_horizonGlow;
uniform vec3 aw_sunGlow;
uniform vec3 aw_sunDisc;
uniform vec4 aw_sunShape;
varying vec3 vDir;
${HASH_GLSL}
void main(void) {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 sky = mix(aw_horizon, aw_zenith, pow(clamp(h, 0.0, 1.0), 0.55));
    sky = mix(sky, aw_below, 1.0 - smoothstep(-0.06, 0.0, h));
    vec2 dh = normalize(d.xz + vec2(1e-5, 0.0));
    vec2 sh = normalize(aw_toSun.xz + vec2(1e-5, 0.0));
    float side = max(dot(dh, sh), 0.0);
    sky += aw_horizonGlow * exp(-abs(h) * 7.0) * side * side * side;
    float cs = dot(d, aw_toSun);
    sky += aw_sunGlow * pow(max(cs, 0.0), aw_sunShape.x);
    sky += aw_sunDisc * smoothstep(aw_sunShape.z, aw_sunShape.y, cs);
    vec3 col = gammaCorrectOutput(toneMap(sky));
    col += (awHash12(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(col, 1.0);
}`,
    vertexWGSL: /* wgsl */ `
attribute vertex_position: vec3f;
uniform matrix_viewProjection: mat4x4f;
uniform view_position: vec3f;
varying vDir: vec3f;
@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    output.vDir = input.vertex_position;
    let p = uniform.matrix_viewProjection * vec4f(uniform.view_position + input.vertex_position * 100.0, 1.0);
    output.position = vec4f(p.x, p.y, p.w, p.w);
    return output;
}`,
    fragmentWGSL: /* wgsl */ `
#include "tonemappingPS"
#include "gammaPS"
#include "awAirPS"
#include "awSunLinePS"
uniform view_position: vec3f;
uniform aw_sunDisc: vec3f;
uniform aw_sunShape: vec4f;
uniform aw_cloudSky: vec4f;
uniform aw_cloudSkyShade: vec4f;
uniform aw_cloudSkyFlow: vec4f;
varying vDir: vec3f;
${HASH_WGSL}
fn awFbm5(p: vec2f) -> f32 {
    var a = 0.5;
    var s = 0.0;
    var q = p;
    var norm = 0.0;
    for (var i = 0; i < ${o}; i = i + 1) {
        s = s + a * awNoised(q).x;
        norm = norm + a;
        q = mat2x2f(1.6, 1.2, -1.2, 1.6) * q;
        a = a * 0.5;
    }
    return s / norm;
}
// heaps of round puffs: each cell holds a heap (kept with the cover's chance) of one big and two smaller puffs, the
// height a soft union of them (cellular, as the cloud sea's puffs), 0 between heaps
fn awHeaps(p: vec2f, cover: f32) -> f32 {
    let i = floor(p);
    let f = p - i;
    var sumE = 0.0;
    for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
            let g = vec2f(f32(x), f32(y));
            let c = i + g;
            let keep = step(awHash12(c + vec2f(11.3, 2.9)), cover * 1.35);
            let o = vec2f(awHash12(c), awHash12(c + vec2f(17.31, 9.17))) * 0.6 + vec2f(0.2);
            let r = 0.22 + 0.3 * awHash12(c + vec2f(3.71, 41.2));
            for (var k = 0; k < 3; k = k + 1) {
                let fk = f32(k);
                let a = awHash12(c + vec2f(fk * 7.1, 1.3)) * 6.2832;
                let off = vec2f(cos(a), sin(a)) * r * 0.75 * min(fk, 1.0);
                let rk = r * (1.0 - 0.32 * fk);
                let w = f - (g + o + off);
                let z = sqrt(max(rk * rk - dot(w, w), 0.0)) / max(r, 1e-3);
                sumE = sumE + exp(9.0 * z * keep);
            }
        }
    }
    return max(log(sumE) / 9.0 - 3.2958 / 9.0, 0.0);
}
@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;
    let d = normalize(input.vDir);
    var sky = awSky(d);
    let cs = dot(d, uniform.aw_airSunDir.xyz);
    // the disc is behind the far cloud bank for an eye below the sunset line (sun-line.ts), as the sun has set there
    sky = sky + uniform.aw_sunDisc * (smoothstep(uniform.aw_sunShape.z, uniform.aw_sunShape.y, cs) * awSunLine(uniform.view_position));
    // the clouds in the sky (the frames' cumulus): heaps of round puffs in a layer high over the island, seen from
    // below, some cells empty so blue shows between them; their edges broken by finer noise; the side toward the
    // sun lit and the far side and flat base in shade; edges toward the sun glowing; small and flat toward the
    // horizon (perspective does that), and far ones melting into the air (the procedural-clouds fresh build's
    // lessons: sizes mixed from small to large, lit by the scene's own sun, a flat base)
    let above = uniform.aw_cloudSkyShade.w - uniform.view_position.y;
    // where the line of sight meets the layer (worked out for every pixel, so the slope below is taken in uniform
    // control flow, as WGSL asks; pixels looking down use a far stand-in and are left out after)
    let t = max(above, 1.0) / max(d.y, 0.004);
    let p = (uniform.view_position.xz + d.xz * t + uniform.aw_cloudSkyFlow.xy) / 620.0;
    let foot = max(length(fwidth(p)), 1e-5);
    if (d.y > 0.004 && uniform.aw_cloudSky.w > 0.0 && above > 0.0) {
        let cover = uniform.aw_cloudSky.w;
        let sunFlat = uniform.aw_airSunDir.xz / max(length(uniform.aw_airSunDir.xz), 1e-4);
        // big heaps (about 1.5 km apart), their shapes broken and eroded by finer noise so no two are alike
        let q = p * 0.42;
        let warp = vec2f(awNoised(q * 1.7 + vec2f(3.1, 7.7)).x, awNoised(q * 1.7 + vec2f(9.4, 1.3)).x) - vec2f(0.5);
        let heap = awHeaps(q + warp * 0.35, cover);
        let detail = awFbm5(p * 1.9 + warp);
        let fade = 1.0 - min(foot * 2.5, 1.0);
        let dens = heap * (0.55 + 0.9 * detail) - (1.0 - detail) * 0.18 * fade;
        let soft = 0.06 + min(foot * 2.0, 0.4);
        let body = smoothstep(0.08, 0.08 + soft + 0.12, dens);
        // seen from below: thick middles in shade, thin edges letting the light through; the side toward the sun lit
        let toward = awHeaps(q + warp * 0.35 + sunFlat * 0.05, cover);
        let sunSide = clamp(0.5 + (heap - toward) * 3.0, 0.0, 1.0);
        let thin = 1.0 - smoothstep(0.15, 0.75, dens);
        let side = 1.0 - smoothstep(0.03, 0.35, d.y);
        var c = mix(uniform.aw_cloudSkyShade.rgb, uniform.aw_cloudSky.rgb, clamp(thin * 0.55 + sunSide * 0.35 + side * 0.45, 0.0, 1.0));
        c = c + uniform.aw_airSunGlow.rgb * (pow(max(cs, 0.0), 5.0) * thin * 1.4);
        let far = exp(-t / 16000.0) * smoothstep(0.004, 0.05, d.y);
        sky = mix(sky, c, body * far);
    }
    var col = gammaCorrectOutput(toneMap(sky));
    col = col + vec3f((awHash12(pcPosition.xy) - 0.5) / 255.0);
    output.color = vec4f(col, 1.0);
    return output;
}`
    };
}

// ------------------------------------------------------------------------------------- the cloud sea

/**
 * The cloud sea: a flat disc under the camera at the clouds' level, its clouds worked out from world places (so they
 * lie still in the world as the ferry goes over them, plus their own drift), as rounded billows lit by the sun with
 * soft shaded hollows. Each finer layer of detail fades out before it gets smaller than a few pixels (so the far sea
 * never turns to stripes). Thin layers above the base (shells) carry the taller tops, so near clouds have depth.
 * Where a fall lands the clouds lift and roll faster, whiter. Far off it fades into the air and, at its edge, into
 * the sky. `octaves` is the tier's detail (a constant in the source, so each tier has its own shader).
 *
 * aw_seaShape: x billow size (m), y relief (how high the billows stand, m), z the sea's reach (m), w shells' reach.
 * aw_shell: x 0 the base / 1 a shell, y which shell (0 to 1), z how tall a cloud must be to show in it.
 * aw_flow: x, z how far the clouds have drifted (m), z the game time (s).
 */
export function cloudSea(octaves: number): ShaderPair {
    const o = Math.max(2, Math.min(7, Math.round(octaves)));
    return {
        vertexGLSL: /* glsl */ `
attribute vec3 vertex_position;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec3 vWorld;
void main(void) {
    vec4 wp = matrix_model * vec4(vertex_position, 1.0);
    vWorld = wp.xyz;
    gl_Position = matrix_viewProjection * wp;
}`,
        fragmentGLSL: /* glsl */ `
#include "tonemappingPS"
#include "gammaPS"
uniform vec3 view_position;
uniform vec3 aw_toSun;
uniform vec3 aw_sunLight;
uniform vec3 aw_cloudLit;
uniform vec3 aw_cloudShade;
uniform vec3 aw_skyLight;
uniform vec4 aw_air;
uniform vec4 aw_flow;
uniform vec4 aw_shell;
uniform vec4 aw_seaShape;
uniform vec4 aw_fall0;
uniform vec4 aw_fall1;
varying vec3 vWorld;
${HASH_GLSL}
float awChurn(vec2 wp, vec4 f) {
    float d = length(wp - f.xy) / max(f.z, 0.001);
    return step(0.001, f.z) * f.w * (1.0 - smoothstep(0.0, 1.0, d));
}
void main(void) {
    vec2 wp = vWorld.xz;
    vec2 p = (wp - aw_flow.xy) / aw_seaShape.x;
    float foot = max(length(fwidth(p)), 1e-5);
    float t = aw_flow.z;
    vec2 warp = vec2(awNoised(p * 0.43 + vec2(t * 0.003, 1.7)).x, awNoised(p * 0.43 + vec2(4.3, -t * 0.0025)).x) - 0.5;
    p += warp * 0.75;
    float amp = 0.5;
    float freq = 1.0;
    float sum = 0.0;
    float norm = 0.0;
    vec2 grad = vec2(0.0);
    vec2 q = p;
    mat2 m = mat2(1.7, 1.1, -1.1, 1.7);
    mat2 acc = mat2(1.0, 0.0, 0.0, 1.0);
    for (int i = 0; i < ${o}; i++) {
        float keep = 1.0 - smoothstep(0.18, 0.45, foot * freq);
        vec3 n = awNoised(q);
        sum += amp * keep * n.x + amp * (1.0 - keep) * 0.5;
        grad += amp * keep * (n.yz * acc);
        norm += amp;
        q = m * q;
        acc = m * acc;
        freq *= 2.02;
        amp *= 0.52;
    }
    float f = sum / norm;
    vec2 g = grad / norm;
    // rounded billows: the field's middle stretched, its lows flattened into soft hollows
    float h = smoothstep(0.28, 0.78, f);
    float dh = 6.0 * h * (1.0 - h) / 0.5;
    g *= dh;
    float churn = max(awChurn(wp, aw_fall0), awChurn(wp, aw_fall1));
    float roll = awNoised(p * 3.3 + vec2(t * 0.55, -t * 0.4)).x;
    h = clamp(h + churn * (0.35 + 0.3 * roll), 0.0, 1.4);
    float slope = aw_seaShape.y / aw_seaShape.x;
    vec3 n = normalize(vec3(-g.x * slope, 1.0, -g.y * slope));
    float ndl = dot(n, aw_toSun);
    float lit = clamp((ndl + 0.3) / 1.3, 0.0, 1.0);
    float hollow = mix(0.42, 1.0, smoothstep(0.02, 0.9, h));
    vec3 col = mix(aw_cloudShade, aw_cloudLit, lit * hollow) + aw_skyLight * (1.0 - hollow) * 0.25 + aw_shell.y * 0.05;
    vec3 v = normalize(vWorld - view_position);
    float toward = pow(max(dot(v, aw_toSun), 0.0), 8.0);
    col += aw_sunLight * toward * (1.0 - h) * 0.3;
    col = mix(col, aw_cloudLit * 1.05, churn * 0.55);
    float alpha = 1.0;
    float shellCut = smoothstep(aw_shell.z - 0.09, aw_shell.z + 0.09, h + churn * 0.25);
    float shellReach = 1.0 - smoothstep(aw_seaShape.w * 0.4, aw_seaShape.w, length(vWorld - view_position));
    alpha = mix(1.0, shellCut * shellReach, step(0.5, aw_shell.x));
    float air = awHaze(vWorld, view_position, aw_air.w);
    float rim = smoothstep(aw_seaShape.z * 0.6, aw_seaShape.z, length(wp - view_position.xz));
    col = mix(col, aw_air.rgb, max(air, rim));
    gl_FragColor = vec4(gammaCorrectOutput(toneMap(col)), alpha);
}`,
        vertexWGSL: /* wgsl */ `
attribute vertex_position: vec3f;
uniform matrix_model: mat4x4f;
uniform matrix_viewProjection: mat4x4f;
varying vWorld: vec3f;
@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    let wp = uniform.matrix_model * vec4f(input.vertex_position, 1.0);
    output.vWorld = wp.xyz;
    output.position = uniform.matrix_viewProjection * wp;
    return output;
}`,
        fragmentWGSL: /* wgsl */ `
#include "tonemappingPS"
#include "gammaPS"
#include "awAirPS"
uniform view_position: vec3f;
uniform aw_cloudLit: vec3f;
uniform aw_cloudShade: vec3f;
uniform aw_cloudDeep: vec3f;
uniform aw_cloudRim: vec3f;
uniform aw_flow: vec4f;
uniform aw_shell: vec4f;
uniform aw_seaShape: vec4f;
uniform aw_fall0: vec4f;
uniform aw_fall1: vec4f;
varying vWorld: vec3f;
${HASH_WGSL}
fn awChurn(wp: vec2f, f: vec4f) -> f32 {
    let d = length(wp - f.xy) / max(f.z, 0.001);
    return step(0.001, f.z) * f.w * (1.0 - smoothstep(0.0, 1.0, d));
}
// one size of round puffs (cellular: each cell holds one puff, a sphere's cap of its own size), joined softly: the
// height is a soft maximum of the nine nearest puffs, so where two meet there is a rounded valley, never a crease.
// x the height, yz its slope, w how far from the nearest puff's middle (0 middle, 1 its edge, over 1 between puffs)
fn awPuffs(p: vec2f, size: f32, k: f32) -> vec4f {
    let i = floor(p);
    let f = p - i;
    var sumE = 0.0;
    var sumG = vec2f(0.0);
    var near = 9.0;
    for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
            let g = vec2f(f32(x), f32(y));
            let c = i + g;
            let o = vec2f(awHash12(c), awHash12(c + vec2f(17.31, 9.17))) * 0.8 + vec2f(0.1);
            let r = size * (0.5 + 0.85 * awHash12(c + vec2f(3.71, 41.2)));
            let w = f - (g + o);
            let d2 = dot(w, w);
            let z2 = max(r * r - d2, 0.0);
            let z = sqrt(z2);
            let inside = step(d2, r * r);
            let grad = -w / max(z, 0.16 * r) * inside;
            let e = exp(k * z);
            sumE = sumE + e;
            sumG = sumG + grad * e;
            near = min(near, sqrt(d2) / r);
        }
    }
    let h = max(log(sumE) / k - 2.1972 / k, 0.0);
    return vec4f(h, sumG / sumE, near);
}
@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;
    let wp = input.vWorld.xz;
    var p = (wp - uniform.aw_flow.xy) / uniform.aw_seaShape.x;
    let foot = max(length(fwidth(p)), 1e-5);
    let t = uniform.aw_flow.z;
    // rolling masses: a slow warp, and where the big puffs gather (masses and gaps, not an even floor)
    let warp = vec2f(awNoised(p * 0.27 + vec2f(t * 0.002, 1.7)).x, awNoised(p * 0.27 + vec2f(4.3, -t * 0.0017)).x) - vec2f(0.5);
    p = p + warp * 1.3;
    let massN = awNoised(p * 0.19 + vec2f(7.0, 3.0)).x * 0.65 + awNoised(p * 0.43 + vec2f(1.0, 9.0)).x * 0.35;
    let mass = smoothstep(0.25, 0.75, massN);
    // three sizes of puff, small riding on big, each fading out before it gets finer than a few pixels
    let k1 = 1.0 - smoothstep(0.1, 0.3, foot * 2.9);
    let k2 = 1.0 - smoothstep(0.1, 0.3, foot * 8.3);
    let A = awPuffs(p, 0.62 + 0.42 * mass, 7.0);
    let B = ${o >= 3 ? 'awPuffs(p * 2.9 + vec2f(5.2, 1.3), 0.8, 7.0)' : 'vec4f(0.0, 0.0, 0.0, 9.0)'};
    let C = ${o >= 5 ? 'awPuffs(p * 8.3 + vec2f(2.7, 8.1), 0.8, 7.0)' : 'vec4f(0.0, 0.0, 0.0, 9.0)'};
    let ampA = 0.45 + 0.75 * mass;
    let ampB = 0.75 * k1 * (0.55 + 0.45 * smoothstep(0.1, 0.6, A.x));
    let ampC = 0.6 * k2 * (0.5 + 0.5 * smoothstep(0.1, 0.6, A.x));
    var h = A.x * ampA + B.x / 2.9 * ampB + C.x / 8.3 * ampC;
    let g = A.yz * ampA + B.yz * ampB + C.yz * ampC;
    let churn = max(awChurn(wp, uniform.aw_fall0), awChurn(wp, uniform.aw_fall1));
    let roll = awNoised(p * 3.3 + vec2f(t * 0.55, -t * 0.4)).x;
    h = h + churn * (0.35 + 0.3 * roll);
    let n = normalize(vec3f(-g.x * 1.35, 1.0, -g.y * 1.35));
    let L = uniform.aw_airSunDir.xyz;
    let ndl = dot(n, L);
    let w = clamp((ndl + 0.3) / 1.3, 0.0, 1.0);
    let litK = w * w * (3.0 - 2.0 * w);
    let hn = clamp(h / 1.1, 0.0, 1.0);
    let ao = mix(0.15, 1.0, smoothstep(0.0, 0.62, hn));
    var col = mix(uniform.aw_cloudShade, uniform.aw_cloudLit, vec3f(litK));
    col = mix(uniform.aw_cloudDeep, col, vec3f(ao));
    col = col + uniform.aw_airZenith.rgb * (0.06 * max(n.y, 0.0));
    let v = normalize(input.vWorld - uniform.view_position);
    let toward = pow(max(dot(v, L), 0.0), 5.0);
    let rim = smoothstep(0.65, 1.0, A.w) * (1.0 - smoothstep(1.0, 1.25, A.w)) + smoothstep(0.65, 1.0, B.w) * 0.5 * k1;
    col = col + uniform.aw_cloudRim * (toward * min(rim, 1.0) * 0.55);
    col = mix(col, uniform.aw_cloudLit * 1.05, vec3f(churn * 0.55));
    let shellCut = smoothstep(uniform.aw_shell.z - 0.08, uniform.aw_shell.z + 0.08, hn + churn * 0.25);
    let shellReach = 1.0 - smoothstep(uniform.aw_seaShape.w * 0.4, uniform.aw_seaShape.w, length(input.vWorld - uniform.view_position));
    let alpha = mix(1.0, shellCut * shellReach, step(0.5, uniform.aw_shell.x));
    // the air: thick near the sea, so the far sea melts into the sky's own colour at the horizon (no seam)
    col = mix(col, awHazeColour(input.vWorld - uniform.view_position), vec3f(awHazeAmount(uniform.view_position, input.vWorld)));
    let edge = smoothstep(uniform.aw_seaShape.z * 0.55, uniform.aw_seaShape.z, length(wp - uniform.view_position.xz));
    col = mix(col, awSky(normalize(vec3f(v.x, -0.01, v.z))), vec3f(edge));
    output.color = vec4f(gammaCorrectOutput(toneMap(col)), alpha);
    return output;
}`
    };
}

// ------------------------------------------------------------------------------------- the threads

/**
 * A line of light (a thread): a ribbon that always faces the camera, at least so many pixels wide (so a thread a
 * kilometre off is still a fine line) and at least its real width close up. Across it, a bright core and a soft
 * halo of added light; a thread whose light has gone out (slack, drifted) draws instead as a dark line, covering
 * what is behind it. Premultiplied: glow adds, darkness covers. Far threads fade into the air.
 *
 * Per point: position (on the line), normal (the line's direction there), texCoord0 (x: -1 or +1, which side of
 * the ribbon; y: how lit, 0 out to 1 full).
 */
export const GLOW_LINE: ShaderPair = {
    vertexGLSL: /* glsl */ `
attribute vec3 vertex_position;
attribute vec3 vertex_normal;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_viewProjection;
uniform mat4 matrix_projection;
uniform vec4 screen_size;
uniform vec4 aw_line;
varying vec3 vAcross;
varying float vLight;
varying vec3 vWorld;
void main(void) {
    vec4 a = matrix_viewProjection * vec4(vertex_position, 1.0);
    vec4 b = matrix_viewProjection * vec4(vertex_position + vertex_normal, 1.0);
    vec2 sa = a.xy / max(a.w, 1e-4) * screen_size.xy * 0.5;
    vec2 sb = b.xy / max(b.w, 1e-4) * screen_size.xy * 0.5;
    vec2 dir = sb - sa;
    dir = length(dir) > 1e-5 ? normalize(dir) : vec2(1.0, 0.0);
    vec2 side = vec2(-dir.y, dir.x);
    float scale = screen_size.y / 1080.0;
    // a point beside or behind the camera (its depth near or under 0) would blow up to a huge ribbon: it gets none
    float pxPerMetre = screen_size.y * 0.5 * abs(matrix_projection[1][1]) / max(a.w, 2.0);
    float there = step(1.0, a.w);
    float corePx = max(aw_line.x * scale, aw_line.z * pxPerMetre) * 0.5 * there;
    float halfPx = max(aw_line.y * scale * 0.5, corePx * 4.0) * there;
    vAcross = vec3(vertex_texCoord0.x * halfPx, corePx, halfPx);
    vLight = vertex_texCoord0.y;
    vWorld = vertex_position;
    a.xy += side * vertex_texCoord0.x * halfPx / (screen_size.xy * 0.5) * a.w;
    gl_Position = a;
}`,
    fragmentGLSL: /* glsl */ `
#include "tonemappingPS"
#include "gammaPS"
uniform vec3 view_position;
uniform vec3 aw_core;
uniform vec3 aw_halo;
uniform vec3 aw_dark;
uniform vec4 aw_air;
varying vec3 vAcross;
varying float vLight;
varying vec3 vWorld;
${HASH_GLSL}
void main(void) {
    float d = abs(vAcross.x);
    float core = exp(-pow(d / max(vAcross.y, 0.5), 2.0) * 1.6);
    float halo = exp(-pow(d / max(vAcross.z, 1.0), 2.0) * 3.0) * (1.0 - smoothstep(0.85, 1.0, d / max(vAcross.z, 1.0)));
    float near = length(vWorld - view_position);
    float clear = (1.0 - awHaze(vWorld, view_position, aw_air.w)) * smoothstep(2.0, 8.0, near);
    // A translucent gold core covers a little blue daylight. Its halo adds light.
    float cover = 0.40 * core * vLight * clear;
    vec3 glow = (aw_core * (0.39 * core) + aw_halo * (0.26 * halo)) * vLight * clear;
    float dark = (1.0 - vLight) * core * 0.85 * clear;
    vec3 col = gammaCorrectOutput(toneMap(glow)) + aw_dark * dark;
    gl_FragColor = vec4(col, dark + cover);
}`,
    vertexWGSL: /* wgsl */ `
attribute vertex_position: vec3f;
attribute vertex_normal: vec3f;
attribute vertex_texCoord0: vec2f;
uniform matrix_viewProjection: mat4x4f;
uniform matrix_projection: mat4x4f;
uniform screen_size: vec4f;
uniform aw_line: vec4f;
varying vAcross: vec3f;
varying vLight: f32;
varying vWorld: vec3f;
@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    var a = uniform.matrix_viewProjection * vec4f(input.vertex_position, 1.0);
    let b = uniform.matrix_viewProjection * vec4f(input.vertex_position + input.vertex_normal, 1.0);
    let half = uniform.screen_size.xy * 0.5;
    let sa = a.xy / max(a.w, 1e-4) * half;
    let sb = b.xy / max(b.w, 1e-4) * half;
    var dir = sb - sa;
    if (length(dir) > 1e-5) { dir = normalize(dir); } else { dir = vec2f(1.0, 0.0); }
    let side = vec2f(-dir.y, dir.x);
    let scale = uniform.screen_size.y / 1080.0;
    let pxPerMetre = uniform.screen_size.y * 0.5 * abs(uniform.matrix_projection[1][1]) / max(a.w, 2.0);
    let there = step(1.0, a.w);
    let corePx = max(uniform.aw_line.x * scale, uniform.aw_line.z * pxPerMetre) * 0.5 * there;
    let halfPx = max(uniform.aw_line.y * scale * 0.5, corePx * 4.0) * there;
    output.vAcross = vec3f(input.vertex_texCoord0.x * halfPx, corePx, halfPx);
    output.vLight = input.vertex_texCoord0.y;
    output.vWorld = input.vertex_position;
    let off = side * (input.vertex_texCoord0.x * halfPx) / half * a.w;
    a = vec4f(a.x + off.x, a.y + off.y, a.z, a.w);
    output.position = a;
    return output;
}`,
    fragmentWGSL: /* wgsl */ `
#include "tonemappingPS"
#include "gammaPS"
#include "awAirPS"
uniform view_position: vec3f;
uniform aw_core: vec3f;
uniform aw_halo: vec3f;
uniform aw_dark: vec3f;
uniform aw_air: vec4f;
varying vAcross: vec3f;
varying vLight: f32;
varying vWorld: vec3f;
${HASH_WGSL}
@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;
    let d = abs(input.vAcross.x);
    let cr = d / max(input.vAcross.y, 0.5);
    let core = exp(-cr * cr * 1.6);
    let hr = d / max(input.vAcross.z, 1.0);
    let halo = exp(-hr * hr * 3.0) * (1.0 - smoothstep(0.85, 1.0, hr));
    let near = length(input.vWorld - uniform.view_position);
    let clear = (1.0 - awHazeAmount(uniform.view_position, input.vWorld)) * smoothstep(2.0, 8.0, near);
    let cover = 0.40 * core * input.vLight * clear;
    let glow = (uniform.aw_core * (0.39 * core) + uniform.aw_halo * (0.26 * halo)) * (input.vLight * clear);
    let dark = (1.0 - input.vLight) * core * 0.85 * clear;
    let col = gammaCorrectOutput(toneMap(glow)) + uniform.aw_dark * dark;
    output.color = vec4f(col, dark + cover);
    return output;
}`
};

// ------------------------------------------------------------------------- the beads and the wisps

/**
 * Soft round things that face the camera: the beads of light (added light, `GLOW` mode) and the cloud wisps round
 * far islands (soft lit cloud covering what is behind, `CLOUD` mode). Each corner carries its card's middle
 * (position), which corner it is (texCoord0, -1 to 1), its size and strength (texCoord1: x size in metres, y how
 * much it shows, 0 to 1) and, for a wisp, its own pattern (normal.x). A bead never shrinks under `aw_card.x` pixels.
 */
export function cards(mode: 'glow' | 'cloud'): ShaderPair {
    const glow = mode === 'glow';
    return {
        vertexGLSL: /* glsl */ `
attribute vec3 vertex_position;
attribute vec3 vertex_normal;
attribute vec2 vertex_texCoord0;
attribute vec2 vertex_texCoord1;
uniform mat4 matrix_view;
uniform mat4 matrix_viewProjection;
uniform mat4 matrix_projection;
uniform vec4 screen_size;
uniform vec3 view_position;
uniform vec4 aw_card;
varying vec2 vCorner;
varying vec2 vShow;
varying vec3 vWorld;
void main(void) {
    vec3 right = vec3(matrix_view[0][0], matrix_view[1][0], matrix_view[2][0]);
    vec3 up = vec3(matrix_view[0][1], matrix_view[1][1], matrix_view[2][1]);
    vec4 c = matrix_viewProjection * vec4(vertex_position, 1.0);
    float pxPerMetre = screen_size.y * 0.5 * abs(matrix_projection[1][1]) / max(c.w, 2.0);
    float size = max(vertex_texCoord1.x, aw_card.x * (screen_size.y / 1080.0) / max(pxPerMetre, 1e-6)) * step(1.0, c.w);
    // a cloud card stands in front of what it veils, seen from anywhere: pushed toward the eye by half its size
    vec3 toEye = normalize(view_position - vertex_position);
    vec3 wp = vertex_position + toEye * (size * 0.5 * aw_card.w) + (right * vertex_texCoord0.x + up * vertex_texCoord0.y) * size * 0.5;
    vCorner = vertex_texCoord0;
    vShow = vec2(vertex_texCoord1.y, vertex_normal.x);
    vWorld = vertex_position;
    gl_Position = matrix_viewProjection * vec4(wp, 1.0);
}`,
        fragmentGLSL: /* glsl */ `
#include "tonemappingPS"
#include "gammaPS"
uniform vec3 view_position;
uniform vec3 aw_colour;
uniform vec3 aw_shade;
uniform vec4 aw_air;
uniform vec4 aw_card;
varying vec2 vCorner;
varying vec2 vShow;
varying vec3 vWorld;
${HASH_GLSL}
void main(void) {
    float r2 = dot(vCorner, vCorner);
    float clear = 1.0 - awHaze(vWorld, view_position, aw_air.w);
${glow ? `
    float a = exp(-r2 * 7.0) + exp(-r2 * 40.0) * 0.8;
    vec3 col = gammaCorrectOutput(toneMap(aw_colour * a * vShow.x * clear));
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * 0.5 * vShow.x * clear);` : `
    vec2 p = vCorner * 2.1 + vec2(vShow.y, vShow.y * 0.37) + vec2(aw_card.y * 0.02, 0.0);
    float n = awNoised(p).x * 0.55 + awNoised(p * 2.3).x * 0.3 + awNoised(p * 5.1).x * 0.15;
    float body = (1.0 - smoothstep(0.15, 1.0, r2)) * smoothstep(0.32, 0.72, n + 0.28 * (1.0 - r2));
    float a = body * vShow.x * aw_card.z;
    vec3 lit = mix(aw_shade, aw_colour, clamp(0.35 + 0.65 * (vCorner.y * 0.5 + 0.5), 0.0, 1.0));
    vec3 col = mix(lit, aw_air.rgb, 1.0 - clear);
    gl_FragColor = vec4(gammaCorrectOutput(toneMap(col)) * a, a);`}
}`,
        vertexWGSL: /* wgsl */ `
attribute vertex_position: vec3f;
attribute vertex_normal: vec3f;
attribute vertex_texCoord0: vec2f;
attribute vertex_texCoord1: vec2f;
uniform matrix_view: mat4x4f;
uniform matrix_viewProjection: mat4x4f;
uniform matrix_projection: mat4x4f;
uniform screen_size: vec4f;
uniform view_position: vec3f;
uniform aw_card: vec4f;
varying vCorner: vec2f;
varying vShow: vec2f;
varying vWorld: vec3f;
@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    let mv = uniform.matrix_view;
    let right = vec3f(mv[0][0], mv[1][0], mv[2][0]);
    let up = vec3f(mv[0][1], mv[1][1], mv[2][1]);
    let c = uniform.matrix_viewProjection * vec4f(input.vertex_position, 1.0);
    let pxPerMetre = uniform.screen_size.y * 0.5 * abs(uniform.matrix_projection[1][1]) / max(c.w, 2.0);
    let size = max(input.vertex_texCoord1.x, uniform.aw_card.x * (uniform.screen_size.y / 1080.0) / max(pxPerMetre, 1e-6)) * step(1.0, c.w);
    let toEye = normalize(uniform.view_position - input.vertex_position);
    let wp = input.vertex_position + toEye * (size * 0.5 * uniform.aw_card.w) + (right * input.vertex_texCoord0.x + up * input.vertex_texCoord0.y) * (size * 0.5);
    output.vCorner = input.vertex_texCoord0;
    output.vShow = vec2f(input.vertex_texCoord1.y, input.vertex_normal.x);
    output.vWorld = input.vertex_position;
    output.position = uniform.matrix_viewProjection * vec4f(wp, 1.0);
    return output;
}`,
        fragmentWGSL: /* wgsl */ `
#include "tonemappingPS"
#include "gammaPS"
#include "awAirPS"
uniform view_position: vec3f;
uniform aw_colour: vec3f;
uniform aw_shade: vec3f;
uniform aw_air: vec4f;
uniform aw_card: vec4f;
varying vCorner: vec2f;
varying vShow: vec2f;
varying vWorld: vec3f;
${HASH_WGSL}
@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;
    let r2 = dot(input.vCorner, input.vCorner);
    let clear = 1.0 - awHazeAmount(uniform.view_position, input.vWorld);
${glow ? `
    let a = exp(-r2 * 7.0) + exp(-r2 * 40.0) * 0.8;
    let col = gammaCorrectOutput(toneMap(uniform.aw_colour * (a * input.vShow.x * clear)));
    output.color = vec4f(col, clamp(a, 0.0, 1.0) * 0.5 * input.vShow.x * clear);` : `
    let p = input.vCorner * 2.1 + vec2f(input.vShow.y, input.vShow.y * 0.37) + vec2f(uniform.aw_card.y * 0.02, 0.0);
    let n = awNoised(p).x * 0.55 + awNoised(p * 2.3).x * 0.3 + awNoised(p * 5.1).x * 0.15;
    let body = (1.0 - smoothstep(0.15, 1.0, r2)) * smoothstep(0.32, 0.72, n + 0.28 * (1.0 - r2));
    let a = body * input.vShow.x * uniform.aw_card.z;
    let lit = mix(uniform.aw_shade, uniform.aw_colour, vec3f(clamp(0.35 + 0.65 * (input.vCorner.y * 0.5 + 0.5), 0.0, 1.0)));
    let col = mix(lit, awHazeColour(input.vWorld - uniform.view_position), vec3f(1.0 - clear));
    output.color = vec4f(gammaCorrectOutput(toneMap(col)) * a, a);`}
    return output;
}`
    };
}

// ------------------------------------------------------------------------------- the stand-in fall

/**
 * A stand-in for the windmill's long fall, only on the sky's test view: a soft white sheet from the rim to the
 * cloud sea with streaks running down it, to show the room the sky keeps for it. The windmill's piece builds the
 * real fall. texCoord0: x across 0 to 1, y down 0 at the rim to 1 at the sea.
 */
export const FALL_STANDIN: ShaderPair = {
    vertexGLSL: /* glsl */ `
attribute vec3 vertex_position;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 vUv;
varying vec3 vWorld;
void main(void) {
    vec4 wp = matrix_model * vec4(vertex_position, 1.0);
    vUv = vertex_texCoord0;
    vWorld = wp.xyz;
    gl_Position = matrix_viewProjection * wp;
}`,
    fragmentGLSL: /* glsl */ `
#include "tonemappingPS"
#include "gammaPS"
uniform vec3 view_position;
uniform vec3 aw_colour;
uniform vec4 aw_air;
uniform vec4 aw_flow;
varying vec2 vUv;
varying vec3 vWorld;
${HASH_GLSL}
void main(void) {
    float across = 1.0 - smoothstep(0.25, 0.5, abs(vUv.x - 0.5));
    float streak = awNoised(vec2(vUv.x * 18.0, vUv.y * 6.0 - aw_flow.z * 1.6)).x;
    float a = across * (0.45 + 0.4 * streak) * (1.0 - smoothstep(0.85, 1.0, vUv.y) * 0.6);
    vec3 col = mix(aw_colour, aw_air.rgb, awHaze(vWorld, view_position, aw_air.w));
    gl_FragColor = vec4(gammaCorrectOutput(toneMap(col)) * a, a);
}`,
    vertexWGSL: /* wgsl */ `
attribute vertex_position: vec3f;
attribute vertex_texCoord0: vec2f;
uniform matrix_model: mat4x4f;
uniform matrix_viewProjection: mat4x4f;
varying vUv: vec2f;
varying vWorld: vec3f;
@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;
    let wp = uniform.matrix_model * vec4f(input.vertex_position, 1.0);
    output.vUv = input.vertex_texCoord0;
    output.vWorld = wp.xyz;
    output.position = uniform.matrix_viewProjection * wp;
    return output;
}`,
    fragmentWGSL: /* wgsl */ `
#include "tonemappingPS"
#include "gammaPS"
#include "awAirPS"
uniform view_position: vec3f;
uniform aw_colour: vec3f;
uniform aw_air: vec4f;
uniform aw_flow: vec4f;
varying vUv: vec2f;
varying vWorld: vec3f;
${HASH_WGSL}
@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;
    let across = 1.0 - smoothstep(0.25, 0.5, abs(input.vUv.x - 0.5));
    let streak = awNoised(vec2f(input.vUv.x * 18.0, input.vUv.y * 6.0 - uniform.aw_flow.z * 1.6)).x;
    let a = across * (0.45 + 0.4 * streak) * (1.0 - smoothstep(0.85, 1.0, input.vUv.y) * 0.6);
    let col = mix(uniform.aw_colour, awHazeColour(input.vWorld - uniform.view_position), vec3f(awHazeAmount(uniform.view_position, input.vWorld)));
    output.color = vec4f(gammaCorrectOutput(toneMap(col)) * a, a);
    return output;
}`
};
