// Fit the lesson's finished exterior to the game's existing moving deck. Source art stays untouched.
// node engine-tests/greybox/tools/prepare-ferry.mjs ~/Code/nerdy-games/pieces/aetherwild/place.ferry
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { copyToDocument, prune, unpartition } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const piece = process.argv[2];
if (!piece) throw Error('Supply the studio place.ferry folder.');
const output = path.resolve(import.meta.dirname, '../../../art/3d/greybox');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder
});
const grey = await io.read(path.join(output, 'ferry-greybox.glb'));
const fixtures = grey.getRoot().listNodes().filter(n => /^ferry\.cabin\.(bench\.(port|starboard)|chart-table|stove)$/.test(n.getName()));
if (fixtures.length !== 4) throw Error('The four walkable cabin furnishings have changed.');

// Preserve the existing cabin cutaway camera. In the lesson export the helm deck was joined to the shell,
// and its balustrade and cornice to the brass fittings. Give those faces their own switchable node.
function separateHelm(doc, cabin, helm) {
    for (const prim of cabin.getMesh().listPrimitives()) {
        const positions = prim.getAttribute('POSITION');
        const indices = prim.getIndices().getArray();
        const overhead = [], below = [];
        for (let i = 0; i < indices.length; i += 3) {
            const face = indices.subarray(i, i + 3);
            const onHelm = prim.getMaterial().getName() === 'ferry.oak_deck' ||
                (prim.getMaterial().getName() !== 'ferry.oak_hull' && face.every(v => {
                    const [x, y] = positions.getElement(v, []);
                    return x < -2.30 && y >= 2.291;
                }));
            (onHelm ? overhead : below).push(...face);
        }
        if (!overhead.length) continue;
        if (!below.length) {
            cabin.getMesh().removePrimitive(prim);
            helm.addPrimitive(prim);
        } else {
            const subset = ids => doc.createAccessor().setType('SCALAR')
                .setArray(new indices.constructor(ids)).setBuffer(doc.getRoot().listBuffers()[0]);
            helm.addPrimitive(prim.clone().setIndices(subset(overhead)));
            prim.setIndices(subset(below));
        }
    }
}

// Keep the game's chart table, benches and stove exactly over their collision. The lesson was exterior only.
// Give these simple original meshes UVs in metres so their surfaces use the ship's own oak and stove metal.
function dressFixtures(doc, root) {
    const copies = copyToDocument(doc, grey, fixtures);
    const materials = new Map(doc.getRoot().listMaterials().map(m => [m.getName(), m]));
    for (const source of fixtures) {
        const node = copies.get(source);
        root.addChild(node);
        for (const prim of node.getMesh().listPrimitives()) {
            const pos = prim.getAttribute('POSITION');
            const norm = prim.getAttribute('NORMAL');
            const uv = [];
            for (let i = 0; i < pos.getCount(); i++) {
                const [x, y, z] = pos.getElement(i, []);
                const [nx, ny, nz] = norm.getElement(i, []).map(Math.abs);
                if (ny > nx && ny > nz) uv.push(x, z);
                else if (nx > nz) uv.push(z, y);
                else uv.push(x, y);
            }
            prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2')
                .setArray(new Float32Array(uv)).setBuffer(pos.getBuffer()));
            prim.setMaterial(materials.get(node.getName().endsWith('stove') ? 'ferry.brass_soot' : 'ferry.oak_hull'));
        }
    }
}

for (const [tier, source] of [['high', 'web'], ['low', 'web-lowest']]) {
    const doc = await io.read(path.join(piece, source, 'place.ferry-stage1.glb'));
    const nodes = new Map(doc.getRoot().listNodes().map(n => [n.getName(), n]));
    const root = nodes.get('place.ferry');
    // Bullet uses the shared in-game colliders on the ride frame; neither export's collision is drawn or allocated.
    for (const [name, node] of nodes) if (name.endsWith('.collision')) node.dispose();
    const helm = doc.createMesh('ferry.helm-deck');
    separateHelm(doc, nodes.get('ferry.cabin'), helm);
    separateHelm(doc, nodes.get('ferry.cabin_brass'), helm);
    root.addChild(doc.createNode('ferry.helm-deck').setMesh(helm));
    dressFixtures(doc, root);

    // Swing the arched cabin door back outside against the port wall, clear of the established walk-in.
    const a = 176 * Math.PI / 360;
    nodes.get('ferry.cabin.door').setRotation([0, Math.sin(a), 0, Math.cos(a)]);
    await doc.transform(prune({ keepAttributes: true, keepLeaves: true }), unpartition());
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
        method: EXTMeshoptCompression.EncoderMethod.QUANTIZE
    });
    await io.write(path.join(output, `ferry-${tier}.glb`), doc);
}
