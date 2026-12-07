#!/usr/bin/env node
// A copy of a picture with a labelled pixel grid over it, for reading heights and widths by eye (a tower's top and
// foot, a roof ridge, a child's head) when checking a painting's proportions. Nothing in the picture is changed; the
// grid is drawn on a copy.
//
//   node tools/look/island/grid.mjs IN OUT.png [--step 50] [--crop x,y,w,h] [--scale 2]
//
// Labels are the picture's own pixel coordinates (also inside a crop), every second line.
import sharp from 'sharp';

const args = process.argv.slice(2);
const [inp, out] = args;
let step = 50; let crop = null; let scale = 1;
for (let i = 2; i < args.length; i++) {
  if (args[i] === '--step') step = Number(args[++i]);
  else if (args[i] === '--crop') crop = args[++i].split(',').map(Number);
  else if (args[i] === '--scale') scale = Number(args[++i]);
}
let im = sharp(inp);
const meta = await im.metadata();
const [x0, y0, w, h] = crop ?? [0, 0, meta.width, meta.height];
im = sharp(inp).extract({ left: x0, top: y0, width: w, height: h }).resize({ width: Math.round(w * scale), kernel: 'lanczos3' });
const W = Math.round(w * scale); const H = Math.round(h * scale);
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`;
for (let gx = Math.ceil(x0 / step) * step; gx < x0 + w; gx += step) {
  const X = (gx - x0) * scale; const major = (gx / step) % 2 === 0;
  svg += `<line x1="${X}" y1="0" x2="${X}" y2="${H}" stroke="${major ? '#ff00ff' : '#00e5ff'}" stroke-width="1" stroke-opacity="0.75"/>`;
  if (major) svg += `<text x="${X + 2}" y="14" font-size="13" font-family="Helvetica" fill="#ff00ff" stroke="#000" stroke-width="0.4">${gx}</text>`;
}
for (let gy = Math.ceil(y0 / step) * step; gy < y0 + h; gy += step) {
  const Y = (gy - y0) * scale; const major = (gy / step) % 2 === 0;
  svg += `<line x1="0" y1="${Y}" x2="${W}" y2="${Y}" stroke="${major ? '#ff00ff' : '#00e5ff'}" stroke-width="1" stroke-opacity="0.75"/>`;
  if (major) svg += `<text x="2" y="${Y - 2}" font-size="13" font-family="Helvetica" fill="#ff00ff" stroke="#000" stroke-width="0.4">${gy}</text>`;
}
svg += '</svg>';
await im.composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).png().toFile(out);
console.log('wrote', out, `${W}x${H}`);
