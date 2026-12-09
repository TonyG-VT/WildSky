// Cast test page (cast-gale-mara-bea): PlayCanvas 2.24 on WebGPU only. Loads one person's game file, plays her clips
// at times the runner sets (never the engine's own clock), and poses her face from the runner's numbers: morph
// weights by name, the Jaw's turn and each eye's look (axes as the boy's rig-map says, which her face method shares).
// Everything the runner needs is on window.__cast.
import * as pc from 'playcanvas';

const C = (window.__cast = { errors: [], warnings: [], ready: false });
addEventListener('error', (e) => C.errors.push('page error: ' + String(e.message)));
addEventListener('unhandledrejection', (e) => C.errors.push('unhandled: ' + String((e.reason && e.reason.message) || e.reason)));
const keepError = console.error.bind(console);
console.error = (...a) => { C.errors.push('console.error: ' + a.map(String).join(' ').slice(0, 400)); keepError(...a); };

class Binder extends pc.DefaultAnimBinder {
    constructor(root) { super(root); this.moved = []; }
    resolve(path) {
        const t = super.resolve(path);
        if (t) {
            const node = this.findNode(path);
            if (node && !this.moved.includes(node)) this.moved.push(node);
        }
        return t;
    }
    update() { for (const n of this.moved) n.setLocalPosition(n.getLocalPosition()); }
}

let app, device, camera, sun, fill, ground;
const S = { who: null, entity: null, tracks: new Map(), evaluator: null, clip: null, morphs: [], rest: new Map() };

async function boot() {
    const canvas = document.getElementById('c');
    device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: true, alpha: false, powerPreference: 'high-performance' });
    C.device = { isWebGPU: device.isWebGPU === true, deviceType: device.deviceType, engine: `${pc.version} (${pc.revision})` };
    if (!device.isWebGPU || device.deviceType !== pc.DEVICETYPE_WEBGPU) throw new Error(`drew on ${device.deviceType}, not WebGPU`);
    const info = device.gpuAdapter && device.gpuAdapter.info;
    C.device.renderer = info ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') : 'unknown';
    device.maxPixelRatio = 1;
    const o = new pc.AppOptions();
    o.graphicsDevice = device;
    o.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
    o.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
    app = new pc.AppBase(canvas);
    app.init(o);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    app.timeScale = 0;                         // the runner sets every time; the engine's clock moves nothing
    app.scene.ambientLight = new pc.Color(0.42, 0.40, 0.38);
    app.scene.exposure = 1.0;
    app.scene.toneMapping = pc.TONEMAP_ACES;
    app.scene.gammaCorrection = pc.GAMMA_SRGB;
    camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.937, 0.91, 0.871), fov: 30, nearClip: 0.05, farClip: 60 });
    app.root.addChild(camera);
    sun = new pc.Entity('sun');
    sun.addComponent('light', { type: 'directional', color: new pc.Color(1.0, 0.95, 0.86), intensity: 1.55, castShadows: true,
        shadowResolution: 4096, shadowDistance: 8, shadowBias: 0.05, normalOffsetBias: 0.04, shadowType: pc.SHADOW_PCF5_32F });
    sun.setEulerAngles(48, 35, 0);
    app.root.addChild(sun);
    fill = new pc.Entity('fill');
    fill.addComponent('light', { type: 'directional', color: new pc.Color(0.72, 0.8, 0.95), intensity: 0.35, castShadows: false });
    fill.setEulerAngles(30, -150, 0);
    app.root.addChild(fill);
    const gm = new pc.StandardMaterial();
    gm.diffuse = new pc.Color(0.80, 0.76, 0.70); gm.gloss = 0.15; gm.useMetalness = true; gm.metalness = 0; gm.update();
    ground = new pc.Entity('ground');
    ground.addComponent('render', { type: 'cylinder', material: gm, castShadows: false, receiveShadows: true });
    ground.setLocalScale(6, 0.02, 6); ground.setLocalPosition(0, -0.01, 0);
    app.root.addChild(ground);
    // soft sky light for reflections (brass, eyes): a small sky-to-ground gradient cube made here, turned into the
    // engine's lighting atlas; the camera leaves the skybox layer out, so the background stays the plain backdrop
    const N = 32, faces = [];
    const sky = [0.80, 0.86, 0.95], hor = [0.93, 0.90, 0.84], gnd = [0.45, 0.40, 0.34];
    for (let f = 0; f < 6; f++) {
        const px = new Uint8Array(N * N * 4);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const v = f === 2 ? 1 : f === 3 ? -1 : 1 - 2 * (y + 0.5) / N;
            const c = v >= 0 ? hor.map((h, i) => h + (sky[i] - h) * v) : hor.map((h, i) => h + (gnd[i] - h) * -v);
            const k = (y * N + x) * 4; px[k] = c[0] * 255; px[k + 1] = c[1] * 255; px[k + 2] = c[2] * 255; px[k + 3] = 255;
        }
        faces.push(px);
    }
    const cube = new pc.Texture(device, { cubemap: true, width: N, height: N, format: pc.PIXELFORMAT_RGBA8, mipmaps: false, levels: [faces] });
    const atlas = pc.EnvLighting.generateAtlas(pc.EnvLighting.generateLightingSource(cube));
    app.scene.envAtlas = atlas;
    app.scene.skyboxIntensity = 0.9;
    camera.camera.layers = camera.camera.layers.filter((id) => id !== pc.LAYERID_SKYBOX);
    window.addEventListener('resize', () => app.resizeCanvas());
    app.start();
}

function loadContainer(url, name) {
    return new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(url, name, 'container', (err, asset) => err ? reject(new Error(url + ': ' + err)) : resolve(asset));
    });
}

C.load = async (who) => {
    if (S.entity) { S.entity.destroy(); S.entity = null; }
    const asset = await loadContainer(`/models/${who}/${who}.glb`, who + '.glb');
    const res = asset.resource;
    const e = res.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
    app.root.addChild(e);
    S.who = who; S.entity = e; S.tracks = new Map();
    for (const a of res.animations || []) S.tracks.set(a.resource.name, a.resource);
    S.evaluator = new pc.AnimEvaluator(new Binder(e));
    S.morphs = [];
    let tris = 0;
    for (const r of e.findComponents('render')) {
        for (const mi of r.meshInstances) {
            const prim = mi.mesh.primitive[0];
            tris += Math.round((prim.count || 0) / 3);
            const mat = mi.material;
            if (mat && /cornea/.test(mat.name)) { mat.opacityFadesSpecular = false; mat.update(); mi.castShadow = false; }
            if (mi.morphInstance) {
                const names = mi.morphInstance.morph.targets.map((t) => t.name);
                S.morphs.push({ mi, names, index: new Map(names.map((n, i) => [n, i])) });
            }
        }
    }
    S.rest = new Map();
    for (const nm of ['Jaw', 'L_Eye', 'R_Eye', 'Head']) {
        const n = e.findByName(nm);
        if (n) S.rest.set(nm, { node: n, q: n.getLocalRotation().clone() });
    }
    C.setClip('stand');
    C.setTime(0);
    return C.info();
};

C.info = () => ({
    who: S.who, device: C.device, clips: [...S.tracks.entries()].map(([n, t]) => [n, Math.round(t.duration * 1000) / 1000]),
    morphs: [...new Set(S.morphs.flatMap((m) => m.names))], meshes: S.entity ? S.entity.findComponents('render').map((r) => r.entity.name) : [],
    errors: C.errors
});

C.setClip = (name) => {
    const track = S.tracks.get(name);
    if (!track) throw new Error(`no clip ${name}`);
    S.evaluator.removeClips();
    const clip = new pc.AnimClip(track, 0, 1, true, true);
    S.evaluator.addClip(clip);
    S.clip = clip;
    return track.duration;
};

C.setTime = (t) => {
    const d = S.clip.track.duration;
    S.clip.time = d > 0 ? ((t % d) + d) % d : 0;
    S.evaluator.update(0);
};

const qx = new pc.Quat(), qz = new pc.Quat(), qt = new pc.Quat();
function turn(nm, axisDeg) {   // axisDeg: [['X', deg], ['Z', deg]] on the joint's own axes, after its rest
    const r = S.rest.get(nm);
    if (!r) return;
    qt.copy(r.q);
    for (const [ax, deg] of axisDeg) {
        const a = ax === 'X' ? pc.Vec3.RIGHT : ax === 'Y' ? pc.Vec3.UP : pc.Vec3.BACK;
        qx.setFromAxisAngle(a, deg);
        qt.mul(qx);
    }
    r.node.setLocalRotation(qt);
}

// face: { morphs: {name: weight}, jaw: degrees (a positive turn about the Jaw's own X opens it), look: {h, v} degrees
// (h + to her left, v + up; the eye joint turns NEGATIVE about its own X to look up and NEGATIVE about its own Z to look
// to her left, as the boy's rig-map measures) }
C.setFace = (face = {}) => {
    const m = face.morphs || {};
    for (const { mi, names } of S.morphs) {
        for (let i = 0; i < names.length; i++) {
            const w = m[names[i]];
            if (/^knee_/.test(names[i])) continue;          // the clips own the knee keys
            mi.morphInstance.setWeight(i, w === undefined ? 0 : w);
        }
    }
    turn('Jaw', [['X', face.jaw || 0]]);
    const L = face.look || { h: 0, v: 0 };
    for (const nm of ['L_Eye', 'R_Eye']) turn(nm, [['Z', -(L.h || 0)], ['X', -(L.v || 0)]]);
};

C.setCamera = ({ pos, target, fov }) => {
    camera.setPosition(pos[0], pos[1], pos[2]);
    camera.lookAt(target[0], target[1], target[2]);
    if (fov) camera.camera.fov = fov;
};

C.setPlace = ({ x = 0, z = 0, yaw = 0 } = {}) => {
    if (!S.entity) return;
    S.entity.setPosition(x, 0, z);
    S.entity.setEulerAngles(0, yaw, 0);
};

C.setLabel = (text) => { document.getElementById('label').textContent = text || ''; };
C.frame = () => new Promise((r) => app.once('frameend', () => r()));

boot().then(() => { C.ready = true; }).catch((err) => { C.errors.push('start failed: ' + ((err && err.message) || err)); C.failed = true; });
