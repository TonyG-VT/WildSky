#!/usr/bin/env node
// Clear a small mark from a plain sky (a wisp of smoke, a stray bird) without redrawing anything else: every row of
// the box is refilled by blending the sky just left and just right of it, and the box's edges are feathered.
//
//   node tools/look/island/sky_fill.mjs IN OUT x0 y0 x1 y1 [feather]
//
// Use it only where the box holds nothing but sky and the mark. Prints how many pixels changed by more than 40.
import sharp from 'sharp';

const [inp, out, ...nums] = process.argv.slice(2);
if (!inp || !out || nums.length < 4) { console.error('usage: sky_fill.mjs IN OUT x0 y0 x1 y1 [feather]'); process.exit(2); }
const [x0, y0, x1, y1] = nums.slice(0, 4).map(Number);
const feather = Number(nums[4] ?? 6);
const { data, info } = await sharp(inp).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H, channels: C } = info;
const src = Buffer.from(data);
const at = (x, y, c) => src[(y * W + x) * C + c];
let changed = 0;
for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) {
  const lx = Math.max(0, x0 - 1); const rx = Math.min(W - 1, x1 + 1);
  for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
    const t = (x - lx) / Math.max(1, rx - lx);
    // feather: weight of the fill, 1 inside, falling to 0 at the box edge (top edge at y0 = 0 is not feathered)
    const dx = Math.min(x - x0, x1 - x); const dy = Math.min(y0 === 0 ? 1e9 : y - y0, y1 - y);
    const w = Math.max(0, Math.min(1, Math.min(dx, dy) / feather));
    for (let c = 0; c < C; c++) {
      const fill = at(lx, y, c) * (1 - t) + at(rx, y, c) * t;
      const v = Math.round(fill * w + at(x, y, c) * (1 - w));
      if (Math.abs(v - at(x, y, c)) > 40) changed++;
      data[(y * W + x) * C + c] = v;
    }
  }
}
await sharp(data, { raw: { width: W, height: H, channels: C } }).png().toFile(out);
console.log(`filled ${x1 - x0 + 1}x${y1 - y0 + 1} px box; ${changed} channel values changed by more than 40`);
