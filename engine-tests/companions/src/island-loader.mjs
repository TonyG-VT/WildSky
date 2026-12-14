import fs from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { olderMeshoptName } from '../../greybox/tools/meshopt-name.mjs';
import { AmmoCompanionWorld } from '../../../src/companions/ammo-adapter.mjs';
import { AmmoWorld, glbNodes, readGlb } from '../../movement/src/ammo-world.mjs';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { CHAR_MASK } from '../../movement/src/controller.mjs';
import { stairRamp } from '../../../src/game/morning/stair-ramp.mjs';

export const DEFAULT_ISLAND_GLB = '/Users/tony.guillaro/Code/nerdy-games/.helpers/aetherwild-scenes-windmill-bea/dist/morning-assets/island.glb';

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMPONENT_TYPES = {
    5120: { size: 1, Array: Int8Array, read: 'getInt8' },
    5121: { size: 1, Array: Uint8Array, read: 'getUint8' },
    5122: { size: 2, Array: Int16Array, read: 'getInt16' },
    5123: { size: 2, Array: Uint16Array, read: 'getUint16' },
    5125: { size: 4, Array: Uint32Array, read: 'getUint32' },
    5126: { size: 4, Array: Float32Array, read: 'getFloat32' },
};
const INDEX_TYPES = new Set([5121, 5123, 5125]);

async function plainGlb(file) {
    const bytes = olderMeshoptName(file);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
    if (!(json.extensionsUsed ?? []).includes('EXT_meshopt_compression')) return bytes;
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.readBinary(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    for (const ext of doc.getRoot().listExtensionsUsed()) {
        if (ext.extensionName === 'EXT_meshopt_compression') ext.dispose();
    }
    await doc.transform(dequantize());
    return io.writeBinary(doc);
}

function accessor(glb, index) {
    const acc = glb.json.accessors[index];
    if (!acc || acc.bufferView === undefined) throw new Error(`Accessor ${index} has no buffer view`);
    const view = glb.json.bufferViews[acc.bufferView];
    const components = COMPONENTS[acc.type];
    const type = COMPONENT_TYPES[acc.componentType];
    if (!components || !type) throw new Error(`Unsupported accessor ${index}: ${acc.type}/${acc.componentType}`);
    const stride = view.byteStride || components * type.size;
    const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
    const values = new type.Array(acc.count * components);
    for (let i = 0; i < acc.count; i++) {
        const offset = base + i * stride;
        for (let c = 0; c < components; c++) values[i * components + c] = glb.bin[type.read](offset + c * type.size, true);
    }
    return { acc, values };
}

function worldPositions(glb, index, matrix) {
    const { acc, values } = accessor(glb, index);
    if (acc.componentType !== 5126 || acc.type !== 'VEC3') throw new Error(`Position accessor ${index} must be float VEC3 after dequantization`);
    const out = new Float64Array(values.length);
    for (let i = 0; i < values.length; i += 3) {
        const x = values[i], y = values[i + 1], z = values[i + 2];
        out[i] = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
        out[i + 1] = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
        out[i + 2] = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
    }
    return out;
}

function addCollision(raw, glb, node) {
    const A = raw.A;
    const mesh = glb.json.meshes[node.node.mesh];
    const triangles = new A.btTriangleMesh(true, false);
    const a = new A.btVector3(0, 0, 0), b = new A.btVector3(0, 0, 0), c = new A.btVector3(0, 0, 0);
    let triangleCount = 0;
    try {
        for (const primitive of mesh.primitives) {
            if ((primitive.mode ?? 4) !== 4) throw new Error(`${node.name}: collision primitive must use TRIANGLES mode`);
            const positions = worldPositions(glb, primitive.attributes.POSITION, node.matrix);
            const indices = primitive.indices === undefined ? null : accessor(glb, primitive.indices);
            if (indices && (indices.acc.type !== 'SCALAR' || !INDEX_TYPES.has(indices.acc.componentType))) {
                throw new Error(`${node.name}: indices must be unsigned-byte, unsigned-short, or unsigned-int scalars`);
            }
            const count = indices ? indices.values.length : positions.length / 3;
            if (count % 3 !== 0) throw new Error(`${node.name}: triangle index count ${count} is not divisible by three`);
            for (let i = 0; i < count; i += 3) {
                const ia = indices ? indices.values[i] : i;
                const ib = indices ? indices.values[i + 1] : i + 1;
                const ic = indices ? indices.values[i + 2] : i + 2;
                if (ia >= positions.length / 3 || ib >= positions.length / 3 || ic >= positions.length / 3) {
                    throw new Error(`${node.name}: triangle index exceeds its position accessor`);
                }
                a.setValue(positions[ia * 3], positions[ia * 3 + 1], positions[ia * 3 + 2]);
                b.setValue(positions[ib * 3], positions[ib * 3 + 1], positions[ib * 3 + 2]);
                c.setValue(positions[ic * 3], positions[ic * 3 + 1], positions[ic * 3 + 2]);
                triangles.addTriangle(a, b, c, false);
                triangleCount++;
            }
        }
    } finally {
        A.destroy(a);
        A.destroy(b);
        A.destroy(c);
    }
    const shape = new A.btBvhTriangleMeshShape(triangles, true, true);
    shape.setMargin(0.001);
    raw.keep = raw.keep ?? [];
    raw.keep.push(triangles);
    const id = raw.add(shape, { tag: node.name, info: { node: node.index } });
    return { name: node.name, id, triangleCount, mesh: triangles, shape };
}

function surfaceOf(glb, node) {
    const mesh = glb.json.meshes[node.node.mesh];
    const positions = [], indices = [];
    for (const primitive of mesh.primitives) {
        const points = worldPositions(glb, primitive.attributes.POSITION, node.matrix);
        const base = positions.length / 3;
        for (const value of points) positions.push(value);
        if (primitive.indices !== undefined) {
            const { values } = accessor(glb, primitive.indices);
            for (const index of values) indices.push(base + index);
        } else for (let i = 0; i < points.length / 3; i++) indices.push(base + i);
    }
    return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

function addSurfaceCollision(raw, surface, name) {
    const A = raw.A;
    const triangles = new A.btTriangleMesh(true, false);
    const a = new A.btVector3(0, 0, 0), b = new A.btVector3(0, 0, 0), c = new A.btVector3(0, 0, 0);
    const positions = surface.positions, indices = surface.indices;
    for (let i = 0; i < indices.length; i += 3) {
        for (const [target, index] of [[a, indices[i]], [b, indices[i + 1]], [c, indices[i + 2]]]) {
            target.setValue(positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2]);
        }
        triangles.addTriangle(a, b, c, false);
    }
    A.destroy(a); A.destroy(b); A.destroy(c);
    const shape = new A.btBvhTriangleMeshShape(triangles, true, true);
    shape.setMargin(0.001);
    raw.keep = raw.keep ?? [];
    raw.keep.push(triangles);
    const id = raw.add(shape, { tag: 'stairs', info: { generated: true } });
    return { name, id, triangleCount: indices.length / 3, mesh: triangles, shape };
}

export async function loadIsland({ file = process.env.AW_ISLAND_GLB ?? DEFAULT_ISLAND_GLB, Ammo = null, frames = [], frameOf = () => 'world', gameRamps = false } = {}) {
    let bytes;
    try {
        bytes = await fs.readFile(file);
    } catch (cause) {
        throw new Error(`Unable to read island GLB at ${file}. Set AW_ISLAND_GLB to a readable island.glb.`, { cause });
    }
    // A finished build's models are gzipped (tools/morning/world-assets.mjs).
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
    const glb = readGlb(await plainGlb(bytes));
    const nodes = glbNodes(glb).filter((node) => node.name.endsWith('.collision') && node.node.mesh !== undefined);
    if (nodes.length !== 4) throw new Error(`${file}: expected four .collision meshes, found ${nodes.length}`);
    const raw = new AmmoWorld(Ammo ?? await loadAmmo());
    const colliders = nodes.map((node) => gameRamps && node.name === 'island.steps.collision'
        ? addSurfaceCollision(raw, stairRamp([surfaceOf(glb, node)]), 'island.steps.ramp.collision')
        : addCollision(raw, glb, node));
    const world = new AmmoCompanionWorld(raw, { mask: CHAR_MASK, frames, frameOf, staticGround: true });
    return { world, raw, glb, colliders };
}
