#!/usr/bin/env node
// Paint out stray marks that an edit left on the plain background, without touching the figure.
//   node tools/look/turnarounds/patch_marks.mjs BEFORE AFTER OUT.png x,y,w,h [x,y,w,h ...]
// BEFORE is the picture as it was before the edit, AFTER the edited one (same size). Inside each box, a pixel
// is set back to the background colour when it was plain background in BEFORE and is not part of what the
// edit drew (here: not a warm yellow-to-brown yarn colour). Everything outside the boxes is left alone.
// Prints how many pixels it painted in each box.
import sharp from 'sharp';
const [before, after, out, ...boxes] = process.argv.slice(2);
const A = await sharp(before).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const B = await sharp(after).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = A.info.width; const H = A.info.height;
if (B.info.width !== W || B.info.height !== H) throw new Error('the two pictures differ in size');
const border = [];
for (let x = 0; x < W; x++) border.push(x * 3, ((H - 1) * W + x) * 3);
const med = (k) => border.map((i) => A.data[i + k]).sort((a, b) => a - b)[border.length >> 1];
const bg = [med(0), med(1), med(2)];
const res = Buffer.from(B.data);
for (const bx of boxes) {
  const [x0, y0, w, h] = bx.split(',').map(Number); let n = 0;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    const i = (y * W + x) * 3;
    const wasBg = Math.max(Math.abs(A.data[i] - bg[0]), Math.abs(A.data[i + 1] - bg[1]), Math.abs(A.data[i + 2] - bg[2])) < 14;
    const [r, g, b] = [B.data[i], B.data[i + 1], B.data[i + 2]];
    const yarn = r > 110 && b < 0.6 * r && g > 0.4 * r;
    const isBg = Math.max(Math.abs(r - bg[0]), Math.abs(g - bg[1]), Math.abs(b - bg[2])) < 8;
    if (wasBg && !yarn && !isBg) { res[i] = bg[0]; res[i + 1] = bg[1]; res[i + 2] = bg[2]; n++; }
  }
  console.log(`box ${bx}: ${n} pixels set back to background rgb(${bg.join(',')})`);
}
await sharp(res, { raw: { width: W, height: H, channels: 3 } }).png().toFile(out);
