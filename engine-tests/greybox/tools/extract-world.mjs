// Keep the large terrain outside the JavaScript bundle. Physics reads these
// same indexed triangles in the browser and in the Node movement checks.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { missingSources } from './embedded.mjs';
import { patchPosts, overhead } from './posts.mjs';
import { outsideCove } from './cove.mjs';
import { millCollisions } from './mill-collision.mjs';
import { riverCollisions } from './river-collision.mjs';
import { olderMeshoptName } from './meshopt-name.mjs';
import { WORLD_PIECES, displayFiles } from '../src/world-pieces.mjs';

import { spotsOf } from '../src/spots.mjs';
import { wellWallGeometry } from './well-wall.mjs';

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

function surfaceHeightAt(packed, x, z, ceiling = Infinity) {
    const pos = packed.positions, ix = packed.indices;
    let best = -Infinity;
    for (let i = 0; i < ix.length; i += 3) {
        const a = ix[i]*3, b = ix[i+1]*3, c = ix[i+2]*3;
        if (x < Math.min(pos[a],pos[b],pos[c]) || x > Math.max(pos[a],pos[b],pos[c])
            || z < Math.min(pos[a+2],pos[b+2],pos[c+2]) || z > Math.max(pos[a+2],pos[b+2],pos[c+2])) continue;
        const ux=pos[b]-pos[a], uz=pos[b+2]-pos[a+2], vx=pos[c]-pos[a], vz=pos[c+2]-pos[a+2];
        const det=ux*vz-uz*vx;
        if (Math.abs(det)<1e-7) continue;
        const r=((x-pos[a])*vz-(z-pos[a+2])*vx)/det, t=(ux*(z-pos[a+2])-uz*(x-pos[a]))/det;
        if (r<0 || t<0 || r+t>1.00001) continue;
        const y=pos[a+1]+r*(pos[b+1]-pos[a+1])+t*(pos[c+1]-pos[a+1]);
        if (y<=ceiling) best=Math.max(best,y);
    }
    return best;
}

function recordFloors(spots, spotFloors, packed, maxRise = Infinity) {
    for (const [id, spot] of Object.entries(spots)) {
        if (spot.frame !== 'world') continue;
        const [x,y,z] = spot.pos;
        if (Math.abs(y) > 0.1 && !/^(hill\.|mill\.(wheel-view|spring-view)|water\.|old-tree|house\.)/.test(id)) continue;
        const floor = surfaceHeightAt(packed, x, z, y+maxRise);
        if (Number.isFinite(floor)) spotFloors[id]=Math.max(spotFloors[id]??-Infinity,floor);
    }
}

// Some house markers intentionally lie in a joint between two raised flags. The
// controller's rounded foot rests on their edges even when a ray down its axis hits soil.
function recordDoorstep(door, spot, floors, packed) {
    const [x,y,z] = spot.pos;
    const radius = 0.28;
    let best = surfaceHeightAt(packed, x, z, y+0.25);
    for (const distance of [0.05, 0.10, 0.15, 0.20]) {
        const footCurve = radius - Math.sqrt(radius*radius - distance*distance);
        for (let i = 0; i < 8; i++) {
            const angle = i*Math.PI/4;
            const floor = surfaceHeightAt(packed, x + distance*Math.cos(angle), z + distance*Math.sin(angle), y+0.25);
            best = Math.max(best, floor - footCurve);
        }
    }
    if (Number.isFinite(best)) floors[door] = Math.max(floors[door] ?? -Infinity, best);
}

function binaryPack() {
    const chunks = [];
    let size = 0;
    return {
        append(array) {
            const chunk = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
            const start = size;
            chunks.push(chunk);
            size += chunk.length;
            return [start, array.length];
        },
        write(root, file) {
            const bytes = Buffer.concat(chunks);
            fs.writeFileSync(path.join(root, '../../art/3d/greybox', file), bytes);
            return { file, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), bytes: size };
        }
    };
}

// Each foliage seed samples only the visible terrain triangles in its two-metre cell.
function indexVisibleGround(meshes) {
    const tile = 2, buckets = new Map();
    for (const mesh of meshes) {
        const pos = mesh.positions, ix = mesh.indices;
        for (let i = 0; i < ix.length; i += 3) {
            const a=ix[i]*3, b=ix[i+1]*3, c=ix[i+2]*3;
            const cross=(pos[b]-pos[a])*(pos[c+2]-pos[a+2]) - (pos[b+2]-pos[a+2])*(pos[c]-pos[a]);
            if (cross >= -1e-9) continue;
            const minX=Math.floor(Math.min(pos[a],pos[b],pos[c])/tile), maxX=Math.floor(Math.max(pos[a],pos[b],pos[c])/tile);
            const minZ=Math.floor(Math.min(pos[a+2],pos[b+2],pos[c+2])/tile), maxZ=Math.floor(Math.max(pos[a+2],pos[b+2],pos[c+2])/tile);
            for (let x=minX;x<=maxX;x++) for (let z=minZ;z<=maxZ;z++) {
                const key=x+','+z;
                if (!buckets.has(key)) buckets.set(key,new Map());
                const bucket=buckets.get(key);
                if (!bucket.has(mesh)) bucket.set(mesh,{positions:pos, indices:[]});
                bucket.get(mesh).indices.push(ix[i],ix[i+1],ix[i+2]);
            }
        }
    }
    return (x,z) => {
        const bucket=buckets.get(Math.floor(x/tile)+','+Math.floor(z/tile));
        if (!bucket) return -Infinity;
        let top=-Infinity;
        for (const mesh of bucket.values()) top=Math.max(top,surfaceHeightAt(mesh,x,z));
        return top;
    };
}

// Ground-cover copies retain their source order, horizontal position, model, rotation and
// scale. A missing surface is an intentional cut-out in the terrain for another piece.
function writeScatterHeights(root, tier, scatter, floorAt) {
    const pack=binaryPack(), sets={};
    let start=0;
    for (const [name, rows] of Object.entries(scatter.sets)) {
        const values=new Int16Array(rows.pick.length);
        for (let i=0;i<values.length;i++) {
            // Keep the enlarged bakery floor and paved yard clear of ground cover.
            // Keep source indices stable for both plant tiers using the usual missing-seat marker.
            const x=rows.xyz_blender[3*i], z=-rows.xyz_blender[3*i+1];
            const onBakery=(x>=-29.65 && x<=-20.95 && z>=-0.9 && z<=6.8) ||
                (x>=-20.95 && x<=-17 && z>=-3.8 && z<=5.9);
            const y=onBakery ? -Infinity : floorAt(x,z);
            if (!Number.isFinite(y)) values[i]=-32768;
            else {
                const mm=Math.round(1000*y);
                if (mm<=-32768 || mm>32767) throw new Error('Plant height is outside the island range');
                values[i]=mm;
            }
        }
        sets[name]={ start, count:values.length };
        start+=values.length;
        pack.append(values);
    }
    return { ...pack.write(root, 'haven-plant-heights-' + tier + '.bin'), sets };
}

// Root crowns, house-flag ground seats and rock steps differ between the two display meshes.
// Preserve each tier's own four surfaces and fetch only the selected one alongside the town.
async function extractIsland(io, root, file, tier, spots, trunks, plants, scatter) {
    const doc = await io.readBinary(fs.readFileSync(path.join(root, file)));
    const surfaces = ['island.ground', 'island.rock', 'island.steps', 'island.pier-crowns'];
    const pack = binaryPack(), meshes = [], spotFloors = {};
    for (const node of doc.getRoot().listNodes()) {
        if (!node.getName().endsWith('.collision')) continue;
        if (!node.getMesh() || !surfaces.includes(node.getName().slice(0, -10)))
            throw new Error('Review island collision ' + node.getName());
    }
    for (const name of surfaces) {
        const node = doc.getRoot().listNodes().find(n => n.getName() === name + '.collision');
        if (!node?.getMesh()) throw new Error('Missing ' + name + '.collision in ' + file);
        for (const prim of node.getMesh().listPrimitives()) {
            const input = worldGeometry(node, prim);
            const surface = name === 'island.steps' ? walkableSteps(input.positions, input.indices) : input;
            const packed = compact(surface.positions, surface.indices, false);
            if (name === 'island.ground' || name === 'island.steps') recordFloors(spots, spotFloors, packed);
            meshes.push({ name, lane: 'island', extras: node.getExtras(), positions: pack.append(packed.positions), indices: pack.append(packed.indices) });
        }
    }
    // The tree GLB and its loose fruit share an authored root. Seat all their render LODs,
    // plus the physical trunk, on the selected tier's visible terrain at that root.
    const groundNode = doc.getRoot().listNodes().find(n => n.getName() === 'island.ground');
    const visualGround = groundNode.getMesh().listPrimitives().map(prim => worldGeometry(groundNode, prim));
    const floorAt = indexVisibleGround(visualGround);
    function plantOffsets(roots) {
        const offsets = {};
        for (const { id, x, y, z, lift = 0 } of roots) {
            const top = floorAt(x, z);
            if (!Number.isFinite(top)) throw new Error('No visible ground below plant ' + id + ' on ' + tier);
            offsets[id] = top + lift - y;
        }
        return offsets;
    }
    const trees = trunks.map(t => ({ id: t.name, x:t.x, y:t.y, z:t.z }));
    trees.push({ id: 'AWST_YoungSpring', x: -86.25, y: 20.277771, z: -79.75 });
    const rootsOf = rows => rows.map(row => ({
        id: row.id, x: row.at_gltf[0], y: row.at_gltf[1], z: row.at_gltf[2], lift: row.above_ground_m ?? 0,
    }));
    const treeOffsets = plantOffsets(trees);
    const bushOffsets = plantOffsets(rootsOf(plants.bushes));
    const windfallOffsets = plantOffsets(rootsOf(plants.fruit.filter(row => row.state === 'windfall')));
    const scatterHeights = writeScatterHeights(root, tier, scatter, floorAt);
    return { ...pack.write(root, 'haven-island-collision-' + tier + '.bin'), meshes, spotFloors, treeOffsets, bushOffsets, windfallOffsets, scatterHeights };
}

export async function extractWorld(root, lock) {
    await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const readBinary = io.readBinary.bind(io);
    io.readBinary = (bytes) => readBinary(olderMeshoptName(bytes));
    const pieces = {}, meshes = [], shared = binaryPack(), islandTiers = {};
    const append = shared.append;
    const trunks = [], houses = [];
    const plantsId = Object.keys(WORLD_PIECES).find(id => WORLD_PIECES[id].lane === 'plants');
    const plantsFile = lock.entries[plantsId].files.find(f => /plants-game-v\d+\.json$/.test(f.path));
    const plants = JSON.parse(fs.readFileSync(path.join(root, plantsFile.path)));
    const scatterFile = lock.entries[plantsId].files.find(f => /plants-scatter-game-v\d+\.json$/.test(f.path));
    const scatter = JSON.parse(fs.readFileSync(path.join(root, scatterFile.path)));
    for (const tree of plants.trees.filter(t => t.kind !== 'old')) {
        const [x, north, y] = tree.at_blender;
        trunks.push({ name: tree.id, x, y, z: -north, radius: tree.trunk_r_m ?? Math.min(0.2, tree.crown_r_m / 4), height: tree.height_m });
    }
    const spots = spotsOf({});
    const spotFloors = {}, markers = {};
    for (const [id, spec] of Object.entries(WORLD_PIECES)) {
        const entry = lock.entries[id];
        if (!entry) throw new Error(`Missing world piece in library.lock.json: ${id}`);
        const files = entry.files.map(f => f.path);
        const { high, low } = displayFiles(id, files);
        const source = files.find(f => /collision.*\.glb$/.test(f)) ?? high;
        let collisionBytes;
        for (const f of entry.files) {
            const data = fs.readFileSync(path.join(root, f.path));
            if (crypto.createHash('sha256').update(data).digest('hex') !== f.sha256) throw new Error(`Changed game copy: ${f.path}`);
            if (f.path === source) collisionBytes = data;
        }
        const file = entry.files.find(f => f.path === high);
        pieces[id] = { version: entry.version, file: high, sha256: file.sha256, files };
        if (spec.lane === 'island') {
            if (!low) throw new Error('The island needs its lighter collision package');
            islandTiers.high = await extractIsland(io, root, high, 'high', spots, trunks, plants, scatter);
            islandTiers.low = await extractIsland(io, root, low, 'low', spots, trunks, plants, scatter);
            continue;
        }
        if (spec.lane === 'plants') continue;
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
        if (!mill && !header.nodes.some(n => n.mesh !== undefined && n.name?.endsWith('.collision'))) {
            if (['square', 'way-in', 'houses', 'bakery', 'clock-tower', 'map-room'].includes(spec.lane))
                throw new Error('Missing collision source for ' + spec.lane);
            continue;
        }
        const doc = await io.readBinary(collisionBytes);
        const nodes = doc.getRoot().listNodes();
        function appendSolid(body) {
            const solid = spec.lane === 'way-in' ? outsideCove(body) : body;
            if (!solid) return;
            const { name, extras, positions, indices } = solid;
            meshes.push({ lane:spec.lane, name, extras, positions:append(positions), indices:append(indices) });
        }
        if (mill) {
            millCollisions(nodes, worldGeometry, compact).forEach(appendSolid);
            continue;
        }
        const stallDrawings = new Map(), hanging = [];
        if (source !== high) {
            const model = await io.readBinary(fs.readFileSync(path.join(root, high)));
            if (spec.lane === 'square') {
                for (const node of model.getRoot().listNodes()) {
                    if (['SQ_dressing_cloth','SQ_dressing_rope'].includes(node.getName())) {
                        for (const prim of node.getMesh().listPrimitives()) hanging.push(worldGeometry(node,prim));
                    }
                    if (node.getName() !== 'SQ_market_wood_stall') continue;
                    const prims=node.getMesh().listPrimitives();
                    if (prims.length !== 1) throw new Error('Review market wood primitives');
                    stallDrawings.set(node.getName(),worldGeometry(node,prims[0]));
                }
                if (!stallDrawings.size || hanging.length !== 2) throw new Error('Review market wood source');
            }
            for (const node of missingSources(spec.lane, model.getRoot().listNodes(), nodes)) {
                const name = node.getName().slice(0, -10);
                const extras = { ...node.getExtras(), c19: true };
                for (const primitive of node.getMesh().listPrimitives()) {
                    const { positions, indices } = worldGeometry(node, primitive);
                    const solid = { name, extras, ...compact(positions, indices, false) };
                    appendSolid(solid);
                }
            }
        }
        if (spec.lane === 'water') {
            const metadata = files.find(f => /water-pieces-v\d+\.json$/.test(f));
            const tiers = JSON.parse(fs.readFileSync(path.join(root,metadata))).tiers;
            const declared = tiers.high.collisions.map(n => n.node);
            const colliders = nodes.filter(n => n.getName().endsWith('.collision')).map(n => n.getName());
            if (JSON.stringify([...declared].sort()) !== JSON.stringify(colliders.sort()) ||
                JSON.stringify(tiers.lite.collisions) !== JSON.stringify(tiers.high.collisions)) {
                throw new Error('Water crossings do not match the registered collision nodes on both tiers');
            }
            const banks = JSON.parse(fs.readFileSync(path.join(root,'data/river-banks.json')));
            const ends = ['south','north'].map(side => nodes.find(n => n.getName() === 'crossing.clapper.pier.'+side).getWorldMatrix().slice(12,15));
            const slab = nodes.find(n => n.getName() === 'crossing.clapper.slab.collision');
            const clapper = {ends, width:slab.getExtras().collision_size[1]};
            // The tail has no raised stone. The tier's island ground is the bank,
            // including the walk into the water. Never extrude a second ledge over it.
            riverCollisions(banks,tiers.high.collisions,clapper)
                .filter(s => s.name !== 'water.tail.kerb').forEach(appendSolid);
        }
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
            const yard = spec.lane === 'way-in' && name === 'roost_yard_earth';
            const turf = spec.lane === 'way-in' && name === 'way_ground_turf';
            // The terrain deliberately has a hole under this pavement. Its earth bed is a continuous,
            // authored walking surface between the stones. The lane has no named collider for it.
            if (!node.getMesh() || (!name.endsWith('.collision') && !yard && !turf)) continue;
            for (const prim of node.getMesh().listPrimitives()) {
                const { positions, indices } = worldGeometry(node, prim);
                if (name === 'square.well.wall.collision') {
                    const ring = wellWallGeometry(positions, 0.48);
                    meshes.push({ lane: spec.lane, name: 'square.well.wall', extras: { collision_shape: 'mesh' },
                        positions: append(ring.positions), indices: append(ring.indices) });
                    continue;
                }
                const isHouse = spec.lane === 'houses';
                const source = isHouse ? houseExterior(positions, indices, houses.find(h => name === h.name + '.collision')) : { positions, indices };
                const drawing = stallDrawings.get(node.getExtras().source_surface);
                const trim = name === 'square.solid.dressing-rope.collision';
                const full = drawing ? patchPosts(source,drawing) : trim ? overhead(source,hanging.splice(0)) : source;
                if (drawing) stallDrawings.delete(node.getExtras().source_surface);
                const packed = compact(full.positions, full.indices, isHouse || yard || turf);
                // The ground is cut away below the houses' laid flags. At a door use its
                // own step or flag where it is higher than the ground, below porch eaves.
                if (isHouse) {
                    const door = name.replace(/\.collision$/, '.door');
                    if (spots[door]) recordDoorstep(door, spots[door], spotFloors, packed);
                }
                if (yard || turf) recordFloors(spots, spotFloors, packed);
                appendSolid({ name: turf ? 'way.bank.turf' : yard ? 'roost.yard.bedding' : name.replace(/\.collision$/, ''),
                    extras: (yard || turf) ? { collision_shape: 'mesh', tag: turf ? 'slide' : 'ground' } : node.getExtras(),
                    ...packed });
            }
        }
        if (stallDrawings.size || hanging.length) throw new Error('Missing matching stall collision');
    }
    // Where the roost pavement or bank turf overlaps the island, stand on the upper surface.
    for (const terrain of Object.values(islandTiers)) {
        for (const [id, y] of Object.entries(spotFloors)) terrain.spotFloors[id] = Math.max(y, terrain.spotFloors[id] ?? -Infinity);
    }
    return { pieces, collision: { ...shared.write(root, 'haven-collision.bin'), islandTiers, trunks, houses, markers, meshes } };
}
