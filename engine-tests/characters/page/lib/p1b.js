// P1.4 (the GPU draws what the bones say) and P1.5 (the cost of 20 characters).
import * as pc from 'playcanvas';
import * as M from './m.js';

const POSES = {
    skywright: [['idle', 0], ['walk', 20], ['run', 10], ['climb_up', 20], ['push', 40], ['mantle', 50]],
    rafi: [['idle', 0], ['walk', 20], ['run', 10], ['chalk_write', 60], ['cheer', 100], ['greet_01', 50]]
};

let gpuScene = null;

/**
 * Sets up one pose for the silhouette test: the engine's skinned mesh drawn in pure red, a copy skinned on
 * the CPU from the same bone matrices drawn in pure green, both added together with no depth test, on black.
 * Where they agree the picture is yellow; red or green alone is where they disagree.
 */
export async function p1_gpu_pose(ctx, { id, index }) {
    const { app, stage } = ctx;
    if (gpuScene && gpuScene.id !== id) { gpuScene.ch.root.destroy(); gpuScene.cpuEntity.destroy(); gpuScene = null; }
    if (!gpuScene) {
        const ch = ctx.make(id, id + '-gpu');
        ch.root.setPosition(0, 0, 0);
        ch.root.setEulerAngles(0, -90, 0);   // the built people face +X: turn them to face the camera on +Z
        const red = additive(1, 0, 0), green = additive(0, 1, 0);
        ch.setMaterial(red);
        const mesh = new pc.Mesh(app.graphicsDevice);
        const pos = new Float32Array(ch.sd.count * 3);
        mesh.setPositions(pos);
        mesh.setIndices(Uint32Array.from(ch.sd.index));
        mesh.update(pc.PRIMITIVE_TRIANGLES);
        const mi = new pc.MeshInstance(mesh, green);
        const cpuEntity = new pc.Entity('cpu-skin');
        cpuEntity.addComponent('render', { meshInstances: [mi], castShadows: false });
        app.root.addChild(cpuEntity);
        gpuScene = { id, ch, mesh, cpuEntity, red, green };
    }
    const { ch, mesh, cpuEntity } = gpuScene;
    const [clip, frame] = POSES[id][index];
    ch.pose([{ clip, time: frame / 30 }]);
    const p = ch.skin();
    mesh.setPositions(p);
    mesh.update(pc.PRIMITIVE_TRIANGLES);
    // a fixed box round the CPU copy: the engine's own box would be computed once from the first positions
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[i + k]); max[k] = Math.max(max[k], p[i + k]); }
    const aabb = new pc.BoundingBox();
    aabb.setMinMax(new pc.Vec3(...min), new pc.Vec3(...max));
    cpuEntity.render.meshInstances[0].setCustomAabb(aabb);
    // frame the pose: the camera looks at its middle from the front, the figure about 80% of the height
    const mid = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const h = Math.max(max[1] - min[1], (max[0] - min[0]) * 1080 / 1920);
    const fov = 30;
    const d = (h / 0.8) / 2 / Math.tan(fov * Math.PI / 360);
    stage.camera.camera.clearColor = new pc.Color(0, 0, 0);
    stage.camera.camera.toneMapping = pc.TONEMAP_LINEAR;
    // the silhouettes are flat colours added together: no environment light (with the stage's environment set, the
    // unlit additive materials drew nothing at all)
    if (app.scene.envAtlas && !savedEnv) { savedEnv = app.scene.envAtlas; app.scene.envAtlas = null; }
    stage.view([mid[0] + d * 0.35, mid[1] + d * 0.12, mid[2] + d * 0.93], mid, fov);
    stage.label('', '');
    hideAllBut([ch.root, cpuEntity, stage.camera, stage.sun], app);
    return { clip, frame, height: M.round(max[1] - min[1], 4) };
}

export async function p1_gpu_done(ctx) {
    if (gpuScene) { gpuScene.ch.root.destroy(); gpuScene.cpuEntity.destroy(); gpuScene = null; }
    const { stage } = ctx;
    stage.camera.camera.clearColor = new pc.Color(0.64, 0.74, 0.84);
    stage.camera.camera.toneMapping = pc.TONEMAP_NEUTRAL;
    if (savedEnv) { ctx.app.scene.envAtlas = savedEnv; savedEnv = null; }
    showAll(ctx.app);
    return { done: true };
}

/** Reads a screenshot (PNG as base64) and measures how far the red and green silhouettes agree. */
export async function p1_iou(ctx, { png }) {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const oc = new OffscreenCanvas(bmp.width, bmp.height);
    const g = oc.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let both = 0, gpuOnly = 0, cpuOnly = 0;
    for (let i = 0; i < d.length; i += 4) {
        const r = d[i] > 127, gg = d[i + 1] > 127;
        if (r && gg) both++; else if (r) gpuOnly++; else if (gg) cpuOnly++;
    }
    const union = both + gpuOnly + cpuOnly;
    return { width: bmp.width, height: bmp.height, both, gpuOnly, cpuOnly, iou: union ? both / union : 0 };
}

function timerRes() {
    let best = Infinity, last = performance.now();
    for (let i = 0; i < 20000; i++) { const t = performance.now(); if (t > last) { best = Math.min(best, t - last); last = t; } }
    return M.round(best, 4);
}

function additive(r, g, b) {
    const m = new pc.StandardMaterial();
    m.useLighting = false;
    m.useSkybox = false;
    m.diffuse = new pc.Color(0, 0, 0);
    m.emissive = new pc.Color(r, g, b);
    m.blendType = pc.BLEND_ADDITIVE;
    m.depthTest = false;
    m.depthWrite = false;
    m.cull = pc.CULLFACE_NONE;
    m.update();
    return m;
}

let savedEnv = null;
const hidden = [];
function hideAllBut(keep, app) {
    for (const e of app.root.children) {
        if (keep.includes(e) || !e.enabled) continue;
        e.enabled = false;
        hidden.push(e);
    }
}
function showAll() { while (hidden.length) { const e = hidden.pop(); if (!e._destroyed) e.enabled = true; } }

/**
 * P1.5: 20 characters, 10 of each, each on its own clip and moment, drawn at the window's size with their
 * own textures and the sun's shadow, for `seconds`. The proof's own time comes from the frames, so this is
 * the one part that runs on the engine's real frames.
 */
export async function p1_cost(ctx, { seconds = 10, lean = true } = {}) {
    const { app, stage, device } = ctx;
    stage.clear();
    stage.label('', '');
    const ground = (await import('./shapes.js')).Ground;
    stage.ground(new ground(), 30);
    const chars = [];
    const skyClips = ['idle', 'walk', 'run', 'push', 'jump', 'turn', 'fall', 'mantle', 'climb_up', 'climb_down'];
    const rafiClips = ['idle', 'walk', 'run', 'cheer', 'clap', 'greet_01', 'look_around', 'chalk_write', 'victory_celebration', 'standing_relax'];
    for (let i = 0; i < 10; i++) {
        for (const [id, list, row] of [['skywright', skyClips, 0], ['rafi', rafiClips, 1]]) {
            const ch = ctx.make(id, `${id}-cost-${i}`);
            if (lean) ch.lean();
            ch.root.setPosition(-6.75 + i * 1.5, 0, row ? 1.2 : -1.2);
            ch.root.setEulerAngles(0, -90 + (i % 3) * 25, 0);
            chars.push({ ch, clip: list[i], phase: i * 0.37 });
        }
    }
    stage.view([0, 3.2, 11.5], [0, 0.7, 0], 50);
    // time the engine's own skin palette work (bones to the GPU) by wrapping its call
    const SI = pc.SkinInstance.prototype;
    const original = SI.updateMatrixPalette;
    let paletteMs = 0;
    SI.updateMatrixPalette = function (...a) { const t = performance.now(); const r = original.apply(this, a); paletteMs += performance.now() - t; return r; };
    if (device.gpuProfiler) device.gpuProfiler.enabled = true;
    const anim = [], palette = [], intervals = [], gpu = [], cpu = [];
    let t0 = null, last = null, animMs = 0;
    const onUpdate = () => {
        const now = performance.now();
        if (t0 === null) t0 = now;
        const s = performance.now();
        const time = (now - t0) / 1000;
        for (const c of chars) {
            const d = c.ch.tracks.get(c.clip).duration;
            c.ch.pose([{ clip: c.clip, time: (time + c.phase) % d }]);
        }
        animMs = performance.now() - s;
    };
    app.on('update', onUpdate);
    // warm-up: shaders and textures ready
    for (let i = 0; i < 90; i++) await new Promise((r) => app.once('frameend', r));
    await new Promise((resolve) => {
        const end = performance.now() + seconds * 1000;
        const tick = (ts) => {
            if (last !== null) intervals.push(ts - last);
            last = ts;
            anim.push(animMs);
            palette.push(paletteMs);
            paletteMs = 0;
            const f = app.stats.frame;
            cpu.push(f.updateTime + f.renderTime);
            const g = device.gpuProfiler ? device.gpuProfiler.frameTime : undefined;
            if (g !== undefined && g > 0) gpu.push(g);
            if (performance.now() < end) requestAnimationFrame(tick); else resolve();
        };
        requestAnimationFrame(tick);
    });
    app.off('update', onUpdate);
    SI.updateMatrixPalette = original;
    if (device.gpuProfiler) device.gpuProfiler.enabled = false;
    for (const c of chars) c.ch.root.destroy();
    stage.clear();
    const both = anim.map((a, i) => a + palette[i]);
    const r = (x) => M.round(x, 3);
    return {
        characters: chars.length, frames: intervals.length, seconds, lean, leanCounts: chars[0].ch.leanCounts || null, timerResolutionMs: timerRes(),
        animMsP95: r(M.pct(anim, 0.95)), paletteMsP95: r(M.pct(palette, 0.95)), animAndPaletteMsP95: r(M.pct(both, 0.95)), animAndPaletteMsMax: r(Math.max(...both)),
        frameMsP50: r(M.pct(intervals, 0.5)), frameMsP95: r(M.pct(intervals, 0.95)), frameMsP99: r(M.pct(intervals, 0.99)), frameMsMax: r(Math.max(...intervals)),
        over17: intervals.filter((x) => x > 17).length, cpuMsP95: r(M.pct(cpu, 0.95)), gpuMsP50: r(M.pct(gpu, 0.5)), gpuMsP95: r(M.pct(gpu, 0.95)), gpuSamples: gpu.length,
        vramMB: r(device._vram.tex / 1048576), pass: M.pct(both, 0.95) <= 2.0 && M.pct(intervals, 0.95) <= 17
    };
}
