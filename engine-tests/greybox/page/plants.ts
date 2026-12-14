// The plants' game copies in the grey-box page: PLANTS/game/plants-game-vN.json (and plants-scatter-game-vN.json)
// drawn the way their how_to_draw says, from the web copies PLANTS/game/web/plants-game-web-vN.glb (trees, far cards,
// hedges, roses, ivy, props, the swing) and plants-kit-web-vN.glb (the models the game copies: bushes, fruit, the
// flowers, lawn and meadow scatter).
//
// Levels: each tree shows ONE level by the camera's distance to its place (full, L1, L2), and beyond L2 its far group's
// card once every tree of the group is beyond L2. Every switch fades the outgoing level out with a screen-door dither
// over the last fade_band share of its band while the incoming level fills the other pixels (the same noise, the
// complement), so nothing pops. Placed pieces get their presences from here (one value per level per frame); the
// copies (bushes, fruit, scatter) get theirs per pixel from the pixel's own distance and their level's band.
// Copies: one instanced draw per kit node (model and level) with the copies in reach, re-sorted as the camera moves.
// Breeze: leaves carry TEXCOORD_1 = (weight, amplitude) from the Blender Breeze groups (tools/game_web.mjs), moved by
// the same maths (plants-game-vN.json breeze{}); scatter copies turn about their foot by scatter_wind{}. The noise is
// read at the world place rather than the object's own (the same field's statistics, not the same pattern).
// Nothing here bakes light: every piece is lit by the page's own sun and sky.
import {
    BoundingBox, BUFFER_DYNAMIC, Color, Entity, SEMANTIC_POSITION, SEMANTIC_TEXCOORD1, TYPE_INT16, SHADERLANGUAGE_WGSL, ShaderChunks, StandardMaterial, Vec3,
    VertexBuffer, VertexFormat, VertexIterator, MeshInstance,
    type AppBase, type ContainerResource, type GraphicsDevice, type Material, type RenderComponent
} from 'playcanvas';
import { stillCopies } from '../../../src/world/far-shadows.ts';

type V3 = [number, number, number];
type Tier = 'high' | 'low';
interface SwitchM {
    full: number; L1: number; L2: number; small_L1: number; fruit_full: number; fruit_cull: number;
    scatter: Record<string, [number, number]>; fade_band: number;
}
interface TreeRec { id: string; kind: string; group: string; at_blender: V3; nodes: Record<'full' | 'L1' | 'L2', string[]>; far?: { group: string } }
interface FarRec { id: string; trees: string[] }
interface SmallRec { id: string; kind: string; centre_blender: V3; nodes: Record<'full' | 'L1', string[]> }
interface CopyRec { id: string; model: string; at_gltf: V3; yaw?: number; scale: number; quat_xyzw_gltf?: [number, number, number, number]; kind?: string; tree?: string; state?: string }
interface GameJson {
    version: number; switch_m: Record<Tier, SwitchM>; trees: TreeRec[]; far: FarRec[]; small: SmallRec[];
    bush_models: Record<string, { full: string[]; L1: string[] }>; bushes: CopyRec[];
    fruit_models: Record<string, { full: string; L1: string }>; fruit: CopyRec[];
    triangles: Record<string, number>;
}
interface ScatterSet { copies: number; models: string[]; nodes: { full: string[]; L1: string[] }; pick: number[]; xyz_blender: number[]; yaw: number[]; scale: number[] }
interface ScatterJson { sets: Record<string, ScatterSet> }

interface TerrainSeats {
    treeOffsets: Record<string, number>;
    windfallOffsets: Record<string, number>;
    bushOffsets: Record<string, number>;
    scatterHeights: { file: string; sets: Record<string, { start: number; count: number }> };
}

export type PlantPart = 'trees' | 'far' | 'small' | 'bushes' | 'fruit' | 'scatter';
export const PLANT_PARTS: PlantPart[] = ['trees', 'far', 'small', 'bushes', 'fruit', 'scatter'];

// ------------------------------------------------------------------------------------------------ shader code
const DITHER_DECL_PS = /* wgsl */ `
uniform aw_fade: vec4f;
uniform aw_band: vec4f;
uniform aw_cam: vec4f;
fn awIgn(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
`;
const DITHER_MAIN_PS = /* wgsl */ `
    {
        var awIn: f32 = uniform.aw_fade.x;
        var awOut: f32 = uniform.aw_fade.y;
        if (uniform.aw_fade.z > 0.5) {
            let awD = distance(vPositionW, uniform.aw_cam.xyz);
            let awB = uniform.aw_band;
            awIn = select(1.0, clamp((awD - awB.x) / max(awB.y - awB.x, 0.001), 0.0, 1.0), awB.y > 0.0);
            awOut = clamp((awB.w - awD) / max(awB.w - awB.z, 0.001), 0.0, 1.0);
        }
        let awN = awIgn(pcPosition.xy);
        if (awN < 1.0 - awIn || awN >= awOut) { discard; }
    }
`;
const NOISE_WGSL = /* wgsl */ `
uniform aw_pclock: vec4f;
fn awHash3(p: vec3f) -> f32 {
    var q = fract(p * 0.1031);
    q = q + dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
fn awValue3(p: vec3f) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    let a = mix(mix(awHash3(i), awHash3(i + vec3f(1.0, 0.0, 0.0)), u.x), mix(awHash3(i + vec3f(0.0, 1.0, 0.0)), awHash3(i + vec3f(1.0, 1.0, 0.0)), u.x), u.y);
    let b = mix(mix(awHash3(i + vec3f(0.0, 0.0, 1.0)), awHash3(i + vec3f(1.0, 0.0, 1.0)), u.x), mix(awHash3(i + vec3f(0.0, 1.0, 1.0)), awHash3(i + vec3f(1.0, 1.0, 1.0)), u.x), u.y);
    return mix(a, b, u.z);
}
// Blender's FBM noise, Detail 2, Roughness 0.5, normalized: three octaves, 0..1 about 0.5
fn awFbm(p: vec3f) -> f32 {
    return (awValue3(p) + 0.5 * awValue3(p * 2.0 + vec3f(17.1, 3.7, 9.2)) + 0.25 * awValue3(p * 4.0 + vec3f(5.3, 11.9, 1.4))) / 1.75;
}
`;
// Breeze (plants-game-vN.json breeze{}): a = time * 0.628319, b = 12.566 * noise(P * 0.35), w = sway * amplitude,
// Blender offset (sin(a+b) w, 0.7 sin(2a+1.37b) w, 0.25 sin(2a+1.37b) w) in the object's frame = glTF (x, z, -y).
const LEAF_WGSL = /* wgsl */ `
fn awLeaf(w: vec3f, m: mat4x4f) -> vec3f {
    #ifdef AW_JOINED // many trees in one mesh (src/world/far-shadows.ts): a leaf's weight comes turned as its tree is
    let sw = length(vertex_texCoord1);
    #else
    let sw = vertex_texCoord1.x * vertex_texCoord1.y;
    #endif
    let a = uniform.aw_pclock.x * 0.628319;
    let b = 12.566 * awFbm(w * 0.35);
    let s1 = sin(a + b);
    let s2 = sin(2.0 * a + 1.37 * b);
    let off = vec3f(s1, 0.25 * s2, -0.7 * s2) * sw;
    #ifdef AW_JOINED
    let turn = vertex_texCoord1 / max(sw, 1e-9);
    return vec3f(turn.x * off.x + turn.y * off.z, off.y, turn.x * off.z - turn.y * off.x);
    #else
    return normalize(m[0].xyz) * off.x + normalize(m[1].xyz) * off.y + normalize(m[2].xyz) * off.z;
    #endif
}
`;
// Scatter wind (scatter_wind{}): Rotate Instances in the copy's own frame about its foot by the Euler
// (0.035 sin(2a+b), 0.07 sin(a+b), 0) in Blender = glTF (0.035 sin(2a+b), 0, -0.07 sin(a+b)), b = 12.566 * noise(P * 0.12).
// aw_piv is the model's origin in the quantized mesh's own space (-offset / scale of the dequantizing node).
const SCATTER_WGSL = /* wgsl */ `
uniform aw_piv: vec4f;
fn awScatter(q: vec3f, m: mat4x4f) -> vec3f {
    let piv = uniform.aw_piv.xyz;
    let o = (m * vec4f(piv, 1.0)).xyz;
    let a = uniform.aw_pclock.x * 0.628319;
    let b = 12.566 * awFbm(o * 0.12);
    let w = vec3f(0.035 * sin(2.0 * a + b), 0.0, -0.07 * sin(a + b));
    let ang = length(w);
    if (ang < 0.00001) { return q; }
    let k = w / ang;
    let v = q - piv;
    let c = cos(ang);
    let s = sin(ang);
    return piv + v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}
`;
const ANCHOR_POS = 'var posW: vec4f = modelMatrix * vec4f(localPos, 1.0);';
const ANCHOR_LOCAL = 'var localPos: vec3f = getLocalPosition(vertexPosition);';

type Variant = 'plain' | 'leaf' | 'scatter';

function transformChunk(device: GraphicsDevice, v: Variant): string {
    const original = ShaderChunks.get(device, SHADERLANGUAGE_WGSL).get('transformVS') ?? '';
    if (!original.includes(ANCHOR_POS) || !original.includes(ANCHOR_LOCAL)) throw new Error('plants: the engine\'s transformVS has changed (PlayCanvas is pinned at 2.24.0)');
    let out = original;
    if (v === 'scatter') out = out.replace(ANCHOR_LOCAL, `${ANCHOR_LOCAL}\n\tlocalPos = awScatter(localPos, modelMatrix);`);
    if (v === 'leaf') out = out.replace(ANCHOR_POS, `${ANCHOR_POS}\n\tposW = vec4f(posW.xyz + awLeaf(posW.xyz, modelMatrix), 1.0);`);
    const pre = v === 'plain' ? '' : NOISE_WGSL + (v === 'leaf' ? LEAF_WGSL : SCATTER_WGSL);
    return `${pre}\n${out}`;
}


// ------------------------------------------------------------------------------------------------ helpers
const gl = (b: V3 | number[]): V3 => [b[0]!, b[2]!, -b[1]!];
const fadeOut = (d: number, lo: number, hi: number, fb: number): number => {
    if (!(hi > lo)) return 0;
    const w = fb * (hi - lo);
    return Math.max(0, Math.min(1, (hi - d) / Math.max(w, 1e-3)));
};

interface Level { mis: MeshInstance[]; fade: Float32Array; shown: boolean; part: PlantPart }
interface TreeState { common: Level | null; rec: TreeRec; at: V3; full: Level | null; L1: Level | null; L2: Level | null; group: string | null; d: number }
interface SmallState { at: V3; full: Level | null; L1: Level | null; both: Level | null }

/** One instanced draw: a kit node (a model at one level, one material) and the copies of it in reach. */
interface Slot {
    name: string; part: PlantPart; mi: MeshInstance; entity: Entity; vb: VertexBuffer | null; cap: number; count: number;
    data: Float32Array; o: V3; s: number; r: number; band: Float32Array; lo: number; hi: number; aabb: BoundingBox;
    min: Vec3; max: Vec3;
}
interface CopyGroup { part: PlantPart; n: number; pos: Float32Array; rot: Float32Array; scl: Float32Array; model: Int32Array; slots: Slot[][] }

function instanceData(vb: VertexBuffer): Float32Array {
    const bytes = vb.lock();
    return ArrayBuffer.isView(bytes)
        ? new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / Float32Array.BYTES_PER_ELEMENT)
        : new Float32Array(bytes);
}

/** The v28 pack puts two crossed far quads (12 indices) per tree into one shared draw.
 * Keep the batch and its UVs while moving each card by its own tree's surveyed offset. */
export function seatFarCards(entity: Entity, trees: string[], offsets: Record<string, number>): void {
    const mesh = entity.render?.meshInstances[0]?.mesh;
    if (!mesh?.vertexBuffer) return;
    const indices: number[] = [];
    const positions: number[] = [];
    mesh.getIndices(indices);
    const count = mesh.getPositions(positions);
    if (indices.length !== trees.length * 12) throw new Error(`Unexpected v28 card layout for ${entity.name}`);
    const attribute = mesh.vertexBuffer.format.elements.find(element => element.name === SEMANTIC_POSITION);
    if (!attribute) throw new Error(`Missing far card positions for ${entity.name}`);
    // The glTF loader pads normalized short VEC3 positions to four components on WebGPU.
    const components = attribute.numComponents;
    const localUp = entity.getWorldTransform().clone().invert().transformVector(Vec3.UP);
    const quantized = attribute.dataType === TYPE_INT16 && attribute.normalize;
    const unit = quantized ? 32767 : 1;
    const direction = [localUp.x, localUp.y, localUp.z];
    let moved = false;
    for (const [index, tree] of trees.entries()) {
        const dy = offsets[tree] ?? 0;
        if (!dy) continue;
        moved = true;
        const delta = direction.map(component => dy * component * unit);
        for (const vertex of new Set(indices.slice(index * 12, index * 12 + 12))) {
            for (let axis = 0; axis < 3; axis++) {
                const at = vertex * components + axis;
                positions[at] = positions[at]! + delta[axis]!;
            }
        }
    }
    if (!moved) return;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let axis = 0; axis < 3; axis++) {
        for (let at = axis; at < positions.length; at += components) {
            min[axis] = Math.min(min[axis]!, positions[at]!);
            max[axis] = Math.max(max[axis]!, positions[at]!);
        }
    }
    // Expand only the overloaded local axes before packing back to normalized shorts.
    // Multiplying the corresponding node scales preserves the world-space positions.
    if (quantized) {
        const scale = entity.getLocalScale();
        const factors = max.map((high, i) => Math.max(1, high / unit, -min[i]! / unit));
        entity.setLocalScale(scale.x * factors[0]!, scale.y * factors[1]!, scale.z * factors[2]!);
        for (let axis = 0; axis < 3; axis++) {
            const factor = factors[axis]!;
            for (let at = axis; at < positions.length; at += components) positions[at] = Math.round(positions[at]! / factor);
            min[axis] = Math.round(min[axis]! / factor) / unit;
            max[axis] = Math.round(max[axis]! / factor) / unit;
        }
    }
    const it = new VertexIterator(mesh.vertexBuffer);
    it.writeData(SEMANTIC_POSITION, positions, count);
    it.end();
    const bounds = new BoundingBox();
    bounds.setMinMax(new Vec3(min), new Vec3(max));
    // Include the rounding of packed positions and the centre/half-extent bounds.
    bounds.halfExtents.addScalar(quantized ? 0.5 / unit : 0.000001);
    mesh.aabb = bounds;
}

// Visiting another scene reuses the loaded container's geometry. The shared
// vertex buffers already have their tier's offsets after the first visit.
const seatedBuffers = new WeakSet<VertexBuffer>();

// The new far model batches solid branches and leaf sprays by material. Keep each
// connected piece intact, assigning its lowest point to the closest surveyed trunk.
function seatBranches(entity: Entity, anchors: V3[], offsets: number[]): void {
    if (anchors.length === 1) { entity.translate(0, offsets[0]!, 0); return; }
    const world = entity.getWorldTransform().clone();
    const up = world.clone().invert().transformVector(Vec3.UP);
    for (const mi of entity.render!.meshInstances) {
        const mesh = mi.mesh!;
        const vb = mesh.vertexBuffer!;
        if (seatedBuffers.has(vb)) continue;
        const attr = vb.format.elements.find(e => e.name === SEMANTIC_POSITION)!;
        const size = attr.numComponents, scale = attr.normalize && attr.dataType === TYPE_INT16 ? 32767 : 1;
        const pos: number[] = [], count = mesh.getPositions(pos);
        const parent = Array.from({length: count}, (_, i) => i);
        function root(i: number): number {
            while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; }
            return i;
        }
        for (const part of entity.render!.meshInstances) {
            if (part.mesh?.vertexBuffer !== vb) continue;
            const ix: number[] = [];
            part.mesh.getIndices(ix);
            for (let i = 0; i < ix.length; i += 3) {
                const base = root(ix[i]!);
                parent[root(ix[i+1]!)] = base;
                parent[root(ix[i+2]!)] = base;
            }
        }
        const feet = new Map<number, Vec3>(), shift = new Map<number, number>();
        for (let i = 0; i < count; ++i) {
            const j = i * size, id = root(i);
            const v = world.transformPoint(new Vec3(pos[j]! / scale, pos[j+1]! / scale, pos[j+2]! / scale));
            if (!feet.has(id) || v.y < feet.get(id)!.y) feet.set(id,v);
        }
        for (const [id, v] of feet) {
            const d = anchors.map(([x,,z]) => (x-v.x)**2 + (z-v.z)**2);
            shift.set(id, offsets[d.indexOf(Math.min(...d))]!);
        }
        const changed = new Float64Array(count * 3);
        for (let i = 0; i < count; ++i) {
            const dy = shift.get(root(i))!;
            for (const [axis, val] of [up.x,up.y,up.z].entries()) changed[i*3+axis] = pos[i*size+axis]! / scale + val * dy;
        }
        // Never silently wrap a translated position in a packed vertex buffer.
        if (scale > 1 && changed.some(n => Math.abs(n) > 1)) throw new Error('Far bounds overflow ' + entity.name);
        for (let i = 0; i < count; ++i) for (let axis = 0; axis < 3; ++axis) {
            const n = changed[3*i+axis]!;
            pos[i*size+axis] = scale > 1 ? Math.round(n*scale) : n;
        }
        const it = new VertexIterator(vb);
        it.writeData(SEMANTIC_POSITION, pos, count);
        it.end();
        mesh.aabb.halfExtents.addScalar(Math.max(...offsets.map(Math.abs)) * up.length());
        seatedBuffers.add(vb);
    }
}

export class Plants {
    readonly materials: StandardMaterial[] = [];
    readonly roots: Entity[] = [];
    readonly info: Record<string, unknown> = {};
    readonly fruitList: { id: string; kind: string; tree: string; state: string; at: V3 }[] = [];
    private readonly parent: Entity;
    private readonly device: GraphicsDevice;
    private readonly tier: Tier;
    private readonly sw: SwitchM;
    private readonly hide: Set<string>;
    private readonly variants = new Map<string, StandardMaterial>();
    private readonly chunks = new Map<Variant, string>();
    private trees: TreeState[] = [];
    private far = new Map<string, { level: Level; trees: TreeState[] }>();
    private smalls: SmallState[] = [];
    private groups: CopyGroup[] = [];
    private slots: Slot[] = [];
    private lastBin = new Vec3(1e9, 1e9, 1e9);
    private readonly cam4 = new Float32Array(4);
    private readonly clock4 = new Float32Array(4);
    private readonly camId;
    private readonly clockId;
    rebins = 0;
    rebinMs = 0;
    lodMs = 0;
    forced: 'full' | 'L1' | 'L2' | 'far' | null = null;
    /** Alpha to coverage on the high tier (?a2c=0 turns it off, for before-and-after pictures), and its cut (?a2ccut=). */
    static a2c = true;
    static a2cCut = 0.25;
    /** The far cards' brightness per tier, a plain colour factor on their material (no light or shade in it); ?fartone= sets
     *  it for the tier in use, for before-and-after pictures at the L2 -> far switch. 1 leaves the atlas as it is.
     *  Measured on v24 in each tree's own box at the switch (tools/game_lod.mjs): on high (150 m) the cards at 1 were
     *  0.966 of L2's brightness (median of the five kinds; the box holds sky too, and the card has no crown self-shade),
     *  at 0.85 0.987 and never brighter, with SSIM up for four kinds; on low (60 m) they match at 1 (0.997). */
    static farTone: Record<Tier, number> = { high: 0.85, low: 1 };
    /** Parts switched off now (showPart), so the levels' own switching leaves them off. */
    private readonly off = new Set<PlantPart>();

    private constructor(app: AppBase, tier: Tier, sw: SwitchM, hide: Set<string>, parent: Entity) {
        this.parent = parent;
        this.device = app.graphicsDevice;
        this.tier = tier;
        this.sw = sw;
        this.hide = hide;
        this.camId = this.device.scope.resolve('aw_cam');
        this.clockId = this.device.scope.resolve('aw_pclock');
    }

    /** Loads version `v` from `base` (the locked library entry directory) and puts it in the scene. */
    static async load(app: AppBase, opts: {
        version: number; placedUrl: string; tier: Tier; base: string; hide: Set<string>; seats: TerrainSeats;
        parent?: Entity; heightBase?: string;
    },
        loadContainer: (url: string) => Promise<ContainerResource>): Promise<Plants> {
        const t0 = performance.now();
        const v = opts.version;
        const [game, scatter, placed, kit, heights] = await Promise.all([
            fetch(`${opts.base}plants-game-v${v}.json`).then((r) => r.json() as Promise<GameJson>),
            fetch(`${opts.base}plants-scatter-game-v${v}.json`).then((r) => r.json() as Promise<ScatterJson>),
            loadContainer(opts.placedUrl),
            loadContainer(`${opts.base}plants-kit-web-v${v}.glb`),
            fetch((opts.heightBase ?? '/art/3d/greybox/') + opts.seats.scatterHeights.file).then(async response => {
                if (!response.ok) throw new Error('Missing scatter heights for ' + opts.tier);
                return new Int16Array(await response.arrayBuffer());
            })
        ]);
        if (game.version !== v) throw new Error('Wrong plant manifest for v' + v);
        const p = new Plants(app, opts.tier, game.switch_m[opts.tier], opts.hide, opts.parent ?? app.root);
        const t1 = performance.now();
        p.build(game, scatter, placed, kit, opts.seats, heights);
        p.info['load_ms'] = Math.round(t1 - t0);
        p.info['build_ms'] = Math.round(performance.now() - t1);
        return p;
    }

    private hidden(part: PlantPart): boolean { return this.hide.has('plants') || this.hide.has(`plants-${part}`); }

    private variant(m: Material, v: Variant): StandardMaterial {
        const key = `${m.id}|${v}`;
        let c = this.variants.get(key);
        if (!c) {
            c = (m as StandardMaterial).clone() as StandardMaterial;
            c.name = `${m.name}.plants-${v}`;
            let chunk = this.chunks.get(v);
            if (!chunk) { chunk = transformChunk(this.device, v); this.chunks.set(v, chunk); }
            const ch = c.getShaderChunks(SHADERLANGUAGE_WGSL);
            ch.set('transformVS', chunk);
            if (v === 'leaf') ch.set('litUserDeclarationVS', '#ifndef UV1\nattribute vertex_texCoord1: vec2f;\n#endif\n');
            ch.set('litUserDeclarationPS', DITHER_DECL_PS);
            ch.set('litUserMainStartPS', DITHER_MAIN_PS);
            c.shaderChunksVersion = '2.24';
            // the high tier draws with 4x MSAA (sky/tone.ts: samples 4): there the cut-outs (leaves, petals, far
            // cards) use alpha to coverage, as the manifest's how_to_draw says, so a far crown's averaged alpha in a
            // small mip level still covers its share of the pixel instead of being cut away (crowns thinning before
            // the far cards take over); the cut drops to Plants.a2cCut so that averaged alpha reaches the coverage (the shadow pass cuts there too)
            if (this.tier === 'high' && c.alphaTest > 0 && Plants.a2c) { c.alphaToCoverage = true; c.alphaTest = Math.min(c.alphaTest, Plants.a2cCut); }
            const tone = Plants.farTone[this.tier];
            if (m.name.startsWith('AWP_Far') && tone !== 1) c.diffuse = new Color(c.diffuse.r * tone, c.diffuse.g * tone, c.diffuse.b * tone);
            c.setParameter('aw_fade', [1, 1, 0, 0]);
            c.setParameter('aw_band', [0, 0, 1e9, 1e9 + 1]);
            if (v === 'scatter') c.setParameter('aw_piv', [0, 0, 0, 0]);
            c.update();
            this.variants.set(key, c);
            this.materials.push(c);
        }
        return c;
    }

    private static hasUv1(mi: MeshInstance): boolean {
        return !!mi.mesh?.vertexBuffer?.format.elements.some((e) => e.name === SEMANTIC_TEXCOORD1);
    }

    private build(game: GameJson, scatter: ScatterJson, placed: ContainerResource, kit: ContainerResource, seats: TerrainSeats, heights: Int16Array): void {
        // ------------------------------------------------------------ placed: trees, far cards, smalls, the swing
        const root = placed.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        root.name = 'aw-plants';
        this.parent.addChild(root);
        this.roots.push(root);
        const byName = new Map<string, Entity>();
        const walk = (e: Entity): void => { byName.set(e.name, e); for (const c of e.children as Entity[]) walk(c); };
        walk(root);
        const used = new Set<string>();
        const levelOf = (names: string[], part: PlantPart): Level | null => {
            const mis: MeshInstance[] = [];
            for (const n of names) {
                const e = byName.get(n);
                used.add(n);
                if (!e?.render) continue;
                for (const mi of e.render.meshInstances) if (mi.mesh && mi.material) mis.push(mi);
            }
            if (!mis.length) return null;
            const fade = new Float32Array([1, 1, 0, 0]);
            for (const mi of mis) {
                mi.material = this.variant(mi.material!, Plants.hasUv1(mi) ? 'leaf' : 'plain');
                mi.setParameter('aw_fade', fade);
                mi.visible = false;
            }
            return { mis, fade, shown: false, part };
        };
        if (game.version === 28) {
            // In the locked v28 export this one shared far cluster contains E14's two crossed cards
            // followed by the retired rim tree's two. The other clusters and the bench remain intact.
            const mixedCluster = byName.get('AWP_Far_11')?.render?.meshInstances;
            const cards = mixedCluster?.[0]?.mesh?.primitive[0];
            if (mixedCluster?.length !== 1 || cards?.count !== 24) {
                throw new Error('Plants v28 far cluster AWP_Far_11 differs from its checked card layout');
            }
            cards.count = 12;
        }
        const byTree = new Map<string, TreeState>();
        if (!this.hidden('trees')) {
            for (const t of game.trees) {
                if (t.id === 'AWP_Tree_Old') continue;
                const dy = seats.treeOffsets[t.id] ?? 0;
                const at = gl(t.at_blender);
                at[1] += dy;
                for (const name of new Set([...t.nodes.full, ...t.nodes.L1, ...t.nodes.L2])) {
                    byName.get(name)?.translate(0, dy, 0);
                }
                const shared = game.version >= 30 ? t.nodes.full.filter(n => t.nodes.L1.includes(n) && t.nodes.L2.includes(n)) : [];
                const rest = (names: string[]) => names.filter(n => !shared.includes(n));
                const st: TreeState = {
                    common: levelOf(shared, 'trees'),
                    rec: t, at, group: t.far?.group ?? null, d: 0,
                    full: levelOf(rest(t.nodes.full), 'trees'), L1: levelOf(rest(t.nodes.L1), 'trees'), L2: levelOf(rest(t.nodes.L2), 'trees')
                };
                this.trees.push(st);
                byTree.set(t.id, st);
            }
        } else for (const t of game.trees) for (const lv of ['full', 'L1', 'L2'] as const) for (const n of t.nodes[lv]) used.add(n);
        for (const f of game.far) {
            used.add(f.id);
            if (this.hidden('far')) continue;
            const entity = byName.get(f.id);
            if (entity && game.version === 28) seatFarCards(entity, f.trees, seats.treeOffsets);
            if (entity && game.version >= 30) {
                const anchors = f.trees.map(id => gl(game.trees.find(t => t.id === id)!.at_blender));
                seatBranches(entity, anchors, f.trees.map(id => seats.treeOffsets[id] ?? 0));
            }
            const level = levelOf([f.id], 'far');
            if (level) this.far.set(f.id, { level, trees: f.trees.map((id) => byTree.get(id)).filter((x): x is TreeState => !!x) });
        }
        for (const s of game.small) {
            if (s.id === 'AWP_Tree_Old_Swing') continue;
            if (this.hidden('small')) { for (const n of [...s.nodes.full, ...s.nodes.L1]) used.add(n); continue; }
            const both = s.nodes.full.filter((n) => s.nodes.L1.includes(n));
            const st: SmallState = {
                at: gl(s.centre_blender),
                both: levelOf(both, 'small'),
                full: levelOf(s.nodes.full.filter((n) => !both.includes(n)), 'small'),
                L1: levelOf(s.nodes.L1.filter((n) => !both.includes(n)), 'small')
            };
            if (st.both) { st.both.shown = true; for (const mi of st.both.mis) mi.visible = true; }
            this.smalls.push(st);
        }
        // anything in the placed file no list names stays hidden (and is counted)
        let unlisted = 0;
        for (const [n, e] of byName) if (e.render && !used.has(n)) { e.enabled = false; unlisted++; }
        this.info['placed_unlisted_nodes'] = unlisted;
        // ------------------------------------------------------------ kit: the models the copies draw
        const kitRoot = kit.instantiateRenderEntity({ castShadows: false, receiveShadows: true });
        const kitBy = new Map<string, Entity>();
        for (const c of kitRoot.children as Entity[]) kitBy.set(c.name, c);
        const slotBy = new Map<string, Slot[]>();
        const parent = new Entity('aw-plants-copies');
        this.parent.addChild(parent);
        parent.once('destroy', () => {
            for (const slot of this.slots) slot.vb?.destroy();
            for (const material of this.materials) material.destroy();
        });
        this.roots.push(parent);
        const slotsOf = (node: string, part: PlantPart, band: [number, number, number, number], cast: boolean, margin: number): Slot[] => {
            const key = `${node}|${part}|${band.join(',')}`;
            const have = slotBy.get(key);
            if (have) return have;
            const e = kitBy.get(node);
            const out: Slot[] = [];
            if (e?.render) {
                const lp = e.getLocalPosition(), ls = e.getLocalScale();
                const o: V3 = [lp.x, lp.y, lp.z];
                const s = ls.x;
                for (const src of e.render.meshInstances) {
                    const mesh = src.mesh;
                    if (!mesh || !src.material) continue;
                    const v: Variant = part === 'scatter' ? 'scatter' : Plants.hasUv1(src) ? 'leaf' : 'plain';
                    const mat = this.variant(src.material, v);
                    const ent = new Entity(`aw-plants-${part}-${node}`);
                    const mi = new MeshInstance(mesh, mat, ent);
                    ent.addComponent('render', { castShadows: cast, receiveShadows: true });
                    ent.render!.meshInstances = [mi];
                    ent.render!.castShadows = cast;
                    parent.addChild(ent);
                    const bandArr = new Float32Array(band);
                    mi.setParameter('aw_fade', [1, 1, 1, 0]);
                    mi.setParameter('aw_band', bandArr);
                    if (v === 'scatter') mi.setParameter('aw_piv', [-o[0] / s, -o[1] / s, -o[2] / s, 0]);
                    mi.visible = false;
                    const ab = mesh.aabb;
                    const cx = o[0] + s * ab.center.x, cy = o[1] + s * ab.center.y, cz = o[2] + s * ab.center.z;
                    const r = Math.hypot(cx, cy, cz) + s * ab.halfExtents.length();
                    const slot: Slot = {
                        name: node, part, mi, entity: ent, vb: null, cap: 0, count: 0, data: new Float32Array(0), o, s, r,
                        band: bandArr, lo: (band[1] > 0 ? band[0] : 0) - margin, hi: band[3] + margin,
                        aabb: new BoundingBox(), min: new Vec3(), max: new Vec3()
                    };
                    out.push(slot);
                    this.slots.push(slot);
                }
            }
            slotBy.set(key, out);
            return out;
        };
        const M = 2.5;
        const two = (F: number, C: number): { full: [number, number, number, number]; L1: [number, number, number, number] } => {
            const f = this.sw.fade_band;
            const fullBand: [number, number, number, number] = [0, 0, F - f * F, F];
            const l1Band: [number, number, number, number] = [F > 0 ? F - f * F : 0, F > 0 ? F : 0, Number.isFinite(C) ? C - f * (C - F) : 1e9, Number.isFinite(C) ? C : 1e9 + 1];
            return { full: fullBand, L1: l1Band };
        };
        const ALWAYS: [number, number, number, number] = [0, 0, 1e9, 1e9 + 1];
        const addGroup = (part: PlantPart, n: number, fill: (i: number, pos: Float32Array, rot: Float32Array, scl: Float32Array) => void, modelOf: (i: number) => number, modelSlots: Slot[][]): void => {
            const g: CopyGroup = { part, n, pos: new Float32Array(n * 3), rot: new Float32Array(n * 4), scl: new Float32Array(n), model: new Int32Array(n), slots: modelSlots };
            for (let i = 0; i < n; i++) { fill(i, g.pos, g.rot, g.scl); g.model[i] = modelOf(i); }
            this.groups.push(g);
        };
        const yawQ = (i: number, yaw: number, rot: Float32Array): void => { rot[i * 4] = 0; rot[i * 4 + 1] = Math.sin(yaw / 2); rot[i * 4 + 2] = 0; rot[i * 4 + 3] = Math.cos(yaw / 2); };
        // bushes: full under small_L1, else L1; a node in both lists is always drawn
        if (!this.hidden('bushes')) {
            const names = Object.keys(game.bush_models);
            const b = two(this.sw.small_L1, Infinity);
            const ms = names.map((nm) => {
                const bm = game.bush_models[nm]!;
                const both = bm.full.filter((n) => bm.L1.includes(n));
                return [
                    ...both.flatMap((n) => slotsOf(n, 'bushes', ALWAYS, true, M)),
                    ...(this.sw.small_L1 > 0 ? bm.full.filter((n) => !both.includes(n)).flatMap((n) => slotsOf(n, 'bushes', b.full, true, M)) : []),
                    ...bm.L1.filter((n) => !both.includes(n)).flatMap((n) => slotsOf(n, 'bushes', b.L1, true, M))
                ];
            });
            const idx = new Map(names.map((n, i) => [n, i]));
            addGroup('bushes', game.bushes.length, (i, pos, rot, scl) => {
                const c = game.bushes[i]!; pos.set(c.at_gltf, i * 3);
                pos[i * 3 + 1] = c.at_gltf[1] + (seats.bushOffsets[c.id] ?? 0);
                yawQ(i, c.yaw ?? 0, rot); scl[i] = c.scale;
            }, (i) => idx.get(game.bushes[i]!.model) ?? -1, ms);
        }
        // fruit: separate pickable pieces; full under fruit_full, L1 under fruit_cull, none beyond
        for (const f of game.fruit) {
            const dy = f.state === 'on-tree' && f.tree ? seats.treeOffsets[f.tree] : seats.windfallOffsets[f.id];
            f.at_gltf[1] += dy ?? 0;
        }
        for (const f of game.fruit) this.fruitList.push({ id: f.id, kind: f.kind ?? '', tree: f.tree ?? '', state: f.state ?? '', at: f.at_gltf });
        if (!this.hidden('fruit')) {
            const names = Object.keys(game.fruit_models);
            const b = two(this.sw.fruit_full, this.sw.fruit_cull);
            const ms = names.map((nm) => {
                const fm = game.fruit_models[nm]!;
                return [...(this.sw.fruit_full > 0 ? slotsOf(fm.full, 'fruit', b.full, false, M) : []), ...slotsOf(fm.L1, 'fruit', b.L1, false, M)];
            });
            const idx = new Map(names.map((n, i) => [n, i]));
            addGroup('fruit', game.fruit.length, (i, pos, rot, scl) => {
                const c = game.fruit[i]!; pos.set(c.at_gltf, i * 3); rot.set(c.quat_xyzw_gltf ?? [0, 0, 0, 1], i * 4); scl[i] = c.scale;
            }, (i) => idx.get(game.fruit[i]!.model) ?? -1, ms);
        }
        // scatter: per set, copy i shows models[pick[i]]: full under scatter[set][0], L1 under scatter[set][1]
        if (!this.hidden('scatter')) {
            for (const [set, S] of Object.entries(scatter.sets)) {
                if (!S.pick?.length) continue;
                const sw = this.sw.scatter[set] ?? [0, 0];
                const b = two(sw[0], sw[1]);
                const ms = S.models.map((_, k) => [
                    ...(sw[0] > 0 ? slotsOf(S.nodes.full[k]!, 'scatter', b.full, false, M) : []),
                    ...slotsOf(S.nodes.L1[k]!, 'scatter', b.L1, false, M)
                ]);
                const range = seats.scatterHeights.sets[set];
                if (!range || range.count !== S.pick.length || range.start + range.count > heights.length) {
                    throw new Error('Scatter height count differs for ' + set);
                }
                const keep = S.pick.map((_, i) => i).filter(i => heights[range.start + i] !== -32768);
                addGroup('scatter', keep.length, (i, pos, rot, scl) => {
                    const source = keep[i]!;
                    pos[i * 3] = S.xyz_blender[source * 3]!;
                    pos[i * 3 + 1] = heights[range.start + source]! / 1000;
                    pos[i * 3 + 2] = -S.xyz_blender[source * 3 + 1]!;
                    yawQ(i, S.yaw[source]!, rot);
                    scl[i] = S.scale[source]!;
                }, i => S.pick[keep[i]!]!, ms);
            }
        }
        kitRoot.destroy();
        // The bushes stand still: for their far shadows, where each copy of a list can be, however far off it is now.
        // (From here nothing else is in reach, and the first frame fills every list again.) The level shown only close
        // up goes on casting its own: it is told of no copies.
        const bushes = this.slots.filter((s) => s.part === 'bushes'), reach = bushes.map((s) => [s.lo, s.hi] as const);
        for (const s of bushes) if (s.band[3] >= 1e9) { s.lo = -Infinity; s.hi = Infinity; }
        this.rebin(this.lastBin);
        bushes.forEach((s, i) => { stillCopies.set(s.mi, s.data.slice(0, s.band[3] >= 1e9 ? s.count * 16 : 0)); [s.lo, s.hi] = reach[i]!; });
        this.info['slots'] = this.slots.length;
        this.info['materials'] = this.materials.length;
        this.info['copies'] = Object.fromEntries(this.groups.map((g) => [g.part, 0]));
        for (const g of this.groups) (this.info['copies'] as Record<string, number>)[g.part] += g.n;
        this.info['trees'] = this.trees.length;
        this.info['far_groups'] = this.far.size;
        this.info['smalls'] = this.smalls.length;
    }

    // ------------------------------------------------------------------------------------------- each frame
    private setLevel(l: Level | null, pin: number, pout: number): void {
        if (!l) return;
        const show = pin > 0 && pout > 0;
        if (show !== l.shown) { l.shown = show; const vis = show && !this.off.has(l.part); for (const mi of l.mis) mi.visible = vis; }
        if (show) { l.fade[0] = pin; l.fade[1] = pout; }
    }

    private lods(cam: Vec3): void {
        const sw = this.sw, fb = sw.fade_band;
        for (const t of this.trees) t.d = Math.hypot(t.at[0] - cam.x, t.at[1] - cam.y, t.at[2] - cam.z);
        const dg = new Map<string, number>();
        for (const [id, f] of this.far) dg.set(id, f.trees.reduce((m, t) => Math.min(m, t.d), Infinity));
        for (const t of this.trees) {
            const d = t.d;
            const g = t.group ? dg.get(t.group) ?? d : d;
            let oFull = sw.full > 0 ? fadeOut(d, 0, sw.full, fb) : 0;
            let oL1 = fadeOut(d, sw.full, sw.L1, fb);
            let oL2 = t.group && this.far.has(t.group) ? fadeOut(g, sw.L1, sw.L2, fb) : 1;
            if (this.forced) { oFull = this.forced === 'full' ? 1 : 0; oL1 = this.forced === 'L1' ? 1 : 0; oL2 = this.forced === 'L2' ? 1 : 0; }
            this.setLevel(t.common, 1, this.forced ? (this.forced === 'far' ? 0 : 1) : oL2);
            this.setLevel(t.full, 1, oFull);
            this.setLevel(t.L1, this.forced ? (this.forced === 'L1' ? 1 : 0) : sw.full > 0 ? 1 - oFull : 1, oL1);
            this.setLevel(t.L2, this.forced ? (this.forced === 'L2' ? 1 : 0) : 1 - oL1, oL2);
        }
        for (const [id, f] of this.far) {
            const g = dg.get(id) ?? Infinity;
            const o = this.forced ? (this.forced === 'far' ? 0 : 1) : fadeOut(g, sw.L1, sw.L2, fb);
            this.setLevel(f.level, 1 - o, 1);
        }
        for (const s of this.smalls) {
            const d = Math.hypot(s.at[0] - cam.x, s.at[1] - cam.y, s.at[2] - cam.z);
            const o = sw.small_L1 > 0 ? fadeOut(d, 0, sw.small_L1, fb) : 0;
            this.setLevel(s.full, 1, o);
            this.setLevel(s.L1, 1 - o, 1);
        }
    }

    private rebin(cam: Vec3): void {
        const t0 = performance.now();
        for (const s of this.slots) { s.count = 0; s.min.set(Infinity, Infinity, Infinity); s.max.set(-Infinity, -Infinity, -Infinity); }
        const cx = cam.x, cy = cam.y, cz = cam.z;
        for (const g of this.groups) {
            const P = g.pos, R = g.rot, S = g.scl;
            for (let i = 0; i < g.n; i++) {
                const m = g.model[i]!;
                if (m < 0) continue;
                const list = g.slots[m];
                if (!list || !list.length) continue;
                const px = P[i * 3]!, py = P[i * 3 + 1]!, pz = P[i * 3 + 2]!;
                const d = Math.hypot(px - cx, py - cy, pz - cz);
                for (const sl of list) {
                    if (d < sl.lo || d > sl.hi) continue;
                    if (sl.count >= sl.cap) this.grow(sl, sl.count + 1);
                    const qx = R[i * 4]!, qy = R[i * 4 + 1]!, qz = R[i * 4 + 2]!, qw = R[i * 4 + 3]!;
                    const sc = S[i]!, k = sc * sl.s;
                    // rotation matrix of the copy's quaternion (column-major columns)
                    const xx = qx * qx, yy = qy * qy, zz = qz * qz, xy = qx * qy, xz = qx * qz, yz = qy * qz, wx = qw * qx, wy = qw * qy, wz = qw * qz;
                    const r00 = 1 - 2 * (yy + zz), r10 = 2 * (xy + wz), r20 = 2 * (xz - wy);
                    const r01 = 2 * (xy - wz), r11 = 1 - 2 * (xx + zz), r21 = 2 * (yz + wx);
                    const r02 = 2 * (xz + wy), r12 = 2 * (yz - wx), r22 = 1 - 2 * (xx + yy);
                    const o = sl.o;
                    const tx = px + sc * (r00 * o[0] + r01 * o[1] + r02 * o[2]);
                    const ty = py + sc * (r10 * o[0] + r11 * o[1] + r12 * o[2]);
                    const tz = pz + sc * (r20 * o[0] + r21 * o[1] + r22 * o[2]);
                    const D = sl.data, b = sl.count * 16;
                    D[b] = r00 * k; D[b + 1] = r10 * k; D[b + 2] = r20 * k; D[b + 3] = 0;
                    D[b + 4] = r01 * k; D[b + 5] = r11 * k; D[b + 6] = r21 * k; D[b + 7] = 0;
                    D[b + 8] = r02 * k; D[b + 9] = r12 * k; D[b + 10] = r22 * k; D[b + 11] = 0;
                    D[b + 12] = tx; D[b + 13] = ty; D[b + 14] = tz; D[b + 15] = 1;
                    sl.count++;
                    const rr = sl.r * sc + 0.3;
                    if (px - rr < sl.min.x) sl.min.x = px - rr; if (py - rr < sl.min.y) sl.min.y = py - rr; if (pz - rr < sl.min.z) sl.min.z = pz - rr;
                    if (px + rr > sl.max.x) sl.max.x = px + rr; if (py + rr > sl.max.y) sl.max.y = py + rr; if (pz + rr > sl.max.z) sl.max.z = pz + rr;
                }
            }
        }
        for (const sl of this.slots) {
            if (sl.count === 0) { sl.mi.visible = false; continue; }
            const vb = sl.vb!;
            const dst = instanceData(vb);
            dst.set(sl.data.subarray(0, sl.count * 16));
            vb.unlock();
            sl.mi.instancingCount = sl.count;
            sl.aabb.setMinMax(sl.min, sl.max);
            sl.mi.setCustomAabb(sl.aabb);
            sl.mi.visible = true;
        }
        this.lastBin.copy(cam);
        this.rebins++;
        this.rebinMs = performance.now() - t0;
    }

    private grow(sl: Slot, need: number): void {
        let cap = Math.max(16, sl.cap);
        while (cap < need) cap *= 2;
        const data = new Float32Array(cap * 16);
        data.set(sl.data.subarray(0, sl.count * 16));
        sl.data = data;
        sl.vb?.destroy();
        sl.vb = new VertexBuffer(this.device, VertexFormat.getDefaultInstancingFormat(this.device), cap, { usage: BUFFER_DYNAMIC });
        sl.cap = cap;
        sl.mi.setInstancing(sl.vb, true);
    }

    /** Once a frame, before drawing: the camera's place and the game clock (seconds). */
    update(cam: Vec3, seconds: number): void {
        const t0 = performance.now();
        this.cam4[0] = cam.x; this.cam4[1] = cam.y; this.cam4[2] = cam.z;
        this.camId.setValue(this.cam4);
        this.clock4[0] = seconds % 10;
        this.clockId.setValue(this.clock4);
        this.lods(cam);
        if (this.groups.length && cam.distance(this.lastBin) > 2) this.rebin(cam);
        this.lodMs = performance.now() - t0;
    }

    /** For the warm-up: every level and every slot drawn (one copy each) so their shaders build behind the cover. */
    showAllForWarmup(on: boolean): void {
        const all: Level[] = [];
        for (const t of this.trees) for (const l of [t.full, t.L1, t.L2, t.common]) if (l) all.push(l);
        for (const f of this.far.values()) all.push(f.level);
        for (const s of this.smalls) for (const l of [s.full, s.L1]) if (l) all.push(l);
        for (const l of all) for (const mi of l.mis) mi.visible = on ? true : l.shown;
        for (const sl of this.slots) {
            if (on) {
                if (!sl.vb) this.grow(sl, 1);
                if (sl.count === 0) {
                    const dst = instanceData(sl.vb!);
                    dst.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1000, 0, 1]);
                    sl.vb!.unlock();
                    sl.mi.instancingCount = 1;
                }
                sl.mi.cull = false;
                sl.mi.visible = true;
            } else {
                sl.mi.cull = true;
                sl.mi.visible = sl.count > 0;
            }
        }
        if (!on) this.lastBin.set(1e9, 1e9, 1e9);
    }

    /** Shows or hides one part now (for costing a part without reloading). */
    showPart(part: PlantPart, on: boolean): void {
        if (on) this.off.delete(part); else this.off.add(part);
        if (part === 'trees') for (const t of this.trees) for (const l of [t.full, t.L1, t.L2, t.common]) if (l) for (const mi of l.mis) mi.visible = on && l.shown;
        if (part === 'far') for (const f of this.far.values()) for (const mi of f.level.mis) mi.visible = on && f.level.shown;
        if (part === 'small') for (const s of this.smalls) for (const l of [s.full, s.L1, s.both]) if (l) for (const mi of l.mis) mi.visible = on && l.shown;
        for (const sl of this.slots) if (sl.part === part) sl.entity.enabled = on;
    }

    /** What is drawn now: draws and triangles per part, copies per slot kind, the last re-sort's time. */
    stats(): Record<string, unknown> {
        const parts: Record<string, { draws: number; tris: number; copies?: number }> = {};
        const add = (part: string, mi: MeshInstance, n = 1): void => {
            const p = parts[part] ??= { draws: 0, tris: 0 };
            const prim = mi.mesh?.primitive[0];
            if (!prim) return;
            p.draws++;
            p.tris += (prim.count / 3) * n;
            if (n !== 1 || part === 'bushes' || part === 'fruit' || part === 'scatter') p.copies = (p.copies ?? 0) + n;
        };
        for (const t of this.trees) for (const l of [t.full, t.L1, t.L2, t.common]) if (l?.shown) for (const mi of l.mis) if (mi.visible) add('trees', mi);
        for (const f of this.far.values()) if (f.level.shown) for (const mi of f.level.mis) if (mi.visible) add('far', mi);
        for (const s of this.smalls) for (const l of [s.full, s.L1, s.both]) if (l?.shown) for (const mi of l.mis) if (mi.visible) add('small', mi);
        for (const sl of this.slots) if (sl.mi.visible && sl.entity.enabled && sl.count > 0) add(sl.part, sl.mi, sl.count);
        return { parts, rebins: this.rebins, rebin_ms: +this.rebinMs.toFixed(2), update_ms: +this.lodMs.toFixed(3) };
    }
}

export const renderMeshes = (e: Entity): MeshInstance[] => (e.findComponents('render') as RenderComponent[]).flatMap((r) => r.meshInstances);
