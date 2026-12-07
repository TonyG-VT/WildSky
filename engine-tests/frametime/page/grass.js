// The long grass's stand-in, for pricing frame time only, until the grass job's own grass lands. It is
// built the way Riverheart's meadow is (riverheart build/b9-10: src/world/meadow.ts and meadow-shader.ts,
// docs/GRASS.md; the studio's own code, proven on PlayCanvas 2.24 on WebGPU), moved to metres and to
// Aetherwild's island:
//   - blades planted on the island ground's own triangles (so they never float over the edge), where its
//     vertex colours' red channel says grass grows (the kit's grass rule: 0 none, up to 0.5 lawn thickening,
//     0.5 to 1 lawn height rising to long-grass height; lawn 0.06-0.12 m, long grass 0.19-0.24 m);
//   - one tapered blade drawn hundreds of thousands of times with hardware instancing, in 8 m tiles the
//     engine skips when out of view;
//   - thinning with distance blade by blade (each blade's rank rides in its matrix), far tiles drawing only
//     their first blades and blades with fewer corners;
//   - wind in the vertex shader (a travelling gust, each blade's flutter and lean), colour from root to tip in
//     patches, sunlight through the blades; it takes the sun's shadow and casts none.
// Not here: parting round characters and trails (the grass job's), flowers.
import * as pc from 'playcanvas';

const declVS = /* wgsl */ `
uniform aw_time: f32;
uniform aw_wind: vec4f;
uniform aw_eye: vec3f;
uniform aw_lod: vec4f;
uniform aw_grassRoot: vec3f;
uniform aw_grassTip: vec3f;
uniform aw_grassDry: vec3f;
`;

const codeVS = /* wgsl */ `
fn awHash(p: vec2f) -> f32 { var q = fract(p.xyx * 0.1031); q = q + dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn awNoise(p: vec2f) -> f32 {
    let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
    let a = awHash(i); let b = awHash(i + vec2f(1.0, 0.0));
    let c = awHash(i + vec2f(0.0, 1.0)); let d = awHash(i + vec2f(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn awGust(root: vec2f) -> f32 {
    let dir = uniform.aw_wind.xy;
    let along = dot(root, dir);
    let across = dot(root, vec2f(-dir.y, dir.x));
    var g = awNoise(vec2f(along * 0.2 - uniform.aw_time * uniform.aw_wind.w, across * 0.075));
    g = g + awNoise(vec2f(along * 0.56 - uniform.aw_time * uniform.aw_wind.w * 1.7, across * 0.25)) * 0.35;
    return smoothstep(0.42, 1.15, g);
}
fn awBend(root: vec3f, t: f32, h: f32, gust: f32) -> vec3f {
    let seed = awHash(root.xz * 13.7);
    let dir = uniform.aw_wind.xy;
    let side = vec2f(-dir.y, dir.x);
    let flutter = sin(uniform.aw_time * (2.2 + seed * 1.8) + seed * 6.2831);
    let lean = seed * 6.2831 * 3.0;
    let droop = fract(seed * 7.31);
    var off = dir * (0.14 + gust * 0.8 + flutter * 0.07) * uniform.aw_wind.z + side * flutter * 0.06 * uniform.aw_wind.z;
    off = off + vec2f(cos(lean), sin(lean)) * mix(0.12, 0.56, droop * droop);
    let o = off * (t * t) * h;
    let drop = min(dot(o, o) / max(h, 0.001) * 0.5, h * t * 0.9);
    return vec3f(o.x, -drop, o.y);
}
`;

// The blade's matrix: x axis = which way it faces times its width, y axis = its height, z axis = 0.25 + its rank.
const endVS = /* wgsl */ `
{
    let awRoot = dModelMatrix[3].xyz;
    let awT = clamp(vertex_position.y, 0.0, 1.0);
    let awWidth = length(dModelMatrix[0].xyz);
    let awSide = dModelMatrix[0].xyz / max(awWidth, 0.00001);
    let awRank = length(dModelMatrix[2].xyz) - 0.25;
    let awDist = length(uniform.aw_eye - awRoot);
    let awKeep = mix(1.0, uniform.aw_lod.z, smoothstep(uniform.aw_lod.x, uniform.aw_lod.y, awDist)) * (1.0 - smoothstep(uniform.aw_lod.w * 0.82, uniform.aw_lod.w, awDist));
    let awIn = 1.0 - smoothstep(awKeep - 0.1, awKeep, awRank);
    let awTall = length(dModelMatrix[1].xyz);
    let awH = awTall * awIn * mix(0.6, 1.0, smoothstep(0.5, 2.0, awDist));
    let awWide = mix(1.0, inverseSqrt(max(awKeep, 0.05)), 0.85) * mix(0.7, 1.0, smoothstep(3.0, 13.0, awDist));
    let awG = awGust(awRoot.xz);
    let awOff = awBend(awRoot, awT, awH, awG);
    let awP = awRoot + awSide * (vertex_position.x * awWidth * awWide * awIn) + vec3f(0.0, awT * awH, 0.0) + awOff;
    output.vPositionW = awP;
    output.position = uniform.matrix_viewProjection * vec4f(awP, 1.0);
    #ifdef NORMALS
        let awUp = normalize(vec3f(-awOff.x * 1.5, max(awH, 0.005), -awOff.z * 1.5));
        output.vNormalW = normalize(awUp + awSide * (vertex_position.x * 1.1));
    #endif
    #ifdef LINEAR_DEPTH
        output.vLinearDepth = -(uniform.matrix_view * vec4f(awP, 1.0)).z;
    #endif
    #ifdef VERTEX_COLOR
        let awSeed = awHash(awRoot.xz * 31.0);
        let awPatch = awNoise(awRoot.xz * 0.106);
        let awFine = awNoise(awRoot.xz * 0.46 + 5.0);
        var awCol = mix(uniform.aw_grassRoot, uniform.aw_grassTip, pow(awT, 1.35));
        awCol = mix(awCol, uniform.aw_grassDry * (0.5 + 0.5 * awT), smoothstep(0.58, 0.92, awPatch) * 0.45);
        awCol = awCol * (mix(0.84, 1.14, awSeed) * (0.9 + 0.2 * awFine) * (1.0 + awG * 0.16 * awT));
        output.vVertexColor = vec4f(awCol, awT);
    #endif
}
`;

const declPS = /* wgsl */ `
uniform aw_grassSun: vec3f;
uniform aw_grassSunLight: vec3f;
`;
const endPS = /* wgsl */ `
#if !defined(SHADOW_PASS) && !defined(PICK_PASS) && !defined(PREPASS_PASS)
{
    var awThrough = max(dot(-dViewDirW, uniform.aw_grassSun), 0.0);
    awThrough = awThrough * awThrough * awThrough * awThrough;
    output.color = vec4f(output.color.rgb + uniform.aw_grassSunLight * litArgs_albedo * awThrough * vVertexColor.a * 0.5, output.color.a);
}
#endif
`;

/** A blade's outline from root (0) to tip (1), as [how far up, half its width there]. */
const LEAF = [[0, 0.32], [0.28, 0.5], [0.56, 0.44], [0.82, 0.27], [1, 0]];
const taper = (segments) => Array.from({ length: segments + 1 }, (_, s) => [s / segments, 0.5 * (1 - Math.pow(s / segments, 1.7)) + 0.015]);

function makeBlade(device, outline) {
    const pos = [], nrm = [], col = [], idx = [];
    const segments = outline.length - 1;
    for (let s = 0; s <= segments; s++) {
        const [t, w] = outline[s];
        if (s < segments) {
            pos.push(-w, t, 0, w, t, 0);
            nrm.push(0, 0, 1, 0, 0, 1);
            col.push(255, 255, 255, 255, 255, 255, 255, 255);
        } else {
            pos.push(0, 1, 0);
            nrm.push(0, 0, 1);
            col.push(255, 255, 255, 255);
        }
    }
    for (let s = 0; s < segments - 1; s++) {
        const a = s * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const last = (segments - 1) * 2;
    idx.push(last, last + 1, last + 2);
    const mesh = new pc.Mesh(device);
    mesh.setPositions(pos);
    mesh.setNormals(nrm);
    mesh.setColors32(col);
    mesh.setIndices(idx);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    return mesh;
}

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const srgb = (hex) => {
    const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    return v.map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
};

/** The planting and the tiers' thinning (metres). */
export const GRASS = {
    tile: 8,
    lawnDensity: 170,          // blades a square metre on full lawn (amount 0.5)
    longDensity: 260,          // blades a square metre in the long grass (amount 1)
    lawnH: [0.06, 0.12],
    longH: [0.19, 0.24],
    lawnW: [0.010, 0.016],
    longW: [0.016, 0.026],
    tiers: {
        top: { near: 12, far: 40, share: 0.25, end: 60, leaf: 10, mid: 28 },
        lowest: { near: 7, far: 18, share: 0.2, end: 25, leaf: 6, mid: 14 }
    }
};

export class Grass {
    /**
     * @param ground the island ground's surface primitives (glb.js primitives(), with colours)
     */
    constructor(device, ground, { seed = 5 } = {}) {
        this.entity = new pc.Entity('grass-standin');
        this.tiles = [];
        this.bladeCount = 0;
        this.drawn = 0;
        this.lod = GRASS.tiers.top;
        const m = new pc.StandardMaterial();
        m.name = 'grass-standin';
        m.diffuse = new pc.Color(1, 1, 1);
        m.diffuseVertexColor = true;
        m.diffuseVertexColorChannel = 'rgb';
        m.useMetalness = true;
        m.metalness = 0;
        m.gloss = 0.3;
        m.cull = pc.CULLFACE_NONE;
        m.twoSidedLighting = false;
        m.shaderChunksVersion = '2.24';
        const wgsl = m.getShaderChunks(pc.SHADERLANGUAGE_WGSL);
        wgsl.set('litUserDeclarationVS', declVS);
        wgsl.set('litUserCodeVS', codeVS);
        wgsl.set('litUserMainEndVS', endVS);
        wgsl.set('litUserDeclarationPS', declPS);
        wgsl.set('litUserMainEndPS', endPS);
        m.update();
        this.material = m;
        this.blades = [makeBlade(device, LEAF), makeBlade(device, taper(2)), makeBlade(device, taper(1))];

        // plant blade by blade on the ground's own triangles
        const rnd = mulberry32(seed * 7 + 3);
        const T = GRASS.tile;
        const byTile = new Map();
        for (const p of ground) {
            if (!p.colors) continue;
            const P = p.positions, C = p.colors, cs = p.colorSize, I = p.indices;
            const tris = I ? I.length / 3 : p.count / 3;
            for (let t = 0; t < tris; t++) {
                const ia = I ? I[t * 3] : t * 3, ib = I ? I[t * 3 + 1] : t * 3 + 1, ic = I ? I[t * 3 + 2] : t * 3 + 2;
                const ra = C[ia * cs], rb = C[ib * cs], rc = C[ic * cs];
                if (Math.max(ra, rb, rc) < 0.01) continue;
                const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2];
                const bx = P[ib * 3], by = P[ib * 3 + 1], bz = P[ib * 3 + 2];
                const cx = P[ic * 3], cy = P[ic * 3 + 1], cz = P[ic * 3 + 2];
                const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
                const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
                const area = 0.5 * Math.hypot(nx, ny, nz);
                if (ny <= 0.0 || area < 1e-6) continue;          // faces pointing down or sideways grow nothing
                const expect = area * GRASS.longDensity;
                let n = Math.floor(expect);
                if (rnd() < expect - n) n++;
                for (let k = 0; k < n; k++) {
                    let s = rnd(), r = rnd();
                    if (s + r > 1) { s = 1 - s; r = 1 - r; }
                    const amount = ra + (rb - ra) * s + (rc - ra) * r;
                    if (amount <= 0.01) continue;
                    const want = amount <= 0.5 ? (amount / 0.5) * GRASS.lawnDensity : GRASS.lawnDensity + (GRASS.longDensity - GRASS.lawnDensity) * ((amount - 0.5) / 0.5);
                    if (rnd() * GRASS.longDensity > want) continue;
                    const x = ax + ux * s + vx * r, y = ay + uy * s + vy * r, z = az + uz * s + vz * r;
                    const long = amount <= 0.5 ? 0 : (amount - 0.5) / 0.5;
                    const lawnH = GRASS.lawnH[0] + rnd() * (GRASS.lawnH[1] - GRASS.lawnH[0]);
                    const longH = GRASS.longH[0] + rnd() * (GRASS.longH[1] - GRASS.longH[0]);
                    const height = lawnH + (longH - lawnH) * long;
                    const wPick = rnd();
                    const width = (GRASS.lawnW[0] + wPick * (GRASS.lawnW[1] - GRASS.lawnW[0])) * (1 - long) + (GRASS.longW[0] + wPick * (GRASS.longW[1] - GRASS.longW[0])) * long;
                    const yaw = rnd() * Math.PI * 2;
                    const key = `${Math.floor(x / T)},${Math.floor(z / T)}`;
                    let tile = byTile.get(key);
                    if (!tile) { tile = { blades: [], minY: Infinity, maxY: -Infinity, ix: Math.floor(x / T), iz: Math.floor(z / T) }; byTile.set(key, tile); }
                    tile.blades.push([rnd(), x, y - 0.01, z, Math.cos(yaw), Math.sin(yaw), width, height]);
                    if (y < tile.minY) tile.minY = y;
                    if (y + height > tile.maxY) tile.maxY = y + height;
                }
            }
        }

        const format = pc.VertexFormat.getDefaultInstancingFormat(device);
        const meshInstances = [];
        for (const tile of byTile.values()) {
            const count = tile.blades.length;
            if (count === 0) continue;
            tile.blades.sort((a, b) => a[0] - b[0]);     // rank order: far tiles draw only their first blades
            const data = new Float32Array(count * 16);
            for (let i = 0; i < count; i++) {
                const [, x, y, z, c, s, width, height] = tile.blades[i];
                const rank = 0.25 + (i + 0.5) / count;
                data.set([c * width, 0, -s * width, 0, 0, height, 0, 0, s * rank, 0, c * rank, 0, x, y, z, 1], i * 16);
            }
            const vb = new pc.VertexBuffer(device, format, count, { data });
            const mi = new pc.MeshInstance(this.blades[0], this.material, this.entity);
            mi.setInstancing(vb, true);
            mi.instancingCount = count;
            mi.castShadow = false;
            mi.receiveShadow = true;
            const pad = 0.6;
            const box = new pc.BoundingBox(
                new pc.Vec3((tile.ix + 0.5) * T, (tile.minY + tile.maxY) / 2, (tile.iz + 0.5) * T),
                new pc.Vec3(T / 2 + pad, (tile.maxY - tile.minY) / 2 + pad, T / 2 + pad)
            );
            meshInstances.push(mi);
            this.tiles.push({ mi, box, full: count });
            this.bladeCount += count;
        }
        this.entity.addComponent('render', { meshInstances, castShadows: false, receiveShadows: true });
        // the tiles' own boxes, set after joining the render component (which replaces them: meadow.ts's note)
        for (const t of this.tiles) t.mi.setCustomAabb(t.box);
        this.closest = new pc.Vec3();
        this.setTier('top');
        m.setParameter('aw_wind', [0.8, 0.6, 1.0, 0.33]);
        m.setParameter('aw_grassRoot', srgb('#4f5b45'));
        m.setParameter('aw_grassTip', srgb('#8f9a5e'));
        m.setParameter('aw_grassDry', srgb('#a39470'));
    }

    setTier(name) {
        this.lod = GRASS.tiers[name];
        const l = this.lod;
        this.material.setParameter('aw_lod', [l.near, l.far, l.share, l.end]);
    }

    setSun(dirToSun, color) {
        this.material.setParameter('aw_grassSun', dirToSun);
        this.material.setParameter('aw_grassSunLight', color);
    }

    keepAt(d) {
        const { near, far, share, end } = this.lod;
        const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
        return (1 + (share - 1) * sm(near, far, d)) * (1 - sm(end * 0.82, end, d));
    }

    update(eye, timeSeconds) {
        this.material.setParameter('aw_eye', [eye.x, eye.y, eye.z]);
        this.material.setParameter('aw_time', timeSeconds);
        let drawn = 0;
        for (const t of this.tiles) {
            t.box.closestPoint(eye, this.closest);
            const d = this.closest.distance(eye);
            const n = Math.min(t.full, Math.ceil(t.full * this.keepAt(d)));
            t.mi.instancingCount = n;
            t.mi.visible = n > 0;
            const blade = d < this.lod.leaf ? 0 : d < this.lod.mid ? 1 : 2;
            if (t.mi.mesh !== this.blades[blade]) t.mi.mesh = this.blades[blade];
            drawn += n;
        }
        this.drawn = drawn;
    }
}
