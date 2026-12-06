#!/usr/bin/env node
// Put an edited part of a picture back onto the whole picture, only inside a drawn outline, so everything else
// keeps its own pixels (a style frame where only the background windmill was to change, say).
//
//   node tools/look/turnarounds/patch_region.mjs BASE EDIT OUT --box x,y,w,h --poly "x,y x,y x,y ..." [--feather 12]
//
// BASE  the whole picture (it keeps its size).
// EDIT  the edited part: a picture of the part of BASE inside --box, at any size (an image model's output); it is
//       scaled to the box's size first.
// --box   where that part sits in BASE (pixels of BASE).
// --poly  the outline, in BASE's pixels, inside which EDIT's pixels replace BASE's. Outside it BASE is untouched.
// --feather  how soft the outline's edge is, in pixels (a blur of the mask).
// Prints how many pixels changed by more than 40 levels inside and outside the outline (outside must be 0).
import sharp from 'sharp';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const box = opt('box').split(',').map(Number);
const poly = opt('poly').trim().split(/\s+/).map((p) => p.split(',').map(Number));
const feather = Number(opt('feather', 12));
const [baseF, editF, outF] = args;
const [bx, by, bw, bh] = box;
const base = sharp(baseF).removeAlpha();
const meta = await base.metadata();
const W = meta.width; const H = meta.height;
const baseRaw = await base.raw().toBuffer();
const editRaw = await sharp(editF).removeAlpha().resize(bw, bh, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
// the mask: the outline filled white on black at BASE's size, softened
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="black"/><polygon points="${poly.map((p) => p.join(',')).join(' ')}" fill="white"/></svg>`;
let maskImg = sharp(Buffer.from(svg)).greyscale();
if (feather > 0) maskImg = maskImg.blur(feather / 2);
const mask = await maskImg.raw().toBuffer();
const out = Buffer.from(baseRaw);
let changedIn = 0; let changedOut = 0;
for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) {
  if (x < 0 || y < 0 || x >= W || y >= H) continue;
  const m = mask[y * W + x] / 255; if (m <= 0) continue;
  const i = (y * W + x) * 3; const j = ((y - by) * bw + (x - bx)) * 3;
  for (let c = 0; c < 3; c++) out[i + c] = Math.round(baseRaw[i + c] * (1 - m) + editRaw[j + c] * m);
}
for (let p = 0, k = 0; p < W * H; p++, k += 3) {
  const d = Math.max(Math.abs(out[k] - baseRaw[k]), Math.abs(out[k + 1] - baseRaw[k + 1]), Math.abs(out[k + 2] - baseRaw[k + 2]));
  if (d > 40) { if (mask[p] > 0) changedIn++; else changedOut++; }
}
await sharp(out, { raw: { width: W, height: H, channels: 3 } }).png().toFile(outF);
console.log(`${outF}: ${W}x${H}; changed by more than 40: ${changedIn} pixels inside the outline, ${changedOut} outside`);
