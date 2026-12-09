// Compress the checked animated plain forms using the game's own export entry point.
// Run from the worktree: node tools/art/gearling-crew/export_models_a.mjs crawler /path/to/workdir
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const [slug, work] = process.argv.slice(2);
if (!['crawler','tractor','rover'].includes(slug) || !work) throw Error('Expected crawler, tractor or rover and a work directory');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const model=path.join(root,'engine-tests/gearlings/models',slug);
const rig=JSON.parse(fs.readFileSync(path.join(model,'rig-map.json'),'utf8'));
const preset=YAML.parse(fs.readFileSync(path.join(root,'tools/art/export-example.yaml'),'utf8')).presets.gearling;
const build=fs.mkdtempSync(path.join(path.resolve(work),slug+'-export-'));
const out=path.join(build,'web');
const config={schema:'aetherwild-web-export/1',out_dir:out,plain_dir:'plain',manifest:'manifest.json',
  evidence_dir:path.join(build,'checks'),render:{capture_height_px:1800,fov_deg:45},
  model_defaults:{geometry:{meshopt:true,position_bits:14,position_grid:'file',texcoord_bits:16,color_bits:12,weight_bits:8}},
  presets:{gearling:{...preset,detail_views:['eye.L']}},
  models:['','.lite'].map(suffix=>({id:slug+suffix,source:path.join(model,slug+suffix+'.plain.glb'),
    preset:'gearling',before_first_play:true,manifest_extras:'all',
    expect_nodes:[...rig.expect_nodes,rig.collision],expect_markers:rig.markers}))};
const file=path.join(build,'export.yaml');
fs.writeFileSync(file,YAML.stringify(config));
const render=spawnSync(process.execPath,['--import',path.join(root,'tools/art/gearling-crew/studio_blender.mjs'),path.join(root,'tools/art/export_web.mjs'),file,'--jobs','1','--render-size','512'],
 {stdio:'inherit'});
if(render.status!==0)process.exit(render.status||1);
// Verify the web copy and its normalized plain counterpart against the manifest
// before replacing any model, then verify the installed bytes and write the manifest last.
const manifest = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
const expectedIds = [slug, slug + '.lite'];
if (!manifest.complete || manifest.files.map(entry => entry.id).sort().join() !== expectedIds.sort().join()) {
  throw new Error('The export manifest must contain both requested models.');
}
const copies = manifest.files.flatMap(entry => [entry, entry.plain]);
function verify(directory, entry) {
  const bytes = fs.readFileSync(path.join(directory, entry.path));
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== entry.bytes || hash !== entry.sha256) {
    throw new Error('Manifest bytes or SHA-256 differ for ' + entry.path);
  }
}
for (const entry of copies) verify(out, entry);
fs.mkdirSync(path.join(model, 'plain'), {recursive:true});
for (const entry of copies) {
  fs.copyFileSync(path.join(out, entry.path), path.join(model, entry.path));
  verify(model, entry);
}
fs.copyFileSync(path.join(out, 'manifest.json'), path.join(model, 'manifest.json'));
console.log('Validated compressed copies and manifest in ' + model);
