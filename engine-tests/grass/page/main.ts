// The grass test page: Highwind Haven's built ground (aw-world-haven-ground@1.0.0) with the grass on it, lit by the
// shared day sky and its sun (aw-env-sky@1.0.0), the four long-grass Gearlings at their M1 spots (stand-ins:
// aw-gearling-zoom, -wag, -hike, -tock @1.0.0), a grey 1.25 m capsule standing in for the child, and the movement
// proof's follow camera (3 m behind, 2 m up, looking at 0.9 m over the feet, 57 degrees). Checks drive it through
// window.__grass (engine-tests/grass/run.mjs). Address switches:
//   ?tier=high|low   the grass's tier (the game's own switch)   ?grass=0   no grass
//   ?still=1         the clock moves only when a check sets it    ?size=WxH  the render size
import {
    Asset, CameraFrame, Color, Entity, EnvLighting, Quat, RESOLUTION_FIXED, SHADERLANGUAGE_WGSL, SHADOW_PCF3_16F, StandardMaterial,
    TONEMAP_LINEAR, TONEMAP_NEUTRAL, Vec3, type AppBase, type ContainerResource, type MeshInstance, type RenderComponent, type Texture
} from 'playcanvas';
import { boot } from '../../../src/stage/boot.ts';
import { applyGroundUnderGrass, Grass, GRASS_COLOURS, SHAPES, type GrassPusher, type Shapes } from '../../../src/world/grass/index.ts';
import type { TierId } from '../../../src/core/params.ts';

type V2 = { x: number; z: number };
const q = new URLSearchParams(location.search);
const tierId: TierId = q.get('tier') === 'low' ? 'low' : 'high';
const withGrass = q.get('grass') !== '0';
const still = q.get('still') === '1';
// ?long=minLength,maxLength,minLean,maxLean tries other long-grass leaves (for tuning only)
const longQ = (q.get('long') ?? '').split(',').map(Number);
const shapes: Shapes | undefined = longQ.length === 4 && longQ.every((v) => Number.isFinite(v))
    ? { ...SHAPES, long: { ...SHAPES.long, length: [longQ[0]!, longQ[1]!], lean: [longQ[2]!, longQ[3]!] } }
    : undefined;

const hooks: Record<string, unknown> = { ready: false, failed: null, errors: [] as string[] };
(window as unknown as { __grass: unknown }).__grass = hooks;
window.addEventListener('error', (e) => (hooks['errors'] as string[]).push(String(e.message)));

const LIB = '/engine-tests/grass/library';
const DEG = Math.PI / 180;

function loadAsset(app: AppBase, name: string, type: string, url: string, data: object = {}): Promise<Asset> {
    return new Promise((resolve, reject) => {
        const a = new Asset(name, type, { url }, data);
        a.once('load', () => resolve(a));
        a.once('error', (err: unknown) => reject(new Error(`${name}: ${String(err)}`)));
        app.assets.add(a);
        app.assets.load(a);
    });
}

/** Hides every node whose name ends in ".collision" (never drawn, drop-in spec rule 10). */
function hideCollision(root: Entity): void {
    root.forEach((n) => { if (n.name.endsWith('.collision') && n instanceof Entity) n.enabled = false; });
}

async function main(): Promise<void> {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    const size = (q.get('size') ?? '').match(/^(\d+)x(\d+)$/);
    const { app, device } = await boot(canvas, { maxPixelRatio: 1 });
    if (size) {
        app.setCanvasResolution(RESOLUTION_FIXED, Number(size[1]), Number(size[2]));
    }
    hooks['info'] = { deviceType: device.deviceType, isWebGPU: device.isWebGPU, tier: tierId, grass: withGrass };
    const deviceEvents: string[] = [];
    hooks['deviceEvents'] = deviceEvents;
    device.on('devicelost', () => deviceEvents.push('devicelost'));
    device.on('devicerestored', () => deviceEvents.push('devicerestored'));

    // ---------------------------------------------------------------- light: the shared day sky and its sun
    const [skyHdr, skySmall, groundAsset, ...gearlingAssets] = await Promise.all([
        loadAsset(app, 'sky', 'texture', `${LIB}/aw-env-sky/day-sky.hdr`, { mipmaps: false }),
        loadAsset(app, 'sky-small', 'texture', `${LIB}/aw-env-sky/day-sky-256.hdr`, { mipmaps: false }),
        loadAsset(app, 'ground', 'container', `${LIB}/aw-world-haven-ground/haven-ground.glb`),
        loadAsset(app, 'zoom', 'container', `${LIB}/aw-gearling-zoom/zoom.glb`),
        loadAsset(app, 'wag', 'container', `${LIB}/aw-gearling-wag/wag.glb`),
        loadAsset(app, 'hike', 'container', `${LIB}/aw-gearling-hike/hike.glb`),
        loadAsset(app, 'tock', 'container', `${LIB}/aw-gearling-tock/tock.glb`)
    ]);
    // the sky's light is drawn on the graphics chip, so it is made again after a lost device (playcanvas-web, step 9)
    const makeSky = (): void => {
        const skybox = EnvLighting.generateSkyboxCubemap(skyHdr.resource as Texture);
        const lighting = EnvLighting.generateLightingSource(skySmall.resource as Texture);
        app.scene.envAtlas = EnvLighting.generateAtlas(lighting);
        app.scene.skybox = skybox;
        lighting.destroy();
    };
    makeSky();
    app.scene.skyboxMip = 0;
    app.scene.exposure = 1;
    device.on('devicerestored', makeSky);

    const sun = new Entity('sun');
    // the map's sun: to the sun (-0.4545, 0.766, 0.4545), linear colour (1, 0.929, 0.806), 1.7036 by engine
    const toSun = new Vec3(-0.454519, 0.766044, 0.454519).normalize();
    sun.addComponent('light', {
        type: 'directional', color: new Color(1, 0.969, 0.91), intensity: 1.7036, castShadows: true,
        shadowType: SHADOW_PCF3_16F, shadowResolution: 2048, shadowDistance: 45, numCascades: 3, cascadeDistribution: 0.6,
        shadowBias: 0.25, normalOffsetBias: 0.06, shadowIntensity: 0.85
    });
    sun.setRotation(new Quat().setFromDirections(Vec3.UP, toSun));
    app.root.addChild(sun);

    // ---------------------------------------------------------------- the ground
    const ground = (groundAsset.resource as ContainerResource).instantiateRenderEntity();
    app.root.addChild(ground);
    hideCollision(ground);
    const surface = ground.findByName('haven-ground.surface') as Entity | null;
    const surfaceRender = (surface?.findComponents('render') as RenderComponent[] | undefined)?.[0];
    for (const mi of surfaceRender?.meshInstances ?? []) {
        if (mi.material instanceof StandardMaterial) applyGroundUnderGrass(mi.material);
    }

    // ---------------------------------------------------------------- the four long-grass Gearlings at their spots
    const names = ['zoom', 'wag', 'hike', 'tock'];
    const anchors = ['anchor.gearling.07', 'anchor.gearling.08', 'anchor.gearling.09', 'anchor.gearling.10'];
    const gearlings = gearlingAssets.map((a, i) => {
        const e = (a.resource as ContainerResource).instantiateRenderEntity();
        hideCollision(e);
        const holder = new Entity(`gearling-${names[i]}`);
        const anchor = ground.findByName(anchors[i]!) as Entity;
        holder.setPosition(anchor.getPosition());
        holder.setRotation(anchor.getRotation());
        holder.addChild(e);
        app.root.addChild(holder);
        return { name: names[i]!, holder, model: e, spot: anchor.getPosition().clone() };
    });

    // ---------------------------------------------------------------- the child's stand-in: a 1.25 m grey capsule
    const childMat = new StandardMaterial();
    childMat.diffuse = new Color(0.55, 0.56, 0.6);
    childMat.gloss = 0.3;
    childMat.update();
    const child = new Entity('child-stand-in');
    const body = new Entity('capsule');
    body.addComponent('render', { type: 'capsule', material: childMat, castShadows: true });
    body.setLocalScale(0.56, 0.625, 0.56); // the engine's capsule is 2 m by 1 m: 1.25 m tall, 0.28 m round
    body.setLocalPosition(0, 0.625, 0);
    child.addChild(body);
    app.root.addChild(child);

    // ---------------------------------------------------------------- camera: the movement proof's follow rig
    const camera = new Entity('camera');
    camera.addComponent('camera', { fov: 57, nearClip: 0.05, farClip: 3000, clearColor: new Color(0.5, 0.62, 0.78) });
    app.root.addChild(camera);
    const frame = new CameraFrame(app, camera.camera!);
    frame.rendering.samples = 4;
    frame.rendering.toneMapping = TONEMAP_NEUTRAL;
    frame.rendering.renderTargetScale = 1;
    frame.update();

    // ---------------------------------------------------------------- the grass
    const grass = withGrass ? new Grass(app, { tier: tierId, ...(shapes ? { shapes } : {}) }) : null;
    let plantReport: unknown = null;
    if (grass) {
        const t0 = performance.now();
        const results = grass.plant(ground);
        plantReport = { ms: Math.round(performance.now() - t0), results: results.map((r) => ({ blades: r.blades, stalks: r.stalks, tiles: r.tiles.length, area: Math.round(r.grassArea) })) };
        grass.followSun(sun);
    }
    const childPusher: GrassPusher | null = grass ? grass.pusher({ radius: 0.55, lead: true }) : null;
    // a hidden Gearling sitting still presses nothing; checks can make one rustle or follow (weight 0.35 or 1)
    const gearlingPushers = gearlings.map(() => (grass ? grass.pusher({ radius: 0.24, weight: 0 }) : null));

    // ---------------------------------------------------------------- the clock and the child's walk
    let now = 0;
    let manual = still;
    let freeCam: { p: [number, number, number]; t: [number, number, number] } | null = null;
    const childPos = { x: 0, z: -9.5 };
    // yaw as PlayCanvas turns an entity: facing (-sin yaw, -cos yaw), so 0 faces -Z, toward the long grass
    let childYaw = 0;
    let walk: { path: V2[]; speed: number; s: number; lengths: number[] } | null = null;
    const camState = { yaw: childYaw, x: 0, y: 0, z: 0, placed: false, smooth: true };

    const groundY = (x: number, z: number): number => {
        // the ground's height under a point: from the ground's own triangles, a straight-down search (small use)
        return heightAt(x, z);
    };
    const heights = buildHeightLookup(ground);
    function heightAt(x: number, z: number): number { return heights(x, z); }

    function placeChild(x: number, z: number, yaw: number): void {
        childPos.x = x; childPos.z = z; childYaw = yaw;
        child.setPosition(x, groundY(x, z), z);
        child.setEulerAngles(0, yaw / DEG, 0);
        childPusher?.move(x, z);
    }

    function placeCamera(dt: number): void {
        const y0 = groundY(childPos.x, childPos.z);
        // behind the child: the camera's heading glides toward the child's (about half a second)
        const k = camState.smooth && camState.placed ? 1 - Math.exp(-dt / 0.45) : 1;
        let dyaw = childYaw - camState.yaw;
        while (dyaw > Math.PI) dyaw -= 2 * Math.PI;
        while (dyaw < -Math.PI) dyaw += 2 * Math.PI;
        camState.yaw += dyaw * k;
        const fx = -Math.sin(camState.yaw), fz = -Math.cos(camState.yaw); // the child's forward
        const tx = childPos.x - fx * 3, tz = childPos.z - fz * 3, ty = y0 + 2.0;
        if (!camState.placed || !camState.smooth) { camState.x = tx; camState.y = ty; camState.z = tz; camState.placed = true; }
        const kp = camState.smooth ? 1 - Math.exp(-dt / 0.12) : 1;
        camState.x += (tx - camState.x) * kp; camState.y += (ty - camState.y) * kp; camState.z += (tz - camState.z) * kp;
        camera.setPosition(camState.x, camState.y, camState.z);
        camera.lookAt(childPos.x, y0 + 0.9, childPos.z);
    }

    function step(dt: number): void {
        if (walk) {
            walk.s += walk.speed * dt;
            let s = walk.s, i = 0;
            while (i < walk.lengths.length && s > walk.lengths[i]!) { s -= walk.lengths[i]!; i++; }
            if (i >= walk.lengths.length) {
                const end = walk.path[walk.path.length - 1]!;
                placeChild(end.x, end.z, childYaw);
                walk = null;
            } else {
                const a = walk.path[i]!, b = walk.path[i + 1]!;
                const u = s / walk.lengths[i]!;
                const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
                placeChild(a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u, yaw);
            }
        } else {
            childPusher?.move(childPos.x, childPos.z);
        }
        gearlings.forEach((g, i) => { gearlingPushers[i]?.move(g.spot.x, g.spot.z); });
        if (freeCam) {
            camera.setPosition(freeCam.p[0], freeCam.p[1], freeCam.p[2]);
            camera.lookAt(freeCam.t[0], freeCam.t[1], freeCam.t[2]);
        } else {
            placeCamera(dt);
        }
        grass?.update(camera.getPosition(), now);
    }

    app.on('update', (dt: number) => {
        if (!manual) now += dt;
        step(manual ? 0 : dt);
    });

    // ---------------------------------------------------------------- hooks for the checks
    const frames = (n: number): Promise<void> => new Promise((resolve) => {
        let left = n;
        const h = (): void => { if (--left <= 0) { app.off('frameend', h); resolve(); } };
        app.on('frameend', h);
    });

    /** The yaw that faces from (x, z) toward (tx, tz) in this page's convention. */
    const yawTo = (x: number, z: number, tx: number, tz: number): number => Math.atan2(-(tx - x), -(tz - z));

    Object.assign(hooks, {
        plant: plantReport,
        stats: () => grass?.stats() ?? null,
        gearlings: gearlings.map((g) => ({ name: g.name, x: g.spot.x, y: g.spot.y, z: g.spot.z })),
        /** Sets the game time (seconds) and stops the clock, or starts it again with null. */
        setTime(t: number | null): void { if (t === null) { manual = false; } else { manual = true; now = t; } },
        time: () => now,
        frames,
        /** For frame-stepped films: moves game time on by dt and steps the walk and the camera by it once. */
        advance(dt: number): void { manual = true; now += dt; step(dt); },
        /** Puts the child at (x, z) facing (tx, tz), the camera snapped behind it. */
        stand(x: number, z: number, tx: number, tz: number): void {
            walk = null;
            freeCam = null;
            placeChild(x, z, yawTo(x, z, tx, tz));
            camState.placed = false;
            camState.yaw = childYaw;
            placeCamera(0);
        },
        /** Walks the child along a path at a speed (metres a second); the camera follows smoothly. */
        walk(path: V2[], speed: number): number {
            freeCam = null;
            const lengths: number[] = [];
            for (let i = 1; i < path.length; i++) lengths.push(Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z));
            placeChild(path[0]!.x, path[0]!.z, yawTo(path[0]!.x, path[0]!.z, path[1]!.x, path[1]!.z));
            walk = { path, speed, s: 0, lengths };
            camState.smooth = true;
            return lengths.reduce((a, b) => a + b, 0) / speed;
        },
        walking: () => walk !== null,
        child: () => ({ ...childPos, yaw: childYaw }),
        /** Lets the follow camera glide (true) or snap (false). */
        smoothCamera(v: boolean): void { camState.smooth = v; },
        /** A free camera for overview pictures: position and target. */
        lookFrom(p: [number, number, number] | null, t?: [number, number, number]): void {
            freeCam = p && t ? { p, t } : null;
            if (freeCam) { camera.setPosition(p![0], p![1], p![2]); camera.lookAt(t![0], t![1], t![2]); }
        },
        /** Puts the child somewhere without moving the camera (for free-camera films). */
        moveChild(x: number, z: number): void { walk = null; placeChild(x, z, childYaw); },
        ripple(from: V2, to: V2): unknown {
            return grass ? grass.ripple({ from, to }, {}, now) : null;
        },
        rippleNow: () => grass?.rippleNow() ?? null,
        jolt(x: number, z: number, strength = 1.5, seconds = 3): unknown {
            return grass ? grass.wind.jolt({ at: now, x, z, strength, seconds }) : null;
        },
        calm(): void { grass?.wind.calm(); },
        part(i: number, radius: number, seconds: number): void {
            const g = gearlings[i]!;
            grass?.part(g.spot.x, g.spot.z, radius, seconds);
        },
        /** Moves a Gearling (it follows the child): its model, and its press on the grass at full weight. */
        moveGearling(i: number, x: number, z: number): void {
            const g = gearlings[i]!;
            g.spot.set(x, heightAt(x, z), z);
            g.holder.setPosition(g.spot);
            const p = gearlingPushers[i];
            if (p) { p.weight = 1; p.radius = 0.3; }
        },
        sampleTrail: (x: number, z: number) => grass?.sampleTrail(x, z) ?? null,
        clearTrails(): void { grass?.trails.clearAll(); },
        showGrass(v: boolean): void { if (grass) grass.root.enabled = v; },
        setDetail(v: number): void { grass?.setDetail(v); },
        debugParts(o: { tall?: boolean; short?: boolean; shadows?: boolean }): void { grass?.debugParts(o); },
        windAt: (x: number, z: number) => grass?.wind.at(now, x, z) ?? null,
        /** Measuring mode: everything black and unlit except each Gearling, drawn in flat colours (see measure()). */
        measureMode: makeMeasureMode(app, frame, sun, ground, gearlings.map((g) => g.model), childMat, grass),
        /** GPU and CPU time over n frames (the GPU timer on only while sampling). */
        async cost(n: number): Promise<{ gpuMs: number; cpuMs: number; frames: number }> {
            device.gpuProfiler.enabled = true;
            await frames(5);
            let gpu = 0, cpu = 0, k = 0;
            await new Promise<void>((resolve) => {
                const h = (): void => {
                    const f = device.gpuProfiler.frameTime;
                    const s = app.stats.frame as unknown as { updateTime: number; renderTime: number };
                    if (f > 0) { gpu += f; cpu += s.updateTime + s.renderTime; k++; }
                    if (k >= n) { app.off('frameend', h); resolve(); }
                };
                app.on('frameend', h);
            });
            device.gpuProfiler.enabled = false;
            return { gpuMs: gpu / k, cpuMs: cpu / k, frames: k };
        },
        /** Frame-to-frame times (ms, the engine's own dt) over a number of seconds. */
        async frameTimes(seconds: number): Promise<number[]> {
            const out: number[] = [];
            const t0 = performance.now();
            await new Promise<void>((resolve) => {
                const h = (dt: number): void => {
                    out.push(dt * 1000);
                    if (performance.now() - t0 > seconds * 1000) { app.off('update', h); resolve(); }
                };
                app.on('update', h);
            });
            return out;
        }
    });

    // first placement and a few frames, then ready
    placeChild(childPos.x, childPos.z, childYaw);
    placeCamera(0);
    app.start();
    await frames(8);
    hooks['ready'] = true;
}

/** The ground's height under a point, from the ground meshes' triangles (a coarse grid of triangles for speed). */
function buildHeightLookup(ground: Entity): (x: number, z: number) => number {
    const tris: number[] = [];
    const renders = ground.findComponents('render') as RenderComponent[];
    for (const r of renders) {
        if (!r.entity.enabled) continue;
        for (const mi of r.meshInstances as MeshInstance[]) {
            const mesh = mi.mesh;
            if (!mesh) continue;
            const name = r.entity.name;
            if (!name.includes('surface') && !name.includes('deck')) continue;
            const pos: number[] = [], idx: number[] = [];
            mesh.getPositions(pos);
            mesh.getIndices(idx);
            const m = mi.node.getWorldTransform();
            const v = new Vec3(), w = new Vec3();
            const world: number[] = [];
            for (let i = 0; i < pos.length; i += 3) { v.set(pos[i]!, pos[i + 1]!, pos[i + 2]!); m.transformPoint(v, w); world.push(w.x, w.y, w.z); }
            for (const i of idx) tris.push(world[i * 3]!, world[i * 3 + 1]!, world[i * 3 + 2]!);
        }
    }
    const CELL = 2;
    const grid = new Map<string, number[]>();
    for (let t = 0; t < tris.length; t += 9) {
        const xs = [tris[t]!, tris[t + 3]!, tris[t + 6]!], zs = [tris[t + 2]!, tris[t + 5]!, tris[t + 8]!];
        for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++) {
            for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
                const k = `${i},${j}`;
                (grid.get(k) ?? grid.set(k, []).get(k)!).push(t);
            }
        }
    }
    return (x: number, z: number): number => {
        const list = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
        let best = -Infinity;
        for (const t of list) {
            const ax = tris[t]!, ay = tris[t + 1]!, az = tris[t + 2]!, bx = tris[t + 3]!, by = tris[t + 4]!, bz = tris[t + 5]!, cx = tris[t + 6]!, cy = tris[t + 7]!, cz = tris[t + 8]!;
            const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(d) < 1e-12) continue;
            const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
            const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
            const l3 = 1 - l1 - l2;
            if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
            best = Math.max(best, l1 * ay + l2 * by + l3 * cy);
        }
        return best === -Infinity ? 0 : best;
    };
}

/**
 * Measuring mode, for the hiding marks: the sky, ground and grass drawn black and unlit, and each Gearling drawn
 * flat: its eyes and lids red, its parts higher than its eyes green, the rest blue. Counting those colours with
 * and without the grass gives how much of each the grass hides.
 */
function makeMeasureMode(app: AppBase, frame: CameraFrame, sun: Entity, ground: Entity, models: Entity[], childMat: StandardMaterial, grass: Grass | null) {
    const flat = (r: number, g: number, b: number): StandardMaterial => {
        const m = new StandardMaterial();
        m.useLighting = false;
        m.diffuse = new Color(0, 0, 0);
        m.emissive = new Color(r, g, b);
        m.useSkybox = false;
        m.useFog = false;
        m.update();
        return m;
    };
    const red = flat(1, 0, 0), black = flat(0, 0, 0);
    // green above a height, blue below it: the cut is the Gearling's eyes' top + 1 cm, in world metres
    const split = flat(0, 0, 0);
    split.getShaderChunks(SHADERLANGUAGE_WGSL).set('emissivePS', `
uniform aw_cut: f32;
fn getEmission() {
    dEmission = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), vPositionW.y > uniform.aw_cut);
}
`);
    split.shaderChunksVersion = '2.24';
    split.update();
    const saved = new Map<MeshInstance, unknown>();
    let skybox: Texture | null = null;
    let envAtlas: Texture | null = null;
    let on = false;
    return {
        /** Turns measuring on for one Gearling (index; the others drawn black), or off. */
        set(index: number | null): void {
            const all = [...(ground.findComponents('render') as RenderComponent[]), ...models.flatMap((m) => m.findComponents('render') as RenderComponent[])];
            if (index === null) {
                if (!on) return;
                for (const r of all) for (const mi of r.meshInstances) if (saved.has(mi)) mi.material = saved.get(mi) as StandardMaterial;
                saved.clear();
                app.scene.skybox = skybox;
                app.scene.envAtlas = envAtlas;
                sun.light!.enabled = true;
                frame.rendering.toneMapping = TONEMAP_NEUTRAL;
                frame.rendering.samples = 4;
                frame.update();
                childMat.diffuse = new Color(0.55, 0.56, 0.6); childMat.update();
                grass?.setColours(GRASS_COLOURS);
                grass?.followSun(sun);
                on = false;
                return;
            }
            if (!on) { skybox = app.scene.skybox; envAtlas = app.scene.envAtlas; }
            on = true;
            app.scene.skybox = null;
            app.scene.envAtlas = null;
            app.scene.ambientLight = new Color(0, 0, 0);
            sun.light!.enabled = false;
            frame.rendering.toneMapping = TONEMAP_LINEAR;
            frame.rendering.samples = 1;
            frame.update();
            childMat.diffuse = new Color(0, 0, 0); childMat.update();
            grass?.setColours({ root: [0, 0, 0], base: [0, 0, 0], tip: [0, 0, 0], dry: [0, 0, 0], lawnTip: [0, 0, 0], seed: [0, 0, 0] });
            grass?.setSun({ x: 0, y: 1, z: 0 }, [0, 0, 0]);
            for (const r of ground.findComponents('render') as RenderComponent[]) for (const mi of r.meshInstances) { if (!saved.has(mi)) saved.set(mi, mi.material); mi.material = black; }
            models.forEach((m, i) => {
                // the eyes' top: the highest point of the eye and lid meshes, in world metres
                let eyeTop = -Infinity;
                m.forEach((n) => { if (/^eye(lid)?\.[LR]$/.test(n.name) && n instanceof Entity && n.render) for (const mi of n.render.meshInstances) eyeTop = Math.max(eyeTop, mi.aabb.getMax().y); });
                if (i === index) split.setParameter('aw_cut', eyeTop + 0.01);
                for (const r of m.findComponents('render') as RenderComponent[]) {
                    const isEye = /^eye(lid)?\.[LR]$/.test(r.entity.name);
                    for (const mi of r.meshInstances) {
                        if (!saved.has(mi)) saved.set(mi, mi.material);
                        mi.material = i !== index ? black : isEye ? red : split;
                    }
                }
            });
        }
    };
}

main().catch((err: unknown) => {
    hooks['failed'] = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    console.error(err);
});
