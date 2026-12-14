// The town's shadows far off, drawn in a few joined pieces instead of piece by piece.
//
// The sun draws every caster again into each of its shadow cascades. Near the player that is a few hundred pieces;
// the far cascades reach over the whole town, and there it is one or two thousand small draws a frame, each with its
// own bookkeeping. This joins the pieces that stand still into one mesh per kind (solids by the side they show,
// cut-outs by the picture they are cut from) and lets the far cascades draw those. The near cascades keep the pieces.
//
// Nothing in the picture changes, because nothing is left to the joined mesh to decide:
//   - every piece keeps its own points (only equal ones are shared), its own triangles and its own box;
//   - for each far cascade the joined mesh asks, piece by piece, what the engine would have asked the piece itself
//     (is its box in this camera's view?), draws only those, and reports only their box, so the cascade's depth
//     range is the one it always was;
//   - each frame a piece is in the joined mesh only while it is shown, casts, stands where it stood and is fully
//     faded in. Any other piece draws for itself, as it did before: hide a house and its shadow goes with it.
//
// Plants that sway in their vertex code can join when that code has an AW_JOINED branch (plants.ts): each leaf's
// weight then carries its tree's turn, so it moves as it did. Copies drawn from one list (its bushes) join one by one
// when their owner says where each can stand (`stillCopies`). A piece this can't join exactly is left alone.
// The joined meshes hang on no entity and are in no layer's picture, only among the shadow casters, so walking,
// picking and sight never meet them. Hide one (`visible = false`) and its pieces draw for themselves again.
import {
    BUFFER_STATIC, BoundingBox, DITHER_NONE, GraphNode, INDEXFORMAT_UINT32, IndexBuffer, LAYERID_WORLD, Mesh, MeshInstance,
    PRIMITIVE_TRIANGLES, SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, SEMANTIC_TEXCOORD1, SHADERLANGUAGE_GLSL, SHADERLANGUAGE_WGSL,
    ShaderChunks, StandardMaterial, TYPE_FLOAT32, TYPE_UINT16, VertexBuffer, VertexFormat,
    type AppBase, type Camera, type CameraComponent, type DrawCommands, type Entity, type Layer, type Light, type Material,
    type RenderComponent
} from 'playcanvas';

/** A piece with more triangles than this keeps its own draws: joining it saves one or two and costs the most memory. */
const LARGEST = 16_000;
/** Points worked through before the page gets its turn again. */
const SLICE = 250_000;
/** Kept pieces with no more than this many indices of unseen ones between them are drawn in one go. The unseen ones
 *  lie outside the cascade's view, so they can't touch its map. */
const BRIDGE = 1500;
/** A joined mesh closes at this many indices, so no one upload holds the page long. */
const BLOCK = 1_000_000;

/** Where every copy of an instanced piece can stand, 16 numbers each, in the order its list has them. The list may
 *  leave some out, and change each frame; the piece itself stands at the world's origin. */
export const stillCopies = new WeakMap<MeshInstance, Float32Array>();

/** One piece, or one copy of a piece, inside a joined mesh. */
interface Part {
    readonly mi: MeshInstance;
    readonly mesh: Mesh;
    readonly material: Material;
    /** Its own cascade mask, given back whenever it draws for itself. */
    readonly mask: number;
    /** A plant level's cross-fade (plants.ts writes it in place), or null. */
    readonly fade: Float32Array | null;
    /** A copy's is its whole list's, as the engine has it. */
    box: BoundingBox;
    readonly place: Float32Array;
    /** Where its points go: its place, or the copy's. */
    readonly at: Float32Array;
    /** Which copy of its list it is, or -1. */
    readonly nth: number;
    version: number;
    first: number;
    count: number;
    on: boolean;
}

/** What one far cascade's camera draws of a joined mesh: pairs of first index and index count. */
interface View {
    readonly camera: Camera;
    readonly commands: DrawCommands;
    readonly runs: Uint32Array;
    count: number;
}

interface Joined {
    readonly mi: MeshInstance;
    readonly parts: Part[];
    readonly views: View[];
}

interface Kind {
    readonly key: string;
    /** Its picture cuts it out, so it needs its picture's coordinates. */
    readonly cut: boolean;
    /** Those are stored as two 16-bit shares of 1, and stay so. */
    readonly packed: boolean;
    /** Its vertex code has an AW_JOINED branch. */
    readonly sways: boolean;
    /** It is dithered away while its plant changes level. */
    readonly fades: boolean;
    /** A copy's pixels come and go over these distances from the player's camera. */
    readonly band: Float32Array | null;
}

const ARRAYS = [Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array];
const FULL = [127, 255, 32767, 65535, 2147483647, 4294967295, 1];

interface Element { name: string; dataType: number; normalize: boolean; offset: number; stride: number }
const element = (mesh: Mesh, name: string) =>
    (mesh.vertexBuffer.getFormat() as unknown as { elements: Element[] }).elements.find((e) => e.name === name && ARRAYS[e.dataType]);

/** A mesh's stored numbers of one kind (points, picture coordinates), read where they lie. */
function stream(mesh: Mesh, name: string) {
    const el = element(mesh, name);
    if (!el) return null;
    const type = ARRAYS[el.dataType], data = new type(mesh.vertexBuffer.lock() as ArrayBuffer), size = type.BYTES_PER_ELEMENT;
    return { data, step: el.stride / size, offset: el.offset / size, full: el.normalize ? FULL[el.dataType] : 1, whole: !el.normalize && el.dataType !== TYPE_FLOAT32 };
}

/** The order in a joined mesh: near pieces get near numbers, and a plant's levels (shown by distance) lie apart, so
 *  what one cascade sees lies together and is drawn in few runs. */
function order({ mi, box, at, nth }: Part): number {
    const x = (nth < 0 ? box.center.x : at[12]) + 2048 >> 2, z = (nth < 0 ? box.center.z : at[14]) + 2048 >> 2, level = /_L(\d)|Far/.exec(mi.node.name);
    let n = level ? Number(level[1] ?? 9) << 20 : 0;
    for (let i = 0; i < 10; i++) n |= (x >> i & 1) << 2 * i | (z >> i & 1) << 2 * i + 1;
    return n;
}

const { fround } = Math;
/** One of a point's three numbers in the world, rounded at each step as Apple's graphics chips round it when they place
 *  the piece themselves, so its depth lands on the same step of the shadow map. They add the matrix's columns from the
 *  last on, or from the first when the shader has to turn whole numbers into floats itself (`whole`). (Another chip may
 *  round its last bit the other way: a few thousandths of a millimetre.) */
const stand = (whole: boolean, m: Float32Array, k: number, x: number, y: number, z: number) => whole ?
    fround(fround(fround(m[k + 12] + m[k] * x) + m[k + 4] * y) + m[k + 8] * z) :
    fround(fround(fround(m[k + 12] + m[k + 8] * z) + m[k + 4] * y) + m[k] * x);

/** A joined mesh being put together: every point where it stands in the world (as exactly as the numbers go). */
class Build {
    readonly at: Float32Array;
    readonly raw: Uint32Array;
    readonly index: Uint32Array;
    readonly width: number;
    points = 0;
    private indices = 0;
    private readonly packed: boolean;
    /** For a piece's point: its number in the joined mesh. */
    private seen = new Int32Array(0);
    private table = new Int32Array(0);

    constructor(private readonly kind: Kind, private readonly webgpu: boolean, points: number, indices: number) {
        this.packed = kind.packed;
        this.width = 3 + (kind.cut ? kind.packed ? 1 : 2 : 0) + (kind.sways ? 2 : 0);
        this.at = new Float32Array(points * this.width);
        this.raw = new Uint32Array(this.at.buffer);
        this.index = new Uint32Array(indices);
    }

    add(p: Part) {
        const { mesh, at: m } = p, { kind, at, raw, index, width } = this, prim = mesh.primitive[0], base = prim.baseVertex ?? 0,
            buffer = mesh.indexBuffer[0]!, size = mesh.vertexBuffer.getNumVertices(),
            source = new [Uint8Array, Uint16Array, Uint32Array][buffer.getFormat()](buffer.lock() as ArrayBuffer),
            { data, step, offset, full, whole: numbers } = stream(mesh, SEMANTIC_POSITION)!, whole = numbers && this.webgpu,
            uv = kind.cut ? stream(mesh, SEMANTIC_TEXCOORD0) : null, weight = kind.sways ? stream(mesh, SEMANTIC_TEXCOORD1) : null,
            scale = Math.hypot(m[0], m[2]), cos = m[0] / scale, sin = -m[2] / scale;
        // Points a solid repeats for its shading's sake are one point to its shadow: equal ones are shared.
        let room = 64;
        while (room < Math.min(size, p.count) * 2) room *= 2;
        if (this.seen.length < size) this.seen = new Int32Array(size);
        if (!kind.cut && this.table.length < room) this.table = new Int32Array(room);
        const { seen, table } = this;
        seen.fill(-1, 0, size);
        if (!kind.cut) table.fill(-1, 0, room);
        p.first = this.indices;
        for (let i = 0; i < p.count; i++) {
            const v = source[prim.base + i] + base;
            let to = seen[v];
            if (to < 0) {
                const q = v * step + offset, a = data[q], b = data[q + 1], c = data[q + 2];
                let slot = 0;
                if (!kind.cut) {
                    slot = Math.imul(a * 8191 | 0, 73856093) ^ Math.imul(b * 8191 | 0, 19349663) ^ Math.imul(c * 8191 | 0, 83492791);
                    slot = (slot ^ slot >>> 15) & room - 1;
                    for (; (to = table[slot]) >= 0; slot = slot + 1 & room - 1) {
                        const o = to * step + offset;
                        if (data[o] === a && data[o + 1] === b && data[o + 2] === c) break;
                    }
                    if (to >= 0) to = seen[to];
                }
                if (to < 0) {
                    to = this.points++;
                    if (!kind.cut) table[slot] = v;
                    const x = full === 1 ? a : fround(Math.max(-1, a / full)), y = full === 1 ? b : fround(Math.max(-1, b / full)), z = full === 1 ? c : fround(Math.max(-1, c / full));
                    let t = to * width;
                    at[t++] = stand(whole, m, 0, x, y, z);
                    at[t++] = stand(whole, m, 1, x, y, z);
                    at[t++] = stand(whole, m, 2, x, y, z);
                    if (uv) {
                        const o = v * uv.step + uv.offset;
                        if (this.packed) raw[t++] = uv.data[o] | uv.data[o + 1] << 16;
                        else {
                            at[t++] = uv.data[o] / uv.full;
                            at[t++] = uv.data[o + 1] / uv.full;
                        }
                    }
                    if (weight) {
                        const o = v * weight.step + weight.offset, w = weight.data[o] / weight.full * (weight.data[o + 1] / weight.full);
                        at[t++] = cos * w;
                        at[t] = sin * w;
                    }
                }
                seen[v] = to;
            }
            index[this.indices++] = to;
        }
    }
}

class FarShadows {
    private readonly joined: Joined[] = [];
    private readonly copied = new Map<MeshInstance, Part[]>();
    private readonly lists = new WeakMap<object, Float32Array>();
    private readonly known = new Set<MeshInstance>();
    private readonly faces = new WeakMap<Camera, number>();
    private readonly ids = new Map<object, number>();
    private readonly layer: Layer;
    private readonly light: Light;
    private readonly box = new BoundingBox();
    private from = 2;
    private over = false;

    constructor(private readonly app: AppBase, sun: Entity) {
        this.layer = app.scene.layers.getLayerById(LAYERID_WORLD)!;
        this.light = sun.light!.light;
        app.on('prerender', this.look, this);
    }

    destroy() {
        this.over = true;
        this.app.off('prerender', this.look, this);
        this.layer.removeShadowCasters(this.joined.map((j) => j.mi));
        for (const { mi } of this.joined) {
            const { material } = mi;
            mi.destroy();
            material?.destroy();
        }
        this.joined.length = 0;
        this.copied.clear();
    }

    meshes(): MeshInstance[] {
        return this.joined.map(({ mi }) => mi);
    }

    private id(thing: object): number {
        let id = this.ids.get(thing);
        if (id === undefined) this.ids.set(thing, id = this.ids.size);
        return id;
    }

    /** What a piece can be joined with, or null when only itself will do. */
    private kind(mi: MeshInstance, copied: boolean): Kind | null {
        const m = mi.material, prim = mi.mesh?.primitive[0];
        if (!prim || !(m instanceof StandardMaterial) || mi.skinInstance || mi.morphInstance || (mi.instancingData && !copied) || !mi.castShadows || !mi.cull || mi.isVisibleFunc) return null;
        if (prim.type !== PRIMITIVE_TRIANGLES || !prim.indexed || prim.count > LARGEST * 3 || mi.node.worldScaleSign < 0) return null;
        if (m.opacityShadowDither !== DITHER_NONE || m.opacityVertexColor) return null;
        const language = this.app.graphicsDevice.isWebGPU ? SHADERLANGUAGE_WGSL : SHADERLANGUAGE_GLSL,
            engine = ShaderChunks.get(this.app.graphicsDevice, language),
            own = m.getShaderChunks(language),
            sways = !!own.get('transformVS')?.includes('AW_JOINED'),
            fades = own.has('litUserMainStartPS') && !!m.getParameter('aw_fade');
        for (const [name, text] of own) {
            // Code of its own that moves its points or drops its pixels (a plant's cross-fade drops none once it is in).
            if (text.trim() === engine.get(name)?.trim() || (sways && (name === 'transformVS' || name === 'litUserDeclarationVS'))) continue;
            if (/VS$|^opacity|^alphaTest|^litUserMain/.test(name) && !(fades && name === 'litUserMainStartPS')) return null;
        }
        const reach = copied && fades ? (mi.getParameter('aw_band') as { data: Float32Array } | undefined)?.data : null,
            band = reach && (reach[1] > 0 || reach[3] < 1e9) ? reach.slice() : null,
            side = `${m.cull} ${m.frontFace} ${band?.join() ?? ''}`;
        if (!m.alphaTest || (!m.opacityMap && m.opacity >= m.alphaTest)) return sways ? null : { key: side, cut: false, packed: false, sways, fades, band };
        if (!m.opacityMap) return null;
        const { opacityMapTiling: t, opacityMapOffset: o } = m, uv = m.opacityMapUv === 0 && element(mi.mesh!, SEMANTIC_TEXCOORD0);
        if (!uv) return null;
        const packed = uv.normalize && uv.dataType === TYPE_UINT16;
        return {
            key: [side, sways, packed, this.id(m.opacityMap), m.opacityMapChannel, t.x, t.y, o.x, o.y, m.opacityMapRotation, m.opacity, m.alphaTest].join(' '),
            cut: true, packed, sways, fades, band
        };
    }

    /** Joins what stands under `root` and isn't joined yet. `moving` names what the game moves or changes itself. */
    async join(root: Entity, moving: RegExp, rest: () => Promise<unknown>) {
        performance.mark('aw-far-shadows');
        const kinds = new Map<string, { kind: Kind; parts: Part[] }>();
        for (const render of root.findComponents('render') as RenderComponent[]) {
            if (!render.castShadows || !render.layers.includes(LAYERID_WORLD)) continue;
            let node: GraphNode | null = render.entity;
            while (node && node !== root && !moving.test(node.name)) node = node.parent;
            if (node !== root) continue;
            for (const mi of render.meshInstances) {
                const { mesh, material } = mi, copies = stillCopies.get(mi),
                    kind = this.known.has(mi) || moving.test(mi.node.name) ? null : this.kind(mi, !!copies);
                if (!kind || !mesh || !material) continue;
                const fade = mi.getParameter('aw_fade') as { data: Float32Array } | undefined,
                    place = new Float32Array(mi.node.getWorldTransform().data);
                if (copies && !mi.node.getWorldTransform().isIdentity()) continue;
                const group = kinds.get(kind.key) ?? { kind, parts: [] }, many = copies ? copies.length / 16 : 1;
                for (let i = 0; i < many; i++) {
                    const at = copies ? copies.subarray(i * 16, i * 16 + 16) : place;
                    // A swaying piece may be turned only about the upright: that much its leaves' weights can carry.
                    if (kind.sways && Math.abs(at[1]) + Math.abs(at[9]) + Math.abs(at[4]) + Math.abs(at[6]) > 1e-5 * at[5]) continue;
                    kinds.set(kind.key, group);
                    group.parts.push({
                        mi, mesh, material, mask: mi.shadowCascadeMask, fade: kind.fades ? fade?.data ?? null : null, box: mi.aabb.clone(), place, at, nth: copies ? i : -1,
                        version: (mi.node as unknown as { _aabbVer: number })._aabbVer, first: 0, count: mesh.primitive[0].count, on: false
                    });
                }
            }
        }
        // Looking through the town was a slice of its own.
        let work = SLICE;
        for (const { kind, parts: all } of kinds.values()) {
            if (all.length < 2) continue;
            const place = new Map(all.map((p) => [p, order(p)]));
            all.sort((a, b) => place.get(a)! - place.get(b)!);
            while (all.length) {
                let points = 0, indices = 0, many = 0;
                for (; many < all.length && indices < BLOCK; many++) {
                    points += Math.min(all[many].mesh.vertexBuffer.getNumVertices(), all[many].count);
                    indices += all[many].count;
                }
                const parts = all.splice(0, many), build = new Build(kind, this.app.graphicsDevice.isWebGPU, points, indices);
                for (const p of parts) {
                    build.add(p);
                    work += p.mesh.vertexBuffer.getNumVertices();
                    if (work < SLICE) continue;
                    work = 0;
                    performance.mark('aw-far-shadows-rest');
                    await rest();
                    if (this.over) return;
                    performance.mark('aw-far-shadows');
                }
                this.add(kind, parts, build);
            }
        }
        performance.mark('aw-far-shadows-rest');
    }

    private add(kind: Kind, parts: Part[], { at, index, points, width }: Build) {
        const device = this.app.graphicsDevice, first = parts[0].material as StandardMaterial,
            elements: { semantic: string; components: number; type: number; normalize?: boolean }[] = [{ semantic: SEMANTIC_POSITION, components: 3, type: TYPE_FLOAT32 }];
        if (kind.cut) elements.push({ semantic: SEMANTIC_TEXCOORD0, components: 2, type: kind.packed ? TYPE_UINT16 : TYPE_FLOAT32, normalize: kind.packed });
        if (kind.sways) elements.push({ semantic: SEMANTIC_TEXCOORD1, components: 2, type: TYPE_FLOAT32 });
        const mesh = new Mesh(device);
        mesh.vertexBuffer = new VertexBuffer(device, new VertexFormat(device, elements), points, { usage: BUFFER_STATIC, data: at.buffer.slice(0, points * width * 4) as ArrayBuffer });
        mesh.indexBuffer[0] = new IndexBuffer(device, INDEXFORMAT_UINT32, index.length, BUFFER_STATIC, index.buffer as ArrayBuffer);
        mesh.primitive[0] = { type: PRIMITIVE_TRIANGLES, base: 0, baseVertex: 0, count: index.length, indexed: true };
        const all = parts[0].box.clone();
        for (const p of parts) all.add(p.box);
        mesh.aabb = all;
        // A cut-out keeps its material (picture, cut, sway, fade); a solid's shadow needs only the side it shows.
        const material = kind.cut || kind.band ? first.clone() : new StandardMaterial();
        material.name = 'aw-far-shadows';
        material.cull = first.cull;
        material.frontFace = first.frontFace;
        if (kind.sways) material.setDefine('AW_JOINED', true);
        material.update();
        const mi = new MeshInstance(mesh, material, new GraphNode('aw-far-shadows')), joined: Joined = { mi, parts, views: [] };
        mi.castShadows = true;
        if (kind.band) {
            mi.setParameter('aw_fade', [1, 1, 1, 0]);
            mi.setParameter('aw_band', kind.band);
        }
        mi.isVisibleFunc = (camera: Camera) => this.draw(joined, camera);
        for (const p of parts) {
            this.known.add(p.mi);
            if (p.nth >= 0) this.copied.set(p.mi, [...this.copied.get(p.mi) ?? [], p].sort((a, b) => a.nth - b.nth));
        }
        this.joined.push(joined);
        this.layer.addShadowCasters([mi]);
    }

    /** Each frame, when everything has moved: which pieces the joined meshes stand for, and which draw for themselves. */
    private look() {
        const n = this.light.numCascades, casters = this.layer.shadowCastersSet;
        this.from = n > 2 ? 2 : 1;
        const near = (1 << this.from) - 1;
        for (const { mi: whole, parts } of this.joined) {
            const use = n > 1 && whole.visible;
            whole.shadowCascadeMask = (1 << n) - 1 & ~near;
            for (const p of parts) {
                const { mi, fade } = p;
                let on = use && mi.visible && casters.has(mi) && mi.castShadows && mi.cull && !mi.instancingData === p.nth < 0 && mi.mesh === p.mesh && mi.material === p.material && (!fade || (fade[0] === 1 && fade[1] === 1));
                if (on && (mi.node as unknown as { _aabbVer: number })._aabbVer !== p.version) on = stands(p);
                p.on = on;
                const mask = on ? p.mask & near : p.mask;
                if (mi.shadowCascadeMask !== mask) mi.shadowCascadeMask = mask;
            }
        }
        // A list of copies names the ones shown now, in the order they have here: one walk along both tells which. The
        // joined meshes draw them only when they have every one of them, and then as the engine would: if the box about
        // the whole list is in view.
        for (const [mi, parts] of this.copied) {
            const { aabb, instancingData: data } = mi, store = data?.vertexBuffer?.lock() as ArrayBuffer | undefined, { mask } = parts[0];
            let list = store && this.lists.get(store), next = 0;
            if (store && !list) this.lists.set(store, list = new Float32Array(store));
            for (const p of parts) {
                p.on = p.on && next < data!.count && same(p.at, 0, list!, next * 16);
                p.box = aabb;
                if (p.on) next++;
            }
            const all = next > 0 && next === data!.count;
            if (!all) for (const p of parts) p.on = false;
            mi.shadowCascadeMask = all ? mask & near : mask;
        }
    }

    /** Which of the sun's cascades a shadow camera draws, or -1 for any other light's. */
    private face(camera: Camera): number {
        let face = this.faces.get(camera);
        if (face === undefined) {
            const all = this.light._renderData as { shadowCamera: Camera; face: number }[];
            face = all.find((d) => d.shadowCamera === camera)?.face ?? -1;
            this.faces.set(camera, face);
            // New cameras come with a new graphics device: let the old ones' lists go.
            for (const { mi, views } of this.joined) {
                for (let i = views.length; i--;) {
                    const old = views[i].camera;
                    if (all.some((d) => d.shadowCamera === old)) continue;
                    mi.setMultiDraw({ camera: old } as unknown as CameraComponent, 0);
                    views.splice(i, 1);
                }
            }
        }
        return face;
    }

    /** The engine asks whether the joined mesh is in a shadow camera's view: answer for each piece in it. */
    private draw({ mi, parts, views }: Joined, camera: Camera): boolean {
        if (this.face(camera) < this.from) return false;
        let view = views.find((v) => v.camera === camera);
        if (!view) {
            const most = (parts.length >> 1) + 1;
            view = { camera, commands: mi.setMultiDraw({ camera } as unknown as CameraComponent, most)!, runs: new Uint32Array(most * 2), count: -1 };
            views.push(view);
        }
        const { runs, commands } = view, { frustum } = camera, { box } = this;
        let count = 0, start = 0, end = -1, changed = false, hole = false;
        const run = () => {
            const i = count++ * 2, length = end - start;
            if (runs[i] === start && runs[i + 1] === length) return;
            runs[i] = start;
            runs[i + 1] = length;
            commands.add(count - 1, length, 1, start, 0, 0);
            changed = true;
        };
        for (const p of parts) {
            if (!p.on) {
                hole = true;
                continue;
            }
            if (!frustum.containsAabb(p.box)) continue;
            if (end < 0) {
                box.copy(p.box);
                start = p.first;
            } else {
                box.add(p.box);
                if (hole || p.first - end > BRIDGE) {
                    run();
                    start = p.first;
                }
            }
            hole = false;
            end = p.first + p.count;
        }
        if (end >= 0) {
            run();
            mi.setCustomAabb(box);
        }
        if (changed || count !== view.count) {
            view.count = count;
            commands.update(count);
        }
        return count > 0;
    }
}

/** Whether two places are the same, number for number. */
function same(a: Float32Array, i: number, b: Float32Array, j: number): boolean {
    for (let n = 0; n < 16; n++) if (a[i + n] !== b[j + n]) return false;
    return true;
}

/** Whether a piece still stands where it was joined (its parent may have been hung elsewhere without moving it). */
function stands(p: Part): boolean {
    if (!same(p.mi.node.getWorldTransform().data, 0, p.place, 0)) return false;
    p.version = (p.mi.node as unknown as { _aabbVer: number })._aabbVer;
    return true;
}

const towns = new WeakMap<Entity, FarShadows>();

/** The joined meshes of the town under `root`. They only cast shadows, so no render component lists them. */
export const joinedUnder = (root: Entity): MeshInstance[] => towns.get(root)?.meshes() ?? [];

/** Joins the far shadows of everything that stands still under `root` and isn't joined yet. Call it again when more
 *  has been put there; it all goes with the root. `rest` gives the page its turn between slices of the work. */
export async function joinFarShadows(app: AppBase, sun: Entity, root: Entity, moving: RegExp, rest: () => Promise<unknown>): Promise<void> {
    let town = towns.get(root);
    if (!town) {
        const made = town = new FarShadows(app, sun);
        towns.set(root, made);
        root.once('destroy', () => made.destroy());
    }
    await town.join(root, moving, rest);
}
