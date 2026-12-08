// A close look with a ruler: node tools/look/gearlings/grid_view.mjs IN OUT X Y W H [OUT_WIDTH] [STEP]
// Cuts a region out of a picture, enlarges it, and draws a labelled line at every STEP source pixels
// (rows and columns), so a figure's top, feet or seams can be read off in the source picture's own pixels.
import sharp from 'sharp';

const [src, dst, x, y, w, h, outW = '1600', step = '20'] = process.argv.slice(2);
if (!h) { console.error('usage: grid_view.mjs IN OUT X Y W H [OUT_WIDTH] [STEP]'); process.exit(2); }
const X = +x; const Y = +y; const W = +w; const H = +h; const OW = +outW; const S = +step;
const k = OW / W; const OH = Math.round(H * k);
let lines = '';
for (let r = Math.ceil(Y / S) * S; r < Y + H; r += S) {
  const py = (r - Y) * k;
  lines += `<line x1="0" y1="${py}" x2="${OW}" y2="${py}" stroke="rgba(255,0,0,.45)" stroke-width="1"/>`
    + `<text x="4" y="${py - 3}" font-size="15" font-family="Helvetica" fill="#c00000">${r}</text>`;
}
for (let c = Math.ceil(X / S) * S; c < X + W; c += S) {
  const px = (c - X) * k;
  lines += `<line x1="${px}" y1="0" x2="${px}" y2="${OH}" stroke="rgba(0,0,255,.3)" stroke-width="1"/>`
    + `<text x="${px + 3}" y="${OH - 6}" font-size="15" font-family="Helvetica" fill="#0000c0">${c}</text>`;
}
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${OW}" height="${OH}">${lines}</svg>`);
const base = await sharp(src).extract({ left: X, top: Y, width: W, height: H }).resize({ width: OW, height: OH, kernel: 'lanczos3' }).toBuffer();
await sharp(base).composite([{ input: svg, left: 0, top: 0 }]).png().toFile(dst);
console.log(dst, OW, OH);
