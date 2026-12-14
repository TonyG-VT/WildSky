#!/usr/bin/env node
// Mesh faces of a folded Gearling, from the file's own fold clip at its last time.
// The rig map's block_box_m is written beside the result and is not the measurement.
//
//   node engine-tests/gearlings/stick-row/measure.mjs [--bodies bodies.json] [--out gate1-faces.json]
//
// Run from the worktree root. Needs meshoptimizer (the game's node_modules).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseGlb } from './reader/glb.js';
import { skinFile, skinnedParts } from './reader/skin.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..');
const TOL_UM = 2000; // 2 mm, in micrometres. A miss is more than this.
const SIDE = 0.1;
const TOP = 0.2;

const um = (m) => Math.round(m * 1e6);
const mm2 = (m) => Math.round(m * 1e5) / 100; // millimetres, 0.01
const m6 = (m) => Math.round(m * 1e6) / 1e6;

function args(argv) {
    const o = { bodies: path.join(path.dirname(new URL(import.meta.url).pathname), 'bodies.json'), out: null };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--bodies') o.bodies = path.resolve(argv[++i]);
        else if (argv[i] === '--out') o.out = path.resolve(argv[++i]);
        else throw new Error(`unknown argument ${argv[i]}`);
    }
    if (!o.out) o.out = path.join(path.dirname(o.bodies), 'gate1-faces.json');
    return o;
}

function sha256(file) {
    const h = crypto.createHash('sha256');
    h.update(fs.readFileSync(file));
    return h.digest('hex');
}

function resolveFile(p) {
    return path.isAbsolute(p) ? p : path.join(ROOT, p);
}

function eyeJoints(rig) {
    const names = new Set();
    for (const eye of Object.values(rig.eyes || {})) {
        for (const key of ['joint', 'upper_lid', 'lower_lid']) if (eye[key]) names.add(eye[key]);
    }
    return names;
}

function foldClipName(rig) {
    const hit = Object.entries(rig.clips || {}).find(([, clip]) => clip.ends_in === 'block');
    if (!hit) throw new Error('rig map has no clip with ends_in "block"');
    return hit[0];
}

function mainJoint(entry, vertex) {
    let best = -1;
    let weight = -1;
    for (let i = 0; i < 4; i++) {
        const w = entry.weights[vertex * 4 + i];
        if (w > weight) { weight = w; best = entry.joints[vertex * 4 + i]; }
    }
    return entry.jointNames[best] ?? `joint ${best}`;
}

function transformPoint(matrix, x, y, z) {
    return [
        matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
        matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
        matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]
    ];
}

/** One vertex record: position in the root frame, the mesh name, the joint that carries it, and whether it is an eye. */
function collect(gltf, rig, pose, rootIndex) {
    const eyes = eyeJoints(rig);
    const glass = new Set(Object.values(rig.meshes || {}).filter((name) => /glass/i.test(name)));
    const collision = rig.collision || '';
    const points = [];
    const skinned = skinFile(gltf, skinnedParts(gltf), pose, rootIndex, 'root');
    for (const entry of skinned) {
        if (entry.part === collision) continue;
        const eyeMesh = glass.has(entry.part) || /glass/i.test(entry.part);
        for (let v = 0; v < entry.count; v++) {
            const joint = mainJoint(entry, v);
            points.push({
                x: entry.pos[v * 3], y: entry.pos[v * 3 + 1], z: entry.pos[v * 3 + 2],
                mesh: entry.part, joint, eye: eyeMesh || eyes.has(joint)
            });
        }
    }
    const unskinned = [];
    for (const node of gltf.nodes) {
        if (node.mesh === undefined || node.skin !== undefined) continue;
        if (node.name === collision) continue;
        unskinned.push(node.name);
        const mesh = gltf.json.meshes[node.mesh];
        const weights = pose.weights.get(node.index) || node.weights || mesh.weights || [];
        const world = pose.world[node.index];
        mesh.primitives.forEach((prim, pi) => {
            const data = gltf.primitive(node.mesh, pi);
            const eyeMesh = glass.has(node.name) || /glass/i.test(node.name);
            for (let v = 0; v < data.count; v++) {
                let x = data.pos[v * 3], y = data.pos[v * 3 + 1], z = data.pos[v * 3 + 2];
                for (let k = 0; k < data.targets.length; k++) {
                    const d = data.targets[k];
                    const w = weights[k] || 0;
                    if (!d || w === 0) continue;
                    x += w * d[v * 3]; y += w * d[v * 3 + 1]; z += w * d[v * 3 + 2];
                }
                const p = transformPoint(world, x, y, z);
                points.push({ x: p[0], y: p[1], z: p[2], mesh: node.name, joint: '(no skin)', eye: eyeMesh });
            }
        });
    }
    return { points, unskinned };
}

const AXES = [
    ['left', 'x', -1],
    ['right', 'x', 1],
    ['floor', 'y', -1],
    ['top', 'y', 1],
    ['back', 'z', -1],
    ['front', 'z', 1]
];

function facesOf(points) {
    if (!points.length) return null;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const extreme = {};
    const key = { x: 0, y: 1, z: 2 };
    for (const p of points) {
        const xyz = [p.x, p.y, p.z];
        for (let c = 0; c < 3; c++) {
            if (xyz[c] < min[c]) min[c] = xyz[c];
            if (xyz[c] > max[c]) max[c] = xyz[c];
        }
    }
    for (const [name, axis, sign] of AXES) {
        const c = key[axis];
        const target = sign < 0 ? min[c] : max[c];
        let best = null;
        for (const p of points) {
            const value = p[axis === 'x' ? 'x' : axis === 'y' ? 'y' : 'z'];
            if (Math.abs(value - target) <= 1e-9 && !best) best = p;
        }
        extreme[name] = best ? { mesh: best.mesh, joint: best.joint, eye: best.eye, at_m: [m6(best.x), m6(best.y), m6(best.z)] } : null;
    }
    const faceM = { left: min[0], right: max[0], floor: min[1], top: max[1], back: min[2], front: max[2] };
    return {
        min_m: min.map(m6),
        max_m: max.map(m6),
        size_m: [0, 1, 2].map((c) => m6(max[c] - min[c])),
        faces_mm: Object.fromEntries(Object.entries(faceM).map(([k, v]) => [k, mm2(v)])),
        extreme,
        vertices: points.length
    };
}

function miss(faces, targets) {
    const out = {};
    for (const [name, target] of Object.entries(targets)) {
        const actual = { left: faces.min_m[0], right: faces.max_m[0], floor: faces.min_m[1], top: faces.max_m[1], back: faces.min_m[2], front: faces.max_m[2] }[name];
        const deltaUm = um(actual) - um(target);
        out[name] = { target_m: target, actual_m: m6(actual), miss_mm: mm2(actual - target), within2mm: Math.abs(deltaUm) <= TOL_UM };
    }
    return out;
}

function outsideCount(points, pred) {
    let count = 0;
    let worst = 0;
    let at = null;
    for (const p of points) {
        const d = pred(p);
        if (d > 0.002) {
            count++;
            if (d > worst) { worst = d; at = { mesh: p.mesh, joint: p.joint, eye: p.eye, mm: mm2(d) }; }
        }
    }
    return { count, worst_mm: mm2(worst), at };
}

async function measureOne(spec) {
    const glbPath = resolveFile(spec.glb);
    const rigPath = resolveFile(spec.rig);
    const bytes = fs.statSync(glbPath).size;
    const digest = sha256(glbPath);
    if (spec.expectSha256Prefix && !digest.startsWith(spec.expectSha256Prefix)) {
        throw new Error(`${spec.id}: sha256 ${digest} does not start with ${spec.expectSha256Prefix}`);
    }
    if (spec.expectBytes && bytes !== spec.expectBytes) {
        throw new Error(`${spec.id}: ${bytes} bytes, expected ${spec.expectBytes}`);
    }
    const rig = JSON.parse(fs.readFileSync(rigPath, 'utf8'));
    const buf = fs.readFileSync(glbPath).buffer.slice(0);
    const gltf = await parseGlb(buf, spec.id);
    const root = gltf.byName.get(rig.root);
    if (!root) throw new Error(`${spec.id}: root ${rig.root} is not in the file`);
    const clipName = foldClipName(rig);
    const anim = gltf.animations.get(clipName);
    if (!anim) throw new Error(`${spec.id}: clip ${clipName} is not in the file`);
    const posed = gltf.pose(clipName, anim.duration);
    const rest = gltf.pose(null, 0);
    const folded = collect(gltf, rig, posed, root.index);
    const resting = collect(gltf, rig, rest, root.index);
    const withEyes = folded.points;
    const withoutEyes = folded.points.filter((p) => !p.eye);
    const eyesOnly = folded.points.filter((p) => p.eye);
    const withBox = facesOf(withEyes);
    const withoutBox = facesOf(withoutEyes);
    const eyeBox = facesOf(eyesOnly);
    const restBox = facesOf(resting.points);
    const targets = { left: -SIDE, right: SIDE, floor: 0, top: TOP, back: -SIDE };
    const withMiss = miss(withBox, targets);
    const withoutMiss = miss(withoutBox, targets);
    const xOk = withMiss.left.within2mm && withMiss.right.within2mm;
    const yOk = withMiss.floor.within2mm && withMiss.top.within2mm;
    const author = rig.fold?.block_box_m ?? null;
    const proud = (front) => mm2(front - SIDE);
    return {
        id: spec.id,
        friend: spec.friend,
        passedShell: !!spec.passedShell,
        library: spec.library,
        version: spec.version,
        source: spec.source ?? (spec.library ? `${spec.library} ${spec.version}` : null),
        glb: glbPath,
        rig: rigPath,
        sha256: digest,
        bytes,
        root: rig.root,
        foldClip: clipName,
        foldSeconds: m6(anim.duration),
        rigFoldSeconds: rig.clips?.[clipName]?.length ?? null,
        unskinnedMeshes: folded.unskinned,
        vertexCounts: { withEyes: withEyes.length, withoutEyes: withoutEyes.length, eyes: eyesOnly.length },
        withEyes: withBox,
        withoutEyes: withoutBox,
        eyesOnly: eyeBox,
        rest: restBox ? { min_m: restBox.min_m, max_m: restBox.max_m, size_m: restBox.size_m } : null,
        missWithEyes: withMiss,
        missWithoutEyes: withoutMiss,
        frontProud_mm: { withEyes: proud(withBox.max_m[2]), withoutEyes: withoutBox ? proud(withoutBox.max_m[2]) : null, eyesOnly: eyeBox ? proud(eyeBox.max_m[2]) : null },
        sideVerticesPast2mm: outsideCount(withEyes, (p) => Math.max(-SIDE - p.x, p.x - SIDE)),
        heightVerticesPast2mm: outsideCount(withEyes, (p) => Math.max(0 - p.y, p.y - TOP)),
        authorBox_m: author,
        authorIsNotTheMeasurement: true,
        clasp: rig.clasp ? { gap_m: rig.clasp.gap_m ?? null, pitch_m: rig.clasp.pitch_m ?? null } : null,
        xFacesWithin2mm: xOk,
        heightWithin2mm: yOk,
        width_um: um(withBox.max_m[0] - withBox.min_m[0]),
        width_m: m6(withBox.max_m[0] - withBox.min_m[0])
    };
}

function addWidths(rows) {
    const sumUm = rows.reduce((s, row) => s + row.width_um, 0);
    return { bodies: rows.length, sum_um: sumUm, sum_m: m6(sumUm / 1e6), sum_mm: mm2(sumUm / 1e6) };
}

const o = args(process.argv.slice(2));
const specs = JSON.parse(fs.readFileSync(o.bodies, 'utf8'));
const bodies = [];
for (const spec of specs) bodies.push(await measureOne(spec));
const report = {
    measured: 'mesh faces at the last time of the clip whose rig map says ends_in block',
    notUsed: 'rig.fold.block_box_m is copied onto each body as authorBox_m and is not a face',
    frame: 'root frame. +X left, +Y up, +Z forward, origin on the floor, from the rig map.',
    eyes: 'An eye vertex is one whose strongest joint is the rig map eye, upper lid or lower lid, or a vertex of the glass mesh. Clasps and eye mounts stay in the without-eyes measure.',
    tolerance: 'A face misses when it is more than 2 mm from its target. Targets: left -0.10 m, right +0.10 m, floor 0, top 0.20 m, back -0.10 m. Front Z is recorded as proud of +0.10 m and is not a miss by itself.',
    contact: 'The width that would touch the next body is max X minus min X of the whole mesh, eyes included.',
    bodies,
    eightWidths: addWidths(bodies),
    passedShellWidths: addWidths(bodies.filter((b) => b.passedShell))
};
fs.writeFileSync(o.out, JSON.stringify(report, null, 1) + '\n');
for (const b of bodies) {
    const f = b.withEyes.faces_mm;
    console.log(`${b.id.padEnd(11)} X ${f.left.toFixed(2)} .. ${f.right.toFixed(2)}  Y ${f.floor.toFixed(2)} .. ${f.top.toFixed(2)}  Z ${f.back.toFixed(2)} .. ${f.front.toFixed(2)}  proud ${b.frontProud_mm.withEyes.toFixed(2)} mm  width ${b.width_m.toFixed(6)} m  x ${b.xFacesWithin2mm ? 'ok' : 'MISS'}  y ${b.heightWithin2mm ? 'ok' : 'MISS'}`);
}
console.log(`eight widths sum ${report.eightWidths.sum_m} m`);
console.log(`written ${o.out}`);
