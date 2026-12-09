// Keep the large terrain outside the JavaScript bundle. Physics reads these
// same indexed triangles in the browser and in the Node movement checks.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { WORLD_PIECES, displayFiles } from '../src/world-pieces.mjs';

import { spotsOf } from '../src/spots.mjs';

// Use the authored solid footprint indoors. Outside it, lightweight collision keeps steps,
// porch posts, fences and lowered eaves. A 12.5 cm horizontal, 4 cm vertical grid removes
// details smaller than the character's foot without moving an entire wall into a door approach.
function houseExterior(positions, ids, house) {
    const floor = house ? house.bottom : -Infinity;
    function insideFootprint(x, z) {
        if (!house) return false;
        if (house.radius) return Math.hypot(x - house.x, z - house.z) <= house.radius + 0.10;
        return house.rectangles.some(rect => rect.every(([ax, az], i) => {
            const [bx, bz] = rect[(i + 1) % rect.length];
            return (bx-ax)*(z-az) - (bz-az)*(x-ax) <= Math.hypot(bx-ax, bz-az)*0.10;
        }));
    }
    const covered = [], unique = new Map(), quantized = [], rounded = [], triangles = [], previous = new Set();
    for (let j = 0; j < positions.length; j += 3) {
        const x=positions[j], y=positions[j+1], z=positions[j+2];
        covered.push(house && (y > floor + 3.2 || insideFootprint(x, z)));
        const q=[Math.round(x*8)/8, Math.round(y*25)/25, Math.round(z*8)/8];
        const key=q.join(',');
        if (!unique.has(key)) { unique.set(key, quantized.length/3); quantized.push(...q); }
        rounded.push(unique.get(key));
    }
    for (let i = 0; i < ids.length; i += 3) {
        const a=ids[i], b=ids[i+1], c=ids[i+2];
        if (covered[a] && covered[b] && covered[c]) continue;
        const t=[rounded[a],rounded[b],rounded[c]];
        if (t[0]===t[1] || t[1]===t[2] || t[2]===t[0]) continue;
        const key=[...t].sort((a,b)=>a-b).join(',');
        if (!previous.has(key)) { previous.add(key); triangles.push(...t); }
    }
    return { positions: Float32Array.from(quantized), indices: Uint32Array.from(triangles) };
}
function compact(positions, indices, simplify) {
    const weld = MeshoptSimplifier.generatePositionRemap(positions, 3);
    let result = Uint32Array.from(indices, i => weld[i]);
    if (simplify) {
        // House collision was exported with the individual slates, plaster chips and timbers.
        // Retain its accessory outlines within a 3 cm absolute surface tolerance.
        [result] = MeshoptSimplifier.simplify(result, positions, 3, Math.floor(result.length / 60) * 3, 0.03, ['ErrorAbsolute', 'Prune']);
    }
    const [remap, count] = MeshoptSimplifier.compactMesh(result);
    const points = new Float32Array(count * 3);
    for (let i = 0; i < remap.length; i++) {
        if (remap[i] !== 0xffffffff) points.set(positions.subarray(i * 3, i * 3 + 3), remap[i] * 3);
    }
    return { positions: points, indices: result };
}

// Modelled stones have chipped noses and closed undersides. Give neighbouring tread
// tops a continuous approach under the child's capsule, as on a stair collision ramp.
function walkableSteps(points, indices) {
    const step = 0.2, raw = new Map();
    const key = (i, j) => i + ',' + j;
    for (let k = 0; k < indices.length; k += 3) {
        const a=indices[k]*3, b=indices[k+1]*3, c=indices[k+2]*3;
        const x=points[a], z=points[a+2];
        const ux=points[b]-x, uz=points[b+2]-z, vx=points[c]-x, vz=points[c+2]-z;
        const det=ux*vz-uz*vx;
        if (det >= -0.00001) continue; // glTF winding: upward triangles have negative XZ area
        for (let i=Math.ceil(Math.min(x,points[b],points[c])/step); i<=Math.floor(Math.max(x,points[b],points[c])/step); i++) {
            for (let j=Math.ceil(Math.min(z,points[b+2],points[c+2])/step); j<=Math.floor(Math.max(z,points[b+2],points[c+2])/step); j++) {
                const dx=i*step-x, dz=j*step-z, s=(dx*vz-dz*vx)/det, t=(ux*dz-uz*dx)/det;
                if (s<0 || t<0 || s+t>1) continue;
                const y=points[a+1]+s*(points[b+1]-points[a+1])+t*(points[c+1]-points[a+1]);
                const id=key(i,j);
                if (!raw.has(id) || raw.get(id).y<y) raw.set(id,{i,j,y});
            }
        }
    }
    const ramp = new Map();
    for (const {i,j,y} of raw.values()) {
        for (let di=-2;di<=2;di++) for (let dj=-2;dj<=2;dj++) {
            const d=Math.hypot(di,dj)*step;
            if (d>0.45) continue;
            const id=key(i+di,j+dj), h=y-0.55*d;
            if (!ramp.has(id) || ramp.get(id).y<h) ramp.set(id,{i:i+di,j:j+dj,y:h});
        }
    }
    const pos=[], ix=[];
    for (const pt of ramp.values()) { pt.index=pos.length/3; pos.push(pt.i*step,pt.y,pt.j*step); }
    for (const p of ramp.values()) {
        const east=ramp.get(key(p.i+1,p.j)), south=ramp.get(key(p.i,p.j+1)), se=ramp.get(key(p.i+1,p.j+1));
        if (east && south) ix.push(p.index,south.index,east.index);
        if (east && south && se) ix.push(east.index,south.index,se.index);
    }
    return { positions: Float32Array.from(pos), indices: Uint32Array.from(ix) };
}

function worldGeometry(node, prim) {
    const matrix = node.getWorldMatrix();
    const attr = prim.getAttribute('POSITION');
    const positions = new Float32Array(attr.getCount() * 3);
    const vec = [];
    for (let i = 0; i < attr.getCount(); i++) {
        const [x, y, z] = attr.getElement(i, vec);
        for (let k = 0; k < 3; k++) positions[3*i+k] = matrix[k]*x + matrix[4+k]*y + matrix[8+k]*z + matrix[12+k];
    }
    const indices = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: attr.getCount() }, (_, i) => i);
    return { positions, indices };
}

export async function extractWorld(root, lock) {
    await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const pieces = {}, meshes = [], chunks = [];
    const trunks = [], houses = [];
    const spots = spotsOf({});
    const spotFloors = {}, markers = {};
    let offset = 0;
    function append(array) {
        const start = offset;
        const chunk = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
        chunks.push(chunk);
        offset += chunk.length;
        return [start, array.length];
    }
    for (const [id, spec] of Object.entries(WORLD_PIECES)) {
        const entry = lock.entries[id];
        if (!entry) throw new Error(`Missing world piece in library.lock.json: ${id}`);
        const files = entry.files.map(f => f.path);
        const { high } = displayFiles(id, files);
        const source = files.find(f => /collision.*\.glb$/.test(f)) ?? high;
        let collisionBytes;
        for (const f of entry.files) {
            const data = fs.readFileSync(path.join(root, f.path));
            if (crypto.createHash('sha256').update(data).digest('hex') !== f.sha256) throw new Error(`Changed game copy: ${f.path}`);
            if (f.path === source) collisionBytes = data;
        }
        const file = entry.files.find(f => f.path === high);
        pieces[id] = { version: entry.version, file: high, sha256: file.sha256, files };
        if (spec.lane === 'plants') {
            const data = JSON.parse(fs.readFileSync(path.join(root, files.find(f => /plants-game-v\d+\.json$/.test(f)))));
            for (const tree of data.trees.filter(t => t.kind !== 'old')) {
                const [x, zNorth, y] = tree.at_blender;
                trunks.push({ name: tree.id, x, y, z: -zNorth, radius: tree.trunk_r_m ?? Math.min(0.2, tree.crown_r_m / 4), height: tree.height_m });
            }
            continue;
        }
        if (spec.lane === 'houses') {
            const placement = JSON.parse(fs.readFileSync(path.join(root, files.find(f => /placement\.json$/.test(f)))));
            for (const h of placement.buildings) {
                if (!h.body) continue;
                const [x, north, floor] = h.root_at;
                houses.push({ name: h.id, x, z: -north, bottom: floor - h.seat.footing_m,
                    top: floor + (h.body.eaves ?? h.body.apex * 0.6), radius: h.body.r ?? null,
                    rectangles: (h.body.rects_world ?? []).map(rect => rect.map(([px, py]) => [px, -py])) });
            }
        }
        const header = JSON.parse(collisionBytes.toString('utf8', 20, 20 + collisionBytes.readUInt32LE(12)));
        const mill = spec.lane === 'windmill';
        if (!mill && !header.nodes.some(n => n.mesh !== undefined && n.name?.endsWith('.collision'))) continue;
        const doc = await io.readBinary(collisionBytes);
        const nodes = doc.getRoot().listNodes();
        if (spec.lane === 'way-in') {
            for (const n of nodes.filter(n => n.getName() === 'spot.barrel' || /^perch-spot\.\d+$/.test(n.getName()))) {
                const m=n.getWorldMatrix(); markers[n.getName()]={pos:[m[12],m[13],m[14]],yaw:Math.atan2(m[8],m[10])*180/Math.PI};
            }
        }
        if (spec.open) {
            const hinge = nodes.find(n => n.getName() === spec.open.node);
            if (!hinge || hinge.getRotation().some((v, i) => Math.abs(v - [0, 0, 0, 1][i]) > 1e-6)) throw new Error(`${id}: unexpected hinge orientation`);
            const a = spec.open.deg * Math.PI / 360;
            hinge.setRotation([0, Math.sin(a), 0, Math.cos(a)]);
        }
        // The v19 collision copy misses the detached garden fixture south of house 22.
        // Use the visible exterior triangles on that side, below the child's reachable height.
        if (spec.lane === 'houses') {
            const visual = await io.readBinary(fs.readFileSync(path.join(root, high)));
            const house = houses.find(h => h.name === 'house.22');
            const southWall = Math.max(...house.rectangles.flat().map(p => p[1]));
            for (const node of visual.getRoot().listNodes().filter(n => n.getParentNode()?.getName() === 'house.22_opaque' && n.getMesh())) {
                for (const prim of node.getMesh().listPrimitives()) {
                    const { positions, indices } = worldGeometry(node, prim);
                    const exterior = [];
                    for (let i = 0; i < indices.length; i += 3) {
                        const tri = [indices[i], indices[i+1], indices[i+2]];
                        if (tri.some(k => positions[k*3+2] > southWall && positions[k*3+1] < house.bottom + 3.2)) exterior.push(...tri);
                    }
                    const pack = compact(positions, exterior, false);
                    meshes.push({ lane: spec.lane, name: 'house.22.garden', extras: { collision_shape: 'mesh' }, positions: append(pack.positions), indices: append(pack.indices) });
                }
            }
        }
        for (const node of nodes) {
            const name = node.getName();
            const millWorks = mill && (name === 'windmill_works_sack' || name === 'windmill_works_pine');
            const yard = spec.lane === 'way-in' && name === 'roost_yard_earth';
            const turf = spec.lane === 'way-in' && name === 'way_ground_turf';
            // The terrain deliberately has a hole under this pavement. Its earth bed is a continuous,
            // authored walking surface between the stones. The lane has no named collider for it.
            if (!node.getMesh() || (!name.endsWith('.collision') && !yard && !turf && !millWorks)) continue;
            for (const prim of node.getMesh().listPrimitives()) {
                const { positions, indices } = worldGeometry(node, prim);
                const isHouse = spec.lane === 'houses';
                const steps = name === 'island.steps.collision';
                const source = isHouse ? houseExterior(positions, indices, houses.find(h => name === h.name + '.collision'))
                    : steps ? walkableSteps(positions, indices) : { positions, indices };
                const packed = compact(source.positions, source.indices, isHouse || yard || turf);
                const surface = name === 'island.ground.collision' || steps || yard || turf;
                if (surface) {
                    // Keep ground destinations seated on their actual authored surface after the terrain swap.
                    const pp = packed.positions, ix = packed.indices;
                    for (const [id, spot] of Object.entries(spots)) {
                        if (spot.frame !== 'world') continue;
                        const [px, py, pz] = spot.pos;
                        if (Math.abs(py) > 0.1 && !/^(hill\.|mill\.(wheel-view|spring-view)|water\.|old-tree|house\.)/.test(id)) continue;
                        let best = -Infinity;
                        for (let t = 0; t < ix.length; t += 3) {
                            const a=3*ix[t], b=3*ix[t+1], c=3*ix[t+2];
                            if (px < Math.min(pp[a],pp[b],pp[c]) || px > Math.max(pp[a],pp[b],pp[c])
                                || pz < Math.min(pp[a+2],pp[b+2],pp[c+2]) || pz > Math.max(pp[a+2],pp[b+2],pp[c+2])) continue;
                            const ux=pp[b]-pp[a], uz=pp[b+2]-pp[a+2], vx=pp[c]-pp[a], vz=pp[c+2]-pp[a+2];
                            const det=ux*vz-uz*vx;
                            if (Math.abs(det)<1e-7) continue;
                            const r=((px-pp[a])*vz-(pz-pp[a+2])*vx)/det, s=(ux*(pz-pp[a+2])-uz*(px-pp[a]))/det;
                            if (r<0 || s<0 || r+s>1.00001) continue;
                            best=Math.max(best,pp[a+1]+r*(pp[b+1]-pp[a+1])+s*(pp[c+1]-pp[a+1]));
                        }
                        if (Number.isFinite(best)) spotFloors[id]=Math.max(spotFloors[id]??-Infinity,best);
                    }
                }
                meshes.push({ lane: spec.lane, name: turf ? 'way.bank.turf' : yard ? 'roost.yard.bedding' : name.replace(/\.collision$/, ''), extras: millWorks ? { collision_shape: 'mesh', tag: 'wall' } : (yard || turf) ? { collision_shape: 'mesh', tag: turf ? 'slide' : 'ground' } : node.getExtras(), positions: append(packed.positions), indices: append(packed.indices) });
            }
        }
    }
    const bytes = Buffer.concat(chunks);
    fs.writeFileSync(path.join(root, '../../art/3d/greybox/haven-collision.bin'), bytes);
    return { pieces, collision: { file: 'haven-collision.bin', sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, trunks, houses, spotFloors, markers, meshes } };
}
