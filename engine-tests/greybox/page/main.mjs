// The grey box's viewer: PlayCanvas 2.24 on WebGPU draws art/3d/greybox/haven-greybox.glb and ferry-greybox.glb as
// files (their .collision nodes hidden, as a game hides them), the ferry at the berth or on its route, and a few
// 1.25 m figures where people stand, for size. window.__grey.shot(name) sets up one of the named pictures.
import * as pc from '/node_modules/playcanvas/build/playcanvas.mjs';
import { ferryMotion, ROUTE_LENGTH, SAIL, FERRY } from '../src/ferry.mjs';
import { HILL, MILL, TOWER, BEA, MAPROOM } from '../src/layout.mjs';

const errors = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason?.message ?? e.reason)));
const hook = (window.__grey = { ready: false, errors, info: {} });
const fail = (text) => { const m = document.getElementById('msg'); m.textContent = text; m.style.display = 'flex'; hook.failed = text; };
const capEl = document.getElementById('cap');

const canvas = document.getElementById('c');
if (!navigator.gpu) { fail('This page needs WebGPU: open it in current Chrome or Safari.'); throw new Error('no webgpu'); }
const device = await pc.createGraphicsDevice(canvas, { deviceTypes: [pc.DEVICETYPE_WEBGPU], antialias: true, alpha: false, powerPreference: 'high-performance' });
hook.info = { deviceType: device.deviceType, isWebGPU: !!device.isWebGPU, engine: pc.version };
if (!device.isWebGPU) { fail('WebGPU did not start (the engine fell back).'); throw new Error('not webgpu'); }
device.maxPixelRatio = 1;
const opts = new pc.AppOptions();
opts.graphicsDevice = device;
opts.componentSystems = [pc.RenderComponentSystem, pc.CameraComponentSystem, pc.LightComponentSystem];
opts.resourceHandlers = [pc.TextureHandler, pc.ContainerHandler];
const app = new pc.AppBase(canvas);
app.init(opts);
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
window.addEventListener('resize', () => app.resizeCanvas());

const loadContainer = (url) => new Promise((resolve, reject) => {
    const asset = new pc.Asset(url, 'container', { url });
    app.assets.add(asset);
    asset.once('load', () => resolve(asset));
    asset.once('error', (e) => reject(new Error(`${url}: ${e}`)));
    app.assets.load(asset);
});
const [havenAsset, ferryAsset] = await Promise.all([loadContainer('/art/3d/greybox/haven-greybox.glb'), loadContainer('/art/3d/greybox/ferry-greybox.glb')]);
const hideCollision = (n) => { for (const c of n.children) { if (c.name.endsWith('.collision')) c.enabled = false; hideCollision(c); } };
const haven = havenAsset.resource.instantiateRenderEntity();
hideCollision(haven);
app.root.addChild(haven);
const ferry = ferryAsset.resource.instantiateRenderEntity();
hideCollision(ferry);
app.root.addChild(ferry);
// the gate's leaf, so it can be shown open once docked
const gateLeaf = ferry.findByName('ferry.gate');
// what stands over the cabin (the back deck, its rails and wheel, the balloon and its tethers): taken off for the
// cabin's view from above, as the passed cabin drawing (island-refs 06b) shows the room with the deck off
const overCabin = ferry.find((e) => /^ferry\.(helm|balloon|tether|wheel)/.test(e.name) && !e.name.endsWith('.collision'));
const showOverCabin = (on) => { for (const e of overCabin) e.enabled = on; };

// ---------------------------------------------------------------------------------------------- light and sky
const camera = new pc.Entity('camera');
camera.addComponent('camera', { fov: 50, nearClip: 0.1, farClip: 6000, clearColor: new pc.Color(0.56, 0.71, 0.86) });
camera.camera.toneMapping = pc.TONEMAP_NEUTRAL;
camera.camera.gammaCorrection = pc.GAMMA_SRGB;
app.root.addChild(camera);
const sun = new pc.Entity('sun');
sun.addComponent('light', { type: 'directional', color: new pc.Color(1, 0.95, 0.86), intensity: 2.1, castShadows: true, shadowResolution: 4096, shadowDistance: 160, numCascades: 4, cascadeDistribution: 0.6, shadowBias: 0.25, normalOffsetBias: 0.06 });
sun.setEulerAngles(50, -35, 0);
app.root.addChild(sun);
app.scene.ambientLight = new pc.Color(0.30, 0.34, 0.40);
app.scene.fog.type = pc.FOG_LINEAR;
app.scene.fog.color = new pc.Color(0.70, 0.79, 0.88);
app.scene.fog.start = 260;
app.scene.fog.end = 1500;

const mats = new Map();
const cabinLamp = new pc.Entity('cabin-lamp');
cabinLamp.addComponent('light', { type: 'omni', color: new pc.Color(1, 0.85, 0.6), intensity: 2.2, range: 6, castShadows: false });
ferry.addChild(cabinLamp);
cabinLamp.setLocalPosition(-4.6, 2.0, 0);
const flat = (rgb, opacity = 1) => {
    const k = rgb.join(',') + opacity;
    if (mats.has(k)) return mats.get(k);
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color(rgb[0], rgb[1], rgb[2]);
    m.gloss = 0.2; m.useMetalness = false; m.specular = new pc.Color(0.04, 0.04, 0.04);
    if (opacity < 1) { m.opacity = opacity; m.blendType = pc.BLEND_NORMAL; m.depthWrite = false; }
    m.update();
    mats.set(k, m);
    return m;
};
// the cloud sea far below (a stand-in: flat, its look is the sky job's), and far islands as grey shapes
const sea = new pc.Entity('cloud-sea');
sea.addComponent('render', { type: 'plane', material: flat([0.95, 0.96, 0.98]), castShadows: false });
sea.setLocalScale(6000, 1, 6000);
sea.setPosition(0, -150, 0);
app.root.addChild(sea);
for (const [x, y, z, s] of [[-200, 25, -440, 46], [420, -30, -850, 48], [-380, 120, -1950, 120], [760, -105, -280, 56], [300, -10, 380, 40], [-520, 10, 160, 50]]) {
    const top = new pc.Entity('far-island');
    top.addComponent('render', { type: 'cylinder', material: flat([0.55, 0.62, 0.50]), castShadows: false });
    top.setLocalScale(s, s * 0.16, s);
    top.setPosition(x, y, z);
    const rock = new pc.Entity('far-island-rock');
    rock.addComponent('render', { type: 'cone', material: flat([0.60, 0.57, 0.52]), castShadows: false });
    rock.setLocalScale(s * 0.98, s * 0.9, s * 0.98);
    rock.setEulerAngles(180, 0, 0);
    rock.setPosition(x, y - s * 0.08 - s * 0.45, z);
    app.root.addChild(top); app.root.addChild(rock);
}

// ---------------------------------------------------------------------------------------------- figures for size
const figures = [];
function figure(pos, colour = [0.93, 0.55, 0.28], height = 1.25) {
    const e = new pc.Entity('figure');
    const body = new pc.Entity('body');
    body.addComponent('render', { type: 'capsule', material: flat(colour), castShadows: true });
    body.setLocalScale(0.5, height / 2, 0.5);
    body.setLocalPosition(0, height / 2, 0);
    e.addChild(body);
    e.setPosition(pos[0], pos[1], pos[2]);
    app.root.addChild(e);
    figures.push(e);
    return e;
}
const CHILD = [0.93, 0.55, 0.28], PERSON = [0.36, 0.45, 0.62];
function clearFigures() { for (const f of figures.splice(0)) f.destroy(); }
function people() {
    figure([2.6, 0, 0.6], PERSON, 1.10);                                   // Rafi at the roost
    figure([-27.2, 0, 4.0], PERSON, 1.6);                                   // Plum by the shop window
    figure(BEA.spot, PERSON, 1.6);                                          // Bea at her scale
    figure([TOWER.c[0] + TOWER.w / 2 + 1.8, 0, TOWER.c[1] + 2.2], PERSON, 1.65);   // Orin by his tower
    figure([(MILL.scaffold.x0 + MILL.scaffold.x1) / 2, HILL.h + MILL.scaffold.decks[1], MILL.c[1]], PERSON, 1.65); // Mara up on the scaffold
}

// ---------------------------------------------------------------------------------------------- the ferry's pose
let ferryPose = null;
function placeFerry(motion, t) {
    const p = motion(t);
    ferry.setPosition(p.pos[0], p.pos[1], p.pos[2]);
    ferry.setRotation(p.rot[0], p.rot[1], p.rot[2], p.rot[3]);
    ferryPose = p;
    return p;
}
const onFerry = (l) => { const m = ferry.getWorldTransform(); const v = new pc.Vec3(); m.transformPoint(new pc.Vec3(l[0], l[1], l[2]), v); return [v.x, v.y, v.z]; };
const docked = ferryMotion({ docked: true });
const sailing = ferryMotion({ start: 0, goAt: null, calm: true });

// ---------------------------------------------------------------------------------------------- the pictures
const look = (from, to, fov = 50) => { camera.setPosition(from[0], from[1], from[2]); camera.lookAt(to[0], to[1], to[2]); camera.camera.fov = fov; };
const SHOTS = {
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
    'the-follow-camera-at-the-bow': { caption: 'The game\'s camera behind the child at the bow (3 m back, 2 m up): nothing overhead in the way', ferry: 'hold', child: 'bow', cam: () => { const c = onFerry([2.7, 2.0 + 0.0, 0]); const t = onFerry([5.7, 0.9, 0]); look(c, [t[0] + (t[0] - c[0]) * 0.0, t[1], t[2]], 57); } },
    'behind-gale': { caption: 'Where the opening shot starts: over Gale\'s shoulder at the wheel, the deck and the child at the bow ahead', small: 'the ferry at the start of its route, flying bow first toward the island far ahead', ferry: 'start', child: 'bow', gale: true, cam: () => { const c = onFerry([-5.9, FERRY.helm.top + 2.1, 1.25]); const t = onFerry([5.5, 0.4, -0.3]); look(c, t, 55); } },
    'the-cabin': { caption: 'The cabin under the back deck: 4 m long and the ferry\'s whole width (4.8 m inside), 2.3 m to its ceiling', ferry: 'docked', child: 'cabin', cam: () => { const c = onFerry([-2.2, 1.7, -0.7]); const t = onFerry([-5.6, 0.6, 0.1]); look(c, t, 70); } },
    'the-cabin-from-above': { caption: 'The cabin from above, the back deck taken off: 4 m long, the ferry\'s whole width', small: 'benches along both sides, the chart table at the back, the stove in the back corner, the door to the foredeck; the child is 1.25 m tall', ferry: 'docked', child: 'cabin', deckOff: true, cam: () => { const c = onFerry([-3.9, 9.0, 0]); const t = onFerry([-4.55, 0, 0]); look(c, t, 50); } },
};
hook.shots = Object.keys(SHOTS);
hook.shot = (name) => {
    const S = SHOTS[name];
    if (!S) throw new Error(`no shot ${name}`);
    clearFigures();
    people();
    if (S.ferry === 'docked') placeFerry(docked, 0);
    else if (S.ferry === 'hold') placeFerry(sailing, sailing.holdAt + 5);
    else if (S.ferry === 'start') placeFerry(sailing, 0);
    if (gateLeaf) gateLeaf.enabled = S.ferry !== 'docked';
    showOverCabin(!S.deckOff);
    // Gale at the wheel (but with the back deck taken off); the child where the shot says
    if (!S.deckOff) figure(onFerry([-3.5, FERRY.helm.top, -0.3]), PERSON, 1.7);
    if (S.child === 'bow') figure(onFerry([5.7, 0, 0]), CHILD);
    else if (S.child === 'gangway') figure(onFerry([2.6, 0, -1.8]), CHILD);
    else if (S.child === 'cabin') figure(onFerry([-4.3, 0, 0.2]), CHILD);
    else if (Array.isArray(S.child)) figure(S.child, CHILD);
    S.cam();
    capEl.innerHTML = `${S.caption}${S.small ? `<span class="small">${S.small}</span>` : ''}`;
    hook.current = name;
    return true;
};
hook.caption = (on) => { capEl.style.display = on ? 'block' : 'none'; };

// ---------------------------------------------------------------------------------------------- the opening shot, in grey
// The camera starts over Gale's shoulder at the wheel and glides forward and down along the deck to behind the child
// at the bow, as the island comes into view ahead. It rides the ferry's level, calm copy (its place on the route and
// its heading, never its bob or roll), so the horizon stays level while the deck sways under it. Eased in and out
// (smootherstep), held still for a second at each end.
const opening = ferryMotion({ start: 0, goAt: null });
const openingCalm = ferryMotion({ start: 0, goAt: null, calm: true });
const smoother = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); };
const lerp3 = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
hook.openingSetup = () => {
    clearFigures();
    people();
    if (gateLeaf) gateLeaf.enabled = true;
    showOverCabin(true);
    hook.caption(false);
    hook.openingFigures = { gale: figure([0, 0, 0], PERSON, 1.7), child: figure([0, 0, 0], CHILD) };
    return true;
};
hook.openingFrame = (i, fps = 30, seconds = 10) => {
    const t = 2 + i / fps;                       // a little way along the route
    placeFerry(opening, t);
    const { gale, child } = hook.openingFigures;
    const g = onFerry([-3.5, FERRY.helm.top, -0.3]), c = onFerry([5.7, 0, 0]);
    gale.setPosition(g[0], g[1], g[2]); child.setPosition(c[0], c[1], c[2]);
    // the camera's frame: the calm route pose (position and heading only)
    const q = openingCalm(t);
    const lv = new pc.Mat4().setTRS(new pc.Vec3(q.pos[0], q.pos[1], q.pos[2]), new pc.Quat(q.rot[0], q.rot[1], q.rot[2], q.rot[3]), pc.Vec3.ONE);
    const W = (l) => { const v = new pc.Vec3(); lv.transformPoint(new pc.Vec3(l[0], l[1], l[2]), v); return [v.x, v.y, v.z]; };
    const u = smoother((i / fps - 1) / (seconds - 2));
    // a curve up and over Gale's wheel and the back deck's front rail, then down behind the child (cubic Bezier)
    const H = FERRY.helm.top;
    const B = [[-5.9, H + 2.1, 1.25], [-3.2, H + 2.9, 1.0], [0.6, H + 1.2, 0.3], [2.6, 2.05, 0.0]];
    const bz = (k) => (1 - u) ** 3 * B[0][k] + 3 * (1 - u) ** 2 * u * B[1][k] + 3 * (1 - u) * u * u * B[2][k] + u ** 3 * B[3][k];
    const from = [bz(0), bz(1), bz(2)];
    const to = lerp3([5.5, 0.4, -0.3], [40, 0.0, 0.0], u);
    const fov = 55 + (57 - 55) * u;
    look(W(from), W(to), fov);
    return { t, u };
};
hook.frames = 0;
app.on('update', () => { hook.frames++; });
hook.ready = true;
app.start();
