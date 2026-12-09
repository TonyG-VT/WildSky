// Measure the current uncorrected fold and write the vertical correction into the rig map. The clip
// writer should apply the sampled correction to every top-level joint with visible geometry below
// it. The GLB root and its collision/placement markers must stay on their original track.
//   node fold-ground.mjs ungrounded.plain.glb rig-map.json [--already-grounded]
// For a second pass on an already-corrected GLB, keep its prior correction and add only the residual.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const [file, rigFile, mode] = process.argv.slice(2);
if (!file || !rigFile || (mode && mode !== '--already-grounded')) throw Error('Pass the animated plain GLB and its rig-map.json.');
const here = path.dirname(fileURLToPath(import.meta.url));
const game = path.resolve(here,'../..');
const merged = path.join(game,'engine-tests/gearlings');
const shared = process.env.GEARLING_ENGINE || (fs.existsSync(path.join(merged,'page/lib/glb.js')) ? merged
    : path.resolve(game,'../aetherwild-gearling-digger/engine-tests/gearlings'));
const [reader,skin] = await Promise.all(['glb','skin'].map(name=>import(pathToFileURL(path.join(shared,'page/lib',name+'.js')))));
const rig = JSON.parse(fs.readFileSync(rigFile,'utf8'));
const bytes = fs.readFileSync(file);
const gltf = await reader.parseGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),path.basename(file));
const parts = skin.skinnedParts(gltf);
const root = gltf.byName.get(rig.root)?.index;
if(root===undefined || !parts.length) throw Error('Missing renderable skin or Gearling root.');
const anim = gltf.animations.get('fold');
if(!anim) throw Error('The source needs its uncorrected fold clip.');
const steps = Math.round(anim.duration * 30);
if(steps<2 || Math.abs(anim.duration-steps/30)>.0001) throw Error('Expected a fold sampled at 30 fps.');
const bottom = t => skin.boxOf(skin.skinFile(gltf,parts,gltf.pose('fold',t),root)).min[1];
const start = bottom(0), end = bottom(anim.duration);
const prior = mode ? rig.fold?.ground_y_m : null;
if(mode && (!Array.isArray(prior)||prior.length!==steps+1)) throw Error('Expected the previous correction with the same frame count.');
const offset = [];
let largest = 0;
for(let i=0;i<=steps;i++) {
    const u=i/steps;
    // Retain each endpoint exactly (some wheels have sub-millimetre cleats).
    const delta=start*(1-u)+end*u-bottom(anim.duration*u);
    largest=Math.max(largest,Math.abs(delta));
    offset.push(i===0||i===steps?0:Number((delta+(prior?.[i]||0)).toFixed(6)));
}
rig.fold.ground_y_m=offset;
fs.writeFileSync(rigFile,JSON.stringify(rig,null,2)+'\n');
console.log(JSON.stringify({slug:rig.slug,frames:steps+1,clipSeconds:anim.duration,largestFloorErrorMm:Number((largest*1000).toFixed(2)),first:offset[0],last:offset.at(-1)}));
