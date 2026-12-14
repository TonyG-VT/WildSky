// Produce a geometry-only *decoded* copy of the actual shipped mesh for Blender's GLTF importer.
// Preserve skin, rest hierarchy and morph targets. NONE of these geometry bytes come from the plain GLB.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const require = createRequire(path.join(process.cwd(),'package.json'));
const load = p => import(pathToFileURL(require.resolve(p)));
const {NodeIO} = await load('@gltf-transform/core');
const {ALL_EXTENSIONS} = await load('@gltf-transform/extensions');
const {dequantize} = await load('@gltf-transform/functions');
const {MeshoptDecoder} = await load('meshoptimizer');
await MeshoptDecoder.ready;
const [src,dst] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const doc = await io.read(src);
const root = doc.getRoot();
const required = root.listExtensionsRequired().map(e=>e.extensionName);
if (!required.includes('EXT_meshopt_compression')) throw Error('Expected a compressed shipping input.');
// Rest silhouette needs geometry, morph targets and skinning. Blender cannot import the KTX2 shading.
for (const material of root.listMaterials()) material.dispose();
for (const texture of root.listTextures()) texture.dispose();
for (const e of root.listExtensionsUsed()) {
  if (['EXT_meshopt_compression','KHR_texture_basisu'].includes(e.extensionName)) e.dispose();
}
await doc.transform(dequantize());
await io.write(dst,doc);
const digest = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const info={source:path.resolve(src),source_sha256:digest(src),decoded:path.resolve(dst),decoded_sha256:digest(dst),required,meshes:root.listMeshes().map(m=>m.getName()),transform:'meshopt decoder applied; quantized attributes mapped to floating point; materials detached for geometry-only check; no simplification, geometry fitting or resampling'};
fs.writeFileSync(dst+'.json',JSON.stringify(info,null,2)+'\n');
console.log(JSON.stringify(info));
