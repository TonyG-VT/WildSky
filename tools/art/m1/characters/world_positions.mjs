// A second, independent reading of where each node sits: glTF-Transform (already in aetherwild/node_modules)
// reads the GLB and gives every node's world matrix at rest, which check_positions in clip_report.py compares with
// gltf_io.py's. It touches nothing but the files named.
// Usage: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node world_positions.mjs OUT.json FILE.glb [FILE.glb ...]
import fs from "fs";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "..", "..", "..", "node_modules");
const { NodeIO } = require(path.join(root, "@gltf-transform", "core"));
const { ALL_EXTENSIONS } = require(path.join(root, "@gltf-transform", "extensions"));

const [out, ...files] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const result = {};
for (const f of files) {
  const doc = await io.readBinary(new Uint8Array(fs.readFileSync(f)));
  const nodes = {};
  for (const n of doc.getRoot().listNodes()) {
    const m = n.getWorldMatrix();
    nodes[n.getName()] = [m[12], m[13], m[14]];
  }
  result[path.basename(f)] = { version: "glTF-Transform " + require(path.join(root, "@gltf-transform", "core", "package.json")).version, nodes };
  console.log(`${path.basename(f)}: ${Object.keys(nodes).length} nodes`);
}
fs.writeFileSync(out, JSON.stringify(result, null, 1));
