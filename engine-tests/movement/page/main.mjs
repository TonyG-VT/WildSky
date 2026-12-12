// The movement proof's page: PlayCanvas 2.24 on WebGPU draws the course and the ferry, reads the keys, the mouse
// and touch, and runs the engine-free controller and camera on a fixed 1/60 s step from the game clock.
// Page switches: ?mode=live (play it by hand; the default) or ?mode=manual (a runner steps it: films and checks),
// ?ferry=sail|gentle|lurch|still|dock for live play.
import * as pc from '/node_modules/playcanvas/build/playcanvas.mjs';
import { readGlb } from '../src/ammo-world.mjs';
import { Ctx, SCENARIOS, runScenario } from '../src/scenarios.mjs';
import { FILMS } from '../src/films.mjs';
import { FERRY } from '../src/course.mjs';
import { STEP } from '../src/sim.mjs';
import { visibleShare, CAM_MASK } from '../src/camera.mjs';
import { G } from '../src/ammo-world.mjs';
import { toWorld, toLocal, dirOf, headingOfQ, qYaw, lerp, sub, norm, cross, dot } from '../src/math.mjs';

const params = new URLSearchParams(location.search);
const MODE = params.get('mode') ?? 'live';
const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.message ?? e.reason)));
const hook = (window.__move = { ready: false, errors, info: {} });
const capEl = document.getElementById('cap');
const fail = (text) => { const m = document.getElementById('msg'); m.textContent = text; m.style.display = 'flex'; hook.failed = text; };

// ---------------------------------------------------------------------------------------------- boot
const canvas = document.getElementById('c');
if (!navigator.gpu) { fail('This page needs WebGPU: open it in current Chrome or Safari.'); throw new Error('no webgpu'); }
const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: true, alpha: false, powerPreference: 'high-performance' });
hook.info = { deviceType: device.deviceType, isWebGPU: !!device.isWebGPU, engine: pc.version, revision: pc.revision };
if (!device.isWebGPU) { fail('WebGPU did not start (the engine fell back): this proof only counts WebGPU runs.'); throw new Error('not webgpu'); }
device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
const opts = new pc.AppOptions();
opts.graphicsDevice = device;
opts.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
opts.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
const app = new pc.AppBase(canvas);
app.init(opts);
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
window.addEventListener('resize', () => app.resizeCanvas());

// physics: PlayCanvas's own ammo build, from this page's own files
const Ammo = await window.Ammo({ locateFile: (f) => `/engine-tests/movement/vendor/ammo/${f}` });
const bytes = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const glbs = {
    trellisGlb: readGlb(await bytes('/engine-tests/movement/library/aw-trellis/trellis.glb')),
    barrelGlb: readGlb(await bytes('/engine-tests/movement/library/aw-barrel/barrel.glb')),
};
const loadContainer = (url) => new Promise((resolve, reject) => {
    const asset = new pc.Asset(url, 'container', { url });
    app.assets.add(asset);
    asset.once('load', () => resolve(asset));
    asset.once('error', (e) => reject(new Error(`${url}: ${e}`)));
    app.assets.load(asset);
});
const [trellisAsset, barrelAsset] = await Promise.all([loadContainer('/engine-tests/movement/library/aw-trellis/trellis.glb'), loadContainer('/engine-tests/movement/library/aw-barrel/barrel.glb')]);

// ---------------------------------------------------------------------------------------------- look
const gridTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
    g.fillStyle = 'rgba(0,0,0,0.10)';
    for (let i = 1; i < 4; i++) { g.fillRect(i * 128 - 1, 0, 2, 512); g.fillRect(0, i * 128 - 1, 512, 2); }
    g.fillStyle = 'rgba(0,0,0,0.30)';
    g.fillRect(0, 0, 4, 512); g.fillRect(0, 0, 512, 4);
    const t = new pc.Texture(device, { width: 512, height: 512, format: pc.PIXELFORMAT_RGBA8, mipmaps: true, addressU: pc.ADDRESS_REPEAT, addressV: pc.ADDRESS_REPEAT, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR, anisotropy: 8 });
    t.setSource(c);
    return t;
})();
const mats = new Map();
const material = (rgb, { grid = true, opacity = 1 } = {}) => {
    const k = `${rgb.join(',')}|${grid}|${opacity}`;
    let m = mats.get(k);
    if (m) return m;
    m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(rgb[0], rgb[1], rgb[2]);
    if (grid) m.diffuseMap = gridTex;
    m.gloss = 0.25;
    m.useMetalness = false;
    m.specular = new pc.Color(0.06, 0.06, 0.06);
    if (opacity < 1) { m.opacity = opacity; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; }
    m.update();
    mats.set(k, m);
    return m;
};

/** A mesh from faces (each a list of points), its UVs in metres on the face's own plane (a 1 m grid). */
function meshFromFaces(faces) {
    const pos = [], nor = [], uv = [], idx = [];
    for (const f of faces) {
        const n = norm(cross(sub(f[1], f[0]), sub(f[2], f[0])));
        const a = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : (Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2);
        const [u, v] = a === 0 ? [2, 1] : a === 1 ? [0, 2] : [0, 1];
        const base = pos.length / 3;
        for (const p of f) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); uv.push(p[u], p[v]); }
        for (let i = 1; i < f.length - 1; i++) idx.push(base, base + i, base + i + 1);
    }
    const mesh = new pc.Mesh(device);
    mesh.setPositions(pos); mesh.setNormals(nor); mesh.setUvs(0, uv); mesh.setIndices(idx); mesh.update();
    return mesh;
}
function boxFaces(h) {
    const [x, y, z] = h;
    const P = (a, b, c) => [a * x, b * y, c * z];
    return [
        [P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)], [P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), P(-1, -1, -1)],
        [P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1)], [P(-1, -1, 1), P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1)],
        [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)],
    ];
}
/** The faces of the convex hull of a handful of points (brute force: fine for grey boxes). */
function hullFaces(pts) {
    const faces = [], seen = new Set();
    const n = pts.length;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
        const nn = cross(sub(pts[j], pts[i]), sub(pts[k], pts[i]));
        const l = Math.hypot(nn[0], nn[1], nn[2]);
        if (l < 1e-9) continue;
        let nrm = [nn[0] / l, nn[1] / l, nn[2] / l];
        const d = dot(nrm, pts[i]);
        let pos = 0, neg = 0;
        for (const p of pts) { const s = dot(nrm, p) - d; if (s > 1e-6) pos++; else if (s < -1e-6) neg++; }
        if (pos && neg) continue;
        if (pos) nrm = nrm.map((v) => -v);
        const key = nrm.map((v) => v.toFixed(4)).join(',') + '|' + (dot(nrm, pts[i])).toFixed(4);
        if (seen.has(key)) continue;
        seen.add(key);
        const on = pts.filter((p) => Math.abs(dot(nrm, p) - dot(nrm, pts[i])) < 1e-6);
        const c = on.reduce((a, p) => [a[0] + p[0] / on.length, a[1] + p[1] / on.length, a[2] + p[2] / on.length], [0, 0, 0]);
        const ax = norm(sub(on[0], c)), ay = cross(nrm, ax);
        on.sort((p, q) => Math.atan2(dot(sub(p, c), ay), dot(sub(p, c), ax)) - Math.atan2(dot(sub(q, c), ay), dot(sub(q, c), ax)));
        faces.push(on);
    }
    return faces;
}
const entityWithMesh = (name, mesh, mat, parent) => {
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, mat)], castShadows: true, receiveShadows: true });
    parent.addChild(e);
    return e;
};

// ---------------------------------------------------------------------------------------------- the scene
let ctx = null, world = null, ferryRoot = null, child = null, barrelEnt = null, gateEnt = null, cabinWalls = [], islands = null;
const camera = new pc.Entity('camera');
camera.addComponent('camera', { fov: 57, nearClip: 0.05, farClip: 1800, clearColor: new pc.Color(0.62, 0.77, 0.91) });
camera.camera.toneMapping = pc.TONEMAP_ACES;
camera.camera.gammaCorrection = pc.GAMMA_SRGB;
app.root.addChild(camera);
const sun = new pc.Entity('sun');
sun.addComponent('light', { type: 'directional', color: new pc.Color(1, 0.97, 0.92), intensity: 1.6, castShadows: true, shadowResolution: 2048, shadowDistance: 40, numCascades: 2, shadowBias: 0.2, normalOffsetBias: 0.05 });
sun.setEulerAngles(48, 35, 0);
app.root.addChild(sun);
app.scene.ambientLight = new pc.Color(0.42, 0.46, 0.52);

function build(simOpts) {
    if (world) world.destroy();
    world = new pc.Entity('world');
    app.root.addChild(world);
    ctx = new Ctx(Ammo, glbs, simOpts);
    ctx.sim.dockAt = simOpts.dockAt;
    const C = ctx.sim.course;
    ferryRoot = new pc.Entity('ferry');
    world.addChild(ferryRoot);
    cabinWalls = [];
    for (const p of C.parts) {
        if (p.hidden) continue;
        const parent = p.frame === 'ferry' ? ferryRoot : world;
        let e;
        const col = p.colour ?? [0.6, 0.6, 0.6];
        if (p.kind === 'box') e = entityWithMesh(p.name, meshFromFaces(boxFaces(p.half)), material(col), parent);
        else if (p.kind === 'hull') e = entityWithMesh(p.name, meshFromFaces(hullFaces(p.points)), material(col), parent);
        else if (p.kind === 'cyl') { e = entityWithMesh(p.name, pc.Mesh.fromGeometry(device, new pc.CylinderGeometry({ radius: p.r, height: p.h, capSegments: 24 })), material(col, { grid: false }), parent); }
        else if (p.kind === 'plane') {
            const [sx, sz] = p.drawSize, [cx, , cz] = p.drawAt;
            e = entityWithMesh(p.name, meshFromFaces([[[cx - sx / 2, 0, cz + sz / 2], [cx + sx / 2, 0, cz + sz / 2], [cx + sx / 2, 0, cz - sz / 2], [cx - sx / 2, 0, cz - sz / 2]]]), material(col), parent);
            e.render.castShadows = false;
            continue;
        }
        if (p.kind !== 'hull') { e.setLocalPosition(p.pos[0], p.pos[1], p.pos[2]); if (p.rot) e.setLocalRotation(p.rot[0], p.rot[1], p.rot[2], p.rot[3]); }
        if (p.name === 'gate') gateEnt = e;
        if (p.tag === 'cabin') cabinWalls.push({ e, p });
    }
    // the demo's own pieces, as built: their .collision nodes hidden
    const place = (asset, pose, parent) => {
        const e = asset.resource.instantiateRenderEntity();
        const hide = (n) => { for (const c of n.children) { if (c.name.endsWith('.collision')) c.enabled = false; hide(c); } };
        hide(e);
        e.setLocalPosition(pose.pos[0], pose.pos[1], pose.pos[2]);
        e.setLocalRotation(pose.rot[0], pose.rot[1], pose.rot[2], pose.rot[3]);
        parent.addChild(e);
        return e;
    };
    place(trellisAsset, C.trellis.pose, world);
    barrelEnt = place(barrelAsset, { pos: C.barrel.pos, rot: [0, 0, 0, 1] }, world);
    // the cloud sea far under the ferry, and far islands to see the sailing by
    const sea = entityWithMesh('cloud-sea', meshFromFaces([[[-600, 0, 900], [600, 0, 900], [600, 0, -400], [-600, 0, -400]]]), material([0.93, 0.95, 0.98]), world);
    sea.setLocalPosition(0, 18, 220); sea.render.castShadows = false;
    islands = new pc.Entity('islands');
    world.addChild(islands);
    for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2, r = 160 + (i % 3) * 60;
        const isl = entityWithMesh(`island-${i}`, meshFromFaces(boxFaces([10 + (i % 4) * 4, 6 + (i % 3) * 3, 9 + (i % 5) * 3])), material([0.45, 0.55, 0.42]), islands);
        isl.setLocalPosition(Math.cos(a) * r, 30 + (i % 4) * 8, 220 + Math.sin(a) * r);
        isl.render.castShadows = false;
    }
    // the child: a capsule the Skywright's size, with a mark showing which way it faces
    child = new pc.Entity('child');
    const body = entityWithMesh('body', pc.Mesh.fromGeometry(device, new pc.CapsuleGeometry({ radius: ctx.ch.o.radius, height: ctx.ch.o.height, sides: 32, capSegments: 12 })), material([0.93, 0.55, 0.28], { grid: false }), child);
    body.setLocalPosition(0, ctx.ch.o.height / 2, 0);
    const nose = entityWithMesh('facing', meshFromFaces(boxFaces([0.09, 0.07, 0.12])), material([0.2, 0.32, 0.55], { grid: false }), child);
    nose.setLocalPosition(0, 1.02, 0.25);
    world.addChild(child);
    hook.frame = 0;
    draw(ctx.sim.t);
}

/** Puts everything where the sim says, drawn at game time tDraw. */
function draw(tDraw) {
    const sim = ctx.sim;
    const F = sim.ferry;
    const fp = F.poseAt(tDraw);
    ferryRoot.setPosition(fp.pos[0], fp.pos[1], fp.pos[2]);
    ferryRoot.setRotation(fp.rot[0], fp.rot[1], fp.rot[2], fp.rot[3]);
    const dp = sim.drawnPose(tDraw);
    child.setPosition(dp.pos[0], dp.pos[1], dp.pos[2]);
    child.setEulerAngles(0, dp.yaw, 0);
    const b = sim.course.barrel;
    barrelEnt.setPosition(b.pos[0], b.pos[1], b.pos[2]);
    if (gateEnt) gateEnt.enabled = !ctx.gateOpen;
    // the far islands are the ferry's scenery: shown only out there, never over the course
    if (islands) islands.enabled = dp.pos[2] > 120;
    const p = ctx.camPose;
    if (p) {
        camera.setPosition(p.pos[0], p.pos[1], p.pos[2]);
        camera.lookAt(p.look[0], p.look[1], p.look[2]);
        camera.camera.fov = p.fov;
    }
    if (capEl.textContent !== (ctx.caption ?? '')) capEl.textContent = ctx.caption ?? '';
}

// ---------------------------------------------------------------------------------------------- live play
const keysDown = new Set();
const KEYS = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS[e.code] || e.code === 'Space' || e.code === 'KeyE' || e.code.startsWith('Shift')) e.preventDefault();
    keysDown.add(e.code);
    if (e.code === 'Space' && !e.repeat && ctx) ctx.pl.jump();
    if (e.code === 'KeyE' && !e.repeat && ctx) ctx.pl.action();
});
window.addEventListener('keyup', (e) => keysDown.delete(e.code));
window.addEventListener('blur', () => keysDown.clear());
let drag = { yaw: 0, pitch: 0 };
let press = null;
canvas.addEventListener('pointerdown', (e) => { press = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false, type: e.pointerType }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
    if (!press) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 12) press.moved = true;
    if (press.moved) { drag.yaw -= (e.clientX - press.lastX) * 0.25; drag.pitch += (e.clientY - press.lastY) * 0.15; }
    press.lastX = e.clientX; press.lastY = e.clientY;
});
canvas.addEventListener('pointerup', (e) => {
    if (press && !press.moved) clickAt(e.clientX, e.clientY, press.type);
    hook.lastPress = press ? { moved: press.moved, type: press.type } : null;
    press = null;
});
/** A click or tap on the picture: what's under it in the physics world. */
function clickAt(x, y, type) {
    if (!ctx) return;
    const cam = camera.camera;
    const from = cam.screenToWorld(x, y, cam.nearClip);
    const to = cam.screenToWorld(x, y, 200);
    const w = ctx.sim.w;
    const hit = w.ray([from.x, from.y, from.z], [to.x, to.y, to.z], CAM_MASK | G.BARREL | G.THIN);
    hook.clicks = (hook.clicks ?? 0) + 1;
    hook.lastClick = { n: hook.clicks, x, y, type, hit: hit.hit ? { tag: w.tagOf(hit.id), point: hit.point } : null };
    if (!hit.hit) return;
    const tag = w.tagOf(hit.id);
    const kind = tag === 'barrel' ? 'barrel' : tag === 'trellis' || tag === 'trellis-rail' ? 'trellis' : 'ground';
    ctx.pendingClick = { kind, point: hit.point, frame: ctx.sim.course.frameOf(hit.id) };
}
function liveControls() {
    let x = 0, z = 0;
    for (const k of keysDown) if (KEYS[k]) { x += KEYS[k][0]; z += KEYS[k][1]; }
    const c = {};
    const yaw = ctx.camPose?.yaw ?? 0;
    if (x || z) {
        const f = dirOf(yaw), r = dirOf(yaw - 90);
        c.keys = [f[0] * z + r[0] * x, 0, f[2] * z + r[2] * x];
    } else if (ctx.pl.keys) c.keys = null;
    c.run = keysDown.has('ShiftLeft') || keysDown.has('ShiftRight');
    if (ctx.pendingClick) { c.click = ctx.pendingClick; ctx.pendingClick = null; }
    if (drag.yaw || drag.pitch) { c.drag = { dragYaw: drag.yaw, dragPitch: drag.pitch }; drag = { yaw: 0, pitch: 0 }; }
    return c;
}

// ---------------------------------------------------------------------------------------------- the clock
let acc = 0;
const cost = [];
app.on('update', (dtReal) => {
    if (!ctx || MODE !== 'live') return;
    const dt = Math.min(dtReal, 0.1) * (hook.speed ?? 1);
    acc += dt;
    let n = 0;
    const t0 = performance.now();
    while (acc >= STEP && n < 6) {
        const c = hook.autoplay ? hook.autoplay(ctx) : liveControls();
        ctx.step(c);
        acc -= STEP; n++;
    }
    // drawn between the last two physics steps, at the frame's own time
    draw(ctx.sim.t - STEP + Math.min(acc, STEP));
    // the controller's own cost this frame, and the engine's work on the frame before (its update and render, CPU)
    const fs0 = app.stats.frame;
    // clock: the frame time from the browser's own frame clock (PlayCanvas's dt comes from the frame's timestamp)
    cost.push({ ms: performance.now() - t0, steps: n, at: performance.now(), engine: (fs0.updateTime ?? 0) + (fs0.renderTime ?? 0), clock: dtReal * 1000 });
    if (cost.length > 5000) cost.shift();
});

// ---------------------------------------------------------------------------------------------- hooks
Object.assign(hook, {
    /** Runs a measuring scenario to the end inside the page, as fast as it goes. */
    run(name) {
        const t0 = performance.now();
        const r = runScenario(Ammo, glbs, name);
        r.ms = performance.now() - t0;
        return r;
    },
    /** Sets up a film: the scene drawn from the film's own sim. */
    film(name) {
        const F = FILMS[name];
        build(F.sim);
        hook.gen = F.run(ctx);
        hook.done = false;
        ctx.camLog.length = 0;
        hook.filmLog = [];
        return true;
    },
    /** One film frame: one physics step, then drawn. Returns false at the end. */
    filmStep() {
        const r = hook.gen.next();
        if (r.done) { hook.done = true; return false; }
        draw(ctx.sim.t);
        const p = ctx.camPose;
        // the actual camera's roll, read from the engine's own transform
        const right = camera.right;
        hook.filmLog.push({ t: +ctx.sim.t.toFixed(5), pos: ctx.ch.pos.map((v) => +v.toFixed(5)), mode: ctx.ch.mode, depth: +ctx.ch.depth.toFixed(5), cam: p.pos.map((v) => +v.toFixed(5)), look: p.look.map((v) => +v.toFixed(5)), roll: +Math.asin(Math.max(-1, Math.min(1, right.y))).toFixed(6), vis: +visibleShare(ctx.sim.w, p, ctx.drawn.pos).toFixed(4), caption: ctx.caption ?? '' });
        return true;
    },
    /** Live play from a fresh scene (by hand, or by the runner's mouse and touch). */
    live(simOpts = { ferry: params.get('ferry') ?? 'gentle' }, spot = 'ob-start') {
        build(simOpts);
        ctx.place(spot);
        acc = 0;
        cost.length = 0;
        return true;
    },
    /** Steps the scene with no input and draws it, for still pictures when the live clock isn't running. */
    show(frames = 60) {
        if (!ctx) return false;
        for (let i = 0; i < frames; i++) ctx.step({ keys: null });
        draw(ctx.sim.t);
        return true;
    },
    state() {
        if (!ctx) return null;
        const ch = ctx.ch;
        return { t: ctx.sim.t, pos: ch.pos, mode: ch.mode, frame: ch.frame.id, task: ch.task?.kind ?? null, route: ctx.pl.route ? ctx.pl.route.state : null, events: ctx.pl.events.slice(-5), cam: ctx.camPose, yaw: ch.yaw };
    },
    cost() { return cost.slice(); },
    /** A spot of open ground 2 to 8 m from the child that the camera sees unhidden and the child can reach, with
     * where it is on the canvas (for the mouse and touch checks). */
    pickGround(seed) {
        let a = seed >>> 0;
        const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const ch = ctx.ch, w = ctx.sim.w, cam = camera.camera;
        const W = canvas.clientWidth, H = canvas.clientHeight;
        for (let tries = 0; tries < 400; tries++) {
            const ang = rnd() * Math.PI * 2, r = 2 + rnd() * 6;
            const p = [ch.pos[0] + Math.cos(ang) * r, 0, ch.pos[2] + Math.sin(ang) * r];
            const v = cam.worldToScreen(new pc.Vec3(p[0], p[1], p[2]));
            const toP = [p[0] - camera.getPosition().x, p[1] - camera.getPosition().y, p[2] - camera.getPosition().z];
            const fwd = camera.forward;
            if (toP[0] * fwd.x + toP[1] * fwd.y + toP[2] * fwd.z <= 0.5) continue;
            if (v.x < 120 || v.x > W - 120 || v.y < 160 || v.y > H - 80) continue;
            const from = cam.screenToWorld(v.x, v.y, cam.nearClip), to = cam.screenToWorld(v.x, v.y, 200);
            const hit = w.ray([from.x, from.y, from.z], [to.x, to.y, to.z], CAM_MASK | G.BARREL | G.THIN);
            if (!hit.hit || w.tagOf(hit.id) !== 'ground' || Math.hypot(hit.point[0] - p[0], hit.point[2] - p[2]) > 0.05) continue;
            const res = ctx.pl.nav('world').findPath({ x: ch.pos[0], y: ch.pos[1], z: ch.pos[2] }, { x: p[0], y: 0, z: p[2] });
            if (!res || !res.reachedGoal) continue;
            return { x: v.x, y: v.y, point: p };
        }
        return null;
    },
    /** Where a world point is on the canvas, in CSS pixels (for the mouse and touch checks). */
    screenOf(p) { const v = camera.camera.worldToScreen(new pc.Vec3(p[0], p[1], p[2])); return { x: v.x, y: v.y, z: v.z }; },
    paused: false,
});
if (MODE === 'live') hook.live();
hook.ready = true;
app.start();
