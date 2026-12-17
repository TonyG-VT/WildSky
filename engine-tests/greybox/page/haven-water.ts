// Water lane v11. The locked GLB supplies its meshes and the companion JSON supplies their flow and animation.
// v11: the body pieces' ripples ride the current stored in the mesh (water-flow.ts). The v11 GLBs, the v11
// companion JSON and water-flow.ts are one set: v10's files hold something else in the vertex colour's alpha.
// v12: every fall pours (water-pour.ts), from numbers stored at the fall's points and in the companion JSON's "pour".
// The v12 GLBs, the v12 companion JSON, water-pour.ts, water-flow.ts and water-plus.ts are one set.
// v13: mill spills follow the passing boards (water-wheel.ts), drops are thrown up where falling water lands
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
import { spillAngles, bindWheelWater, evenWheelShade, type WheelData } from './water-wheel.ts';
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
        // On these four shelves the downstream overlay intersects the
        // surface in a one-pixel line. Keep the animated landing foam
        // and its wet outer edge as the single layer above each pool.
        const shelfTrail = /^water[.]foam[.][0-3][.]trail$/.test(w.node);
        const visible = w.node !== T.wheel?.ring && !shelfTrail && (!w.hidden || (withWindmill && w.requires_pair === 'windmill-v2'));
        node.enabled = visible;
        if (!visible) continue;
        const meshes = meshesOf(node);
        if (w.node === 'water.mill.flume-pour' && meshes[0]) {
            // One cross-section across the mouth, swept along a free jet.
            // The clock runs along t (flight time), so the reflections stretch
            // as the surface accelerates. Keep the same span right to the board.
            const origin = node.getPosition();
            const sheet = new Mesh(device);
            const xyz: number[] = [], normals: number[] = [], uv: number[] = [], rgba: number[] = [], indices: number[] = [];
            const rows = 20;
            for (let i = 0; i <= rows; i++) {
                const t = i / rows;
                const fall = 0.462 * t * t;
                const slope = 0.924 * t / 0.91, ny = 1 / Math.sqrt(1 + slope * slope);
                const centre = -81.075 + 0.056 * t;
                for (const u of [0, 1]) {
                    xyz.push(centre + (1.31 + 0.078 * t) * (u - 0.5) - origin.x,
                        19.015 - fall - origin.y, -47.275 + 0.91 * t - origin.z);
                    normals.push(0, ny, slope * ny);
                    uv.push(t, u);
                    rgba.push(255, 255, 0, 255);
                }
                const a = 2 * i;
                if (i < rows) indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
            }
            sheet.setPositions(xyz);
            sheet.setNormals(normals);
            sheet.setUvs(0, uv);
            sheet.setUvs(1, uv);
            sheet.setColors32(rgba);
            sheet.setIndices(indices);
            sheet.update(PRIMITIVE_TRIANGLES);
            meshes[0].mesh = sheet;
        }
        const look = { ...WATER_LOOK[w.kind], ...w.look };
        const { material } = water.add(w.kind, meshes, () => ({
            x: w.flow[0], z: w.flow[1], centre: w.centre, rim: w.rim, drop: w.drop
        }),look);
        const isWhite = Boolean(w.white) || /^water\.(foam|lite\.foam)/.test(w.node);
        const curtain = w.node === 'water.fall.8.tongues' || w.node === 'water.lite.falls';
        for (const mesh of meshes) mesh.drawBucket = 127 - (w.layer ?? 0);
        if (w.kind === 'fall') {
            material.depthWrite = !w.pour?.spray;      // v12: the spray strips at the falls' feet write no depth (they would cut holes in what is drawn behind them)
            if (w.node === 'water.mill.flume-pour') {
                // Composite the clear jet over the wet first blade without
                // cutting a hard depth edge into the passing water.
                meshes[0]!.drawBucket = 124;
                material.depthWrite = false;
            }
            material.setParameter('aw_waterSheen',[0.6,0.78,0,0]);
        }
        if (w.sheen) material.setParameter('aw_waterSheen',[w.sheen[0]!,w.sheen[1]!,0,0]);
        // v12: every fall pours, with its own numbers from the companion JSON (this replaces v10's ribbons on the big fall).
        // applyPour updates the material.
        if (w.kind === 'fall' && w.pour) applyPour(device, material, w.pour, w.node === 'water.mill.flume-pour');
        else if (isWhite || curtain) applyPlus(material,w.kind,w.sheen,isWhite ? WHITE_LOOK_PLUS : undefined,
            [1,0.62,curtain ? 1 : 0,0], w.white_v13);
        // v11: streams, pools and still water move along their stored current. `ripple_life` must be passed on,
        // or the ledge pools streak; the last number is the piece's own water height. applyFlow updates the material.
        // v12: `ripple_streak` too (the flume's ripples, drawn out along its fast current so they do not flash).
        else if (w.kind !== 'fall') applyFlow(material, w.kind, { rings: w.rings, centre: w.centre, life: w.ripple_life, streak: w.ripple_streak, edge: bankEdge && w.node.endsWith('.tail')
                ? [0.085, 0.38, bankEdge[2]!, Math.max(0.052, bankEdge[3]!)] : bankEdge },
            meshes[0]?.aabb.center.y ?? 0);
        else material.update();
    }

    // v13: the mill wheel's water. Whoever owns the wheel turns its node (main.ts); water-wheel.ts reads the angle off the node,
    // so this must be bound while the wheel is at rest, and the frame function called after the wheel has been turned.
    let wheelWater: (() => number) | null = null;
    const WD = T.wheel;
    const impactSlots = WD ? spillAngles(WD).length + 2 : 0;
    if (withWindmill && WD && wheel) {
        evenWheelShade(wheel);      // the mill model's baked shade would travel round the rim with the wheel (a near-black smear)
        wheelWater = bindWheelWater(device, root, wheel, find(WD.ring), WD, (mi) => {
            const piece = water.add('fall', [mi], () => ({ x: WD.flow[0], z: WD.flow[1], rim: WD.rim, drop: WD.drop }),
                WD.look ? { ...WATER_LOOK.fall, ...WD.look } as WaterLook : undefined);
            piece.material.setParameter('aw_waterSheen', [0.6, 0.78, 0, 0]);
            mi.drawBucket = 127 - (WD.layer ?? 0);
            applyPour(device, piece.material, WD.pour as PourOptions);
        }, tier === 'low');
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
                    const A = Math.round(255 * al[j]! * topFade), dk = Math.max(0, shade) * (1 - (v + 1) / 2), lf = Math.max(0, -shade - (shade < -1 ? 1 : 0));
                    // A lift below -1 flags the airborne edge layer. Give
                    // this fine spray a little more skylight than direct sun.
                    const air = shade < -1 ? 1 : 0;
                    // (job water v13b, stage 02b) every card's white is drawn at MIST_TOP of 255 and the material that much brighter, so it is
                    // as it was; a card whose shade is under nothing is lifted that far above it, toward a neutral white
                    const R = Math.round(MIST_TOP * (1 - 0.34 * dk) + (255 - MIST_TOP) * lf - 34 * air), G = Math.round(MIST_TOP * (1 - 0.3 * dk) + (250 - MIST_TOP) * lf - 19 * air), B = Math.round(MIST_TOP * (1 - 0.22 * dk) + (243 - MIST_TOP) * lf + 30 * air);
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
    // Additional travelling spray shares the impact batch and its cool light.
    const nFall = tier === 'low' ? 120 : 180;
    const nCore = tier === 'low' ? 24 : 36;
    const nLip = tier === 'low' ? 42 : 76, nFoot = tier === 'low' ? 44 : 68, nSplash = tier === 'low' ? 10 : 16;
    // One froth ridge and a fan of drops for every fixed landing.
    const nCards = Math.max(1, mist.length + spray.length + nLip + (tier === 'low' ? 92 : 152) + impactSlots * 9 + 24 + 2*nSplash + 4*(WD?.boards.length ?? 0));
    const mistCards = puffBatch('mist.batch', nCards, mistMat, 120);       // after all the water: the band lies over the falls' feet
    const cardBuf = new Float32Array(nCards * CARD), sortBuf = new Float32Array(nCards * CARD), dist = new Float32Array(nCards);
    // The impact consists of unlit sky-white droplets. The scene's
    // yellow cloud haze would tint them twice here. Keep this treatment
    // local to the spray, with the same depth test and floor as the mist.
    const impactMat = mistMat.clone();
    impactMat.useFog = false;
    impactMat.emissive.set(0.866, 0.952, 1.027);
    impactMat.emissiveIntensity = 1.274;
    impactMat.update();
    const billows = puffBatch('mist.impact', nFoot + nCore + nFall, impactMat, 120);
    const impactBuf = new Float32Array((nFoot + nCore + nFall) * CARD);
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
        const wheelTurn = wheelWater?.() ?? 0;      // v13: read the current angle for contact foam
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
            if (FLOOR && m.p.role === 'bank') {
                fl0 = -150; fl1 = 5; shade = -0.54;
                more = 0.55 * (1 - 0.98*smooth(51,145,Math.hypot(x-camPos.x,y-camPos.y,z-camPos.z))); cw *= 1.04;
            }
            if (MF && m.p.role === 'brink') {
                // Seen against sky the upper puff must disappear at the crest.
                more = 0.081 * smooth(0.0, 0.85, MF.lip - y + r * 0.42);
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
                // Stagger the billows at the foot rather than stacking
                // their bright centres on a common axis.
                const spread = smooth(44, 108, deep);
                const shift = spread * r * 0.40 * Math.sin(ph + 0.28 * s);
                cx -= oz * shift; cz += ox * shift;
                more = Math.min(1.78, more) * (1 - 0.57 * spread) * (1 - 0.999*smooth(19,54,deep)*smooth(50,145,Math.hypot(x-camPos.x,y-camPos.y,z-camPos.z)));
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
        // One shared batch for the edge mist, flying water at the
        // brink and the short-lived splashes on the active boards.
        // Project each jet's velocity onto the camera plane. Its narrow
        // axis stays perpendicular to the trajectory, even from the side.
        const right = cam.right, up = cam.up;
        const spindrift = (x: number, y: number, z: number, vx: number, vy: number, vz: number,
                           width: number, alpha: number, i: number): void => {
            const dx = vx * right.x + vy * right.y + vz * right.z;
            const dy = vx * up.x + vy * up.y + vz * up.z;
            const speed = Math.hypot(dx, dy), len = Math.max(speed, 0.001);
            const co = dy / len, sn = dx / len;
            const off = n++ * CARD;
            cardBuf.set([x, y, z, width, width * Math.min(3.6, 1.32 + speed * 0.57),
                alpha, i * 1.7, i & 3, -0.95, -1e9, 0,
                co * right.x - sn * up.x, co * right.y - sn * up.y, co * right.z - sn * up.z,
                sn * right.x + co * up.x, sn * right.y + co * up.y, sn * right.z + co * up.z, 1], off);
        };
        if (MF) {
            const [ox, oz] = MF.out, [x0, z0] = MF.c0;
            const distLip = Math.hypot(camPos.x - x0, camPos.y - MF.lip, camPos.z - z0);
            // Water peeling from the outside edges of the crest. A
            // periodic emitter uses absolute game time, including rewind.
            for (let i = 0; i < nLip; i++) {
                const seed = hash2(i, 7), sign = (i & 1) ? 1 : -1;
                const age = (s / (0.56 + 0.39 * seed) + hash2(i, 21)) % 1;
                const dt = age * (0.56 + 0.39 * seed);
                const vy = 0.11 + 0.74 * hash2(i, 8);
                const vw = sign * (0.22 + 0.57 * hash2(i, 12));
                const vf = 1.66 + 1.29 * hash2(i, 20);
                const h = sign * (0.71 + 1.11 * hash2(i, 3)) + vw * dt;
                const q = 0.43 + vf * dt;
                const env = smooth(0, 0.13, age) * (1 - smooth(0.54, 1, age));
                const w = (0.044 + 0.105 * seed) * (0.76 + 0.69 * smooth(30, 150, distLip));
                spindrift(x0 + ox * q - oz * h, MF.lip - 0.32 + vy * dt - 3.8 * dt * dt, z0 + oz * q + ox * h,
                    ox * vf - oz * vw, vy - 7.6 * dt, oz * vf + ox * vw, w, env * 0.62, i);
            }
            // The landing is the measured cloud plane. Spread mist to
            // both sides with a rising, drifting, non-synchronous envelope.
            const front = MF.front[MF.front.length - 1]!;
            // At a distance many transparent lobes project to the same
            // pixel. Retire the broad overlaps before they merge into a disc.
            const farMist = smooth(51,145,Math.hypot(camPos.x-x0,camPos.y+148,camPos.z-z0));
            for (let i = 0; i < nFoot; i++) {
                const seed = hash2(i, 43), sign = (i & 1) ? 1 : -1;
                // Integrate the expanding diameter, in metres per second.
                // This keeps the centre moving one local width each second
                // even as the mist spreads. Wrap with zero opacity and slope.
                // Spread the lower third across the cloud contact. These
                // low rolls cross the waterline behind the existing arcs.
                const ground = i % 3 === 0;
                const high = !ground && i % 6 >= 4;
                const life = 1.94 + 0.90 * seed;
                const age = (s / life + hash2(i, 4)) % 1;
                const start = 3.14 + 1.53 * seed;
                const gain = (high ? 4.7 : 5.3) * age;
                const stretch = high ? 0.90 : 1.15;
                const drift = 2 * stretch * life * age * (start + 0.5 * gain);
                const h = ground ? sign * (-6.2 + 0.84 * drift + 3.2 * seed)
                    : sign * (hash2(i, 9) * 7.0 - 5.5 + 0.74 * drift);
                const q = ground ? front + 0.55 + 1.29 * (start + gain) : front + 1.8 + 2.5 * hash2(i, 22) + age * 2.3;
                const lift = high ? 28 + 17 * hash2(i, 5) : 7 + 13 * hash2(i, 5);
                const y = ground ? -148.18 + 0.67 * seed + 0.28 * age : -149.4 + 2.8 * seed + lift * (1.45 * age - 0.45 * age * age);
                const r = start + gain;
                const near = smooth(0.8*r, 3.3*r, Math.hypot(camPos.x-x0, camPos.z-z0, camPos.y-y));
                const density = (tier === 'low' ? 0.99 : 0.84) * (high ? 0.78 : 1);
                // Keep lateral travel. Shade the outer wisps as they
                // drift into the cloud, leaving grey intervals between ropes.
                const a = near * density * (1 - farMist * (ground ? 0.975 : 0.997)) * (ground ? 1.14 : 0.67) * smooth(0,0.24,age) * (1 - smooth(0.51,1,age));
                // Shallow eddies run along the cloud top. A vertical
                // card here would be cut across by the opaque sea.
                if (ground) {
                    // The film lying flat on the cloud carries less
                    // projected thickness looking down than at grazing angles.
                    const height = Math.max(camPos.y - y, 0);
                    const tilt = height / Math.max(1, Math.hypot(camPos.x - x0, camPos.z - z0, height));
                    const thin = smooth(0.285, 0.52, tilt);
                    const width = 1.93 - thin * (0.95 - 0.64 * seed);
                    const baseQ = q + thin * (front + 1.8 + 3.5 * seed - q);
                    const baseY = y + thin * (2.6 * seed + 2.7 * age);
                    impactBuf.set([x0 + ox*baseQ - oz*h, baseY, z0 + oz*baseQ + ox*h, r*width, r*(1.27 - 0.30*thin), a*(1 - 0.88*thin),
                        i + 0.31*s*sign, i&3, -0.71, -1e9, 0, -oz,0,ox,ox,-0.14,oz,1], i*CARD);
                    continue;
                }
                impactBuf.set([x0 + ox*q - oz*h, y, z0 + oz*q + ox*h, r*stretch, r*(high ? 1.83 : 1.19), a*(0.32+0.68*smooth(0.0,7.0,Math.abs(h))),
                    i + 0.44*s*sign, i & 3, -0.32-0.21*seed, -150, 3.1, 0,0,0,0,0,0,1], i * CARD);
            }
            // Dense spray at the interface. Fast, rising inner lobes
            // overlap the outward plumes, with new water at the centre.
            // Place them ahead of the sheet to avoid a clipped back half.
            for (let i = 0; i < nCore; ++i) {
                const seed = hash2(i, 101), sign = i % 2 ? 1 : -1;
                const life = 1.38 + 0.77 * seed;
                const age = (s / life + hash2(i, 102)) % 1;
                const radius = (2.75 + 2.06 * hash2(i, 103)) * (1 + 0.86 * age);
                const h = (hash2(i,104) - 0.5) * 16 + sign * age * (2.7 + 4.2 * seed);
                // The lowest fragments carry forward into the shallow eddies.
                const lowRoll = 1 - smooth(0.04, 0.35, hash2(i,105));
                const q = front + 1.2 + 1.5 * age + lowRoll * (1.6 + age * 4.6);
                // Seed the upper third in the breaking sheet so the
                // transition is already white before it enters the cloud.
                const base = -151.3 + 27.3 * hash2(i,105);
                const y = base + age * (17.4 + 13.5 * hash2(i,106));
                const density = (tier === 'low' ? 0.96 : 0.82) * smooth(0,0.22,age) * (1-smooth(0.54,1,age));
                const near = smooth(radius, 3.0*radius, Math.hypot(camPos.x-x0,camPos.z-z0,camPos.y-y));
                impactBuf.set([x0 + ox*q - oz*h, y, z0 + oz*q + ox*h, radius*(1.0 + lowRoll*1.13), radius*(1.43+0.75*seed + 0.46*lowRoll),
                    (0.60 - 0.595*farMist)*density*near*(0.15 + 0.85*smooth(2.3, 8.9, Math.abs(h))), seed*6.28+0.32*s*sign, i&3, -0.58-0.26*seed, -150, 3.1, -oz,0,ox,0,1,0,1], (nFoot+i)*CARD);
            }
            // Entrain air along the lower sheet, well above the rising
            // impact spray. Distribute staggered releases across its face.
            // Each ribbon widens as it falls and drifts away from the centre.
            // The same front samples that place the veil keep it behind the
            // spray. Tangent axes prevent the sheet cutting a camera-facing quad.
            for (let i = 0; i < nFall; ++i) {
                const seed = hash2(i, 171), side = i % 2 ? 1 : -1;
                const life = 1.52 + 0.72 * seed;
                const age = (s / life + hash2(i, 172)) % 1;
                const dt = life * age;
                const start = 40 + 93 * (Math.floor(i / 2) + hash2(i, 173)) / (nFall / 2);
                const depth = start + dt * (8.4 + 3.9 * hash2(i, 174));
                const fan = smooth(42, 138, depth);
                const at = Math.min(MF.front.length - 1.001, depth / MF.step);
                const j = Math.floor(at);
                const q = MF.front[j]! + (MF.front[j+1]! - MF.front[j]!) * (at - j) + 0.83 + 2.1 * age;
                const u = hash2(i, 175);
                // A scattered fringe of thinner mist softens the transition
                // to the cloud field. No common radius or end height.
                const fringe = smooth(0.54, 0.95, u) * smooth(40, 80, depth);
                const r = (3.86 + 2.32 * seed + 2.82 * fan + 4.7 * fringe) * (0.84 + 0.53 * age);
                const h = side * ((u - 0.29) * (12.8 + 8.3 * fan + 6.5 * fringe) + dt * (1.53 + fan * (1.8 + 2.7 * u)));
                const curl = smooth(112, 142, depth) * smooth(0.44, 0.86, u);
                const spreadX = (h + side * curl * age * (4 + 8 * seed)) * (1 - 0.52*farMist);
                const x = x0 + ox*q - oz*spreadX, z = z0 + oz*q + ox*spreadX;
                const y = MF.lip - depth + curl * (2.1 + 4.9 * seed);
                const near = smooth(4.5*r, 7.3*r, Math.hypot(camPos.x-x,camPos.y-y,camPos.z-z));
                const alive = smooth(0,0.18,age) * (1 - smooth(0.62,1,age));
                // Break up the common leading edge. Different columns
                // begin scattering at different depths and lose their
                // streaks gradually as they spread out into the spray.
                const onset = 23 + 12 * hash2(i, 179);
                const fade = smooth(onset, onset + 35 + 7 * seed, depth);
                // Keep the centre legible through the spray. The outer
                // half breaks away first. The core meets it at impact.
                const outside = smooth(3.0, 13.0, Math.abs(h));
                const landing = smooth(109, 144, depth + 10 * seed);
                const density = (1 - 0.999*farMist) * fade * (tier === 'low' ? 0.67 : 0.47) *
                    (0.13 + 0.87 * Math.max(0.42*landing, outside * 0.90));
                const lean = side * (0.074 + 0.30 * fan + 0.19 * fringe) * (0.71 + 0.57 * u);
                impactBuf.set([x,y,z,r*(0.40 + 0.33*u + 0.33*landing + 0.68*curl),r*(2.98 - 1.42*fan - 0.6*curl), near*alive*density*(1 - 0.30 * fan * seed)*(1 - 0.55 * fringe),
                    seed*6.28 + side*0.41*s, i&3, -0.38 - 0.25*seed, -150, 4,
                    -oz,0,ox,oz*lean,1,-ox*lean,1], (nFoot+nCore+i)*CARD);
            }
            billows.write(impactBuf, nFoot + nCore + nFall);
            // Release spray from the two wetted edges. The flight starts
            // on the same unequal banks of the fan used by the bake.
            // Wide vapour catches up with the thinner falling threads.
            const lowMist = tier === 'low';
            // Along the fall, face the sheet. The sheet writes depth even
            // where nearly clear, so a camera-facing quad can slice into
            // its front. Spin the fine strands in this tangent plane.
            const eyeDot = ((camPos.x - x0) * ox + (camPos.z - z0) * oz - 8.9) /
                Math.max(1, Math.hypot(camPos.x - x0 - 8.9 * ox, camPos.z - z0 - 8.9 * oz));
            const show = smooth(-0.07, 0.33, eyeDot);
            const count = lowMist ? 92 : 152;
            for (let i = 0; i < count; i++) {
                const sign = i % 2 ? 1 : -1;
                const vapor = i % 4 < 2;
                const u = (Math.floor(i / 4) + hash2(i, 72)) / (count / 4);
                const seed = hash2(i, 73);
                const start = vapor ? 9 + 121 * u : 3 + 104 * u;
                const life = (vapor ? 2.9 : 1.55) * (0.94 + 0.34 * seed);
                const age = (s / life + hash2(i, 74)) % 1;
                const dt = age * life;
                const down = (vapor ? 4.2 : 12.8) + 3.2 * hash2(i, 75);
                const deep = start + dt * down;
                const spread = smooth(7, 86, deep);
                const fan = 1 + 0.49 * smooth(4, 62, deep);
                const half = (3.4 + 3.19 * (1 - Math.exp(-((deep / 9.3) ** 2.84))) +
                    0.58 * (1 - Math.exp(-deep / 60))) * fan;
                const reach = sign < 0 ? 1 + 0.05 * Math.sin(deep / 7 + 1) + 0.03 * Math.sin(deep / 2.7 + 2)
                    : 1 + 0.05 * Math.sin(deep / 8.3 + 4) + 0.03 * Math.sin(deep / 3.1 + 0.5);
                const wind = (0.67 + 0.98 * hash2(i, 76)) * (0.49 + spread);
                const h = sign * (half * reach * (0.79 + 0.12 * seed) + wind * dt);
                const at = Math.min(MF.front.length - 1.001, deep / MF.step);
                const j = Math.floor(at);
                const q = MF.front[j]! + (MF.front[j+1]! - MF.front[j]!) * (at - j) + 0.40 + 0.69 * age + (1 - spread) * 0.72;
                const x = x0 + ox * q - oz * h, z = z0 + oz * q + ox * h;
                const y = MF.lip - deep;
                const r = (vapor ? 1.8 + 4.6 * age : 0.73 + 1.23 * age) * (0.77 + seed * 0.52) * (0.73 + 0.55 * spread);
                const near = smooth(1.6 * r, 4 * r, Math.hypot(x - camPos.x, y - camPos.y, z - camPos.z));
                const amount = show * near * smooth(0, 0.30, age) * (1 - smooth(0.54, 1, age))
                    * (1 - smooth(122, 145, deep)) * (lowMist ? 1.33 : 1);
                if (vapor) {
                    cardBuf.set([x, y, z, r, r * (1.45 + 0.65 * seed), amount * (0.24 + 0.26 * spread) * (1 - 0.999*farMist*(0.85+0.15*spread)),
                        6.2 * seed + s * 0.21 * sign, i & 3, -1.58, -150, 8, -oz, 0, ox, 0, 1, 0, 1], n++ * CARD);
                } else {
                    const length = Math.hypot(wind, down);
                    const co = down / length, sn = sign * wind / length;
                    cardBuf.set([x, y, z, r, r * (2.9 + 0.7 * seed), amount * (0.37 + 0.20 * seed) * (1 - 0.996*farMist*smooth(11,37,deep)),
                        i * 1.7, i & 3, -1.78, -1e9, 0, -oz * co, sn, ox * co,
                        oz * sn, co, -ox * sn, 1], n++ * CARD);
                }
            }
        }
        if (WD && wheelWater) {
            const [cx, cy, cz] = WD.pivot;
            const close = 1 - smooth(26, 64, Math.hypot(cx - camPos.x, cy - camPos.y, cz - camPos.z));
            // Where the last fall lands: a low mist breathing over the race, and torn streaks thrown up out of it.
            // The foam itself lies in the wheel's own mesh. Down the race is (0.59, 0, -0.807).
            if (close > 0) for (let k = 0; k < 9; ++k) {
                const seed = hash2(k, 221), beat = (s/(2.9+1.3*seed)+hash2(k,223)) % 1;
                const wide = 0.41+0.26*seed, along = -0.58+0.215*k+0.15*(hash2(k,225)-0.5)+0.18*beat;
                const over = Math.max(-0.78+0.62*hash2(k,226), -0.90-0.728*(along-wide));
                cardBuf.set([cx+0.20+0.59*along+0.81*over, WD.foot+0.15+0.26*beat, cz+3.05-0.807*along+0.59*over,
                    wide, 0.29+0.21*beat, close*smooth(0,0.34,beat)*(1-smooth(0.55,1,beat))*(0.38+0.13*seed)*(1-0.24*smooth(0.42,1.45,along)),
                    0.5*(seed-0.5)+0.2*beat, k&3, -0.6, WD.foot+0.01, 0.22, 0.59, 0, -0.807, 0, 1, 0, 1], n++ * CARD);
            }
            if (close > 0) for (let k = 0; k < 20; ++k) {
                const seed = hash2(k, 241), life = 0.34+0.26*seed, beat = s/life+hash2(k,243);
                const age = beat % 1, dt = age*life, go = Math.floor(beat) % 97;
                const along = -0.40+1.00*hash2(k,245+go), up0 = 4.9*life*(0.85+0.6*hash2(k,346+go)), out = 0.35+1.1*along;
                const over = -0.55+0.50*hash2(k,145+go);
                const vx = 0.59*out+0.9*(hash2(k,447+go)-0.5), vz = -0.807*out+0.9*(hash2(k,548+go)-0.5);
                spindrift(cx+0.20+0.59*along+0.81*over+vx*dt, WD.foot+0.08+up0*dt-4.9*dt*dt, cz+3.05-0.807*along+0.59*over+vz*dt,
                    vx, up0-9.8*dt, vz, 0.012+0.017*(1-seed), close*0.85*smooth(0,0.12,age)*(1-smooth(0.35,0.85,9.8*dt/up0)), k+241);
            }
            if (close > 0) for (let k = 2*nSplash; k < 3*nSplash; ++k) {
                const seed = hash2(k, 221), life = 0.24 + 0.35 * seed;
                const age = (s / life + hash2(k, 223)) % 1, dt = age*life;
                const a = hash2(k, 225) * 6.2832, vx = 0.39 + Math.cos(a)*0.86, vz = -0.34 + Math.sin(a)*0.83;
                const vy = 4.9*life, x = cx + 0.17 + (hash2(k,226)-0.5)*0.87;
                spindrift(x+vx*dt,WD.foot+0.046+vy*dt-4.9*dt*dt,cz+3.04+vz*dt,
                    vx,vy-9.8*dt,vz,0.012+0.014*(1-seed),
                    close*0.28*smooth(0,0.11,age)*(1-smooth(0.55,1,age)),k+179);
            }
            // Trailing droplets separate from the two outside edges
            // of the final fall, striking the white water at different times.
            if (close > 0) for (let k = 0; k < nSplash; ++k) {
                const seed = hash2(k, 232), sign = k%2 ? 1 : -1;
                const start = cy - 1.29 - seed*0.52;
                const vy = -0.91 - seed*0.67;
                const life = (vy + Math.sqrt(vy*vy + 19.6*(start-WD.foot)))/9.8;
                const age = (s/life + hash2(k,234))%1, dt = age*life;
                const vx = sign*0.68*hash2(k,235), vz = -0.43 - 0.33*seed;
                spindrift(cx+0.10+sign*0.58+vx*dt,start+vy*dt-4.9*dt*dt,
                    cz+3.28-sign*0.16+vz*dt,vx,vy-9.8*dt,vz,0.013+0.013*seed,
                    close*0.26*smooth(0,0.18,age)*(1-smooth(0.85,1,age)),k+318);
            }
            // Carry the small impact plume at the receiving paddle.
            // A stationary row of plumes would cross the air between pours.
            if (close > 0) for (let b = 0; b < WD.boards.length; b++) {
                const turn = (WD.boards[b]! + wheelTurn) % 360;
                if (turn < 8 || turn >= 107) continue;
                const theta = turn * Math.PI / 180;
                const wet = close * smooth(10,35,turn) * (1-smooth(94,107,turn));
                const previous = WD.boards[(b+WD.boards.length-1)%WD.boards.length]!;
                const angle = (turn-(WD.boards[b]!-previous+360)%360)*Math.PI/180;
                const sn = Math.sin(angle), cs = Math.cos(angle), nextSin = Math.sin(theta);
                const r = WD.board ?? WD.lip;
                const reach = 0.465*(1-smooth(32,81,angle*180/Math.PI))+0.115*sn;
                const waterZ = cz + Math.min((r+0.123)*sn+reach*cs,(r+0.131)*nextSin)
                    + 0.192*smooth(82,101,angle*180/Math.PI) + Math.max(0,nextSin-sn)*r*0.3224;
                const waterY = cy+r*Math.cos(theta)+0.079*nextSin;
                // A few torn drops leave each landing. The froth itself is part of the wheel mesh.
                for (let k = 6; k < 10; k++) {
                    const i = b * nSplash + k, seed = hash2(i, 15), rate = 2.3 + 1.2 * seed;
                    const beat = s * rate + hash2(i, 2), age = beat % 1, dt = age / rate, go = Math.floor(beat) % 97;
                    const vx = (hash2(i, 101 + go) - 0.5) * 0.9, vz = 0.19 + 0.45 * hash2(i, 228 + go), vy = 0.55 + 0.75 * seed;
                    spindrift(cx + 1.5 * (hash2(i, 317 + go) - 0.5) + vx*dt, waterY + 0.05 + vy*dt - 4.5*dt*dt, waterZ + 0.03 + vz*dt,
                        vx, vy - 9*dt, vz, 0.008 + 0.010*seed, 0.42 * wet * smooth(0,0.16,age) * (1 - smooth(0.5,1,age)) * smooth(0.3,1.0,Math.hypot(vx,vy-9*dt,vz)), i);
                }
            }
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
