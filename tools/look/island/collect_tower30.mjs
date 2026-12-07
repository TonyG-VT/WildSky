#!/usr/bin/env node
// Copy the picked pictures of the 30 m clock tower's boards into the plain-named folders for the people who model, the
// way collect.mjs does for the island's boards, without touching the other boards' entries:
// OUT/concepts/10a-clock-tower-30m.png, OUT/sheets/10b-clock-tower-30m-views/<view>.png, and their two entries added to
// (or replaced in) OUT/sheets/index.json. Pictures are copied byte for byte.   node tools/look/island/collect_tower30.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boards } from './spec_tower30.mjs';

const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const indexFile = path.join(OUT, 'sheets', 'index.json');
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : [];
let n = 0;
for (const b of boards) {
  let entry;
  if (b.kind === 'concept') {
    const dir = path.join(OUT, 'concepts'); fs.mkdirSync(dir, { recursive: true });
    const dst = path.join(dir, b.name + path.extname(b.pic));
    fs.copyFileSync(b.pic, dst); n++;
    entry = { board: b.name, title: b.title, files: [path.relative(OUT, dst)] };
  } else {
    const dir = path.join(OUT, 'sheets', b.name); fs.mkdirSync(dir, { recursive: true });
    const files = [];
    for (const t of b.tiles) {
      if (!fs.existsSync(t.file)) continue;
      const dst = path.join(dir, path.basename(t.file));
      fs.copyFileSync(t.file, dst); n++;
      files.push(path.relative(OUT, dst));
    }
    entry = { board: b.name, title: b.title, files };
  }
  const at = index.findIndex((e) => e.board === b.name);
  if (at >= 0) index[at] = entry; else index.push(entry);
}
fs.writeFileSync(indexFile, JSON.stringify(index, null, 1));
console.log(`copied ${n} pictures; ${boards.length} entries in sheets/index.json (now ${index.length})`);
