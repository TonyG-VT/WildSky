// Engine proof 1, characters: the page. It boots PlayCanvas on WebGPU only, loads the built characters
// and props, and offers each part of the proof to the runner (run.mjs) as a call on window.__proof.
// Every number comes from the engine's own nodes after its own evaluator and the proof's runtime IK;
// skin points come from the engine's bone matrices with the file's own weights.
import * as pc from 'playcanvas';
import { readGlb, Reference } from './lib/gltf.js';
import { Character, loadContainer } from './lib/rig.js';
import * as M from './lib/m.js';
import { Stage } from './lib/stage.js';
import * as parts from './lib/parts.js';

const P = (window.__proof = { errors: [], warnings: [], ready: false });
addEventListener('error', (e) => P.errors.push('page error: ' + String(e.message)));
addEventListener('unhandledrejection', (e) => P.errors.push('unhandled: ' + String(e.reason && e.reason.message || e.reason)));
const keepError = console.error.bind(console);
console.error = (...a) => { P.errors.push('console.error: ' + a.map(String).join(' ').slice(0, 500)); keepError(...a); };
const keepWarn = console.warn.bind(console);
console.warn = (...a) => { P.warnings.push(a.map(String).join(' ').slice(0, 300)); keepWarn(...a); };

const FILES = {
    skywright: '/models/aw-skywright/skywright.glb',
    rafi: '/models/aw-rafi/rafi.glb',
    trellis: '/models/aw-trellis/trellis.glb',
    barrel: '/models/aw-barrel/barrel.glb'
};

async function boot() {
    const canvas = document.getElementById('c');
    const asked = [pc.DEVICETYPE_WEBGPU];
    const device = await pc.createGraphicsDevice(canvas, { deviceTypes: asked, antialias: false, alpha: false, powerPreference: 'high-performance' });
    P.device = { isWebGPU: device.isWebGPU === true, deviceType: device.deviceType, listAfterCall: asked.join(',') };
    if (!device.isWebGPU || device.deviceType !== pc.DEVICETYPE_WEBGPU) throw new Error(`the engine drew on ${device.deviceType}, not WebGPU`);
    const info = device.gpuAdapter && device.gpuAdapter.info;
    P.device.renderer = info ? [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') : 'unknown';
    P.device.engine = `${pc.version} (${pc.revision})`;
    P.device.crossOriginIsolated = window.crossOriginIsolated === true;
    device.maxPixelRatio = 1;
    const options = new pc.AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
    options.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
    const app = new pc.AppBase(canvas);
    app.init(options);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', () => app.resizeCanvas());
    app.start();
    return { app, device };
}

async function start() {
    const { app, device } = await boot();
    const glbs = {};
    const containers = {};
    await Promise.all(Object.entries(FILES).map(async ([id, url]) => {
        const [glb, container] = await Promise.all([readGlb(url), loadContainer(app, url, id + '.glb')]);
        glbs[id] = glb; containers[id] = container;
    }));
    const refs = { skywright: new Reference(glbs.skywright), rafi: new Reference(glbs.rafi) };
    const stage = new Stage(app, device, containers, glbs);
    const make = (id, label) => new Character(app, containers[id], glbs[id], label || id);
    // comparison files loaded only when a part asks for them (the feet-fixed test builds)
    const EXTRA = { sky_full: '/compare/feetfix/sky_full.glb', rafi_full: '/compare/feetfix/rafi_full.glb' };
    const ensure = async (id) => {
        if (containers[id]) return;
        if (!EXTRA[id]) throw new Error(`no model ${id}`);
        const [glb, container] = await Promise.all([readGlb(EXTRA[id]), loadContainer(app, EXTRA[id], id + '.glb')]);
        glbs[id] = glb; containers[id] = container; refs[id] = new Reference(glb);
    };
    const ctx = { pc, app, device, glbs, containers, refs, stage, make, ensure, M };
    P.ctx = ctx;
    P.run = async (part, args = {}) => {
        const fn = parts[part];
        if (!fn) throw new Error(`no part ${part}`);
        const t0 = performance.now();
        const out = await fn(ctx, args);
        return { ...out, ms: Math.round(performance.now() - t0) };
    };
    P.frame = () => new Promise((r) => app.once('frameend', () => r()));
    P.ready = true;
}

start().catch((err) => {
    P.errors.push('start failed: ' + (err && err.message || err) + (err && err.errors ? ' [' + err.errors.map((e) => e && e.message || e).join('; ') + ']' : ''));
    P.failed = true;
});
