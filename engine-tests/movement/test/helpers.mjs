import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAmmo } from '../src/load-ammo-node.mjs';
import { readGlb } from '../src/ammo-world.mjs';
import { Sim } from '../src/sim.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
let ammo = null;
export async function makeSim(opts = {}) {
    ammo = ammo ?? await loadAmmo();
    const trellisGlb = readGlb(fs.readFileSync(path.join(here, '..', 'library', 'aw-trellis', 'trellis.glb')));
    const barrelGlb = readGlb(fs.readFileSync(path.join(here, '..', 'library', 'aw-barrel', 'barrel.glb')));
    return new Sim(ammo, { trellisGlb, barrelGlb, ...opts });
}
