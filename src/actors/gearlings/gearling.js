// A Gearling in the engine: finds its nodes through the rig map, plays its clips itself on a clock the
// caller steps, cross-fades between them, aims its eyes, moves its lids and blinks. A plain ES module that
// needs only PlayCanvas, so the game's code can take it as it is.
//
// Everything it draws is worked out from the game time T it is given (update(T)) and from what it was told
// to do, each order stamped with a game time (play, hold, lookAt, blinkAt, setStill). So stepping T frame
// by frame, holding T (pause) or taking T back (rewind) shows the same pose for the same T, and two runs
// look the same frame for frame. Nothing here reads the wall clock or Math.random: blinks and glances
// come from a hash of their time slot and the Gearling's seed.
//
// What it expects of the model (the Gearling contract): metres, +Y up, facing +Z, every joint at rest with
// no turn and scale 1; the rig map names every node it uses (rig-map.json, schema aetherwild-gearling-rig/1).
import * as pc from 'playcanvas';

const { AnimBinder, AnimClip, AnimEvaluator, DefaultAnimBinder } = pc;

/**
 * Blink timing in seconds: shut, held shut, open again. Slow enough for a child to see it close and open: half a
 * second in all, held shut a moment, opening twice as slowly as it closes (the same timing as the kit's blink clip,
 * tools/art/gearling-crew/clips/digger.mjs).
 */
export const BLINK = Object.freeze({ shut: 0.12, hold: 0.14, open: 0.24 });
const BLINK_LEN = BLINK.shut + BLINK.hold + BLINK.open;

/**
 * The automatic blinks and glances. Each slot of `slot` seconds holds at most one (a blink may be a double
 * one); where it starts in the slot and how it looks come from a hash. The numbers are this page's choices,
 * kept apart so the game can set its own.
 */
export const AUTO = Object.freeze({
    blinkSlot: 3.2, blinkFirst: 0.4, blinkSpread: 2.2, doubleShare: 0.15, doubleGap: 0.62,
    glanceSlot: 2.2, glanceShare: 0.4, glanceFirst: 0.3, glanceSpread: 0.9, glanceMin: 0.45, glanceMore: 0.45,
    glanceYaw: [8, 18], glancePitch: [3, 8], clear: 0.3
});
/** Seconds an eye takes to dart to a new point. */
export const DART = 0.08;
/** A change of look of this many degrees or more takes a blink with it (lookAt). */
export const LOOK_BLINK = 20;

const DEG = 180 / Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const easeOut = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - (1 - x) ** 3);
const HALF_WAY = 1 - 0.5 ** (1 / 3);     // the share of a dart's time in which the eye covers half its turn (easeOut)
const FIT_EPS = 1e-6;                    // degrees an eye may read past a limit and still count as inside it

/**
 * The lids' turns about lid_axis (degrees; positive lowers an edge) that go with an eye pitched `pitch` degrees
 * up, before any blink: [upper, lower]. `cfg` is the eye's block of the rig map.
 *
 * The upper lid keeps its edge on the coloured part of the eye. Looking up, it follows the eye by `upper_follow_up`
 * of the pitch until its edge would leave the iris's top. Looking down, it comes with the eye all the way and
 * `iris_cover_deg` further, eased in over the first `settle_deg`, so no white ever shows above the iris (a
 * white band there reads as a stare, or as fright). The lower lid follows by `lower_follow` of the pitch.
 * `iris_gap_deg` is the angle from the upper lid's edge to the iris's top at rest. A rig map without those numbers
 * gets the older rule: both lids follow by `lid_follow` of the pitch.
 * The same rule poses the kit's pictures (tools/art/gearling-crew: lid_rest).
 */
export function lidRest(cfg, pitch) {
    if (cfg.iris_gap_deg === undefined) {
        const a = -(cfg.lid_follow ?? 0) * pitch;
        return [a, a];
    }
    const gap0 = cfg.iris_gap_deg;
    const floor = Math.min(gap0, -(cfg.iris_cover_deg ?? 0));
    const gap = pitch >= 0
        ? Math.max(gap0 - (1 - (cfg.upper_follow_up ?? 0)) * pitch, floor)
        : gap0 + (floor - gap0) * smooth(-pitch / (cfg.settle_deg ?? 1));
    return [gap0 - pitch - gap, -(cfg.lower_follow ?? 0) * pitch];
}

function fmix(h) {
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return h >>> 0;
}

/** A number in [0, 1) from three integers, the same every time (no Math.random). */
export function hash01(k, salt, seed) {
    let h = fmix((k | 0) + 0x9e3779b9);
    h = fmix(h ^ Math.imul(salt | 0, 0x27d4eb2f));
    h = fmix(h ^ Math.imul(seed | 0, 0x165667b1));
    return h / 4294967296;
}

/** How shut a blink is (0 open, 1 shut) `s` seconds after it starts; `hold` is the time it stays shut. */
export function blinkShape(s, hold = BLINK.hold) {
    if (s < 0 || s > BLINK.shut + hold + BLINK.open) return 0;
    if (s < BLINK.shut) return smooth(s / BLINK.shut);
    if (s < BLINK.shut + hold) return 1;
    return 1 - smooth((s - BLINK.shut - hold) / BLINK.open);
}

/** The angle in degrees between two looks, each [yaw, pitch] in degrees. */
export function turnDeg(a, b) {
    const d = ([yaw, pitch]) => [Math.cos(pitch / DEG) * Math.cos(yaw / DEG), Math.cos(pitch / DEG) * Math.sin(yaw / DEG), Math.sin(pitch / DEG)];
    const p = d(a), q = d(b);
    return Math.acos(clamp(p[0] * q[0] + p[1] * q[1] + p[2] * q[2], -1, 1)) * DEG;
}

/**
 * Loads a .glb as one container asset. Resolves with the asset, its container resource and its clips as a
 * Map of name to AnimTrack.
 */
export function loadContainer(app, url, name) {
    return new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(url, name, 'container', (err, asset) => {
            if (err) { reject(new Error(`${name}: ${err}`)); return; }
            const tracks = new Map();
            for (const a of asset.resource.animations || []) tracks.set(a.resource.name, a.resource);
            resolve({ asset, container: asset.resource, tracks });
        });
    });
}

const evened = new WeakSet();

/**
 * PlayCanvas 2.24.0 counts a skeleton's users once too often for each extra primitive of a skinned mesh,
 * so the bone texture of a destroyed model stays on the graphics chip. This gives the extra counts back
 * (the port of Riverheart's src/render/skin-counts.ts). Call it on a model straight after
 * instantiateRenderEntity(). Returns how many render components it evened; another engine version is
 * left alone (0).
 */
export function evenSkinCounts(root) {
    if (pc.version !== '2.24.0') return 0;
    let changed = 0;
    for (const render of root.findComponents('render')) {
        if (evened.has(render) || !render.rootBone) continue;
        evened.add(render);
        const skinned = render.meshInstances.filter((mi) => mi.skinInstance);
        if (skinned.length < 2 || !render._clearSkinInstances || !render._cloneSkinInstances) continue;
        const skins = skinned.map((mi) => mi.skinInstance);
        render._clearSkinInstances();
        for (let i = 1; i < skinned.length; i++) skinned[i].skinInstance = skins[i];
        render._cloneSkinInstances();
        changed++;
    }
    return changed;
}

/**
 * The engine's binder with two changes: morph `weight.` curves are bound (the stock binder looks them up
 * under a name it never matches, and drops them), and what could not be bound is listed in `unbound`.
 */
class Binder extends DefaultAnimBinder {
    constructor(root) {
        super(root);
        this.moved = [];
        this.unbound = [];
        this.bound = [];
    }

    resolve(path) {
        const key = AnimBinder.encode(path.entityPath, path.component, path.propertyPath);
        const known = this.targetCache[key];
        if (known) return known;
        const prop = String(path.propertyPath[0] ?? '');
        const node = this.findNode(path);
        if (!node) {
            this.unbound.push(`${path.entityPath[path.entityPath.length - 1]}.${prop}`);
            return null;
        }
        const isWeight = prop.startsWith('weight.');
        const handler = isWeight ? this.handlers.weight : this.handlers[prop];
        const target = handler ? (isWeight ? handler(node, prop.slice(7)) : handler(node)) : null;
        if (!target) {
            this.unbound.push(`${node.name}.${prop}`);
            return null;
        }
        this.targetCache[key] = target;
        this.bound.push(`${node.name}.${prop}`);
        if (!isWeight && !this.moved.includes(node)) this.moved.push(node);
        return target;
    }

    unresolve() {
        // Clips stay bound for the model's whole life.
    }

    update() {
        // The evaluator wrote straight into each node's local position, turn and size; setting a node's
        // position to itself is the public way to tell the engine it moved.
        for (const n of this.moved) n.setLocalPosition(n.getLocalPosition());
    }
}

function setValue(a, b, type) {
    if (type === 'quaternion') {
        let l = b[0] * b[0] + b[1] * b[1] + b[2] * b[2] + b[3] * b[3];
        l = l > 0 ? 1 / Math.sqrt(l) : 0;
        for (let i = 0; i < a.length; ++i) a[i] = b[i] * l;
    } else {
        for (let i = 0; i < a.length; ++i) a[i] = b[i];
    }
}

function blendValue(a, b, t, type) {
    const it = 1 - t;
    if (type === 'quaternion') {
        let tt = t;
        if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) tt = -t;
        for (let i = 0; i < a.length; ++i) a[i] = a[i] * it + b[i] * tt;
        let l = a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + a[3] * a[3];
        if (l > 0) { l = 1 / Math.sqrt(l); for (let i = 0; i < a.length; ++i) a[i] *= l; }
    } else {
        for (let i = 0; i < a.length; ++i) a[i] = a[i] * it + b[i] * t;
    }
}

/**
 * The engine's evaluator, writing only what a clip set this time (the stock one writes every target it
 * ever saw, stale values too), with layers blended in blendOrder.
 */
class Evaluator extends AnimEvaluator {
    update(deltaTime, outputAnimation = true) {
        const clips = this._clips;
        const order = clips.map((c, i) => i);
        order.sort((a, b) => clips[a].blendOrder - clips[b].blendOrder || a - b);
        for (let i = 0; i < order.length; ++i) {
            const index = order[i];
            const clip = clips[index];
            const w = clip.blendWeight;
            if (w > 0) clip._update(deltaTime);
            if (!outputAnimation) break;
            if (w <= 0) continue;
            const inputs = this._inputs[index], outputs = this._outputs[index];
            for (let j = 0; j < inputs.length; ++j) {
                const output = outputs[j];
                if (w >= 1 || output.blendCounter === 0) setValue(output.value, inputs[j], output.target.type);
                else blendValue(output.value, inputs[j], w, output.target.type);
                output.blendCounter++;
            }
        }
        for (const path in this._targets) {
            const target = this._targets[path];
            if (target.blendCounter === 0) continue;
            target.target.set(target.value);
            target.blendCounter = 0;
        }
        this._binder.update(deltaTime);
    }
}

/** The signed angle in degrees that quaternion q turns about unit axis a (its twist). */
function twistDeg(q, a) {
    const p = q.x * a.x + q.y * a.y + q.z * a.z;
    let x = a.x * p, y = a.y * p, z = a.z * p, w = q.w;
    const l = Math.hypot(x, y, z, w) || 1;
    x /= l; y /= l; z /= l; w /= l;
    let ang = 2 * Math.atan2(Math.hypot(x, y, z), w) * DEG;
    if (x * a.x + y * a.y + z * a.z < 0) ang = -ang;
    if (ang > 180) ang -= 360;
    if (ang < -180) ang += 360;
    return ang;
}

const v3 = (a) => (a instanceof pc.Vec3 ? a.clone() : new pc.Vec3(a[0], a[1], a[2]));
/**
 * Wet eyes: one soft catchlight on each cornea and a soft shade on the eye just under the upper lid's edge. Both are
 * drawn by the corneas' own see-through material (the mesh the rig map calls `meshes.glass`), so the white, the
 * iris and the pupil under it keep their baked colours, and the lids hide both where they cover the eye.
 * - The catchlight is one soft round spot that belongs to the SOCKET, the way a lamp's reflection does: it sits
 *   `glint_up_deg` above and `glint_side_deg` to the Gearling's own left of the socket's forward (the viewer's
 *   right from in front: about half past one on the clock) and stays there while the eyeball turns under it. (A
 *   blind check read a spot that went along with the pupil as painted on.) It is brightest at its very middle
 *   and falls away smoothly to nothing at `glint_outer_deg`, with no flat top (half strength at a little over
 *   half that angle: about 8% of the digger's iris across); `glint_inner_deg` above 0 would give it a flat top.
 *   `glint_follow` (0 to 1) would take it along with the eyeball's turn and `glint_slide` (0 to 1) toward whoever
 *   is looking; both are 0.
 * - The shade is darkest at the upper lid's edge and gone `shade_deg` below it, measured round the lid's own hinge,
 *   so it stays with the lid when the lid moves. The catchlight goes out with it: none at the lid's edge, whole
 *   where the shade ends, so a lowered lid never has a bright spot glowing under its edge.
 * `glint_value` is the spot's brightness before the camera's tone curve (linear light) and `glint_strength` how
 * much of the eye under it the middle of the spot replaces. A rig map may change any of these for its Gearling
 * under `wet_eye`.
 * `lid_edge_deg` (only ever in a rig map's `wet_eye`; 0 when absent) is added to where the shade and the
 * catchlight's fade take the upper lid's edge to be. They measure the edge from the eye's resting look, and the
 * numbers above were picked on the digger, whose eyes rest 5 degrees below their bezel's axis (`gaze_up_deg` -5).
 * A body whose eyes rest `gaze_up_deg` from the axis gets the digger's look with -(gaze_up_deg + 5): without it,
 * eyes that rest higher keep a bright spot under the lid's edge on a look down (the grabber's did, at 3.3 up).
 */
export const WET_EYE = Object.freeze({
    glint_up_deg: 7, glint_side_deg: 10, glint_inner_deg: 0, glint_outer_deg: 3.9, glint_strength: 0.8, glint_slide: 0,
    glint_follow: 0, glint_value: 0.76, shade_deg: 9, shade_strength: 0.5
});

const WET_NAMES = ['wetEyeC0', 'wetEyeC1', 'wetEyeF0', 'wetEyeF1', 'wetEyeU0', 'wetEyeU1', 'wetEyeG0', 'wetEyeG1'];
const WET_GLSL_DECL = `
uniform vec3 wetEyeC0;
uniform vec3 wetEyeC1;
uniform vec3 wetEyeF0;
uniform vec3 wetEyeF1;
uniform vec3 wetEyeU0;
uniform vec3 wetEyeU1;
uniform vec3 wetEyeG0;
uniform vec3 wetEyeG1;
uniform vec4 wetEyeLid;
uniform vec4 wetEyeGlint;
uniform float wetEyeValue;
`;
const WET_GLSL_END = `
#ifndef SHADOW_PASS
#ifndef PICK_PASS
#ifndef PREPASS_PASS
{
    vec3 wP = vPositionW;
    bool wB = distance(wP, wetEyeC1) < distance(wP, wetEyeC0);
    vec3 wN = normalize(wP - (wB ? wetEyeC1 : wetEyeC0));
    vec3 wF = wB ? wetEyeF1 : wetEyeF0;
    vec3 wU = wB ? wetEyeU1 : wetEyeU0;
    vec3 wG = wB ? wetEyeG1 : wetEyeG0;
    float wLid = wB ? wetEyeLid.y : wetEyeLid.x;
    float wS0 = 1.0 - smoothstep(0.0, wetEyeLid.z, wLid - atan(dot(wN, wU), dot(wN, wF)));
    float wS = wetEyeLid.w * wS0;
    vec3 wD = normalize(mix(wG, normalize(view_position - wP), wetEyeGlint.w));
    float wT = clamp((dot(wN, wD) - wetEyeGlint.y) / max(wetEyeGlint.x - wetEyeGlint.y, 0.000001), 0.0, 1.0);
    float wK = wetEyeGlint.z * wT * wT * (1.0 - wS0);
    vec4 wO = gl_FragColor;
    float wA1 = wO.a + wS - wO.a * wS;
    float wA2 = wA1 + wK - wA1 * wK;
    gl_FragColor = vec4((wO.rgb * wO.a * (1.0 - wS) * (1.0 - wK) + vec3(wetEyeValue * wK)) / max(wA2, 0.0001), wA2);
}
#endif
#endif
#endif
`;
const WET_WGSL_DECL = `
uniform wetEyeC0: vec3f;
uniform wetEyeC1: vec3f;
uniform wetEyeF0: vec3f;
uniform wetEyeF1: vec3f;
uniform wetEyeU0: vec3f;
uniform wetEyeU1: vec3f;
uniform wetEyeG0: vec3f;
uniform wetEyeG1: vec3f;
uniform wetEyeLid: vec4f;
uniform wetEyeGlint: vec4f;
uniform wetEyeValue: f32;
`;
const WET_WGSL_END = `
#ifndef SHADOW_PASS
#ifndef PICK_PASS
#ifndef PREPASS_PASS
{
    let wP: vec3f = vPositionW;
    let wB: bool = distance(wP, uniform.wetEyeC1) < distance(wP, uniform.wetEyeC0);
    let wN: vec3f = normalize(wP - select(uniform.wetEyeC0, uniform.wetEyeC1, wB));
    let wF: vec3f = select(uniform.wetEyeF0, uniform.wetEyeF1, wB);
    let wU: vec3f = select(uniform.wetEyeU0, uniform.wetEyeU1, wB);
    let wG: vec3f = select(uniform.wetEyeG0, uniform.wetEyeG1, wB);
    let wLid: f32 = select(uniform.wetEyeLid.x, uniform.wetEyeLid.y, wB);
    let wS0: f32 = 1.0 - smoothstep(0.0, uniform.wetEyeLid.z, wLid - atan2(dot(wN, wU), dot(wN, wF)));
    let wS: f32 = uniform.wetEyeLid.w * wS0;
    let wD: vec3f = normalize(mix(wG, normalize(uniform.view_position - wP), uniform.wetEyeGlint.w));
    let wT: f32 = clamp((dot(wN, wD) - uniform.wetEyeGlint.y) / max(uniform.wetEyeGlint.x - uniform.wetEyeGlint.y, 0.000001), 0.0, 1.0);
    let wK: f32 = uniform.wetEyeGlint.z * wT * wT * (1.0 - wS0);
    let wO: vec4f = output.color;
    let wA1: f32 = wO.a + wS - wO.a * wS;
    let wA2: f32 = wA1 + wK - wA1 * wK;
    output.color = vec4f((wO.rgb * wO.a * (1.0 - wS) * (1.0 - wK) + vec3f(uniform.wetEyeValue * wK)) / max(wA2, 0.0001), wA2);
}
#endif
#endif
#endif
`;

/** Gives a cornea material the wet-eye code, once (both shader languages: WebGPU reads the WGSL, WebGL2 the GLSL). */
function wetEyeChunks(material) {
    if (material.wetEye) return;
    material.wetEye = true;
    material.shaderChunksVersion = '2.24';
    const glsl = material.getShaderChunks(pc.SHADERLANGUAGE_GLSL);
    glsl.set('litUserDeclarationPS', WET_GLSL_DECL);
    glsl.set('litUserMainEndPS', WET_GLSL_END);
    const wgsl = material.getShaderChunks(pc.SHADERLANGUAGE_WGSL);
    wgsl.set('litUserDeclarationPS', WET_WGSL_DECL);
    wgsl.set('litUserMainEndPS', WET_WGSL_END);
}

const tmpM = new pc.Mat4();
const tmpV = new pc.Vec3();
const tmpQ1 = new pc.Quat();
const tmpQ2 = new pc.Quat();
const tmpQ3 = new pc.Quat();

export class Gearling {
    /**
     * `loaded` is what loadContainer() gives ({ container, tracks }); `rig` the parsed rig-map.json.
     * Options: name (the holder entity's name), seed (for blinks and glances), parent (default the app's
     * root), cullBoxes ({ meshName: {min, max} } in the mesh node's own space; a morphing mesh without one
     * gets a generous box from the rig's sizes).
     */
    constructor(app, loaded, rig, { name = 'gearling', seed = 1, parent = app.root, cullBoxes = null } = {}) {
        this.app = app;
        this.rig = rig;
        this.seed = seed | 0;
        this.tracks = loaded.tracks;
        this.entity = new pc.Entity(name);
        parent.addChild(this.entity);
        this.model = loaded.container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        this.entity.addChild(this.model);
        this.evened = evenSkinCounts(this.model);

        this.nodes = new Map();
        this.duplicates = [];
        // PlayCanvas hands back a file's only root node itself as the model (no wrapper entity), so the model
        // counts as a node when it is the rig's root.
        const walk = (n) => {
            if (n !== this.model || n.name === rig.root) {
                if (this.nodes.has(n.name)) this.duplicates.push(n.name); else this.nodes.set(n.name, n);
            }
            for (const c of n.children) walk(c);
        };
        walk(this.model);

        this.missing = this.expectedNames().filter((n) => !this.nodes.has(n));
        this.root = this.nodes.get(rig.root) ?? null;
        const collision = rig.collision && this.nodes.get(rig.collision);
        if (collision?.render) collision.render.enabled = false;
        // A see-through mesh (the eyes' clear corneas): it throws no shadow, and its shine keeps its full strength
        // while its colour fades away, which is what makes clear glass read as glass. It has no colour of its own
        // (any lies over a black pupil as a grey veil) and mirrors a quarter of the sky. The scene's lights put
        // no highlight of their own on it (useLighting off; the sky's mirror stays): a sun's own highlight is a
        // second, hard white dot that comes and goes with the sun, the camera and the lid's shadow, and the eye
        // is to have one catchlight, the soft one drawn below.
        const glass = rig.meshes?.glass && this.nodes.get(rig.meshes.glass);
        if (glass?.render) {
            glass.render.castShadows = false;
            for (const mi of glass.render.meshInstances) {
                mi.material.opacityFadesSpecular = false;
                mi.material.diffuse.set(0, 0, 0);
                mi.material.reflectivity = 0.25;
                mi.material.useLighting = false;
                wetEyeChunks(mi.material);
                mi.material.update();
            }
        }
        this.glass = glass?.render ? glass : null;

        this.restPose = new Map();   // (named so it does not hide the rest() method)
        const keep = (n) => {
            this.restPose.set(n, { p: n.getLocalPosition().clone(), r: n.getLocalRotation().clone(), s: n.getLocalScale().clone() });
            for (const c of n.children) keep(c);
        };
        if (this.root) keep(this.root);

        this.binder = new Binder(this.model);
        this.evaluator = new Evaluator(this.binder);
        this.pool = new Map();
        this.layers = [];
        this.signature = null;

        this.looks = [];
        this.stills = [];
        this.blinkTimes = [];
        this.eyeBlinks = [];
        this.autoBlinks = true;
        this.autoGlances = true;
        this.T = 0;
        this.now = { blink: 0, glance: null, eyes: {} };

        this.eyes = [];
        for (const [side, e] of Object.entries(rig.eyes || {})) {
            const node = this.nodes.get(e.joint);
            if (!node || !node.parent) continue;
            const f = v3(e.forward).normalize();
            const up = v3(e.up || [0, 1, 0]);
            const l = new pc.Vec3().cross(up, f).normalize();
            const u = new pc.Vec3().cross(f, l).normalize();
            const eye = {
                side, cfg: e, node, parent: node.parent, f, l, u,
                restR: this.restPose.get(node)?.r.clone() ?? node.getLocalRotation().clone(),
                maxYaw: e.max_yaw_deg ?? 30, maxPitch: e.max_pitch_deg ?? 20,
                maxConverge: e.max_converge_deg ?? Infinity,       // no number in the rig map: no limit on turning in
                lids: []
            };
            const leftWorld = node.parent.getWorldTransform().transformVector(l, new pc.Vec3()).normalize();
            for (const [which, shutKey] of [['upper_lid', 'upper_shut_deg'], ['lower_lid', 'lower_shut_deg']]) {
                const lid = e[which] && this.nodes.get(e[which]);
                if (!lid || e[shutKey] === undefined) continue;
                const axis = v3(e.lid_axis || [1, 0, 0]).normalize();
                const restR = this.restPose.get(lid)?.r.clone() ?? lid.getLocalRotation().clone();
                const axisWorld = lid.parent.getWorldTransform().transformVector(restR.transformVector(axis, new pc.Vec3()), new pc.Vec3()).normalize();
                eye.lids.push({ which, node: lid, axis, restR, shut: e[shutKey], s: axisWorld.dot(leftWorld) < 0 ? -1 : 1 });
            }
            this.eyes.push(eye);
        }

        // the corneas' catchlight and lid shade: their numbers are set just before each picture is drawn, from
        // where the eyes and lids are then (so a Gearling moved after update(T) is still right)
        this.wet = null;
        if (this.glass && this.eyes.length) {
            // each eyeball's forward in its own node's space (where it points when the node has turned)
            for (const eye of this.eyes) eye.fNode = eye.restR.clone().invert().transformVector(eye.f, new pc.Vec3());
            this.wet = {
                base: { ...WET_EYE, ...(rig.wet_eye || {}) },
                look: null,
                vec: Object.fromEntries(WET_NAMES.map((n) => [n, new Float32Array(3)])),
                lid: new Float32Array([9, 9, 0, 0]),
                glint: new Float32Array(4),
                tick: () => this.wetEyes()
            };
            for (const mi of this.glass.render.meshInstances) {
                for (const n of WET_NAMES) mi.setParameter(n, this.wet.vec[n]);
                mi.setParameter('wetEyeLid', this.wet.lid);
                mi.setParameter('wetEyeGlint', this.wet.glint);
            }
            this.wetLook();
            this.wetEyes();
            app.on('prerender', this.wet.tick);
        }

        this.cull = this.setCullBoxes(cullBoxes);
    }

    /** Every node name the rig map promises. */
    expectedNames() {
        const r = this.rig;
        const names = new Set(r.expect_nodes || []);
        if (r.root) names.add(r.root);
        for (const m of Object.values(r.meshes || {})) names.add(m);
        for (const e of Object.values(r.eyes || {})) for (const k of ['joint', 'upper_lid', 'lower_lid']) if (e[k]) names.add(e[k]);
        for (const m of r.markers || []) names.add(m);
        if (r.collision) names.add(r.collision);
        return [...names].filter((n) => !String(n).startsWith('…'));
    }

    has(name) { return this.nodes.has(name); }

    /** A node by name; throws when the model has none of that name. */
    need(name) {
        const n = this.nodes.get(name);
        if (!n) throw new Error(`${this.rig.slug ?? 'gearling'}: no node named ${name}`);
        return n;
    }

    /** The mesh instances (one per primitive) drawn for a mesh node. */
    meshInstancesOf(name) {
        return this.need(name).render?.meshInstances ?? [];
    }

    get clipNames() { return [...this.tracks.keys()]; }

    /** A clip's length in seconds (0 when the model has no such clip). */
    duration(name) { return this.tracks.get(name)?.duration ?? 0; }

    /** Every morphing mesh instance gets its own culling box (the engine's skinned box leaves morphs out). */
    setCullBoxes(boxes) {
        const out = {};
        const r = this.rig;
        const w = Math.max(r.size_working_m?.width ?? 0.4, r.size_working_m?.depth ?? 0.4, r.block_edge_m ?? 0.2);
        const h = Math.max(r.size_working_m?.height ?? r.height_m ?? 0.4, r.block_edge_m ?? 0.2);
        for (const [name, node] of this.nodes) {
            if (!node.render) continue;
            const mis = node.render.meshInstances.filter((mi) => mi.morphInstance);
            if (!mis.length) continue;
            const b = boxes?.[name];
            const min = b ? b.min : [-w / 2 - 0.1, -0.1, -w / 2 - 0.1];
            const max = b ? b.max : [w / 2 + 0.1, h + 0.1, w / 2 + 0.1];
            const centre = new pc.Vec3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
            const half = new pc.Vec3((max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2);
            for (const mi of mis) mi.setCustomAabb(new pc.BoundingBox(centre, half));
            out[name] = { min: [...min], max: [...max], from: b ? 'file' : 'rig sizes', meshInstances: mis.length };
        }
        return out;
    }

    // ---- clips -------------------------------------------------------------------------------------------

    /**
     * Plays a clip from game time `at` (seconds; default the last time given to update). Orders stamped
     * later than `at` are dropped, as a new order replaces what was planned after it. Options: from
     * (seconds into the clip), speed, loop (default as the rig map says), fade (seconds of cross-fade from
     * what was playing; 0 cuts).
     */
    play(name, { at = this.T, from = 0, speed = 1, loop, fade = 0.2 } = {}) {
        if (!this.tracks.has(name)) throw new Error(`${this.rig.slug ?? 'gearling'}: no clip named ${name}`);
        this.layers = this.layers.filter((l) => l.startT <= at);
        this.layers.push({ name, startT: at, from, speed, loop: loop ?? !!this.rig.clips?.[name]?.loop, fade: Math.max(0, fade) });
        if (this.layers.length > 64) this.layers.splice(0, this.layers.length - 64);
        return this;
    }

    /** Change the current clip's rate on a game tick, keeping its phase and cross-fade at that tick. */
    setRate(speed, at = this.T) {
        const layer = this.layers.at(-1);
        if (!layer || layer.speed === speed) return;
        layer.from += (at - layer.startT) * (layer.speed - speed);
        layer.speed = speed;
    }

    /** Holds one clip at `t` seconds, whatever the game time (for pictures and checks). */
    hold(name, t) {
        if (!this.tracks.has(name)) throw new Error(`${this.rig.slug ?? 'gearling'}: no clip named ${name}`);
        this.layers = [{ name, startT: -Infinity, from: t, speed: 0, loop: false, fade: 0 }];
        return this;
    }

    /** The rest pose: no clip. */
    rest() { this.layers = []; return this; }

    /** For tests: the fold clip held at 0 (working body) to 1 (the block). */
    setFold(x) { return this.hold('fold', clamp(x, 0, 1) * this.duration('fold')); }

    /** Puts every joint back to its rest pose and the morph weights to 0. */
    resetPose() {
        for (const [n, r] of this.restPose) { n.setLocalPosition(r.p); n.setLocalRotation(r.r); n.setLocalScale(r.s); }
        for (const node of this.nodes.values()) {
            for (const mi of node.render?.meshInstances ?? []) {
                const m = mi.morphInstance;
                if (m) for (let k = 0; k < m.morph.targets.length; k++) m.setWeight(k, 0);
            }
        }
    }

    clip(name, slot) {
        const key = `${name}#${slot}`;
        let c = this.pool.get(key);
        if (!c) {
            c = new AnimClip(this.tracks.get(name), 0, 1, false, false);
            c.blendWeight = 0;
            this.evaluator.addClip(c);
            this.pool.set(key, c);
        }
        return { key, clip: c };
    }

    /** Which clips play at T, where in each and how strongly. */
    layersAt(T) {
        const active = this.layers.filter((l) => l.startT <= T);
        if (!active.length) return [];
        const w = active.map((l) => (l.fade > 0 && Number.isFinite(l.startT) ? smooth((T - l.startT) / l.fade) : 1));
        let base = 0;
        for (let i = active.length - 1; i >= 0; i--) if (w[i] >= 1) { base = i; break; }
        return active.slice(base).map((l, i) => {
            const D = this.duration(l.name);
            let t = l.from + (l.speed === 0 ? 0 : (T - l.startT) * l.speed);
            if (l.loop && D > 0) t = ((t % D) + D) % D;
            else t = clamp(t, 0, D);
            return { name: l.name, t, weight: i === 0 ? 1 : w[base + i], startT: l.startT };
        });
    }

    applyLayers(T) {
        const list = this.layersAt(T);
        const counts = new Map();
        const used = new Set();
        list.forEach((l, i) => {
            const slot = counts.get(l.name) || 0;
            counts.set(l.name, slot + 1);
            const { key, clip } = this.clip(l.name, slot);
            used.add(key);
            clip.blendOrder = i;
            clip.blendWeight = Math.max(1e-4, Math.min(1, l.weight));
            clip.time = l.t;
        });
        for (const [key, c] of this.pool) if (!used.has(key)) c.blendWeight = 0;
        const sig = [...used].sort().join('|');
        if (sig !== this.signature) { this.resetPose(); this.signature = sig; }
        return list;
    }

    // ---- eyes and lids -----------------------------------------------------------------------------------

    /**
     * Both eyes dart to a world point ([x, y, z] or a Vec3; null looks straight ahead) at game time `at`.
     * Later orders are dropped. `dart` is the seconds the move takes.
     *
     * A big change of look takes a blink with it (LOOK_BLINK degrees or more, measured as the order is given;
     * `blink` true or false says so outright). The lids come down first and the eyes cross behind them, half
     * way in the middle of the lids' shut hold, so the eyes are never seen sweeping all that way wide open. A
     * short dart waits for the lids (`wait`, under a fifth of a second); a long one starts at once and the
     * blink comes when it is half way.
     *
     * Both eyes always look at ONE point (fitLook): the point asked for, or the nearest one on the same line of
     * sight that every eye can reach.
     */
    lookAt(point, { at = this.T, dart = DART, blink = null } = {}) {
        this.looks = this.looks.filter((e) => e.t <= at);
        const last = this.looks[this.looks.length - 1];
        const order = { t: at, point: point ? v3(point) : null, dart: Math.max(1e-3, dart), turn: 0, wait: 0, blink: null, blinksEnd: last ? last.blinksEnd : -Infinity };
        for (const eye of this.eyes) order.turn = Math.max(order.turn, turnDeg(this.lookAngles(eye, at), this.anglesTo(eye, order.point)));
        if (blink ?? order.turn >= LOOK_BLINK) {
            const mid = BLINK.shut + BLINK.hold / 2, half = HALF_WAY * order.dart;
            order.wait = Math.max(0, mid - half);
            order.blink = at + Math.max(0, half - mid);
            order.blinksEnd = Math.max(order.blinksEnd, order.blink + BLINK_LEN);
        }
        this.looks.push(order);
        return this;
    }

    /**
     * One blink starting at game time t (not while still). `eye` names one eye (its side in the rig map) to
     * shut that eye alone while the other stays open: a wink. `hold` is the seconds it stays shut.
     */
    blinkAt(t = this.T, { eye = null, hold = BLINK.hold } = {}) {
        if (eye === null && hold === BLINK.hold) {
            this.blinkTimes.push(t);
            this.blinkTimes.sort((a, b) => a - b);
        } else {
            this.eyeBlinks.push({ t, eye, hold: Math.max(0, hold) });
            this.eyeBlinks.sort((a, b) => a.t - b.t);
        }
        return this;
    }

    /**
     * From game time `at`, no blink or glance starts while `on` ("don't move at all, blinks included").
     * A blink under way finishes (half a second at most) and a glance under way darts back at once, so turn
     * it on half a second before the moment that must be still.
     */
    setStill(on, at = this.T) {
        this.stills = this.stills.filter((e) => e.t <= at);
        this.stills.push({ t: at, on: !!on });
        return this;
    }

    isStill(t) {
        let on = false;
        for (const e of this.stills) { if (e.t <= t) on = e.on; else break; }
        return on;
    }

    stillFrom(a, b) {
        for (const e of this.stills) if (e.on && e.t > a && e.t <= b) return e.t;
        return null;
    }

    /** The automatic glance of slot k, or null: { start, end, yaw, pitch }. */
    glanceIn(k) {
        const A = AUTO, s = this.seed;
        if (!this.autoGlances || k < 0 || hash01(k, 1, s) >= A.glanceShare) return null;
        const start = k * A.glanceSlot + A.glanceFirst + hash01(k, 2, s) * A.glanceSpread;
        if (this.isStill(start)) return null;
        let end = start + A.glanceMin + hash01(k, 3, s) * A.glanceMore;
        const cut = this.stillFrom(start, end);
        if (cut !== null) end = cut;
        const yaw = (hash01(k, 4, s) < 0.5 ? -1 : 1) * (A.glanceYaw[0] + hash01(k, 5, s) * (A.glanceYaw[1] - A.glanceYaw[0]));
        const pitch = (hash01(k, 6, s) < 0.5 ? -1 : 1) * (A.glancePitch[0] + hash01(k, 7, s) * (A.glancePitch[1] - A.glancePitch[0]));
        return { start, end, yaw, pitch };
    }

    /** How far into the glance at T (0 to 1, eased in and out) and its offsets. */
    glanceAt(T) {
        const g = this.glanceIn(Math.floor(T / AUTO.glanceSlot));
        if (!g || T < g.start || T > g.end) return null;
        const e = Math.min(easeOut((T - g.start) / DART), 1 - easeOut((T - (g.end - DART)) / DART));
        return { ...g, e };
    }

    /** The starts of slot k's automatic blinks (none, one, or a double blink). */
    blinksIn(k) {
        const A = AUTO, s = this.seed;
        if (!this.autoBlinks || k < 0) return [];
        const start = k * A.blinkSlot + A.blinkFirst + hash01(k, 11, s) * A.blinkSpread;
        const starts = hash01(k, 12, s) < A.doubleShare ? [start, start + A.doubleGap] : [start];
        const end = starts[starts.length - 1] + BLINK_LEN;
        for (let g = Math.floor((start - A.clear) / A.glanceSlot); g <= Math.floor((end + A.clear) / A.glanceSlot); g++) {
            const gl = this.glanceIn(g);
            if (gl && start < gl.end + A.clear && end > gl.start - A.clear) return [];
        }
        return starts.filter((t) => !this.isStill(t));
    }

    /** How shut both eyes are at T from blinks (0 open, 1 shut): the automatic ones, the ordered ones and the ones that go with a big change of look. */
    blinkValue(T) {
        let b = 0;
        const A = AUTO;
        const k1 = Math.floor(T / A.blinkSlot);
        for (let k = Math.max(0, k1 - 1); k <= k1; k++) for (const t of this.blinksIn(k)) b = Math.max(b, blinkShape(T - t));
        for (const t of this.blinkTimes) {
            if (t > T) break;
            if (T - t <= BLINK_LEN && !this.isStill(t)) b = Math.max(b, blinkShape(T - t));
        }
        for (let i = this.looks.length - 1; i >= 0; i--) {
            const e = this.looks[i];
            if (e.blinksEnd < T) break;         // every blink of this order and the ones before it is over
            if (e.blink !== null && e.blink <= T && !this.isStill(e.blink)) b = Math.max(b, blinkShape(T - e.blink));
        }
        return Math.max(b, this.eyeBlinkValue(T, null));
    }

    /** How shut the blinks ordered for one eye alone make it at T (`side` null: the ones for both eyes that have their own hold). */
    eyeBlinkValue(T, side) {
        let b = 0;
        for (const w of this.eyeBlinks) {
            if (w.t > T) break;
            if (w.eye === side && !this.isStill(w.t)) b = Math.max(b, blinkShape(T - w.t, w.hold));
        }
        return b;
    }

    /** The eyes' own frame in the world now: the middle of the eyes and their mean forward, left and up. */
    pairFrame() {
        const mid = new pc.Vec3(), F = new pc.Vec3(), U = new pc.Vec3(), v = new pc.Vec3();
        for (const eye of this.eyes) {
            const m = eye.parent.getWorldTransform();
            mid.add(eye.node.getPosition());
            F.add(m.transformVector(eye.f, v).normalize());
            U.add(m.transformVector(eye.u, v).normalize());
        }
        mid.mulScalar(1 / Math.max(1, this.eyes.length));
        F.normalize();
        const L = new pc.Vec3().cross(U, F).normalize();
        U.cross(F, L).normalize();
        return { mid, F, L, U };
    }

    /**
     * One look for all the eyes: the yaw and pitch (degrees) that point every eye at ONE point, from where their
     * parents are now. That point is `point` when every eye can turn that far. If not, it is the nearest point
     * the eyes can all reach on the same line of sight from the middle of the eyes: a direction past the limits
     * is brought back to them first (and the eyes then look far along it, side by side), and a point too near is
     * pushed away until the eye that turns most is at its limit. Clamping each eye on its own instead leaves one
     * eye at its limit and the other short of it: two eyes looking at two places, which reads as a broken face.
     * Two eyes also turn in toward each other by no more than their max_converge_deg each (the angle between their
     * two gaze lines stays within the sum): nearer than that a face reads as cross-eyed, so the point is pushed out
     * along the same line until they do. A rig map without that number has no such limit.
     *
     * Returns { angles: Map(eye -> [yaw, pitch]), yaw, pitch, asked_m, looks_m (Infinity: far, side by side),
     * moved (the point was not the one asked for), own (true only if the eyes' rest lines differ so much that
     * no shared far look fits, and each eye was clamped on its own) }. A null point is the rest look.
     */
    fitLook(point) {
        const angles = new Map();
        const eyes = this.eyes;
        if (!point || !eyes.length) {
            for (const eye of eyes) angles.set(eye, [0, 0]);
            return { angles, yaw: 0, pitch: 0, asked_m: null, looks_m: null, moved: false, own: false };
        }
        const { mid, F, L, U } = this.pairFrame();
        const d = new pc.Vec3().sub2(point, mid);
        const dist = d.length();
        if (dist < 1e-6) {
            for (const eye of eyes) angles.set(eye, [0, 0]);
            return { angles, yaw: 0, pitch: 0, asked_m: 0, looks_m: null, moved: true, own: false };
        }
        const maxYaw = Math.min(...eyes.map((e) => e.maxYaw)), maxPitch = Math.min(...eyes.map((e) => e.maxPitch));
        const df = d.dot(F), dl = d.dot(L), du = d.dot(U);
        const yaw0 = Math.atan2(dl, df) * DEG, pitch0 = Math.atan2(du, Math.hypot(df, dl)) * DEG;
        const yaw = clamp(yaw0, -maxYaw, maxYaw), pitch = clamp(pitch0, -maxPitch, maxPitch);
        const cy = Math.cos(yaw / DEG), sy = Math.sin(yaw / DEG), cp = Math.cos(pitch / DEG), sp = Math.sin(pitch / DEG);
        const D = new pc.Vec3(
            cp * cy * F.x + cp * sy * L.x + sp * U.x, cp * cy * F.y + cp * sy * L.y + sp * U.y, cp * cy * F.z + cp * sy * L.z + sp * U.z);
        // each eye's place and the look's line in its parent's own axes, worked out once
        const local = eyes.map((eye) => {
            const inv = new pc.Mat4().copy(eye.parent.getWorldTransform()).invert();
            return { eye, from: inv.transformVector(new pc.Vec3().sub2(mid, eye.node.getPosition()), new pc.Vec3()), dir: inv.transformVector(D, new pc.Vec3()) };
        });
        const v = new pc.Vec3();
        // the eyes' angles to the point 1 / inv metres along the line (inv 0: infinitely far, the eyes side by side)
        const at = (inv) => local.map(({ eye, from, dir }) => {
            v.copy(from).mulScalar(inv).add(dir);
            const f = v.dot(eye.f), l = v.dot(eye.l), u = v.dot(eye.u);
            return [Math.atan2(l, f) * DEG, Math.atan2(u, Math.hypot(f, l)) * DEG];
        });
        const fits = (list) => list.every(([y, p], i) => Math.abs(y) <= eyes[i].maxYaw + FIT_EPS && Math.abs(p) <= eyes[i].maxPitch + FIT_EPS);
        // how far the eyes turn in toward each other for that point: the angle between each two gaze lines, against
        // what the two eyes' max_converge_deg allow together (far away the lines run side by side: no turn at all)
        const off = eyes.map((eye) => new pc.Vec3().sub2(mid, eye.node.getPosition()));
        const a = new pc.Vec3(), b = new pc.Vec3();
        const between = (inv, i, j) => {
            a.copy(off[i]).mulScalar(inv).add(D); b.copy(off[j]).mulScalar(inv).add(D);
            return Math.acos(clamp(a.dot(b) / (a.length() * b.length()), -1, 1)) * DEG;
        };
        const turnsIn = (inv) => {
            for (let i = 0; i < eyes.length; i++) for (let j = i + 1; j < eyes.length; j++) {
                const most = eyes[i].maxConverge + eyes[j].maxConverge;
                if (most < Infinity && between(inv, i, j) > most + FIT_EPS) return false;
            }
            return true;
        };
        const fitsAt = (k) => fits(at(k)) && turnsIn(k);
        let inv = 1 / dist, list = at(inv), own = false;
        if (!fitsAt(inv)) {
            if (fits(at(0))) {
                let lo = 0, hi = inv;
                for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (fitsAt(m)) lo = m; else hi = m; }
                inv = lo; list = at(lo);
            } else own = true;      // no shared look fits: each eye stops at its own limits
        }
        list.forEach(([y, p], i) => angles.set(eyes[i], [clamp(y, -eyes[i].maxYaw, eyes[i].maxYaw), clamp(p, -eyes[i].maxPitch, eyes[i].maxPitch)]));
        return { angles, yaw, pitch, asked_m: dist, looks_m: inv > 0 ? 1 / inv : Infinity, moved: own || yaw !== yaw0 || pitch !== pitch0 || inv < (1 / dist) * (1 - 1e-9), own };
    }

    /** Yaw and pitch (degrees) that point an eye at a world point together with the other eyes (fitLook). */
    anglesTo(eye, point) {
        if (!point) return [0, 0];
        return this.fitLook(point).angles.get(eye) ?? [0, 0];
    }

    /** Where an eye looks at T from the look orders alone (darts eased), as [yaw, pitch]. */
    lookAngles(eye, T, upTo = this.looks.length - 1, depth = 0) {
        let k = -1;
        for (let i = Math.min(upTo, this.looks.length - 1); i >= 0; i--) if (this.looks[i].t <= T) { k = i; break; }
        if (k < 0) return [0, 0];
        const e = this.looks[k];
        const start = e.t + e.wait;             // a dart that takes a blink with it waits for the lids
        if (T < start) return this.lookAngles(eye, T, k - 1, depth);
        const to = this.anglesTo(eye, e.point);
        const w = easeOut((T - start) / e.dart);
        if (w >= 1) return to;
        const from = depth < 4 ? this.lookAngles(eye, start, k - 1, depth + 1) : [0, 0];
        return [from[0] + (to[0] - from[0]) * w, from[1] + (to[1] - from[1]) * w];
    }

    aimEyes(T, blink) {
        const glance = this.glanceAt(T);
        this.now.glance = glance ? { yaw: glance.yaw * glance.e, pitch: glance.pitch * glance.e } : null;
        const looks = this.eyes.map((eye) => this.lookAngles(eye, T));
        // a glance turns every eye by the same amount, cut short where any eye would pass a limit, so the eyes
        // go on looking at one place
        let gy = 0, gp = 0;
        if (glance) {
            gy = glance.yaw * glance.e; gp = glance.pitch * glance.e;
            this.eyes.forEach((eye, i) => {
                gy = clamp(gy, -eye.maxYaw - looks[i][0], eye.maxYaw - looks[i][0]);
                gp = clamp(gp, -eye.maxPitch - looks[i][1], eye.maxPitch - looks[i][1]);
            });
        }
        this.eyes.forEach((eye, i) => {
            const yaw = looks[i][0] + gy, pitch = looks[i][1] + gp;
            tmpQ1.setFromAxisAngle(eye.u, yaw);
            tmpQ2.setFromAxisAngle(eye.l, -pitch);
            tmpQ3.mul2(tmpQ1, tmpQ2).mul(eye.restR);
            eye.node.setLocalRotation(tmpQ3);
            const shut = Math.max(blink, this.eyeBlinkValue(T, eye.side));     // both eyes' blinks, or this eye's own
            const [restUpper, restLower] = lidRest(eye.cfg, pitch);            // where the eye's pitch puts the lids
            const lids = {};
            for (const lid of eye.lids) {
                const qClip = lid.node.getLocalRotation().clone();
                const aClip = twistDeg(tmpQ1.copy(lid.restR).invert().mul(qClip), lid.axis);
                const rest = (lid.which === 'upper_lid' ? restUpper : restLower) * lid.s;
                const a = aClip + rest;
                const final = a + shut * (lid.shut - a);
                tmpQ2.setFromAxisAngle(lid.axis, final - aClip);
                lid.node.setLocalRotation(qClip.mul(tmpQ2));
                lids[lid.which] = { clip: aClip, rest, angle: final };
            }
            this.now.eyes[eye.side] = { yaw, pitch, blink: shut, lids };
        });
    }

    /**
     * The catchlight's and the lid shade's numbers: the rig map's `wet_eye` over WET_EYE, with `over` on top (the
     * wet-eye check draws each pose with and without them). No argument puts the rig map's own back.
     */
    wetLook(over = null) {
        const w = this.wet;
        if (!w) return null;
        const look = w.look = { ...w.base, ...(over || {}) };
        const rad = Math.PI / 180;
        w.lid[2] = look.shade_deg * rad;
        w.lid[3] = look.shade_strength;
        w.glint.set([Math.cos(look.glint_inner_deg * rad), Math.cos(look.glint_outer_deg * rad), look.glint_strength, look.glint_slide]);
        for (const mi of this.glass.render.meshInstances) mi.setParameter('wetEyeValue', look.glint_value);
        return look;
    }

    /**
     * Sets the corneas' numbers for the picture about to be drawn: each eye's middle, its socket's forward and up
     * and the catchlight's place (all in world space), and how far up each upper lid's edge is (radians above the
     * socket's forward, round the lid's hinge). An eye without an upper lid gets no shade. The corneas of the
     * first two eyes are served (a third eye's cornea would take the nearer one's numbers).
     */
    wetEyes() {
        const w = this.wet;
        if (!w) return;
        const rad = Math.PI / 180, follow = w.look.glint_follow;
        const tu = Math.tan(w.look.glint_up_deg * rad), ts = Math.tan((w.look.glint_side_deg || 0) * rad);
        for (let i = 0; i < 2; i++) {
            const eye = this.eyes[i] ?? this.eyes[0];
            const m = eye.parent.getWorldTransform();
            const c = eye.node.getPosition();
            w.vec['wetEyeC' + i].set([c.x, c.y, c.z]);
            const f = m.transformVector(eye.f, tmpV).normalize();
            const F = w.vec['wetEyeF' + i];
            F.set([f.x, f.y, f.z]);
            const u = m.transformVector(eye.u, tmpV).normalize();
            const U = w.vec['wetEyeU' + i];
            U.set([u.x, u.y, u.z]);
            // the catchlight's place: the socket's forward (taken `follow` of the way to where the eyeball points
            // now: 0 leaves it with the socket), then up, and across to the socket's own left (up x forward)
            const n = eye.node.getWorldTransform().transformVector(eye.fNode, tmpV).normalize();
            const b = [F[0] + (n.x - F[0]) * follow, F[1] + (n.y - F[1]) * follow, F[2] + (n.z - F[2]) * follow];
            const len = Math.hypot(b[0], b[1], b[2]) || 1;
            const side = [U[1] * F[2] - U[2] * F[1], U[2] * F[0] - U[0] * F[2], U[0] * F[1] - U[1] * F[0]];
            const g = w.vec['wetEyeG' + i];
            for (let k = 0; k < 3; k++) g[k] = b[k] / len + U[k] * tu + side[k] * ts;
            const gl = Math.hypot(g[0], g[1], g[2]) || 1;
            for (let k = 0; k < 3; k++) g[k] /= gl;
            const lid = this.now.eyes[eye.side]?.lids?.upper_lid;
            const has = eye.lids.some((l) => l.which === 'upper_lid') && eye.cfg.upper_open_deg !== undefined;
            w.lid[i] = has ? (eye.cfg.upper_open_deg + (w.look.lid_edge_deg ?? 0) - (lid ? lid.angle : 0)) * rad : 9;
        }
    }

    // ---- each frame --------------------------------------------------------------------------------------

    /** Poses the Gearling for game time T (seconds). */
    update(T) {
        this.T = T;
        const list = this.applyLayers(T);
        for (const eye of this.eyes) {
            eye.node.setLocalRotation(eye.restR);
            for (const lid of eye.lids) lid.node.setLocalRotation(lid.restR);
        }
        if (list.length) this.evaluator.update(0);
        const blink = this.blinkValue(T);
        this.now.blink = blink;
        this.now.layers = list;
        this.aimEyes(T, blink);
    }

    /** What it is doing now, for reports. */
    state() {
        const r = (x) => Math.round(x * 1000) / 1000;
        return {
            T: r(this.T), still: this.isStill(this.T), autoBlinks: this.autoBlinks, autoGlances: this.autoGlances,
            layers: (this.now.layers || []).map((l) => ({ name: l.name, t: r(l.t), weight: r(l.weight) })),
            blink: r(this.now.blink), glance: this.now.glance && { yaw: r(this.now.glance.yaw), pitch: r(this.now.glance.pitch) },
            eyes: Object.fromEntries(Object.entries(this.now.eyes).map(([k, e]) => [k, { yaw: r(e.yaw), pitch: r(e.pitch), blink: r(e.blink), lids: Object.fromEntries(Object.entries(e.lids).map(([w, v]) => [w, { clip: r(v.clip), angle: r(v.angle) }])) }]))
        };
    }

    /** Curve targets the binder could not find ("node.property"). */
    get unbound() { return [...new Set(this.binder.unbound)]; }

    destroy() {
        if (this.wet) this.app.off('prerender', this.wet.tick);
        this.evaluator.removeClips?.();
        this.pool.clear();
        this.entity.destroy();
    }
}
