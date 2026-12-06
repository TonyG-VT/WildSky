#!/usr/bin/env node
// Lengthen the part of a picture to the right of a column by a factor (only left to right), leaving the
// part to the left untouched: for a tail of threads that came out too short. Prints what it did.
//   node tools/look/turnarounds/stretch_right.mjs IN OUT.png --from X --factor F
// With --measure it only prints, column by column, where the picture's subject is tall and where it is thin
// (the height of the non-background part of each column), so the column where the tail starts can be read off.
import sharp from 'sharp';
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const measure = args.includes('--measure'); if (measure) args.splice(args.indexOf('--measure'), 1);
const from = Number(opt('from', 0)); const factor = Number(opt('factor', 1));
const [input, out] = args;
const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width; const H = info.height;
const border = [];
for (let x = 0; x < W; x++) border.push(x * 3, ((H - 1) * W + x) * 3);
const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
const bg = [med(0), med(1), med(2)];
const colH = [];
for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y < H; y++) { const i = (y * W + x) * 3; if (Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2])) > 24) n++; } colH.push(n); }
const first = colH.findIndex((n) => n > 2); const last = W - 1 - [...colH].reverse().findIndex((n) => n > 2);
if (measure) {
  console.log(`${W}x${H}; subject from x ${first} to ${last}`);
  for (let x = first; x <= last; x += 20) console.log(`x ${String(x).padStart(4)}: ${'#'.repeat(Math.round(colH[x] / 12))} ${colH[x]}`);
} else {
  const leftBuf = await sharp(input).removeAlpha().extract({ left: 0, top: 0, width: from, height: H }).png().toBuffer();
  const newW = Math.round((W - from) * factor);
  const rightBuf = await sharp(input).removeAlpha().extract({ left: from, top: 0, width: W - from, height: H }).resize({ width: newW, height: H, fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
  await sharp({ create: { width: from + newW, height: H, channels: 3, background: { r: bg[0], g: bg[1], b: bg[2] } } })
    .composite([{ input: leftBuf, left: 0, top: 0 }, { input: rightBuf, left: from, top: 0 }]).png().toFile(out);
  console.log(`${out}: ${from + newW}x${H}; the part from x ${from} stretched by ${factor}; subject now ends at x ${Math.round(from + (last - from) * factor)}`);
}
