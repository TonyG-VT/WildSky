// Tassel's engine test page: PlayCanvas 2.24.0 on WebGPU only, the real GLB through the runtime's own
// createTassel(), lit by the studio's neutral test light (the kit's day sky aw-env-sky, its sun at 1.7036 and
// (1.0, 0.967299, 0.906463), Khronos PBR Neutral at exposure 1), frame-stepped on the game clock (the library's
// rh-game-clock, as the game shell uses): each step is exactly one frame of game time, so runs and films repeat.
// The scenarios and every measure are in harness.ts (shared with the Node run on the engine's null device).
// The runner (../run.mjs) drives it through window.__tassel.
import * as pc from 'playcanvas';
import { checkAnimBinder, checkCull, checkCullEnd, checkNames, ClipRun, Run, type Env } from './harness.ts';
import { SCENARIOS } from './scenarios.ts';

interface Hooks {
    ready: boolean;
    failed: boolean;
    errors: string[];
    warnings: string[];
    device: Record<string, unknown> | null;
    [k: string]: unknown;
}
const P: Hooks = { ready: false, failed: false, errors: [], warnings: [], device: null };
(window as unknown as { __tassel: Hooks }).__tassel = P;
addEventListener('error', (e) => P.errors.push('page error: ' + String(e.message)));
addEventListener('unhandledrejection', (e) => P.errors.push('unhandled: ' + String((e.reason && e.reason.message) || e.reason)));
const keepError = console.error.bind(console);
console.error = (...a: unknown[]) => { P.errors.push('console.error: ' + a.map(String).join(' ').slice(0, 500)); keepError(...a); };
const keepWarn = console.warn.bind(console);
console.warn = (...a: unknown[]) => { P.warnings.push(a.map(String).join(' ').slice(0, 300)); keepWarn(...a); };

const label = document.getElementById('label')!;
const FPS = Number(new URLSearchParams(location.search).get('fps') ?? 60);
const GLB = new URLSearchParams(location.search).get('glb') ?? '/models/tassel.glb';
const SKY = new URLSearchParams(location.search).get('sky') ?? '/models/day-sky.hdr';

async function boot(): Promise<{ app: pc.AppBase; device: pc.GraphicsDevice }> {
    const canvas = document.getElementById('c') as HTMLCanvasElement;
    if (!('gpu' in navigator)) throw new Error('no navigator.gpu');
    const asked = [pc.DEVICETYPE_WEBGPU];
    const device = await pc.createGraphicsDevice(canvas, { deviceTypes: asked, antialias: true, alpha: false, powerPreference: 'high-performance' });
    const info = (device as unknown as { gpuAdapter?: { info?: { vendor?: string; architecture?: string; description?: string } } }).gpuAdapter?.info;
    P.device = {
        isWebGPU: device.isWebGPU === true,
        deviceType: device.deviceType,
        listAfterCall: asked.join(','),
        renderer: info ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') : 'unknown',
        engine: `${pc.version} (${pc.revision})`
    };
    if (!device.isWebGPU || device.deviceType !== pc.DEVICETYPE_WEBGPU) throw new Error(`the engine drew on ${device.deviceType}, not WebGPU`);
    device.maxPixelRatio = 1;
    const options = new pc.AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
    options.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
    const app = new pc.AppBase(canvas);
    app.init(options);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    addEventListener('resize', () => app.resizeCanvas());
    app.start();
    return { app, device };
}

function loadAsset(app: pc.AppBase, name: string, type: string, url: string, data?: Record<string, unknown>): Promise<pc.Asset> {
    return new Promise((resolve, reject) => {
        const asset = new pc.Asset(name, type, { url }, data);
        asset.once('load', () => resolve(asset));
        asset.once('error', (err: unknown) => reject(new Error(`${url}: ${String(err)}`)));
        app.assets.add(asset);
        app.assets.load(asset);
    });
}

/** A light grey ground with a grid (lines every 0.25 m, stronger every metre), so the picture has still detail. */
function groundTexture(device: pc.GraphicsDevice): pc.Texture {
    const n = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d')!;
    g.fillStyle = '#9a9a96';
    g.fillRect(0, 0, n, n);
    for (let i = 0; i <= 4; i++) {
        const p = (i * n) / 4;
        g.fillStyle = i % 4 === 0 ? '#6c6c68' : '#85857f';
        const w = i % 4 === 0 ? 10 : 4;
        g.fillRect(p - w / 2, 0, w, n);
        g.fillRect(0, p - w / 2, n, w);
    }
    const tex = new pc.Texture(device, { width: n, height: n, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true, anisotropy: 8, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT });
    tex.setSource(c);
    return tex;
}

function setupScene(app: pc.AppBase, device: pc.GraphicsDevice, sky: pc.Texture): pc.Entity {
    // the day sky lights the scene (aw-env-sky's PlayCanvas recipe), and shows as the backdrop here
    app.scene.envAtlas = pc.EnvLighting.generateAtlas(pc.EnvLighting.generateLightingSource(sky));
    app.scene.exposure = 1;
    const camera = new pc.Entity('camera');
    camera.addComponent('camera', { fov: 40, nearClip: 0.01, farClip: 200, clearColor: new pc.Color(0.6, 0.7, 0.8) });
    camera.camera!.toneMapping = pc.TONEMAP_NEUTRAL;
    camera.camera!.gammaCorrection = pc.GAMMA_SRGB;
    app.root.addChild(camera);
    const sun = new pc.Entity('sun');
    sun.addComponent('light', {
        type: 'directional', color: new pc.Color(1.0, 0.967299, 0.906463), intensity: 1.7036,
        castShadows: true, shadowResolution: 2048, shadowDistance: 6, shadowBias: 0.2, normalOffsetBias: 0.05
    });
    sun.setRotation(new pc.Quat().setFromAxisAngle(new pc.Vec3(1, 0, 1).normalize(), 40));
    app.root.addChild(sun);
    const mat = new pc.StandardMaterial();
    mat.diffuseMap = groundTexture(device);
    mat.diffuseMapTiling = new pc.Vec2(40, 40);
    mat.gloss = 0.2;
    mat.useMetalness = true;
    mat.metalness = 0;
    mat.update();
    const ground = new pc.Entity('ground');
    ground.addComponent('render', { type: 'plane', material: mat, castShadows: false });
    ground.setLocalScale(40, 1, 40);
    ground.setLocalPosition(0, -0.95, 0);
    app.root.addChild(ground);
    return camera;
}

function frameEnd(app: pc.AppBase): Promise<void> {
    return new Promise((r) => app.once('frameend', () => r()));
}

async function start(): Promise<void> {
    const { app, device } = await boot();
    const [glb, sky] = await Promise.all([
        loadAsset(app, 'tassel.glb', 'container', GLB),
        loadAsset(app, 'day-sky.hdr', 'texture', SKY, { mipmaps: false })
    ]);
    const camera = setupScene(app, device, sky.resource as pc.Texture);
    const env: Env = {
        pc, app, container: glb.resource as pc.ContainerResource, camera, fps: FPS,
        draw: () => frameEnd(app),
        setLabel: (text) => { label.textContent = text; }
    };
    let run: Run | null = null;

    P.scenarios = Object.keys(SCENARIOS);
    P.start = (name: string) => {
        run?.destroy();
        const s = SCENARIOS[name];
        if (!s) throw new Error(`no scenario ${name}`);
        run = new Run(env, s);
        label.textContent = '';
        return { seconds: s.seconds, frames: Math.round(s.seconds * FPS) + 1, fps: FPS };
    };
    P.step = async (n = 1) => {
        if (!run) throw new Error('no scenario started');
        for (let i = 0; i < n; i++) await run.step();
        return { frame: run.frame, time: run.time };
    };
    P.finish = () => {
        if (!run) throw new Error('no scenario started');
        const m = run.m;
        run.destroy();
        run = null;
        return m;
    };
    let clipRun: ClipRun | null = null;
    P.startClips = () => {
        run?.destroy();
        run = null;
        clipRun?.destroy();
        clipRun = new ClipRun(env, ['idle', 'point', 'look_left_right', 'happy_wiggle', 'blink'], { pos: [0.95, 0.62, 1.05], target: [0, 0.0, -0.1], fov: 42 });
        return { seconds: clipRun.seconds, frames: Math.round(clipRun.seconds * FPS) + 1, fps: FPS };
    };
    P.stepClips = async () => { await clipRun!.step(); return clipRun!.frame; };
    P.finishClips = () => { clipRun?.destroy(); clipRun = null; return true; };
    P.checkNames = () => checkNames(env);
    P.checkAnimBinder = () => checkAnimBinder(env);
    P.checkCull = async () => checkCull(env);
    P.checkCullEnd = () => checkCullEnd(env);
    P.frame = () => frameEnd(app);
    P.ready = true;
}

start().catch((err) => {
    P.errors.push('start failed: ' + String((err && err.message) || err));
    P.failed = true;
});
