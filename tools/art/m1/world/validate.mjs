// Runs the Khronos glTF validator (aetherwild/node_modules/gltf-validator) on each file given and prints one JSON
// object: per file, the counts of errors, warnings, infos and hints, and the error and warning messages.
// From aetherwild/: PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node tools/art/m1/world/validate.mjs FILE.glb ...
import { readFileSync } from 'node:fs';
import * as gv from 'gltf-validator';

const validateBytes = gv.validateBytes ?? gv.default?.validateBytes;
const out = {};
for (const path of process.argv.slice(2)) {
  const r = await validateBytes(new Uint8Array(readFileSync(path)), { maxIssues: 200 });
  const i = r.issues;
  out[path] = {
    errors: i.numErrors,
    warnings: i.numWarnings,
    infos: i.numInfos,
    hints: i.numHints,
    messages: i.messages.filter((m) => m.severity <= 1).map((m) => `${m.severity === 0 ? 'error' : 'warning'} ${m.code}: ${m.message} (${m.pointer ?? ''})`),
  };
}
console.log(JSON.stringify(out));
