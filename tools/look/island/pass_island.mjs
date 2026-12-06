#!/usr/bin/env node
// The one numbered pass-or-fail sheet for Highwind Haven's reference pictures: every board, numbered in the order of
// the user's 14-item list, each with its title and one plain line on what it is for. Uses the windmill job's
// pass_sheet.mjs for the layout.
//
//   node tools/look/island/pass_island.mjs [OUT.png]      (default OUT/sheet-highwind-haven.png)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { groups, boards } from './spec_island.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const outFile = process.argv[2] ?? path.join(OUT, 'sheet-highwind-haven.png');
const spec = {
  title: 'Highwind Haven: reference pictures to pass or fail',
  sub: 'The island the demo happens on and everything to build on it, in the order of the list you approved. Each place has a concept picture (the roost\'s is the roost picture from look check 1), then builder drawings from every side. Anything marked as my suggestion is new: say if it should change.',
  foot: 'Aetherwild · Highwind Haven reference pictures · 6 December · the boards are in ~/ai-runs/aetherwild-demo/look/island-refs/',
  cols: 5,
  groups: groups.map((g) => ({
    name: `${g.n}. ${g.short ?? g.name}`,
    colour: g.colour,
    items: boards.filter((b) => b.group === g.n && fs.existsSync(path.join(OUT, b.name + '.png'))).map((b) => ({
      file: path.join(OUT, b.name + '.png'),
      title: b.short ?? b.title,
      note: b.oneLine,
    })),
  })).filter((g) => g.items.length),
  ask: '<b>How to answer</b>Say pass or fail for each number, or what to change in it, in your own words. Numbers you don\'t mention I\'ll treat as not yet answered, not as passed.',
};
const missing = boards.filter((b) => !fs.existsSync(path.join(OUT, b.name + '.png'))).map((b) => b.name);
if (missing.length) console.log('boards not made yet:', missing.join(', '));
const specFile = path.join(OUT, 'work', 'pass-sheet.json');
fs.writeFileSync(specFile, JSON.stringify(spec, null, 1));
execFileSync(process.execPath, [path.join(HERE, '..', 'turnarounds', 'pass_sheet.mjs'), specFile, outFile], { stdio: 'inherit',
  env: { ...process.env, LOOK_CHROMIUM_ARGS: process.env.LOOK_CHROMIUM_ARGS ?? '--single-process --no-zygote' } });
