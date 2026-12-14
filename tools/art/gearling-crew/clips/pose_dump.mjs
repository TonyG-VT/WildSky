#!/usr/bin/env node
// pose_dump.mjs: samples a clips module on a body's preview rig, for Blender preview renders of poses.
//
//   node tools/art/gearling-crew/clips/pose_dump.mjs PREVIEW-RIG.json CLIPS.mjs SHOTS.json OUT.json
//
// PREVIEW-RIG.json is what a body's script writes with --rig-only ({nodes, extra}). SHOTS.json is
// {size, samples, shots: [{file, clip, t, views, zoom}]}; OUT.json is the same with each shot's pose filled in,
// for BODY.py --preview OUT.json.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Rig } from './lib.mjs';

const [rigPath, clipsPath, shotsPath, outPath] = process.argv.slice(2);
if (!outPath) {
  console.error('usage: pose_dump.mjs PREVIEW-RIG.json CLIPS.mjs SHOTS.json OUT.json');
  process.exit(2);
}
const R = JSON.parse(fs.readFileSync(rigPath, 'utf8'));
const rig = new Rig(R.nodes);
const mod = await import(pathToFileURL(path.resolve(clipsPath)).href);
const make = mod.makeClips || mod.default;
const { clips } = make(rig, R.extra);
const byName = new Map(clips.map((c) => [c.name, c]));
const S = JSON.parse(fs.readFileSync(shotsPath, 'utf8'));
for (const shot of S.shots) {
  if (!shot.clip) continue;
  const c = byName.get(shot.clip);
  if (!c) throw new Error(`no clip "${shot.clip}"; clips: ${[...byName.keys()].join(', ')}`);
  const t = shot.t === 'end' ? c.length : Number(shot.t);
  shot.pose = c.fn(t);
}
fs.writeFileSync(outPath, JSON.stringify(S));
console.log(`posed ${S.shots.length} shots -> ${outPath}`);
