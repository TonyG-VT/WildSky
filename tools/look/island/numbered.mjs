#!/usr/bin/env node
// Copy each board as OUT/pass-sheet-in/N-short-title.png, numbered as on the pass sheet, so the lead can send them
// in order. Byte-for-byte copies of the 1920x1080 boards.   node tools/look/island/numbered.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boards } from './spec_island.mjs';
const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const dir = path.join(OUT, 'pass-sheet-in'); fs.mkdirSync(dir, { recursive: true });
let n = 0;
for (const b of boards) {
  const src = path.join(OUT, b.name + '.png'); if (!fs.existsSync(src)) continue;
  n++;
  const slug = (b.short ?? b.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  fs.copyFileSync(src, path.join(dir, `${String(n).padStart(2, '0')}-${slug}.png`));
}
console.log(n, 'boards copied to', dir);
