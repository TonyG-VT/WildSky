#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const EYE_RECESS = 0.011;
const RIM_RECESS = 0.006;
const CLASP_RECESS = 0.005;
const slugs = process.argv.slice(2).filter((a) => !a.startsWith('--'));
for (const slug of slugs.length ? slugs : ['hopper', 'boat', 'flyer']) {
  const dir = path.join(REPO, 'engine-tests', 'gearlings', 'models', slug);
  const rigFile = path.join(dir, 'rig-map.json');
  const rig = JSON.parse(fs.readFileSync(rigFile, 'utf8'));
  if (!rig.fold?.mounts) throw new Error(`${slug}: no fold.mounts`);
  const previousEyes = rig.fold.recess_m?.eyes ?? EYE_RECESS;
  const previousRims = rig.fold.recess_m?.eye_rims ?? RIM_RECESS;
  const previousClasps = rig.fold.recess_m?.clasps ?? CLASP_RECESS;
  for (const side of ['L', 'R']) {
    if (!rig.fold.mounts[`eye-rim.${side}`]) throw new Error(`${slug}: rebuild with separate eye-rim joints first`);
    rig.fold.mounts[`eye-mount.${side}`].translation[2] += previousEyes - EYE_RECESS;
    rig.fold.mounts[`eye-rim.${side}`].translation[2] += previousRims - RIM_RECESS;
    rig.fold.mounts[`clasp.${side}`].translation[0] += (side === 'L' ? -1 : 1) * (CLASP_RECESS - previousClasps);
  }
  rig.fold.recess_m = { eyes: EYE_RECESS, eye_rims: RIM_RECESS, clasps: CLASP_RECESS };
  rig.fold.recess_note = 'Only in the folded block: fittings move inward so every eye, lid and clasp stays inside the 20 cm envelope. Working bodies are unchanged.';
  fs.writeFileSync(rigFile, JSON.stringify(rig, null, 2) + '\n');
  for (const suffix of ['plain', 'lite.plain']) {
    const model = path.join(dir, `${slug}.${suffix}.glb`);
    if (!fs.existsSync(model)) continue;
    const run = spawnSync(process.execPath, [
      path.join(REPO, 'tools', 'art', 'gearling-crew', 'write_clips.mjs'), model,
      path.join(REPO, 'tools', 'art', 'gearling-crew', 'clips', `${slug}.mjs`), model,
      '--rig', rigFile,
      '--report', path.join(dir, `${slug}.${suffix}.clips-report.json`),
    ], { cwd: REPO, stdio: 'inherit', timeout: 120000 });
    if (run.status !== 0) throw new Error(`${slug}.${suffix}: clip update failed`);
  }
  console.log(`${slug}: folded fittings recessed and clips updated`);
}
