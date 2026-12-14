// The Gearlings' engine test page. It boots PlayCanvas 2.24 on WebGPU, lights a plain matte ground the way
// the game lights its world (the shared day sky, its sun, the game's tone curve), loads one copy of one
// Gearling from /models/<slug>/ (?model=SLUG&copy=plain|web|lite) through lib/gearling.js, and answers
// run.mjs and film.mjs through window.__gt.run(part, args). Everything it knows about the Gearling comes from
// the model's rig map (rig-map.json) and the file: no joint or clip list of its own.
//
// Time: everything moves on the game clock. __gt.frame() advances it exactly one fixed step (1/30 s) and
// draws once; the engine's own tick runs with timeScale 0, so nothing drawn depends on the wall clock, and
// nothing here calls Math.random. Only `cost` reads performance.now(), to measure, never to move anything.
import * as pc from 'playcanvas';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { GameClock } from '/clock/index.ts';
import { Gearling, loadContainer, evenSkinCounts, turnDeg, BLINK, AUTO, DART, LOOK_BLINK } from './lib/gearling.js';
import { parseGlb, sample, keyValue } from './lib/glb.js';
import { skinnedParts, skinEngine, skinFile, boxOf, outside, pokes, fileCullBoxes } from './lib/skin.js';
import * as M from './lib/m.js';
import { studioAtlas } from './lib/studio-light.js';

const G = window.__gt;
const FPS = 30;
const STEP_MS = 1000 / FPS;
const RAD = Math.PI / 180;
const q = new URLSearchParams(location.search);
const SLUG = q.get('model') || 'standin';
const COPY = q.get('copy') || 'web';
const studio = q.get('studio') === '1';
const FILES = { plain: (s) => `${s}.plain.glb`, web: (s) => `${s}.glb`, lite: (s) => `${s}.lite.glb` };
const MODEL_DIR = `/models/${SLUG}/`;

// The look, from the shared sky's README (art/3d/m1/env/README.md, library aw-env-sky 1.0.0) and the game's
// stage (src/stage/stage.ts:39 clear colour and field of view; src/world/sky/tone.ts and light.ts: camera
// frame, 4 samples, neutral tone curve).
const LOOK = {
    sky: '/library/aw-env-sky/day-sky.hdr',
    sunColor: [1.0, 0.967299, 0.906463],
    sunIntensity: 1.7036,
    sunAxis: [1, 0, 1], sunAngle: 40,          // shines along (0.4545, -0.766, -0.4545)
    clear: [0.55, 0.66, 0.78],
    fov: 50,
    samples: 4,
    ground: 0.5                                  // test-page choice: a plain mid-grey (sRGB 0.5), metal 0, rough 1
};

// The game camera, from src/game/index.ts lines 21-22: the camera stands at (0, 2.2, 6) and looks at
// (0, 0.6, 0), field of view 50 (src/stage/stage.ts:39). Kept: its distance and its downward angle.
const GAME_SRC = { file: 'src/game/index.ts:21-22, fov src/stage/stage.ts:39', position: [0, 2.2, 6], target: [0, 0.6, 0], fov: 50 };

// The game's own sun shadows (src/world/sky/light.ts:44, SHADOW_LOOK.high): used whenever the camera is the game
// camera, so game-distance pictures carry the shadow the game draws there. Closer cameras get one 4096 cascade
// fitted to the view instead (a test-page choice, so close-ups show the contact shadow sharply).
const GAME_SHADOW = { resolution: 2048, cascades: 4, distribution: 0.72, type: pc.SHADOW_PCF5_16F, distance: 170, bias: 0.18, normalBias: 0.045, blend: 0.12, from: 'src/world/sky/light.ts:44 SHADOW_LOOK.high' };
const FIT_SHADOW = { resolution: 4096, cascades: 1, distribution: 0.5, type: pc.SHADOW_PCF5_16F, bias: 0.18, normalBias: 0.045, blend: 0 };

// ---------------------------------------------------------------------------------------------------------
let app, device, camera, cframe, sun, ground, clock;
let rig, gltf, parts, rootIndex, loaded, fileBytes, cullBoxes, file;
let gs = [];               // the Gearlings on stage; gs[0] answers the parts
let view = null;           // the camera now: { name, target, yaw, pitch, distance, fov }
let T = 0;                 // game time, seconds
const tickers = [];        // per-step hooks (films use them for moving targets)
const B = {};              // boxes from the file, in the root's frame: rest, block
let GAME = null;
let marker = null;         // a small sphere films use to show where the eyes are told to look
let panelEl = null;

const v3 = (a) => new pc.Vec3(a[0], a[1], a[2]);
const r4 = (x, d = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);
const arr = (v, d = 4) => [r4(v.x, d), r4(v.y, d), r4(v.z, d)];

async function boot() {
    const canvas = document.getElementById('c');
    // WebGPU, the way the games run. `?device=webgl2` (the runner's --gl) starts the fallback instead, to prove the
    // page's own shader code in its second language (the corneas' catchlight and lid shade are written in both).
    const gl = q.get('device') === 'webgl2';
    device = await pc.createGraphicsDevice(canvas, {
        deviceTypes: [gl ? pc.DEVICETYPE_WEBGL2 : pc.DEVICETYPE_WEBGPU], antialias: false, alpha: false, powerPreference: 'high-performance'
    });
    if (gl ? !device.isWebGL2 : !device.isWebGPU) { const got = device.deviceType; device.destroy(); throw new Error(`the engine started ${got}, not ${gl ? 'WebGL2' : 'WebGPU'}`); }
    device.maxPixelRatio = 1;

    const opts = new pc.AppOptions();
    opts.graphicsDevice = device;
    opts.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
    opts.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
    app = new pc.AppBase(canvas);
    app.init(opts);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    app.timeScale = 0;          // the engine's own clock moves nothing; the game clock does
    app.autoRender = false;     // a frame is drawn only when __gt.frame() asks for one

    pc.meshoptInitialize({ decoder: MeshoptDecoder });
    pc.basisInitialize({ glueUrl: '/vendor/basis/basis.wasm.js', wasmUrl: '/vendor/basis/basis.wasm.wasm', numWorkers: 2 });

    // Camera, lit like the game: neutral tone curve, sRGB, the sky only as light (not drawn).
    camera = new pc.Entity('camera');
    camera.addComponent('camera', {
        fov: LOOK.fov, nearClip: 0.01, farClip: 600, clearColor: new pc.Color(...LOOK.clear),
        toneMapping: pc.TONEMAP_NEUTRAL, gammaCorrection: pc.GAMMA_SRGB
    });
    camera.camera.layers = camera.camera.layers.filter((id) => id !== pc.LAYERID_SKYBOX);
    app.root.addChild(camera);
    cframe = new pc.CameraFrame(app, camera.camera);
    cframe.rendering.samples = LOOK.samples;
    cframe.rendering.toneMapping = pc.TONEMAP_NEUTRAL;
    cframe.rendering.renderTargetScale = 1;
    cframe.bloom.intensity = 0;
    cframe.grading.enabled = false;
    cframe.update();

    sun = new pc.Entity('sun');
    sun.addComponent('light', {
        type: 'directional', color: new pc.Color(...LOOK.sunColor), intensity: LOOK.sunIntensity,
        castShadows: true, shadowResolution: 4096, numCascades: 1, shadowDistance: 8,
        shadowType: pc.SHADOW_PCF5_16F, shadowBias: 0.18, normalOffsetBias: 0.045
    });
    sun.setRotation(new pc.Quat().setFromAxisAngle(v3(LOOK.sunAxis).normalize(), LOOK.sunAngle));
    app.root.addChild(sun);

    const gm = new pc.StandardMaterial();
    gm.name = 'ground';
    const grey = studio ? 0.72 : LOOK.ground;
    gm.diffuse = new pc.Color(grey, grey, grey);
    gm.useMetalness = true; gm.metalness = 0; gm.gloss = 0;
    gm.update();
    ground = new pc.Entity('ground');
    ground.addComponent('render', { type: 'plane', material: gm, castShadows: false, receiveShadows: true });
    ground.setLocalScale(800, 1, 800);
    app.root.addChild(ground);

    if (studio) {
        document.body.classList.add('studio');
        app.scene.envAtlas = studioAtlas(device);
        sun.setEulerAngles(20, -32, 18);
        sun.light.color = new pc.Color(1, 0.985, 0.96);
        sun.light.intensity = 0.78;
        sun.light.shadowIntensity = 0.62;
        cframe.ssao.enabled = true;
        cframe.ssao.type = pc.SSAOTYPE_COMBINE;
        cframe.ssao.radius = 0.12;
        cframe.ssao.intensity = 0.7;
        cframe.ssao.power = 1.5;
        cframe.ssao.samples = 20;
        cframe.update();
        camera.camera.clearColor = new pc.Color(0.83, 0.83, 0.83);
    } else {
        await sky();
    }
    app.start();
    clock = new GameClock();
}

function sky() {
    return new Promise((resolve, reject) => {
        const asset = new pc.Asset('day-sky', 'texture', { url: LOOK.sky }, { mipmaps: false });
        asset.ready(() => {
            app.scene.envAtlas = pc.EnvLighting.generateAtlas(pc.EnvLighting.generateLightingSource(asset.resource));
            resolve();
        });
        asset.on('error', (e) => reject(new Error(`sky: ${e}`)));
        app.assets.add(asset);
        app.assets.load(asset);
    });
}

// ---------------------------------------------------------------------------------------------------------
// The model: the file read twice, once by the engine and once by the page's own reader (glb.js) for the
// checks that need the file's own numbers (rest pose, clips, CPU skinning for boxes).
async function loadModel() {
    rig = await (await fetch(`${MODEL_DIR}rig-map.json`)).json();
    if (!FILES[COPY]) throw new Error(`copy ${COPY}: use plain, web or lite`);
    file = FILES[COPY](SLUG);
    const buf = await (await fetch(MODEL_DIR + file)).arrayBuffer();
    fileBytes = buf.byteLength;
    gltf = await parseGlb(buf, file);
    parts = skinnedParts(gltf);
    rootIndex = gltf.byName.get(rig.root)?.index;
    if (rootIndex === undefined) throw new Error(`root ${rig.root} is not in ${file}`);
    cullBoxes = fileCullBoxes(gltf, parts, rootIndex);
    B.rest = boxOf(skinFile(gltf, parts, gltf.pose(null, 0), rootIndex));
    const fold = clipEnding('block');
    if (fold && gltf.animations.has(fold)) B.block = boxOf(skinFile(gltf, parts, gltf.pose(fold, gltf.animations.get(fold).duration), rootIndex));
    loaded = await loadContainer(app, MODEL_DIR + file, file);
    GAME = gameCamera();
    stage({ count: 1 });
}

/** The clip that folds (ends in the block from the working body) or unfolds, from the rig map. */
function clipEnding(state) {
    for (const [n, c] of Object.entries(rig.clips || {})) if (c.ends_in === state && c.starts_in !== state) return n;
    return null;
}
function clipStarting(state) {
    for (const [n, c] of Object.entries(rig.clips || {})) if (c.starts_in === state && c.ends_in !== state) return n;
    return null;
}

function gameCamera() {
    const gc = rig.look && rig.look.game_camera;
    if (gc && Number.isFinite(gc.distance_m) && Number.isFinite(gc.pitch_deg)) {
        return { distance: gc.distance_m, pitch: gc.pitch_deg, fov: gc.fov_deg ?? LOOK.fov, from: 'rig map look.game_camera (distance_m, pitch_deg, fov_deg)' };
    }
    const d = M.sub(GAME_SRC.position, GAME_SRC.target);
    return {
        distance: Math.hypot(...d), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])) / RAD, fov: GAME_SRC.fov,
        from: `${GAME_SRC.file}: camera (0, 2.2, 6) looking at (0, 0.6, 0)`
    };
}

/** Puts `count` Gearlings on stage: one at the origin, or a row along X `spacing` metres apart. */
function stage({ count = 1, spacing = null, positions = null } = {}) {
    for (const g of gs) g.destroy();
    gs = [];
    const step = spacing ?? Math.max(rig.size_working_m?.width ?? 0.3, rig.block_edge_m ?? 0.2) * 2.2;
    for (let i = 0; i < count; i++) {
        const g = new Gearling(app, loaded, rig, { name: `${SLUG}-${i}`, seed: 1 + i, cullBoxes });
        const p = positions ? positions[i] : [(i - (count - 1) / 2) * step, 0, 0];
        g.entity.setPosition(p[0], p[1], p[2]);
        gs.push(g);
    }
    for (const g of gs) g.update(T);
    return { count: gs.length, positions: gs.map((g) => arr(g.entity.getPosition())) };
}

// ---------------------------------------------------------------------------------------------------------
// The camera. Yaw 0 looks at the Gearling's front (+Z); yaw 90 stands on its left (+X). Pitch looks down.
function worldOf(g, p) {
    const out = new pc.Vec3();
    g.entity.getWorldTransform().transformPoint(v3(p), out);
    return [out.x, out.y, out.z];
}
function eyesMid(g = gs[0]) {
    const ps = (rig.eyes ? Object.values(rig.eyes) : []).map((e) => g.need(e.joint).getPosition());
    if (!ps.length) return worldOf(g, B.rest.centre);
    const m = ps.reduce((a, p) => [a[0] + p.x, a[1] + p.y, a[2] + p.z], [0, 0, 0]);
    return m.map((x) => x / ps.length);
}
function eyeSpread(g = gs[0]) {
    const ps = (rig.eyes ? Object.values(rig.eyes) : []).map((e) => g.need(e.joint).getPosition());
    return ps.length > 1 ? ps[0].distance(ps[1]) : 0.1;
}
const fitDistance = (box, k = 0.9, fov = LOOK.fov) => k * 0.5 * Math.hypot(...box.size) / Math.sin((fov / 2) * RAD);

/** A named camera. o may change yaw, pitch, distance, target, fov, and which box frames it (rest or block). */
function viewFor(name, o = {}) {
    const g = gs[0];
    const box = o.box === 'block' && B.block ? B.block : B.rest;
    const target = o.target ?? worldOf(g, box.centre);
    // a cube's bounding sphere hugs it far more tightly than the working body's does, so the block stands back further
    const fit = fitDistance(box) * (box === B.block ? 1.4 : 1.0);
    const presets = {
        game: { yaw: 30, pitch: GAME.pitch, distance: GAME.distance, fov: GAME.fov },
        close: { yaw: 30, pitch: 15, distance: fit },
        front: { yaw: 0, pitch: 6, distance: fit },
        side: { yaw: 90, pitch: 6, distance: fit },
        back: { yaw: 180, pitch: 6, distance: fit },
        top: { yaw: 0, pitch: 89.5, distance: fit },
        face: { yaw: 0, pitch: 4, distance: Math.max(0.12, (eyeSpread(g) * 2.4) / Math.tan((LOOK.fov / 2) * RAD)) }
    };
    const p = presets[name];
    if (!p) throw new Error(`camera ${name}: use ${Object.keys(presets).join(', ')}`);
    return {
        name, target: name === 'face' && !o.target ? eyesMid(g) : target, radius: 0.5 * Math.hypot(...box.size),
        yaw: o.yaw ?? p.yaw, pitch: o.pitch ?? p.pitch, distance: o.distance ?? p.distance, fov: o.fov ?? p.fov ?? LOOK.fov
    };
}

function applyView() {
    if (!view) return;
    const cam = camera.camera;
    if (view.ortho) {
        // straight-on orthographic views (size, light): no perspective, so a height reads the same anywhere in the picture
        const o = view.ortho;
        if (cam.projection !== pc.PROJECTION_ORTHOGRAPHIC) cam.projection = pc.PROJECTION_ORTHOGRAPHIC;
        cam.orthoHeight = o.height;
        cam.nearClip = 0.05; cam.farClip = 50;
        camera.setPosition(o.position[0], o.position[1], o.position[2]);
        camera.lookAt(view.target[0], view.target[1], view.target[2]);
        setShadows(FIT_SHADOW);
        sun.light.shadowDistance = o.shadowDistance;
        return;
    }
    if (cam.projection !== pc.PROJECTION_PERSPECTIVE) { cam.projection = pc.PROJECTION_PERSPECTIVE; cam.farClip = 600; }
    const { target, yaw, pitch, distance, fov } = view;
    const cp = Math.cos(pitch * RAD);
    camera.setPosition(target[0] + distance * Math.sin(yaw * RAD) * cp, target[1] + distance * Math.sin(pitch * RAD), target[2] + distance * Math.cos(yaw * RAD) * cp);
    camera.lookAt(target[0], target[1], target[2]);
    camera.camera.fov = fov;
    camera.camera.nearClip = Math.max(0.004, distance * 0.02);
    const game = view.name === 'game' || view.shadows === 'game';
    setShadows(game ? GAME_SHADOW : FIT_SHADOW);
    // fitted: far enough to hold the Gearling and its shadow behind it, and no further (finer shadow texels)
    sun.light.shadowDistance = game ? GAME_SHADOW.distance : (view.shadowDistance ?? distance + Math.max(0.4, 3 * (view.radius ?? 0.3)));
}
let shadowNow = null;
function setShadows(s) {
    if (shadowNow === s) return;
    const l = sun.light;
    l.shadowResolution = s.resolution; l.numCascades = s.cascades; l.cascadeDistribution = s.distribution;
    l.shadowType = s.type; l.shadowBias = s.bias; l.normalOffsetBias = s.normalBias; l.cascadeBlend = s.blend;
    shadowNow = s;
}

function setView(v) {
    view = { ...v };
    applyView();
    return describeView();
}
const describeView = () => (view?.ortho ? { name: view.name, target: view.target.map((x) => r4(x)), projection: 'orthographic', orthoHeight: r4(view.ortho.height), position: arr(camera.getPosition()), shadows: 'fitted: one 4096 cascade to ' + r4(sun.light.shadowDistance, 2) + ' m' } : view ? { name: view.name, target: view.target.map((x) => r4(x)), yaw: r4(view.yaw, 3), pitch: r4(view.pitch, 3), distance: r4(view.distance), fov: view.fov, position: arr(camera.getPosition()), shadows: shadowNow === GAME_SHADOW ? 'game (' + GAME_SHADOW.from + ')' : 'fitted: one 4096 cascade to ' + r4(sun.light.shadowDistance, 2) + ' m' } : null);

// ---------------------------------------------------------------------------------------------------------
// One step of the game clock, then one drawn frame.
function stepGame() {
    clock.advance(STEP_MS);
    T = clock.now / 1000;
    for (const f of tickers) f(T);
    for (const g of gs) g.update(T);
    applyView();
}
function draw() {
    app.renderNextFrame = true;
    return new Promise((resolve) => app.once('frameend', resolve));
}
async function frame() {
    stepGame();
    await draw();
    return T;
}

// ---------------------------------------------------------------------------------------------------------
// Parts.

function partLoad() {
    const json = gltf.json;
    let vertices = 0, triangles = 0, primitives = 0;
    for (const n of gltf.nodes) {
        if (n.mesh === undefined) continue;
        for (const p of json.meshes[n.mesh].primitives) {
            const count = json.accessors[p.attributes.POSITION].count;
            vertices += count;
            triangles += (p.indices !== undefined ? json.accessors[p.indices].count : count) / 3;
            primitives++;
        }
    }
    const g = gs[0];
    const meshInstances = [];
    for (const r of g.model.findComponents('render')) {
        for (const mi of r.meshInstances) {
            meshInstances.push({
                node: r.entity.name, drawn: r.enabled && r.entity.enabled, vertices: mi.mesh.vertexBuffer?.numVertices ?? null,
                triangles: (mi.mesh.primitive?.[0]?.count ?? 0) / 3, skinned: !!mi.skinInstance, morph: !!mi.morphInstance,
                castShadow: mi.castShadow, material: mi.material?.name ?? null
            });
        }
    }
    const drawn = meshInstances.filter((m) => m.drawn);
    const textures = (loaded.container.textures || []).map((a) => {
        const t = a.resource || a;
        return { name: a.name ?? t.name, width: t.width, height: t.height, format: pc.pixelFormatInfo.get(t.format)?.name ?? t.format, mipmaps: t.mipmaps, levels: t._levels?.length ?? null };
    });
    const images = (json.images || []).map((im) => ({ name: im.name ?? null, mimeType: im.mimeType ?? null, bytes: im.bufferView !== undefined ? json.bufferViews[im.bufferView].byteLength : null }));
    const clips = [];
    const names = new Set([...Object.keys(rig.clips || {}), ...gltf.animations.keys(), ...loaded.tracks.keys()]);
    for (const name of names) {
        const rc = rig.clips?.[name];
        clips.push({
            name, rigLength: rc?.length ?? null, loop: rc?.loop ?? false,
            fileLength: gltf.animations.has(name) ? r4(gltf.animations.get(name).duration) : null,
            engineLength: loaded.tracks.has(name) ? r4(loaded.tracks.get(name).duration) : null,
            channels: gltf.animations.get(name)?.channels.length ?? null
        });
    }
    return {
        model: SLUG, copy: COPY, file, bytes: fileBytes,
        jsonBytes: JSON.stringify(json).length,
        nodes: json.nodes.length, skins: (json.skins || []).length, joints: (json.skins || []).map((s) => s.joints.length),
        meshes: (json.meshes || []).length, primitives, vertices, triangles,
        morphTargets: (json.meshes || []).map((m, i) => ({ mesh: m.name, targets: gltf.targetNames(i) })),
        engine: {
            meshInstances, drawnMeshInstances: drawn.length,
            drawCalls: { forward: drawn.length, shadow: drawn.filter((m) => m.castShadow).length, note: 'one draw call per drawn mesh instance in the camera pass, one more per caster in the sun shadow pass (one cascade)' },
            vertices: drawn.reduce((a, m) => a + (m.vertices || 0), 0), triangles: drawn.reduce((a, m) => a + m.triangles, 0)
        },
        textures, images, clips,
        extensionsUsed: json.extensionsUsed || [], extensionsRequired: json.extensionsRequired || [],
        missingNodes: (rig.expect_nodes || []).filter((n) => !gltf.byName.has(n)), duplicateNodes: gltf.duplicates,
        engineMissing: g.missing, engineDuplicates: g.duplicates, unbound: g.unbound,
        cullBoxes: Object.fromEntries(Object.entries(cullBoxes).map(([k, b]) => [k, { min: b.min.map((x) => r4(x)), max: b.max.map((x) => r4(x)), samples: b.samples }])),
        boxes: { rest: boxJson(B.rest), block: B.block ? boxJson(B.block) : null },
        gameCamera: { distance: r4(GAME.distance), pitch: r4(GAME.pitch, 3), fov: GAME.fov, from: GAME.from }
    };
}
const boxJson = (b) => ({ min: b.min.map((x) => r4(x)), max: b.max.map((x) => r4(x)), size: b.size.map((x) => r4(x)), centre: b.centre.map((x) => r4(x)) });

/** The fold held at x (0 = working body, 1 = the block), on the clip the rig map says ends in the block, as the
 *  checks and size parts find it (the runtime's own setFold names the clip `fold`). */
function foldTo(g, x) {
    const name = clipEnding('block');
    if (!name) throw new Error('fold: no clip ends in the block (rig map ends_in: "block")');
    return g.hold(name, Math.min(1, Math.max(0, Number(x))) * g.duration(name));
}

/** Sets one Gearling's pose for a picture: a fold amount, a held clip time, or rest. */
function poseOne(g, { clip = null, t = 0, fold = null, still = true, look = null } = {}) {
    if (fold !== null && fold !== undefined) foldTo(g, fold);
    else if (clip) {
        if (!g.duration(clip)) throw new Error(`clip ${clip} is not in the file`);
        g.hold(clip, Math.min(t, g.duration(clip)));
    } else g.rest();
    g.autoBlinks = !still; g.autoGlances = !still;
    g.setStill(!!still, T - 1);
    g.lookAt(lookPoint(look), { at: T - 1 });
}
function lookPoint(look) {
    if (!look) return null;
    if (look === 'camera') return arr(camera.getPosition());
    if (Array.isArray(look)) return look;
    throw new Error('look: a point [x, y, z] or "camera"');
}

function partPose(a) {
    if (gs.length !== 1) stage({ count: 1 });
    setPanel(false);
    const name = a.camera || 'close';
    const box = a.box ?? ((a.fold ?? 0) >= 0.5 ? 'block' : 'rest');
    setView(viewFor(name, { ...a, box }));
    // Two pictures that tell a dent from a shadow: `shadows: false` (the sun casts none) and `sun: "mirror"` (the same
    // sun from the Gearling's other side). A mark that goes with the shadows, or changes sides with the sun, is a
    // cast shadow; one that stays is in the surface or its baked shade.
    sun.light.castShadows = a.shadows !== false;
    sun.setRotation(new pc.Quat().setFromAxisAngle(v3(a.sun === 'mirror' ? [LOOK.sunAxis[0], -LOOK.sunAxis[1], -LOOK.sunAxis[2]] : LOOK.sunAxis).normalize(), LOOK.sunAngle));
    // `sky: false` draws this picture with no sky at all (no light from it and nothing of it mirrored); `wet: {...}` puts
    // numbers over the catchlight's and the lid shade's for this picture (the wet-eye check's with-and-without pairs).
    skyAtlas ??= app.scene.envAtlas;
    app.scene.envAtlas = a.sky === false ? null : skyAtlas;
    poseOne(gs[0], a);
    gs[0].wetLook(a.wet ?? null);
    gs[0].eyeBlinks = [];
    setLids(gs[0], a.lids ?? null);                 // lids: 0 open .. 1 shut, both eyes held there
    if (a.wink) gs[0].blinkAt(T - 2, { eye: a.wink, hold: 3600 });      // wink: 'L' or 'R' held shut alone (ordered before the still)
    gs[0].update(T);
    if (a.gaze) {       // gaze: [yaw to its left, pitch up, metres] in the eyes' own rest axes, from the middle of the eyes
        const { mid, F, L, U } = gs[0].pairFrame();
        const y = a.gaze[0] * RAD, q = a.gaze[1] * RAD, d = a.gaze[2] ?? 2;
        const k = [d * Math.cos(q) * Math.cos(y), d * Math.cos(q) * Math.sin(y), d * Math.sin(q)];
        gs[0].lookAt(['x', 'y', 'z'].map((i) => mid[i] + k[0] * F[i] + k[1] * L[i] + k[2] * U[i]), { at: T - 1, blink: false });
        gs[0].update(T);
    }
    const t = a.fold !== null && a.fold !== undefined ? r4(Math.min(1, Math.max(0, Number(a.fold))) * gs[0].duration(clipEnding('block'))) : a.clip ? Math.min(a.t ?? 0, gs[0].duration(a.clip)) : 0;
    return { clip: a.fold !== null && a.fold !== undefined ? clipEnding('block') : a.clip ?? null, t, camera: name, fold: a.fold ?? null, still: a.still ?? true, look: a.look ?? null, view: describeView(), state: gs[0].state(), eyesAt: eyesInPicture(gs[0]) };
}
let skyAtlas;

/**
 * Where each eye is in the picture, in canvas pixels from the top left: its middle (`c`), the eyeball's radius (`r`)
 * and its iris's (`iris`), and on the eyeball the tips of its socket's forward (`socket`), of where it points now
 * (`pupil`) and of the catchlight's own direction (`glint`). `glassLit` says whether the eye glass takes the lights.
 */
function eyesInPicture(g) {
    if (!g.wet) return null;
    g.wetEyes();
    const p = new pc.Vec3(), s = new pc.Vec3(), n = new pc.Vec3(), right = camera.right;
    const at = (x, y, z) => { camera.camera.worldToScreen(p.set(x, y, z), s); return [r4(s.x), r4(s.y)]; };
    const canvas = app.graphicsDevice.canvas;
    const out = { canvas: [canvas.clientWidth, canvas.clientHeight], glassLit: g.glass.render.meshInstances.some((mi) => mi.material.useLighting !== false), eyes: {} };
    g.eyes.slice(0, 2).forEach((eye, i) => {
        const c = eye.node.getPosition().clone(), R = eye.cfg.radius_m;
        const tip = (v) => at(c.x + v[0] * R, c.y + v[1] * R, c.z + v[2] * R);
        eye.node.getWorldTransform().transformVector(eye.fNode, n).normalize();
        const mid = at(c.x, c.y, c.z), edge = at(c.x + right.x * R, c.y + right.y * R, c.z + right.z * R);
        const r = Math.hypot(edge[0] - mid[0], edge[1] - mid[1]);
        out.eyes[eye.side] = { c: mid, r: r4(r), iris: r4(r * Math.sin((eye.cfg.iris_deg ?? 0) * RAD)), socket: tip(g.wet.vec['wetEyeF' + i]), pupil: tip([n.x, n.y, n.z]), glint: tip(g.wet.vec['wetEyeG' + i]) };
    });
    return out;
}

function partSheet({ clip, camera: cam = 'close', n = 8 }) {
    if (!clip) throw new Error('sheet: name a clip');
    const D = gs[0].duration(clip);
    if (!D) throw new Error(`clip ${clip} is not in the file`);
    const loop = !!rig.clips?.[clip]?.loop;
    const times = [];
    for (let k = 0; k < n; k++) times.push(r4(loop ? (k * D) / n : (k * D) / Math.max(1, n - 1)));
    return { clip, camera: cam, times, length: D, loop };
}

// ---------------------------------------------------------------------------------------------------------
// Film controls (film.mjs drives these one step at a time).

/** Orders for one Gearling (who: index) or all ('all'), stamped at the current game time. */
function partAct(a) {
    const list = a.who === 'all' || a.who === undefined ? gs : [gs[a.who]];
    for (const g of list) {
        if (a.play) g.play(a.play.clip, { fade: a.play.fade ?? 0.2, from: a.play.from ?? 0, speed: a.play.speed ?? 1, ...(a.play.loop !== undefined ? { loop: a.play.loop } : {}) });
        if (a.hold) g.hold(a.hold.clip, a.hold.t);
        if (a.rest) g.rest();
        if (a.fold !== undefined) foldTo(g, a.fold);
        if (a.look !== undefined) g.lookAt(lookPoint(a.look), { dart: a.dart ?? undefined, ...(a.lookBlink !== undefined ? { blink: a.lookBlink } : {}) });
        if (a.blink) g.blinkAt(T, a.blink === true ? undefined : a.blink);      // { eye, hold }: that eye alone
        if (a.still !== undefined) g.setStill(a.still, T);
        if (a.autoBlinks !== undefined) g.autoBlinks = a.autoBlinks;
        if (a.autoGlances !== undefined) g.autoGlances = a.autoGlances;
        if (a.lids !== undefined) setLids(g, a.lids);
    }
    if (a.marker !== undefined) setMarker(a.marker);
    return { T: r4(T), states: list.map((g) => g.state()) };
}

/** Lids held part-closed: value 0 open .. 1 shut, on top of the Gearling's own blinks (null gives them back). */
function setLids(g, value) {
    if (value === null) { delete g.blinkValue; return; }
    const own = Object.getPrototypeOf(g).blinkValue;
    g.blinkValue = function (t) { return Math.max(value, own.call(this, t)); };
}

function setMarker(p) {
    if (!marker) {
        const m = new pc.StandardMaterial();
        m.diffuse = new pc.Color(1, 0.2, 0.6); m.emissive = new pc.Color(0.6, 0.1, 0.3); m.useMetalness = true; m.metalness = 0; m.gloss = 0.3; m.update();
        marker = new pc.Entity('look-marker');
        marker.addComponent('render', { type: 'sphere', material: m, castShadows: false });
        app.root.addChild(marker);
    }
    if (!p) { marker.enabled = false; return; }
    marker.enabled = true;
    marker.setPosition(p[0], p[1], p[2]);
    marker.setLocalScale(p[3] ?? 0.012, p[3] ?? 0.012, p[3] ?? 0.012);
}

function partCam(a) {
    if (a.name) return setView(viewFor(a.name, a));
    if (a.target && a.distance !== undefined) return setView({ name: a.label ?? 'custom', target: a.target, yaw: a.yaw ?? 0, pitch: a.pitch ?? 0, distance: a.distance, fov: a.fov ?? LOOK.fov, shadowDistance: a.shadowDistance, shadows: a.shadows });
    throw new Error('cam: a name, or target + distance (+ yaw, pitch, fov)');
}

/** One film frame: camera, orders and words for this frame, then one step of the game clock and one draw.
 *  Returns the camera pose drawn (for the camera-motion measure) and game time. */
async function partStep(a) {
    if (a.cam) partCam(a.cam);
    for (const o of a.acts || []) partAct(o);
    if (a.label !== undefined || a.note !== undefined) partText(a);
    await frame();
    const p = camera.getPosition();
    return { T: r4(T, 5), pose: { position: { x: p.x, y: p.y, z: p.z }, target: { x: view.target[0], y: view.target[1], z: view.target[2] }, fov: view.fov } };
}

function partText({ label, note }) {
    if (label !== undefined) document.getElementById('label').textContent = label;
    if (note !== undefined) document.getElementById('note').textContent = note;
    return {};
}

/** The reference beside the engine view. The engine view keeps three quarters of the width. */
function setPanel(on, { src, caption = '' } = {}) {
    const W = window.innerWidth, H = window.innerHeight;
    const pw = on ? Math.round(W * 0.25) : 0;
    if (on) {
        if (!panelEl) {
            panelEl = document.createElement('div');
            panelEl.className = 'reference-panel';
            panelEl.style.cssText = 'position:fixed;top:0;right:0;height:100%;background:#16181c;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;';
            panelEl.innerHTML = '<img style="max-width:92%;max-height:80%;object-fit:contain;display:block"><div style="color:#e8e8e8;font:500 20px/1.3 -apple-system,Helvetica,Arial,sans-serif;text-align:center;padding:0 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:94%"></div>';
            document.body.appendChild(panelEl);
        }
        panelEl.style.width = pw + 'px';
        panelEl.style.display = 'flex';
        const img = panelEl.querySelector('img');
        if (src && img.getAttribute('src') !== src) img.setAttribute('src', src);
        panelEl.querySelector('div').textContent = caption;
    } else if (panelEl) panelEl.style.display = 'none';
    app.setCanvasFillMode(on ? pc.FILLMODE_NONE : pc.FILLMODE_FILL_WINDOW, W - pw, H);
    app.resizeCanvas(W - pw, H);
    return { engineView: [W - pw, H], panel: pw };
}
async function partPanel(a) {
    const r = setPanel(!!a.on, a);
    if (a.on && a.src) {
        const img = panelEl.querySelector('img');
        if (!img.complete || !img.naturalWidth) await new Promise((res) => { img.onload = res; img.onerror = res; });
        r.image = [img.naturalWidth, img.naturalHeight];
    }
    return r;
}

function partInfo() {
    const g = gs[0];
    return {
        T: r4(T), fps: FPS, slug: SLUG, copy: COPY, file, clips: Object.fromEntries(Object.entries(rig.clips || {}).map(([n, c]) => [n, { ...c, engineLength: r4(g.duration(n)) }])),
        fold: clipEnding('block'), unfold: clipStarting('block'),
        boxes: { rest: boxJson(B.rest), block: B.block ? boxJson(B.block) : null },
        fit: { rest: r4(fitDistance(B.rest)), block: B.block ? r4(fitDistance(B.block) * 1.4) : null, note: 'camera distances that frame each box (fov 50), the block at 1.4x as in the close views' },
        eyesMid: eyesMid(g).map((x) => r4(x)), eyeSpread: r4(eyeSpread(g)),
        eyes: Object.fromEntries(Object.entries(rig.eyes || {}).map(([k, e]) => [k, { joint: e.joint, max_yaw_deg: e.max_yaw_deg, max_pitch_deg: e.max_pitch_deg, forward: e.forward }])),
        game: { distance: r4(GAME.distance), pitch: r4(GAME.pitch, 3), fov: GAME.fov, from: GAME.from },
        view: describeView(), reference: rig.look?.reference ?? 'reference.png', clasp: claspConfig(), gearlings: gs.length,
        blink: BLINK
    };
}

/** Clasp spacing: the rig map's clasp block when there is one, else values from the block's edge. */
function claspConfig() {
    const c = rig.clasp || null;
    const edge = rig.block_edge_m ?? 0.2;
    const read = [];
    const hooks = c?.hooks && typeof c.hooks === 'object' ? (read.push('clasp.hooks'), { L: c.hooks.L ?? null, R: c.hooks.R ?? null }) : null;
    const gap = Number.isFinite(c?.gap_m) ? (read.push('clasp.gap_m'), c.gap_m) : null;
    const pitch = Number.isFinite(c?.pitch_m) ? (read.push('clasp.pitch_m'), c.pitch_m) : null;
    const gapUsed = gap ?? (pitch !== null ? pitch - edge : 0.1 * edge);
    const pitchUsed = pitch ?? edge + gapUsed;
    return {
        fieldsRead: read, inRigMap: !!c, hooks, hooksFound: hooks ? { L: gltf.byName.has(hooks.L), R: gltf.byName.has(hooks.R) } : null,
        pitch_m: r4(pitchUsed), gap_m: r4(gapUsed), block_edge_m: edge,
        fallback: c ? (pitch === null || gap === null ? 'part fallback' : 'none') : 'no clasp block in the rig map: gap 0.1 x block edge, pitch = edge + gap; facing sides measured from the drawn blocks'
    };
}

/** Drawn vertices of one Gearling in world space (engine pose, CPU-skinned like skin.js; the collision mesh left out). */
function drawnWorld(g) {
    const list = skinEngine(g, parts, 'root').filter((e) => e.part !== rig.collision);
    const Wm = g.root.getWorldTransform();
    const pts = [];
    const p = new pc.Vec3(), w = new pc.Vec3();
    for (const e of list) for (let v = 0; v < e.count; v++) {
        p.set(e.pos[v * 3], e.pos[v * 3 + 1], e.pos[v * 3 + 2]);
        Wm.transformPoint(p, w);
        pts.push(w.x, w.y, w.z);
    }
    return pts;
}

/** The two blocks of the clasp film: the gap between their facing drawn sides, and between the facing hooks
 *  when the rig map names hooks (Gearling 0 stands on -X, so its left hook (+X side) faces Gearling 1's right hook). */
function partClaspGap() {
    if (gs.length < 2) throw new Error('claspGap: stage two Gearlings first');
    const c = claspConfig();
    const a = drawnWorld(gs[0]), b = drawnWorld(gs[1]);
    let aMax = -Infinity, bMin = Infinity;
    for (let i = 0; i < a.length; i += 3) aMax = Math.max(aMax, a[i]);
    for (let i = 0; i < b.length; i += 3) bMin = Math.min(bMin, b[i]);
    const out = { T: r4(T), gap_mm: r4((bMin - aMax) * 1000, 2), facing: { left_block_max_x: r4(aMax), right_block_min_x: r4(bMin) } };
    if (c.hooks && c.hooksFound?.L && c.hooksFound?.R) {
        const h0 = gs[0].need(c.hooks.L).getPosition(), h1 = gs[1].need(c.hooks.R).getPosition();
        out.hooks_mm = r4(h0.distance(h1) * 1000, 2);
        out.hooks = { [c.hooks.L]: arr(h0), [c.hooks.R]: arr(h1) };
    } else out.hooks_mm = null;
    return out;
}


// ---------------------------------------------------------------------------------------------------------
// checks: pass or fail with numbers, each from the rig map, the file (glb.js) and the engine (the Gearling).

const TOL = {
    restTurnDeg: 0.01, restScale: 1e-3,  // joints at rest: the web export's own rotation and scale tolerances
    lengthS: 1 / 60,                     // a clip's length in the file against the rig map: half a frame at 30 fps
    seamMm: 0.25,                        // loops close, unfold ends at rest: half a pixel at the close camera
    stillMm: 0.01,                       // hold is perfectly still
    cubeMm: 2,                           // the end of fold: a block_edge cube within 2 mm (the brief)
    aimDeg: 0.5, limitDeg: 0.05,         // eyes on a target inside the limits; held at the limit outside them
    lidDeg: 0.5,                         // lids at their open and shut angles
    lidMoveMm: 0.1,                      // a lid moves drawn vertices
    cullMm: 0.05                         // every drawn vertex inside its mesh instance's culling box
};
const qa = (q) => [q.x, q.y, q.z, q.w];
const va = (v) => [v.x, v.y, v.z];
const filePose = (clip, t) => skinFile(gltf, parts, gltf.pose(clip, t), rootIndex);

/** The largest distance between the same vertex in two skinned lists of the same parts (mm), and where. */
function moveMm(a, b, over = 0.0001) {
    let worst = 0, at = null, moved = 0;
    for (let i = 0; i < a.length; i++) {
        const pa = a[i].pos, pb = b[i].pos;
        for (let v = 0; v < a[i].count; v++) {
            const d = Math.hypot(pa[v * 3] - pb[v * 3], pa[v * 3 + 1] - pb[v * 3 + 1], pa[v * 3 + 2] - pb[v * 3 + 2]);
            if (d > over) moved++;
            if (d > worst) { worst = d; at = { part: a[i].part, vertex: v }; }
        }
    }
    return { mm: r4(worst * 1000, 3), at, moved };
}

/** First key against last key of every channel of a clip: worst turn (deg), move (mm), scale, weight. */
function channelSeam(anim, t0, t1) {
    const w = { turnDeg: 0, moveMm: 0, scale: 0, weight: 0, where: {} };
    for (const c of anim.channels) {
        const a = sample(c, t0), b = sample(c, t1);
        const who = gltf.nodes[c.node]?.name ?? c.node;
        let d = 0, k = null;
        if (c.path === 'rotation') { d = M.qAngle(a, b); k = 'turnDeg'; }
        else if (c.path === 'translation') { d = M.dist(a, b) * 1000; k = 'moveMm'; }
        else if (c.path === 'scale') { d = Math.max(...a.map((x, i) => Math.abs(x - b[i]))); k = 'scale'; }
        else if (c.path === 'weights') { d = Math.max(0, ...a.map((x, i) => Math.abs(x - b[i]))); k = 'weight'; }
        if (k && d > w[k]) { w[k] = d; w.where[k] = who; }
    }
    for (const k of ['turnDeg', 'moveMm', 'scale', 'weight']) w[k] = r4(w[k], 4);
    return w;
}

/** A rig-map axis: '+Z', '-X' and so on, or a vector; anything else gives the fallback. */
function axisOf(a, fallback) {
    if (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)) return a;
    const m = typeof a === 'string' && /^([+-]?)([XYZ])$/i.exec(a.trim());
    if (!m) return fallback;
    const v = [0, 0, 0];
    v['XYZ'.indexOf(m[2].toUpperCase())] = m[1] === '-' ? -1 : 1;
    return v;
}

function item(check, what, pass, numbers = {}) { return { check, what, pass, ...numbers }; }

function checkNodes(g) {
    const expect = rig.expect_nodes || [];
    const missingFile = expect.filter((n) => !gltf.byName.has(n));
    const missingEngine = expect.filter((n) => !g.nodes.has(n));
    return item('nodes', 'every expect_nodes node is in the file and in the engine', !missingFile.length && !missingEngine.length && !gltf.duplicates.length,
        { expected: expect.length, missingFile, missingEngine, duplicateNames: gltf.duplicates });
}

function checkRest(g) {
    const joints = [...new Set((gltf.json.skins || []).flatMap((sk) => sk.joints))];
    const bad = [];
    let turn = { deg: 0, joint: null }, scale = { off: 0, joint: null }, engine = { deg: 0, joint: null };
    for (const j of joints) {
        const n = gltf.nodes[j];
        const r = n.matrix ? M.mat4Quat(n.matrix) : n.r;
        const sc = n.matrix ? [0, 4, 8].map((o) => Math.hypot(n.matrix[o], n.matrix[o + 1], n.matrix[o + 2])) : n.s;
        const d = M.qAngle(r, [0, 0, 0, 1]), off = Math.max(...sc.map((x) => Math.abs(x - 1)));
        if (d > turn.deg) turn = { deg: d, joint: n.name };
        if (off > scale.off) scale = { off, joint: n.name };
        if (d > TOL.restTurnDeg || off > TOL.restScale) bad.push({ joint: n.name, turnDeg: r4(d, 4), scale: sc.map((x) => r4(x, 5)) });
        const node = g.nodes.get(n.name), rp = node && g.restPose.get(node);
        if (rp) {
            const de = M.qAngle(qa(rp.r), [0, 0, 0, 1]);
            if (de > engine.deg) engine = { deg: de, joint: n.name };
            if (de > TOL.restTurnDeg && !bad.find((b) => b.joint === n.name)) bad.push({ joint: n.name, engineTurnDeg: r4(de, 4) });
        }
    }
    return item('rest', 'every skin joint rests with no turn and scale 1 (file and engine)', bad.length === 0, {
        joints: joints.length, worstTurnDeg: r4(turn.deg, 5), worstTurnJoint: turn.joint, worstScaleOff: r4(scale.off, 6), worstScaleJoint: scale.joint,
        engineWorstTurnDeg: r4(engine.deg, 5), bad: bad.slice(0, 20), tolerance: { turnDeg: TOL.restTurnDeg, scale: TOL.restScale }
    });
}

function checkMeshes(g) {
    const meshes = Object.entries(rig.meshes || {}).map(([role, name]) => {
        const n = gltf.byName.get(name);
        const node = g.nodes.get(name);
        const mis = node ? g.meshInstancesOf(name) : [];
        return { role, node: name, inFile: !!n && n.mesh !== undefined, skinned: n?.skin !== undefined, engineMeshInstances: mis.length, drawn: !!node?.render?.enabled && node.enabled };
    });
    const morphs = Object.entries(rig.morphs || {}).map(([name, m]) => {
        const n = gltf.byName.get(m.mesh);
        const targets = n && n.mesh !== undefined ? (gltf.json.meshes[n.mesh].primitives[0].targets || []).length : 0;
        const names = n && n.mesh !== undefined ? gltf.targetNames(n.mesh) : [];
        let move = { mm: 0, moved: 0 };
        if (n && targets > m.index) {
            const p0 = gltf.pose(null, 0), p1 = gltf.pose(null, 0);
            const base = p0.weights.get(n.index) || [];
            const w0 = Array.from({ length: targets }, (_, i) => base[i] ?? 0), w1 = w0.slice();
            w0[m.index] = 0; w1[m.index] = 1;
            p0.weights.set(n.index, w0); p1.weights.set(n.index, w1);
            move = moveMm(skinFile(gltf, parts, p0, rootIndex), skinFile(gltf, parts, p1, rootIndex));
        }
        const mi = g.nodes.has(m.mesh) ? g.meshInstancesOf(m.mesh).find((x) => x.morphInstance) : null;
        const engineTargets = mi?.morphInstance?.morph?.targets?.map((t) => t.name) ?? [];
        const ok = targets > m.index && move.mm > 0.1 && !!mi && (names[m.index] === undefined || names[m.index] === name);
        return { morph: name, mesh: m.mesh, index: m.index, fileTargets: targets, fileTargetNames: names, engineTargets, engineMorph: !!mi, moves_mm: move.mm, verticesMoved: move.moved, ok };
    });
    const pass = meshes.length > 0 && meshes.every((x) => x.inFile && x.engineMeshInstances > 0 && x.drawn) && morphs.length > 0 && morphs.every((x) => x.ok);
    return item('meshes', 'both rig-map meshes are in the file and drawn; each rig-map morph exists and moves vertices', pass, { meshes, morphs });
}

function checkClips(g) {
    const clips = Object.entries(rig.clips || {}).map(([name, c]) => {
        const a = gltf.animations.get(name);
        const eng = g.duration(name) || 0;
        const fileLen = a ? a.duration : null;
        const ok = !!a && eng > 0 && Math.abs(fileLen - c.length) <= TOL.lengthS && Math.abs(eng - fileLen) <= 1e-4;
        return { clip: name, rigLength: c.length, fileLength: r4(fileLen), engineLength: r4(eng), loop: !!c.loop, channels: a?.channels.length ?? 0, ok };
    });
    const notInRigMap = [...gltf.animations.keys()].filter((n) => !(n in (rig.clips || {})));
    return item('clips', 'every rig-map clip is in the file and the engine, its length as the rig map says (within half a frame)', clips.every((c) => c.ok),
        { clips, notInRigMap, toleranceS: r4(TOL.lengthS) });
}

function checkEyeChannels() {
    const eyes = new Set(Object.values(rig.eyes || {}).map((e) => e.joint));
    const found = [];
    for (const [name, a] of gltf.animations) for (const c of a.channels) {
        const who = gltf.nodes[c.node]?.name;
        if (eyes.has(who)) found.push({ clip: name, joint: who, path: c.path });
    }
    return item('eyeChannels', 'no clip has a channel on an eye joint (the runtime aims the eyes)', found.length === 0, { eyeJoints: [...eyes], found });
}

function checkLoops() {
    const loops = Object.entries(rig.clips || {}).filter(([n, c]) => c.loop && gltf.animations.has(n)).map(([name]) => {
        const a = gltf.animations.get(name), D = a.duration;
        const move = moveMm(filePose(name, 0), filePose(name, D));
        return { clip: name, length: r4(D), seam_mm: move.mm, worstVertex: move.at, channels: channelSeam(a, 0, D), ok: move.mm <= TOL.seamMm };
    });
    return item('loops', 'every loop clip ends where it starts (drawn vertices)', loops.every((l) => l.ok), { loops, toleranceMm: TOL.seamMm });
}

function checkHold() {
    const name = rig.clips?.hold ? 'hold' : null;
    if (!name) return item('hold', 'hold is perfectly still', null, { skipped: true, note: 'the rig map has no hold clip' });
    const a = gltf.animations.get(name);
    if (!a) return item('hold', 'hold is perfectly still', false, { note: 'hold is in the rig map but not in the file' });
    const first = filePose(name, 0);
    let worst = { mm: 0 }, worstT = 0;
    const n = Math.max(1, Math.ceil(a.duration * FPS));
    for (let k = 1; k <= n; k++) {
        const t = Math.min(a.duration, k / FPS);
        const m = moveMm(first, filePose(name, t));
        if (m.mm > worst.mm) { worst = m; worstT = t; }
    }
    let changing = 0;
    for (const c of a.channels) {
        const k0 = keyValue(c, 0);
        for (let i = 1; i < c.input.length; i++) { const v = keyValue(c, i); if (v.some((x, j) => Math.abs(x - k0[j]) > 1e-6)) { changing++; break; } }
    }
    return item('hold', 'hold is perfectly still', worst.mm <= TOL.stillMm, { length: r4(a.duration), mostMove_mm: worst.mm, at: r4(worstT), worstVertex: worst.at ?? null, channelsThatChange: changing, toleranceMm: TOL.stillMm });
}

/** The end of fold, from the file and as the engine draws it: a block_edge cube, centred on the root, on the floor. */
// want: the rig map's fold.block_box_m when it gives one (the block as drawn, e.g. with eyes standing proud of its
// front face), else the plain block_edge cube centred on the root.
function cubeNumbers(list, edge, want) {
    const b = boxOf(list);
    const ideal = want ?? { min: [-edge / 2, 0, -edge / 2], max: [edge / 2, edge, edge / 2] };
    const p = pokes(list, ideal, TOL.cubeMm / 1000);
    const sizeOff = b.size.map((x, i) => r4((x - (ideal.max[i] - ideal.min[i])) * 1000, 2));
    const cen = [0, 1, 2].map((i) => (ideal.min[i] + ideal.max[i]) / 2);
    const centreOff = [r4((b.centre[0] - cen[0]) * 1000, 2), r4((b.centre[2] - cen[2]) * 1000, 2)];
    const floor = r4((b.min[1] - ideal.min[1]) * 1000, 2);
    return {
        box: boxJson(b), ideal, sizeOff_mm: sizeOff, centreOff_mm: centreOff, floor_mm: floor,
        outsideCube: { count: p.count, worst_mm: p.worst_mm, parts: p.parts.slice(0, 8) },
        ok: p.count === 0 && sizeOff.every((x) => Math.abs(x) <= TOL.cubeMm) && centreOff.every((x) => Math.abs(x) <= TOL.cubeMm) && Math.abs(floor) <= TOL.cubeMm
    };
}
function blockBox(edgeOverride) {
    const bb = rig.fold?.block_box_m;
    if (!bb) return null;
    const k = edgeOverride !== undefined ? (edgeOverride - (rig.block_edge_m ?? 0.2)) / 2 : 0;   // the spoiled run asks for less
    return { min: bb.min.map((x, i) => (i === 1 ? x : x - k)), max: bb.max.map((x, i) => (i === 1 ? x + 2 * k : x + k)) };
}
function checkFold(g, Tc, edgeOverride) {
    const fold = clipEnding('block');
    const edge = edgeOverride ?? rig.block_edge_m ?? 0.2;
    if (!fold || !gltf.animations.has(fold)) return item('fold', 'the end of fold is the block', false, { note: 'no clip ends in the block (rig map ends_in: block)' });
    const D = gltf.animations.get(fold).duration;
    const want = blockBox(edgeOverride);
    const file = cubeNumbers(filePose(fold, D), edge, want);
    g.hold(fold, D); g.update(Tc);
    const engine = cubeNumbers(skinEngine(g, parts, 'root'), edge, want);
    const restToFold = moveMm(filePose(null, 0), filePose(fold, 0));
    const others = Object.entries(rig.clips || {}).filter(([n, c]) => n !== fold && gltf.animations.has(n) && (c.starts_in === 'block' || c.ends_in === 'block')).map(([n, c]) => {
        const block = filePose(fold, D), a = gltf.animations.get(n);
        return { clip: n, ...(c.starts_in === 'block' ? { startFromBlock_mm: moveMm(block, filePose(n, 0)).mm } : {}), ...(c.ends_in === 'block' ? { endFromBlock_mm: moveMm(block, filePose(n, a.duration)).mm } : {}) };
    });
    return item('fold', want ? `the end of ${fold} is the rig map's block box (fold.block_box_m) within ${TOL.cubeMm} mm, on the floor (file and engine)` : `the end of ${fold} is a ${edge} m cube within ${TOL.cubeMm} mm, centred on the root, on the floor (file and engine)`, file.ok && engine.ok,
        { clip: fold, length: r4(D), edge_m: edge, file, engine, info: { foldStartFromRest_mm: restToFold.mm, blockClips: others } });
}

function checkUnfold() {
    const unfold = clipStarting('block');
    if (!unfold || !gltf.animations.has(unfold)) return item('unfold', 'unfold ends at rest', false, { note: 'no clip starts in the block (rig map starts_in: block)' });
    const a = gltf.animations.get(unfold), D = a.duration;
    const rest = filePose(null, 0), end = gltf.pose(unfold, D);
    const move = moveMm(rest, skinFile(gltf, parts, end, rootIndex));
    let turn = { deg: 0, joint: null };
    const rp = gltf.pose(null, 0);
    for (const n of gltf.nodes) {
        const d = M.qAngle(end.local[n.index].r, rp.local[n.index].r);
        if (d > turn.deg) turn = { deg: d, joint: n.name };
    }
    return item('unfold', `${unfold} ends at rest`, move.mm <= TOL.seamMm, { clip: unfold, length: r4(D), fromRest_mm: move.mm, worstVertex: move.at, worstJointTurnDeg: r4(turn.deg, 4), worstJoint: turn.joint, toleranceMm: TOL.seamMm });
}

/** Where an eye's rig-map forward points now, in the world, measured from the eye node's own rotation. */
function eyeForward(eye) {
    const rq = new pc.Quat().copy(eye.node.getLocalRotation()).mul(new pc.Quat().copy(eye.restR).invert());
    const fp = rq.transformVector(eye.f, new pc.Vec3());
    return { parent: fp, world: eye.parent.getWorldTransform().transformVector(fp, new pc.Vec3()).normalize() };
}
const yawPitchOf = (eye, d) => [Math.atan2(d.dot(eye.l), d.dot(eye.f)) / RAD, Math.atan2(d.dot(eye.u), Math.hypot(d.dot(eye.f), d.dot(eye.l))) / RAD];

/** The eyes' own frame in the world, worked out by the checks: the middle of the eyes, their mean rest forward, left and up, and each eye's place and rest axes. */
function eyesFrame(g) {
    let F = [0, 0, 0], U = [0, 0, 0], E = [0, 0, 0];
    const each = g.eyes.map((eye) => {
        const m = eye.parent.getWorldTransform();
        const axis = (v) => va(m.transformVector(v, new pc.Vec3()).normalize());
        const fr = { eye, at: va(eye.node.getPosition()), f: axis(eye.f), l: axis(eye.l), u: axis(eye.u) };
        F = M.add(F, fr.f); U = M.add(U, fr.u); E = M.add(E, fr.at);
        return fr;
    });
    E = M.scale(E, 1 / Math.max(1, each.length));
    F = M.norm(F);
    const L = M.norm(M.cross(U, F));
    return { E, F, L, U: M.norm(M.cross(F, L)), each };
}
const anglesIn = (fr, v) => [Math.atan2(M.dot(v, fr.l), M.dot(v, fr.f)) / RAD, Math.atan2(M.dot(v, fr.u), Math.hypot(M.dot(v, fr.f), M.dot(v, fr.l))) / RAD];
const dirIn = (fr, yaw, pitch) => [0, 1, 2].map((i) => Math.cos(pitch * RAD) * (Math.cos(yaw * RAD) * fr.f[i] + Math.sin(yaw * RAD) * fr.l[i]) + Math.sin(pitch * RAD) * fr.u[i]);

/**
 * The checks' own answer to "where do the eyes look when told to look at `point`" (kept apart from the runtime's
 * fitLook so one can catch the other). The look's line runs from the middle of the eyes toward the point, its
 * direction brought back inside the smallest limits. Along that line the eyes take the first point, at or beyond
 * the one asked for, that every eye can turn to: found here by stepping outward 0.02% at a time (the runtime
 * bisects). If none fits within 1 km they look far along the line, side by side; if even that passes a limit,
 * each eye stops at its own. A point also fits only where no two eyes turn in toward each other by more than the
 * rig map's max_converge_deg of the one plus the other's: the angle between their two lines to the point, worked
 * out here from the eyes' places (turnInPast; a rig map without the number has no such limit). Angles are in each
 * eye's own rest axes, degrees.
 */
function lookRule(g, point) {
    const fr = eyesFrame(g), eyes = g.eyes;
    const d = M.sub(point, fr.E), asked = M.len(d);
    const cl = (x, m) => Math.max(-m, Math.min(m, x));
    const [yaw0, pitch0] = anglesIn({ f: fr.F, l: fr.L, u: fr.U }, d);
    const yaw = cl(yaw0, Math.min(...eyes.map((e) => e.maxYaw))), pitch = cl(pitch0, Math.min(...eyes.map((e) => e.maxPitch)));
    const D = dirIn({ f: fr.F, l: fr.L, u: fr.U }, yaw, pitch);
    const fits = (list, eps) => list.every(([y, p], i) => Math.abs(y) <= eyes[i].maxYaw + eps && Math.abs(p) <= eyes[i].maxPitch + eps);
    const at = (m) => fr.each.map((e) => anglesIn(e, M.sub(M.add(fr.E, M.scale(D, m)), e.at)));
    const turnInPast = (m) => {         // degrees the worst two eyes turn in past their limit for the point m along the line (negative: inside it)
        const P = M.add(fr.E, M.scale(D, m));
        let worst = -Infinity;
        for (let i = 0; i < eyes.length; i++) for (let j = i + 1; j < eyes.length; j++) {
            const most = turnInLimit(eyes[i], eyes[j]);
            if (most < Infinity) worst = Math.max(worst, M.angleBetween(M.sub(P, fr.each[i].at), M.sub(P, fr.each[j].at)) - most);
        }
        return worst;
    };
    let looks = null, list = null;
    for (let m = asked; m <= 1000; m *= 1.0002) { const a = at(m); if (fits(a, 0) && turnInPast(m) <= 0) { looks = m; list = a; break; } }
    let far = false, own = false;
    if (!list) {
        far = true;
        list = fr.each.map((e) => anglesIn(e, D));
        own = !fits(list, 1e-4);
        list = list.map(([y, p], i) => [cl(y, eyes[i].maxYaw), cl(p, eyes[i].maxPitch)]);
    }
    return { frame: fr, line: D, asked_m: asked, looks_m: looks, far, own, reachable: !far && looks === asked && yaw === yaw0 && pitch === pitch0, angles: list };
}

/** The most two eyes may turn in toward each other, degrees between their gaze lines: the rig map's own max_converge_deg of the one plus the other's (Infinity: no limit). */
const turnInLimit = (a, b) => ((rig.eyes?.[a.side] ?? a.cfg).max_converge_deg ?? Infinity) + ((rig.eyes?.[b.side] ?? b.cfg).max_converge_deg ?? Infinity);

/** Where two gaze lines come nearest each other: how far along each (negative: behind that eye), the miss between them, and the point between. */
function linesMeet(p1, d1, p2, d2) {
    const w = M.sub(p1, p2), b = M.dot(d1, d2), d = M.dot(d1, w), e = M.dot(d2, w), den = 1 - b * b;
    if (den < 1e-10) return null;
    const s = (b * e - d) / den, t = (e - b * d) / den;
    const a = M.add(p1, M.scale(d1, s)), c = M.add(p2, M.scale(d2, t));
    return { s, t, miss: M.dist(a, c), point: M.scale(M.add(a, c), 0.5) };
}

function checkEyes(g, Tc) {
    if (!g.eyes.length) return item('eyes', 'the eyes look at one point within the rig limits', false, { note: 'no eyes in the rig map' });
    g.rest(); g.autoGlances = false; g.autoBlinks = false; g.blinkTimes = []; g.eyeBlinks = [];
    g.lookAt(null, { at: Tc - 2, blink: false }); g.update(Tc);
    const E = eyesMid(g);
    const R = g.root.getWorldTransform();
    const fwd = R.transformVector(v3(axisOf(rig.forward, [0, 0, 1])), new pc.Vec3()).normalize();
    const up = R.transformVector(v3(axisOf(rig.up, [0, 1, 0])), new pc.Vec3()).normalize();
    const left = new pc.Vec3().cross(up, fwd).normalize();
    const dir = (yaw, pitch) => { const y = yaw * RAD, p = pitch * RAD; return [0, 1, 2].map((i) => Math.cos(p) * (Math.cos(y) * va(fwd)[i] + Math.sin(y) * va(left)[i]) + Math.sin(p) * va(up)[i]); };
    // [name, degrees to its left, degrees up, metres] from the middle of the eyes, in the Gearling's own axes
    const targets = [['ahead', 0, 0, 0.6], ['far ahead', 0, 0, 10], ['left-up', 15, 10, 0.6], ['right-down', -15, -10, 0.6], ['left-up, farther', 15, 10, 2],
        ['too near', 0, 0, 0.12], ['near, ahead', 0, 0, 0.3], ['near, to the left', 12, 0, 0.3], ['far left', 75, 0, 0.6], ['far right', -75, 0, 0.6], ['far up', 0, 70, 0.6], ['far down', 0, -70, 0.6], ['far corner', 75, 60, 0.6]]
        .map(([name, y, p, m]) => ({ name, asked: [y, p, m], point: M.add(E, M.scale(dir(y, p), m)) }));
    const rows = [], pairs = [];
    let ok = true;
    for (const tg of targets) {
        const rule = lookRule(g, tg.point);             // from the eyes at rest, before they turn
        g.lookAt(tg.point, { at: Tc - 1, blink: false }); g.update(Tc);
        const seen = [];
        g.eyes.forEach((eye, i) => {
            const got = eyeForward(eye);
            const [gy, gp] = yawPitchOf(eye, got.parent.clone().normalize());
            const [ey, ep] = rule.angles[i];
            const want = M.norm(M.sub(tg.point, rule.frame.each[i].at));
            const offTarget = M.angleBetween(va(got.world), want);
            const withinLimits = Math.abs(gy) <= eye.maxYaw + TOL.limitDeg && Math.abs(gp) <= eye.maxPitch + TOL.limitDeg;
            const asRule = Math.abs(gy - ey) <= TOL.limitDeg && Math.abs(gp - ep) <= TOL.limitDeg;
            const pass = withinLimits && asRule && (!rule.reachable || offTarget <= TOL.aimDeg);
            ok = ok && pass;
            seen.push({ at: rule.frame.each[i].at, d: va(got.world) });
            rows.push({ target: tg.name, eye: eye.side, got: [r4(gy, 3), r4(gp, 3)], expected: [r4(ey, 3), r4(ep, 3)], everyEyeCanReachIt: rule.reachable, offTargetDeg: rule.reachable ? r4(offTarget, 3) : undefined, pass });
        });
        if (seen.length === 2) {        // two eyes, one point: their gaze lines meet, in front of them, on the look's line
            const between = M.angleBetween(seen[0].d, seen[1].d);
            const meet = linesMeet(seen[0].at, seen[0].d, seen[1].at, seen[1].d);
            const row = { target: tg.name, asked: tg.asked, expected: rule.far ? (rule.own ? 'each eye at its own limit' : 'far along the line, side by side') : `a point ${r4(rule.looks_m, 3)} m along the line`, angleBetweenTheEyesDeg: r4(between, 3) };
            const most = turnInLimit(g.eyes[0], g.eyes[1]);     // measured from the eye joints, against the rig map's number
            if (most < Infinity) { row.mostTurnedInDeg = r4(most, 3); row.withinTurnIn = between <= most + TOL.limitDeg || (rule.far && rule.own); }
            if (row.withinTurnIn === false) {
                row.pass = false; row.note = 'the eyes turn in toward each other by more than the rig map allows (cross-eyed)';
            } else if (rule.far) {
                row.pass = rule.own ? true : between <= TOL.aimDeg && seen.every((e) => M.angleBetween(e.d, rule.line) <= TOL.aimDeg);
            } else if (!meet || meet.s <= 0 || meet.t <= 0) {
                row.pass = false; row.note = 'the eyes do not turn in toward a point in front of them';
            } else {
                const from = M.sub(meet.point, rule.frame.E), m = M.len(from);
                row.meetAt_m = r4(m, 4); row.miss_mm = r4(meet.miss * 1000, 3);
                row.missSeenFromTheEyesDeg = r4(Math.atan2(meet.miss, Math.min(meet.s, meet.t)) / RAD, 3);
                row.offTheLineDeg = r4(M.angleBetween(from, rule.line), 3);
                row.pass = row.missSeenFromTheEyesDeg <= TOL.aimDeg && row.offTheLineDeg <= TOL.aimDeg && Math.abs(m - rule.looks_m) <= 0.02 * rule.looks_m;
            }
            ok = ok && row.pass;
            pairs.push(row);
        }
    }
    g.lookAt(null, { at: Tc - 0.5, blink: false }); g.update(Tc);
    return item('eyes', 'both eyes look at one point: the target when every eye can turn that far, else the nearest point on the same line of sight that they all can; no eye passes a limit and the two never turn in toward each other by more than the rig map allows (yaw, pitch in degrees, measured from the eye joints)', ok,
        { limits: Object.fromEntries(g.eyes.map((e) => [e.side, { yaw: e.maxYaw, pitch: e.maxPitch, turnIn: eyeRig(e).max_converge_deg ?? null }])), rows, pairs, tolerance: { aimDeg: TOL.aimDeg, limitDeg: TOL.limitDeg, meetDistance: '2%' } });
}

/**
 * The checks' own copy of the lid rule (kept apart from the runtime's lidRest so one can catch the other): the
 * turns about lid_axis, in degrees, that an eye pitched `pitch` degrees up gives its [upper, lower] lid before any
 * blink. The upper lid's edge sits `gap` degrees above the iris's top: looking up it lets the iris come up under
 * it, looking down it comes all the way with the eye and iris_cover_deg more.
 */
function lidRule(cfg, pitch) {
    if (cfg.iris_gap_deg === undefined) return [-(cfg.lid_follow ?? 0) * pitch, -(cfg.lid_follow ?? 0) * pitch];
    const sm = (t) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
    const lowest = Math.min(cfg.iris_gap_deg, -(cfg.iris_cover_deg ?? 0));
    const gap = pitch >= 0 ? Math.max(cfg.iris_gap_deg - (1 - (cfg.upper_follow_up ?? 0)) * pitch, lowest)
        : cfg.iris_gap_deg + (lowest - cfg.iris_gap_deg) * sm(-pitch / (cfg.settle_deg ?? 1));
    return [cfg.iris_gap_deg - pitch - gap, -(cfg.lower_follow ?? 0) * pitch];
}
const eyeRig = (eye) => rig.eyes?.[eye.side] ?? eye.cfg;          // the rig map's own numbers for an eye, not the runtime's copy of them
const lidRuleFor = (eye, lid, pitch) => lidRule(eyeRig(eye), pitch)[lid.which === 'upper_lid' ? 0 : 1] * lid.s;

/** A lid's turn about its lid_axis from its rest, measured from the lid joint's own rotation. */
const lidAngle = (lid) => M.qTwistDeg(M.qMul(M.qConj(qa(lid.restR)), qa(lid.node.getLocalRotation())), va(lid.axis));

function checkLids(g, Tc) {
    g.rest(); g.autoGlances = false; g.autoBlinks = false; g.blinkTimes = []; g.lookAt(null, { at: Tc - 2 });
    g.update(Tc);
    const open = new Map(), shut = new Map();
    for (const eye of g.eyes) for (const lid of eye.lids) open.set(lid, lidAngle(lid));
    const openList = skinEngine(g, parts, 'root');
    g.blinkAt(Tc - (BLINK.shut + BLINK.hold / 2)); g.update(Tc);          // the middle of a blink's shut hold
    for (const eye of g.eyes) for (const lid of eye.lids) shut.set(lid, lidAngle(lid));
    const move = moveMm(openList, skinEngine(g, parts, 'root'));
    // the lids follow the eyes' pitch (no blink): looks up and down in the eyes' own axes, 2 m away, each lid against
    // the checks' own copy of the rule at the pitch measured from the eye joint
    g.blinkTimes = []; g.update(Tc);
    const follow = [];
    const fr0 = eyesFrame(g);
    const pmax = Math.min(...g.eyes.map((e) => e.maxPitch));
    const settle = Math.max(...g.eyes.map((e) => eyeRig(e).settle_deg ?? 0));
    const pitches = [...new Set([pmax / 2, pmax, -settle / 2, -settle, -pmax / 2, -pmax].filter((x) => x !== 0 && Math.abs(x) <= pmax))];
    for (const ask of pitches) {
        g.lookAt(M.add(fr0.E, M.scale(dirIn({ f: fr0.F, l: fr0.L, u: fr0.U }, 0, ask), 2)), { at: Tc - 1, blink: false }); g.update(Tc);
        for (const eye of g.eyes) {
            const pitch = yawPitchOf(eye, eyeForward(eye).parent.clone().normalize())[1];
            for (const lid of eye.lids) {
                const angle = lidAngle(lid), expected = lidRuleFor(eye, lid, pitch);
                const row = { asked: r4(ask, 2), eye: eye.side, lid: lid.which, pitch: r4(pitch, 3), angle: r4(angle, 3), expected: r4(expected, 3), pass: Math.abs(angle - expected) <= TOL.lidDeg };
                // the white above the iris: the rig map's iris_gap_deg at rest, plus what the eye has gone down, less what the lid has come down
                const cfg = eyeRig(eye);
                if (lid.which === 'upper_lid' && cfg.iris_gap_deg !== undefined) {
                    row.whiteAboveTheIrisDeg = r4(cfg.iris_gap_deg - pitch - angle * lid.s, 3);
                    if (pitch <= -(cfg.settle_deg ?? 0) + TOL.limitDeg) { row.lookingDown = true; row.pass = row.pass && row.whiteAboveTheIrisDeg <= TOL.limitDeg; }
                }
                follow.push(row);
            }
        }
    }
    g.lookAt(null, { at: Tc - 0.5, blink: false }); g.update(Tc);
    const rows = [];
    let ok = move.mm > TOL.lidMoveMm && g.eyes.every((e) => e.lids.length === 2) && follow.every((f) => f.pass);
    for (const eye of g.eyes) for (const lid of eye.lids) {
        const o = open.get(lid), sh = shut.get(lid);
        const pass = Math.abs(o) <= TOL.lidDeg && Math.abs(sh - lid.shut) <= TOL.lidDeg;
        ok = ok && pass;
        rows.push({ eye: eye.side, lid: lid.which, joint: lid.node.name, openDeg: r4(o, 3), shutDeg: r4(sh, 3), rigShutDeg: lid.shut, pass });
    }
    return item('lids', 'both lids of each eye shut to the rig-map angle and open again, and follow the eye up and down by the rig map\'s lid rule; looking down, no white is left above the iris (degrees about lid_axis, measured from the lid and eye joints)', ok,
        { rows, drawnMove_mm: move.mm, verticesMoved: move.moved, follow, lookingDownFromDeg: settle, toleranceDeg: TOL.lidDeg });
}

function checkBlink(g, Tc) {
    g.rest(); g.autoGlances = false; g.autoBlinks = false; g.blinkTimes = []; g.lookAt(null, { at: Tc - 2 });
    const t0 = Tc + 0.25;
    g.blinkAt(t0);
    const len = BLINK.shut + BLINK.hold + BLINK.open;
    const frames = [];
    const lids = g.eyes.flatMap((e) => e.lids.map((l) => ({ e, l })));
    let peak = 0;
    for (let k = -1; k <= Math.ceil(len * FPS) + 2; k++) {
        const t = t0 + k / FPS;
        g.update(t);
        const v = g.now.blink;
        peak = Math.max(peak, v);
        frames.push({ t: r4(k / FPS, 3), value: r4(v, 3), angles: lids.map(({ e, l }) => r4(lidAngle(l), 2)) });
    }
    const atPeak = frames.reduce((a, f) => (f.value > a.value ? f : a), frames[0]);
    const shutShare = lids.map(({ l }, i) => r4(atPeak.angles[i] / l.shut, 3));
    const last = frames[frames.length - 1];
    const back = lids.every(({ l }, i) => Math.abs(last.angles[i]) <= TOL.lidDeg) && last.value === 0 && frames[0].value === 0;
    const runtimeOk = peak >= 0.95 && shutShare.every((x) => x >= 0.95) && back;
    // the rig map's own blink clip, if it has one: does it move the lids, and come back
    let clip = null;
    if (rig.clips?.blink && g.duration('blink')) {
        const D = g.duration('blink');
        const series = [];
        for (let k = 0; k <= Math.ceil(D * FPS); k++) {
            const t = Math.min(D, k / FPS);
            g.blinkTimes = []; g.hold('blink', t); g.update(Tc);
            series.push(lids.map(({ l }) => lidAngle(l)));
        }
        const peakShare = lids.map(({ l }, i) => r4(Math.max(...series.map((s) => s[i] / l.shut)), 3));
        const endOff = lids.map((_, i) => r4(series[series.length - 1][i] - series[0][i], 3));
        clip = { length: r4(D), lidPeakShareOfShut: peakShare, endMinusStartDeg: endOff, ok: peakShare.some((x) => x >= 0.5) && endOff.every((x) => Math.abs(x) <= TOL.lidDeg) };
        g.rest();
    }
    g.update(Tc);
    return item('blink', 'a blink plays at 30 fps on the game clock: lids reach shut and are open again by its end', runtimeOk && (clip ? clip.ok : true), {
        timing: BLINK, peakValue: r4(peak, 3), shareOfShutAtPeak: shutShare, lids: lids.map(({ e, l }) => `${e.side} ${l.which}`), frames, clip,
        note: clip ? 'clip: the rig map has a blink clip; it passes if it takes a lid at least half way to shut and ends where it started' : 'no blink clip in the rig map'
    });
}

/** A world point `dist` metres from the middle of the eyes, `yaw` degrees to the Gearling's left and `pitch` up. */
function lookTarget(g, yaw, pitch, dist = 0.6) {
    const R = g.root.getWorldTransform();
    const fwd = va(R.transformVector(v3(axisOf(rig.forward, [0, 0, 1])), new pc.Vec3()).normalize());
    const up = va(R.transformVector(v3(axisOf(rig.up, [0, 1, 0])), new pc.Vec3()).normalize());
    const left = M.cross(up, fwd);
    const y = yaw * RAD, p = pitch * RAD;
    return M.add(eyesMid(g), [0, 1, 2].map((i) => dist * (Math.cos(p) * (Math.cos(y) * fwd[i] + Math.sin(y) * left[i]) + Math.sin(p) * up[i])));
}

/** The automatic blinks and glances as the game runs them: blinks fire, shut every lid and leave it open again. */
function checkAutoBlink(g, Tc) {
    const lids = g.eyes.flatMap((e) => e.lids.map((l) => ({ e, l })));
    if (!lids.length) return item('autoBlink', 'the automatic blink fires', null, { note: 'no lids in the rig map' });
    g.rest(); g.blinkTimes = []; g.eyeBlinks = []; g.lookAt(null, { at: Tc - 2 });
    g.autoGlances = true; g.autoBlinks = true;
    const STEP = 1 / 60, slots = 8;
    const blinks = [], glances = [];
    let cur = null, glance = null, afterOk = true;
    for (let k = 0; k * STEP <= slots * AUTO.blinkSlot; k++) {
        g.update(Tc + k * STEP);
        const v = g.now.blink;
        if (v > 0) {
            if (!cur) { cur = { at: r4(k * STEP, 3), peak: 0, share: lids.map(() => 0) }; blinks.push(cur); }
            cur.peak = Math.max(cur.peak, v);
            lids.forEach(({ l }, i) => { cur.share[i] = Math.max(cur.share[i], lidAngle(l) / l.shut); });
        } else {
            if (cur) {          // the first frame after a blink: every lid is back where the eye's pitch puts it
                cur.openAgainDeg = lids.map(({ e, l }) => r4(lidAngle(l) - lidRuleFor(e, l, g.now.eyes[e.side].pitch), 3));
                afterOk = afterOk && cur.openAgainDeg.every((d) => Math.abs(d) <= TOL.lidDeg);
                cur.peak = r4(cur.peak, 3); cur.share = cur.share.map((x) => r4(x, 3));
            }
            cur = null;
        }
        if (g.now.glance && !glance) { glance = { at: r4(k * STEP, 3), yaw: 0, pitch: 0 }; glances.push(glance); }
        if (g.now.glance) { if (Math.abs(g.now.glance.yaw) > Math.abs(glance.yaw)) glance.yaw = r4(g.now.glance.yaw, 2); if (Math.abs(g.now.glance.pitch) > Math.abs(glance.pitch)) glance.pitch = r4(g.now.glance.pitch, 2); } else glance = null;
    }
    g.autoGlances = false; g.autoBlinks = false; g.update(Tc);
    const done = blinks.filter((b) => b.openAgainDeg);
    const ok = done.length >= 1 && done.every((b) => b.peak >= 0.95 && b.share.every((x) => x >= 0.95)) && afterOk;
    return item('autoBlink', 'the automatic blink fires on the game clock: every lid reaches shut and is open again after it', ok, {
        seconds: r4(slots * AUTO.blinkSlot, 2), stepsPerSecond: 60, blinks: done.length, glances: glances.length, lids: lids.map(({ e, l }) => `${e.side} ${l.which}`),
        blinkRows: done, glanceRows: glances, settings: AUTO
    });
}

/** One eye's lids shut while the other eye stays open (a wink), each eye in turn: lid joints and drawn vertices. */
function checkWink(g, Tc) {
    if (g.eyes.length < 2 || g.eyes.some((e) => e.lids.length === 0)) return item('wink', 'one eye shuts while the other stays open', null, { note: 'needs two eyes with lids in the rig map' });
    g.rest(); g.autoGlances = false; g.autoBlinks = false; g.blinkTimes = []; g.eyeBlinks = []; g.lookAt(null, { at: Tc - 2 });
    g.update(Tc);
    const openList = skinEngine(g, parts, 'root');
    const rootInv = new pc.Mat4().copy(g.root.getWorldTransform()).invert();
    const centres = g.eyes.map((e) => va(rootInv.transformPoint(e.node.getPosition(), new pc.Vec3())));
    const rows = [];
    let ok = true;
    g.eyes.forEach((eye, ei) => {
        g.eyeBlinks = [];
        g.blinkAt(Tc - (BLINK.shut + BLINK.hold / 2), { eye: eye.side }); g.update(Tc);       // the middle of its shut hold
        const list = skinEngine(g, parts, 'root');
        const moved = g.eyes.map(() => 0);
        let worst = 0;
        for (let i = 0; i < list.length; i++) {
            const pa = openList[i].pos, pb = list[i].pos;
            for (let v = 0; v < list[i].count; v++) {
                const a = [pa[v * 3], pa[v * 3 + 1], pa[v * 3 + 2]];
                const d = M.dist(a, [pb[v * 3], pb[v * 3 + 1], pb[v * 3 + 2]]);
                if (d <= 0.0001) continue;
                worst = Math.max(worst, d);
                let near = 0;
                centres.forEach((c, j) => { if (M.dist(a, c) < M.dist(a, centres[near])) near = j; });
                moved[near]++;
            }
        }
        const lidRows = g.eyes.flatMap((other) => other.lids.map((lid) => {
            const angle = lidAngle(lid), want = other === eye ? lid.shut : 0;
            return { eye: other.side, lid: lid.which, angleDeg: r4(angle, 3), wantedDeg: want, pass: Math.abs(angle - want) <= TOL.lidDeg };
        }));
        const othersMoved = moved.reduce((a, m, j) => a + (j === ei ? 0 : m), 0);
        const pass = lidRows.every((r) => r.pass) && moved[ei] > 0 && othersMoved === 0 && worst * 1000 > TOL.lidMoveMm
            && g.now.eyes[eye.side].blink >= 0.95 && g.eyes.every((o) => o === eye || g.now.eyes[o.side].blink === 0);
        ok = ok && pass;
        rows.push({ shut: eye.side, lids: lidRows, drawnMove_mm: r4(worst * 1000, 3), verticesMovedAtThisEye: moved[ei], verticesMovedAtTheOtherEye: othersMoved, pass });
    });
    g.eyeBlinks = []; g.update(Tc);
    const back = moveMm(openList, skinEngine(g, parts, 'root'));
    return item('wink', 'one eye shuts while the other stays open, each eye in turn (lid joints against the rig-map angles; drawn vertices move at the shut eye only)', ok && back.mm <= TOL.stillMm,
        { rows, afterwards_mm: back.mm, toleranceDeg: TOL.lidDeg });
}

/**
 * Eyes that move: a big change of look takes a blink with it and a small one does not, and either way the eyes
 * dart instead of gliding. The rules are the character-motion skill's look_blink_check.py (a change of 20
 * degrees or more is bare when the lids never get half shut on the frames of the move) and eye_dart_check.py
 * (a move of more than 2.5 frames at 24 a second is a glide), read here on the game clock.
 */
function checkLookBlink(g, Tc) {
    if (!g.eyes.length || g.eyes.some((e) => e.lids.length === 0)) return item('lookBlink', 'a big change of look takes a blink with it', null, { note: 'needs eyes with lids in the rig map' });
    const STEP = 1 / 120, HALF = 0.5, SLOW24 = 2.5;
    const yawTo = Math.min(15, ...g.eyes.map((e) => e.maxYaw - 2));
    const cases = [
        { name: 'big: side to side', from: [yawTo, 0], to: [-yawTo, 0], wantBlink: 2 * yawTo >= LOOK_BLINK },
        { name: 'small: a few degrees', from: [-yawTo, 0], to: [-yawTo + 8, 3], wantBlink: false },
        { name: 'big, told not to blink', from: [yawTo, 0], to: [-yawTo, 0], blink: false, wantBlink: false }
    ];
    const rows = [];
    let ok = true;
    for (const c of cases) {
        g.rest(); g.autoGlances = false; g.autoBlinks = false; g.blinkTimes = []; g.eyeBlinks = [];
        g.lookAt(null, { at: Tc - 3, blink: false }); g.update(Tc);
        g.lookAt(lookTarget(g, ...c.from), { at: Tc - 2, blink: false }); g.update(Tc);
        const from = Object.fromEntries(g.eyes.map((e) => [e.side, [g.now.eyes[e.side].yaw, g.now.eyes[e.side].pitch]]));
        const t0 = Tc + 0.05;
        g.lookAt(lookTarget(g, ...c.to), { at: t0, ...(c.blink !== undefined ? { blink: c.blink } : {}) });
        const order = g.looks[g.looks.length - 1];
        const frames = [];
        for (let k = -2; k * STEP <= BLINK.shut + BLINK.hold + BLINK.open + 0.1; k++) {
            g.update(t0 + k * STEP);
            frames.push({ t: k * STEP, shut: Math.min(...g.eyes.map((e) => g.now.eyes[e.side].blink)), look: Object.fromEntries(g.eyes.map((e) => [e.side, [g.now.eyes[e.side].yaw, g.now.eyes[e.side].pitch]])) });
        }
        const to = frames[frames.length - 1].look;
        const turn = Math.max(...g.eyes.map((e) => turnDeg(from[e.side], to[e.side])));
        const share = (f) => Math.max(...g.eyes.map((e) => turnDeg(from[e.side], f.look[e.side]) / Math.max(1e-6, turnDeg(from[e.side], to[e.side]))));
        const moving = frames.filter((f) => share(f) > 0.02 && share(f) < 0.98);
        const crossing = frames.filter((f) => share(f) > 0.05 && share(f) < 0.95);
        const dart24 = moving.length ? (moving[moving.length - 1].t - moving[0].t + 2 * STEP) * 24 : 0;
        const peak = Math.max(...frames.map((f) => f.shut));
        const mostShutOnTheMove = moving.length ? Math.max(...moving.map((f) => f.shut)) : 0;
        const leastShutWhileCrossing = crossing.length ? Math.min(...crossing.map((f) => f.shut)) : 0;
        const last = frames[frames.length - 1];
        const pass = (c.wantBlink ? peak >= 0.95 && mostShutOnTheMove >= HALF && leastShutWhileCrossing >= HALF : peak === 0)
            && dart24 <= SLOW24 && last.shut === 0 && frames[0].shut === 0 && turn > 1;
        ok = ok && pass;
        rows.push({
            case: c.name, turnDeg: r4(turn, 2), big: turn >= LOOK_BLINK, blinkWanted: c.wantBlink, blinkPeak: r4(peak, 3),
            bare: turn >= LOOK_BLINK && mostShutOnTheMove < HALF, mostShutOnTheMove: r4(mostShutOnTheMove, 3), leastShutWhileCrossing: r4(leastShutWhileCrossing, 3),
            eyesWait_s: r4(order.wait, 4), blinkStarts_s: order.blink === null ? null : r4(order.blink - t0, 4), dartFramesAt24: r4(dart24, 2), pass
        });
    }
    g.rest(); g.lookAt(null, { at: Tc - 2, blink: false }); g.update(Tc);
    return item('lookBlink', 'eyes that move: a big change of look takes a blink with it (the lids are at least half shut while the eyes cross), a small one does not, and the eyes dart', ok,
        { bigFromDeg: LOOK_BLINK, halfShut: HALF, slowAboveFramesAt24: SLOW24, dart_s: DART, stepsPerSecond: 120, rows });
}

function checkMarkers(g) {
    const names = Array.isArray(rig.markers) ? rig.markers : Object.keys(rig.markers || {});
    const markers = names.map((n) => ({ marker: n, inFile: gltf.byName.has(n), inEngine: g.nodes.has(n) }));
    const cname = typeof rig.collision === 'string' ? rig.collision : rig.collision?.node ?? null;
    const node = cname ? g.nodes.get(cname) : null;
    const world = app.scene.layers.getLayerById(pc.LAYERID_WORLD);
    const mis = node?.render ? node.render.meshInstances : [];
    const collision = cname ? {
        node: cname, inFile: gltf.byName.has(cname), inEngine: !!node, hasMesh: gltf.byName.get(cname)?.mesh !== undefined,
        renderEnabled: !!(node?.render?.enabled && node.enabled), inWorldLayer: mis.some((mi) => world.meshInstances.includes(mi)), castsShadow: mis.some((mi) => mi.castShadow && node.render.enabled)
    } : null;
    const pass = markers.every((m) => m.inFile && m.inEngine) && !!collision && collision.inFile && collision.inEngine && !collision.renderEnabled && !collision.inWorldLayer;
    return item('markers', 'every marker and the collision node are there; the collision node is not drawn', pass, { markers, collision });
}

/** Every pose of every clip (15 a second and its last frame), rest, and the eyes at their limits with lids
 *  shut: each drawn vertex inside its mesh instance's culling box as the engine computes it, and no NaN. */
async function checkCulling(g) {
    g.rest(); g.autoGlances = false; g.autoBlinks = false; g.blinkTimes = []; g.lookAt(null, { at: T - 2 });
    const poses = [{ what: 'rest' }];
    for (const name of g.clipNames) {
        const D = g.duration(name);
        const n = Math.max(1, Math.ceil(D * 15));
        for (let k = 0; k <= n; k++) poses.push({ clip: name, t: Math.min(D, (k * D) / n) });
    }
    const E = eyesMid(g);
    for (const [y, p] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) poses.push({ what: 'eyes at a limit, lids shut', look: [E[0] + y * 2, E[1] + p * 2, E[2] + 0.3], shut: true });
    const meshes = new Map();   // part -> { worst, poses, mi }
    let nan = 0, nanAt = null, sampled = 0;
    const Wm = new pc.Mat4(), pt = new pc.Vec3(), w = new pc.Vec3();
    for (const P of poses) {
        g.blinkTimes = [];
        if (P.clip) g.hold(P.clip, P.t); else g.rest();
        g.lookAt(P.look ?? null, { at: T - 1 });
        if (P.shut) g.blinkAt(T + STEP_MS / 1000 - (BLINK.shut + BLINK.hold / 2));
        await frame();
        sampled++;
        for (const n of g.nodes.values()) { const m = n.getWorldTransform().data; for (let i = 0; i < 16; i++) if (!Number.isFinite(m[i])) { nan++; nanAt = nanAt ?? { node: n.name, ...P }; break; } }
        Wm.copy(g.root.getWorldTransform());
        for (const e of skinEngine(g, parts, 'root')) {
            const mis = g.meshInstancesOf(e.part);
            let rec = meshes.get(e.part);
            if (!rec) { rec = { mesh: e.part, worst_mm: 0, outside: 0, at: null, meshInstances: mis.length, custom: mis.some((mi) => mi._customAabb) }; meshes.set(e.part, rec); }
            const boxes = mis.map((mi) => mi.aabb);
            for (let v = 0; v < e.count; v++) {
                pt.set(e.pos[v * 3], e.pos[v * 3 + 1], e.pos[v * 3 + 2]);
                if (!Number.isFinite(pt.x + pt.y + pt.z)) { nan++; nanAt = nanAt ?? { mesh: e.part, vertex: v, ...P }; continue; }
                Wm.transformPoint(pt, w);
                for (const b of boxes) {
                    const mn = b.getMin(), mx = b.getMax();
                    const out = Math.max(mn.x - w.x, w.x - mx.x, mn.y - w.y, w.y - mx.y, mn.z - w.z, w.z - mx.z, 0);
                    if (out * 1000 > TOL.cullMm) rec.outside++;
                    if (out > rec.worst_mm / 1000) { rec.worst_mm = out * 1000; rec.at = { vertex: v, ...(P.clip ? { clip: P.clip, t: r4(P.t, 3) } : { what: P.what }) }; }
                }
            }
        }
    }
    const list = [...meshes.values()].map((m) => ({ ...m, worst_mm: r4(m.worst_mm, 3) }));
    g.rest(); g.blinkTimes = []; g.lookAt(null, { at: T });
    return [
        item('culling', 'nothing drawn can be culled: every drawn vertex inside its mesh instance\'s culling box at every sampled pose (engine boxes, engine skinning)', list.every((m) => m.outside === 0),
            { posesSampled: sampled, perClipRate: '15 a second and the last frame', meshes: list, toleranceMm: TOL.cullMm, runtimeCullBoxes: g.cull }),
        item('nan', 'no NaN or infinity in any node\'s world matrix or any skinned vertex at any sampled pose', nan === 0, { posesSampled: sampled, found: nan, first: nanAt })
    ];
}

/** checks '{"spoil":true}' is the checks' own negative test: it shrinks every custom culling box to 60%, asks
 *  for a cube 10 mm smaller than the rig map's, and brings back the old eye faults (each eye stopped at its
 *  own limit instead of both looking at one point; lids that follow the eye by a quarter, which leaves white
 *  above the iris looking down; and, by itself, eyes free to turn in until they cross). The culling, fold, eyes
 *  and lids checks must all fail, and the eyes check must fail again on the turn-in limit alone. */
async function partChecks({ spoil = false } = {}) {
    stage({ count: 1 });
    setPanel(false);
    setView(viewFor('close'));
    const g = gs[0];
    const Tc = T;
    if (spoil) {
        for (const name of Object.keys(g.cull || {})) for (const mi of g.meshInstancesOf(name)) {
            const b = mi._customAabb;
            if (b) mi.setCustomAabb(new pc.BoundingBox(b.center.clone(), b.halfExtents.clone().mulScalar(0.6)));
        }
        const fold = checkFold(g, Tc, (rig.block_edge_m ?? 0.2) - 0.01);
        const [cull] = await checkCulling(g);
        // the old aim: each eye turns to the point by itself and stops at its own limit
        const fit = g.fitLook;
        g.fitLook = (point) => {
            const angles = new Map();
            for (const eye of g.eyes) {
                if (!point) { angles.set(eye, [0, 0]); continue; }
                const d = new pc.Mat4().copy(eye.parent.getWorldTransform()).invert().transformVector(new pc.Vec3().sub2(v3(Array.isArray(point) ? point : va(point)), eye.node.getPosition()), new pc.Vec3());
                const [y, q] = yawPitchOf(eye, d);
                angles.set(eye, [Math.max(-eye.maxYaw, Math.min(eye.maxYaw, y)), Math.max(-eye.maxPitch, Math.min(eye.maxPitch, q))]);
            }
            return { angles, own: true };
        };
        const eyes = checkEyes(g, Tc);
        g.fitLook = fit;
        // the old near look: nothing stops the eyes turning in (the rig map's number is left alone; the checks read that)
        const keptIn = g.eyes.map((e) => e.maxConverge);
        for (const e of g.eyes) e.maxConverge = Infinity;
        const crossed = checkEyes(g, Tc);
        g.eyes.forEach((e, i) => { e.maxConverge = keptIn[i]; });
        const hasTurnIn = g.eyes.length === 2 && turnInLimit(g.eyes[0], g.eyes[1]) < Infinity;
        // the old lids: they follow the eye's pitch by a quarter (the rig map's numbers are left alone; only the runtime's copy changes)
        const kept = g.eyes.map((e) => e.cfg);
        for (const e of g.eyes) e.cfg = { ...e.cfg, iris_gap_deg: undefined, lid_follow: 0.25 };
        const lids = checkLids(g, Tc);
        g.eyes.forEach((e, i) => { e.cfg = kept[i]; });
        stage({ count: 1 });
        await frame();
        const hasRule = g.eyes.some((e) => eyeRig(e).iris_gap_deg !== undefined);
        return {
            spoil: true, expect: [hasRule ? 'all four fail' : 'fold, culling and eyes fail (this rig map has no lid rule to spoil)', hasTurnIn ? 'and the eyes fail again with only the turn-in limit taken away' : '(this rig map has no turn-in limit to spoil)'].join(' '),
            fold: { pass: fold.pass, file: fold.file.sizeOff_mm, outside: fold.file.outsideCube.count }, culling: { pass: cull.pass, meshes: cull.meshes },
            eyes: { pass: eyes.pass, failedRows: (eyes.rows || []).filter((r) => !r.pass).length, failedPairs: (eyes.pairs || []).filter((r) => !r.pass) },
            lids: { pass: lids.pass, failedRows: (lids.follow || []).filter((r) => !r.pass) },
            turnIn: { pass: crossed.pass, failedRows: (crossed.rows || []).filter((r) => !r.pass).length, failedPairs: (crossed.pairs || []).filter((r) => !r.pass) },
            ok: fold.pass === false && cull.pass === false && eyes.pass === false && (!hasRule || lids.pass === false) && (!hasTurnIn || crossed.pass === false)
        };
    }
    const items = [
        checkNodes(g), checkRest(g), checkMeshes(g), checkClips(g), checkEyeChannels(), checkLoops(), checkHold(),
        checkFold(g, Tc), checkUnfold(), checkEyes(g, Tc), checkLids(g, Tc), checkBlink(g, Tc), checkAutoBlink(g, Tc), checkWink(g, Tc),
        checkLookBlink(g, Tc), checkMarkers(g),
        ...(await checkCulling(g))
    ];
    stage({ count: 1 });
    setView(viewFor('close'));
    await frame();
    const passed = items.filter((i) => i.pass === true).length, failed = items.filter((i) => i.pass === false).length, skipped = items.filter((i) => i.pass === null).length;
    return {
        model: SLUG, copy: COPY, file, passed, failed, skipped, allPass: failed === 0,
        summary: items.map((i) => (i.pass === null ? `SKIP  ${i.check}: not checked, ${i.note || 'no reason given'}` : `${i.pass ? 'PASS' : 'FAIL'}  ${i.check}: ${i.what}`)),
        items, tolerances: TOL
    };
}

// ---------------------------------------------------------------------------------------------------------
// size: the Gearling beside Rafi (library aw-rafi 1.0.0) at his true height, with marks at 0.20 m and 0.40 m,
// seen straight on through an orthographic camera, so a height reads the same anywhere in the picture.
// Rafi's file is 1.10 m tall at rest as the engine draws it (his Armature carries a 1.1276 scale that his
// inverse binds already allow for), so he is drawn at scale 1 and measured, never resized. His file faces
// +X (his toes point +X, his left foot is at -Z), so he is turned -90 degrees about Y to face +Z like the
// Gearling. He stands in his idle clip's first frame, posed from his own file on the engine's nodes.
const RAFI = { url: '/library/aw-rafi/rafi.glb', entry: 'aw-rafi 1.0.0', root: 'Armature', clip: 'idle', t: 0, height_m: 1.10, turnDeg: -90, gap_m: 0.8 };
const MARKS_M = [0.20, 0.40];
let rafi = null;
let sizeScene = null;

async function loadRafi() {
    if (rafi) return rafi;
    const buf = await (await fetch(RAFI.url)).arrayBuffer();
    const rg = await parseGlb(buf, 'rafi.glb');
    const rootIdx = rg.byName.get(RAFI.root)?.index;
    if (rootIdx === undefined) throw new Error(`Rafi: no node ${RAFI.root} in rafi.glb`);
    const ld = await loadContainer(app, RAFI.url, 'rafi.glb');
    const holder = new pc.Entity('rafi');
    const model = ld.container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
    holder.addChild(model);
    evenSkinCounts(model);
    app.root.addChild(holder);
    const nodes = new Map();
    const walk = (e) => { if (!nodes.has(e.name)) nodes.set(e.name, e); for (const c of e.children) walk(c); };
    walk(model);
    rafi = { holder, model, gltf: rg, parts: skinnedParts(rg), rootIndex: rootIdx, nodes, bytes: buf.byteLength, missing: rg.nodes.filter((n) => !nodes.has(n.name)).map((n) => n.name) };
    return rafi;
}

/** Poses Rafi's engine nodes from his own file (glb.js), so the drawn pose and the measured pose are one pose. */
function poseRafi(clip, t) {
    const p = rafi.gltf.pose(clip && rafi.gltf.animations.has(clip) ? clip : null, t);
    for (const n of rafi.gltf.nodes) {
        const e = rafi.nodes.get(n.name);
        if (!e) continue;
        const L = p.local[n.index];
        e.setLocalPosition(L.t[0], L.t[1], L.t[2]);
        e.setLocalRotation(L.r[0], L.r[1], L.r[2], L.r[3]);
        e.setLocalScale(L.s[0], L.s[1], L.s[2]);
    }
    return p;
}

/** Rafi's skinned vertices in world space for a file pose: skin.js in his Armature's frame, then the
 *  Armature's own transform (its scale included) and the holder's turn and place. */
function rafiWorld(p) {
    const list = skinFile(rafi.gltf, rafi.parts, p, rafi.rootIndex);
    const Wr = p.world[rafi.rootIndex];
    const H = rafi.holder.getWorldTransform();
    const pts = [];
    const v = new pc.Vec3(), w = new pc.Vec3();
    for (const e of list) for (let i = 0; i < e.count; i++) {
        const q = M.mat4Point(Wr, [e.pos[i * 3], e.pos[i * 3 + 1], e.pos[i * 3 + 2]]);
        v.set(q[0], q[1], q[2]);
        H.transformPoint(v, w);
        pts.push(w.x, w.y, w.z);
    }
    return pts;
}

function boxOfPoints(pts) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pts.length; i += 3) for (let c = 0; c < 3; c++) {
        const x = pts[i + c];
        if (x < min[c]) min[c] = x;
        if (x > max[c]) max[c] = x;
    }
    return { min, max, size: [0, 1, 2].map((c) => max[c] - min[c]), centre: [0, 1, 2].map((c) => (max[c] + min[c]) / 2) };
}

/** An unlit colour for marks: no lights, no sky, so it reads the same on every side. */
function flatMaterial(rgb) {
    const m = new pc.StandardMaterial();
    m.useLighting = false; m.useSkybox = false;
    m.diffuse = new pc.Color(0, 0, 0); m.emissive = new pc.Color(rgb[0], rgb[1], rgb[2]);
    m.update();
    return m;
}
function markBar(name, mat, centre, size) {
    const e = new pc.Entity(name);
    e.addComponent('render', { type: 'box', material: mat, castShadows: false, receiveShadows: false });
    e.setPosition(centre[0], centre[1], centre[2]);
    e.setLocalScale(size[0], size[1], size[2]);
    app.root.addChild(e);
    return e;
}
function markLabel(text, x, y) {
    const d = document.createElement('div');
    d.textContent = text;
    d.style.cssText = `position:fixed;left:${Math.round(x)}px;top:${Math.round(y)}px;transform:translateY(-50%);color:#0c0f15;font:600 22px/1 -apple-system,Helvetica,Arial,sans-serif;pointer-events:none;white-space:nowrap;`;
    document.body.appendChild(d);
    return d;
}

function endSize() {
    if (!sizeScene) return;
    for (const e of sizeScene.entities) e.destroy();
    for (const d of sizeScene.labels) d.remove();
    sizeScene.material.destroy();
    if (rafi) rafi.holder.enabled = false;
    sizeScene = null;
    partText({ label: '', note: '' });
    setView(viewFor('close'));
}

async function partSize({ state = 'working', view: side = 'front' } = {}) {
    if (state !== 'working' && state !== 'block') throw new Error('size: state is working or block');
    if (side !== 'front' && side !== 'side') throw new Error('size: view is front or side');
    if (state === 'block' && !B.block) throw new Error('size: the rig map names no clip that ends in the block');
    endSize();
    await loadRafi();
    setPanel(false);
    if (gs.length !== 1) stage({ count: 1 });
    const g = gs[0];
    g.entity.setPosition(0, 0, 0);
    // the block as the checks measure it: the clip that ends in the block, at its last frame
    const foldClip = clipEnding('block');
    poseOne(g, state === 'block' ? { clip: foldClip, t: g.duration(foldClip) } : {});
    g.update(T);

    // Rafi on the picture's left in both views: -X seen from +Z (front), +Z seen from +X (side).
    const left = side === 'front' ? [-1, 0, 0] : [0, 0, 1];
    const toward = side === 'front' ? [0, 0, 1] : [1, 0, 0];          // from the subjects to the camera
    const right = side === 'front' ? [1, 0, 0] : [0, 0, -1];          // the picture's right, in the world
    rafi.holder.enabled = true;
    rafi.holder.setPosition(left[0] * RAFI.gap_m, 0, left[2] * RAFI.gap_m);
    rafi.holder.setEulerAngles(0, RAFI.turnDeg, 0);
    const rest = boxOfPoints(rafiWorld(rafi.gltf.pose(null, 0)));
    const p = poseRafi(RAFI.clip, RAFI.t);
    const rBox = boxOfPoints(rafiWorld(p));
    const gBox = boxOfPoints(drawnWorld(g));

    // the camera: straight on, level, framing both from just under the floor to above Rafi's head
    const lo = Math.min(0, rBox.min[1], gBox.min[1]), hi = Math.max(rBox.max[1], gBox.max[1], RAFI.height_m);
    const oh = (hi - lo) / 2 + 0.12;
    const cy = (hi + lo) / 2;
    const mid = [left[0] * RAFI.gap_m / 2, cy, left[2] * RAFI.gap_m / 2];
    const dist = 3;
    view = { name: `size-${side}`, target: mid, ortho: { height: oh, position: M.add(mid, M.scale(toward, dist)), shadowDistance: dist + 1.5 } };
    applyView();

    // marks: thin unlit bars behind both figures across the whole picture, labelled at the left edge
    const W = window.innerWidth, H = window.innerHeight, k = H / (2 * oh);
    const thick = 2.5 / k, span = (2 * oh * W) / H + 0.5;
    const back = M.add(mid, M.scale(toward, -0.6));
    const along = (len) => (side === 'front' ? [len, thick, thick] : [thick, thick, len]);
    const mat = flatMaterial([0.035, 0.04, 0.055]);
    const sy = (y) => H / 2 - (y - cy) * k;
    const sx = (pt) => W / 2 + M.dot(M.sub(pt, mid), right) * k;
    const entities = [], labels = [];
    for (const y of [0, ...MARKS_M]) {
        entities.push(markBar(`mark-${y}`, mat, [back[0], y, back[2]], along(span)));
        labels.push(markLabel(`${y.toFixed(2)} m`, 14, sy(y) - 16));
    }
    // a short mark at Rafi's own height (1.10 m), behind him and centred on him as drawn, labelled just past its right end
    const rc = rBox.centre;
    entities.push(markBar('mark-rafi', mat, [side === 'front' ? rc[0] : back[0], RAFI.height_m, side === 'front' ? back[2] : rc[2]], along(0.5)));
    labels.push(markLabel(`${RAFI.height_m.toFixed(2)} m`, sx(rc) + 0.25 * k + 14, sy(RAFI.height_m)));
    sizeScene = { entities, labels, material: mat };
    partText({ label: '', note: `${SLUG} (${state}) beside Rafi (${RAFI.entry}, ${RAFI.clip} frame 0)  ·  ${side}, orthographic, level  ·  marks 0.20 m and 0.40 m` });

    return {
        state, view: side, model: SLUG, copy: COPY, pose: state === 'block' ? `${foldClip} at its last frame (${r4(g.duration(foldClip), 3)} s)` : 'rest',
        box: { ...boxJson(gBox), height: r4(gBox.max[1] - Math.min(0, gBox.min[1])), note: 'the Gearling as drawn (engine pose, CPU-skinned like skin.js, collision mesh left out), world metres; its root is on the floor at the origin' },
        rafi: {
            entry: RAFI.entry, file: 'rafi.glb', pose: `${RAFI.clip} at ${RAFI.t} s`, scale: 1,
            restHeight_m: r4(rest.max[1] - rest.min[1]), restLowest_m: r4(rest.min[1]),
            top_m: r4(rBox.max[1]), lowest_m: r4(rBox.min[1]), box: boxJson(rBox),
            facing: 'turned -90 deg about Y: his file faces +X, so he faces +Z like the Gearling',
            position: arr(rafi.holder.getPosition()), nodesNotFound: rafi.missing.length
        },
        ratio: { gearlingHeightToRafiRestHeight: r4((gBox.max[1] - Math.min(0, gBox.min[1])) / (rest.max[1] - rest.min[1]), 3) },
        marks_m: [0, ...MARKS_M, RAFI.height_m],
        camera: { ...describeView(), from: side === 'front' ? '+Z' : '+X', pitch: 0, pixelsPerMetre: r4(k, 2), picture: [W, H] }
    };
}

// ---------------------------------------------------------------------------------------------------------
// light: the sky README's matte-sphere check (art/3d/m1/env/README.md, the PlayCanvas recipe): a matte sphere
// (metal 0, rough 1, linear grey 0.5) under the day sky and the sun with the neutral tone curve, seen from +Z
// through an orthographic camera; the README gives the 8-bit colour where the surface faces each way.
// run.mjs reads a 5x5 average at each point and passes it within 3. { done: true } puts the scene back.
const SPHERE_POINTS = [
    ['front', [0, 0, 1], [181, 181, 181]],
    ['sun side', [-0.6, 0, 0.8], [206, 205, 202]],
    ['shade side', [0.8, 0, 0.6], [71, 83, 101]],
    ['up', [0, 0.6, 0.8], [224, 222, 220]],
    ['down', [0, -0.6, 0.8], [86, 91, 99]],
    ['up, sun side', [-0.45, 0.6, 0.66], [235, 233, 230]],
    ['deep shade', [0.95, -0.1, 0.296], [73, 84, 99]]
];
let lightScene = null;

function endLight() {
    if (!lightScene) return;
    lightScene.entity.destroy();
    lightScene.material.destroy();
    for (const g of gs) g.entity.enabled = true;
    ground.enabled = true;
    lightScene = null;
    partText({ label: '', note: '' });
    setView(viewFor('close'));
}

function partLight({ done = false } = {}) {
    if (done) { endLight(); return { done: true, view: describeView() }; }
    endLight();
    setPanel(false);
    for (const g of gs) g.entity.enabled = false;
    ground.enabled = false;
    if (marker) marker.enabled = false;
    const radius = 0.5, oh = 0.6;
    const mesh = pc.Mesh.fromGeometry(device, new pc.SphereGeometry({ radius, latitudeBands: 192, longitudeBands: 192 }));
    const m = new pc.StandardMaterial();
    m.name = 'matte-sphere';
    const grey = Math.pow(0.5, 1 / 2.2);       // linear 0.5 through PlayCanvas's 2.2 decode of material colours (README)
    m.diffuse = new pc.Color(grey, grey, grey);
    m.useMetalness = true; m.metalness = 0; m.gloss = 0;
    m.update();
    const mi = new pc.MeshInstance(mesh, m);
    mi.castShadow = false; mi.receiveShadow = false;
    const e = new pc.Entity('matte-sphere');
    e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    app.root.addChild(e);
    view = { name: 'light', target: [0, 0, 0], ortho: { height: oh, position: [0, 0, 3], shadowDistance: 4 } };
    applyView();
    lightScene = { entity: e, material: m };
    partText({ label: '', note: 'matte sphere: metal 0, rough 1, linear grey 0.5  ·  day-sky.hdr + sun  ·  neutral tone curve  ·  orthographic from +Z' });
    const W = window.innerWidth, H = window.innerHeight, k = H / (2 * oh);
    const points = SPHERE_POINTS.map(([name, n, expected]) => ({ name, normal: n, px: r4(W / 2 + n[0] * radius * k, 2), py: r4(H / 2 - n[1] * radius * k, 2), expected }));
    return {
        points,
        note: `sphere r ${radius} m (192 x 192 bands), StandardMaterial metalness 0, gloss 0, diffuse ${r4(grey, 5)} (linear 0.5 after the 2.2 decode), no shadows; the page's own camera frame (neutral tone curve, sRGB, ${LOOK.samples} samples, no bloom, no grading), the sky as light only (skybox layer off), no sky rotation; orthographic camera from +Z, ${r4(k, 1)} px per metre; ground, Gearlings, panel and marker hidden; expected values: art/3d/m1/env/README.md matte-sphere table`,
        picture: [W, H], view: describeView()
    };
}

// ---------------------------------------------------------------------------------------------------------
// cost: what `count` Gearlings cost, each playing a looping clip from the rig map (staggered) with its eyes
// glancing and blinking, through the game camera with the game's shadows. Only this part reads
// performance.now(), and only to measure: the game clock still moves one fixed step per frame.
async function partCost({ count = 1, seconds = 4, warm = 90, warmSeconds = 1.5 } = {}) {
    setPanel(false);
    partText({ label: '', note: '' });
    stage({ count });
    const loops = Object.entries(rig.clips || {}).filter(([n, c]) => c.loop && gs[0].duration(n) > 0).map(([n]) => n);
    gs.forEach((g, i) => {
        const clip = loops.length ? loops[i % loops.length] : null;
        if (clip) g.play(clip, { fade: 0, from: (i * 0.37) % g.duration(clip) });
        g.setStill(false, T);
        g.autoBlinks = true; g.autoGlances = true;
    });
    const xs = gs.map((g) => g.entity.getPosition().x);
    setView({ ...viewFor('game'), target: [(Math.min(...xs) + Math.max(...xs)) / 2, worldOf(gs[0], B.rest.centre)[1], 0] });
    const prof = device.gpuProfiler ?? null;
    const profWas = prof ? prof.enabled : false;
    if (prof) prof.enabled = true;
    // warm-up: at least `warm` frames and `warmSeconds` of uncapped frames, so shaders are built and the GPU's clock has risen to the load
    const w0 = performance.now();
    let warmed = 0;
    while (warmed < warm || performance.now() - w0 < warmSeconds * 1000) { await frame(); warmed++; }

    const S = { frame: [], cpu: [], page: [], update: [], render: [], gpu: [], draws: [], prims: [] };
    const passes = new Map();      // GPU ms per pass name, one entry per pass per resolved frame
    let lastGpu = prof ? prof.renderVersion : -1;
    const t0 = performance.now();
    let prev = t0;
    while (performance.now() - t0 < seconds * 1000) {
        const a = performance.now();
        stepGame();
        const b = performance.now();
        await draw();
        const c = performance.now();
        const st = app.stats;
        S.frame.push(c - prev); prev = c;
        S.page.push(b - a); S.update.push(st.cpuUpdateTime); S.render.push(st.cpuRenderTime);
        S.cpu.push(b - a + st.cpuUpdateTime + st.cpuRenderTime);
        S.draws.push(st.drawCallCount);
        if (Number.isFinite(st.primitiveCount)) S.prims.push(st.primitiveCount);
        if (prof && prof.renderVersion !== lastGpu && Number.isFinite(st.gpuFrameTime)) {
            S.gpu.push(st.gpuFrameTime); lastGpu = prof.renderVersion;
            const po = prof.passTimingsInOrder;
            if (po) for (let i = 0; i < po.names.length; i++) { if (!passes.has(po.names[i])) passes.set(po.names[i], []); passes.get(po.names[i]).push(po.times[i]); }
        }
    }
    if (prof && !profWas) prof.enabled = false;

    // what was drawn: counted from the mesh instances (the engine's own triangle count is in debug and profiler builds only)
    let tri = 0, casterTri = 0, drawn = 0, casters = 0, morphs = 0, joints = 0, skins = 0;
    for (const g of gs) {
        const seen = new Set();
        for (const r of g.model.findComponents('render')) {
            if (!r.enabled || !r.entity.enabled) continue;
            for (const mi of r.meshInstances) {
                const t = (mi.mesh.primitive?.[0]?.count ?? 0) / 3;
                tri += t; drawn++;
                if (mi.castShadow) { casterTri += t; casters++; }
                if (mi.morphInstance) morphs++;
                if (mi.skinInstance && !seen.has(mi.skinInstance)) { seen.add(mi.skinInstance); joints += mi.skinInstance.bones.length; }
            }
        }
        skins += seen.size;
    }
    const fileJoints = (gltf.json.skins || []).reduce((a, s) => a + s.joints.length, 0);
    const P = (xs, p) => (xs.length ? r4(M.pct(xs, p), 3) : null);
    const distinct = [...new Set(S.gpu.map((x) => r4(x, 4)))].sort((a, b) => a - b);
    let gpuStep = null;
    for (let i = 1; i < distinct.length; i++) { const d = distinct[i] - distinct[i - 1]; if (d > 0 && (gpuStep === null || d < gpuStep)) gpuStep = r4(d, 4); }
    return {
        count, seconds, warmFrames: warmed, warmMs: r4(t0 - w0, 0), frames: S.frame.length, clips: loops, canvas: [device.width, device.height],
        timestampQuery: !!device.supportsTimestampQuery, engine: pc.version,
        frameMsP50: P(S.frame, 0.5), frameMsP95: P(S.frame, 0.95),
        cpuMsP50: P(S.cpu, 0.5), cpuMsP95: P(S.cpu, 0.95),
        gpuMsP50: P(S.gpu, 0.5), gpuMsP95: P(S.gpu, 0.95), gpuSamples: S.gpu.length, gpuSmallestStepMs: gpuStep,
        gpuPassMsP50: Object.fromEntries([...passes].map(([n, xs]) => [n, P(xs, 0.5)])),
        cpuParts: { pageMsP50: P(S.page, 0.5), pageMsP95: P(S.page, 0.95), engineUpdateMsP50: P(S.update, 0.5), engineRenderMsP50: P(S.render, 0.5), engineRenderMsP95: P(S.render, 0.95) },
        drawCalls: P(S.draws, 0.5), drawCallsMax: S.draws.length ? Math.max(...S.draws) : null,
        primitivesEngine: S.prims.length ? P(S.prims, 0.5) : null,
        triangles: { cameraPass: tri + 2, shadowCasters: casterTri, note: 'per frame in the camera pass (the Gearlings plus the 2-triangle ground); each caster is drawn again in every shadow cascade it falls in' },
        meshInstances: { drawn: drawn + 1, shadowCasters: casters, morphed: morphs },
        joints: { total: joints, skinInstances: skins, perGearlingInFile: fileJoints },
        shadows: `game (${GAME_SHADOW.from}): ${GAME_SHADOW.cascades} cascades of ${GAME_SHADOW.resolution}`,
        view: describeView(),
        how: {
            frame: `wall time from one drawn frame's end to the next (performance.now at each 'frameend'); every frame is one game-clock step plus one draw; at least ${warm} frames and ${warmSeconds} s of warm-up first; the browser runs uncapped when run.mjs starts it for cost`,
            cpu: "main-thread CPU per frame: the page's own update (game clock and lib/gearling.js for every Gearling: clips, eyes, blinks), timed with performance.now, plus the engine's app.stats.cpuUpdateTime and cpuRenderTime (scene render and command submission; device frame start and end and GPU work excluded)",
            gpu: "the engine's GPU timer: app.stats.gpuFrameTime with graphicsDevice.gpuProfiler on (WebGPU timestamp queries, first profiled pass start to last pass end, gaps included); timings arrive a few frames late, one sample per new gpuProfiler.renderVersion; gpuPassMsP50 splits it by pass (passTimingsInOrder); gpuSmallestStepMs shows the timer's rounding. The GPU's clock follows its load, and other programs' GPU work lands in the gaps, so small scenes and a busy Mac read high: compare counts within one run",
            drawCalls: "app.stats.drawCallCount: the draw calls the engine submitted in the previous frame, every pass (camera, shadow cascades, the camera frame's own passes)",
            triangles: "counted from the index counts of the drawn mesh instances; app.stats.primitiveCount is filled only in debug and profiler builds (primitivesEngine stays null in this release build)",
            joints: 'bones in each drawn skin instance, summed over the Gearlings: the matrices the engine updates each frame'
        }
    };
}

// ---------------------------------------------------------------------------------------------------------
const PARTS = {
    load: partLoad, checks: partChecks, pose: partPose, sheet: partSheet, size: partSize, light: partLight, cost: partCost,
    stage: (a) => stage(a), act: partAct, cam: partCam, text: partText, panel: partPanel, info: partInfo, step: partStep, claspGap: partClaspGap,
    frames: async ({ n = 1 }) => { for (let i = 0; i < n; i++) await frame(); return { T: r4(T) }; }
};

G.frame = frame;
G.run = async (part, args = {}) => {
    const f = PARTS[part];
    if (!f) throw new Error(`no part "${part}" (have ${Object.keys(PARTS).join(', ')})`);
    // the size and light scenes are put away before any other part uses the stage
    if (part !== 'frames' && part !== 'size') endSize();
    if (part !== 'frames' && part !== 'light') endLight();
    return await f(args || {});
};
G.parts = PARTS;
G.internals = () => ({ app, device, camera, cframe, sun, ground, gs, rig, gltf, parts, B, M, pokes, outside, skinEngine, skinFile, boxOf });

(async () => {
    try {
        await boot();
        await loadModel();
        setView(viewFor('close'));
        await frame();
        let hdr = null;
        try { hdr = pc.pixelFormatInfo.get(cframe.renderPassCamera?.hdrFormat ?? cframe.hdrFormat)?.name ?? null; } catch { hdr = null; }
        G.device = { deviceType: device.deviceType, isWebGPU: device.isWebGPU, hdrFormat: hdr, samples: LOOK.samples, maxTextureSize: device.maxTextureSize, timestampQuery: !!device.supportsTimestampQuery, engine: pc.version };
        G.ready = true;
    } catch (e) {
        G.errors.push('start: ' + String((e && e.stack) || e).slice(0, 800));
        G.failed = true;
    }
})();
