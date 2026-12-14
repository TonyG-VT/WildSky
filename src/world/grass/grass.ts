// The grass in the engine: blade meshes, the tiles of instanced blades, the trail map and the wind and ripple
// uniforms, on PlayCanvas's own lit material (grass/shader.ts). docs/grass.md says how it works and why.
//
// Use:
//   const grass = new Grass(app, { tier: 'high' });
//   grass.plant(groundEntity);                      // any ground whose mesh carries the amount in COLOR_0
//   each frame: grass.update(cameraPosition, gameSeconds);
//   const child = grass.pusher({ radius: 0.45 });   then each frame child.move(x, z)
//   grass.ripple({ from: child, to: goal });        // when the child asks the way
//   grass.wind.jolt({ at: gameSeconds, x, z });     // the windmill's gust
import {
    ADDRESS_CLAMP_TO_EDGE, ADDRESS_REPEAT, BoundingBox, Color, CULLFACE_NONE, Entity, FILTER_LINEAR, Mesh, MeshInstance,
    PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR13, StandardMaterial, Texture,
    TYPE_FLOAT32, TYPE_UINT8, Vec3, VertexBuffer, VertexFormat,
    type AppBase, type GraphicsDevice, type RenderComponent
} from 'playcanvas';
import type { TierId } from '../../core/params.ts';
import { finish } from '../../core/slices.ts';
import { GUST_SPEED, STREAK_ACROSS, STREAK_ALONG, STREAK_HIGH, STREAK_LOW, Wind, type WindCurveFile } from '../wind.ts';
import havenWind from '../haven-wind.json';
import { BLADE_BYTES, plantGround, seedOf, type GroundData, type KeepOut, type PlantResult, type Shapes } from './plant.ts';
import { planRipple, rippleAt, RIPPLE_POINTS, type Ripple, type RippleOptions, type XZ } from './ripple.ts';
import { applyGrassChunks } from './shader.ts';
import { GRASS_TIERS, keepAt, type GrassTier } from './tiers.ts';
import { TrailMap } from './trails.ts';

/** The grass's colours, linear, from the long-grass pictures the user passed (engine-tests/grass/tools/ref-colours.mjs). */
export const GRASS_COLOURS = {
    root: [0.024, 0.034, 0.015],
    base: [0.066, 0.096, 0.036],
    tip: [0.215, 0.245, 0.095],
    dry: [0.28, 0.25, 0.11],
    lawnTip: [0.11, 0.155, 0.05],
    seed: [0.42, 0.33, 0.14]
} as const;

/** Radians a blade's foot leans: per unit of wind, the most the trails press it over, the ripple's, the flutter's. */
export const BEND = { wind: 0.5, trail: 1.15, ripple: 1.35, flutter: 0.16 } as const;

export interface GrassOptions {
    readonly tier?: TierId | GrassTier;
    readonly seed?: number;
    /** The wind to follow; the island's own (haven-wind.json) when absent. */
    readonly wind?: Wind;
    /** The blades' sizes, when a look asks for others (plant.ts SHAPES by default). */
    readonly shapes?: Shapes;
}

export interface GrassPusher {
    /** Where it is now, across the ground; `lift` is how far its feet are off the ground (a jump presses less). */
    move(x: number, z: number, lift?: number): void;
    /** How hard it presses, 0..1: 1 parts the grass, about 0.35 only rustles it (a hidden Gearling). */
    weight: number;
    radius: number;
    /** Stops pressing (it left, or went indoors); its trail goes on recovering. */
    stop(): void;
    remove(): void;
}

interface PusherState {
    x: number; z: number; px: number; pz: number; lift: number; lead: boolean;
    radius: number; weight: number; active: boolean; placed: boolean; until: number; core: number;
    /** For an opening: how long it lasts, counted from the first frame it presses. */
    life?: number;
}

interface TileGroup {
    readonly mi: MeshInstance;
    readonly box: BoundingBox;
    readonly full: number;
    readonly tall: boolean;
    readonly vb: VertexBuffer;
    /** Its per-group uniform (detail, tall, camera turn, blades a tuft), set only when it changes. */
    readonly lod2: Float32Array;
}

export interface GrassStats {
    readonly planted: number;
    readonly stalks: number;
    readonly tiles: number;
    readonly groups: number;
    /** Blades handed to the graphics chip last frame (before the chip skips those out of view). */
    readonly drawn: number;
    /** Groups drawn last frame (in view of the camera, judged by their boxes). */
    readonly drawCalls: number;
    readonly plantMs: number;
    readonly instanceBytes: number;
    readonly trailCells: number;
}

/**
 * A tuft mesh: `blades` blades of `segments` pieces from root to tip, each tip a point. x is -1..1 across a blade,
 * y 0..1 up it, z which blade of the tuft it is (the shader gives each its own facing, length and lean).
 */
function bladeMesh(device: GraphicsDevice, segments: number, tall: boolean, blades: number): Mesh {
    const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
    // rings closer together toward the tip, where the blade curves most and a seed head has its grains
    const ring = (i: number): number => (tall ? 1 - Math.pow(1 - i / segments, 1.6) : i / segments);
    for (let k = 0; k < blades; k++) {
        const base = pos.length / 3;
        for (let i = 0; i < segments; i++) {
            const t = ring(i);
            pos.push(-1, t, k, 1, t, k);
            nrm.push(0, 0, 1, 0, 0, 1);
            col.push(255, 255, 255, 255, 255, 255, 255, 255);
        }
        pos.push(0, 1, k);
        nrm.push(0, 0, 1);
        col.push(255, 255, 255, 255);
        for (let i = 0; i < segments - 1; i++) {
            const a = base + i * 2;
            idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const last = base + (segments - 1) * 2;
        idx.push(last, last + 1, last + 2);
    }
    const mesh = new Mesh(device);
    mesh.setPositions(pos);
    mesh.setNormals(nrm);
    mesh.setColors32(col);
    mesh.setIndices(idx);
    mesh.update(PRIMITIVE_TRIANGLES);
    return mesh;
}

/** Reads a ground entity's grass mesh (the mesh instances whose vertices carry colours) into world space. */
export function groundDataOf(entity: Entity): GroundData[] {
    const out: GroundData[] = [];
    const renders = entity.findComponents('render') as RenderComponent[];
    for (const r of renders) {
        for (const mi of r.meshInstances) {
            const mesh = mi.mesh;
            if (!mesh) continue;
            const colours: number[] = [];
            if (mesh.getColors(colours) === 0) continue;
            const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
            mesh.getPositions(pos);
            mesh.getNormals(nrm);
            mesh.getIndices(idx);
            const m = mi.node.getWorldTransform();
            const nm = m.clone().invert().transpose();
            const n = pos.length / 3;
            const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), amounts = new Float32Array(n);
            const v = new Vec3(), w = new Vec3();
            const stride = colours.length / n;
            let top = 0;
            for (let i = 0; i < colours.length; i += stride) top = Math.max(top, colours[i]!);
            const scale = top > 255.5 ? 1 / 65535 : top > 1.0001 ? 1 / 255 : 1;
            for (let i = 0; i < n; i++) {
                v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
                m.transformPoint(v, w);
                positions[i * 3] = w.x; positions[i * 3 + 1] = w.y; positions[i * 3 + 2] = w.z;
                if (nrm.length === pos.length) {
                    v.set(nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!);
                    nm.transformVector(v, w).normalize();
                    normals[i * 3] = w.x; normals[i * 3 + 1] = w.y; normals[i * 3 + 2] = w.z;
                }
                // COLOR_0's red, as data; colours come back as 0..1, 0..255 or 0..65535 by how they're stored
                amounts[i] = Math.max(0, Math.min(1, colours[i * stride]! * scale));
            }
            out.push({ positions, indices: idx, amounts, normals: nrm.length === pos.length ? normals : undefined });
        }
    }
    return out;
}

interface PlantingOptions {
    keepOut?: readonly KeepOut[];
    filterPlanted?: (result: PlantResult) => PlantResult;
    /** What a worker planted already, one for each ground: only the GPU buffers are still to be made. */
    planted?: readonly PlantResult[];
}

export class Grass {
    readonly root = new Entity('aw-grass');
    readonly material = new StandardMaterial();
    readonly wind: Wind;
    readonly tier: GrassTier;
    readonly trails: TrailMap;
    private readonly app: AppBase;
    private readonly device: GraphicsDevice;
    private readonly seed: number;
    private readonly shapes: Shapes | undefined;
    private readonly meshes: { tall: Mesh[]; short: Mesh[] };
    private readonly tuftBlades: { tall: readonly number[]; short: readonly number[] };
    private readonly groups: TileGroup[] = [];
    private readonly format: VertexFormat;
    private readonly windTexture: Texture;
    private readonly trailTexture: Texture;
    private readonly pushers: PusherState[] = [];
    private readonly closest = new Vec3();
    private ripplePlan: Ripple | null = null;
    private detail = 1;
    private now = 0;
    private lastNow = Number.NaN;
    private planted = 0;
    private stalks = 0;
    private tilesCount = 0;
    private plantMs = 0;
    private drawn = 0;
    private drawCalls = 0;
    private sunEntity: Entity | null = null;
    private sunDir = new Vec3(0.4545, 0.766, 0.4545);
    private sunLight: [number, number, number] = [1.7, 1.58, 1.37];

    constructor(app: AppBase, options: GrassOptions = {}) {
        this.app = app;
        this.device = app.graphicsDevice;
        const tier = options.tier ?? 'high';
        this.tier = typeof tier === 'string' ? GRASS_TIERS[tier] : tier;
        this.seed = options.seed ?? 1;
        this.shapes = options.shapes;
        this.wind = options.wind ?? new Wind(havenWind as WindCurveFile);

        const m = this.material;
        m.name = 'aw-grass';
        // diffuse only: no specular or sky reflections to work out on every blade's pixels (the grass's own sheen
        // on its tips, in its emission, gives the glancing highlight), so the dense long grass costs less to draw
        m.useMetalness = false;
        m.specular = new Color(0, 0, 0);
        m.gloss = 0;
        m.diffuse = new Color(1, 1, 1);
        m.diffuseVertexColor = true;
        m.vertexColorGamma = false;
        m.cull = CULLFACE_NONE;
        m.twoSidedLighting = false;
        applyGrassChunks(m, this.device);
        m.update();

        this.format = new VertexFormat(this.device, [
            { semantic: SEMANTIC_ATTR11, components: 4, type: TYPE_FLOAT32 },
            { semantic: SEMANTIC_ATTR12, components: 4, type: TYPE_UINT8, normalize: true },
            { semantic: SEMANTIC_ATTR13, components: 4, type: TYPE_UINT8, normalize: true }
        ]);
        if (this.format.size !== BLADE_BYTES) throw new Error(`grass: the instance format is ${this.format.size} bytes, not ${BLADE_BYTES}`);

        const t = this.tier;
        this.meshes = {
            tall: t.tallSegments.map((s, i) => bladeMesh(this.device, s, true, t.tallBlades[i]!)),
            short: t.shortSegments.map((s, i) => bladeMesh(this.device, s, false, t.shortBlades[i]!))
        };
        this.tuftBlades = { tall: t.tallBlades, short: t.shortBlades };

        // the gust curve as a one-row picture, read with the wrap-round the curve's loop needs
        const curve = this.wind.samples;
        const windPixels = new Uint8Array(curve.length * 4);
        for (let i = 0; i < curve.length; i++) {
            windPixels[i * 4] = Math.max(0, Math.min(255, Math.round(curve[i]! * 255)));
            windPixels[i * 4 + 3] = 255;
        }
        this.windTexture = new Texture(this.device, {
            name: 'aw-grass-wind', width: curve.length, height: 1, format: PIXELFORMAT_RGBA8, mipmaps: false,
            minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_CLAMP_TO_EDGE,
            levels: [windPixels]
        });

        this.trails = new TrailMap({ cell: t.trailCell, cells: t.trailCells });
        this.trailTexture = new Texture(this.device, {
            name: 'aw-grass-trails', width: t.trailCells, height: t.trailCells, format: PIXELFORMAT_RGBA8, mipmaps: false,
            minFilter: FILTER_LINEAR, magFilter: FILTER_LINEAR, addressU: ADDRESS_REPEAT, addressV: ADDRESS_REPEAT,
            levels: [this.trails.bytes]
        });

        m.setParameter('aw_windCurve', this.windTexture);
        m.setParameter('aw_trails', this.trailTexture);
        m.setParameter('aw_wind', [this.wind.dirX, this.wind.dirZ, GUST_SPEED, this.wind.loopSeconds]);
        m.setParameter('aw_streak', [STREAK_ALONG, STREAK_ACROSS, STREAK_LOW, STREAK_HIGH]);
        m.setParameter('aw_bend', [BEND.wind, BEND.trail, BEND.ripple, BEND.flutter]);
        m.setParameter('aw_lod', [t.near, t.far, t.share, t.reach]);
        m.setParameter('aw_lod2', [1, 0, 0.3, 3]);
        m.setParameter('aw_trailScale', [1 / this.trails.span, 0, 0, 0]);
        m.setParameter('aw_trailBox', [0, 0, 0, 0]);
        m.setParameter('aw_jolt', [0, 0, 0, 0]);
        m.setParameter('aw_jolt2', [9, 3, 0, 0]);
        m.setParameter('aw_ripInfo', [0, 1, 0, 0]);
        for (let i = 0; i < RIPPLE_POINTS; i++) m.setParameter(`aw_rip${i}`, [0, 0, 0, 0]);
        this.setColours(GRASS_COLOURS);
        m.setParameter('aw_time', 0);
        m.setParameter('aw_eye', [0, 0, 0]);
        this.applySun();
        app.root.addChild(this.root);
    }

    /** The grass's colours (linear), for a new light or a look the user passes. */
    setColours(c: { readonly [K in keyof typeof GRASS_COLOURS]: readonly number[] }): void {
        const m = this.material;
        m.setParameter('aw_colRoot', [...c.root]);
        m.setParameter('aw_colBase', [...c.base]);
        m.setParameter('aw_colTip', [...c.tip]);
        m.setParameter('aw_colDry', [...c.dry]);
        m.setParameter('aw_colLawn', [...c.lawnTip]);
        m.setParameter('aw_colSeed', [...c.seed]);
    }

    /** Takes the sun's direction and light from this light every frame (the scene's sun). */
    followSun(light: Entity | null): void {
        this.sunEntity = light;
        this.applySun();
    }

    /** Sets the sun by hand: the way to the sun (unit) and its light (linear, times its strength). */
    setSun(toSun: { x: number; y: number; z: number }, light: readonly [number, number, number]): void {
        this.sunEntity = null;
        this.sunDir.set(toSun.x, toSun.y, toSun.z).normalize();
        this.sunLight = [light[0], light[1], light[2]];
        this.applySun();
    }

    private applySun(): void {
        const e = this.sunEntity;
        if (e?.light) {
            // a directional light shines down its entity's -Y, so the sun lies along +Y
            this.sunDir.copy(e.up);
            // the engine itself raises an intensity under 1 to the power 2.2 (PlayCanvas 2.24.0, Light._updateLinearColor),
            // so the light through the blades does the same, to stay the engine's own sun
            const c = e.light.color, i = e.light.intensity, k = i >= 1 ? i : Math.pow(i, 2.2);
            this.sunLight = [Math.pow(c.r, 2.2) * k, Math.pow(c.g, 2.2) * k, Math.pow(c.b, 2.2) * k];
        }
        this.material.setParameter('aw_sunDir', [this.sunDir.x, this.sunDir.y, this.sunDir.z]);
        this.material.setParameter('aw_sunLight', this.sunLight);
    }

    /**
     * Grows grass on a ground: an entity (its meshes with COLOR_0) or ground data already in world space.
     * Each call plants on its own triangles. A piece may filter seeded tufts before their GPU buffers are allocated.
     */
    plant(ground: Entity | GroundData | readonly GroundData[], options: PlantingOptions = {}): PlantResult[] {
        return finish(this.plantSteps(ground, options));
    }

    /** The same work, yielding after each tile, so a game can do it in slices. No grass is drawn until its last step. */
    *plantSteps(ground: Entity | GroundData | readonly GroundData[], options: PlantingOptions = {}): Generator<void, PlantResult[]> {
        const list = ground instanceof Entity ? groundDataOf(ground) : Array.isArray(ground) ? (ground as readonly GroundData[]) : [ground as GroundData];
        const results: PlantResult[] = [];
        const meshInstances: MeshInstance[] = [];
        const start = performance.now();
        for (const g of list) {
            const raw = options.planted?.[results.length]
                ?? plantGround(g, { tier: this.tier, seed: seedOf(this.seed, results.length), keepOut: options.keepOut ?? [], ...(this.shapes ? { shapes: this.shapes } : {}) });
            const r = options.filterPlanted ? options.filterPlanted(raw) : raw;
            results.push(r);
            this.planted += r.blades;
            this.stalks += r.stalks;
            this.tilesCount += r.tiles.length;
            for (const tile of r.tiles) {
                for (const group of tile.groups) {
                    const vb = new VertexBuffer(this.device, this.format, group.count, { data: group.data.buffer as ArrayBuffer });
                    const mesh = group.tall ? this.meshes.tall[0]! : this.meshes.short[0]!;
                    const mi = new MeshInstance(mesh, this.material, this.root);
                    mi.setInstancing(vb, true);
                    mi.instancingCount = group.count;
                    mi.castShadows = false;
                    mi.receiveShadows = true;
                    // the box a blade can reach: its tile, its length up and over, and a bend's reach sideways
                    const pad = group.longest + 0.1;
                    const box = new BoundingBox(
                        new Vec3(tile.x0 + tile.size / 2, (group.minY + group.maxY) / 2, tile.z0 + tile.size / 2),
                        new Vec3(tile.size / 2 + pad, (group.maxY - group.minY) / 2 + pad, tile.size / 2 + pad)
                    );
                    meshInstances.push(mi);
                    const lod2 = new Float32Array([1, group.tall ? 1 : 0, group.tall ? 0.25 : 0.4, 3]);
                    mi.setParameter('aw_lod2', lod2);
                    this.groups.push({ mi, box, full: group.count, tall: group.tall, vb, lod2 });
                }
                yield;
            }
        }
        this.plantMs += performance.now() - start;
        if (meshInstances.length > 0) {
            if (!this.root.render) {
                this.root.addComponent('render', { meshInstances, castShadows: false, receiveShadows: true });
            } else {
                this.root.render.meshInstances = [...this.root.render.meshInstances, ...meshInstances];
            }
            // Each group's own box, so groups out of view are skipped. It must be set after they join the render
            // component, which replaces every mesh instance's box with its own (riverheart/docs/GRASS.md).
            for (const g of this.groups) g.mi.setCustomAabb(g.box);
        }
        return results;
    }

    /**
     * Something that pushes through the grass (the child, a following Gearling, the barrel): `radius` is how far
     * round it the grass leans away, `core` the share of that pressed flat (default 0.45: about a body's width
     * for the child's 0.55 m). Give the child's `lead: true`: the trail map is kept centred on it (without one,
     * it follows the first pusher that is moving, then the camera).
     */
    pusher(options: { radius: number; weight?: number; core?: number; lead?: boolean }): GrassPusher {
        const s: PusherState = { x: 0, z: 0, px: 0, pz: 0, lift: 0, lead: options.lead ?? false, radius: options.radius, weight: options.weight ?? 1, active: false, placed: false, until: Infinity, core: options.core ?? 0.45 };
        this.pushers.push(s);
        const list = this.pushers;
        return {
            move(x: number, z: number, lift = 0): void {
                if (!s.placed) { s.px = x; s.pz = z; s.placed = true; }
                s.x = x; s.z = z; s.lift = lift; s.active = true;
            },
            get weight(): number { return s.weight; },
            set weight(v: number) { s.weight = Math.max(0, Math.min(1, v)); },
            get radius(): number { return s.radius; },
            set radius(v: number) { s.radius = Math.max(0.01, v); },
            stop(): void { s.active = false; s.placed = false; },
            remove(): void { const i = list.indexOf(s); if (i >= 0) list.splice(i, 1); }
        };
    }

    /**
     * Opens the grass round a spot for a while (a Gearling found, so it can be seen; a place to stand), then lets
     * it rise back. The grass lies flat over most of the radius and eases back up at its edge.
     */
    part(x: number, z: number, radius = 1.5, seconds = 2.5): void {
        const s: PusherState = { x, z, px: x, pz: z, lift: 0, lead: false, radius, weight: 1, active: true, placed: true, until: Infinity, core: 0.6, life: seconds };
        this.pushers.push(s);
    }

    /**
     * Runs the ripple toward a goal: from the child to the goal, or along a route the path finder gives. It starts
     * at `now` (the game's time; the last frame's when not given).
     */
    ripple(spec: { readonly from: XZ; readonly to: XZ } | { readonly path: readonly XZ[] }, options: RippleOptions = {}, now = this.now): Ripple {
        const path = 'path' in spec ? spec.path : [spec.from, spec.to];
        this.ripplePlan = planRipple(path, now, options);
        return this.ripplePlan;
    }

    /** The governor's knob: 1 is the tier's full grass, lower thins the lawn first (never below 0.25). */
    setDetail(detail: number): void {
        this.detail = Math.max(0.25, Math.min(1, detail));
    }

    /** Each frame: the eye (camera position) and the game's time in seconds. */
    update(eye: Vec3, now: number): void {
        const dt = Number.isNaN(this.lastNow) ? 0 : Math.max(0, now - this.lastNow);
        this.lastNow = now;
        this.now = now;
        const m = this.material;
        m.setParameter('aw_time', now);
        m.setParameter('aw_eye', [eye.x, eye.y, eye.z]);
        if (this.sunEntity) this.applySun();

        // the jolt
        const j = this.wind.currentJolt;
        if (j && now < j.at + 120) {
            m.setParameter('aw_jolt', [j.x, j.z, j.at, j.strength]);
            m.setParameter('aw_jolt2', [j.speed, j.seconds, 0, 0]);
        } else {
            m.setParameter('aw_jolt', [0, 0, 0, 0]);
        }

        // the ripple
        const r = this.ripplePlan;
        if (r) {
            const st = rippleAt(r, now);
            if (st.done) {
                this.ripplePlan = null;
                m.setParameter('aw_ripInfo', [0, 1, 0, 0]);
            } else {
                for (let i = 0; i < RIPPLE_POINTS; i++) m.setParameter(`aw_rip${i}`, [r.points[i * 3]!, r.points[i * 3 + 1]!, r.points[i * 3 + 2]!, 0]);
                m.setParameter('aw_ripInfo', [st.front, r.halfWidth, st.strength, 0]);
            }
        }

        // the trails: follow the child (the lead pusher, else the first one moving), press, recover, upload
        const lead = this.pushers.find((p) => p.active && p.lead) ?? this.pushers.find((p) => p.active && p.life === undefined) ?? null;
        this.trails.follow(lead ? lead.x : eye.x, lead ? lead.z : eye.z);
        for (let i = this.pushers.length - 1; i >= 0; i--) {
            const p = this.pushers[i]!;
            if (p.life !== undefined && p.until === Infinity) p.until = now + p.life;
            if (now > p.until) { this.pushers.splice(i, 1); continue; }
            if (!p.active) continue;
            const vx = dt > 0 ? (p.x - p.px) / dt : 0, vz = dt > 0 ? (p.z - p.pz) / dt : 0;
            const w = p.weight * Math.max(0, 1 - p.lift / 0.45);
            if (w > 0) this.trails.press(p.x, p.z, p.radius, w, vx, vz, now, p.core);
            p.px = p.x; p.pz = p.z;
        }
        this.trails.update(now);
        if (this.trails.dirty) {
            // the texture holds the trail map's own bytes (made with them), so an upload is all it needs
            this.trailTexture.upload();
            this.trails.dirty = false;
        }
        const c = this.trails.centre, half = this.trails.span / 2 - this.tier.trailCell * 1.5;
        m.setParameter('aw_trailBox', [c.x - half, c.z - half, c.x + half, c.z + half]);

        // each group: how many of its blades to draw, and which blade mesh, by its distance from the eye
        const t = this.tier;
        let drawn = 0, calls = 0;
        const tallDetail = Math.sqrt(this.detail);
        for (const g of this.groups) {
            g.box.closestPoint(eye, this.closest);
            const d = this.closest.distance(eye);
            const detail = g.tall ? tallDetail : this.detail;
            const keep = keepAt(t, d, detail);
            const n = keep <= 0 ? 0 : Math.min(g.full, Math.ceil(g.full * keep));
            g.mi.instancingCount = n;
            g.mi.visible = n > 0 && !(g.tall ? this.debugHidden.tall : this.debugHidden.short);
            const meshes = g.tall ? this.meshes.tall : this.meshes.short;
            const which = Math.min(d < t.meshAt[0] ? 0 : d < t.meshAt[1] ? 1 : 2, meshes.length - 1);
            const mesh = meshes[which]!;
            if (g.mi.mesh !== mesh) g.mi.mesh = mesh;
            const blades = (g.tall ? this.tuftBlades.tall : this.tuftBlades.short)[which]!;
            if (g.lod2[0] !== detail || g.lod2[3] !== blades) {
                g.lod2[0] = detail;
                g.lod2[3] = blades;
                g.mi.setParameter('aw_lod2', g.lod2);
            }
            if (n > 0) { drawn += n; calls++; }
        }
        this.drawn = drawn;
        this.drawCalls = calls;
    }

    /** For costing parts one at a time: draw only the tall (long grass) or short (lawn) groups, shadows on or off. */
    debugParts(options: { tall?: boolean; short?: boolean; shadows?: boolean }): void {
        for (const g of this.groups) {
            const on = g.tall ? options.tall ?? true : options.short ?? true;
            g.mi.visible = on;
            g.mi.receiveShadows = options.shadows ?? true;
        }
        this.debugHidden = { tall: !(options.tall ?? true), short: !(options.short ?? true) };
    }
    private debugHidden = { tall: false, short: false };

    /** How pressed the grass is at a point now (for bots and checks). */
    sampleTrail(x: number, z: number): { strength: number; dirX: number; dirZ: number } {
        return this.trails.sample(x, z, this.now);
    }

    /** The ripple running now, if any, and where its front is. */
    rippleNow(): { front: number; strength: number; length: number } | null {
        if (!this.ripplePlan) return null;
        const st = rippleAt(this.ripplePlan, this.now);
        return { front: st.front, strength: st.strength, length: this.ripplePlan.length };
    }

    stats(): GrassStats {
        return {
            planted: this.planted, stalks: this.stalks, tiles: this.tilesCount, groups: this.groups.length,
            drawn: this.drawn, drawCalls: this.drawCalls, plantMs: Math.round(this.plantMs),
            instanceBytes: this.planted * BLADE_BYTES, trailCells: this.trails.liveCells
        };
    }

    /** Everything the grass draws, for the stage's warm-up behind the loading cover. */
    get materials(): StandardMaterial[] {
        return [this.material];
    }

    destroy(): void {
        this.root.destroy();
        for (const g of this.groups) { g.vb.destroy(); g.mi.destroy(); }
        this.groups.length = 0;
        for (const mesh of [...this.meshes.tall, ...this.meshes.short]) mesh.destroy();
        this.windTexture.destroy();
        this.trailTexture.destroy();
        this.material.destroy();
        void this.app;
    }
}
