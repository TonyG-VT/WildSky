#!/usr/bin/env node
// Where do two pictures of the same size differ? Prints the box that holds every pixel that differs by more
// than --thr (default 40, of 255, in any channel), and how much of the picture differs. Use it to prove that a
// "change only X" edit changed only X.
//   node tools/look/turnarounds/diff_box.mjs BEFORE AFTER [--thr 40]
import sharp from 'sharp';
const args = process.argv.slice(2);
const ti = args.indexOf('--thr'); const thr = ti >= 0 ? Number(args.splice(ti, 2)[1]) : 40;
const [a, b] = args;
const A = await sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true });
let Bim = sharp(b).removeAlpha();
const mb = await sharp(b).metadata();
if (mb.width !== A.info.width || mb.height !== A.info.height) { console.log(`sizes differ: ${A.info.width}x${A.info.height} and ${mb.width}x${mb.height}; the second is scaled to the first`); Bim = Bim.resize(A.info.width, A.info.height, { fit: 'fill' }); }
const B = await Bim.raw().toBuffer({ resolveWithObject: true });
const W = A.info.width; const H = A.info.height; const C = A.info.channels;
let x0 = W; let x1 = -1; let y0 = H; let y1 = -1; let n = 0;
const rows = new Array(H).fill(0);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = (y * W + x) * C;
  if (Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2])) > thr) {
    n++; rows[y]++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
}
// the lowest row of the dense part: below it, fewer than 3 changed pixels a row
let dense = y1; while (dense > y0 && rows[dense] < 3) dense--;
console.log(`${W}x${H}: ${n} pixels differ by more than ${thr} (${(100 * n / (W * H)).toFixed(2)}%)` + (n ? `; box x ${x0}-${x1}, y ${y0}-${y1}; dense down to y ${dense}` : ''));
