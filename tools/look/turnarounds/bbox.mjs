#!/usr/bin/env node
// The box round the subject of each picture (on a flat background): first and last column and row with at
// least two pixels that differ from the background by more than 24. For checking that views of one thing agree.
//   node tools/look/turnarounds/bbox.mjs PICTURE [PICTURE ...]
import sharp from 'sharp';
for (const f of process.argv.slice(2)) {
  const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width; const H = info.height; const C = info.channels;
  const border = [];
  for (let x = 0; x < W; x++) border.push(x * C, ((H - 1) * W + x) * C);
  for (let y = 0; y < H; y++) border.push(y * W * C, (y * W + W - 1) * C);
  const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [med(0), med(1), med(2)];
  const col = new Array(W).fill(0); const row = new Array(H).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * C;
    if (Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2])) > 24) { col[x]++; row[y]++; }
  }
  const first = (a) => a.findIndex((n) => n >= 2); const last = (a) => a.length - 1 - [...a].reverse().findIndex((n) => n >= 2);
  const x0 = first(col); const x1 = last(col); const y0 = first(row); const y1 = last(row);
  console.log(`${f.split('/').pop()}: ${W}x${H}, subject x ${x0}-${x1} (${x1 - x0 + 1} wide), y ${y0}-${y1} (${y1 - y0 + 1} tall)`);
}
