#!/usr/bin/env node
// Split a design sheet (figures side by side on one flat background) into one picture per figure.
//
//   node tools/look/turnarounds/split_views.mjs SHEET OUT_DIR PREFIX [--thr 24] [--min-gap 18] [--pad 40]
//                                               [--names front,left,back,right] [--min-width 40]
//
// The background colour is read from the picture's own border (its median). A column counts as part of a
// figure when at least two of its pixels differ from the background by more than --thr in any channel.
// Runs of such columns, split by gaps of at least --min-gap columns, are the figures. Each is saved with
// --pad pixels of the sheet's own background round it (the pad is cut where the sheet ends), as
// OUT_DIR/PREFIX-NAME.png, and every box is printed and written to OUT_DIR/PREFIX-views.json:
// x0,x1 (columns), y0,y1 (first and last row with figure pixels), so heights can be compared across views.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return dflt;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const thr = Number(opt('thr', 24));
const minGap = Number(opt('min-gap', 18));
const pad = Number(opt('pad', 40));
const minWidth = Number(opt('min-width', 40));
const names = (opt('names', 'front,left,back,right')).split(',');
const [sheet, outDir, prefix] = args;
if (!sheet || !outDir || !prefix) {
  console.error('usage: split_views.mjs SHEET OUT_DIR PREFIX [--thr N] [--min-gap N] [--pad N] [--names a,b,c,d]');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

const img = sharp(sheet).removeAlpha();
const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H, channels: C } = info;
const px = (x, y) => { const i = (y * W + x) * C; return [data[i], data[i + 1], data[i + 2]]; };

// background: median of the border pixels, per channel
const border = [];
for (let x = 0; x < W; x++) { border.push(px(x, 0), px(x, H - 1)); }
for (let y = 0; y < H; y++) { border.push(px(0, y), px(W - 1, y)); }
const med = (k) => border.map((p) => p[k]).sort((a, b) => a - b)[border.length >> 1];
const bg = [med(0), med(1), med(2)];
const isFig = (x, y) => { const p = px(x, y); return Math.max(Math.abs(p[0] - bg[0]), Math.abs(p[1] - bg[1]), Math.abs(p[2] - bg[2])) > thr; };

const colCount = new Array(W).fill(0);
for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) if (isFig(x, y)) n++; colCount[x] = n; }
const runs = [];
let start = -1; let gap = 0;
for (let x = 0; x < W; x++) {
  if (colCount[x] >= 2) { if (start < 0) start = x; gap = 0; } else if (start >= 0) {
    gap++;
    if (gap >= minGap) { runs.push([start, x - gap]); start = -1; gap = 0; }
  }
}
if (start >= 0) runs.push([start, W - 1 - gap]);
const views = runs.filter(([a, b]) => b - a + 1 >= minWidth).map(([x0, x1], i) => {
  let y0 = -1; let y1 = -1;
  for (let y = 0; y < H; y++) {
    let n = 0; for (let x = x0; x <= x1; x++) if (isFig(x, y)) n++;
    if (n >= 2) { if (y0 < 0) y0 = y; y1 = y; }
  }
  return { name: names[i] || `view${i + 1}`, x0, x1, y0, y1, width: x1 - x0 + 1, height: y1 - y0 + 1 };
});

for (const v of views) {
  const left = Math.max(0, v.x0 - pad); const top = Math.max(0, v.y0 - pad);
  const right = Math.min(W - 1, v.x1 + pad); const bottom = Math.min(H - 1, v.y1 + pad);
  v.crop = { left, top, width: right - left + 1, height: bottom - top + 1 };
  v.file = path.join(outDir, `${prefix}-${v.name}.png`);
  await sharp(sheet).removeAlpha().extract(v.crop).png().toFile(v.file);
}
const out = { sheet, size: [W, H], background: bg, views };
fs.writeFileSync(path.join(outDir, `${prefix}-views.json`), JSON.stringify(out, null, 1));
console.log(`${path.basename(sheet)} ${W}x${H} background rgb(${bg.join(',')}) ${views.length} figure(s)`);
for (const v of views) console.log(`  ${v.name.padEnd(6)} x ${v.x0}-${v.x1} (${v.width})  y ${v.y0}-${v.y1} (${v.height})  -> ${path.basename(v.file)}`);
