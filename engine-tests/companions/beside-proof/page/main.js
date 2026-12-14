// One beside: the staged proof page. It boots PlayCanvas 2.24 on WebGPU (no fallback), lights a plain matte
// ground the way the Gearlings' engine test page does (the shared day sky, its sun, the game's tone curve),
// reads the crew roster (/content/game/crew-roster.json) through the game's rule (src/companions/one-beside.mjs)
// and stages exactly what the rule answers: the one friend it puts beside the boy, and the second friend it
// keeps inside the named job, at a stand-in post. No friend is named here; who stands where comes from the
// roster through the rule. It answers film.mjs through window.__bp.run(part, args).
//
// This is a staged proof, not the game's own scene and not a walker: nobody travels. The boy is the game's own
// boy file, loaded as src/game/morning/workshop.ts loads him (in-place idle, the plain head cover, the sole
// contact's plain path, the hip filter). Each Gearling runs on the game's own runtime
// (src/actors/gearlings/gearling.js) playing its idle at speed 1, as the game's motion picks for a still one.
//
// Time: everything moves on the game clock. A step advances it exactly 1/30 s and draws once; the engine's own
// tick runs with timeScale 0, and nothing here reads the wall clock or calls Math.random.
import * as pc from 'playcanvas';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { GameClock } from '/clock/index.ts';
import { Gearling, loadContainer } from '/src/actors/gearlings/gearling.js';
import { inPlaceClip } from '/src/game/morning/child-clip.ts';
import { soleContact } from '/src/game/morning/sole-contact.ts';
import { readRoster, createBeside } from '/src/companions/one-beside.mjs';

const B = window.__bp;
const FPS = 30;
const STEP_MS = 1000 / FPS;
const DT = 1 / FPS;
const RAD = Math.PI / 180;

// The look, the same numbers as the Gearlings' engine test page (engine-tests/gearlings/page/main.js at 74f078d):
// the shared sky (library aw-env-sky 1.0.0), its sun, the game's clear colour, 4 samples, the neutral tone curve.
const LOOK = {
    sky: '/library/aw-env-sky/day-sky.hdr',
    sunColor: [1.0, 0.967299, 0.906463],
    sunIntensity: 1.7036,
    sunAxis: [1, 0, 1], sunAngle: 40,
    clear: [0.55, 0.66, 0.78],
    samples: 4,
    ground: 0.5
};
// One 4096 cascade fitted to the view (the test page's close-view shadow).
const FIT_SHADOW = { resolution: 4096, cascades: 1, distribution: 0.5, type: pc.SHADOW_PCF5_16F, bias: 0.18, normalBias: 0.045, blend: 0 };
// The game's own colours for the stand-in shapes (src/game/morning/props.ts and workshop.ts).
const SKIN = '#dc9b72';     // the plain head cover (workshop.ts)
const WOOD = '#97532b';     // the game's wood (props.ts)
const STONE = '#8d8b84';    // test-page choice: the post's footing
const ROAD = '#a39a8a';     // test-page choice: a strip of road, lighter than the ground

const q = new URLSearchParams(location.search);
const v3 = (a) => new pc.Vec3(a[0], a[1], a[2]);
const r4 = (x, d = 4) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);
const arr = (v, d = 4) => [r4(v.x, d), r4(v.y, d), r4(v.z, d)];
const label = (id) => `the ${id}`;

let app, device, camera, cframe, sun, clock;
let T = 0;
let view = null;
const cast = { boy: null, road: null, job: null, post: null };
const pending = [];          // look orders not yet given: { at, who, to }
const given = [];            // look orders given: { at, who, to, point }

// ---------------------------------------------------------------------------------------------------------
async function boot() {
    const canvas = document.getElementById('c');
    device = await pc.createGraphicsDevice(canvas, {
        deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: false, alpha: false, powerPreference: 'high-performance'
    });
    if (!device.isWebGPU) { const got = device.deviceType; device.destroy(); throw new Error(`the engine started ${got}, not WebGPU`); }
    device.maxPixelRatio = 1;

    const opts = new pc.AppOptions();
    opts.graphicsDevice = device;
    opts.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem, pc.AnimComponentSystem];
    opts.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
    app = new pc.AppBase(canvas);
    app.init(opts);
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    addEventListener('resize', () => app.resizeCanvas());
    app.timeScale = 0;          // the engine's own clock moves nothing; the game clock does
    app.autoRender = false;     // a frame is drawn only when a step asks for one

    pc.meshoptInitialize({ decoder: MeshoptDecoder });
    pc.basisInitialize({ glueUrl: '/vendor/basis/basis.wasm.js', wasmUrl: '/vendor/basis/basis.wasm.wasm', numWorkers: 2 });

    camera = new pc.Entity('camera');
    camera.addComponent('camera', {
        fov: 35, nearClip: 0.05, farClip: 600, clearColor: new pc.Color(...LOOK.clear),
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
        castShadows: true, shadowResolution: FIT_SHADOW.resolution, numCascades: FIT_SHADOW.cascades, shadowDistance: 10,
        shadowType: FIT_SHADOW.type, shadowBias: FIT_SHADOW.bias, normalOffsetBias: FIT_SHADOW.normalBias
    });
    sun.setRotation(new pc.Quat().setFromAxisAngle(v3(LOOK.sunAxis).normalize(), LOOK.sunAngle));
    app.root.addChild(sun);

    const gm = new pc.StandardMaterial();
    gm.name = 'ground';
    gm.diffuse = new pc.Color(LOOK.ground, LOOK.ground, LOOK.ground);
    gm.useMetalness = true; gm.metalness = 0; gm.gloss = 0;
    gm.update();
    const ground = new pc.Entity('ground');
    ground.addComponent('render', { type: 'plane', material: gm, castShadows: false, receiveShadows: true });
    ground.setLocalScale(800, 1, 800);
    app.root.addChild(ground);

    await sky();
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

// The game's shape maker (src/game/morning/props.ts shapes()): one matte material per colour, gloss 0.23.
const materials = new Map();
function make(parent, name, type, hex, x, y, z, w, h, d) {
    let material = materials.get(hex);
    if (!material) {
        material = new pc.StandardMaterial();
        material.diffuse = new pc.Color().fromString(hex);
        material.gloss = 0.23;
        material.update();
        materials.set(hex, material);
    }
    const e = new pc.Entity(name);
    parent.addChild(e);
    e.setLocalPosition(x, y, z);
    e.addComponent('render', { type, material });
    e.setLocalScale(w, h, d);
    return e;
}

const facing = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]) / RAD;   // yaw 0 faces +Z

// ---------------------------------------------------------------------------------------------------------
// The cast, from the roster through the rule.

async function getJson(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r.json();
}

async function friend(id, bounds) {
    const dir = `/models/${id}/`;
    const [loaded, rig] = await Promise.all([loadContainer(app, `${dir}${id}.glb`, `${id}.glb`), getJson(`${dir}rig-map.json`)]);
    if (rig.slug !== id) throw new Error(`the rig map in ${dir} is for ${rig.slug}, not ${id}`);
    // as src/game/morning/gearlings.ts makes one: the shell bounds when the game has them, the seed from the rig id
    const seed = Number(String(rig.id).split('.').at(-1));
    const g = new Gearling(app, loaded, rig, { name: `Gearling ${id}`, seed, cullBoxes: bounds[id] ?? null });
    if (g.missing.length) throw new Error(`${id}: the rig map names nodes the file lacks: ${g.missing.join(', ')}`);
    g.rest();
    g.play('idle', { at: T, speed: 1, fade: 0 });
    return { id, g, rig, seed, cullBoxes: bounds[id] ? 'src/actors/gearlings/shell-bounds.json' : 'none in shell-bounds.json: the runtime makes a generous box from the rig sizes' };
}

async function boy() {
    const loaded = await loadContainer(app, '/boy/child.glb', 'child.glb');
    const root = new pc.Entity('Skywright');
    app.root.addChild(root);
    const body = loaded.container.instantiateRenderEntity();
    root.addChild(body);
    body.setLocalEulerAngles(0, -90, 0);
    body.addComponent('anim', { activate: true });
    const idle = loaded.tracks.get('idle');
    if (!idle) throw new Error('the boy file has no idle clip');
    body.anim.assignAnimation('idle', inPlaceClip(idle), undefined, 1, true);
    body.anim.playing = false;                  // advanced only on the fixed step, as the game does
    const rig = body.findByName('BoneRoot');
    const hip = body.findByName('Hip');
    const head = body.findByName('Head');
    const feet = ['L_Foot', 'R_Foot'].map((n) => body.findByName(n));
    if (!rig || !hip || !head || feet.some((f) => !f)) throw new Error('the boy file lacks BoneRoot, Hip, Head or a foot');
    const soles = soleContact(rig, feet, body.findComponents('render').flatMap((r) => r.meshInstances));
    // the game covers the old file's face with a plain head (workshop.ts), fitted in the Head joint's frame
    const cover = make(head, 'Plain head', 'sphere', SKIN, -0.002, 0.042, 0.004, 0.15, 0.15, 0.15);
    body.anim.baseLayer.transition('idle', 0);
    return {
        root, body, hip, head, feet, soles, cover,
        hipSamples: Array.from({ length: 4 }, () => hip.getLocalPosition().clone()), sampled: false, blended: new pc.Vec3(),
        clips: [...loaded.tracks.keys()]
    };
}

/** One fixed step of the boy, in the game's order (workshop.ts pose()): restore the soles, advance the idle,
 *  filter the hip over 4 samples, then the sole contact's plain path on flat ground (no walker, no foot placement). */
function stepBoy(b) {
    b.soles.restore();
    b.body.anim.update(DT);
    if (!b.sampled) {
        b.hipSamples.forEach((p) => p.copy(b.hip.getLocalPosition()));
        b.sampled = true;
    } else {
        const oldest = b.hipSamples.shift();
        b.hipSamples.push(oldest.copy(b.hip.getLocalPosition()));
        b.blended.add2(b.hipSamples[1], b.hipSamples[2]).mulScalar(3);
        b.hip.setLocalPosition(b.blended.add(b.hipSamples[0]).add(b.hipSamples[3]).mulScalar(1 / 8));
    }
    b.soles.apply(DT, 'idle', 0);
}

function eyesOf(f) {
    const ps = Object.values(f.rig.eyes || {}).map((e) => f.g.need(e.joint).getPosition());
    if (!ps.length) { const p = f.g.entity.getPosition(); return [p.x, p.y + (f.rig.height_m ?? 0.3) * 0.75, p.z]; }
    return [0, 1, 2].map((k) => ps.reduce((s, p) => s + [p.x, p.y, p.z][k], 0) / ps.length);
}
function pointOf(name) {
    if (name === 'boy') { const p = cast.boy.cover.getPosition(); return [p.x, p.y, p.z]; }
    if (name === 'road') return eyesOf(cast.road);
    if (name === 'job') return eyesOf(cast.job);
    throw new Error(`look at ${name}: use boy, road or job`);
}

function road(spec) {
    // a flat strip of road along +Z under the pair (test-page staging, so the road and the job read apart)
    const s = spec.road;
    const e = make(app.root, 'road strip', 'box', ROAD, s.centre[0], 0.004, s.centre[2], s.width, 0.008, s.length);
    e.render.castShadows = false;
    return e;
}

function post(spec) {
    const p = spec.post;
    const holder = new pc.Entity('stand-in post');
    app.root.addChild(holder);
    holder.setLocalPosition(p.at[0], 0, p.at[2]);
    holder.setLocalEulerAngles(0, p.yaw, 0);
    make(holder, 'footing', 'box', STONE, 0, 0.05, 0, 0.42, 0.1, 0.42);
    make(holder, 'post', 'box', WOOD, 0, 0.1 + p.height / 2, 0, 0.14, p.height, 0.14);
    make(holder, 'board', 'box', WOOD, 0, 0.1 + p.height - 0.26, 0.09, 0.56, 0.3, 0.04);
    return holder;
}

// The post, board and footing are scaled unit boxes. Check their actual corners after the camera moves.
function postMarginsPx() {
    const bottom = document.getElementById('caption').getBoundingClientRect().top || innerHeight;
    const margins = { left: Infinity, right: Infinity, top: Infinity, aboveCaption: Infinity };
    const sides = [-0.5, 0.5];
    for (const box of cast.post.children) {
        const transform = box.getWorldTransform();
        for (const x of sides) for (const y of sides) for (const z of sides) {
            const point = camera.camera.worldToScreen(transform.transformPoint(new pc.Vec3(x, y, z)));
            margins.left = Math.min(margins.left, point.x);
            margins.right = Math.min(margins.right, innerWidth - point.x);
            margins.top = Math.min(margins.top, point.y);
            margins.aboveCaption = Math.min(margins.aboveCaption, bottom - point.y);
        }
    }
    return margins;
}

async function setup(spec) {
    const json = await getJson('/content/game/crew-roster.json');
    const roster = readRoster(json);
    const rule = createBeside(roster, { period: spec.period });
    const asked = [];
    const ask = (what, answer) => { asked.push({ what, answer }); return answer; };

    // what the rule is asked, in order; the staging below shows only what it answered
    const onRoad = ask(`road ${JSON.stringify(rule.roadId)}`, rule.requestRoad(rule.roadId));
    if (!onRoad.ok) throw new Error(`the rule kept the road friend off the road: ${onRoad.reason}`);
    const inJob = ask(`enter the ${spec.job} job`, rule.enterJob(spec.job));
    if (!inJob.ok || !inJob.second) throw new Error(`the ${spec.job} job did not open with a second friend: ${inJob.reason}`);
    const atJob = ask(`${inJob.second} at the ${spec.job} job`, rule.requestJob(inJob.second));
    if (!atJob.ok) throw new Error(`the rule kept ${inJob.second} out of the ${spec.job} job: ${atJob.reason}`);
    ask(`${inJob.second} on the road too`, rule.requestRoad(inJob.second));
    ask('travel with 3 friends', rule.requestTravelCount(3));
    ask(`${rule.beside()} carries the boy`, rule.requestAct('carry', { by: rule.beside() }));
    const roadFollowers = rule.roadFollowers();
    const jobFriends = rule.jobFriends();
    if (roadFollowers.length !== 1 || jobFriends.length !== 1) throw new Error(`expected one road friend and one job friend, got ${roadFollowers.length} and ${jobFriends.length}`);

    const bounds = await getJson('/src/actors/gearlings/shell-bounds.json');
    const [r, j, b] = await Promise.all([friend(roadFollowers[0], bounds), friend(jobFriends[0], bounds), boy()]);
    cast.road = r; cast.job = j; cast.boy = b;

    // places (staging choices, in metres; the boy faces +Z, +X is his left)
    b.root.setLocalPosition(...spec.boy.at);
    b.root.setLocalEulerAngles(0, spec.boy.yaw, 0);
    r.g.entity.setLocalPosition(...spec.beside.at);
    r.g.entity.setLocalEulerAngles(0, spec.beside.yaw, 0);
    cast.post = post(spec);
    road(spec);
    const jobYaw = spec.job_friend.yaw ?? facing(spec.job_friend.at, spec.boy.at);
    j.g.entity.setLocalPosition(...spec.job_friend.at);
    j.g.entity.setLocalEulerAngles(0, jobYaw, 0);

    // the caption, from the rule's answers
    const period = String(spec.period).replace(/-/g, ' ').replace(/^after /, 'After the ').replace(/^before /, 'Before the ').replace(/^week later$/, 'The visit a week later');
    const text = {
        head: rule.standIn ? 'Stand-in pair, not the owner’s choice' : 'The pair the roster names',
        who: `Beside the boy on the road: ${label(rule.beside())}   ·   Already at a stand-in ${spec.job} post: ${label(jobFriends[0])}`,
        what: `${period}, from the roster file (stand_in: ${rule.standIn}). Card labels, not names. A staged proof, not the game’s own scene.`
    };
    const el = document.getElementById('caption');
    el.querySelector('.head').textContent = text.head;
    el.querySelector('.who').textContent = text.who;
    el.querySelector('.what').textContent = text.what;
    el.style.display = spec.caption === false ? 'none' : 'block';

    // settle: the idles and the boy's soles run a second of game time before anything is filmed
    for (let k = 0; k < (spec.settleFrames ?? 30); k++) stepGame();
    await draw();

    return {
        T: r4(T, 4), period: rule.period, standIn: rule.standIn, roadId: rule.roadId, job: rule.job(), asked,
        roadFollowers, jobFriends, caption: text,
        friends: [r, j].map((f) => ({ id: f.id, where: f === r ? 'beside the boy' : `at the ${spec.job} post`, rigId: f.rig.id, seed: f.seed, cullBoxes: f.cullBoxes,
            at: arr(f.g.entity.getPosition()), yaw: r4(f.g.entity.getEulerAngles().y, 2), clip: 'idle', clips: f.g.clipNames, unbound: f.g.unbound })),
        boy: { at: arr(b.root.getPosition()), clips: b.clips, head: arr(b.cover.getPosition()), feet: b.feet.map((f) => arr(f.getPosition())) },
        post: { at: arr(cast.post.getPosition()), yaw: spec.post.yaw, height: spec.post.height },
        distances: {
            besideToBoy: r4(Math.hypot(spec.beside.at[0] - spec.boy.at[0], spec.beside.at[2] - spec.boy.at[2]), 3),
            jobFriendToBoy: r4(Math.hypot(spec.job_friend.at[0] - spec.boy.at[0], spec.job_friend.at[2] - spec.boy.at[2]), 3)
        }
    };
}

// ---------------------------------------------------------------------------------------------------------
// Looks: orders on the game clock, each pointed when it falls due at where its target then is.

function script(list) {
    for (const o of list) {
        if (!['road', 'job'].includes(o.who)) throw new Error(`look order for ${o.who}: use road or job`);
        pending.push({ at: T + o.in, who: o.who, to: o.to });
    }
    pending.sort((a, b) => a.at - b.at);
    return pending.map((o) => ({ at: r4(o.at, 4), who: o.who, to: o.to }));
}

function giveDue() {
    while (pending.length && pending[0].at <= T + 1e-9) {
        const o = pending.shift();
        const point = pointOf(o.to);
        cast[o.who].g.lookAt(point, { at: T });
        given.push({ at: r4(T, 4), who: cast[o.who].id, to: o.to === 'boy' ? 'the boy' : cast[o.to].id, point: point.map((x) => r4(x)) });
    }
}

// ---------------------------------------------------------------------------------------------------------
// The camera: an orbit round a target. Yaw 0 stands in front of the boy (+Z); yaw 90 on his left (+X).

function applyView() {
    if (!view) return;
    const { target, yaw, pitch, distance, fov } = view;
    const cp = Math.cos(pitch * RAD);
    camera.setPosition(target[0] + distance * Math.sin(yaw * RAD) * cp, target[1] + distance * Math.sin(pitch * RAD), target[2] + distance * Math.cos(yaw * RAD) * cp);
    camera.lookAt(target[0], target[1], target[2]);
    camera.camera.fov = fov;
    sun.light.shadowDistance = distance + (view.shadowMargin ?? 4);
}

// ---------------------------------------------------------------------------------------------------------
function stepGame() {
    clock.advance(STEP_MS);
    T = clock.now / 1000;
    giveDue();
    stepBoy(cast.boy);
    cast.road.g.update(T);
    cast.job.g.update(T);
    applyView();
}
function draw() {
    app.renderNextFrame = true;
    return new Promise((resolve) => app.once('frameend', resolve));
}
const poseNow = () => {
    const p = camera.getPosition();
    return { position: { x: p.x, y: p.y, z: p.z }, target: { x: view.target[0], y: view.target[1], z: view.target[2] }, fov: view.fov };
};

async function step({ camera: v } = {}) {
    if (v) view = { ...v };
    stepGame();
    await draw();
    return { T: r4(T, 5), pose: poseNow(), postMarginsPx: postMarginsPx() };
}

function state() {
    const blink = { road: r4(cast.road.g.blinkValue(T)), job: r4(cast.job.g.blinkValue(T)) };
    return {
        T: r4(T, 5), blink, given,
        road: cast.road.g.state(), job: cast.job.g.state(),
        boy: { feet: cast.boy.feet.map((f) => arr(f.getPosition())), head: arr(cast.boy.cover.getPosition()) },
        canvas: [device.width, device.height], camera: view && { ...view, position: arr(camera.getPosition()) }
    };
}

async function resize() {
    app.resizeCanvas();
    for (let k = 0; k < 2; k++) await draw();
    return { canvas: [device.width, device.height], window: [innerWidth, innerHeight] };
}

const parts = { setup, step, script, state, resize };
B.run = async (part, args) => {
    if (!parts[part]) throw new Error(`no part ${part}: use ${Object.keys(parts).join(', ')}`);
    return parts[part](args);
};

boot().then(() => {
    const info = device.gpuAdapter?.info;
    B.device = { type: device.deviceType, isWebGPU: device.isWebGPU, vendor: info?.vendor ?? null, architecture: info?.architecture ?? null, description: info?.description ?? null, engine: pc.version };
    B.ready = true;
}, (e) => {
    B.errors.push('boot: ' + String((e && e.message) || e));
    B.failed = true;
});
