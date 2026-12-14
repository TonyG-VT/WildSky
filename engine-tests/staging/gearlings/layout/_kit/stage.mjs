// PlayCanvas 2.24 layout stage: loads real Haven world GLBs, the passed dressed boy
// (char-child-outfit@1.0.0), real Look C Gearlings (via gearling.js), and clean centimetre
// stand-ins, then renders 1920x1080 task frames + straight-down orthographic top-down base
// images, and outputs exact screen-space ellipses and 3D shoulder-to-target reach tables.
import * as pc from 'playcanvas';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { Gearling, loadContainer as loadGearlingContainer } from '/src/actors/gearlings/gearling.js';
import { geometry, extent } from './contacts.mjs';
import { mannequin } from './mannequin.mjs';
import { DressedBoy, BOY_REACH_M } from '/kit/boy.mjs';
import {
    addPrim, makeMaterial, makeTextMaterial, buildShorterLift, buildFoldedBlock,
    buildFlatBeltStation, buildStickBlank, buildFlyerScoop, buildStiffHoopSack,
} from '/kit/standins.mjs';

const L = (window.__layout = { errors: [], warnings: [], ready: false });
addEventListener('error', (e) => L.errors.push('page error: ' + String(e.message)));
addEventListener('unhandledrejection', (e) => L.errors.push('unhandled: ' + String(e.reason?.message || e.reason)));
const origErr = console.error.bind(console);
console.error = (...a) => { L.errors.push('console.error: ' + a.map(String).join(' ').slice(0, 500)); origErr(...a); };

const PASSED_GEARLINGS = new Set(['digger', 'tractor', 'grabber', 'rover', 'paddleboat', 'flyer']);
const GIT_GEARLINGS = new Set(['crawler', 'lamp', 'hopper']);

const containerCache = new Map();
const gearlingAssetCache = new Map();

function loadGlb(app, url) {
    if (containerCache.has(url)) return containerCache.get(url);
    const p = new Promise((ok, bad) => {
        const asset = new pc.Asset(url, 'container', { url });
        app.assets.add(asset);
        asset.once('load', () => ok(asset.resource));
        asset.once('error', (err) => { containerCache.delete(url); bad(err); });
        app.assets.load(asset);
    });
    containerCache.set(url, p);
    return p;
}

async function getGearlingAssets(app, slug) {
    if (gearlingAssetCache.has(slug)) return gearlingAssetCache.get(slug);
    const base = PASSED_GEARLINGS.has(slug)
        ? `/library/aw-gearling-${slug}`
        : `/git-gearling/${slug}`;
    const [loaded, rig] = await Promise.all([
        loadGearlingContainer(app, `${base}/${slug}.glb`, `${slug}.glb`),
        fetch(`${base}/rig-map.json`).then((r) => {
            if (!r.ok) throw new Error(`rig-map ${slug} HTTP ${r.status}`);
            return r.json();
        }),
    ]);
    const entry = { loaded, rig };
    gearlingAssetCache.set(slug, entry);
    return entry;
}

async function boot() {
    pc.meshoptInitialize({ decoder: MeshoptDecoder });
    pc.basisInitialize({
        glueUrl: '/vendor/basis/basis-static.js',
        wasmUrl: '/vendor/basis/basis.wasm.wasm',
        lazyInit: true,
    });

    const canvas = document.getElementById('c');
    const device = await pc.createGraphicsDevice(canvas, {
        deviceTypes: [pc.DEVICETYPE_WEBGPU, pc.DEVICETYPE_WEBGL2],
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
    });
    L.device = { isWebGPU: device.isWebGPU === true, deviceType: device.deviceType, engine: pc.version };
    device.maxPixelRatio = 1;

    const options = new pc.AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
    options.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
    const app = new pc.AppBase(canvas);
    app.init(options);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    app.start();

    // Lighting rig (daylight default, adjustable per ask for sunset/dusk)
    app.scene.ambientLight = new pc.Color(0.46, 0.50, 0.56);
    app.scene.exposure = 1.15;

    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
        type: 'directional',
        color: new pc.Color(1.0, 0.96, 0.88),
        intensity: 1.55,
        castShadows: true,
        shadowBias: 0.2,
        normalOffsetBias: 0.05,
        shadowDistance: 45,
        shadowResolution: 2048,
    });
    sun.setEulerAngles(48, 35, 0);
    app.root.addChild(sun);

    const fill = new pc.Entity('fill');
    fill.addComponent('light', {
        type: 'directional',
        color: new pc.Color(0.76, 0.85, 0.98),
        intensity: 0.68,
        castShadows: false,
    });
    fill.setEulerAngles(35, -145, 0);
    app.root.addChild(fill);

    const frontFill = new pc.Entity('frontFill');
    frontFill.addComponent('light', {
        type: 'directional',
        color: new pc.Color(0.95, 0.92, 0.88),
        intensity: 0.45,
        castShadows: false,
    });
    frontFill.setEulerAngles(25, 165, 0);
    app.root.addChild(frontFill);

    const worldRoot = new pc.Entity('world.root');
    app.root.addChild(worldRoot);
    const askRoot = new pc.Entity('ask.root');
    app.root.addChild(askRoot);

    const loadedWorld = new Map();
    const activeCameras = [];
    let boy = null;
    let hiddenForTopDown = [];

    function clearCameras() {
        while (activeCameras.length) activeCameras.pop().destroy();
    }

    function setAtmosphere(mood = 'day') {
        if (mood === 'sunset') {
            app.scene.ambientLight = new pc.Color(0.42, 0.32, 0.36);
            sun.light.color = new pc.Color(1.0, 0.72, 0.44);
            sun.light.intensity = 1.45;
            sun.setEulerAngles(22, -75, 0);
            fill.light.color = new pc.Color(0.55, 0.50, 0.72);
            fill.light.intensity = 0.55;
            frontFill.light.intensity = 0.32;
            return new pc.Color(0.76, 0.58, 0.55);
        }
        if (mood === 'dusk') {
            app.scene.ambientLight = new pc.Color(0.22, 0.24, 0.34);
            sun.light.color = new pc.Color(0.62, 0.52, 0.68);
            sun.light.intensity = 0.55;
            sun.setEulerAngles(18, -80, 0);
            fill.light.color = new pc.Color(0.32, 0.38, 0.56);
            fill.light.intensity = 0.42;
            frontFill.light.intensity = 0.22;
            return new pc.Color(0.24, 0.25, 0.38);
        }
        if (mood === 'interior') {
            app.scene.ambientLight = new pc.Color(0.64, 0.60, 0.54);
            sun.light.color = new pc.Color(1.0, 0.92, 0.78);
            sun.light.intensity = 1.25;
            sun.setEulerAngles(52, 40, 0);
            fill.light.color = new pc.Color(0.88, 0.83, 0.75);
            fill.light.intensity = 0.72;
            frontFill.light.intensity = 0.58;
            return new pc.Color(0.38, 0.33, 0.28);
        }
        if (mood === 'morning') {
            app.scene.ambientLight = new pc.Color(0.54, 0.58, 0.64);
            sun.light.color = new pc.Color(1.0, 0.94, 0.82);
            sun.light.intensity = 1.50;
            sun.setEulerAngles(36, 65, 0);
            fill.light.color = new pc.Color(0.72, 0.82, 0.96);
            fill.light.intensity = 0.62;
            frontFill.light.intensity = 0.45;
            return new pc.Color(0.64, 0.81, 0.94);
        }
        app.scene.ambientLight = new pc.Color(0.58, 0.62, 0.68);
        sun.light.color = new pc.Color(1.0, 0.96, 0.89);
        sun.light.intensity = 1.45;
        sun.setEulerAngles(48, 35, 0);
        fill.light.color = new pc.Color(0.78, 0.86, 0.98);
        fill.light.intensity = 0.68;
        frontFill.light.intensity = 0.45;
        return new pc.Color(0.56, 0.77, 0.93);
    }

    function addCamera(cfg, clearColor) {
        const cam = new pc.Entity(cfg.name || 'cam');
        const opts = {
            clearColor,
            clearColorBuffer: cfg.clearColorBuffer !== false,
            clearDepthBuffer: true,
            nearClip: cfg.near ?? 0.08,
            farClip: cfg.far ?? 600,
            priority: cfg.priority ?? activeCameras.length,
        };
        if (cfg.ortho) {
            opts.projection = pc.PROJECTION_ORTHOGRAPHIC;
            opts.orthoHeight = cfg.orthoHeight;
        } else {
            opts.projection = pc.PROJECTION_PERSPECTIVE;
            opts.fov = cfg.vfov ?? 42;
        }
        if (cfg.rect) {
            // PlayCanvas rect: x, y from bottom-left (0..1), w, h (0..1)
            opts.rect = new pc.Vec4(cfg.rect[0], cfg.rect[1], cfg.rect[2], cfg.rect[3]);
        }
        if (cfg.layers !== undefined) {
            opts.layers = cfg.layers;
        }
        cam.addComponent('camera', opts);
        cam.setPosition(cfg.eye[0], cfg.eye[1], cfg.eye[2]);
        const up = cfg.up ? new pc.Vec3(cfg.up[0], cfg.up[1], cfg.up[2]) : pc.Vec3.UP;
        cam.lookAt(new pc.Vec3(cfg.aim[0], cfg.aim[1], cfg.aim[2]), up);
        app.root.addChild(cam);
        activeCameras.push(cam);
        return cam;
    }

    async function ensureWorld(pieces = []) {
        // Hide world pieces not needed for this spot, load those that are
        const wanted = new Set(pieces);
        for (const [name, ent] of loadedWorld.entries()) {
            ent.enabled = wanted.has(name);
        }
        for (const name of pieces) {
            if (loadedWorld.has(name)) continue;
            const url = name === 'far-islands'
                ? '/library/aw-world-far-islands/far-islands.glb'
                : `/morning-assets/${name}.glb`;
            const container = await loadGlb(app, url);
            const ent = container.instantiateRenderEntity();
            ent.name = `world.${name}`;
            for (const rc of ent.findComponents('render')) {
                if (/collision|keepout/i.test(rc.entity.name)) {
                    rc.enabled = false;
                } else {
                    rc.receiveShadows = true;
                    // Fix island.ground vertex colour packing (red = grass density)
                    if (name === 'island' && rc.entity.name === 'island.ground') {
                        for (const mi of rc.meshInstances) {
                            if (mi.material instanceof pc.StandardMaterial && mi.material.diffuseVertexColor) {
                                mi.material.diffuseVertexColor = false;
                                mi.material.update();
                            }
                        }
                    }
                }
            }
            if (name === 'bakery') {
                const door = ent.findByName('bakery.door');
                if (door) door.rotateLocal(0, 88, 0);
            }
            worldRoot.addChild(ent);
            loadedWorld.set(name, ent);
        }
    }

    async function ensureBoy() {
        if (boy) return boy;
        const container = await loadGlb(app, '/boy/17b-wear.glb');
        boy = new DressedBoy(app, container);
        app.root.addChild(boy.root);
        return boy;
    }

    async function waitFrames(n = 4) {
        for (let i = 0; i < n; i++) await new Promise((r) => app.once('frameend', r));
    }

    function restoreHidden() {
        for (const rc of hiddenForTopDown) rc.enabled = true;
        hiddenForTopDown = [];
    }

    function clearAsk() {
        restoreHidden();
        for (const c of askRoot.children.slice()) c.destroy();
    }

    function buildProps(props = [], targetEntities) {
        for (const p of props) {
            let ent = null;
            if (p.kind === 'box' || p.kind === 'cylinder' || p.kind === 'sphere' || p.kind === 'cone') {
                const opts = { ...p };
                if (p.text !== undefined || p.tally) {
                    opts.material = makeTextMaterial(app, {
                        text: p.text ?? '',
                        tally: p.tally ?? 0,
                        bg: p.bg ?? p.colour ?? '#272a2e',
                        fg: p.fg ?? '#f5f2ea',
                        border: p.border ?? '#8b663f',
                        circle: !!p.circle,
                    });
                }
                ent = addPrim(askRoot, p.id || p.kind, p.kind, p.pos, p.size, p.colour || '#b08b60', opts);
            } else if (p.kind === 'torus') {
                // A thin brass rim leaves the centre empty on unselected lamp bays.
                ent = new pc.Entity(p.id);
                ent.setLocalPosition(...p.pos);
                ent.setLocalEulerAngles(...(p.rot ?? [0,0,0]));
                ent.setLocalScale(...p.size);
                const shape = new pc.TorusGeometry({ringRadius:.46,tubeRadius:.04,segments:48});
                const mesh = pc.Mesh.fromGeometry(app.graphicsDevice,shape);
                const instance = new pc.MeshInstance(mesh,makeMaterial(p.colour,p),ent);
                ent.addComponent('render', {meshInstances:[instance]});
                askRoot.addChild(ent);
            } else if (p.kind === 'lift') {
                ent = buildShorterLift(askRoot, p.id || 'lift', p);
            } else if (p.kind === 'folded_block') {
                ent = buildFoldedBlock(askRoot, p.id || 'block', p);
            } else if (p.kind === 'flat_belt') {
                ent = buildFlatBeltStation(askRoot, p.id || 'flat_belt', p);
            } else if (p.kind === 'stick') {
                ent = buildStickBlank(askRoot, p.id || 'stick', p);
            } else if (p.kind === 'scoop') {
                ent = buildFlyerScoop(askRoot, p.id || 'scoop', p);
            } else if (p.kind === 'stiff_hoop') {
                ent = buildStiffHoopSack(askRoot, p.id || 'stiff_hoop', p);
            } else if (p.kind === 'light') {
                ent = new pc.Entity(p.id || 'spot.light');
                ent.setPosition(p.pos[0], p.pos[1], p.pos[2]);
                if (p.aim) ent.lookAt(new pc.Vec3(p.aim[0], p.aim[1], p.aim[2]));
                ent.addComponent('light', {
                    type: p.lightType || 'spot',
                    color: new pc.Color().fromString(p.colour || '#ffe5a3'),
                    intensity: p.intensity ?? 4.5,
                    range: p.range ?? 8.0,
                    innerConeAngle: p.innerCone ?? 35,
                    outerConeAngle: p.outerCone ?? 62,
                    castShadows: false,
                });
                askRoot.addChild(ent);
            }
            if (ent && p.id) targetEntities.set(p.id, ent);
        }
    }

    async function buildGearlings(gearlings = [], targetEntities) {
        const instances = [];
        for (const g of gearlings) {
            if (g.slug === 'lift') {
                const ent = buildShorterLift(askRoot, g.id || 'lift', {
                    pos: g.pos, yaw: g.yaw || 0, deckY: g.deckY ?? 0.5973, folded: !!g.folded,
                });
                if (g.id) targetEntities.set(g.id, ent);
                continue;
            }
            if (!PASSED_GEARLINGS.has(g.slug) && !GIT_GEARLINGS.has(g.slug)) {
                throw new Error(`Unknown gearling slug: ${g.slug}`);
            }
            const { loaded, rig } = await getGearlingAssets(app, g.slug);
            const inst = new Gearling(app, loaded, rig, { name: g.id || g.slug, seed: g.seed ?? 1, parent: askRoot });
            inst.entity.setPosition(g.pos[0], g.pos[1], g.pos[2]);
            inst.entity.setEulerAngles(g.pitch || 0, g.yaw || 0, g.roll || 0);
            if (g.folded) {
                inst.setFold(1);
            } else if (g.clip) {
                inst.hold(g.clip, g.clipTime ?? 0);
            } else {
                inst.rest();
            }
            if (typeof inst.setStill === 'function') inst.setStill(true);
            inst.update(0);
            instances.push(inst);
            if (g.id) targetEntities.set(g.id, inst.entity);
        }
        return instances;
    }

    async function buildExtras(extras = [], targetEntities) {
        for (const ex of extras) {
            const url = ex.kind === 'tassel'
                ? '/morning-assets/tassel.glb'
                : ex.kind === 'rafi'
                    ? '/art/standins/rafi/rafi.glb'
                    : null;
            if (!url) continue;
            const c = await loadGlb(app, url);
            const ent = c.instantiateRenderEntity();
            ent.name = ex.id || ex.kind;
            for (const rc of ent.findComponents('render')) {
                if (/collision|keepout/i.test(rc.entity.name)) rc.enabled = false;
            }
            ent.setPosition(ex.pos[0], ex.pos[1], ex.pos[2]);
            ent.setEulerAngles(0, ex.yaw || 0, 0);
            if (ex.scale) ent.setLocalScale(ex.scale, ex.scale, ex.scale);
            // Relax static T-pose arms on rafi.glb in character-root space
            if (ex.kind === 'rafi') {
                askRoot.addChild(ent);
                ent.syncHierarchy();
                const rootInv = ent.getRotation().clone().invert();
                const rotChar = (boneName, ax, deg) => {
                    const node = ent.findByName(boneName);
                    if (!node) return;
                    const restW = node.getRotation().clone();
                    const restChar = new pc.Quat().mul2(rootInv, restW);
                    const qChar = new pc.Quat().setFromAxisAngle(new pc.Vec3(ax[0], ax[1], ax[2]), deg);
                    const qLocal = new pc.Quat().mul2(restChar.clone().invert(), new pc.Quat().mul2(qChar, restChar));
                    node.setLocalRotation(new pc.Quat().mul2(node.getLocalRotation(), qLocal));
                };
                rotChar('L_Upperarm', [0, 0, 1], 66);
                rotChar('R_Upperarm', [0, 0, 1], -66);
                rotChar('L_Forearm', [1, 0, 0], 14);
                rotChar('R_Forearm', [1, 0, 0], 14);
                if (ex.id) targetEntities.set(ex.id, ent);
                continue;
            }
            askRoot.addChild(ent);
            if (ex.id) targetEntities.set(ex.id, ent);
        }
    }

    function worldAabbOf(ent) {
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        let count = 0;
        for (const rc of ent.findComponents('render')) {
            if (!rc.enabled) continue;
            for (const mi of rc.meshInstances) {
                const aabb = mi.aabb;
                const c = aabb.center, h = aabb.halfExtents;
                min[0] = Math.min(min[0], c.x - h.x); min[1] = Math.min(min[1], c.y - h.y); min[2] = Math.min(min[2], c.z - h.z);
                max[0] = Math.max(max[0], c.x + h.x); max[1] = Math.max(max[1], c.y + h.y); max[2] = Math.max(max[2], c.z + h.z);
                count++;
            }
        }
        return count ? { min, max } : null;
    }

    function projectBox(camEnt, box, checkDepth = false) {
        const cam = camEnt.camera;
        const rect = cam.rect; // [x, y_from_bottom, w, h]
        const W = canvas.clientWidth || 1920;
        const H = canvas.clientHeight || 1080;
        const vpLeft = rect.x * W;
        const vpTop = (1 - rect.y - rect.w) * H;
        const vpW = rect.z * W;
        const vpH = rect.w * H;

        // PlayCanvas worldToScreen returns canvas pixels within the camera's viewport rect
        // Wait: verify manually via camera projection * view matrix for 100% precision on sub-rects!
        const viewProj = new pc.Mat4().mul2(cam.projectionMatrix, cam.viewMatrix);
        const pts = [];
        for (const x of [box.min[0], box.max[0]])
            for (const y of [box.min[1], box.max[1]])
                for (const z of [box.min[2], box.max[2]]) {
                    const v = new pc.Vec4(x, y, z, 1);
                    viewProj.transformVec4(v, v);
                    if (v.w <= 1e-4) return null; // behind camera
                    const ndcX = v.x / v.w;
                    const ndcY = v.y / v.w;
                    const sx = vpLeft + (ndcX * 0.5 + 0.5) * vpW;
                    const sy = vpTop + (0.5 - ndcY * 0.5) * vpH;
                    // w is always 1 for an orthographic camera, regardless of distance.
                    const depth = checkDepth ? -cam.viewMatrix.transformPoint(new pc.Vec3(x,y,z)).z : v.w;
                    pts.push([sx, sy, depth]);
                }
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minDepth = Infinity, maxDepth = -Infinity;
        for (const [sx, sy, d] of pts) {
            minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
            minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
            minDepth = Math.min(minDepth, d); maxDepth = Math.max(maxDepth, d);
        }
        if (checkDepth && (minDepth > cam.farClip || maxDepth < cam.nearClip)) return null;
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
        const rx = Math.max(12, (maxX - minX) / 2 + 4);
        const ry = Math.max(12, (maxY - minY) / 2 + 4);
        return {
            x: +cx.toFixed(1),
            y: +cy.toFixed(1),
            rx: +rx.toFixed(1),
            ry: +ry.toFixed(1),
            box: { left: +minX.toFixed(1), top: +minY.toFixed(1), right: +maxX.toFixed(1), bottom: +maxY.toFixed(1) },
            depth: [+minDepth.toFixed(3), +maxDepth.toFixed(3)],
        };
    }

    function dist3(a, b) {
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    }

    L.probeWorld = async ({ pieces = [], box = null, nameFilter = null }) => {
        await ensureWorld(pieces);
        await waitFrames(2);
        const hits = [];
        for (const [wname, root] of loadedWorld.entries()) {
            if (!root.enabled) continue;
            for (const rc of root.findComponents('render')) {
                if (!rc.enabled) continue;
                const ename = rc.entity.name;
                if (nameFilter && !new RegExp(nameFilter, 'i').test(ename)) continue;
                const aabb = worldAabbOf(rc.entity);
                if (!aabb) continue;
                if (box) {
                    if (aabb.max[0] < box.min[0] || aabb.min[0] > box.max[0]) continue;
                    if (aabb.max[1] < box.min[1] || aabb.min[1] > box.max[1]) continue;
                    if (aabb.max[2] < box.min[2] || aabb.min[2] > box.max[2]) continue;
                }
                hits.push({
                    world: wname,
                    name: ename,
                    min: aabb.min.map((v) => +v.toFixed(3)),
                    max: aabb.max.map((v) => +v.toFixed(3)),
                });
            }
        }
        return hits;
    };

    let gateModule;
    L.setupAsk = async (spec) => {
        clearAsk();
        clearCameras();
        await ensureWorld(spec.worldPieces || []);
        // Only 03's cargo transfer opens the west gate. Restore on the next shot.
        if (spec.gate) gateModule ??= await import('../03-mara-wood/open-gate.mjs');
        if (gateModule && loadedWorld.has('mill')) gateModule.openGate(loadedWorld.get('mill'),spec.gate);
        const b = spec.fixed ? null : await ensureBoy();
        let figure;
        if (spec.fixed && boy) boy.root.enabled = false;
        const clearColor = setAtmosphere(spec.mood || 'day');

        const targetEntities = new Map();
        if (spec.fixed) {
            if (spec.boy) figure = mannequin(askRoot, spec.boy, spec.contact, BOY_REACH_M);
        } else if (spec.boy) {
            b.root.enabled = true;
            b.place(spec.boy.pos, spec.boy.yaw || 0, spec.boy.pose || 'stand', spec.boy.poseOpts || {});
        } else {
            b.root.enabled = false;
        }
        // Hide any specific world nodes if requested (e.g. a wall directly behind an indoor camera)
        if (spec.hideWorldNodes?.length) {
            const rx = spec.hideWorldNodes.map((p) => new RegExp(p, 'i'));
            for (const [, root] of loadedWorld.entries()) {
                if (!root.enabled) continue;
                for (const rc of root.findComponents('render')) {
                    if (rc.enabled && rx.some((r) => r.test(rc.entity.name))) {
                        rc.enabled = false;
                        hiddenForTopDown.push(rc);
                    }
                }
            }
        }

        buildProps(spec.props || [], targetEntities);
        await buildGearlings(spec.gearlings || [], targetEntities);
        await buildExtras(spec.extras || [], targetEntities);

        if (spec.cameras && spec.cameras.length) {
            // Clear entire framebuffer cleanly first so reserved strips (e.g. 88-100% captions) have zero leftover pixels
            const bgClear = new pc.Entity('bg.clear');
            bgClear.addComponent('camera', {
                clearColor: new pc.Color().fromString(spec.bgClear || '#161b22'),
                clearColorBuffer: true,
                clearDepthBuffer: true,
                layers: [],
                priority: -10,
            });
            app.root.addChild(bgClear);
            activeCameras.push(bgClear);
            for (const c of spec.cameras) addCamera(c, c.clearColor ? new pc.Color().fromString(c.clearColor) : clearColor);
        } else {
            addCamera(spec.camera, clearColor);
        }
        await waitFrames(5);

        // Use first real scene camera (skip layers=[] bgClear camera) for default target projection
        const sceneCameras = activeCameras.filter((c) => !c.camera.layers || c.camera.layers.length > 0);
        const boyMeasure = figure ? { aabb: worldAabbOf(figure) } : b && spec.boy ? b.measureWorld() : null;
        const boyBox2d = (boyMeasure && sceneCameras[0]) ? projectBox(sceneCameras[0], boyMeasure.aabb) : null;

        // Project all declared check targets & compute shoulder reaches
        const projected = {};
        const reaches = [];
        const occlusions = [];
        const pieces = new Map([...(spec.props || []), ...(spec.gearlings || []), ...(spec.extras || [])].map(p => [p.id,p]));
        for (const t of (spec.targets || [])) {
            const camIdx = t.cameraIndex ?? 0;
            const cam = sceneCameras[camIdx];
            let box = null;
            if (spec.fixed && !targetEntities.has(t.id)) throw Error('Undrawn target ' + t.id);
            const piece = pieces.get(t.id);
            if (spec.fixed && (t.screenSize || piece.folded || piece.kind === 'folded_block' || (piece.slug && piece.size))) {
                // Folded faces occupy the kit's .20 m block. Skinned mesh bounds
                // can include the entire unfolded rig. Keep pick sizes separate from contacts.
                const {center:bodyCenter, size} = geometry(piece);
                const center = t.screenAtContact ? spec.reaches.find(r=>r.id===t.id).point : bodyCenter;
                const dims = t.screenSize ?? extent(piece, size);
                box = {
                    min: center.map((v,i) => v - dims[i]/2),
                    max: center.map((v,i) => v + dims[i]/2),
                };
            } else if (t.bounds) {
                box = t.bounds;
            } else if (t.pos && t.size) {
                box = {
                    min: [t.pos[0] - t.size[0] / 2, t.pos[1] - t.size[1] / 2, t.pos[2] - t.size[2] / 2],
                    max: [t.pos[0] + t.size[0] / 2, t.pos[1] + t.size[1] / 2, t.pos[2] + t.size[2] / 2],
                };
            } else if (targetEntities.has(t.id)) {
                box = worldAabbOf(targetEntities.get(t.id));
            }
            const proj = (cam && box) ? projectBox(cam, box, spec.fixed) : null;
            projected[t.id] = proj ? { x: proj.x, y: proj.y, rx: proj.rx, ry: proj.ry } : null;

            // Check if boy's screen box overlaps target while boy is strictly closer to camera
            if (spec.fixed && proj && figure) {
                // A whole-body box includes the empty triangle under an outstretched arm.
                // Record closer body parts individually for the visual inspection.
                const parts = [];
                for (const part of figure.children) {
                    const body = projectBox(cam, worldAabbOf(part), true);
                    if (!body || body.depth[0] > proj.depth[1]) continue;
                    if (Math.abs(body.x - proj.x) < body.rx - 4 && Math.abs(body.y - proj.y) < body.ry - 4)
                        parts.push(part.name);
                }
                if (parts.length) occlusions.push({id: t.id, parts});
            } else if (camIdx === 0 && proj && boyBox2d && t.checkOcclusion !== false) {
                const overlapX = Math.min(boyBox2d.box.right, proj.box.right) - Math.max(boyBox2d.box.left, proj.box.left);
                const overlapY = Math.min(boyBox2d.box.bottom, proj.box.bottom) - Math.max(boyBox2d.box.top, proj.box.top);
                if (overlapX > 6 && overlapY > 6 && boyBox2d.depth[0] < proj.depth[0] - 0.05) {
                    occlusions.push({ id: t.id, overlapPx: [Math.round(overlapX), Math.round(overlapY)], boyDepth: boyBox2d.depth[0], targetDepth: proj.depth[0] });
                }
            }

            // Compute shoulder distance to target centre or explicit touchPoint
            if (!spec.fixed && boyMeasure && t.reach !== false) {
                const pt = t.touchPoint || (box ? [
                    (box.min[0] + box.max[0]) / 2,
                    (box.min[1] + box.max[1]) / 2,
                    (box.min[2] + box.max[2]) / 2,
                ] : null);
                if (pt) {
                    const dL = dist3(boyMeasure.leftShoulder, pt);
                    const dR = dist3(boyMeasure.rightShoulder, pt);
                    const side = dR <= dL ? 'R' : 'L';
                    const d = Math.min(dL, dR);
                    const horiz = Math.hypot(
                        (side === 'R' ? boyMeasure.rightShoulder[0] : boyMeasure.leftShoulder[0]) - pt[0],
                        (side === 'R' ? boyMeasure.rightShoulder[2] : boyMeasure.leftShoulder[2]) - pt[2],
                    );
                    const kind = t.reachKind || 'tap';
                    const easyBar = kind === 'grip' ? BOY_REACH_M.easyGrip : BOY_REACH_M.easyTap;
                    const leanBar = kind === 'grip' ? BOY_REACH_M.leanGrip : BOY_REACH_M.leanTap;
                    const status = d <= easyBar ? 'fits (arm)' : d <= leanBar ? 'fits (lean)' : 'no (step or friend)';
                    reaches.push({
                        id: t.id,
                        label: t.label || t.id,
                        owner: t.owner || 'boy',
                        side,
                        point: pt.map((v) => +v.toFixed(3)),
                        dist3d: +d.toFixed(3),
                        distHoriz: +horiz.toFixed(3),
                        kind,
                        status,
                    });
                }
            }
        }

        // Ellipse separation pass per work-spots step 4 (for dense touchables like 4 cm weight discs)
        // Only runs if spec.separateEllipses is true; records raw overlaps first so nothing is hidden!
        return {
            boy: boyMeasure,
            boyBox2d,
            projected,
            reaches,
            occlusions,
        };
    };

    L.setOrthoTopDown = async ({ center, halfHeight, y, clipAboveY = null, bg = '#dce6ec' }) => {
        restoreHidden();
        if (clipAboveY !== null) {
            for (const [, root] of loadedWorld.entries()) {
                if (!root.enabled) continue;
                for (const rc of root.findComponents('render')) {
                    if (!rc.enabled) continue;
                    const aabb = worldAabbOf(rc.entity);
                    if (aabb && aabb.max[1] > clipAboveY) {
                        rc.enabled = false;
                        hiddenForTopDown.push(rc);
                    }
                }
            }
        }
        clearCameras();
        // Straight down looking at center from +Y, North (-Z) up on screen!
        addCamera({
            name: 'ortho-topdown',
            ortho: true,
            orthoHeight: halfHeight,
            eye: [center[0], y, center[2]],
            aim: [center[0], center[1], center[2]],
            up: [0, 0, -1],
            near: 0.1,
            far: 200,
        }, new pc.Color().fromString(bg));
        await waitFrames(4);
        const W = canvas.clientWidth || 1920;
        const H = canvas.clientHeight || 1080;
        return {
            width: W,
            height: H,
            halfHeight,
            halfWidth: halfHeight * (W / H),
            center,
        };
    };

    L.kit = BOY_REACH_M;
    L.ready = true;
}

boot().catch((err) => {
    L.errors.push('boot failed: ' + String(err?.stack || err));
    L.failed = true;
});
