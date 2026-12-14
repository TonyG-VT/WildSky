// Water lane v11. The locked GLB supplies its meshes and the companion JSON supplies their flow and animation.
// v11: the body pieces' ripples ride the current stored in the mesh (water-flow.ts). The v11 GLBs, the v11
// companion JSON and water-flow.ts are one set: v10's files hold something else in the vertex colour's alpha.
// v12: every fall pours (water-pour.ts), from numbers stored at the fall's points and in the companion JSON's "pour".
// The v12 GLBs, the v12 companion JSON, water-pour.ts, water-flow.ts and water-plus.ts are one set.
// v13: the mill wheel's water turns with the wheel (water-wheel.ts), drops are thrown up where falling water lands
// (water-spray.ts), every mist card rides a loop, and a white piece can carry its own numbers (white_v13).
// The v13 GLBs, the v13 companion JSON, water-pour.ts, water-flow.ts, water-plus.ts, water-wheel.ts and water-spray.ts are one set.
import { ADDRESS_CLAMP_TO_EDGE, BLEND_ADDITIVEALPHA, BLEND_NORMAL, CULLFACE_NONE, Entity,
    Mesh, MeshInstance, PIXELFORMAT_RGBA8, PRIMITIVE_TRIANGLES, Quat, StandardMaterial, Texture, Vec3,
    type RenderComponent } from 'playcanvas';
import type { StartedStage } from '../../../src/stage/stage.ts';
import { DAY_AIR } from '../../../src/world/sky/look.ts';
import type { Sky } from '../../../src/world/sky/sky.ts';
import { Water, WATER_LOOK, type WaterLook, type WaterKind } from '../../../src/world/water/index.ts';
import { applyPlus, WHITE_LOOK_PLUS, type WhiteV13 } from './water-plus.ts';
import { applyFlow, flowFrame, type FlowRing } from './water-flow.ts';
import { applyPour, type PourOptions } from './water-pour.ts';
import { bindWheelWater, evenWheelShade, type WheelData } from './water-wheel.ts';
import { bindSpray, type SprayDrops } from './water-spray.ts';

type V3 = [number, number, number];
function meshesOf(e: Entity): MeshInstance[] {
    const out: MeshInstance[] = [];
    for (const r of e.findComponents('render') as RenderComponent[]) out.push(...r.meshInstances);
    return out;
}

interface WaterEntry { node: string; kind: WaterKind; flow: [number, number]; centre?: [number, number]; rim?: number; drop?: number; look?: Partial<WaterLook>; hidden?: boolean; requires_pair?: string; layer?: number; sheen?: number[]; white?: string; rings?: FlowRing[]; ripple_life?: number; ripple_streak?: number[]; pour?: PourOptions; white_v13?: WhiteV13[] }      // white (v8f8): 'churn', 'trail', 'stones' or 'all' (the iPad's one piece), for the white shader
interface Bead { node: string; path_xyz_scale: number[][] }
/** move (v13): the card rides `by` metres over a loop of `period` seconds (through its place half-way), fading in and out, so no card stands still. */
interface Mist { node: string; pos: V3; radius: number; squash: number; thin: boolean; faint?: boolean; role?: string; shade?: number; move?: { period: number; phase: number; by: V3; bow?: V3 } }
/** layer: 'band' (low at the landing line) or 'plume' (rising over the fall); peak: its strength; drift: how far it
 * drifts downstream over its loop (x, z); floor: the water's height under it, where it fades out (no line cut there). */
interface Spray { pos: V3; radius: number; period: number; rise: number; phase: number; fall: number; thin: boolean; layer?: 'band' | 'plume'; peak?: number; drift?: [number, number]; floor?: number; squash?: number; fade?: number }      // fade (v8f6): the height over the floor it fades in over
interface WaterTier { file: string; water: WaterEntry[]; spring: { eye: [number, number]; water_y: number; loop_seconds: number; beads: Bead[]; glow_node: string }; mist: Mist[]; mist_fall?: { c0: [number, number]; out: [number, number]; lip: number; step: number; front: number[]; thick: number; clear: number; hug?: number; wide?: number; flare?: { from: number; to: number; wide: number; more: number }; lift?: { from: number; to: number; by: number }; floor?: number[] }; spray?: Spray[]; spray_drops?: SprayDrops; wheel?: WheelData; bank_edge?: { clear: number; full: number; span: number; floor?: number }; spray_fade?: { band: [number, number]; plume: [number, number] }; collisions: Array<{ node: string }> }

export interface HavenWaterData { tiers: { high: WaterTier; lite: WaterTier } }

// Both releases place these stones at the same transforms. Use the textured
// mesh (including its UVs) without adding a second river or any colliders.
export function useRiverStones(river: Entity, source: Entity, tier: 'high' | 'low') {
    let count = 0;
    try {
        for (const render of source.findComponents('render') as RenderComponent[]) {
            for (const [i, stone] of render.meshInstances.entries()) {
                if (!stone.material || !/^aw-river-stone(-wet)?$/.test(stone.material.name)) continue;
                const name = render.entity.name;
                const target = (river.findByName(name) as Entity | null)?.render?.meshInstances[i];
                if (!target || target.material?.name !== stone.material.name) throw new Error('Missing river stone ' + name);
                target.mesh = stone.mesh;
                target.material = stone.material;
                count++;
            }
        }
        if (count !== (tier === 'low' ? 3 : 15)) throw new Error('Unexpected river stone count ' + count);
    } finally {
        source.destroy();
    }
}

export function bindHavenWater(stage: Pick<StartedStage, 'device' | 'camera'>, sky: Sky, water: Water, root: Entity,
    tier: 'high'|'low', data: HavenWaterData, withWindmill: boolean, wheel: Entity | null = null): (seconds: number) => void {
    const T = data.tiers[tier === 'low' ? 'lite' : 'high'];
    // v13: the bank's feather and the low tier's dark floor (water-flow.ts), from the companion JSON; the sheets' COLOR_0 red holds the distance from the waterline
    const bankEdge = T.bank_edge ? [T.bank_edge.clear, T.bank_edge.full, T.bank_edge.span, T.bank_edge.floor ?? 0] : undefined;
    const cam = stage.camera;
    const device = stage.device;
    const find = (name: string): Entity | null => root.findByName(name) as Entity | null;
    for (const {node} of T.collisions) {
        const proxy = find(node);
        if (!proxy) throw new Error('Missing water collision node ' + node);
        proxy.enabled = false;
    }
    for (const w of T.water) {
        const node = find(w.node);
        if (!node) throw new Error('Missing water node ' + w.node);
        // The morning assembles Haven off scene. The enabled getter includes
        // parent visibility and would skip every surface until attachment.
        const visible = !w.hidden || (withWindmill && w.requires_pair === 'windmill-v2');
        node.enabled = visible;
        if (!visible) continue;
        const meshes = meshesOf(node);
        const look = { ...WATER_LOOK[w.kind], ...w.look };
        const { material } = water.add(w.kind, meshes, () => ({
            x: w.flow[0], z: w.flow[1], centre: w.centre, rim: w.rim, drop: w.drop
        }),look);
        const isWhite = Boolean(w.white) || /^water\.(foam|lite\.foam)/.test(w.node);
        const curtain = w.node === 'water.fall.8.tongues' || w.node === 'water.lite.falls';
        for (const mesh of meshes) mesh.drawBucket = 127 - (w.layer ?? 0);
        if (w.kind === 'fall') {
            material.depthWrite = !w.pour?.spray;      // v12: the spray strips at the falls' feet write no depth (they would cut holes in what is drawn behind them)
            material.setParameter('aw_waterSheen',[0.6,0.78,0,0]);
        }
        if (w.sheen) material.setParameter('aw_waterSheen',[w.sheen[0]!,w.sheen[1]!,0,0]);
        // v12: every fall pours, with its own numbers from the companion JSON (this replaces v10's ribbons on the big fall).
        // applyPour updates the material.
        if (w.kind === 'fall' && w.pour) applyPour(material, w.pour);
        else if (isWhite || curtain) applyPlus(material,w.kind,w.sheen,isWhite ? WHITE_LOOK_PLUS : undefined,
            [1,0.62,curtain ? 1 : 0,0], w.white_v13);
        // v11: streams, pools and still water move along their stored current. `ripple_life` must be passed on,
        // or the ledge pools streak; the last number is the piece's own water height. applyFlow updates the material.
        // v12: `ripple_streak` too (the flume's ripples, drawn out along its fast current so they do not flash).
        else if (w.kind !== 'fall') applyFlow(material, w.kind, { rings: w.rings, centre: w.centre, life: w.ripple_life, streak: w.ripple_streak, edge: bankEdge },
            meshes[0]?.aabb.center.y ?? 0);
        else material.update();
    }

    // v13: the mill wheel's water. Whoever owns the wheel turns its node (main.ts); water-wheel.ts reads the angle off the node,
    // so this must be bound while the wheel is at rest, and the frame function called after the wheel has been turned.
    let wheelWater: (() => void) | null = null;
    const WD = T.wheel;
    if (withWindmill && WD && wheel) {
        evenWheelShade(wheel);      // the mill model's baked shade would travel round the rim with the wheel (a near-black smear)
        wheelWater = bindWheelWater(device, root, wheel, find(WD.ring), WD, (mi) => {
            const piece = water.add('fall', [mi], () => ({ x: WD.flow[0], z: WD.flow[1], rim: WD.rim, drop: WD.drop }),
                WD.look ? { ...WATER_LOOK.fall, ...WD.look } as WaterLook : undefined);
            piece.material.setParameter('aw_waterSheen', [0.6, 0.78, 0, 0]);
            mi.drawBucket = 127 - (WD.layer ?? 0);
            applyPour(piece.material, WD.pour as PourOptions);
        });
    }

    // Two-sided reeds and surface colours travel with the mesh.
    for (const r of root.findComponents('render') as RenderComponent[]) {
        const name = r.entity.name;
        if (!/^(stones|plants|crossing)\./.test(name)) continue;
        for (const mesh of r.meshInstances) {
            const m = mesh.material as StandardMaterial;
            m.metalness = 0;
            if (name.startsWith('plants.')) {
                m.cull = CULLFACE_NONE; m.twoSidedLighting = true; m.gloss = 0.3;
                mesh.castShadows = name === 'plants.reed';
            }
            if (name === 'stones.pebbles') mesh.castShadows = false;
            m.update();
        }
    }
    // ---------------------------------------------------------------- the spring: its light and its beads
    const glow = find(T.spring.glow_node);
    let glowMat: StandardMaterial | null = null;
    if (glow) {
        glowMat = new StandardMaterial();
        glowMat.useLighting = false; glowMat.diffuse.set(0, 0, 0);
        glowMat.emissive.set(0.5, 0.95, 0.88); glowMat.emissiveIntensity = 0.5;
        glowMat.opacityVertexColor = true; glowMat.opacityVertexColorChannel = 'a';
        glowMat.blendType = BLEND_ADDITIVEALPHA; glowMat.depthWrite = false; glowMat.cull = CULLFACE_NONE; glowMat.opacity = 1;
        glowMat.update();
        for (const mi of meshesOf(glow)) { mi.material = glowMat; mi.castShadows = false; mi.drawBucket = 126; }
    }
    // a soft round alpha texture, made here (no file): lump = how uneven inside, core = a hot centre for the beads
    const roundTex = (name: string, alpha: (r: number, u: number, v: number) => number, n = 128, inset = 1): Texture => {
        const data = new Uint8Array(n * n * 4);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const u = ((x + 0.5) / n * 2 - 1) / inset, v = ((y + 0.5) / n * 2 - 1) / inset; const r = Math.hypot(u, v);
            const k = (y * n + x) * 4; data[k] = 255; data[k + 1] = 255; data[k + 2] = 255; data[k + 3] = Math.round(255 * Math.max(0, Math.min(1, alpha(r, u, v))));
        }
        const t = new Texture(device, { width: n, height: n, format: PIXELFORMAT_RGBA8, mipmaps: true, name, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE });
        const px = t.lock(); px.set(data); t.unlock();
        return t;
    };
    // a round puff that fades to nothing at its rim, lumpy inside
    // a bead of light: a hot core and a soft halo, nothing at the card's edge (glow without a plateau)
    const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // a broken puff for the mist and the spray: a lobed outline, lumpy inside, its outer half fainter. The spray judge:
    // a plain round fade reads as cotton balls and draws circles where puffs overlap. Each card turns and flips it.
    const hash2 = (x: number, y: number): number => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
    const vnoise = (x: number, y: number): number => {
        const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
        const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
        return a + (b - a) * sx + (c - a + (d - c - b + a) * sx) * sy;
    };
    const fbm = (x: number, y: number): number => 0.5 * vnoise(x, y) + 0.3 * vnoise(x * 2.1 + 5.3, y * 2.1 + 1.7) + 0.2 * vnoise(x * 4.3 + 9.1, y * 4.3 + 3.3);
    // v13 (piece 6): a mist puff is drawn inside 0.85 of its card (inset), and the card made that much bigger (puffBatch), so the
    // puff keeps its size and no card's own edge can show
    const PUFF_IN = 0.85;
    const brokenTex = roundTex('aww-puff-broken', (r, u, v) => {
        const th = Math.atan2(v, u);
        const lobe = 0.90 + 0.10 * fbm(Math.cos(th) * 1.7 + 3.0, Math.sin(th) * 1.7 + 3.0);
        const rr = r / lobe; if (rr >= 1) return 0;
        // A flat tangent at the centre prevents a spike in opacity when
        // neighbouring puffs overlap against the bright sky.
        const body = 1 - smooth(0.0, 1.0, rr);
        return body * (0.54 + 0.21 * fbm(u * 2.3 + 7.7, v * 2.3 + 2.2));
    }, 256, PUFF_IN);
    const beadTex = roundTex('aww-bead', (r) => (Math.exp(-((r / 0.16) ** 2)) + 0.42 * Math.exp(-((r / 0.45) ** 2))) * Math.max(0, Math.min(1, (1 - r) / 0.3)));

    /** One mesh of camera-facing cards, updated together from a list (one draw for all of them). */
    const cardBatch = (name: string, count: number, mat: StandardMaterial, bucket: number) => {
        const mesh = new Mesh(device);
        mesh.clear(true, false);
        const pos = new Float32Array(count * 12), col = new Uint8Array(count * 16), uv = new Float32Array(count * 8), idx = new Uint32Array(count * 6);
        // normals too: the standard shader reads vertex_normal even unlit, and a mesh without them makes an invalid
        // pipeline, which voids every frame on WebGPU (all black, no error raised: v6's first test pictures)
        const nrm = new Float32Array(count * 12);
        for (let i = 0; i < count; i++) {
            uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
            nrm.set([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], i * 12);
            idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
        }
        mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setUvs(0, uv); mesh.setColors32(col); mesh.setIndices(idx); mesh.update(PRIMITIVE_TRIANGLES);
        const mi = new MeshInstance(mesh, mat); mi.castShadows = false; mi.drawBucket = bucket;
        const e = new Entity(name); e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
        root.addChild(e);
        const right = new Vec3(), up = new Vec3();
        /** cards: x, y, z, half width, half height, strength 0..1 (drawn in the order given). */
        const write = (cards: Float32Array, n: number): void => {
            right.copy(cam.right); up.copy(cam.up);
            pos.fill(0); col.fill(0);
            for (let i = 0; i < n; i++) {
                const x = cards[i * 6]!, y = cards[i * 6 + 1]!, z = cards[i * 6 + 2]!, w = cards[i * 6 + 3]!, h = cards[i * 6 + 4]!;
                const a = Math.round(255 * Math.max(0, Math.min(1, cards[i * 6 + 5]!)));
                const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
                for (let k = 0; k < 4; k++) {
                    const o = (i * 4 + k) * 3;
                    pos[o] = x + right.x * w * c[k]![0] + up.x * h * c[k]![1];
                    pos[o + 1] = y + right.y * w * c[k]![0] + up.y * h * c[k]![1];
                    pos[o + 2] = z + right.z * w * c[k]![0] + up.z * h * c[k]![1];
                    col.set([255, 255, 255, a], (i * 4 + k) * 4);
                }
            }
            mesh.setPositions(pos); mesh.setColors32(col); mesh.update(PRIMITIVE_TRIANGLES, true);
        };
        return { e, mi, write };
    };

    /** Soft puffs turned to the camera, one draw for all (the mist and the spray). Each card is two quads stacked
     * (three rows of two corners), so its strength fades out over a set height above a floor (the water under it)
     * instead of cutting a line where it meets the water; its picture turns (roll) and flips, so overlapping puffs never
     * repeat. Cards: x, y, z, half width, half height, strength 0..1, roll (radians), flip (0..3), shade (0..1: an
     * underside about a third darker and cooler, for the big mist banks), floor (-1e9 for none), fade height. */
    const CARD = 18;      // v13 (piece 6): 11 to 16 are the card's own right and up axes (all nothing: the camera's); 17: its left half's width as a share of its right half's
    const puffBatch = (name: string, count: number, mat: StandardMaterial, bucket: number) => {
        const mesh = new Mesh(device);
        mesh.clear(true, false);
        const pos = new Float32Array(count * 27), col = new Uint8Array(count * 36), uv = new Float32Array(count * 18), idx = new Uint32Array(count * 24);
        const nrm = new Float32Array(count * 27);
        for (let i = 0; i < count; i++) {
            for (let k = 0; k < 9; k++) nrm.set([0, 1, 0], (i * 9 + k) * 3);
            const b = i * 9;      // rows: 0-2 bottom, 3-5 middle, 6-8 top (left, middle, right: (job water v13b, stage 02b) the middle column lets a card's two halves differ in width)
            idx.set([b, b + 1, b + 4, b, b + 4, b + 3, b + 1, b + 2, b + 5, b + 1, b + 5, b + 4, b + 3, b + 4, b + 7, b + 3, b + 7, b + 6, b + 4, b + 5, b + 8, b + 4, b + 8, b + 7], i * 24);
        }
        mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setUvs(0, uv); mesh.setColors32(col); mesh.setIndices(idx); mesh.update(PRIMITIVE_TRIANGLES);
        const mi = new MeshInstance(mesh, mat); mi.castShadows = false; mi.drawBucket = bucket;
        const e = new Entity(name); e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
        root.addChild(e);
        const right = new Vec3(), up = new Vec3();
        const vs = [0, 0, 0], al = [0, 0, 0];
        const write = (cards: Float32Array, n: number): void => {
            right.copy(cam.right); up.copy(cam.up);
            pos.fill(0); col.fill(0);
            for (let i = 0; i < n; i++) {
                const o = i * CARD;
                const x = cards[o]!, y = cards[o + 1]!, z = cards[o + 2]!, w = cards[o + 3]! / PUFF_IN, h = cards[o + 4]! / PUFF_IN, a = Math.max(0, Math.min(1, cards[o + 5]!));
                const wl = w * (cards[o + 17]! || 1);      // (job water v13b, stage 02b) the left half's width
                const roll = cards[o + 6]!, flip = cards[o + 7]!, shade = cards[o + 8]!, floor = cards[o + 9]!, fh = Math.max(1e-3, cards[o + 10]!);
                // (v13b, piece 6) a card with its own axes is laid on them (a fall's mist lies along the fall); any other faces the camera
                const own = cards[o + 11]! !== 0 || cards[o + 12]! !== 0 || cards[o + 13]! !== 0;
                const rx = own ? cards[o + 11]! : right.x, ry = own ? cards[o + 12]! : right.y, rz = own ? cards[o + 13]! : right.z;
                const ux = own ? cards[o + 14]! : up.x, uy = own ? cards[o + 15]! : up.y, uz = own ? cards[o + 16]! : up.z;
                vs[0] = -1; vs[1] = 0; vs[2] = 1; al[0] = a; al[1] = a; al[2] = a;
                const k = uy * h;
                if (floor > -1e8 && k > 1e-3) {
                    // the rows: the bottom where the card meets its floor (or its own edge), the middle where the fade ends
                    const v0 = (floor - y) / k, v1 = (floor + fh - y) / k;
                    vs[0] = Math.max(-1, Math.min(1, v0)); vs[1] = Math.max(vs[0]! + 1e-3, Math.min(1, v1)); vs[2] = Math.max(vs[1]!, 1);
                    for (let j = 0; j < 3; j++) al[j] = a * Math.max(0, Math.min(1, (vs[j]! - v0) / Math.max(1e-6, v1 - v0)));
                }
                const cr = Math.cos(roll), sr = Math.sin(roll), fx = (flip & 1) ? -1 : 1, fy = (flip & 2) ? -1 : 1;
                for (let j = 0; j < 3; j++) {
                    const v = vs[j]!;
                    const topFade = floor > -20 && floor < -5 && !own && fh === 1 ? smooth(0, 0.9, floor + 10 - (y + k * v)) : 1;
                    const A = Math.round(255 * al[j]! * topFade), dk = Math.max(0, shade) * (1 - (v + 1) / 2), lf = Math.max(0, -shade);
                    // (job water v13b, stage 02b) every card's white is drawn at MIST_TOP of 255 and the material that much brighter, so it is
                    // as it was; a card whose shade is under nothing is lifted that far above it, toward a neutral white
                    const R = Math.round(MIST_TOP * (1 - 0.34 * dk) + (255 - MIST_TOP) * lf), G = Math.round(MIST_TOP * (1 - 0.3 * dk) + (250 - MIST_TOP) * lf), B = Math.round(MIST_TOP * (1 - 0.22 * dk) + (243 - MIST_TOP) * lf);
                    for (let c = 0; c < 3; c++) {
                        const u = c - 1, vi = i * 9 + j * 3 + c, wu = u < 0 ? wl : w;      // (stage 02b) three columns: left edge, middle, right edge
                        pos[vi * 3] = x + rx * wu * u + ux * h * v;
                        pos[vi * 3 + 1] = y + ry * wu * u + uy * h * v;
                        pos[vi * 3 + 2] = z + rz * wu * u + uz * h * v;
                        uv[vi * 2] = 0.5 + 0.5 * fx * (u * cr - v * sr);
                        uv[vi * 2 + 1] = 0.5 + 0.5 * fy * (u * sr + v * cr);
                        col[vi * 4] = R; col[vi * 4 + 1] = G; col[vi * 4 + 2] = B; col[vi * 4 + 3] = A;
                    }
                }
            }
            mesh.setPositions(pos); mesh.setUvs(0, uv); mesh.setColors32(col); mesh.update(PRIMITIVE_TRIANGLES, true);
        };
        return { e, mi, write };
    };

    // ---------------------------------------------------------------- the spring's beads: additive cards of light

    const beadMat = new StandardMaterial();
    beadMat.useLighting = false; beadMat.diffuse.set(0, 0, 0); beadMat.emissive.set(0.72, 1.0, 0.93);
    {
        beadMat.emissiveIntensity = 1.7; beadMat.opacityMap = beadTex; beadMat.opacityMapChannel = 'a'; beadMat.opacityVertexColor = true; beadMat.opacityVertexColorChannel = 'a';
        beadMat.blendType = BLEND_ADDITIVEALPHA; beadMat.depthWrite = false; beadMat.cull = CULLFACE_NONE;
    }
    beadMat.update();
    const beads = T.spring.beads.map((b) => ({ e: find(b.node), path: b.path_xyz_scale })).filter((b) => b.e) as Array<{ e: Entity; path: number[][] }>;
    for (const b of beads) for (const mi of meshesOf(b.e)) { mi.material = beadMat; mi.castShadows = false; }
    for (const b of beads) b.e.enabled = false;
    const beadCards = cardBatch('spring.bead-cards', Math.max(1, beads.length), beadMat, 123);
    const beadBuf = new Float32Array(Math.max(1, beads.length) * 6);

    // ---------------------------------------------------------------- mist and spray: soft round cards turned to the camera,
    // one batch, sorted far to near when refreshed; lit by the sun's colour (midday's look unchanged, dawn's warmer)
    const mistMat = new StandardMaterial();
    mistMat.useLighting = false; mistMat.diffuse.set(0, 0, 0); mistMat.emissive.set(0.93, 0.95, 0.97); mistMat.emissiveIntensity = 0.92;
    mistMat.opacityMap = brokenTex;      // ?puff=round: v8's plain round fade, to compare
    mistMat.opacityMapChannel = 'a'; mistMat.opacityVertexColor = true; mistMat.opacityVertexColorChannel = 'a'; mistMat.opacity = 1;
    mistMat.emissiveVertexColor = true; mistMat.emissiveVertexColorChannel = 'rgb';      // the big banks' darker, cooler undersides
    mistMat.blendType = BLEND_NORMAL; mistMat.depthWrite = false; mistMat.cull = CULLFACE_NONE; mistMat.update();
    for (const p of T.mist) { const e = find(p.node); if (e) e.enabled = false; }      // the copy's single cards: the batch draws them
    const mist = T.mist.map((p, i) => ({ p, i }));
    const spray = (T.spray ?? []);
    // v13: the drops thrown up where falling water lands (water-spray.ts), moved on the game clock and drawn after the mist
    const sprayDrops = T.spray_drops ? bindSpray(device, root, T.spray_drops, { bucket: 121, keep: (l) => withWindmill || l.fall !== 'water.mill.wheel' }) : null;
    let sunTint: number[] | undefined;
    // v8 round 2 (the spray judge): the rim mist at twice v8's strength (no dawn view showed it at all)
    const MIST_STRENGTH = { full: 0.45, thin: 0.25, faint: 0.15 };
    const sprayGain = 1, mistGain = 1;
    const MF = T.mist_fall;      // v13 (piece 6): the long fall's own line, for its mist (the companion JSON)
    // v13 (job water v13b, stage 02b): its hug, flare, lift and floor (see the companion JSON's mist_fall)
    const HUG = MF?.hug, FLARE = MF?.flare, LIFT = MF?.lift, FLOOR = MF?.floor;
    const MIST_TOP = LIFT ? 152 : 255;
    if (LIFT) { mistMat.emissiveIntensity = 0.92 * 255 / 152; mistMat.update(); }
    // the band is too small to read past 40-60 m (30-45 on the iPad look); the plume carries the far view
    const sprayFade = T.spray_fade ?? (tier === 'low' ? { band: [30, 45] as [number, number], plume: [60, 90] as [number, number] } : { band: [40, 60] as [number, number], plume: [90, 140] as [number, number] });
    const SPRAY_PEAK = { thin: 0.3, faint: 0.3 * 0.6 };
    const nCards = Math.max(1, mist.length + spray.length);
    const mistCards = puffBatch('mist.batch', nCards, mistMat, 120);       // after all the water: the band lies over the falls' feet
    const cardBuf = new Float32Array(nCards * CARD), sortBuf = new Float32Array(nCards * CARD), dist = new Float32Array(nCards);
    const order = Array.from({ length: nCards }, (_, i) => i);
    const dayN = (() => { const c = DAY_AIR.sunColour; const m = Math.max(c[0], c[1], c[2]); return [c[0] / m, c[1] / m, c[2] / m]; })();
    const sunLight = (sky.sun as Entity).light;

    const camPos = new Vec3(), lastRotation = new Quat();
    const minInterval = 1 / (tier === 'low' ? 20 : 30);
    const minTurnDot = Math.cos(0.5 * Math.PI / 360); // a half-degree camera turn
    let lastTime = NaN;
    return (s: number): void => {
        if (!root.enabled) return;
        flowFrame(device, cam.camera!.fov);     // v11: how much one pixel covers, so far ripples fade before they flicker
        wheelWater?.();      // v13: the wheel's water follows the wheel's node (it does nothing while the angle is unchanged)
        // The tint can change while time and the camera are frozen (for example, a jump from midday to dawn).
        if (sunLight) {
            const c = sunLight.color, mx = Math.max(c.r, c.g, c.b, 1e-6);
            const r = 0.93 * (1 + c.r / mx) / (1 + dayN[0]!);
            const g = 0.95 * (1 + c.g / mx) / (1 + dayN[1]!);
            const b = 0.97 * (1 + c.b / mx) / (1 + dayN[2]!);
            sunTint = [r / 0.93, g / 0.95, b / 0.97];      // v13: the same tint for the spray drops
            const old = mistMat.emissive;
            if (Math.max(Math.abs(r - old.r), Math.abs(g - old.g), Math.abs(b - old.b)) >= 1 / 1024) {
                old.set(r, g, b);
                mistMat.update();
            }
        }
        sprayDrops?.(s, cam, (sky.sun as Entity).up, sunTint);      // v13: every frame (the drops fly on the game clock), before the cards' gate below
        const position = cam.getPosition(), rotation = cam.getRotation();
        if (Math.abs(s - lastTime) + 1e-8 < minInterval && camPos.distanceSq(position) < 0.12 ** 2 &&
            Math.abs(lastRotation.dot(rotation)) > minTurnDot) return;
        lastTime = s;
        camPos.copy(position); lastRotation.copy(rotation);
        // the mist and the spray: one list of cards (see puffBatch)
        let n = 0;
        for (const m of mist) {
            // a slow drift, breath and turn, each puff on its own beat; it fades out as the camera comes within ~2.5 radii
            const ph = m.i * 1.618, r = m.p.radius;
            const breath = 1 + 0.07 * Math.sin(s * 0.55 + ph);
            const mv = m.p.move;
            const t = mv ? ((s / mv.period + mv.phase) % 1 + 1) % 1 : 0.5;
            const env = mv ? 1.2 * smooth(0, 0.25, t) * (1 - smooth(0.6, 1, t)) : 1;
            // (bow: how far the loop's middle stands off the straight line between its ends, so a long ride down a fall follows the fall's arc)
            const bw = mv?.bow ? -(2 * t - 1) * (2 * t - 1) : 0;      // the card's own place is the loop's middle, on the sheet's arc: its ends stand back from the straight line by bow
            const x = m.p.pos[0] + (mv ? mv.by[0] * (t - 0.5) + (mv.bow ? mv.bow[0] * bw : 0) : 0) + 0.12 * r * Math.sin(s * 0.21 + ph), y = m.p.pos[1] + (mv ? mv.by[1] * (t - 0.5) + (mv.bow ? mv.bow[1] * bw : 0) : 0) + 0.08 * r * Math.sin(s * 0.33 + ph * 2.1), z = m.p.pos[2] + (mv ? mv.by[2] * (t - 0.5) + (mv.bow ? mv.bow[2] * bw : 0) : 0) + 0.12 * r * Math.cos(s * 0.17 + ph);
            // (v13b, piece 6: "soft round puffs with no straight edges, judged from every camera") a fall's own mist (role drop) lies
            // along the fall, in front of its water: the card stands on the fall's own line at its height (the side file's
            // mist_fall), is turned about that line toward the camera, is never nearer the water's front than `clear`, and is
            // narrower as the camera comes round to the fall's side (the mist is a layer on the water, `thick` of its half-width
            // deep). So no part of a card is behind the water or in the cliff, where the depth test cut it along a straight line.
            // Seen along the fall's own line (from right above it) such a card is a sliver: it fades out
            let cx = x, cz = z, cw = r * breath, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, graze = 1;
            let more = 1, fw = 1, lop = 1, shade = m.p.shade ?? 0, fl0 = -1e9, fl1 = 0;      // (job water v13b, stage 02b)
            // In the cloud bank the bottom corners crossed the cloud surface.
            // Fade on the same world-height interval on the two sides of that contact.
            if (FLOOR && m.p.role === 'bank') { fl0 = -119; fl1 = 10; shade = -0.66; }
            if (MF && m.p.role === 'brink') {
                // Seen against sky the upper puff must disappear at the crest.
                more = 0.16 * smooth(0.0, 0.85, MF.lip - y + r * 0.42);
                fl0 = MF.lip - 10; fl1 = 1;
            }
            if (MF && m.p.role === 'drop') {
                const F = MF.front, last = F.length - 1, ox = MF.out[0], oz = MF.out[1];
                const hq = (MF.lip - y) / MF.step;
                const hf = Math.max(0, Math.min(last - 1e-3, hq)), i0 = Math.floor(hf);
                const fr = F[i0]! + (F[i0 + 1]! - F[i0]!) * (hf - i0);      // the water's front at the card's height: metres out from the lip
                const hs = Math.max(1, Math.min(last - 1 - 1e-3, hq)), j0 = Math.floor(hs);
                const s0 = (F[j0 + 1]! - F[j0 - 1]!) / (2 * MF.step), s1 = (F[j0 + 2]! - F[j0]!) / (2 * MF.step);
                const sl = s0 + (s1 - s0) * (hs - j0), q1 = Math.hypot(1, sl);      // its lean there: metres out a metre down
                // (job water v13b, stage 02b) toward the fall's foot the mist flares, wider and stronger, and is lifted toward a neutral
                // white; under `floor` it fades out
                const deep = MF.lip - y;
                if (FLARE) { const f = smooth(FLARE.from, FLARE.to, deep); fw = 1 + (FLARE.wide - 1) * f; more = 1 + (FLARE.more - 1) * f; }      // fw: wider as seen from the fall's front only
                if (LIFT) shade = -LIFT.by * smooth(LIFT.from, LIFT.to, deep);
                if (FLOOR) { fl0 = FLOOR[0]!; fl1 = FLOOR[1]!; }
                // (stage 02b) hug: the card's middle, the puff's densest part, may come within `hug` of its half-width of the water's
                // front (it was `thick`); seen from the fall's side its inner half is that narrow and its outer half `wide` of it
                // Use a shallow cross section at grazing angles. Keep the dense
                // centre next to the sheet and the two sides close in width.
                const depthScale = HUG === undefined ? 1 : 0.089;
                const th = (HUG ?? MF.thick) * cw * depthScale;
                let c = ((x - MF.c0[0]) * ox + (z - MF.c0[1]) * oz - fr) / q1;      // how far in front of the water the card's middle is
                if (HUG !== undefined || c < th + MF.clear) { const d = (th + MF.clear - c) * q1; cx += ox * d; cz += oz * d; c = th + MF.clear; }
                bx = -ox * sl / q1; by = 1 / q1; bz = -oz * sl / q1;      // up: along the fall
                const nx = ox / q1, ny = sl / q1, nz = oz / q1;      // out of the water's front
                let vx = camPos.x - cx, vy = camPos.y - y, vz = camPos.z - cz;
                const vl = Math.hypot(vx, vy, vz) || 1, vu = vx * bx + vy * by + vz * bz;
                vx -= vu * bx; vy -= vu * by; vz -= vu * bz;
                const pl = Math.hypot(vx, vy, vz);
                if (pl < 1e-3 * vl) { vx = nx; vy = ny; vz = nz; } else { vx /= pl; vy /= pl; vz /= pl; }
                ax = by * vz - bz * vy; ay = bz * vx - bx * vz; az = bx * vy - by * vx;      // right: across the fall's line, square to the eye
                // A tilted billboard pinches the inner half of a puff at
                // oblique views. Lay it in the tangent plane until the
                // camera turns side on. Keep a soft, wider outside then.
                const viewAcross = Math.abs(ax * nx + ay * ny + az * nz);
                const turn = smooth(0.62, 0.96, viewAcross);
                const signX = ax * oz - az * ox < 0 ? -1 : 1;
                const acrossX = signX * oz, acrossZ = -signX * ox;
                ax = acrossX + (ax - acrossX) * turn;
                az = acrossZ + (az - acrossZ) * turn;
                ay *= turn;
                const inv = 1 / Math.max(1e-6, Math.hypot(ax, ay, az));
                ax *= inv; ay *= inv; az *= inv;
                const an = ax * nx + ay * ny + az * nz, sp = Math.abs(an);
                const face = cw * cw * fw * fw * (1 - sp * sp);
                const win = Math.min(Math.sqrt(face + th * th * sp * sp), (c - MF.clear) / Math.max(sp, 1e-4));
                const wd = (MF.wide ?? 1) * 0.31, wout = HUG === undefined ? win : Math.sqrt(face + wd * wd * cw * cw * sp * sp);
                if (an >= 0) { cw = wout; lop = win / wout; } else { cw = win; lop = wout / win; }      // the right half is the outer one when the card's right axis points out of the water
                graze = smooth(0.05, 0.25, pl / vl);
                const frontView = 1 - smooth(0.64, 0.99, viewAcross);
                // Retain the original r <= .85 transparent texture rim.
                // Normal-strength droplets are thin (.25), with a 1.2
                // envelope. Keep the diagnostic 3x setting independent.
                more *= (0.20 + 0.80 * frontView) * (0.36 + 0.64 * smooth(51, 77, deep));
                more = Math.min(1.78, more);
                more *= smooth(0, 2.5, deep - r * Math.max(0.6, m.p.squash));
            }
            const dd = Math.hypot(cx - camPos.x, y - camPos.y, cz - camPos.z);
            const a = (m.p.faint ? MIST_STRENGTH.faint : m.p.thin ? MIST_STRENGTH.thin : MIST_STRENGTH.full) * mistGain * env * graze * more * smooth(0.8 * r, 2.5 * r, dd);
            cardBuf.set([cx, y, cz, cw, r * breath * Math.max(0.6, m.p.squash), a, ph + s * 0.02 * (m.i % 2 ? 1 : -1), m.i & 3, shade, fl0, fl1, ax, ay, az, bx, by, bz, lop], n * CARD);
            n++;
        }
        for (const p of spray) {
            // each puff is thrown up fast and hangs (rise, growth and drift eased out), holds its strength to about a third
            // of its loop, then fades; it fades where it meets the water, close to the camera and far off (the spray
            // judge's numbers). Data without a layer keeps v8's loop.
            const plume = p.layer === 'plume';
            const t = ((s / p.period + p.phase) % 1 + 1) % 1;
            const tin = plume ? 0.2 : 0.1, hold = plume ? 0.4 : 0.35;
            const env = p.layer ? (t < tin ? t / tin : t < hold ? 1 : Math.pow(1 - (t - hold) / (1 - hold), 1.5)) : (t < 0.2 ? t / 0.2 : Math.pow((1 - t) / 0.8, 1.4));
            const e = p.layer ? 1 - (1 - t) * (1 - t) : t;
            const g0 = p.layer ? (plume ? 0.7 : 0.6) : 0.55, g1 = p.layer ? 1.4 : 1.3;
            const r = p.radius * (g0 + (g1 - g0) * e);
            const x = p.pos[0] + (p.drift?.[0] ?? 0) * e, y = p.pos[1] + p.rise * e, z = p.pos[2] + (p.drift?.[1] ?? 0) * e;
            const dd = Math.hypot(x - camPos.x, y - camPos.y, z - camPos.z);
            const far = plume ? sprayFade.plume : sprayFade.band;
            const peak = p.peak ?? (p.thin ? SPRAY_PEAK.thin : SPRAY_PEAK.faint);
            // PROPOSAL (v8f3): a puff fades out by 4 m from the eye (2 m to 4 m; was r to 3r), so none fills the frame of
            // a child standing at a fall's foot (the v8e2 judge: the plume read as a wall in close-fall-foot)
            const a = env * peak * sprayGain * (1 - smooth(far[0], far[1], dd)) * smooth(Math.max(r, 2), Math.max(3 * r, 4), dd);
            cardBuf.set([x, y, z, r, r * (p.squash ?? 1), a, p.phase * 6.283 + s * (plume ? 0.1 : 0.22) * (p.phase > 0.5 ? 1 : -1), Math.floor(p.phase * 7) & 3, 0, p.floor ?? -1e9, p.fade ?? (plume ? 0.6 : (p.squash ? 0.12 : 0.3)), 0, 0, 0, 0, 0, 0, 0], n * CARD);
            n++;
        }
        for (let i = 0; i < n; i++) { const dx = cardBuf[i * CARD]! - camPos.x, dy = cardBuf[i * CARD + 1]! - camPos.y, dz = cardBuf[i * CARD + 2]! - camPos.z; dist[i] = dx * dx + dy * dy + dz * dz; }
        order.length = n; for (let i = 0; i < n; i++) order[i] = i;
        order.sort((a, b) => dist[b]! - dist[a]!);
        for (let i = 0; i < n; i++) sortBuf.set(cardBuf.subarray(order[i]! * CARD, order[i]! * CARD + CARD), i * CARD);
        mistCards.write(sortBuf, n);
        const L = T.spring.loop_seconds;
        const u = ((s % L) + L) % L / L;
        let nb = 0;
        for (const b of beads) {
            const pn = b.path.length; const f = u * pn; const i0 = Math.floor(f) % pn; const i1 = (i0 + 1) % pn; const t = f - Math.floor(f);
            const a = b.path[i0]!, c = b.path[i1]!;
            // a bead that has faded out starts again at the floor: no glide back down
            const jump = Math.abs(c[1]! - a[1]!) > 0.6;
            const k = jump ? 0 : t;
            const x = a[0]! + (c[0]! - a[0]!) * k, y = a[1]! + (c[1]! - a[1]!) * k, z = a[2]! + (c[2]! - a[2]!) * k;
            const sc = jump ? 0.0001 : Math.max(0.0001, a[3]! + (c[3]! - a[3]!) * k);
            // the card: 3.5 x the bead's radius (its halo); strength follows its size, so a fading bead dims as it shrinks
            beadBuf.set([x, y, z, sc * 3.5, sc * 3.5, Math.min(1, sc / 0.03)], nb * 6); nb++;
        }
        beadCards.write(beadBuf, nb);
        if (glowMat) {
            const intensity = 0.5 * (0.85 + 0.15 * Math.sin(s * 1.3));
            if (Math.abs(intensity - glowMat.emissiveIntensity) >= 1 / 1024) {
                glowMat.emissiveIntensity = intensity;
                glowMat.update();
            }
        }
    };
}
