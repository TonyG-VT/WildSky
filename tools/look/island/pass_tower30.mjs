#!/usr/bin/env node
// The small pass-or-fail sheet for Orin's clock tower redrawn 30 m tall (the clock-tower-30m job, 2026-12-06): just its
// two new boards, numbered 1 and 2, each with one plain line on what it is for. Uses the windmill job's pass_sheet.mjs.
//
//   node tools/look/island/pass_tower30.mjs [OUT.png]      (default OUT/sheet-clock-tower-30m.png, and a -1920 copy)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boards } from './spec_tower30.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const outFile = process.argv[2] ?? path.join(OUT, 'sheet-clock-tower-30m.png');
const missing = boards.filter((b) => !fs.existsSync(path.join(OUT, b.name + '.png'))).map((b) => b.name);
if (missing.length) { console.error('boards not made yet:', missing.join(', ')); process.exit(1); }
const spec = {
  title: 'Orin\'s clock tower, 30 m tall: to pass or fail',
  sub: 'You said: “Yes, make it 30 m”. These two boards would take the place of boards 23 and 24 of the village pictures you passed. Everything else you passed about the tower stays.',
  foot: 'Aetherwild · Orin\'s clock tower at 30 m · 6 December · the boards are in ~/ai-runs/aetherwild-demo/look/island-refs/',
  cols: 3,
  groups: [{
    name: 'The clock tower', colour: '#6a5a8a',
    items: boards.map((b) => ({ file: path.join(OUT, b.name + '.png'), title: b.short ?? b.title, note: b.oneLine })),
  }],
  ask: '<b>How to answer</b>Say pass or fail for 1 and 2, or what to change, in your own words.',
};
const specFile = path.join(OUT, 'work', 'tower30', 'pass-sheet.json');
fs.mkdirSync(path.dirname(specFile), { recursive: true });
fs.writeFileSync(specFile, JSON.stringify(spec, null, 1));
execFileSync(process.execPath, [path.join(HERE, '..', 'turnarounds', 'pass_sheet.mjs'), specFile, outFile], { stdio: 'inherit',
  env: { ...process.env, LOOK_CHROMIUM_ARGS: process.env.LOOK_CHROMIUM_ARGS ?? '--single-process --no-zygote' } });
