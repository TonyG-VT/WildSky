// Loads the vendored ammo build in Node (the page loads the same two files with a script tag). The repo is
// "type": "module", so require() would read ammo.wasm.js as an ES module; run it as the CommonJS file it is.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export async function loadAmmo() {
    const dir = path.join(here, '..', 'vendor', 'ammo');
    const file = path.join(dir, 'ammo.wasm.js');
    const mod = { exports: {} };
    const require = createRequire(file);
    new Function('module', 'exports', 'require', '__filename', '__dirname', fs.readFileSync(file, 'utf8'))(mod, mod.exports, require, file, dir);
    const factory = mod.exports;
    return factory({ wasmBinary: fs.readFileSync(path.join(dir, 'ammo.wasm.wasm')) });
}
