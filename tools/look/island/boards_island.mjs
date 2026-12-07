#!/usr/bin/env node
// Boards for Highwind Haven's reference pictures (the island-refs job, 2026-12-06): one concept board per place
// (the picture big, what it is for, in words, the user's words behind it, Claude's suggestions marked) and one or more
// builder-view boards (flat views and close-ups on the modeller's grey plates). Same page style as the turnaround and
// windmill boards (../turnarounds/boards_lib.mjs): 3840x2160 pages with 1920x1080 copies.
//
//   node tools/look/island/boards_island.mjs SPEC.mjs [NAME ...]
//
// SPEC.mjs exports `boards`: [{ name, kind: 'concept'|'views', title, sub, ... }] (see spec_island.mjs). Every
// picture on a board is a picked picture or a crop of one: nothing is drawn here. Writes OUT/NAME.png and
// OUT/4k/NAME.png, where OUT is ISLAND_OUT (default ~/ai-runs/aetherwild-demo/look/island-refs).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { title, foot, head, para, cap, plate, render } from '../turnarounds/boards_lib.mjs';

const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const WORK = path.join(OUT, 'work');
const FOOT = 'Aetherwild · Highwind Haven reference pictures · 6 December';
const quote = (t) => `<span style="font-style:italic">“${t}”</span>`;
const list = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

// A concept board: the picture big on the left; on the right what it is for, the user's words and Claude's
// suggestions; in words underneath.
async function conceptBoard(b) {
  let h = title(b.title, b.sub);
  const pb = { x: 96, y: 262, w: 2520, h: 1418 };
  const p = await plate(b.pic, pb, { cover: !!b.cover });
  h += p.html + cap(pb.x + pb.w / 2, pb.y + pb.h + 12, b.picTitle ?? 'The concept picture', b.picSub ?? '', pb.w);
  const rx = 2680; const rw = 1064; let y = 262;
  h += head(rx, y, rw, 'What it is for');
  h += para(rx, y + 90, rw, b.forLine);
  y += 90 + 46 * Math.ceil(b.forLine.length / 52) + 60;
  if (b.yourWords) {
    h += head(rx, y, rw, 'Your words');
    h += para(rx, y + 90, rw, b.yourWords.map(quote).join(' '));
    y += 90 + 46 * Math.ceil(b.yourWords.join(' ').length / 50) + 60;
  }
  if (b.planWords) {
    h += head(rx, y, rw, 'From the plan you approved');
    h += para(rx, y + 90, rw, b.planWords.map(quote).join(' '));
    y += 90 + 46 * Math.ceil(b.planWords.join(' ').length / 50) + 60;
  }
  if (b.calls?.length) {
    h += head(rx, y, rw, 'My suggestions');
    h += para(rx, y + 90, rw, list(b.calls));
  }
  if (b.words) {
    h += head(96, 1840, 2520, 'In words');
    h += para(96, 1930, 2520, b.words);
  }
  h += foot(FOOT);
  return { name: b.name, html: h };
}

// A views board: tiles of flat views and close-ups, each on its grey plate with a caption, in one or two rows.
async function viewsBoard(b) {
  let h = title(b.title, b.sub);
  const tiles = b.tiles.filter((t) => fs.existsSync(t.file));
  const missing = b.tiles.filter((t) => !fs.existsSync(t.file)).map((t) => t.file);
  if (missing.length) console.log(`  ${b.name}: missing ${missing.length} picture(s): ${missing.map((m) => path.basename(m)).join(', ')}`);
  const rows = b.rows ?? (tiles.length <= 4 ? [tiles.length] : [Math.ceil(tiles.length / 2), Math.floor(tiles.length / 2)]);
  const g = 26; const top = 262; const capH = 130; const avail = 2160 - top - 110;
  const rowH = (avail - rows.length * capH - (rows.length - 1) * 30) / rows.length;
  let i = 0; let y = top;
  for (const n of rows) {
    const row = tiles.slice(i, i + n); i += n;
    // widths in proportion to each picture's own shape, so tall and wide views both fill their plates
    const w = (3648 - g * (row.length - 1)) / row.length;
    let x = 96;
    for (const t of row) {
      const p = await plate(t.file, { x, y, w, h: rowH }, { cover: !!t.cover });
      h += p.html + cap(x + w / 2, y + rowH + 8, t.t, t.sm ?? '', w);
      x += w + g;
    }
    y += rowH + capH + 30;
  }
  h += foot(FOOT);
  return { name: b.name, html: h };
}

const specFile = process.argv[2];
if (!specFile) { console.error('usage: boards_island.mjs SPEC.mjs [NAME ...]'); process.exit(2); }
const { boards } = await import(pathToFileURL(path.resolve(specFile)).href);
const want = process.argv.slice(3);
const out = [];
for (const b of boards) {
  if (want.length && !want.includes(b.name)) continue;
  if (b.kind === 'concept' && !fs.existsSync(b.pic)) { console.log(`  (skipped ${b.name}: no picture yet)`); continue; }
  out.push(b.kind === 'concept' ? await conceptBoard(b) : await viewsBoard(b));
}
await render(out, OUT, WORK);
