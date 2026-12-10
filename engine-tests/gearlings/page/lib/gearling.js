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

/** Blink timing in seconds: shut, held shut, open again. */
export const BLINK = Object.freeze({ shut: 0.07, hold: 0.03, open: 0.13 });
const BLINK_LEN = BLINK.shut + BLINK.hold + BLINK.open;

/**
 * The automatic blinks and glances. Each slot of `slot` seconds holds at most one (a blink may be a double
 * one); where it starts in the slot and how it looks come from a hash. The numbers are this page's choices,
 * kept apart so the game can set its own.
 */
export const AUTO = Object.freeze({
    blinkSlot: 3.2, blinkFirst: 0.4, blinkSpread: 2.2, doubleShare: 0.15, doubleGap: 0.45,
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
        // (any lies over a black pupil as a grey veil) and mirrors a quarter of the sky; the lights' own
        // highlights stay whole.
        const glass = rig.meshes?.glass && this.nodes.get(rig.meshes.glass);
        if (glass?.render) {
            glass.render.castShadows = false;
            for (const mi of glass.render.meshInstances) {
                mi.material.opacityFadesSpecular = false;
                mi.material.diffuse.set(0, 0, 0);
                mi.material.reflectivity = 0.25;
                mi.material.update();
            }
        }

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
                maxYaw: e.max_yaw_deg ?? 30, maxPitch: e.max_pitch_deg ?? 20, follow: e.lid_follow ?? 0, lids: []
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
     * short dart waits for the lids (`wait`, under a tenth of a second); a long one starts at once and the
     * blink comes when it is half way.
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
     * A blink under way finishes (0.23 s at most) and a glance under way darts back at once, so turn it on
     * a quarter of a second before the moment that must be still.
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

    /** Yaw and pitch (degrees) that point an eye at a world point, from where its parent is now. */
    anglesTo(eye, point) {
        if (!point) return [0, 0];
        tmpM.copy(eye.parent.getWorldTransform()).invert();
        tmpV.sub2(point, eye.node.getPosition());
        tmpM.transformVector(tmpV, tmpV);
        if (tmpV.lengthSq() < 1e-12) return [0, 0];
        tmpV.normalize();
        const df = tmpV.dot(eye.f), dl = tmpV.dot(eye.l), du = tmpV.dot(eye.u);
        return [clamp(Math.atan2(dl, df) * DEG, -eye.maxYaw, eye.maxYaw), clamp(Math.atan2(du, Math.hypot(df, dl)) * DEG, -eye.maxPitch, eye.maxPitch)];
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
        for (const eye of this.eyes) {
            let [yaw, pitch] = this.lookAngles(eye, T);
            if (glance) {
                yaw = clamp(yaw + glance.yaw * glance.e, -eye.maxYaw, eye.maxYaw);
                pitch = clamp(pitch + glance.pitch * glance.e, -eye.maxPitch, eye.maxPitch);
            }
            tmpQ1.setFromAxisAngle(eye.u, yaw);
            tmpQ2.setFromAxisAngle(eye.l, -pitch);
            tmpQ3.mul2(tmpQ1, tmpQ2).mul(eye.restR);
            eye.node.setLocalRotation(tmpQ3);
            const shut = Math.max(blink, this.eyeBlinkValue(T, eye.side));     // both eyes' blinks, or this eye's own
            const lids = {};
            for (const lid of eye.lids) {
                const qClip = lid.node.getLocalRotation().clone();
                const aClip = twistDeg(tmpQ1.copy(lid.restR).invert().mul(qClip), lid.axis);
                const a = aClip - eye.follow * pitch * lid.s;
                const final = a + shut * (lid.shut - a);
                tmpQ2.setFromAxisAngle(lid.axis, final - aClip);
                lid.node.setLocalRotation(qClip.mul(tmpQ2));
                lids[lid.which] = { clip: aClip, angle: final };
            }
            this.now.eyes[eye.side] = { yaw, pitch, blink: shut, lids };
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
        this.evaluator.removeClips?.();
        this.pool.clear();
        this.entity.destroy();
    }
}
