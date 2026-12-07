import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAmmo } from '../../movement/src/load-ammo-node.mjs';
import { readGlb } from '../../movement/src/ammo-world.mjs';
import { GreySim } from '../src/world.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const built = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'built-pieces.json'), 'utf8'));
const barrelGlb = readGlb(fs.readFileSync(path.join(here, '..', '..', 'movement', 'library', 'aw-barrel', 'barrel.glb')));
const Ammo = await loadAmmo();
let t0 = performance.now();
const sim = new GreySim(Ammo, { built, barrelGlb, ferry: { docked: true } });
console.log('build ms', (performance.now() - t0).toFixed(0), 'parts', sim.parts.length, 'bodies', sim.w.bodies.length, 'spots', Object.keys(sim.spots).length);
const bad = [];
for (const [name, s] of Object.entries(sim.spots)) {
    if (s.who) continue;
    sim.place(name);
    for (let i = 0; i < 30; i++) sim.step({});
    const ch = sim.ch;
    const want = s.frame === 'ferry' ? null : s.pos;
    const dy = want ? ch.pos[1] - want[1] : 0;
    const ok = ch.mode === 'ground' && Math.abs(dy) < 0.05 && ch.depth < 0.002;
    if (!ok) bad.push({ name, mode: ch.mode, dy: +dy.toFixed(3), depth: +ch.depth.toFixed(4), pos: ch.pos.map((v) => +v.toFixed(2)) });
}
console.log('spots not standing:', bad.length);
for (const b of bad) console.log(JSON.stringify(b));
