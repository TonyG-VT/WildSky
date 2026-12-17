// The sky's drawn parts in PlayCanvas: the dome, the cloud sea, the far islands with their cloud wisps, and the
// threads of light with their beads. Each takes one frame of the sky's rules (src/core/sky, SkyFrame) and draws
// what it says; none of them decides anything.
import {
    BLEND_NONE, BLEND_NORMAL, BLEND_PREMULTIPLIED, CULLFACE_NONE, Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, SEMANTIC_NORMAL,
    SEMANTIC_POSITION, SEMANTIC_TEXCOORD0, SEMANTIC_TEXCOORD1, ShaderMaterial, SphereGeometry, StandardMaterial, type ContainerResource,
    type GraphicsDevice, type Material, type RenderComponent
} from 'playcanvas';
import type { SkyFrame } from '../../core/sky/model.ts';
import type { AirLight } from './look.ts';
import { BUILT_FAR_ISLANDS } from '../../core/sky/layout.ts';
import type { FarIsland } from '../../core/sky/islands.ts';
import { islandMesh, wispOpacity, wispsFor, type Wisp } from '../../core/sky/islands.ts';
import { fallUniforms, seaCentre, tilePlaces } from '../../core/sky/cloud-sea.ts';
import { THREAD_GLOW, type ThreadGlow } from '../../core/sky/palette.ts';
import { BEADS, beadsOn, pointAlong, polylineLength, THREAD_SHAPE, threadPoints, type ThreadShape, type ThreadSpec } from '../../core/sky/threads.ts';
import { cards, cloudSea, dome, GLOW_LINE, TREE_TETHER, type ShaderPair } from './shaders.ts';

/** One frame of the sky with its light and air (src/world/sky/look.ts) in place of the sky model's placeholder. */
export type AirFrame = SkyFrame & { readonly light: AirLight };

/** How big the dome's own cosine edges of the sun's disc are (about a 1.6 degree disc, softened). */
const SUN_DISC_INNER = Math.cos((0.75 * Math.PI) / 180);
const SUN_DISC_OUTER = Math.cos((1.05 * Math.PI) / 180);

export function shaderMaterial(name: string, pair: ShaderPair, attributes: Record<string, string>): ShaderMaterial {
    const m = new ShaderMaterial({ uniqueName: name, attributes, ...pair });
    m.name = name;
    return m;
}

/** A linear colour to the display's (to the power 1/2.2), for colours a shader adds after tone mapping. */
const display = (c: readonly number[]): number[] => c.map((v) => Math.pow(Math.max(0, v), 1 / 2.2));

/** An entity drawing one mesh in one material on the sky's layer, casting no shadow. */
function meshEntity(name: string, mesh: Mesh, material: Material, layer: number, parent: Entity): { entity: Entity; mi: MeshInstance } {
    const e = new Entity(name);
    e.addComponent('render', { layers: [layer], castShadows: false, receiveShadows: false });
    const mi = new MeshInstance(mesh, material, e);
    e.render!.meshInstances = [mi];
    parent.addChild(e);
    return { entity: e, mi };
}

// ------------------------------------------------------------------------------------------ the dome

export class Dome {
    readonly entity: Entity;
    readonly material: ShaderMaterial;
    private readonly mi: MeshInstance;

    constructor(device: GraphicsDevice, layer: number, parent: Entity, cloudOctaves = 5) {
        this.material = shaderMaterial(`aw-sky-dome-${cloudOctaves}`, dome(cloudOctaves), { vertex_position: SEMANTIC_POSITION });
        this.material.depthWrite = false;
        this.material.cull = CULLFACE_NONE;
        this.material.blendType = BLEND_NONE;
        this.material.update();
        const mesh = Mesh.fromGeometry(device, new SphereGeometry({ radius: 1, latitudeBands: 32, longitudeBands: 64 }));
        const made = meshEntity('aw-sky-dome', mesh, this.material, layer, parent);
        this.entity = made.entity;
        this.mi = made.mi;
        this.mi.cull = false;
        // drawn last of the sky's solid things, after everything else solid: it fills only what nothing covers
        this.mi.drawOrder = 1000;
    }

    /** The sky clouds' drift with the wind (x, z metres a second). */
    cloudWind: readonly [number, number] = [-2.4, -1.8];

    update(f: AirFrame): void {
        const d = f.light;
        const m = this.material;
        // the sky's gradient, glow and halo are the air's own uniforms (air.ts), set on the scope each frame
        m.setParameter('aw_sunDisc', [...d.sunDisc]);
        m.setParameter('aw_sunShape', [d.sunGlowPower, SUN_DISC_INNER, SUN_DISC_OUTER, 0]);
        m.setParameter('aw_cloudSky', [...d.skyCloudLit, d.skyCloudCover]);
        m.setParameter('aw_cloudSkyShade', [...d.skyCloudShade, d.skyCloudHeight]);
        const s = f.timeSec % 100000;
        m.setParameter('aw_cloudSkyFlow', [this.cloudWind[0] * s, this.cloudWind[1] * s, s, 0]);
    }
}

// ------------------------------------------------------------------------------------- the cloud sea

/** A flat disc of radius 1 with rings closer together near its middle, for the sea to follow the camera with. */
function discMesh(device: GraphicsDevice, segments = 96): Mesh {
    const radii = [0, 0.004, 0.01, 0.02, 0.04, 0.07, 0.11, 0.17, 0.26, 0.38, 0.55, 0.75, 1];
    const pos: number[] = [];
    const idx: number[] = [];
    pos.push(0, 0, 0);
    for (let r = 1; r < radii.length; r++) {
        for (let s = 0; s < segments; s++) {
            const a = (s / segments) * Math.PI * 2;
            pos.push(Math.cos(a) * radii[r]!, 0, Math.sin(a) * radii[r]!);
        }
    }
    for (let s = 0; s < segments; s++) idx.push(0, 1 + ((s + 1) % segments), 1 + s);
    for (let r = 1; r < radii.length - 1; r++) {
        const a = 1 + (r - 1) * segments;
        const b = 1 + r * segments;
        for (let s = 0; s < segments; s++) {
            const s2 = (s + 1) % segments;
            idx.push(a + s, a + s2, b + s);
            idx.push(b + s, a + s2, b + s2);
        }
    }
    const mesh = new Mesh(device);
    mesh.setPositions(new Float32Array(pos));
    mesh.setIndices(new Uint32Array(idx));
    mesh.update(PRIMITIVE_TRIANGLES);
    return mesh;
}

export interface SeaLook {
    /** Size of a cloud billow, metres; how high the billows stand (metres, for their light and shade); the sea's reach. */
    readonly feature: number;
    readonly relief: number;
    readonly radius: number;
    /** How far out the thin upper layers reach before they fade, metres. */
    readonly shellReach: number;
    /** Heights of the upper layers above the base, metres, and how tall a cloud must be to show in each. */
    readonly shells: ReadonlyArray<{ readonly up: number; readonly threshold: number }>;
    readonly octaves: number;
    /** The mesh steps after the camera this far at a time. */
    readonly step: number;
}

export const SEA_LOOK: Record<'high' | 'low', SeaLook> = {
    // high: three sizes of puff and two thin layers above the base for the taller tops; low (the 2020 iPad): two sizes,
    // no layers
    high: { feature: 340, relief: 150, radius: 9000, shellReach: 2200, shells: [{ up: 6, threshold: 0.62 }, { up: 12, threshold: 0.8 }], octaves: 6, step: 32 },
    low: { feature: 340, relief: 150, radius: 9000, shellReach: 2200, shells: [], octaves: 3, step: 32 }
};

export class CloudSea {
    readonly materials: ShaderMaterial[] = [];
    private readonly layers: Array<{ entity: Entity; material: ShaderMaterial; up: number; base: boolean }> = [];
    private readonly look: SeaLook;
    private tiles: { root: Entity; clones: Entity[]; tile: number; across: number; keepFar: boolean } | null = null;

    constructor(device: GraphicsDevice, look: SeaLook, layer: number, parent: Entity) {
        this.look = look;
        const mesh = discMesh(device);
        const pair = cloudSea(look.octaves);
        const all = [{ up: 0, threshold: 0, base: true }, ...look.shells.map((s) => ({ ...s, base: false }))];
        all.forEach((s, i) => {
            const m = shaderMaterial(`aw-sky-sea-${look.octaves}`, pair, { vertex_position: SEMANTIC_POSITION });
            m.cull = CULLFACE_NONE;
            if (s.base) {
                m.blendType = BLEND_NONE;
                m.depthWrite = true;
            } else {
                m.blendType = BLEND_NORMAL;
                m.depthWrite = false;
            }
            m.setParameter('aw_shell', [s.base ? 0 : 1, all.length > 1 ? i / (all.length - 1) : 0, s.threshold, 0]);
            m.update();
            const made = meshEntity(`aw-sky-sea-${i}`, mesh, m, layer, parent);
            made.mi.cull = false;
            // the base with the sky's solid things, early; each layer above it in order, before anything else see-through
            made.mi.drawOrder = s.base ? 10 : i;
            made.entity.setLocalScale(look.radius, 1, look.radius);
            this.layers.push({ entity: made.entity, material: m, up: s.up, base: s.base });
            this.materials.push(m);
        });
    }

    /**
     * The drop-in for a lesson's cloud sea (learn-lp1-part2): a model that repeats at its edges, `tile` metres
     * across, laid as `across` by `across` tiles round the camera on the clouds' level, moved by their drift. The
     * code's own sea stays further out, a little lower, when `keepFar` (its upper layers go), or goes entirely.
     */
    useTile(template: Entity, tile: number, across: number, keepFar: boolean, layer: number, parent: Entity): void {
        this.tiles?.root.destroy();
        const root = new Entity('aw-sky-sea-tiles');
        const clones: Entity[] = [];
        for (let i = 0; i < across * across; i++) {
            const c = template.clone() as Entity;
            for (const r of c.findComponents('render') as RenderComponent[]) {
                r.layers = [layer];
                for (const mi of r.meshInstances) mi.cull = false;
            }
            root.addChild(c);
            clones.push(c);
        }
        parent.addChild(root);
        this.tiles = { root, clones, tile, across, keepFar };
        for (const l of this.layers) l.entity.enabled = l.base && keepFar;
    }

    update(f: AirFrame, cameraX: number, cameraZ: number): void {
        const d = f.light;
        if (this.tiles) {
            const t = this.tiles;
            tilePlaces(cameraX, cameraZ, f.cloudOffset, t.tile, t.across).forEach(([x, z], i) => t.clones[i]!.setLocalPosition(x, f.cloudSea.level, z));
        }
        const [cx, cz] = seaCentre(cameraX, cameraZ, this.look.step);
        const falls = fallUniforms(f.cloudSea);
        const sunLight = [d.sunColour[0] * d.sunIntensity, d.sunColour[1] * d.sunIntensity, d.sunColour[2] * d.sunIntensity];
        for (const l of this.layers) {
            l.entity.setLocalPosition(cx, f.cloudSea.level + l.up - (this.tiles ? 3 : 0), cz);
            const m = l.material;
            m.setParameter('aw_sunLight', sunLight);
            m.setParameter('aw_cloudLit', [...d.cloudLit]);
            m.setParameter('aw_cloudShade', [...d.cloudShade]);
            m.setParameter('aw_cloudDeep', [...d.cloudDeep]);
            m.setParameter('aw_cloudRim', [...d.cloudRim]);
            m.setParameter('aw_air', [d.haze[0], d.haze[1], d.haze[2], d.hazeDensity]);
            m.setParameter('aw_flow', [f.cloudOffset[0], f.cloudOffset[1], f.timeSec % 100000, 0]);
            m.setParameter('aw_seaShape', [this.look.feature, this.look.relief, this.look.radius, this.look.shellReach]);
            m.setParameter('aw_fall0', [falls[0]!, falls[1]!, falls[2]!, falls[3]!]);
            m.setParameter('aw_fall1', [falls[4]!, falls[5]!, falls[6]!, falls[7]!]);
        }
    }
}

// -------------------------------------------------------------------------- cards (beads and wisps)

/** A mesh of camera-facing cards (4 corners each), its attributes rewritten when the cards move. */
class CardMesh {
    readonly mesh: Mesh;
    readonly count: number;
    private readonly pos: Float32Array;
    private readonly nrm: Float32Array;
    private readonly uv0: Float32Array;
    private readonly uv1: Float32Array;

    constructor(device: GraphicsDevice, count: number) {
        this.count = count;
        const v = Math.max(1, count) * 4;
        this.pos = new Float32Array(v * 3);
        this.nrm = new Float32Array(v * 3);
        this.uv0 = new Float32Array(v * 2);
        this.uv1 = new Float32Array(v * 2);
        const idx = new Uint32Array(Math.max(1, count) * 6);
        const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
        for (let c = 0; c < Math.max(1, count); c++) {
            for (let k = 0; k < 4; k++) {
                this.uv0[(c * 4 + k) * 2] = corners[k * 2]!;
                this.uv0[(c * 4 + k) * 2 + 1] = corners[k * 2 + 1]!;
            }
            idx.set([c * 4, c * 4 + 1, c * 4 + 2, c * 4, c * 4 + 2, c * 4 + 3], c * 6);
        }
        this.mesh = new Mesh(device);
        this.mesh.setPositions(this.pos);
        this.mesh.setNormals(this.nrm);
        this.mesh.setUvs(0, this.uv0);
        this.mesh.setUvs(1, this.uv1);
        this.mesh.setIndices(idx);
        this.mesh.update(PRIMITIVE_TRIANGLES);
    }

    /** Card `i`: its middle, its size in metres, how much it shows, pattern and optional projected bead spacing in metres. */
    set(i: number, x: number, y: number, z: number, size: number, show: number, seed: number, spacing = 0): void {
        for (let k = 0; k < 4; k++) {
            const v = i * 4 + k;
            this.pos[v * 3] = x; this.pos[v * 3 + 1] = y; this.pos[v * 3 + 2] = z;
            this.nrm[v * 3] = seed; this.nrm[v * 3 + 1] = spacing; this.nrm[v * 3 + 2] = 1;
            this.uv1[v * 2] = size; this.uv1[v * 2 + 1] = show;
        }
    }

    upload(): void {
        this.mesh.setPositions(this.pos);
        this.mesh.setNormals(this.nrm);
        this.mesh.setUvs(0, this.uv0);
        this.mesh.setUvs(1, this.uv1);
        this.mesh.update(PRIMITIVE_TRIANGLES, false);
    }
}

const CARD_ATTRIBUTES = { vertex_position: SEMANTIC_POSITION, vertex_normal: SEMANTIC_NORMAL, vertex_texCoord0: SEMANTIC_TEXCOORD0, vertex_texCoord1: SEMANTIC_TEXCOORD1 };

// ------------------------------------------------------------------------------------ the far islands

export interface IslandsLook {
    /** Wisps per island on this tier. */
    readonly wisps: number;
}

export class FarIslands {
    readonly materials: Material[] = [];
    readonly root: Entity;
    readonly grey: StandardMaterial;
    private readonly layer: number;
    private lastVeil = -1;
    private readonly wispMaterial: ShaderMaterial;
    private readonly wisps: Wisp[] = [];
    private readonly wispMesh: CardMesh;
    private readonly slots = new Map<string, Entity>();
    private built: Entity | null = null;
    private builtOwn: Array<{ mi: MeshInstance; material: Material }> = [];
    private surface: 'grey' | 'own' = 'own';

    constructor(device: GraphicsDevice, islands: readonly FarIsland[], look: IslandsLook, keep: ReadonlyArray<{ x: number; z: number; radius: number }>, layer: number, parent: Entity) {
        this.root = new Entity('aw-sky-far-islands');
        parent.addChild(this.root);
        this.grey = new StandardMaterial();
        this.grey.name = 'aw-sky-island-grey';
        this.grey.gloss = 0;
        this.grey.update();
        this.materials.push(this.grey);
        this.layer = layer;
        for (const isle of islands) {
            if (isle.source.kind !== 'standin') continue;
            const data = islandMesh(isle);
            const mesh = new Mesh(device);
            mesh.setPositions(data.positions);
            mesh.setNormals(data.normals);
            mesh.setIndices(data.indices);
            mesh.update(PRIMITIVE_TRIANGLES);
            const made = meshEntity(isle.id, mesh, this.grey, layer, this.root);
            made.entity.setLocalPosition(isle.at[0], isle.at[1], isle.at[2]);
            made.mi.cull = false;
            this.slots.set(isle.id, made.entity);
        }
        for (const isle of islands) {
            // The built waterfalls narrow to fine strands in open air. Keep the cliffs clear.
            if (isle.source.kind !== 'built') this.wisps.push(...wispsFor(isle, look.wisps, keep));
        }
        this.wispMaterial = shaderMaterial('aw-sky-wisps', cards('cloud'), CARD_ATTRIBUTES);
        this.wispMaterial.blendType = BLEND_PREMULTIPLIED;
        this.wispMaterial.depthWrite = false;
        this.wispMaterial.cull = CULLFACE_NONE;
        this.wispMaterial.update();
        this.materials.push(this.wispMaterial);
        this.wispMesh = new CardMesh(device, this.wisps.length);
        this.wisps.forEach((w, i) => this.wispMesh.set(i, w.at[0], w.at[1], w.at[2], w.size, 0, w.seed));
        this.wispMesh.upload();
        const made = meshEntity('aw-sky-wisps', this.wispMesh.mesh, this.wispMaterial, layer, this.root);
        made.mi.cull = false;
        made.mi.drawOrder = 20;
    }

    /** Place each island once at the same anchor used by its threads. */
    addBuilt(container: ContainerResource, tier: 'high' | 'low'): void {
        const e = container.instantiateRenderEntity();
        for (const { id, at, yaw, scale } of BUILT_FAR_ISLANDS) {
            const node = e.findByName(id) as Entity;
            node.setLocalPosition(...at);
            node.setLocalEulerAngles(0, yaw, 0);
            node.setLocalScale(scale, scale, scale);
            for (const child of node.children) child.enabled = child.name.startsWith(tier === 'low' ? 'Low' : 'High');
        }
        e.name = 'aw-sky-built-far-islands';
        for (const r of e.findComponents('render') as RenderComponent[]) {
            r.layers = [this.layer];
            r.castShadows = false;
            for (const mi of r.meshInstances) {
                // Each rigid piece has a real world bound, including the crown and sails.
                mi.cull = true;
                const own = mi.material;
                if (!own) continue;
                this.builtOwn.push({ mi, material: own });
                if (this.materials.includes(own)) continue;
                // Match Haven's sunlit stone on the much smaller faces at this distance.
                if (own instanceof StandardMaterial && own.name === 'Haven | bedded sandstone') {
                    own.diffuse.set(1.53, 1.53, 1.26);
                    own.update();
                } else if (own instanceof StandardMaterial && own.name === 'Haven | root bark') {
                    // Carry the warm ridges of the kit bark through the aerial haze.
                    own.diffuse.set(1.30, 1.24, 1.09);
                    own.update();
                }
                this.materials.push(own);
            }
        }
        this.root.addChild(e);
        this.built = e;
        this.setSurface(this.surface);
    }

    /** The far islands' surfaces: plain grey until their look is approved, or the models' own. */
    setSurface(kind: 'grey' | 'own'): void {
        this.surface = kind;
        for (const b of this.builtOwn) b.mi.material = kind === 'grey' ? this.grey : b.material;
    }

    /** Drops a model into a stand-in island's place (a lesson's island): the stand-in goes, the model stands there. */
    useModel(id: string, model: Entity): void {
        const slot = this.slots.get(id);
        if (!slot) throw new Error(`far islands: no stand-in island called "${id}"`);
        const at = slot.getLocalPosition().clone();
        slot.enabled = false;
        model.setLocalPosition(at);
        for (const r of model.findComponents('render') as RenderComponent[]) {
            r.layers = [this.layer];
            for (const mi of r.meshInstances) mi.cull = false;
        }
        this.root.addChild(model);
    }

    builtLoaded(): boolean {
        return this.built !== null;
    }

    update(f: SkyFrame): void {
        const d = f.light;
        this.grey.diffuse.set(Math.pow(d.islandGrey[0], 1 / 2.2), Math.pow(d.islandGrey[1], 1 / 2.2), Math.pow(d.islandGrey[2], 1 / 2.2));
        this.grey.update();
        const m = this.wispMaterial;
        m.setParameter('aw_colour', [...d.wisp]);
        m.setParameter('aw_shade', [...d.cloudShade]);
        m.setParameter('aw_air', [d.haze[0], d.haze[1], d.haze[2], d.hazeDensity]);
        m.setParameter('aw_card', [0, f.timeSec % 10000, 1, 1]);
        if (Math.abs(f.veil - this.lastVeil) > 1e-4) {
            this.lastVeil = f.veil;
            this.wisps.forEach((w, i) => this.wispMesh.set(i, w.at[0], w.at[1], w.at[2], w.size, wispOpacity(w, f.veil), w.seed));
            this.wispMesh.upload();
        }
    }
}

// --------------------------------------------------------------------------------------- the threads

/** Points drawn along every thread: enough that a loop is round and a long sag smooth, the same for every thread. */
export const THREAD_POINTS = 220;

export class Threads {
    readonly materials: ShaderMaterial[] = [];
    /** How threads hang and sway (the drop-in for a lesson's thread shape: learn-urban-part10's sag). */
    shape: ThreadShape = THREAD_SHAPE;
    /** Colour and dimensions shared by both rendering paths. */
    look: ThreadGlow = THREAD_GLOW;
    readonly tether: ShaderMaterial;
    private readonly line: ShaderMaterial;
    private readonly beadMaterial: ShaderMaterial;
    private readonly mesh: Mesh;
    private readonly pos: Float32Array;
    private readonly nrm: Float32Array;
    private readonly uv: Float32Array;
    private readonly flow: Float32Array;
    private readonly lengths = { total: 0, segments: new Float64Array(THREAD_POINTS) };
    private readonly scratch = new Float32Array(THREAD_POINTS * 3);
    private readonly beads: CardMesh;
    private readonly beadCounts: number[];
    private readonly ids: string[];

    constructor(device: GraphicsDevice, specs: readonly ThreadSpec[], layer: number, parent: Entity, low = false) {
        this.ids = specs.map((s) => s.id);
        const n = specs.length * THREAD_POINTS;
        this.pos = new Float32Array(n * 2 * 3);
        this.nrm = new Float32Array(n * 2 * 3);
        this.uv = new Float32Array(n * 2 * 2);
        this.flow = new Float32Array(n * 2 * 4);
        const idx: number[] = [];
        for (let t = 0; t < specs.length; t++) {
            for (let i = 0; i < THREAD_POINTS - 1; i++) {
                const a = (t * THREAD_POINTS + i) * 2;
                idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
            }
        }
        this.mesh = new Mesh(device);
        this.mesh.setPositions(this.pos);
        this.mesh.setNormals(this.nrm);
        this.mesh.setUvs(0, this.uv);
        this.mesh.setUvs(1, this.flow, 4);
        this.mesh.setIndices(new Uint32Array(idx));
        this.mesh.update(PRIMITIVE_TRIANGLES);
        this.line = shaderMaterial('aw-sky-threads', GLOW_LINE, CARD_ATTRIBUTES);
        this.line.blendType = BLEND_PREMULTIPLIED;
        // The two output curves spread bright light differently, especially over dawn clouds.
        this.line.setParameter('aw_low', low ? 1 : 0);
        this.line.depthWrite = false;
        this.line.cull = CULLFACE_NONE;
        this.line.update();
        const made = meshEntity('aw-sky-threads', this.mesh, this.line, layer, parent);
        made.mi.cull = false;
        made.mi.drawOrder = 30;
        this.beadCounts = specs.map((s) => beadsOn(s, 0).length);
        this.beads = new CardMesh(device, this.beadCounts.reduce((a, b) => a + b, 0));
        this.beadMaterial = shaderMaterial('aw-sky-beads', cards('glow'), CARD_ATTRIBUTES);
        this.beadMaterial.blendType = BLEND_PREMULTIPLIED;
        this.beadMaterial.depthWrite = false;
        this.beadMaterial.cull = CULLFACE_NONE;
        this.beadMaterial.update();
        const beadMade = meshEntity('aw-sky-beads', this.beads.mesh, this.beadMaterial, layer, parent);
        beadMade.mi.cull = false;
        beadMade.mi.drawOrder = 40;
        this.tether = shaderMaterial('aw-sky-tether', TREE_TETHER, { vertex_position: SEMANTIC_POSITION, vertex_normal: SEMANTIC_NORMAL });
        this.tether.setParameter('aw_fringe', 0);
        this.tether.blendType = BLEND_PREMULTIPLIED;
        this.tether.depthWrite = false;
        this.tether.update();
        this.materials.push(this.line, this.beadMaterial, this.tether);
    }

    update(f: SkyFrame, eye?: { x: number; y: number; z: number }): void {
        const d = f.light;
        const air = [d.haze[0], d.haze[1], d.haze[2], d.hazeDensity];
        const look = this.look;
        const breath = (f.timeSec / 3.6) % 1;
        const wavePhase = (f.timeSec / 2.2) % 1;
        // Thinner dawn air transmits more light. Fade the compensation out as we dock.
        const dawn = 1 - Math.min(1, Math.max(0, d.t));
        this.line.setParameter('aw_dawn', dawn);
        this.beadMaterial.setParameter('aw_dawn', dawn);
        for (const m of [this.line, this.tether]) {
            m.setParameter('aw_core', [...look.tautCore]);
            m.setParameter('aw_halo', [...look.tautHalo]);
        }
        this.tether.setParameter('aw_colour', [...look.bead]);
        this.tether.setParameter('aw_breath', breath);
        this.line.setParameter('aw_dark', display(look.slackCore));
        // The nominal gap in metres lets the shader estimate projected crowding before widening a glow.
        this.line.setParameter('aw_line', [look.corePx, look.haloPx, look.coreMetres, BEADS.spacing]);
        this.beadMaterial.setParameter('aw_colour', [...look.bead]);
        this.beadMaterial.setParameter('aw_shade', [0, 0, 0]);
        this.beadMaterial.setParameter('aw_air', air);
        this.beadMaterial.setParameter('aw_card', [look.beadPx, breath, 54, 0]);
        const out: [number, number, number] = [0, 0, 0];
        let bead = 0;
        f.threads.forEach(({ spec, light }, t) => {
            if (spec.id !== this.ids[t]) throw new Error(`threads: the drawing's thread ${t} is ${this.ids[t]}, the frame's is ${spec.id}`);
            const p = threadPoints(spec, f.timeSec, THREAD_POINTS, this.scratch, this.shape);
            // The mill draws its own finite delivery. Without a sky camera, keep the pulse
            // on its line but never cast a wake from the hidden repeating bead mesh.
            const beads = eye ? beadsOn(spec, f.timeSec) : [];
            // Measure the actual swaying line once for all beads and their wakes. A continuous phase
            // interpolates through the joints. Wrap it only after interpolation, in the fragment.
            const total = Math.max(1e-6, polylineLength(p, THREAD_POINTS, this.lengths));
            const first = (beads[0]?.u ?? 0) * beads.length;
            let distance = 0;
            for (let i = 0; i < THREAD_POINTS; i++) {
                distance += this.lengths.segments[i]!;
                const fraction = distance / total;
                const turns = fraction * this.beadCounts[t]!;
                const toTie = Math.min(fraction, 1 - fraction);
                const wake = turns - first;
                const waves = Math.min(5.2, Math.max(2.2, this.beadCounts[t]! * 0.30));
                const pulse = fraction * waves + t * 0.37 - wavePhase;
                // Repeating the phase must not cast light past a tie when an orb wraps to the other end.
                const offset = Math.round(wake);
                const center = first + offset;
                const strength = center >= 0 && center < beads.length
                    ? beads[(offset + beads.length) % beads.length]!.light : 0;
                const i0 = Math.max(0, i - 1);
                const i1 = Math.min(THREAD_POINTS - 1, i + 1);
                const tx = p[i1 * 3]! - p[i0 * 3]!;
                const ty = p[i1 * 3 + 1]! - p[i0 * 3 + 1]!;
                const tz = p[i1 * 3 + 2]! - p[i0 * 3 + 2]!;
                for (let s = 0; s < 2; s++) {
                    const v = (t * THREAD_POINTS + i) * 2 + s;
                    this.pos[v * 3] = p[i * 3]!; this.pos[v * 3 + 1] = p[i * 3 + 1]!; this.pos[v * 3 + 2] = p[i * 3 + 2]!;
                    this.nrm[v * 3] = tx; this.nrm[v * 3 + 1] = ty; this.nrm[v * 3 + 2] = tz;
                    this.uv[v * 2] = s === 0 ? -1 : 1;
                    this.uv[v * 2 + 1] = light;
                    this.flow[v * 4] = wake;
                    this.flow[v * 4 + 1] = pulse;
                    this.flow[v * 4 + 2] = strength;
                    this.flow[v * 4 + 3] = toTie;
                }
            }
            if (!eye) return;
            for (let b = 0; b < this.beadCounts[t]!; b++) {
                const one = beads[b];
                if (one && one.light > 0) {
                    pointAlong(p, THREAD_POINTS, one.u, out, this.lengths);
                    // Seen end-on, nearby beads overlap. Limit only the added glow to their apparent separation.
                    // Use the local tangent on the lit span and project one spacing across the sight line.
                    const at = one.u * (THREAD_POINTS - 1);
                    const j = Math.min(THREAD_POINTS - 2, Math.floor(at));
                    const f0 = at - j;
                    const a = Math.max(0, j - 1) * 3, b = j * 3;
                    const c = b + 3, e = Math.min(THREAD_POINTS - 1, j + 2) * 3;
                    const dx = (p[c]! - p[a]!) * (1 - f0) + (p[e]! - p[b]!) * f0;
                    const dy = (p[c + 1]! - p[a + 1]!) * (1 - f0) + (p[e + 1]! - p[b + 1]!) * f0;
                    const dz = (p[c + 2]! - p[a + 2]!) * (1 - f0) + (p[e + 2]! - p[b + 2]!) * f0;
                    const x = out[0] - eye.x, y = out[1] - eye.y, z = out[2] - eye.z;
                    const dot = dx * x + dy * y + dz * z;
                    const norm = (dx * dx + dy * dy + dz * dz) * (x * x + y * y + z * z);
                    const spacing = total / beads.length * Math.sqrt(Math.max(0, 1 - dot * dot / Math.max(1e-12, norm)));
                    this.beads.set(bead, out[0], out[1], out[2], 0.6, one.light, one.u * 5 + t * 0.37, spacing);
                } else {
                    this.beads.set(bead, p[0]!, p[1]!, p[2]!, 0.6, 0, 0);
                }
                bead++;
            }
        });
        this.mesh.setPositions(this.pos);
        this.mesh.setNormals(this.nrm);
        this.mesh.setUvs(0, this.uv);
        this.mesh.setUvs(1, this.flow, 4);
        this.mesh.update(PRIMITIVE_TRIANGLES, false);
        if (eye) this.beads.upload();
    }
}
