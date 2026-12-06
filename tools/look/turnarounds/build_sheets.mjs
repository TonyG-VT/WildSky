#!/usr/bin/env node
// Put the picked pictures into OUT/sheets/<piece>/ under plain names: the files the modellers read.
//
//   node tools/look/turnarounds/build_sheets.mjs [PIECE ...]      (no names: every piece in picks.json)
//
// picks.json (beside this script) says, for each piece, which draft was picked for each view:
//   "turnaround": { "height": 1200, "views": { "front": FILE, "left": FILE, ... } }
//        the views stood side by side at one size on one flat #DCDCDC plate (turnaround.png and .json),
//        and each view alone on the same plate at its own size (view-NAME.png);
//   "strips": { "head": FILE }       a picture that is already one strip, lifted onto the flat plate (head.png);
//   "copies": { "eyes.jpg": FILE }   copied as it is.
// FILE is a path under OUT/work, or "cut:NAME" for look-art's cut-outs (look/work/cut/NAME), or an absolute
// path; "@alpha" after it marks a cut-out with a see-through background. A missing file is reported and
// that part is skipped, so the script can run while pictures are still being drawn.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// TURN_OUT and TURN_PICKS point a later job at its own folder and picks (the look5-windmill job, 2026-12-06).
const OUT = process.env.TURN_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/turnarounds');
const WORK = path.join(OUT, 'work');
const CUT = path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/work/cut');
const picks = JSON.parse(fs.readFileSync(process.env.TURN_PICKS ?? path.join(HERE, 'picks.json'), 'utf8'));
const want = process.argv.slice(2);

function resolve(spec) {
  const [f, ...flags] = spec.split('@');
  let p = f;
  if (f.startsWith('cut:')) p = path.join(CUT, f.slice(4));
  else if (f.startsWith('~/')) p = path.join(os.homedir(), f.slice(2));
  else if (!path.isAbsolute(f)) p = path.join(WORK, f);
  return { p, arg: [p, ...flags].join('@') };
}
const assemble = (args) => execFileSync('node', [path.join(HERE, 'assemble_sheet.mjs'), ...args], { encoding: 'utf8' });

for (const [piece, spec] of Object.entries(picks)) {
  if (piece.startsWith('_')) continue;
  if (want.length && !want.includes(piece)) continue;
  const dir = path.join(OUT, 'sheets', piece);
  fs.mkdirSync(dir, { recursive: true });
  const made = []; const missing = [];
  if (spec.turnaround) {
    const t = spec.turnaround;
    const views = Object.entries(t.views).map(([name, s]) => ({ name, ...resolve(s) }));
    const gone = views.filter((v) => !fs.existsSync(v.p));
    if (gone.length) missing.push(...gone.map((v) => `turnaround ${v.name}`));
    else {
      assemble([path.join(dir, 'turnaround.png'), '--height', String(t.height ?? 1200), '--gap', String(t.gap ?? 110), '--margin', String(t.margin ?? 70), ...views.map((v) => `${v.name}=${v.arg}`)]);
      made.push('turnaround.png');
      for (const v of views) {
        assemble([path.join(dir, `view-${v.name}.png`), '--height', 'keep', '--margin', '50', `${v.name}=${v.arg}`]);
        fs.rmSync(path.join(dir, `view-${v.name}.json`));
        made.push(`view-${v.name}.png`);
      }
    }
  }
  for (const [name, s] of Object.entries(spec.strips ?? {})) {
    const r = resolve(s);
    if (!fs.existsSync(r.p)) { missing.push(name); continue; }
    assemble([path.join(dir, `${name}.png`), '--height', 'keep', '--margin', '50', `${name}=${r.arg}`]);
    fs.rmSync(path.join(dir, `${name}.json`));
    made.push(`${name}.png`);
  }
  for (const [name, s] of Object.entries(spec.copies ?? {})) {
    const r = resolve(s);
    if (!fs.existsSync(r.p)) { missing.push(name); continue; }
    fs.copyFileSync(r.p, path.join(dir, name));
    made.push(name);
  }
  console.log(`${piece}: ${made.length} file(s)` + (missing.length ? `; not there yet: ${missing.join(', ')}` : ''));
}
