// Offline glTF checks. No graphics engine, browser, Blender or server is started.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { GraphNode, Mat4, Quat } from 'playcanvas';
import { bindPortableGrip, gripWindow, rigidError } from './portable-grip.mjs';
import { parseGlb, Reference, accessor } from '../characters/page/lib/gltf.js';
import { mat4Dir, mat4Point, mat4Invert, mat4Mul, dot, norm, dist } from '../characters/page/lib/m.js';

const assets = resolve(import.meta.dirname, '../../public/child-moves-2');
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const manifest = readJson(resolve(assets, 'moves.json'));
const rig = readJson(resolve(assets, 'rig-map.json'));
const feet = rig.feet;
const climb = rig.clips['climb-ladder'];
const digits = ['Thumb', 'Index', 'Mid', 'Ring', 'Pinky'];
const sides = ['L', 'R'];
const maxDiff = (a, b) => a.reduce((max, v, i) => Math.max(max, Math.abs(v - b[i])), 0);
const round = (v, n = 3) => Number(v.toFixed(n));
const mm = v => round(1000 * v);
function check(ok, message) { if (!ok) throw new Error(message); }

function inspect(filename) {
    const bytes = readFileSync(resolve(assets, filename));
    const g = parseGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const j = g.json;
    const ref = new Reference(g);
    const skin = j.skins[0];
    check(j.skins.length === 1 && skin.joints.length === 83, filename + ' must contain one 83-joint skin');
    const names = skin.joints.map(i => j.nodes[i].name);
    const ibm = accessor(g, skin.inverseBindMatrices).data;
    const binds = skin.joints.map((_, i) => ibm.slice(16 * i, 16 * i + 16));
    const rest = ref.worlds(null);
    const fingerVertices = { L: [], R: [] };
    const toeVertices = { L: [], R: [] };
    let maxHandMorphDelta = 0;
    const skinCounts = {};
    let maxWeightError = 0, restBindError = 0;
    for (const [nodeIdx, node] of j.nodes.entries()) {
        if (node.skin === undefined) continue;
        for (const [k, i] of skin.joints.entries()) {
            restBindError = Math.max(restBindError, maxDiff(mat4Mul(rest[i], binds[k]), rest[nodeIdx]));
        }
        const mesh = j.meshes[node.mesh];
        const counts = skinCounts[node.name] = { primitives: mesh.primitives.length, triangles: 0, drawnVertices: 0 };
        for (const p of mesh.primitives) {
            const pos = accessor(g, p.attributes.POSITION), normal = accessor(g, p.attributes.NORMAL);
            const joints = accessor(g, p.attributes.JOINTS_0), weights = accessor(g, p.attributes.WEIGHTS_0);
            const idx = accessor(g, p.indices).data;
            const used = new Set(idx);
            const handIndices = new Set();
            check(pos.count === joints.count && pos.count === weights.count && idx.length % 3 === 0, 'Malformed skin primitive ' + node.name);
            counts.triangles += idx.length / 3;
            counts.drawnVertices += used.size;
            for (const i of used) {
                check(i >= 0 && i < pos.count, 'Out-of-range vertex index');
                const v = [...pos.data.subarray(i * 3, i * 3 + 3)];
                const n = [...normal.data.subarray(i * 3, i * 3 + 3)];
                check([...v, ...n].every(Number.isFinite), 'Non-finite vertex');
                const groups = {};
                const influences = [];
                let total = 0;
                for (let k = 0; k < 4; k++) {
                    const bone = joints.data[i * 4 + k], w = weights.data[i * 4 + k];
                    check(bone < names.length && Number.isFinite(w) && w >= 0, 'Invalid joint or skin weight');
                    if (!w) continue;
                    influences.push([bone, w]);
                    total += w;
                    const match = /^(L|R)_(Hand|Thumb|Index|Mid|Ring|Pinky|Foot|ToeBase)\d*$/.exec(names[bone]);
                    if (match) {
                        const key = match[1] + match[2];
                        groups[key] = (groups[key] ?? 0) + w;
                    }
                }
                maxWeightError = Math.max(maxWeightError, Math.abs(total - 1));
                if (node.name !== 'boy_body' || j.materials[p.material].name !== 'skin') continue;
                for (const side of sides) {
                    if ((groups[side + 'Foot'] ?? 0) + (groups[side + 'ToeBase'] ?? 0) >= .5) {
                        toeVertices[side].push({ v, influences });
                    }
                    const groupsOnHand = ['Hand', ...digits].map(id => groups[side + id] ?? 0);
                    if (groupsOnHand.reduce((a, b) => a + b, 0) < .5) continue;
                    const zones = digits.filter(digit => (groups[side + digit] ?? 0) >= .5);
                    if (groupsOnHand[0] >= .5) {
                        const socket = rest[skin.joints[names.indexOf(side + '_PalmSocket')]];
                        if (dot(n, norm(mat4Dir(socket, [0, 0, 1]))) > Math.cos(70 * Math.PI / 180)) zones.push('palm');
                    }
                    fingerVertices[side].push({ v, influences, zones });
                    handIndices.add(i);
                }
            }
            if (handIndices.size) for (const shape of p.targets ?? []) {
                const attr = j.accessors[shape.POSITION];
                // The facial and knee corrective shapes are sparse. Check any listed hand vertex so
                // evaluating the base hand surface below never suppresses a moving hand shape.
                if (!attr) continue;
                if (attr.bufferView !== undefined) {
                    const d = accessor(g, shape.POSITION).data;
                    for (const k of handIndices) maxHandMorphDelta = Math.max(maxHandMorphDelta, Math.hypot(...d.subarray(3*k, 3*k+3)));
                }
                if (attr.sparse) {
                    const { count, indices, values } = attr.sparse;
                    const Types = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array };
                    const offset = part => g.binOffset + (j.bufferViews[part.bufferView].byteOffset ?? 0) + (part.byteOffset ?? 0);
                    const sparse = new Types[indices.componentType](g.buf, offset(indices), count);
                    const deltas = new Float32Array(g.buf, offset(values), 3 * count);
                    for (let k = 0; k < count; k++) if (handIndices.has(sparse[k])) {
                        maxHandMorphDelta = Math.max(maxHandMorphDelta, Math.hypot(...deltas.subarray(3*k, 3*k+3)));
                    }
                }
            }
        }
    }
    check(maxHandMorphDelta < 1e-6, 'Hand morphs need sampling');
    check(maxWeightError < 1e-5 && restBindError < 1e-5, 'Skin weights or rest pose exceed tolerance');
    return { g, j, ref, skin, names, binds, fingerVertices, toeVertices, rest, summary: { filename, sha256: createHash('sha256').update(bytes).digest('hex'),
        skinnedMeshes: skinCounts, handSkinVertexCounts: Object.fromEntries(sides.map(s => [s, fingerVertices[s].length])),
        joints: skin.joints.length, maxHandMorphDeltaM: maxHandMorphDelta, maxWeightSumError: maxWeightError, maxRestBindMatrixError: restBindError } };
}

function cylinder(p, half, radius) {
    // Blender's cylinder long axis becomes glTF mesh-local +Y.
    const radial = Math.hypot(p[0], p[2]) - radius;
    const axial = Math.abs(p[1]) - half;
    return Math.min(0, Math.max(radial, axial)) + Math.hypot(Math.max(0, radial), Math.max(0, axial));
}

function hold(clip, side, frame, last) {
    if (clip === 'climb-ladder') {
        const span = climb.hand_hold_frames[side].find(([start, end]) => frame >= start && frame <= end);
        if (!span) return;
        const rung = span[2];
        return { node: rung === 1 ? 'Brass rung' : 'Brass rung.' + String(rung - 1).padStart(3, '0'), rod: true };
    }
    if (clip === 'carry-large') return { node: side === 'R' ? 'Side grip' : 'Side grip.001', rod: true };
    if (clip === 'push' || clip === 'pull') return { node: 'Hand rail', rod: true };
    const contact=rig.clips[clip].contact;
    if (side !== contact.side || frame < contact.first || frame > contact.last) return;
    if (clip === 'carry-long') return { node: 'Bound grip', rod: true };
    return { node: 'Wind bead', rod: false };
}

function skinVertex(v, influences, palette) {
    const point = [0, 0, 0];
    for (const [joint, weight] of influences) {
        const transformed = mat4Point(palette[joint], v);
        for (let k = 0; k < 3; k++) point[k] += weight * transformed[k];
    }
    return point;
}

function sampleHold(model, worlds, palette, side, target, stats, frame) {
    const world = name => worlds[model.ref.graph.byName.get(name).index];
    const inverse = mat4Invert(world(target.node));
    const propNode = model.j.nodes[model.ref.graph.byName.get(target.node).index];
    const primitive = model.j.meshes[propNode.mesh].primitives[0];
    const bounds = model.j.accessors[primitive.attributes.POSITION];
    const radius = (bounds.max[0] - bounds.min[0]) * .5;
    const halfLength = (bounds.max[1] - bounds.min[1]) * .5;
    const closest = Object.fromEntries([...digits, 'palm'].map(k => [k, Infinity]));
    let deepest = 0;
    for (const { v, influences, zones } of model.fingerVertices[side]) {
        const p = mat4Point(inverse, skinVertex(v, influences, palette));
        const gap = target.rod ? cylinder(p, halfLength, radius) : Math.hypot(...p) - radius;
        deepest = Math.max(deepest, -gap);
        for (const zone of zones) closest[zone] = Math.min(closest[zone], gap);
    }
    const socket = mat4Point(inverse, world(side + '_PalmSocket').subarray(12, 15));
    if (stats.target !== target.node) stats.start = socket;
    stats.target = target.node;
    stats.frames++;
    stats.socketTravel = Math.max(stats.socketTravel, dist(stats.start, socket));
    if (target.rod) stats.axialTravel = Math.max(stats.axialTravel, Math.abs(stats.start[1] - socket[1]));
    for (const [zone, gap] of Object.entries(closest)) stats.zones[zone] = Math.max(stats.zones[zone] ?? 0, gap);
    const [zone, gap] = Object.entries(closest).sort((a, b) => b[1] - a[1])[0];
    if (gap > stats.gap) Object.assign(stats, { gap, zone, gapFrame: frame });
    if (deepest > stats.inside) Object.assign(stats, { inside: deepest, insideFrame: frame });
    if (deepest > .001 || gap > .003) stats.missedFrames++;
}

function plant(clip, side, frame) {
    return rig.clips[clip].stance_frames?.[side]?.some(([a,b]) => a <= frame && frame <= b);
}

// Run the page's real parenting code on three transform-only nodes. All samples come from the
// independent glTF reader. No application, graphics device or animation player is created.
function checkPortable(model, clip) {
    const window = gripWindow(clip);
    if (!window) return null;
    const socketIndex = model.ref.graph.byName.get(clip.contact.side + '_PalmSocket').index;
    const carrierIndex = model.ref.graph.byName.get('MoveProp').index;
    const groupIndex = model.ref.graph.byName.get(window.group).index;
    check(model.ref.graph.nodes[groupIndex].parent === carrierIndex, 'Unrecognized prop hierarchy');
    const poses = Array.from({ length: clip.frames * 2 - 1 }, (_, h) => {
        const w = model.ref.worlds(clip.id, h / (2 * manifest.fps));
        return { frame: h / 2, socket: w[socketIndex], carrier: w[carrierIndex], group: w[groupIndex] };
    });
    const socket = new GraphNode(clip.contact.side + '_PalmSocket');
    const carrier = new GraphNode('MoveProp');
    const group = new GraphNode(window.group);
    carrier.addChild(group);
    function setMatrix(node, world) {
        const m = new Mat4().set(world);
        node.setLocalPosition(m.getTranslation());
        node.setLocalRotation(new Quat().setFromMat4(m));
        node.setLocalScale(m.getScale());
    }
    const first = poses[window.first * 2];
    setMatrix(socket, first.socket);
    setMatrix(carrier, first.carrier);
    setMatrix(group, mat4Mul(mat4Invert(first.carrier), first.group));
    const grip = bindPortableGrip(group, socket, window);
    let pos = 0, angle = 0, surface = 0, bindingMisses = 0, heldSamples = 0;
    let closeError = 0, releaseError = 0;
    const perturb = .012; // Changing only the socket distinguishes a live attachment from baked replay.
    let responseError = 0;
    // Examine all participating mesh bounding-box corners for the effect of a small rotation on a long load.
    const corners = [];
    const inverseGroup = mat4Invert(model.rest[groupIndex]);
    function includeBounds(index) {
        const node = model.j.nodes[index];
        const local = mat4Mul(inverseGroup, model.rest[index]);
        if (node.mesh !== undefined) for (const p of model.j.meshes[node.mesh].primitives) {
            const accessor = model.j.accessors[p.attributes.POSITION];
            for (const x of [accessor.min[0], accessor.max[0]]) for (const y of [accessor.min[1], accessor.max[1]]) {
                for (const z of [accessor.min[2], accessor.max[2]]) corners.push(mat4Point(local, [x, y, z]));
            }
        }
        for (const child of node.children ?? []) includeBounds(child);
    }
    includeBounds(groupIndex);
    check(corners.length > 0, 'Portable prop contains no visible geometry');
    for (const route of [poses, poses.slice().reverse()]) for (const p of route) {
        setMatrix(socket, p.socket);
        setMatrix(carrier, p.carrier);
        grip.update(p.frame);
        const held = p.frame >= window.first && p.frame <= window.last;
        heldSamples += Number(held);
        if (group.parent !== (held ? socket : carrier)) bindingMisses++;
        const actual = group.getWorldTransform().data;
        const residual = rigidError(actual, p.group);
        pos = Math.max(pos, residual.metres);
        angle = Math.max(angle, residual.degrees);
        if (p.frame === window.first) closeError = Math.max(closeError, residual.metres);
        if (p.frame === window.last) releaseError = Math.max(releaseError, residual.metres);
        for (const pt of corners) surface = Math.max(surface, dist(mat4Point(actual, pt), mat4Point(p.group, pt)));
        const before = group.getPosition().x;
        const at = socket.getPosition();
        socket.setPosition(at.x + perturb, at.y, at.z);
        responseError = Math.max(responseError, Math.abs(group.getPosition().x - before - (held ? perturb : 0)));
    }
    return { visibleGroup: window.group, firstAttachedFrame: window.first + 1, lastAttachedFrame: window.last + 1,
        samplesInBothDirections: poses.length * 2, attachedSamplesInBothDirections: heldSamples, bindingMisses,
        maxPositionErrorMm: mm(pos), maxAngleErrorDeg: round(angle, 5), maxMeshBoundsErrorMm: mm(surface),
        firstContactErrorMm: mm(closeError), lastContactErrorMm: mm(releaseError), socketPerturbationMm: 12,
        maxPerturbationResponseErrorMm: mm(responseError),
        passed: bindingMisses === 0 && pos <= .001 && angle <= .25 && surface <= .002 && responseError < .00001 };
}

const body = inspect('child-moves.glb'), face = inspect('child-moves-face.glb');
const targets = [...body.names, 'MoveProp', 'CartWheel1', 'CartWheel2', 'CartWheel3', 'CartWheel4'];
const expectedClips = manifest.clips.map(c => c.id);
check(new Set(expectedClips).size === 10, 'Expected ten unique moves');
for (const model of [body, face]) {
    check(model.ref.anims.size === 10 && expectedClips.every(id => model.ref.anims.has(id)), 'Action inventory mismatch');
}
const pairs = targets.map(name => [body.ref.graph.byName.get(name).index, face.ref.graph.byName.get(name).index]);
let maxBind = 0, maxRest = 0;
for (const [k, name] of body.names.entries()) {
    const l = face.names.indexOf(name);
    check(l >= 0, 'Missing joint ' + name);
    const [a, b] = pairs[k];
    const parent = (model, i) => model.ref.graph.nodes[model.ref.graph.nodes[i].parent]?.name;
    check(parent(body, a) === parent(face, b), 'Different parent on ' + name);
    maxBind = Math.max(maxBind, maxDiff(body.binds[k], face.binds[l]));
    maxRest = Math.max(maxRest, maxDiff(body.rest[a], face.rest[b]));
}
const report = {
    scope: 'Offline glTF evaluation. Skin weights, bind matrices and draw indices are checked per skinned primitive. Positions use the exported joint transforms. Includes every authored frame and each half-frame between.',
    contactMethod: 'Uses the existing character proof hand zones (joint share >= 0.5 and outward-facing palm). Skins both variants’ hand vertices against the bead sphere and ideal capped cylinders of the named grip meshes. Sustained holds only. Counts frames with skin deeper than 1 mm or any palm/finger zone farther than 3 mm from the surface. Banded trim and between-vertex triangle intersections are outside this test. Socket travel is relative to the grip mesh in a hold. Floor markers use the source rig map and authored stance intervals.',
    models: [body.summary, face.summary], maxInverseBindDifference: maxBind, maxRestMatrixDifference: maxRest,
    nodesPerSample: pairs.length, authoredFrames: 0, halfwaySamples: 0, worldMatricesCompared: 0, clips: []
};
for (const clip of manifest.clips) {
    for (const model of [body, face]) {
        const action = model.ref.anims.get(clip.id);
        check(action && Math.abs(action.duration - (clip.frames - 1) / manifest.fps) < .00001, 'Duration mismatch for ' + clip.id);
        check(action.channels.every(c => ['STEP', 'LINEAR'].includes(c.interp)), 'Unsupported interpolation');
    }
    const result = { id: clip.id, samples: clip.frames * 2 - 1, maxWorldMatrixDifference: 0, maxJointPositionDifferenceM: 0 };
    const grips = {}, faceGrips = {}, plants = {}, rungFeet = {};
    let restCenter, stationaryFrames = 0, settledDrift = 0, targetCenterOffset = 0, previousWorlds;
    let largestStep = { mm: 0, joint: null, toFrame: null };
    for (const s of sides) {
        grips[s] = { frames: 0, gap: 0, inside: 0, socketTravel: 0, axialTravel: 0, missedFrames: 0, zones: {} };
        faceGrips[s] = { ...grips[s], zones: {} };
        rungFeet[s] = { frames: 0, gap: 0, inside: 0, drift: 0 };
        plants[s] = { window: {}, maxDrift: 0, maxFloorGap: 0, frames: 0 };
    }
    for (let h = 0; h < result.samples; h++) {
        const frame = h / 2;
        const a = body.ref.worlds(clip.id, frame / manifest.fps), b = face.ref.worlds(clip.id, frame / manifest.fps);
        for (const [i, j] of pairs) {
            result.maxWorldMatrixDifference = Math.max(result.maxWorldMatrixDifference, maxDiff(a[i], b[j]));
            result.maxJointPositionDifferenceM = Math.max(result.maxJointPositionDifferenceM, dist(a[i].subarray(12, 15), b[j].subarray(12, 15)));
        }
        if (h % 2) continue;
        if (previousWorlds) {
            for (const i of body.skin.joints) {
                const step = 1000 * dist(a[i].subarray(12, 15), previousWorlds[i].subarray(12, 15));
                if (step > largestStep.mm) largestStep = { mm: step, joint: body.j.nodes[i].name, toFrame: frame + 1 };
            }
        }
        previousWorlds = a;
        const stationary = (clip.id.startsWith('pickup') && frame < clip.contact.first) ||
            (['put-down', 'place-exact'].includes(clip.id) && frame > clip.contact.last);
        if (stationary) {
            const bead = a[body.ref.graph.byName.get('Wind bead').index].subarray(12, 15);
            restCenter ??= [...bead];
            settledDrift = Math.max(settledDrift, dist(restCenter, bead));
            stationaryFrames++;
            if (clip.id === 'place-exact') {
                const cup = a[body.ref.graph.byName.get('Setting lip').index].subarray(12, 15);
                targetCenterOffset = Math.max(targetCenterOffset, Math.hypot(cup[0] - bead[0], cup[2] - bead[2]));
            }
        }
        const palette = body.skin.joints.map((n, i) => mat4Mul(a[n], body.binds[i]));
        const facePalette = face.skin.joints.map((n, i) => mat4Mul(b[n], face.binds[i]));
        for (const s of sides) {
            const target = hold(clip.id, s, frame, clip.frames - 1);
            if (target) {
                sampleHold(body, a, palette, s, target, grips[s], frame + 1);
                sampleHold(face, b, facePalette, s, target, faceGrips[s], frame + 1);
            } else {
                grips[s].target = faceGrips[s].target = null;
            }
            if (clip.id === 'climb-ladder') {
                const span = climb.foot_hold_frames[s].find(([start, end]) => frame >= start && frame <= end);
                const foot = rungFeet[s];
                if (!span) { foot.rung = null; continue; }
                const rung = span[2];
                const rungName = rung === 1 ? 'Brass rung' : 'Brass rung.' + String(rung - 1).padStart(3, '0');
                const rungIndex = body.ref.graph.byName.get(rungName).index;
                const inv = mat4Invert(a[rungIndex]);
                const primitive = body.j.meshes[body.j.nodes[rungIndex].mesh].primitives[0];
                const bounds = body.j.accessors[primitive.attributes.POSITION];
                const radius = (bounds.max[0] - bounds.min[0]) / 2;
                const halfLength = (bounds.max[1] - bounds.min[1]) / 2;
                const toe = a[body.ref.graph.byName.get(s + '_ToeBase').index].subarray(12, 15);
                if (foot.rung !== rung) foot.start = [...toe];
                foot.rung = rung;
                foot.frames++;
                foot.drift = Math.max(foot.drift, dist(foot.start, toe));
                let closest = Infinity;
                for (const { v, influences } of body.toeVertices[s]) {
                    const p = mat4Point(inv, skinVertex(v, influences, palette));
                    closest = Math.min(closest, cylinder(p, halfLength, radius));
                }
                foot.gap = Math.max(foot.gap, closest);
                foot.inside = Math.max(foot.inside, -closest);
                continue;
            }
            const p = plants[s];
            if (!plant(clip.id, s, frame)) { p.window = {}; continue; }
            p.frames++;
            // Toe position measures lateral drift even when the planted foot rolls onto its ball.
            const toe=a[body.ref.graph.byName.get(s+'_ToeBase').index].subarray(12,15);
            p.window.toe ??= [...toe];
            p.maxDrift=Math.max(p.maxDrift,Math.hypot(toe[0]-p.window.toe[0],toe[2]-p.window.toe[2]));
            const soleHeight=Math.min(...body.toeVertices[s].map(({v,influences})=>skinVertex(v,influences,palette)[1]));
            p.maxFloorGap=Math.max(p.maxFloorGap,Math.abs(soleHeight));
        }
    }
    if (gripWindow(clip)) result.portableAttachment = {
        body: checkPortable(body, clip), face: checkPortable(face, clip)
    };
    result.largestJointStep = { ...largestStep, mm: round(largestStep.mm) };
    if (stationaryFrames) {
        result.stationaryProp = { frames: stationaryFrames, maxMotionMm: mm(settledDrift), centerYM: round(restCenter[1], 6) };
        if (clip.id === 'place-exact') result.stationaryProp.horizontalCupCenterErrorMm = mm(targetCenterOffset);
    }
    result.heldSkin = Object.fromEntries(sides.filter(s => grips[s].frames).map(s => {
        const g = grips[s];
        return [s, { frames: g.frames, maxGapByZoneMm: Object.fromEntries(Object.entries(g.zones).map(([k, v]) => [k, mm(v)])), outsideToleranceFrames: g.missedFrames, maxGapMm: mm(g.gap), zone: g.zone, gapFrame: g.gapFrame,
            maxPenetrationMm: mm(g.inside), penetrationFrame: g.insideFrame, maxPalmSocketDriftMm: mm(g.socketTravel), maxAxialSocketDriftMm: mm(g.axialTravel),
            faceVariantOutsideToleranceFrames: faceGrips[s].missedFrames, faceVariantGapMm: mm(faceGrips[s].gap), faceVariantPenetrationMm: mm(faceGrips[s].inside) }];
    }));
    result.floorContacts = Object.fromEntries(sides.filter(s => plants[s].frames).map(s => [s,
        { frames: plants[s].frames, maxToeHorizontalDriftMm: mm(plants[s].maxDrift), maxSoleDistanceToFloorMm: mm(plants[s].maxFloorGap) }]));
    if (clip.id === 'climb-ladder') result.heldFeetOnRungs = Object.fromEntries(sides.map(s => {
        const f = rungFeet[s];
        return [s, { frames: f.frames, maxSeparationMm: mm(f.gap), maxPenetrationMm: mm(f.inside), maxToeJointDriftMm: mm(f.drift) }];
    }));
    report.authoredFrames += clip.frames;
    report.halfwaySamples += clip.frames - 1;
    report.worldMatricesCompared += result.samples * targets.length;
    report.clips.push(result);
}
report.exportsMatch = maxRest < 1e-5 && maxBind < 1e-5 && report.clips.every(c => c.maxWorldMatrixDifference < 1e-5);
report.handContactPassed = report.clips.every(c => Object.values(c.heldSkin).every(g =>
    g.outsideToleranceFrames === 0 && g.faceVariantOutsideToleranceFrames === 0));
report.portableAttachmentsPassed = report.clips.every(c => !c.portableAttachment ||
    (c.portableAttachment.body.passed && c.portableAttachment.face.passed));
report.feetPassed = report.clips.every(c =>
    Object.values(c.floorContacts).every(f => f.maxToeHorizontalDriftMm <= 1 && f.maxSoleDistanceToFloorMm <= 1) &&
    Object.values(c.heldFeetOnRungs ?? {}).every(f => f.maxSeparationMm <= 1 && f.maxPenetrationMm <= 1));
report.restingPropsPassed = report.clips.every(c => !c.stationaryProp ||
    (c.stationaryProp.maxMotionMm <= 1 && (c.stationaryProp.horizontalCupCenterErrorMm ?? 0) <= 1));
const output = resolve(process.argv[2] ?? resolve(import.meta.dirname,'export-checks.json'));
if (process.argv.includes('--stdout')) console.log(JSON.stringify(report));
else {
    writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
    console.log(output, 'exportsMatch:', report.exportsMatch, 'held hands:', report.handContactPassed, 'socket attachments:', report.portableAttachmentsPassed, 'feet:', report.feetPassed, 'resting props:', report.restingPropsPassed, 'paired transforms:', report.worldMatricesCompared);
}
if (![report.exportsMatch, report.handContactPassed, report.portableAttachmentsPassed, report.feetPassed, report.restingPropsPassed].every(Boolean)) process.exitCode = 1;
