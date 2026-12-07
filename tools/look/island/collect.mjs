#!/usr/bin/env node
// Copy every picked picture of Highwind Haven's reference boards into plain-named folders for the people who model:
// OUT/concepts/NN-name.ext (the concept pictures) and OUT/sheets/<board>/<view>.png (the builder views and kit
// sheets), and write OUT/sheets/index.json (board, title, files). Pictures are copied byte for byte.
//
//   node tools/look/island/collect.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boards } from './spec_island.mjs';

const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const index = [];
let n = 0;
for (const b of boards) {
  if (b.kind === 'concept') {
    if (!fs.existsSync(b.pic)) continue;
    const dir = path.join(OUT, 'concepts'); fs.mkdirSync(dir, { recursive: true });
    const dst = path.join(dir, b.name + path.extname(b.pic));
    fs.copyFileSync(b.pic, dst); n++;
    index.push({ board: b.name, title: b.title, files: [path.relative(OUT, dst)] });
  } else {
    const dir = path.join(OUT, 'sheets', b.name); fs.mkdirSync(dir, { recursive: true });
    const files = [];
    for (const t of b.tiles) {
      if (!fs.existsSync(t.file)) continue;
      const base = path.basename(t.file).replace(/^sheet-/, '');
      const dst = path.join(dir, base);
      fs.copyFileSync(t.file, dst); n++;
      files.push(path.relative(OUT, dst));
    }
    index.push({ board: b.name, title: b.title, files });
  }
}
fs.writeFileSync(path.join(OUT, 'sheets', 'index.json'), JSON.stringify(index, null, 1));
console.log(`copied ${n} pictures; index in sheets/index.json`);
