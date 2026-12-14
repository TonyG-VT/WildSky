// Highwind Haven on the game's WebGPU stage. The locked place files supply
// their own surfaces, plant density, animated water and movement collision.
//   node node_modules/vite/bin/vite.js build --config engine-tests/greybox/vite.config.ts
// window.__grey drives it (run.mjs takes the pictures, film.mjs the films). Address switches:
//   ?time=dawn|day|0..1   the time of day (default day)      ?tier=high|low   the game's tier (default high)
//         or by story time: dawn, midday, afternoon, golden-hour, dusk
//   ?still=1              the clock moves only when a check steps it
//   ?hide=a,b             leave parts out (sky, sea, water, grass, trees, people, ferry; drawn: the finished built pieces
//                         back to their grey stand-ins), for costing
//   ?clouds=0|none|xN     the drifting cloud shadows off (0), left out of the shaders entirely (none), or their map read
//                         N times a pixel (xN): the last two only for pricing them (tools/cost-ab.mjs)
//   ?drawn-url=PATH       (checks) draw that file in place of a finished piece's game copy, to compare the two
import {
    Color, Entity, Mat4, MeshInstance, Quat, StandardMaterial, Vec3, Asset, type ContainerResource, type RenderComponent
} from 'playcanvas';
import { pipelinesAside } from '../../../src/stage/pipelines.ts';
import { GameClock } from '../../../library/rh-game-clock/index.ts';
import { startStage, type StartedStage } from '../../../src/stage/stage.ts';
import { worldContainerHandler } from '../../../src/world/texture-filtering.ts';
import { createSky, type Sky } from '../../../src/world/sky/sky.ts';
import type { AirRecord } from '../../../src/world/sky/look.ts';
import { isTimeName, type TimeName } from '../../../src/world/sky/times.ts';
import { Water } from '../../../src/world/water/index.ts';
import { bindHavenWater, useRiverStones } from './haven-water.ts';
import { Plants } from './plants.ts';
import { springTreeGrowth, type GrowthNode } from './spring-tree.ts';
import { markersForTier } from './terrain-markers.ts';
import { plantAside } from '../../../src/game/morning/grass-aside.ts';
import { inSlices } from '../../../src/stage/slices.ts';
import { firstLook } from '../../../src/stage/first-look.ts';
import { applyIslandLook } from './island-look.mjs';
import { groundDataOf, Grass, GRASS_TIERS } from '../../../src/world/grass/index.ts';
import { installHavenGL } from '../../../src/game/morning/haven-gl.mjs';
import { ferryMotion, FERRY, BOARD_MARKS, HORN_PULL_DIRECTION, ferryBoard } from '../src/ferry.mjs';
import { HILL, MILL, TOWER, BEA } from '../src/layout.mjs';
import { sunsetGroundMap } from './sunset-ground.ts';
import layout from '../../../art/3d/greybox/layout.json';
import builtPieces from '../data/built-pieces.json';
import groundModels from '../data/ground-models.json';
import { GreySim, STEP, WHEEL_DEGREES_PER_SECOND } from '../src/world.mjs';
import { Bot } from '../src/route.mjs';
import { readGlb } from '../../movement/src/ammo-world.mjs';
import { FollowCamera } from '../../movement/src/camera.mjs';

type V3 = [number, number, number];
type Motion = ReturnType<typeof ferryMotion>;
const q = new URLSearchParams(location.search);
const tier: 'high' | 'low' = q.get('tier') === 'low' ? 'low' : 'high';
const still = q.get('still') === '1';
const hidden = new Set((q.get('hide') ?? '').split(',').filter(Boolean));
const timeArg = q.get('time');
const timeName: TimeName | null = timeArg === 'day' ? 'midday' : isTimeName(timeArg) ? timeArg : null;
const startTime = timeArg === 'dawn' ? 0 : timeArg === 'day' || timeArg === null || timeName !== null ? 1 : Math.max(0, Math.min(1, Number(timeArg) || 0));
const cloudsArg = q.get('clouds');

const errors: string[] = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String((e.reason as Error)?.message ?? e.reason)));
const hook: Record<string, unknown> = { ready: false, errors, info: {}, frames: 0 };
(window as unknown as { __grey: unknown }).__grey = hook;
const fail = (text: string): void => {
    const m = document.getElementById('msg')!;
    m.textContent = text;
    m.style.display = 'flex';
    hook['failed'] = text;
};
const capEl = document.getElementById('cap')!;

function loadContainerAsset(stage: StartedStage, url: string, contents?: ArrayBuffer): Promise<Asset> {
    return new Promise((resolve, reject) => {
        const asset = new Asset(url, 'container', contents ? { url, contents } : { url });
        stage.app.assets.add(asset);
        asset.once('load', () => resolve(asset));
        asset.once('error', (e: unknown) => { stage.app.assets.remove(asset); reject(new Error(`${url}: ${String(e)}`)); });
        stage.app.assets.load(asset);
    });
}

async function loadContainer(stage: StartedStage, url: string, contents?: ArrayBuffer): Promise<ContainerResource> {
    return (await loadContainerAsset(stage, url, contents)).resource as ContainerResource;
}

const hideCollision = (n: Entity): void => {
    for (const c of n.children as Entity[]) {
        if (c.name.endsWith('.collision')) c.enabled = false;
        hideCollision(c);
    }
};

/** Every mesh instance under an entity. */
function meshesOf(e: Entity): MeshInstance[] {
    const out: MeshInstance[] = [];
    for (const r of e.findComponents('render') as RenderComponent[]) out.push(...r.meshInstances);
    return out;
}

let heightProbe: ((x: number, z: number) => number) | null = null;
/** The ground's height under a point, once the ground is read (the cards are placed after it). */
const heightAtLater = (p: V3) => (): number => (heightProbe ? heightProbe(p[0], p[2]) : 0);

async function main(): Promise<void> {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    const graphics = q.get('graphics') === 'webgl2' ? 'webgl2' : 'webgpu';
    if (graphics === 'webgpu' && !(navigator as Navigator & { gpu?: unknown }).gpu) { fail('This page needs WebGPU: open it in current Chrome or Safari.'); return; }
    const clock = new GameClock({ onError: (err: unknown) => errors.push(`clock: ${String(err)}`) });
    let stage: StartedStage;
    try {
        stage = await startStage(canvas, clock, {
            graphics, still, maxPixelRatio: 1, base: import.meta.env.DEV ? '/' : './', containerHandler: worldContainerHandler(tier),
            onDeviceFailed: (why) => fail(`The graphics device failed: ${why}`),
            onError: (m) => errors.push(m)
        });
    } catch (err) {
        fail(`${graphics} did not start: ${err instanceof Error ? err.message : String(err)}`);
        return;
    }
    const { app, device } = stage;
    const cam = stage.camera;
    cam.camera!.fov = 50;
    cam.camera!.nearClip = 0.1;
    hook['info'] = { deviceType: device.deviceType, isWebGPU: !!device.isWebGPU, tier, still, hidden: [...hidden] };

    // ------------------------------------------------------------------------------ the light and the air
    const coverOpening = q.get('opening') === '1' && q.get('walk') !== '1';
    const mount = () => createSky(stage, clock, {
        tier, timeOfDay: startTime, frame: q.get('frame') !== '0', cloudShadows: cloudsArg !== 'none',
        cloudShadeRepeat: /^x\d+$/.test(cloudsArg ?? '') ? Number(cloudsArg!.slice(1)) : 1, onError: (m) => errors.push(m)
    });
    // The first show bakes the sky light. Wait for its programs and re-bake the real
    // atlas just as mountGame does. A placeholder must never supply the final light.
    const sky: Sky = coverOpening ? await pipelinesAside(stage, async () => {
        const first = await mount();
        first.show();
        first.hide();
        return first;
    }, { passes: true, smooth: true }) : await mount();
    if (coverOpening) sky.light.remake();
    if (timeName) sky.setTime(timeName);
    if (cloudsArg === '0') sky.setCloudShadows(false);
    sky.show();
    if (hidden.has('sky')) sky.root.enabled = false;
    if (hidden.has('sea')) for (const e of sky.root.find((n) => /^aw-sky-sea/.test(n.name)) as Entity[]) e.enabled = false;

    // Loading each model into the active camera builds shaders for incomplete scenery.
    // Keep only the UI layer until the opening materials, shadows and lighting are final.
    const drawnLayers = cam.camera!.layers.slice();
    if (coverOpening) cam.camera!.layers = [4];

    // ---------------------------------------------------------------------------------- the grey box itself
    const ferryUrl = `/engine-tests/greybox/library/aw-haven-ferry/ferry-${tier}.glb`;
    const [havenRes, ferryRes] = await Promise.all([
        loadContainer(stage, '/art/3d/greybox/haven-runtime.glb'),
        loadContainer(stage, ferryUrl)
    ]);
    const haven = havenRes.instantiateRenderEntity();
    hideCollision(haven);
    app.root.addChild(haven);
    sky.addWorldMaterials(haven);
    const spots = markersForTier(haven, builtPieces, tier);
    const ferry = ferryRes.instantiateRenderEntity();
    hideCollision(ferry);
    app.root.addChild(ferry);
    sky.addWorldMaterials(ferry);
    // Renderless children. Keep hull points in ferry space so the simulation,
    // contact debug views and both display tiers use exactly the same frame.
    const hulls = ferryBoard().map(part => {
        const node = new Entity(part.name);
        node.tags.add('ferry-hull', part.tag);
        Object.assign(node, { ferryPart: part });
        ferry.addChild(node);
        return { node, part };
    });
    for (const [name, p] of Object.entries(BOARD_MARKS)) {
        const node = new Entity(name);
        node.setLocalPosition(p[0]!, p[1]!, p[2]!);
        if (name === 'horn.pull') Object.assign(node, { pullDirection: new Vec3(...HORN_PULL_DIRECTION) });
        ferry.addChild(node);
    }
    const atMark = (name: keyof typeof BOARD_MARKS): V3 => {
        const p = ferry.findByName(name)!.getPosition();
        return [p.x, p.y, p.z];
    };
    if (hidden.has('ferry')) ferry.enabled = false;
    // Both hinges are exported in their open berth pose. Keep their individual
    // local rotations so switching shots never accumulates a turn.
    const gateLeaves = ['ferry.gate', 'ferry.gate.fore'].map(name => {
        const leaf = ferry.findByName(name);
        if (!leaf) throw new Error(`Missing ${name} in ${ferryUrl}`);
        return { leaf, open: leaf.getLocalRotation().clone() };
    });
    const overCabin = ferry.find((e) => /^ferry\.(helm|balloon|tether|wheel)/.test(e.name) && !e.name.endsWith('.collision')) as Entity[];
    const showOverCabin = (on: boolean): void => { for (const e of overCabin) e.enabled = on; };
    type Drawn = { place: string; lane: string; high: string; low: string | null; replaces: string[]; replacedGrey: number; open?: { node: string; deg: number } };
    const drawnInfo: { id: string; lane: string; url: string; ms: number; meshes: number; hiddenGrey: number }[] = [];
    const installed = new Map<string, Entity>();
    const companions = new Map<string, string>();
    let barrelModel: ReturnType<typeof readGlb>;
    let plants: Plants | undefined;
    const replacedPrefixes = new Set<string>();
    const plantHide = new Set(hidden);
    if (hidden.has('trees')) { plantHide.add('plants-trees'); plantHide.add('plants-far'); }
    for (const [id, bp] of Object.entries((layout as { built_pieces: Record<string, { drawn?: Drawn }> }).built_pieces)) {
        const d = bp.drawn;
        if (!d) continue;
        if (coverOpening) await stage.frames.nextFrame();
        const t0 = performance.now();
        const file = tier === 'low' && d.low ? d.low : d.high;
        const original = '/engine-tests/greybox/' + file;
        const replacement = groundModels[file as keyof typeof groundModels];
        const displayUrl = replacement ? '/' + replacement.path : original;
        const waterDir = '/art/3d/greybox/water-v13/';
        const url = d.lane === 'water' ? waterDir + (tier === 'low' ? 'water-game-lite-v13.glb' : 'water-game-v13.glb')
            : (d.lane === 'bakery' && q.get('drawn-url')) || displayUrl;
        // The ground release supplies geometry only. Its companion data stays with the locked originals.
        companions.set(d.lane, d.lane === 'water' ? waterDir : original.slice(0, original.lastIndexOf('/') + 1));
        let piece: Entity;
        if (d.lane === 'plants') {
            plants = await Plants.load(app, { version: parseInt(builtPieces.pieces['aw-haven-plants'].version, 10), placedUrl: url, tier, base: url.slice(0, url.lastIndexOf('/') + 1), hide: plantHide, seats: builtPieces.collision.islandTiers[tier] }, u => loadContainer(stage, u));
            piece = new Entity('plants');
            for (const root of plants.roots) piece.addChild(root);
        } else {
            let bytes: ArrayBuffer | undefined;
            if (d.lane === 'barrel') {
                const response = await fetch(url);
                if (!response.ok) throw new Error('Missing dock barrel');
                bytes = await response.arrayBuffer();
                barrelModel = readGlb(bytes);
            }
            const res = await loadContainer(stage, url, bytes);
            piece = res.instantiateRenderEntity();
            if (d.lane === 'water') {
                const stones = await loadContainer(stage, displayUrl);
                useRiverStones(piece, stones.instantiateRenderEntity(), tier);
            }
            if (d.lane === 'spring-tree') {
                const source = res as ContainerResource & { data: { gltf: { nodes: GrowthNode[] } } };
                hook['springTree'] = springTreeGrowth(piece, source.data.gltf.nodes);
            }
            hideCollision(piece);
        }
        // Blender can put the world transform on the top node itself. Move a
        // separate parent to the layout marker and keep that authored pose.
        const display = new Entity(`drawn.${id}`);
        display.addChild(piece);
        piece = display;
        app.root.addChild(display);
        const anchor = haven.findByName(d.place) as Entity | null;
        if (!anchor) throw new Error(`Missing placement ${d.place} for ${id}`);
        piece.setPosition(anchor.getPosition());
        piece.setRotation(anchor.getRotation());
        installed.set(d.lane, piece);
        if (d.open) {
            const leaf = piece.findByName(d.open.node) as Entity | null;
            if (!leaf) throw new Error(`${id} has no ${d.open.node}`);
            leaf.rotateLocal(0, d.open.deg, 0);
        }
        if (d.lane === 'spring-tree') {
            const spring = piece.findByName('AWST_YoungSpring');
            if (!spring) throw new Error('Missing the spring tree root');
            spring.translate(0, builtPieces.collision.islandTiers[tier].treeOffsets.AWST_YoungSpring, 0);
        }
        for (const prefix of d.replaces) replacedPrefixes.add(prefix);
        piece.enabled = !hidden.has('drawn') && !hidden.has(d.lane);
        drawnInfo.push({ id, lane: d.lane, url, ms: Math.round(performance.now() - t0), meshes: meshesOf(piece).length, hiddenGrey: d.replacedGrey });
    }

    let comparison: { entity: Entity; asset: Asset } | null = null;
    let switching = Promise.resolve();
    function showGreyComparison(on: boolean): Promise<void> {
        // Serialize requests from the cost tool so a slow comparison load cannot undo a later switch.
        const next = switching.then(async () => {
            if (on && !comparison) {
                const asset = await loadContainerAsset(stage, '/art/3d/greybox/haven-greybox.glb');
                const entity = (asset.resource as ContainerResource).instantiateRenderEntity();
                for (const r of entity.findComponents('render') as RenderComponent[]) {
                    const name = r.entity.name;
                    r.enabled = !name.endsWith('.collision') && [...replacedPrefixes].some(prefix => name.startsWith(prefix));
                }
                haven.addChild(entity);
                sky.addWorldMaterials(entity);
                comparison = { entity, asset };
            } else if (!on && comparison) {
                comparison.entity.destroy();
                comparison.asset.unload();
                app.assets.remove(comparison.asset);
                comparison = null;
            }
            for (const [lane, piece] of installed) piece.enabled = !on && !hidden.has(lane);
        });
        switching = next.catch(() => {});
        return next;
    }
    if (hidden.has('drawn')) await showGreyComparison(true);
    hook['drawn'] = drawnInfo;
    hook['plants'] = () => plants?.stats();
    const requiredNode = (lane: string, name: string): Entity => {
        const e = installed.get(lane)?.findByName(name) as Entity | null;
        if (!e) throw new Error(`Missing ${lane} node ${name}`);
        return e;
    };
    const sails = requiredNode('windmill', 'windmill_sails');
    const wheel = requiredNode('windmill', 'windmill_wheel');
    let liveSim: InstanceType<typeof GreySim> | undefined, recordedWheelTime: number | undefined;
    const sailsRest = sails.getLocalRotation().clone(), wheelRest = wheel.getLocalRotation().clone();
    const spin = new Quat();

    // a warm lamp in the ferry's cabin (as the passed cabin drawing has it)
    const cabinLamp = new Entity('cabin-lamp');
    cabinLamp.addComponent('light', { type: 'omni', color: new Color(1, 0.85, 0.6), intensity: 2.2, range: 6, castShadows: false });
    ferry.addChild(cabinLamp);
    cabinLamp.setLocalPosition(-4.6, FERRY.cabin.ceiling - 0.12, 0);

    // ------------------------------------------------------------------------------------------ the water
    const water = new Water(device);
    async function companion(lane: string, file: string) {
        const directory = companions.get(lane);
        if (!directory) throw new Error(`Missing world piece ${lane}`);
        const path = directory + file;
        const response = await fetch(path);
        if (!response.ok) throw new Error(`Missing world data ${path}`);
        return response.json();
    }
    const [bindings, porches, colours] = await Promise.all([
        companion('water', 'water-pieces-v13.json'), companion('island', 'porches-v19.json'), companion('island', 'grass-colours.json'),
    ]);
    const animateWater = bindHavenWater(stage, sky, water, installed.get('water')!, tier, bindings, installed.has('windmill'), wheel);
    // The square owns its well. The water lane supplies the river, pool and falls.
    const well = installed.get('square')?.find(n => /well.*water/i.test(n.name)) as Entity[];
    for (const e of well) if (e.render) water.add('still', e.render.meshInstances, () => ({ x: 1, z: 0 }));

    const island = installed.get('island')!;
    const ground = requiredNode('island', 'island.ground');
    const surfaces = groundDataOf(ground);
    if (!surfaces.length) throw new Error('The built island ground has no grass-density channel');
    const sunsetGround = sunsetGroundMap(surfaces);
    sky.light.line.setGround(sunsetGround.heights, sunsetGround.rect.sizeX, sunsetGround.rect.sizeZ, sunsetGround.rect);
    for (const mi of meshesOf(ground)) {
        const mat = mi.material as StandardMaterial;
        mat.diffuseVertexColor = false; // COLOR_0 stores coverage, not albedo
        mat.update();
    }
    const grass = hidden.has('grass') ? null : new Grass(app, { tier });
    const islandLook = applyIslandLook(island, grass, colours);
    if (grass) {
        const t0 = performance.now();
        const planted = await plantAside({ surfaces, porches, tier: GRASS_TIERS[tier], seed: 1, reportRemoved: true });
        const removed = planted.reduce((n, ground) => n + (ground.removed ?? 0), 0);
        const result = await inSlices(grass.plantSteps(surfaces, { planted }));
        grass.followSun(sky.sun);
        hook['grassPlant'] = { ms: Math.round(performance.now() - t0), blades: result.map(r => r.blades), porchBladesRemoved: removed, ...islandLook };
    }
    // As in loadHaven, translate Haven's chunks before the sky adds its leaf shaders.
    if (graphics === 'webgl2' && grass) {
        installHavenGL(device, app.root, grass);
        // The spring tree needs select even without grass's vertex helper.
        for (const rc of app.root.findComponents('render') as import('playcanvas').RenderComponent[]) {
            for (const mi of rc.meshInstances) {
                const gl = mi.material!.getShaderChunks('glsl');
                const end = gl.get('litUserMainEndVS');
                if (!end?.includes('awSpringLeaf = awSelect(')) continue;
                gl.set('litUserMainEndVS', end.replace(
                    'awSelect(0.0, 1.0, vertex_texCoord0.x > 0.50 && vertex_texCoord0.x < 0.989)',
                    '((vertex_texCoord0.x > 0.50 && vertex_texCoord0.x < 0.989) ? 1.0 : 0.0)'
                ));
                mi.material!.update();
            }
        }
    }
    for (const display of installed.values()) sky.addWorldMaterials(display);

    // ------------------------------------------------------------------------------------------- figures
    const mats = new Map<string, StandardMaterial>();
    const flat = (rgb: V3): StandardMaterial => {
        const k = rgb.join(',');
        let m = mats.get(k);
        if (!m) {
            m = new StandardMaterial();
            m.diffuse = new Color(rgb[0], rgb[1], rgb[2]);
            m.gloss = 0.25; m.useMetalness = false; m.specular = new Color(0.04, 0.04, 0.04);
            m.update();
            mats.set(k, m);
        }
        return m;
    };
    const figures: Entity[] = [];
    function figure(pos: V3, colour: V3 = [0.93, 0.55, 0.28], height = 1.25): Entity {
        const e = new Entity('figure');
        const body = new Entity('body');
        body.addComponent('render', { type: 'capsule', material: flat(colour), castShadows: true });
        body.setLocalScale(0.5, height / 2, 0.5);
        body.setLocalPosition(0, height / 2, 0);
        e.addChild(body);
        e.setPosition(pos[0], pos[1], pos[2]);
        app.root.addChild(e);
        figures.push(e);
        return e;
    }
    const CHILD: V3 = [0.93, 0.55, 0.28], PERSON: V3 = [0.36, 0.45, 0.62];
    const clearFigures = (): void => { for (const f of figures.splice(0)) f.destroy(); };
    function people(): void {
        if (hidden.has('people')) return;
        figure([2.6, 0, 0.6], PERSON, 1.10);
        figure(spots['bakery.plum']!.pos, PERSON, 1.6);
        figure(spots['square.bea']!.pos, PERSON, 1.6);
        figure([TOWER.c[0] + TOWER.w / 2 + 1.8, 0, TOWER.c[1] + 2.2], PERSON, 1.65);
        figure([(MILL.scaffold.x0 + MILL.scaffold.x1) / 2, HILL.h + MILL.scaffold.decks[1], MILL.c[1]], PERSON, 1.65);
    }

    // ---------------------------------------------------------------------------------- the ferry's pose
    function placeFerry(motion: Motion, t: number): void {
        const p = motion(t);
        ferry.setPosition(p.pos[0], p.pos[1], p.pos[2]);
        ferry.setRotation(p.rot[0], p.rot[1], p.rot[2], p.rot[3]);
        for (const { node, part } of hulls) {
            if (part.tag === 'gate') node.enabled = t < motion.arriveAt;
            if (part.tag === 'gate-open') node.enabled = t >= motion.arriveAt;
        }
        for (const { leaf, open } of gateLeaves) {
            leaf.setLocalRotation(t >= motion.arriveAt ? open : Quat.IDENTITY);
        }
    }
    const onFerry = (l: V3): V3 => { const m = ferry.getWorldTransform(); const v = new Vec3(); m.transformPoint(new Vec3(l[0], l[1], l[2]), v); return [v.x, v.y, v.z]; };
    const docked = ferryMotion({ docked: true });
    const sailing = ferryMotion({ start: 0, goAt: null, calm: true });

    // --------------------------------------------------------------------------------------- the pictures
    const look = (from: V3, to: V3, fov = 50): void => { cam.setPosition(from[0], from[1], from[2]); cam.lookAt(to[0], to[1], to[2]); cam.camera!.fov = fov; };
    /** The game's follow camera behind the child (the movement proof's rig: 3 m back, 2 m up, looking at 0.9 m over the feet, 57 degrees). */
    const behind = (at: V3, toward: V3, back = 3, up = 2, fov = 57): void => {
        const child = groundAt(at);
        const dx = toward[0] - child[0], dz = toward[2] - child[2], l = Math.hypot(dx, dz) || 1;
        look([child[0] - (dx / l) * back, child[1] + up, child[2] - (dz / l) * back], [child[0] + (dx / l) * 2.0, child[1] + 0.9 - 0.25, child[2] + (dz / l) * 2.0], fov);
    };
    type Shot = { caption: string; small?: string; ferry?: 'docked' | 'hold' | 'start'; child?: V3 | 'bow' | 'gangway' | 'cabin'; gale?: boolean; deckOff?: boolean; cam: () => void };
    const SHOTS: Record<string, Shot> = {
        'island-from-above': { caption: 'Highwind Haven from the sky: about 150 m across', small: 'the windmill\'s hill (north-west), the square and the clock tower, the roost corner, the dock with the ferry at its berth', ferry: 'docked', cam: () => look([95, 110, 120], [-42, -6, -2], 46) },
        'island-from-the-north-east': { caption: 'The water: from the spring by the mill along the north side, over the rim in one long fall', small: 'the hill is 12 m above the town', ferry: 'docked', cam: () => look([45, 70, -175], [-50, -18, -30], 44) },
        'the-way-in': { caption: 'The way in: off the ferry onto the pier, over the plank gap, up the crates, down the grassy bank', small: 'the roost beyond; the figure is a 1.25 m child', ferry: 'docked', child: [19.0, 0, 13.0], cam: () => look([38, 10.5, 24], [12, 0.6, 11.5], 46) },
        'the-plank-gap': { caption: 'The plank gap: a 0.8 m gap in the boardwalk over the notch, the spur and the pier behind', ferry: 'docked', child: [21.1, 0, 13.0], cam: () => look([22.8, 6.8, 17.6], [19.6, -1.2, 12.9], 50) },
        'the-crates-and-bank': { caption: 'The three crate steps (0.6 m each) up the rise, and the grassy bank to slide down on the far side', ferry: 'docked', child: [14.1, 1.2, 13.0], cam: () => look([20.5, 5.2, 7.2], [11.5, 0.6, 13.6], 52) },
        'the-roost-corner': { caption: 'Rafi\'s roost, Plum\'s bakery and its trellis, the long grass behind', ferry: 'docked', child: [0, 0, 2.2], cam: () => look([12, 13, 24], [-9, 0, -9], 50) },
        'the-bakery-trellis': { caption: 'The bakery\'s trellis up to the stone top where two Gearlings wait', ferry: 'docked', child: [-20.3, 0.03, -2.6], cam: () => look([-11.5, 5.0, 4.5], [-21.5, 2.2, -2.8], 50) },
        'the-square': { caption: 'The square: Bea\'s stall and her scale, two more stalls, the well, the clock tower beyond', ferry: 'docked', child: [-58, 0, 8], cam: () => look([-41, 12.5, 30], [-67, 1.5, 6], 50) },
        'the-clock-tower': { caption: 'Orin\'s clock tower: 30 m to the tip, its clocks 20.5 m up, its door shut', ferry: 'docked', child: [TOWER.c[0] + 6, 0, TOWER.c[1] + 1], cam: () => look([-56, 4.5, 26], [TOWER.c[0], 15, TOWER.c[1]], 52) },
        'the-windmill-hill': { caption: 'The windmill on its hill, 12 m above the town: the big water wheel, the spring above it, Mara\'s scaffold', ferry: 'docked', child: [-72, 0, -26], cam: () => look([-46, 26, -8], [-84, 13, -47], 48) },
        'the-mill-close': { caption: 'The mill (16 m), its 7 m wheel on the side facing the town, the spring on its mound behind, the channel', ferry: 'docked', child: [MILL.c[0] + 8.5, HILL.h, MILL.c[1] + 4.0], cam: () => look([-63, 21, -29], [-83, 15.5, -49], 52) },
        'the-fall': { caption: 'The channel reaches the north rim and the water falls over the edge into the open sky', ferry: 'docked', cam: () => look([-20.5, 7.5, -88], [-33.2, -12, -70.2], 55) },
        'the-ending-look': { caption: 'The last look, from the roost: the windmill on its hill, in sight over the town', ferry: 'docked', cam: () => look([1.5, 3.4, 7.5], [-86, 19, -48], 40) },
        'the-houses': { caption: 'Houses of the four kinds along the south lane (doors shut, windows lit)', ferry: 'docked', child: [-14, 0, 38], cam: () => look([0, 6, 30], [-30, 2.5, 40], 55) },
        'the-ferry-at-its-berth': { caption: 'Captain Gale\'s sky-ferry at its berth: its port side and gate to the pier, its bow toward the island', small: 'the balloon up and back, the rotors on their outriggers', ferry: 'docked', child: 'gangway', cam: () => look([46, 8.5, 25], [32, 3.2, 9.5], 50) },
        'the-ferry-sailing': { caption: 'The ferry flying bow first toward Highwind Haven', ferry: 'hold', child: 'bow', cam: () => { const c = onFerry([4, 5, -16]); const t = onFerry([-1, 3.5, 0]); look(c, t, 50); } },
        'the-view-from-the-bow': { caption: 'From the bow rail (the child\'s eyes, 1.15 m up): the way ahead is open', small: 'the ferry waits 95 m out until the names are traded, its bow to the island', ferry: 'hold', cam: () => { const c = onFerry([5.9, 1.15, 0]); const t = onFerry([60, -2, 0]); look(c, t, 60); } },
        'the-follow-camera-at-the-bow': { caption: 'The game\'s camera behind the child at the bow (3 m back, 2 m up): nothing overhead in the way', ferry: 'hold', child: 'bow', cam: () => { const c = onFerry([2.7, 2.0, 0]); const t = onFerry([5.7, 0.9, 0]); look(c, t, 57); } },
        'behind-gale': { caption: 'Where the opening shot starts: over Gale\'s shoulder at the wheel, the deck and the child at the bow ahead', small: 'the ferry at the start of its route, flying bow first toward the island far ahead', ferry: 'start', child: 'bow', gale: true, cam: () => { const c = onFerry([-5.9, FERRY.helm.top + 2.1, 1.25]); const t = onFerry([5.5, 0.4, -0.3]); look(c, t, 55); } },
        'the-cabin': { caption: 'The cabin under the back deck: 3.87 m long and 3.12 m across inside, 1.98 m to its ceiling', ferry: 'docked', child: 'cabin', cam: () => { const c = onFerry([-2.2, 1.7, -0.7]); const t = onFerry([-5.6, 0.6, 0.1]); look(c, t, 70); } },
        'the-cabin-from-above': { caption: 'The cabin from above, the back deck taken off: 3.87 m long and 3.12 m across inside', small: 'benches along both sides, the chart table at the back, the stove in the back corner, the door to the foredeck; the child is 1.15 m tall', ferry: 'docked', child: 'cabin', deckOff: true, cam: () => { const c = onFerry([-3.9, 9.0, 0]); const t = onFerry([-4.55, 0, 0]); look(c, t, 50); } },
        // ---- the light and air from the player's eye (the game's follow camera behind the child) and from afar
        'eye-roost': { caption: 'From the player\'s eye at the roost: the bakery, the long grass and the hill', ferry: 'docked', child: [1.2, 0, 3.2], cam: () => behind([1.2, 0, 3.2], [-14, 0, -12]) },
        'eye-roost-south': { caption: 'From the player\'s eye at the roost, out over the rim to the cloud sea', ferry: 'docked', child: [0, 0, 6.5], cam: () => behind([0, 0, 6.5], [6, 0, 40]) },
        'eye-long-grass': { caption: 'From the player\'s eye in the long grass', ferry: 'docked', child: [-1.5, 0, -16.5], cam: () => behind([-1.5, 0, -16.5], [-3, 0, -30]) },
        'eye-square': { caption: 'From the player\'s eye in the square: the clock tower', ferry: 'docked', child: [-56, 0, 14], cam: () => behind([-56, 0, 14], [TOWER.c[0], 0, TOWER.c[1]]) },
        'eye-channel': { caption: 'From the player\'s eye beside the channel', ferry: 'docked', child: [-57, 0, -50.5], cam: () => behind([-57, 0, -50.5], [-45, 0, -63]) },
        'eye-hill': { caption: 'From the player\'s eye on the windmill\'s hill, out over the rim', ferry: 'docked', child: [-76, 0, -56], cam: () => behind([-76, 0, -56], [-60, 0, -95]) },
        'eye-fall-rim': { caption: 'From the player\'s eye at the rim where the water goes over', ferry: 'docked', child: [-36.5, 0, -66.5], cam: () => behind([-36.5, 0, -66.5], [-24, 0, -80]) },
        'eye-bakery-yard': { caption: 'From the player\'s eye in the bakery\'s gate: the yard, the bread window and the door', ferry: 'docked', child: [-17.6, 0.03, 0.4], cam: () => behind([-17.6, 0.03, 0.4], [-22, 0.03, 0.6]) },
        'eye-bakery-inside': { caption: 'From the player\'s eye just inside the bakery (the indoor follow rig): the oven, the table, the shelves', ferry: 'docked', child: [-22.8, 0.15, 0.3], cam: () => behind([-22.8, 0.15, 0.3], [-25, 0.15, 0.3], 1.5, 1.65) },
        'eye-pier': { caption: 'From the player\'s eye on the pier, the way in ahead', ferry: 'docked', child: [27.5, 1.03, 13], cam: () => behind([27.5, 1.03, 13], [10, 1, 11]) },
        calib: { caption: 'Grey cards (albedo 0.35) in the sun, in shade, toward and away from the sun, and an overhang', ferry: 'docked', cam: () => look(calibCam.from, calibCam.to, 57) },
        'water-channel': { caption: 'The channel close: the water flowing toward the rim', ferry: 'docked', cam: () => look([-50.2, 7.2, -57.5], [-46.0, 3.6, -63.0], 55) },
        'water-spring': { caption: 'The spring on its mound, welling up', ferry: 'docked', cam: () => look([-77.0, 23.0, -68.0], layout.built_world.spring as V3, 55) },
        'water-well': { caption: 'The well in the square', ferry: 'docked', cam: () => look([-54.0, 2.3, 18.8], [-56, -0.5, 17], 55) },
        'water-fall-down': { caption: 'The fall from out in the air beside it', ferry: 'docked', cam: () => look([-12.0, -6.0, -96.0], [-30.0, -40, -73.2], 55) },
        'afar-approach': { caption: 'Highwind Haven from the ferry\'s way in, far out', ferry: 'hold', cam: () => look([150, 12, -40], [-40, 0, -10], 45) },
        'afar-below': { caption: 'The island from below its rim: the underside over the cloud sea', ferry: 'docked', cam: () => look([110, -60, 90], [-40, -50, -10], 50) }
    };
    hook['shots'] = Object.keys(SHOTS);
    hook['shot'] = (name: string): boolean => {
        recordedWheelTime = undefined;
        const S = SHOTS[name];
        if (!S) throw new Error(`no shot ${name}`);
        clearFigures();
        people();
        if (S.ferry === 'docked') placeFerry(docked, 0);
        else if (S.ferry === 'hold') placeFerry(sailing, sailing.holdAt + 5);
        else if (S.ferry === 'start') placeFerry(sailing, 0);
        showOverCabin(!S.deckOff);
        if (!S.deckOff) figure(atMark('gale.stand'), PERSON, 1.7);
        if (S.child === 'bow') figure(atMark('bow.stand'), CHILD, 1.15);
        else if (S.child === 'gangway') figure(onFerry([2.6, 0, -1.8]), CHILD, 1.15);
        else if (S.child === 'cabin') figure(onFerry([-4.3, 0, 0.2]), CHILD, 1.15);
        else if (Array.isArray(S.child)) figure(groundAt(S.child), CHILD);
        S.cam();
        capEl.innerHTML = `${S.caption}${S.small ? `<span class="small">${S.small}</span>` : ''}`;
        hook['current'] = name;
        return true;
    };
    hook['caption'] = (on: boolean): void => { capEl.style.display = on ? 'block' : 'none'; };
    /** Where world points fall on the screen (canvas pixels), or null for a point behind the camera's near plane:
     * for measuring a named surface (a building's front, a yard) in the pictures, inside its own outline. */
    hook['project'] = (pts: number[][]): ([number, number] | null)[] => {
        const v = new Vec3(), sc = new Vec3();
        const at = cam.getPosition(), fwd = cam.forward;
        return pts.map((p) => {
            v.set(p[0]!, p[1]!, p[2]!);
            const ahead = (v.x - at.x) * fwd.x + (v.y - at.y) * fwd.y + (v.z - at.z) * fwd.z;
            if (ahead < cam.camera!.nearClip) return null;
            cam.camera!.worldToScreen(v, sc);
            return [sc.x, sc.y];
        });
    };
    /**
     * One of the art director's cameras (~/ai-runs/art-director/world/cameras.json), so its views are judged in the
     * game's own light: given in Blender's frame (X east, Y north = -z here, Z up). "free": a position, a point looked
     * at and a lens; "follow": a child standing there facing a way, with the follow camera's back, up and look-up.
     */
    hook['view'] = (v: { name: string; kind: string; pos?: number[]; look?: number[]; vfov?: number; child?: number[]; face?: number[]; ground?: boolean; indoor?: boolean; what?: string },
        outdoor: { back: number; up: number; look_up: number; vfov: number }, indoorRig?: { back: number; up: number; look_up: number; vfov: number }): boolean => {
        // an indoor view takes the game's indoor follow rig (closer and higher), when the cameras file gives one
        const follow = v.indoor && indoorRig ? indoorRig : outdoor;
        const g = (b: number[]): V3 => [b[0]!, b[2]!, -b[1]!];

        clearFigures();
        people();
        placeFerry(docked, 0);
        showOverCabin(true);
        figure(atMark('gale.stand'), PERSON, 1.7);
        if (v.kind === 'free') {
            look(g(v.pos!), g(v.look!), v.vfov ?? 50);
        } else {
            const at = g(v.child!);
            const child = v.ground ? groundAt([at[0], 0, at[2]]) : at;
            const fx = v.face![0]!, fz = -v.face![1]!;
            const l = Math.hypot(fx, fz) || 1;
            figure(child, CHILD);
            look([child[0] - (fx / l) * follow.back, child[1] + follow.up, child[2] - (fz / l) * follow.back], [child[0], child[1] + follow.look_up, child[2]], follow.vfov);
        }
        capEl.innerHTML = `${v.name}<span class="small">${v.what ?? ''}</span>`;
        hook['current'] = v.name;
        return true;
    };

    /** A point put down on whatever is under it (the ground or a deck), by the drawn meshes' boxes: rough, for figures. */
    function groundAt(p: V3): V3 {
        if (p[1] !== 0) return p;
        const h = heightAt(p[0], p[2]);
        return [p[0], h ?? 0, p[2]];
    }

    // ------------------------------------------------------------------- grey cards, for measuring the light
    // A photographer's grey card set (albedo 0.35, matte), out on the open lawn east of the roost: lying flat in
    // the sun, lying flat in a block's shadow, standing toward the sun, standing away from it, and an overhang's
    // underside. The look's light is tuned until these measure like the passed frames (look.ts).
    const cardRoot = new Entity('calib-cards');
    app.root.addChild(cardRoot);
    const greyCard = new StandardMaterial();
    greyCard.diffuse = new Color(Math.pow(0.35, 1 / 2.2), Math.pow(0.35, 1 / 2.2), Math.pow(0.35, 1 / 2.2));
    greyCard.useMetalness = true; greyCard.metalness = 0; greyCard.gloss = 0.15;
    greyCard.update();
    const cardAt: V3 = [13, 0, -4];
    const cardY = heightAtLater(cardAt);
    const box = (name: string, pos: V3, scale: V3, yawDeg = 0): Entity => {
        const e = new Entity(name);
        e.addComponent('render', { type: 'box', material: greyCard, castShadows: true });
        e.setLocalScale(scale[0], scale[1], scale[2]);
        e.setLocalEulerAngles(0, yawDeg, 0);
        e.setPosition(pos[0], pos[1], pos[2]);
        cardRoot.addChild(e);
        return e;
    };
    cardRoot.enabled = false;
    // the camera looks across the sun's way (the sun on its left), so it sees a face toward the sun and one away
    let calibCam: { from: V3; to: V3 } = { from: [cardAt[0], 1.6, cardAt[2] + 6], to: [cardAt[0], 0.9, cardAt[2]] };
    /** Each card's measured face: its middle and which way it faces (the camera sees that face). */
    const faces: Array<{ name: string; at: V3 }> = [];
    hook['cards'] = (on: boolean, lift = 0): void => {
        cardRoot.enabled = on;
        if (!on) return;
        for (const c of [...cardRoot.children] as Entity[]) c.destroy();
        faces.length = 0;
        // lifted clear of the island (a low sun's long shadows): the cards float in open air, as the ferry does
        const y = cardY() + lift;
        const a = sky.air().toSun;
        const sl = Math.hypot(a[0], a[2]) || 1;
        const sx = a[0] / sl, sz = a[2] / sl;               // toward the sun, across the ground
        const fx = -sz, fz = sx;                            // the camera's way: the sun on its left
        const yawOf = (nx: number, nz: number): number => (Math.atan2(nx, nz) * 180) / Math.PI;
        const at = (along: number, side: number, up: number): V3 => [cardAt[0] + fx * along + sx * side, y + up, cardAt[2] + fz * along + sz * side];
        calibCam = { from: at(-8, 0.2, 1.3), to: at(2, 0.2, 0.9) };
        // in a row along the camera's way, each out of the others' shadows even at a low sun (shadows fall toward
        // the camera's right): flat in the sun; flat in shade behind a tall block on its sun side; standing toward
        // the sun and away from it (turned 40 degrees toward the camera); an overhang's underside
        box('card.flat-sun', at(-2.6, 0, 0.6), [1.2, 0.04, 1.2], yawOf(sx, sz));
        faces.push({ name: 'flat-sun', at: at(-2.6, 0, 0.62) });
        box('card.flat-shade', at(0, 1.3, 0.6), [1.2, 0.04, 1.2], yawOf(sx, sz));
        faces.push({ name: 'flat-shade', at: at(0, 1.3, 0.62) });
        box('card.blocker', at(0, 2.5, 1.6), [2.2, 3.2, 0.25], yawOf(sx, sz));
        const t = (40 * Math.PI) / 180;
        const nSun: [number, number] = [sx * Math.cos(t) - fx * Math.sin(t), sz * Math.cos(t) - fz * Math.sin(t)];
        const nAway: [number, number] = [-sx * Math.cos(t) - fx * Math.sin(t), -sz * Math.cos(t) - fz * Math.sin(t)];
        const ws = at(2.6, -1.0, 0.95), wa = at(5.2, 0.9, 0.95);
        box('card.wall-sun', ws, [1.2, 1.5, 0.05], yawOf(nSun[0], nSun[1]));
        faces.push({ name: 'wall-sun', at: [ws[0] + nSun[0] * 0.03, ws[1], ws[2] + nSun[1] * 0.03] });
        box('card.wall-away', wa, [1.2, 1.5, 0.05], yawOf(nAway[0], nAway[1]));
        faces.push({ name: 'wall-away', at: [wa[0] + nAway[0] * 0.03, wa[1], wa[2] + nAway[1] * 0.03] });
        box('card.overhang', at(8, -0.6, 2.0), [1.4, 0.06, 1.4], yawOf(sx, sz));
        box('card.post', at(8, -0.6, 1.0), [0.08, 2.0, 0.08]);
        faces.push({ name: 'overhang', at: at(8 - 0.4, -0.6, 1.965) });
    };
    /** Where each card's measured face shows on screen this frame: a small box round its middle, in pixels. */
    hook['cardBoxes'] = (): Record<string, number[]> => {
        const out: Record<string, number[]> = {};
        for (const f of faces) {
            const sp = cam.camera!.worldToScreen(new Vec3(f.at[0], f.at[1], f.at[2]));
            out[f.name] = [Math.round(sp.x) - 10, Math.round(sp.y) - 8, 20, 16];
        }
        return out;
    };

    // --------------------------------------------------------------------------------------- the time of day
    hook['time'] = (v: number): void => sky.setTimeOfDay(v);
    /** Tries other look numbers (look.ts records, partly): { dawn: {...}, day: {...} }. */
    hook['tune'] = (patch: { dawn?: Partial<AirRecord>; day?: Partial<AirRecord> }): void => {
        const L = sky.looks();
        sky.setLooks({ ...L.dawn, ...(patch.dawn ?? {}) }, { ...L.day, ...(patch.day ?? {}) });
    };
    hook['looks'] = () => sky.looks();
    hook['glide'] = (v: number, s: number): void => sky.glideTimeOfDay(v, s);
    /** The story's times by name (times.ts), at once or gliding along the day; and where the time is. */
    hook['setTime'] = (name: TimeName): void => sky.setTime(name);
    hook['glideTime'] = (name: TimeName, s: number): void => sky.glideTime(name, s);
    hook['timeState'] = () => sky.time();
    /** Tries other numbers for one time's look: { dusk: {...} } (partly). */
    hook['tuneTime'] = (patch: Partial<Record<TimeName, Partial<AirRecord>>>): void => {
        const L = sky.timeLooks();
        for (const [name, p] of Object.entries(patch) as Array<[TimeName, Partial<AirRecord>]>) sky.setTimeLook(name, { ...L[name], ...p });
    };
    hook['timeLooks'] = () => sky.timeLooks();
    /** The drifting cloud shadows: on or off, held still at a drift (metres) for a picture, and their state. */
    hook['clouds'] = (on: boolean): void => sky.setCloudShadows(on);
    hook['cloudsHold'] = (x: number | null, z = 0): void => sky.holdCloudShadows(x === null ? null : [x, z]);
    hook['cloudsState'] = () => sky.cloudShadows();
    /** The lowest and highest world heights of the drawn meshes whose built shaders hold a piece of text (how deep the
     *  sunset line, awSunLine, has to sit to leave every lit surface in the sun): from their vertices where the mesh
     *  keeps them, else from their bounding boxes (which reach further than a turned mesh does). */
    hook['heightsWith'] = (needle: string): { lowest: number; lowestName: string; lowestFrom: string; highest: number; highestName: string; boxesOnly: number } => {
        const out = { lowest: Infinity, lowestName: '', lowestFrom: '', highest: -Infinity, highestName: '', boxesOnly: 0 };
        const pos: number[] = [];
        for (const e of app.root.find((n) => !!(n as Entity).render) as Entity[]) {
            for (const mi of e.render!.meshInstances) {
                const cache = (mi as unknown as { _shaderCache?: Map<number, { shader?: { definition?: { fshader?: string } } }> })._shaderCache;
                if (!cache || ![...cache.values()].some((si) => si.shader?.definition?.fshader?.includes(needle))) continue;
                let lo = Infinity, hi = -Infinity;
                pos.length = 0;
                const mesh = mi.mesh;
                const n = mi.skinInstance || mi.instancingData || !mesh ? 0 : mesh.getPositions(pos);
                if (n > 0) {
                    const m = mi.node.getWorldTransform().data;
                    for (let i = 0; i < n; i++) {
                        const y = m[1]! * pos[3 * i]! + m[5]! * pos[3 * i + 1]! + m[9]! * pos[3 * i + 2]! + m[13]!;
                        if (y < lo) lo = y;
                        if (y > hi) hi = y;
                    }
                } else {
                    out.boxesOnly++;
                    lo = mi.aabb.getMin().y;
                    hi = mi.aabb.getMax().y;
                }
                if (lo < out.lowest) { out.lowest = lo; out.lowestName = e.name; out.lowestFrom = n > 0 ? 'vertices' : 'box'; }
                if (hi > out.highest) { out.highest = hi; out.highestName = e.name; }
            }
        }
        return out;
    };
    /** How many drawn meshes' built shaders hold a piece of text, of how many (a check that every lit surface took a
     *  change made in the device's chunk registry, such as the cloud shadows' awCloudShade). */
    hook['shadersWith'] = (needle: string): { meshes: number; withIt: number; without: string[] } => {
        let meshes = 0, withIt = 0;
        const without: string[] = [];
        for (const e of app.root.find((n) => !!(n as Entity).render) as Entity[]) {
            for (const mi of e.render!.meshInstances) {
                const cache = (mi as unknown as { _shaderCache?: Map<number, { shader?: { definition?: { fshader?: string } } }> })._shaderCache;
                if (!cache || cache.size === 0) continue;
                meshes++;
                let has = false;
                for (const si of cache.values()) if (si.shader?.definition?.fshader?.includes(needle)) has = true;
                if (has) withIt++; else if (without.length < 12) without.push(`${e.name}:${mi.material?.name ?? ''}`);
            }
        }
        return { meshes, withIt, without };
    };
    hook['air'] = () => { const a = sky.air(); return { t: a.t, sun: a.toSun, sunIntensity: a.sunIntensity, envBakes: sky.light.env.bakes, time: sky.time(), clouds: sky.cloudShadows() }; };
    hook['step'] = (ms: number): void => clock.step(ms);
    hook['now'] = (): number => clock.now;
    hook['sample'] = (seconds: number) => stage.frames.sample(seconds);
    /** The engine's own shader counts (a stall with none built is not a shader's). */
    hook['shaderStats'] = () => ({ ...(app.stats as unknown as { shaders: Record<string, number> }).shaders });
    hook['bloom'] = (on: boolean): void => sky.tone?.setBloom(on);
    hook['shadows'] = (on: boolean): void => { sky.sun.light!.castShadows = on; };
    hook['hideNow'] = (what: string, on: boolean): void | Promise<void> => {
        if (what === 'sky') sky.root.enabled = !on;
        if (what === 'sea') for (const e of sky.root.find((n) => /^aw-sky-sea/.test(n.name)) as Entity[]) e.enabled = !on;
        if (what === 'grass' && grass) grass.root.enabled = !on;
        if (what === 'water') {
            installed.get('water')!.enabled = !on;
            for (const p of water.pieces) for (const mi of p.meshInstances) mi.visible = !on;
        }
        if (what === 'haven') haven.enabled = !on;
        // the finished built pieces back to their grey stand-ins (what a drawn piece costs over the grey box)
        if (what === 'drawn') return showGreyComparison(on);
    };
    hook['wind'] = () => grass ? grass.wind.at(clock.now / 1000, 0, 0) : null;
    hook['waterDebug'] = (mode: string): void => {
        const red = new StandardMaterial(); red.diffuse = new Color(1, 0, 0); red.update();
        for (const p of water.pieces) for (const mi of p.meshInstances) {
            if (mode === 'red') mi.material = red;
            if (mode === 'opaque') { p.material.blendType = 0; p.material.opacity = 1; p.material.depthWrite = true; p.material.update(); }
        }
    };
    hook['waterInfo'] = () => water.pieces.map((p) => ({ kind: p.kind, n: p.meshInstances.length, visible: p.meshInstances.filter((mi) => mi.visible).length,
        first: p.meshInstances[0] ? { c: [p.meshInstances[0].aabb.center.x, p.meshInstances[0].aabb.center.y, p.meshInstances[0].aabb.center.z].map((v) => +v.toFixed(2)), h: [p.meshInstances[0].aabb.halfExtents.x, p.meshInstances[0].aabb.halfExtents.y, p.meshInstances[0].aabb.halfExtents.z].map((v) => +v.toFixed(2)), node: p.meshInstances[0].node.name, enabled: (p.meshInstances[0].node as Entity).enabled } : null }));

    // ------------------------------------------------------------------------------- a walk, from the player's eye
    // The real walking controller on the grey box's own colliders (src/world.mjs, the movement proof's controller,
    // physics adapter and nav grid, unchanged), driven by the grey box's bot along a route, recorded at its 60 Hz
    // step; then played back a drawn frame at a time with the movement proof's follow camera (3 m behind, 2 m up,
    // 57 degrees), the grass pressed aside where the child walks, and the game clock stepped with the film.
    type Rec = { barrel: V3; pos: V3; yaw: number; speed: number; frame: unknown; framePose: unknown };
    let walk: { rec: Rec[]; cam: InstanceType<typeof FollowCamera>; child: Entity; pusher: ReturnType<Grass['pusher']> | null } | null = null;
    let ammoFactory: ((o: object) => Promise<unknown>) | null = null;
    const loadScript = (src: string): Promise<void> => new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.onload = () => resolve();
        el.onerror = () => reject(new Error(`${src} didn't load`));
        document.head.appendChild(el);
    });
    let collision: Promise<Uint8Array[]> | undefined;
    const loadCollision = async (file: string) => {
        const r = await fetch('/art/3d/greybox/' + file);
        if (!r.ok) throw new Error('Unable to load collision: ' + file);
        return new Uint8Array(await r.arrayBuffer());
    };
    const createWalkSim = async () => {
        const w = window as unknown as { Ammo?: (o: object) => Promise<unknown> };
        if (!ammoFactory) {
            if (typeof w.Ammo !== 'function') await loadScript('/engine-tests/movement/vendor/ammo/ammo.wasm.js');
            ammoFactory = w.Ammo!;
        }
        // ammo.js's factory ends with `this.Ammo = module`: called as window.Ammo(...) it put the module in the
        // factory's place, so a second walk on the same page found no factory. Keep the factory, call it on a
        // throwaway `this`; each walk still gets its own physics module
        const Ammo = await ammoFactory.call({}, { locateFile: (f: string) => `/engine-tests/movement/vendor/ammo/${f}` });
        collision ??= Promise.all([
            loadCollision(builtPieces.collision.file), loadCollision(builtPieces.collision.islandTiers[tier].file),
        ]).catch(err => { collision = undefined; throw err; });
        const [collisionBytes, islandCollisionBytes] = await collision;
        return new GreySim(Ammo, { built: { ...builtPieces, tier, collisionBytes, islandCollisionBytes }, barrelGlb: barrelModel, ferry: { docked: true } });
    };
    // camOpts: the follow camera's options (e.g. { rooms: [{ min, max }] }, boxes where it takes its indoor rig)
    hook['walkSetup'] = async (legs: Array<[number, number, number]>, start: [number, number, number], startYaw: number, camOpts: object = {}): Promise<unknown> => {
        const t0 = performance.now();
        const sim = await createWalkSim();
        const barrel = sim.barrel;
        if (!barrel) throw new Error('The dock barrel has no body');
        const bot = new Bot(sim);
        const rec: Rec[] = [];
        const step0 = bot.step.bind(bot);
        bot.step = (input: unknown) => {
            const ch = step0(input);
            const d = sim.drawnPose(sim.t);
            rec.push({ barrel: barrel.pos.slice() as V3, pos: d.pos as V3, yaw: d.yaw, speed: Math.hypot(ch.vel[0], ch.vel[2]), frame: ch.frame, framePose: d.framePose });
            return ch;
        };
        sim.place({ pos: start, yaw: startYaw });
        bot.wait(0.8);
        const results = legs.map((g) => bot.go(g));
        bot.wait(1.2);
        clearFigures();
        people();
        const child = figure(start, CHILD);
        const cam = new FollowCamera(sim.w, camOpts);
        // a walk set up again on the same page (the long speed run plays the walks over and over) drops the last
        // walk's grass pusher first: left in, each would keep pressing where its walk ended, and the trail map would
        // follow the first one
        walk?.pusher?.remove();
        walk = { rec, cam, child, pusher: grass ? grass.pusher({ radius: 0.55, lead: true }) : null };
        (hook['caption'] as (on: boolean) => void)(false);
        return { steps: rec.length, seconds: rec.length / 60, ms: Math.round(performance.now() - t0), legs: results.map((r: { ok: boolean; why?: string }) => ({ ok: r.ok, why: r.why ?? null })) };
    };
    hook['walkFrame'] = (i: number, fps = 30): unknown => {
        if (!walk) throw new Error('walkSetup first');
        const k = Math.max(0, Math.min(walk.rec.length - 1, Math.round((i * 60) / fps)));
        const r = walk.rec[k]!;
        recordedWheelTime = (k + 1) * STEP;
        installed.get('barrel')!.setPosition(...r.barrel);
        walk.child.setPosition(r.pos[0], r.pos[1], r.pos[2]);
        walk.child.setEulerAngles(0, r.yaw, 0);
        walk.pusher?.move(r.pos[0], r.pos[2], 0);
        const pose = walk.cam.update(1 / fps, { pos: r.pos, yaw: r.yaw, moving: r.speed > 0.15, movingAway: true, frame: r.frame, framePose: r.framePose });
        cam.setPosition(pose.pos[0], pose.pos[1], pose.pos[2]);
        cam.lookAt(pose.look[0], pose.look[1], pose.look[2]);
        cam.camera!.fov = pose.fov;
        return { k, done: k >= walk.rec.length - 1 };
    };

    // ------------------------------------------------------------------------------------------ the opening shot
    const opening = ferryMotion({ start: 0, goAt: null });
    const openingCalm = ferryMotion({ start: 0, goAt: null, calm: true });
    const smoother = (t: number): number => { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); };
    const lerp3 = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
    let openingFigures: { gale: Entity; child: Entity } | null = null;
    hook['openingSetup'] = (): boolean => {
        recordedWheelTime = undefined;
        clearFigures();
        people();
        placeFerry(opening, 2);
        showOverCabin(true);
        (hook['caption'] as (on: boolean) => void)(false);
        openingFigures = { gale: figure([0, 0, 0], PERSON, 1.7), child: figure([0, 0, 0], CHILD, 1.15) };
        return true;
    };
    hook['openingFrame'] = (i: number, fps = 30, seconds = 10) => {
        const t = 2 + i / fps;
        placeFerry(opening, t);
        const { gale, child } = openingFigures!;
        const g = atMark('gale.stand'), c = atMark('bow.stand');
        gale.setPosition(g[0], g[1], g[2]); child.setPosition(c[0], c[1], c[2]);
        const qq = openingCalm(t);
        const lv = new Mat4().setTRS(new Vec3(qq.pos[0], qq.pos[1], qq.pos[2]), new Quat(qq.rot[0], qq.rot[1], qq.rot[2], qq.rot[3]), Vec3.ONE);
        const W = (l: V3): V3 => { const v = new Vec3(); lv.transformPoint(new Vec3(l[0], l[1], l[2]), v); return [v.x, v.y, v.z]; };
        const u = smoother((i / fps - 1) / (seconds - 2));
        const H = FERRY.helm.top;
        const B: V3[] = [[-5.9, H + 2.1, 1.25], [-3.2, H + 2.9, 1.0], [0.6, H + 1.2, 0.3], [2.6, 2.05, 0.0]];
        const bz = (k: number): number => (1 - u) ** 3 * B[0]![k]! + 3 * (1 - u) ** 2 * u * B[1]![k]! + 3 * (1 - u) * u * u * B[2]![k]! + u ** 3 * B[3]![k]!;
        look(W([bz(0), bz(1), bz(2)]), W(lerp3([5.5, 0.4, -0.3], [40, 0.0, 0.0], u)), 55 + 2 * u);
        return { t, u };
    };

    // ------------------------------------------------------------------------- heights, the ground, keep-outs
    const groundTris = surfaces[0]!;
    heightProbe = (x: number, z: number) => heightAt(x, z) ?? 0;
    function heightAt(x: number, z: number): number | null {
        // the ground's own triangles under (x, z): a straight search (figures only, a few per picture)
        const P = groundTris.positions, I = groundTris.indices;
        let best: number | null = null;
        for (let i = 0; i < I.length; i += 3) {
            const a = I[i]! * 3, b = I[i + 1]! * 3, c = I[i + 2]! * 3;
            const x1 = P[a]!, z1 = P[a + 2]!, x2 = P[b]!, z2 = P[b + 2]!, x3 = P[c]!, z3 = P[c + 2]!;
            const det = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
            if (Math.abs(det) < 1e-9) continue;
            const l1 = ((z2 - z3) * (x - x3) + (x3 - x2) * (z - z3)) / det;
            const l2 = ((z3 - z1) * (x - x3) + (x1 - x3) * (z - z3)) / det;
            const l3 = 1 - l1 - l2;
            if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
            const y = l1 * P[a + 1]! + l2 * P[b + 1]! + l3 * P[c + 1]!;
            if (best === null || y > best) best = y;
        }
        return best;
    }

    // ---------------------------------------------------------------------------------- each frame
    app.on('prerender', () => {
        const s = clock.now / 1000;
        water.update(s);
        sails.setLocalRotation(spin.setFromAxisAngle(Vec3.FORWARD, 20 * s).mul2(sailsRest, spin));
        wheel.setLocalRotation(spin.setFromAxisAngle(Vec3.RIGHT, WHEEL_DEGREES_PER_SECOND * (liveSim?.t ?? recordedWheelTime ?? s)).mul2(wheelRest, spin));
        animateWater(s);      // water v13: after the wheel has been turned (the wheel's water reads the angle off its node)
        plants?.update(cam.getPosition(), s);
        if (grass) {
            grass.update(cam.getPosition(), s);
        }
    });
    app.on('frameend', () => { (hook['frames'] as number)++; hook['frames'] = (hook['frames'] as number); });

    // ------------------------------------------------------------------------------- warm up, then show
    plants?.showAllForWarmup(true);
    stage.warm([...sky.materials, ...water.materials, ...(plants?.materials ?? []), ...(grass ? grass.materials : [])], [sky.root]);
    // Only the opening film needs the deck at dawn. Its meshes and shadow passes first appear
    // when we look from the ferry. Rehearse them under the cover and leave the camera at frame zero.
    if (q.get('opening') === '1' && q.get('walk') !== '1') {
        (hook['openingSetup'] as () => boolean)();
        const show = hook['openingFrame'] as (i: number, fps: number, seconds: number) => unknown;
        stage.warmStates([0, 5, 10].map(second => ({
            name: 'Ferry at ' + second + ' s',
            enter() { show(second * 30, 30, 10); },
            leave() { show(0, 30, 10); }
        })));
    } else {
        (hook['shot'] as (n: string) => boolean)('eye-roost');
    }
    const warm = coverOpening ? await pipelinesAside(stage, async () => {
        // Rehearse a few real surfaces per frame, without reparenting entities or touching layer order.
        const roots = [haven, ferry, ...installed.values()];
        const meshes = roots.flatMap(meshesOf);
        const visible = new Set<MeshInstance>();
        const hide = () => {
            for (const mi of meshes) if (mi.visible) {
                visible.add(mi);
                mi.visible = false;
            }
        };
        const restore = () => {
            for (const mi of visible) mi.visible = true;
            visible.clear();
        };
        cam.camera!.layers = drawnLayers;
        app.on('prerender', hide);
        // firstLook restores each batch at postrender. Restore the rest afterwards.
        app.on('frameend', restore);
        try {
            await firstLook(stage, roots);
        } finally {
            app.off('prerender', hide);
            app.off('frameend', restore);
            restore();
        }
        return stage.warmUp();
    }, { covers: true, smooth: true }) : await stage.warmUp();
    hook['warmup'] = { ms: Math.round((warm as unknown as { ms?: number }).ms ?? 0) };
    plants?.showAllForWarmup(false);
    if (q.get('walk') === '1') {
        const [{startLiveWalk}, sim] = await Promise.all([import('./live-walk.ts'), createWalkSim()]);
        liveSim = sim;
        clearFigures();
        people();
        placeFerry(docked, 0);
        const start = spots['roost.plaza']!.pos;
        hook['walkState'] = startLiveWalk(stage, sim, figure(start, CHILD), installed.get('barrel')!, grass, canvas, { pos: start, yaw: -90 });
        (hook['caption'] as (on: boolean) => void)(false);
    }
    stage.cover.lift();
    hook['ready'] = true;
}

main().catch((err) => { errors.push(String(err?.stack ?? err)); fail(`The page failed: ${err instanceof Error ? err.message : String(err)}`); });
