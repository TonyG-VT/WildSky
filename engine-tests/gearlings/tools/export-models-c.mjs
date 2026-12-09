#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GEARLINGS = path.resolve(HERE, '..');
const REPO = path.resolve(GEARLINGS, '..', '..');
const MODELS = path.join(GEARLINGS, 'models');
const OUT = path.join(GEARLINGS, 'out', 'web-export-models-c');
const requested = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const slugs = requested.length ? requested : ['hopper', 'boat', 'flyer'];

for (const slug of slugs) {
  const dir = path.join(MODELS, slug);
  const rig = JSON.parse(fs.readFileSync(path.join(dir, 'rig-map.json'), 'utf8'));
  const fullSource = path.join(dir, `${slug}.plain.glb`);
  const liteSource = path.join(dir, `${slug}.lite.plain.glb`);
  for (const file of [fullSource, liteSource, path.join(REPO, 'tools', 'art', 'gearling-crew', 'clips', `${slug}.mjs`)]) {
    if (!fs.existsSync(file)) throw new Error(`missing ${file}`);
  }
  for (const [id, source] of [[slug, fullSource], [`${slug}.lite`, liteSource]]) {
    const clips = spawnSync(process.execPath, [
      path.join(REPO, 'tools', 'art', 'gearling-crew', 'write_clips.mjs'), source,
      path.join(REPO, 'tools', 'art', 'gearling-crew', 'clips', `${slug}.mjs`), source,
      '--rig', path.join(dir, 'rig-map.json'), '--report', path.join(dir, `${id}.clips-report.json`),
    ], { cwd: REPO, stdio: 'inherit', timeout: 120000 });
    if (clips.status !== 0) throw new Error(`${id}: plain clip generation failed`);
  }
  const markers = Array.isArray(rig.markers) ? rig.markers : Object.keys(rig.markers || {});
  const collision = typeof rig.collision === 'string' ? rig.collision : rig.collision?.node;
  const expectedNodes = [...new Set([...(rig.expect_nodes || []), ...(collision ? [collision] : [])])];
  const entry = (id, source) => [
    `  - id: ${id}`,
    `    source: ${JSON.stringify(source)}`,
    '    preset: gearling',
    '    before_first_play: true',
    '    manifest_extras: all',
    `    expect_markers: ${JSON.stringify(markers)}`,
    `    expect_nodes: ${JSON.stringify(expectedNodes)}`,
  ].join('\n');
  const config = [
    'schema: aetherwild-web-export/1',
    `note: Look C ${slug}, full and lite game copies from the same plain source and clip module.`,
    'out_dir: ./out',
    'plain_dir: plain',
    'manifest: manifest.json',
    'evidence_dir: ./evidence',
    'render: { capture_height_px: 1800, fov_deg: 45 }',
    'model_defaults:',
    '  geometry: { meshopt: true, position_bits: 16, position_grid: file, texcoord_bits: 16, color_bits: 12, weight_bits: 8 }',
    'presets:',
    '  gearling:',
    '    seen_from_m: 1.5',
    '    detail_views: [eye.L]',
    '    textures:',
    '      baseColor: { max_size: auto, codec: uastc, level: 4, rdo: false, zstd: 20, drop: if_flat }',
    '      normal: { max_size: 1024, codec: uastc, level: 2, rdo: false, zstd: 20, drop: if_flat }',
    '      metallicRoughness: { max_size: 1024, codec: uastc, level: 2, rdo: false, zstd: 20, drop: if_flat }',
    '      occlusion: { max_size: auto, codec: uastc, level: 2, rdo: false, zstd: 20, drop: if_flat }',
    '      emissive: { max_size: auto, codec: uastc, level: 2, rdo: false, zstd: 20, drop: if_flat }',
    'models:',
    entry(slug, fullSource),
    entry(`${slug}.lite`, liteSource),
    '',
  ].join('\n');
  const work = path.join(OUT, slug);
  fs.mkdirSync(work, { recursive: true });
  const configFile = path.join(work, 'export.yaml');
  fs.writeFileSync(configFile, config);
  const run = spawnSync(process.execPath, [path.join(REPO, 'tools', 'art', 'export_web.mjs'), configFile, '--cache', path.join(work, 'cache')], {
    cwd: REPO,
    stdio: 'inherit',
    timeout: 600000,
  });
  if (run.status !== 0) throw new Error(`${slug}: web export failed with exit ${run.status}`);
  for (const [id, target] of [[slug, `${slug}.glb`], [`${slug}.lite`, `${slug}.lite.glb`]]) {
    const output = path.join(work, 'out', `${id}.glb`);
    if (!fs.existsSync(output)) throw new Error(`${slug}: exporter wrote no ${output}`);
    fs.copyFileSync(output, path.join(dir, target));
  }
  fs.copyFileSync(path.join(work, 'out', 'manifest.json'), path.join(dir, 'web-manifest.json'));
  const exact = spawnSync(process.execPath, [
    path.join(GEARLINGS, 'tools', 'exact-animation-translations.mjs'), slug,
  ], { cwd: REPO, stdio: 'inherit', timeout: 120000 });
  if (exact.status !== 0) throw new Error(`${slug}: exact animation finalization failed`);
  for (const [id, clipFile] of [[slug, `${slug}.glb`], [`${slug}.lite`, `${slug}.lite.glb`]]) {
    const check = spawnSync(process.execPath, [
      path.join(REPO, 'tools', 'art', 'gearling-crew', 'write_clips.mjs'), '--check', path.join(dir, clipFile),
      path.join(REPO, 'tools', 'art', 'gearling-crew', 'clips', `${slug}.mjs`),
      '--rig', path.join(dir, 'rig-map.json'), '--tolerance', 'web',
      '--report', path.join(dir, `${id}.clip-check.json`),
    ], { cwd: REPO, stdio: 'inherit', timeout: 120000 });
    if (check.status !== 0) throw new Error(`${id}: web clip check failed with exit ${check.status}`);
  }
  console.log(`${slug}: web and lite files exported, clips verified`);
}
