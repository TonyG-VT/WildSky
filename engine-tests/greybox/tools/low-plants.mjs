// Rebuild the low-tier display from the locked v28 export, retaining its original LOD meshes and KTX2 textures.
// node engine-tests/greybox/tools/low-plants.mjs <placed.glb> <manifest.json> <low.glb>
import fs from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [placed, manifest, output] = process.argv.slice(2);
const game = JSON.parse(await fs.readFile(manifest, 'utf8'));
if (game.switch_m.low.full !== 0) throw Error('The low tier now draws full-detail trees. Revisit the lower-resolution export.');
const names = new Set([
    ...game.trees.filter(tree => tree.id !== 'AWP_Tree_Old').flatMap(tree => [...tree.nodes.L1, ...tree.nodes.L2]),
    ...game.small.filter(prop => prop.id !== 'AWP_Tree_Old_Swing').flatMap(prop => [...prop.nodes.full, ...prop.nodes.L1]),
    ...game.far.map(cluster => cluster.id)
]);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder
});
const doc = await io.read(placed);
for (const node of doc.getRoot().listNodes()) {
    if (!names.delete(node.getName())) node.dispose();
}
if (names.size) throw Error('Missing plant nodes: ' + [...names].join(', '));
await doc.transform(prune({ keepAttributes: true }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({
    method: EXTMeshoptCompression.EncoderMethod.QUANTIZE
});
await io.write(output, doc);
