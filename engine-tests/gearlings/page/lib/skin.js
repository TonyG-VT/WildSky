// CPU skinning of everything a Gearling draws: each skinned mesh's bind positions plus its morph deltas times
// their weights, moved by its joints (joint world x inverse bind matrix, the engine's own palette). It runs
// from the engine's live joints and morph weights (what is drawn now) or from the file's own pose (glb.js),
// for the block check, the working size and the culling box.
import * as M from './m.js';

/** The drawn, skinned meshes of a file: every node with both a mesh and a skin (a collision mesh has no skin). */
export function skinnedParts(gltf) {
    const parts = [];
    for (const n of gltf.nodes) {
        if (n.mesh === undefined || n.skin === undefined) continue;
        const sk = gltf.skin(n.skin);
        const prims = gltf.json.meshes[n.mesh].primitives.map((p, i) => gltf.primitive(n.mesh, i));
        parts.push({ node: n.index, name: n.name, jointNodes: sk.joints, jointNames: sk.names, ibm: sk.ibm, prims, targetNames: gltf.targetNames(n.mesh) });
    }
    return parts;
}

/** Each joint's palette matrix: frame x joint world x inverse bind. */
function palette(part, jointWorld, frame) {
    const n = part.jointNames.length;
    const P = new Float64Array(n * 16);
    for (let j = 0; j < n; j++) {
        const ibm = part.ibm ? part.ibm.subarray(j * 16, j * 16 + 16) : M.mat4Identity();
        P.set(M.mat4Mul(frame, M.mat4Mul(jointWorld(part, j), ibm)), j * 16);
    }
    return P;
}

/**
 * Skins every part. `jointWorld(part, j)` gives joint j's world matrix, `weightsOf(part, primIndex)` the
 * morph weights in play, `frameOf(part)` the matrix taking world positions into the frame wanted (the
 * root's, or the mesh node's own). Returns one entry per primitive with its positions.
 */
export function skinParts(parts, jointWorld, weightsOf, frameOf) {
    const out = [];
    for (const part of parts) {
        const P = palette(part, jointWorld, frameOf(part));
        part.prims.forEach((prim, pi) => {
            const w = weightsOf(part, pi) || [];
            const { pos, count, joints, weights, targets } = prim;
            const res = new Float64Array(count * 3);
            for (let v = 0; v < count; v++) {
                let x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
                for (let k = 0; k < targets.length; k++) {
                    const d = targets[k], wk = w[k] || 0;
                    if (!d || wk === 0) continue;
                    x += wk * d[v * 3]; y += wk * d[v * 3 + 1]; z += wk * d[v * 3 + 2];
                }
                let ox = 0, oy = 0, oz = 0;
                for (let i = 0; i < 4; i++) {
                    const wi = weights[v * 4 + i];
                    if (!wi) continue;
                    const b = joints[v * 4 + i] * 16;
                    ox += wi * (P[b] * x + P[b + 4] * y + P[b + 8] * z + P[b + 12]);
                    oy += wi * (P[b + 1] * x + P[b + 5] * y + P[b + 9] * z + P[b + 13]);
                    oz += wi * (P[b + 2] * x + P[b + 6] * y + P[b + 10] * z + P[b + 14]);
                }
                res[v * 3] = ox; res[v * 3 + 1] = oy; res[v * 3 + 2] = oz;
            }
            out.push({ part: part.name, prim: pi, pos: res, count, joints, weights, jointNames: part.jointNames });
        });
    }
    return out;
}

/** Skins from the engine: the Gearling's live joint matrices and morph weights, in the root's frame. */
export function skinEngine(gearling, parts, frame = 'root') {
    const rootInv = M.mat4Invert(Float64Array.from(gearling.root.getWorldTransform().data));
    const cache = new Map();
    const jw = (part, j) => {
        const name = part.jointNames[j];
        if (!cache.has(name)) cache.set(name, Float64Array.from(gearling.need(name).getWorldTransform().data));
        return cache.get(name);
    };
    const weightsOf = (part, pi) => {
        const mi = gearling.meshInstancesOf(part.name)[pi];
        const morph = mi && mi.morphInstance;
        if (!morph) return [];
        return part.targetNames.length ? part.targetNames.map((n, k) => morph.getWeight(k)) : morph._weights ? Array.from(morph._weights) : [];
    };
    const frameOf = (part) => (frame === 'node' ? M.mat4Invert(Float64Array.from(gearling.need(part.name).getWorldTransform().data)) : rootInv);
    return skinParts(parts, jw, weightsOf, frameOf);
}

/** Skins from the file's own pose (gltf.pose(clip, t)), in the root's frame or each mesh node's own. */
export function skinFile(gltf, parts, pose, rootIndex, frame = 'root') {
    const rootInv = M.mat4Invert(pose.world[rootIndex]);
    const jw = (part, j) => pose.world[part.jointNodes[j]];
    const weightsOf = (part) => pose.weights.get(part.node) || [];
    const frameOf = (part) => (frame === 'node' ? M.mat4Invert(pose.world[part.node]) : rootInv);
    return skinParts(parts, jw, weightsOf, frameOf);
}

/** The box around skinned positions: { min, max, size, centre }. */
export function boxOf(list) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const e of list) {
        const p = e.pos;
        for (let v = 0; v < e.count; v++) for (let c = 0; c < 3; c++) {
            const x = p[v * 3 + c];
            if (x < min[c]) min[c] = x;
            if (x > max[c]) max[c] = x;
        }
    }
    return { min, max, size: [0, 1, 2].map((c) => max[c] - min[c]), centre: [0, 1, 2].map((c) => (max[c] + min[c]) / 2) };
}

/** The joint that carries most of a vertex. */
function mainJoint(e, v) {
    let best = -1, bw = -1;
    for (let i = 0; i < 4; i++) if (e.weights[v * 4 + i] > bw) { bw = e.weights[v * 4 + i]; best = e.joints[v * 4 + i]; }
    return e.jointNames[best] ?? `joint ${best}`;
}

/**
 * Everything outside the box {min, max} by more than `tol` metres: how many vertices, and the worst ones
 * grouped by the joint that carries them (the part to fix), with how far out and on which side.
 */
export function pokes(list, box, tol = 0.002) {
    const byJoint = new Map();
    let count = 0, worst = 0;
    const sides = ['x-', 'y-', 'z-', 'x+', 'y+', 'z+'];
    for (const e of list) {
        for (let v = 0; v < e.count; v++) {
            let out = 0, side = '';
            for (let c = 0; c < 3; c++) {
                const x = e.pos[v * 3 + c];
                const lo = box.min[c] - x, hi = x - box.max[c];
                if (lo > out) { out = lo; side = sides[c]; }
                if (hi > out) { out = hi; side = sides[c + 3]; }
            }
            if (out <= tol) continue;
            count++;
            worst = Math.max(worst, out);
            const j = mainJoint(e, v);
            const g = byJoint.get(j) || { joint: j, mesh: e.part, vertices: 0, worst_mm: 0, side: '', at: null };
            g.vertices++;
            if (out * 1000 > g.worst_mm) { g.worst_mm = M.round(out * 1000, 2); g.side = side; g.at = [0, 1, 2].map((c) => M.round(e.pos[v * 3 + c], 4)); }
            byJoint.set(j, g);
        }
    }
    return { count, worst_mm: M.round(worst * 1000, 2), parts: [...byJoint.values()].sort((a, b) => b.worst_mm - a.worst_mm).slice(0, 20) };
}

/** How many vertices fall outside a box by more than tol, and the worst (for the culling-box check). */
export function outside(list, box, tol = 0) {
    let count = 0, worst = 0;
    for (const e of list) for (let v = 0; v < e.count; v++) {
        for (let c = 0; c < 3; c++) {
            const x = e.pos[v * 3 + c];
            const o = Math.max(box.min[c] - x, x - box.max[c]);
            if (o > tol) { count++; worst = Math.max(worst, o); break; }
        }
    }
    return { count, worst_mm: M.round(worst * 1000, 2) };
}

/**
 * The culling box of each morphing mesh, from the file alone: every vertex of that mesh, skinned and morphed,
 * in the mesh node's own space, over every clip sampled `rate` times a second (and at its last key), plus
 * the rest pose; padded by `pad` metres plus `share` of each side. Returns { [meshName]: {min, max, raw} }.
 */
export function fileCullBoxes(gltf, parts, rootIndex, rate = 15, pad = 0.02, share = 0.1) {
    const morphing = parts.filter((p) => p.prims.some((pr) => pr.targets.length));
    const boxes = {};
    const add = (list) => {
        for (const e of list) {
            const b = boxes[e.part] || (boxes[e.part] = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
            for (let v = 0; v < e.count; v++) for (let c = 0; c < 3; c++) {
                const x = e.pos[v * 3 + c];
                if (x < b.min[c]) b.min[c] = x;
                if (x > b.max[c]) b.max[c] = x;
            }
        }
    };
    if (!morphing.length) return boxes;
    add(skinFile(gltf, morphing, gltf.pose(null, 0), rootIndex, 'node'));
    let samples = 1;
    for (const [name, a] of gltf.animations) {
        const n = Math.max(1, Math.ceil(a.duration * rate));
        for (let k = 0; k <= n; k++) { add(skinFile(gltf, morphing, gltf.pose(name, Math.min(a.duration, k / rate)), rootIndex, 'node')); samples++; }
    }
    for (const b of Object.values(boxes)) {
        b.raw = { min: b.min.slice(), max: b.max.slice() };
        for (let c = 0; c < 3; c++) {
            const grow = pad + share * (b.max[c] - b.min[c]) / 2;
            b.min[c] -= grow; b.max[c] += grow;
        }
        b.samples = samples;
    }
    return boxes;
}
