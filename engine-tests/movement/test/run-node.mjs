// Runs every scenario in Node with the same ammo build and judges the marks. A quick check; the proof's numbers
// come from the page (run.mjs). Usage: node test/run-node.mjs [scenario ...] [--out FILE]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAmmo } from '../src/load-ammo-node.mjs';
import { readGlb } from '../src/ammo-world.mjs';
import { SCENARIOS, runScenario } from '../src/scenarios.mjs';
import { judge } from '../src/marks.mjs';
import { measure } from '../library/rh-camera-motion/camera-motion.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outI = args.indexOf('--out');
const out = outI >= 0 ? args.splice(outI, 2)[1] : null;
const names = args.length ? args : Object.keys(SCENARIOS);
const Ammo = await loadAmmo();
const glbs = {
    trellisGlb: readGlb(fs.readFileSync(path.join(here, '..', 'library', 'aw-trellis', 'trellis.glb'))),
    barrelGlb: readGlb(fs.readFileSync(path.join(here, '..', 'library', 'aw-barrel', 'barrel.glb'))),
};
const R = {};
for (const n of names) {
    const t0 = Date.now();
    const r = runScenario(Ammo, glbs, n);
    const m = measure(r.camLog.map((p) => p), { cutStep: 1.0 });
    r.cameraMotion = { mostTurnDegPerFrame: +(m.worst.turn.value ?? 0).toFixed(3), mostJoltUnits: +(m.worst.jolt.value ?? 0).toFixed(5), cuts: m.cuts.length };
    delete r.camLog;
    R[n] = r;
    console.log(`${n}: ${r.frames} frames, deepest ${r.maxDepthMm} mm, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
const M = judge(R);
for (const [k, v] of Object.entries(M).sort()) console.log(`${v.pass ? 'PASS' : 'FAIL'} ${k}: ${v.value}`);
if (out) fs.writeFileSync(out, JSON.stringify({ results: R, marks: M }, null, 1));
process.exitCode = Object.values(M).every((m) => m.pass) ? 0 : 1;
