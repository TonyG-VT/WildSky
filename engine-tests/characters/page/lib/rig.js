// The engine side of a character: its file loaded once as a container, copies made from it, its clips
// played by the engine's own evaluator at times the proof sets (never the engine's clock), and its skin
// computed on the CPU from the engine's own bone matrices for the measures.
import * as pc from 'playcanvas';
import { AnimBinder, AnimClip, AnimEvaluator, AnimTrack, DefaultAnimBinder } from 'playcanvas';
import { skinData } from './gltf.js';

export function loadContainer(app, url, name) {
    return new Promise((resolve, reject) => {
        app.assets.loadFromUrlAndFilename(url, name, 'container', (err, asset) => {
            if (err || !asset) { reject(new Error(`${url}: ${String(err ?? 'nothing came back')}`)); return; }
            const resource = asset.resource;
            const tracks = new Map();
            for (const a of resource.animations ?? []) tracks.set(a.resource.name, a.resource);
            resolve({ url, asset, resource, tracks });
        });
    });
}

/**
 * The engine's binder, with one change: after the evaluator writes the joints, each moved node is told
 * through the engine's public call that it moved (Riverheart's src/actors/clips.ts, the same reason).
 */
class Binder extends DefaultAnimBinder {
    constructor(root) { super(root); this.moved = []; this.unbound = []; }
    resolve(path) {
        const key = AnimBinder.encode(path.entityPath, path.component, path.propertyPath);
        const known = this.targetCache[key];
        if (known) return known;
        const node = this.findNode(path);
        if (!node) { this.unbound.push(path.entityPath[path.entityPath.length - 1] + '.' + path.propertyPath[0]); return null; }
        const handler = this.handlers[path.propertyPath[0]];
        const target = handler ? handler(node) : null;
        if (!target) { this.unbound.push(node.name + '.' + path.propertyPath[0]); return null; }
        this.targetCache[key] = target;
        if (!this.moved.includes(node)) this.moved.push(node);
        return target;
    }
    unresolve() {}
    update() { for (const n of this.moved) n.setLocalPosition(n.getLocalPosition()); }
}

/**
 * The engine's evaluator with one change: a joint no clip in play wrote this update is left alone. The
 * engine's own update sets every target it has ever bound to its last value on every update, so after a
 * clip that moved a joint stops, a track that doesn't cover that joint (a lean track, a finger mask, a
 * shared clip) leaves the old value on it. The set and blend sums are the engine's own (AnimBlend).
 */
class Evaluator extends AnimEvaluator {
    update(deltaTime, outputAnimation = true) {
        const clips = this._clips;
        const order = clips.map((c, i) => i);
        for (let i = 0; i < order.length - 1; ++i) for (let j = i + 1; j < order.length; ++j) {
            if (clips[order[j]].blendOrder < clips[order[i]].blendOrder) { const t = order[i]; order[i] = order[j]; order[j] = t; }
        }
        for (let i = 0; i < order.length; ++i) {
            const index = order[i];
            const clip = clips[index];
            const w = clip.blendWeight;
            if (w > 0) clip._update(deltaTime);
            if (!outputAnimation) break;
            if (w <= 0) continue;
            const inputs = this._inputs[index], outputs = this._outputs[index];
            for (let j = 0; j < inputs.length; ++j) {
                const input = inputs[j], output = outputs[j];
                if (w >= 1 || output.blendCounter === 0) setValue(output.value, input, output.target.type);
                else blendValue(output.value, input, w, output.target.type);
                output.blendCounter++;
            }
        }
        for (const path in this._targets) {
            const target = this._targets[path];
            if (target.blendCounter === 0) continue;   // the one change: nothing in play wrote it
            target.target.set(target.value);
            target.blendCounter = 0;
        }
        this._binder.update(deltaTime);
    }
}

function setValue(a, b, type) {
    if (type === 'quaternion') {
        let l = b[0] * b[0] + b[1] * b[1] + b[2] * b[2] + b[3] * b[3];
        l = l > 0 ? 1 / Math.sqrt(l) : l;
        for (let i = 0; i < a.length; ++i) a[i] = b[i] * l;
    } else for (let i = 0; i < a.length; ++i) a[i] = b[i];
}
function blendValue(a, b, t, type) {
    const it = 1 - t;
    if (type === 'quaternion') {
        let tt = t;
        if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) tt = -t;
        for (let i = 0; i < a.length; ++i) a[i] = a[i] * it + b[i] * tt;
        let l = a[0] * a[0] + a[1] * a[1] + a[2] * a[2] + a[3] * a[3];
        if (l > 0) { l = 1 / Math.sqrt(l); for (let i = 0; i < a.length; ++i) a[i] *= l; }
    } else for (let i = 0; i < a.length; ++i) a[i] = a[i] * it + b[i] * t;
}

/** A track holding only the curves whose joint passes `keep(jointName, property)`. */
export function filterTrack(track, keep, name = track.name + '~') {
    const curves = track.curves.filter((c) => {
        const p = c.paths[0];
        return keep(p.entityPath[p.entityPath.length - 1], p.propertyPath[0]);
    });
    return new AnimTrack(name, track.duration, track.inputs, track.outputs, curves);
}

/**
 * The same track without the curves that hold one value for the whole clip when that value is the joint's
 * rest value (most translations and every scale): the evaluator then skips them, and the joints keep their
 * rest values, which are what those curves would write. Returns the track and how many curves it dropped.
 */
export function stripRest(track, rest, tol = 1e-6) {
    const outputs = track.outputs;
    const keep = [];
    let dropped = 0;
    for (const c of track.curves) {
        const out = outputs[c.output];
        const n = out.components, d = out.data;
        let constant = true;
        for (let i = n; i < d.length && constant; i++) if (Math.abs(d[i] - d[i % n]) > tol) constant = false;
        let atRest = constant;
        if (constant) {
            for (const p of c.paths) {
                const r = rest.get(p.entityPath[p.entityPath.length - 1]);
                if (!r) { atRest = false; break; }
                const prop = p.propertyPath[0];
                const v = prop === 'localPosition' ? [r.p.x, r.p.y, r.p.z] : prop === 'localScale' ? [r.s.x, r.s.y, r.s.z] : prop === 'localRotation' ? [r.r.x, r.r.y, r.r.z, r.r.w] : null;
                if (!v) { atRest = false; break; }
                const same = v.every((x, i) => Math.abs(x - d[i]) <= tol);
                const flipped = prop === 'localRotation' && v.every((x, i) => Math.abs(-x - d[i]) <= tol);
                if (!same && !flipped) { atRest = false; break; }
            }
        }
        if (atRest) dropped++; else keep.push(c);
    }
    return { track: new AnimTrack(track.name, track.duration, track.inputs, track.outputs, keep), dropped, kept: keep.length };
}

export const FINGERS = ['Thumb', 'Index', 'Mid', 'Ring', 'Pinky'];
export const fingerJoints = (side) => FINGERS.flatMap((f) => [1, 2, 3].map((k) => `${side}_${f}${k}`));

export class Character {
    /**
     * @param {pc.AppBase} app
     * @param {{resource: pc.ContainerResource, tracks: Map<string, AnimTrack>}} container
     * @param {object} glb the file read by gltf.js (for the skin data)
     */
    constructor(app, container, glb, label) {
        this.app = app;
        this.label = label;
        this.container = container;
        this.glb = glb;
        this.root = new pc.Entity(label);
        this.model = container.resource.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        this.root.addChild(this.model);
        app.root.addChild(this.root);
        const renders = this.model.findComponents('render');
        this.meshInstances = renders.flatMap((r) => r.meshInstances);
        this.mi = this.meshInstances.find((m) => m.skinInstance);
        if (!this.mi) throw new Error(`${label}: no skinned mesh instance`);
        this.skinInstance = this.mi.skinInstance;
        this.nodes = new Map();
        const walk = (n) => { this.nodes.set(n.name, n); n.children.forEach(walk); };
        walk(this.model);
        this.armature = this.need('Armature');
        this.sd = skinData(glb);
        this.jointNodes = this.sd.jointNames.map((n) => this.need(n));
        this.evaluator = new Evaluator(new Binder(this.model));
        this.clips = new Map();
        this.tracks = new Map(container.tracks);
        this.cpu = new Float32Array(this.sd.count * 3);
        this.cpuN = new Float32Array(this.sd.count * 3);
        this.palette = new Float64Array(this.sd.jointNames.length * 12);
        this.rest = new Map();
        for (const [name, n] of this.nodes) this.rest.set(name, { p: n.getLocalPosition().clone(), r: n.getLocalRotation().clone(), s: n.getLocalScale().clone() });
    }

    need(name) {
        const n = this.nodes.get(name);
        if (!n) throw new Error(`${this.label}: no part named ${name}`);
        return n;
    }

    /**
     * Keeps, beside each track, a lean copy without its rest-valued constant curves (stripRest). A pose with
     * one clip plays the lean copy (the joints it leaves alone are put back to rest whenever the clips in play
     * change); a pose that blends clips plays the full tracks, so every joint any of them moves is blended.
     */
    lean() {
        let dropped = 0, kept = 0;
        this.leanTracks = new Map();
        for (const [name, t] of this.tracks) {
            const s = stripRest(t, this.rest);
            this.leanTracks.set(name, s.track);
            dropped += s.dropped; kept += s.kept;
        }
        this.leanCounts = { dropped, kept };
        return this.leanCounts;
    }

    /** Adds a track the character can play (a shared or masked one). */
    addTrack(track) { this.tracks.set(track.name, track); if (this.leanTracks) this.leanTracks.delete(track.name); }

    clip(name, lean = false) {
        const key = lean ? name + '\u0000lean' : name;
        let c = this.clips.get(key);
        if (!c) {
            let track = lean ? this.leanTracks?.get(name) : null;
            if (lean && !track) {   // a track added after lean(): make its lean copy now
                track = stripRest(this.tracks.get(name), this.rest).track;
                this.leanTracks.set(name, track);
            }
            track = track || this.tracks.get(name);
            if (!track) throw new Error(`${this.label}: no clip ${name}`);
            c = new AnimClip(track, 0, 1, false, false);
            c.blendWeight = 0;
            this.evaluator.addClip(c);
            this.clips.set(key, c);
        }
        return c;
    }

    /** Puts every joint back to the file's rest values (what no curve sets keeps these). */
    resetPose() {
        for (const [name, v] of this.rest) {
            const n = this.nodes.get(name);
            n.setLocalPosition(v.p); n.setLocalRotation(v.r); n.setLocalScale(v.s);
        }
    }

    /**
     * Poses the character: `layers` in order, each {clip, time, weight}. The first sets every joint it
     * has; each later one blends toward its own values by its weight (the engine's evaluator rules).
     */
    pose(layers) {
        const lean = !!this.leanTracks && layers.length === 1;
        const sig = (lean ? 'L:' : 'F:') + layers.map((l) => l.clip).join('|');
        // a lean track leaves the joints it doesn't move alone, so they go back to rest first, every pose: any
        // change made to them after the last pose (an IK turn) would otherwise carry into this one
        if (lean || sig !== this.lastSig) { this.resetPose(); this.lastSig = sig; }
        for (const c of this.clips.values()) c.blendWeight = 0;
        layers.forEach((l, i) => {
            const c = this.clip(l.clip, lean);
            c.blendOrder = i;
            c.blendWeight = i === 0 ? 1 : Math.max(1e-4, Math.min(1, l.weight ?? 1));
            c.time = Math.max(0, Math.min(l.time, c.track.duration));
        });
        this.evaluator.update(0);
    }

    get unbound() { return this.evaluator._binder.unbound; }

    /** The engine's world matrix of a joint, as doubles. */
    world(name) { return Float64Array.from(this.need(name).getWorldTransform().data); }
    pos(name) { const p = this.need(name).getPosition(); return [p.x, p.y, p.z]; }
    rot(name) { const q = this.need(name).getRotation(); return [q.x, q.y, q.z, q.w]; }

    /** The skin palette exactly as the engine would build it: each bone's world matrix times its inverse bind matrix. */
    computePalette() {
        const ibm = this.sd.ibm, P = this.palette;
        for (let j = 0; j < this.jointNodes.length; j++) {
            const w = this.jointNodes[j].getWorldTransform().data;
            const o = j * 16;
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 4; c++) {
                    P[j * 12 + r * 4 + c] = w[r] * ibm[o + c * 4] + w[4 + r] * ibm[o + c * 4 + 1] + w[8 + r] * ibm[o + c * 4 + 2] + w[12 + r] * ibm[o + c * 4 + 3];
                }
            }
        }
        return P;
    }

    /** CPU skinning (linear blend, the engine's own sum) of every vertex, or of a list of vertex indices. */
    skin(list = null, withNormals = false) {
        const P = this.computePalette();
        const { pos, nrm, joints, weights } = this.sd;
        const out = this.cpu, outN = this.cpuN;
        const n = list ? list.length : this.sd.count;
        for (let k = 0; k < n; k++) {
            const v = list ? list[k] : k;
            const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
            let ox = 0, oy = 0, oz = 0, nx = 0, ny = 0, nz = 0;
            for (let i = 0; i < 4; i++) {
                const w = weights[v * 4 + i];
                if (w === 0) continue;
                const b = joints[v * 4 + i] * 12;
                ox += w * (P[b] * x + P[b + 1] * y + P[b + 2] * z + P[b + 3]);
                oy += w * (P[b + 4] * x + P[b + 5] * y + P[b + 6] * z + P[b + 7]);
                oz += w * (P[b + 8] * x + P[b + 9] * y + P[b + 10] * z + P[b + 11]);
                if (withNormals) {
                    const a = nrm[v * 3], bb = nrm[v * 3 + 1], c = nrm[v * 3 + 2];
                    nx += w * (P[b] * a + P[b + 1] * bb + P[b + 2] * c);
                    ny += w * (P[b + 4] * a + P[b + 5] * bb + P[b + 6] * c);
                    nz += w * (P[b + 8] * a + P[b + 9] * bb + P[b + 10] * c);
                }
            }
            out[v * 3] = ox; out[v * 3 + 1] = oy; out[v * 3 + 2] = oz;
            if (withNormals) { const l = Math.hypot(nx, ny, nz) || 1; outN[v * 3] = nx / l; outN[v * 3 + 1] = ny / l; outN[v * 3 + 2] = nz / l; }
        }
        return out;
    }

    /** Vertices whose weights on the named joints add up to at least `share`. */
    verticesOn(jointNames, share = 0.5) {
        const set = new Set(jointNames.map((n) => this.sd.jointNames.indexOf(n)).filter((i) => i >= 0));
        const { joints, weights, count } = this.sd;
        const out = [];
        for (let v = 0; v < count; v++) {
            let s = 0;
            for (let i = 0; i < 4; i++) if (set.has(joints[v * 4 + i])) s += weights[v * 4 + i];
            if (s >= share) out.push(v);
        }
        return Int32Array.from(out);
    }

    /** The rest-pose (bind) position of a vertex in the file's mesh space (the file's mesh is at full size). */
    bindPos(v) { const p = this.sd.pos; return [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]; }

    setMaterial(material) {
        if (!this.savedMaterial) this.savedMaterial = this.mi.material;
        this.mi.material = material || this.savedMaterial;
    }
}
