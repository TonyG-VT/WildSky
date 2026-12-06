#!/usr/bin/env node
// Put single views of one figure side by side on one flat plate, all at one size on one ground line:
// the turnaround sheet a modeller reads (the same form as the boy's passed sheet).
//
//   node tools/look/turnarounds/assemble_sheet.mjs OUT.png [--height 1100] [--gap 150] [--margin 90]
//        [--bg DCDCDC] [--thr 24] VIEW [VIEW ...]
//
// VIEW is NAME=FILE or NAME=FILE@alpha or NAME=FILE@flip (flags can be joined: @alpha@flip).
//   plain    the file has a flat background of its own; its figure is lifted off it softly (see lift())
//   @alpha   the file is a cut-out with a see-through background (from tools/look/cutout.swift)
//   @flip    mirror the view left to right before use (only for a view that is truly the mirror image)
// Every figure is scaled so that its top and sole rows (first and last row with at least two figure pixels)
// are --height pixels apart, then stood on one ground line with --gap pixels between figures.
// --height keep leaves every view at its own size (for a strip of heads or objects that is already one
// picture: it is only lifted off its background and set on the flat plate).
// Writes OUT.png and OUT.json (each view's box on the plate, the scale used, the source's own height).
import sharp from 'sharp';
import fs from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return dflt;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const Hopt = opt('height', '1100');
const keep = Hopt === 'keep';
let H = keep ? 0 : Number(Hopt);
const gap = Number(opt('gap', 150));
const margin = Number(opt('margin', 90));
const thr = Number(opt('thr', 24));
const bgHex = opt('bg', 'DCDCDC');
const BG = [0, 2, 4].map((i) => parseInt(bgHex.slice(i, i + 2), 16));
const out = args.shift();
if (!out || !args.length) {
  console.error('usage: assemble_sheet.mjs OUT.png [--height N] [--gap N] [--margin N] NAME=FILE[@alpha][@flip] ...');
  process.exit(2);
}

// Lift a figure off its own flat background: returns RGBA where the background region (everything joined to
// the picture's border through near-background pixels) is see-through, with a soft edge. Pixels inside the
// figure that happen to be near the background colour stay solid, because the flood never reaches them.
async function lift(file, flip) {
  let im = sharp(file).removeAlpha();
  if (flip) im = im.flop();
  const { data, info } = await im.raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: Hh } = info;
  const C = info.channels;
  const border = [];
  const at = (x, y) => (y * W + x) * C;
  for (let x = 0; x < W; x++) { border.push(at(x, 0), at(x, Hh - 1)); }
  for (let y = 0; y < Hh; y++) { border.push(at(0, y), at(W - 1, y)); }
  const med = (k) => border.map((i) => data[i + k]).sort((a, b) => a - b)[border.length >> 1];
  const bg = [med(0), med(1), med(2)];
  const dist = new Uint8Array(W * Hh);
  for (let p = 0, i = 0; p < W * Hh; p++, i += C) {
    dist[p] = Math.max(Math.abs(data[i] - bg[0]), Math.abs(data[i + 1] - bg[1]), Math.abs(data[i + 2] - bg[2]));
  }
  const T0 = 7; const T1 = thr; // below T0: pure background; above T1: figure; between: the soft edge
  const reached = new Uint8Array(W * Hh);
  const stack = [];
  const push = (p) => { if (!reached[p] && dist[p] < T1) { reached[p] = 1; stack.push(p); } };
  for (let x = 0; x < W; x++) { push(x); push((Hh - 1) * W + x); }
  for (let y = 0; y < Hh; y++) { push(y * W); push(y * W + W - 1); }
  while (stack.length) {
    const p = stack.pop();
    const x = p % W; const y = (p - x) / W;
    if (x > 0) push(p - 1);
    if (x < W - 1) push(p + 1);
    if (y > 0) push(p - W);
    if (y < Hh - 1) push(p + W);
  }
  const rgba = Buffer.alloc(W * Hh * 4);
  for (let p = 0, i = 0; p < W * Hh; p++, i += C) {
    let a = 255;
    if (reached[p]) a = dist[p] <= T0 ? 0 : Math.round((255 * (dist[p] - T0)) / (T1 - T0));
    // un-mix the old background out of the soft edge so no grey fringe is carried over
    const k = a / 255;
    for (let c = 0; c < 3; c++) {
      const v = k > 0.05 ? (data[i + c] - bg[c] * (1 - k)) / k : data[i + c];
      rgba[p * 4 + c] = Math.max(0, Math.min(255, Math.round(v)));
    }
    rgba[p * 4 + 3] = a;
  }
  return { rgba, W, Hh, bg };
}

async function loadAlpha(file, flip) {
  let im = sharp(file).ensureAlpha();
  if (flip) im = im.flop();
  const { data, info } = await im.raw().toBuffer({ resolveWithObject: true });
  return { rgba: data, W: info.width, Hh: info.height, bg: null };
}

function box(rgba, W, Hh) {
  let x0 = W; let x1 = -1; let y0 = -1; let y1 = -1;
  for (let y = 0; y < Hh; y++) {
    let n = 0;
    for (let x = 0; x < W; x++) if (rgba[(y * W + x) * 4 + 3] > 128) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; }
    if (n >= 2) { if (y0 < 0) y0 = y; y1 = y; }
  }
  return { x0, x1, y0, y1 };
}

const views = [];
for (const a of args) {
  const eq = a.indexOf('=');
  const name = a.slice(0, eq);
  const [file, ...flags] = a.slice(eq + 1).split('@');
  const flip = flags.includes('flip');
  const src = flags.includes('alpha') ? await loadAlpha(file, flip) : await lift(file, flip);
  const b = box(src.rgba, src.W, src.Hh);
  const srcH = b.y1 - b.y0 + 1;
  const hh = keep ? srcH : H;
  const k = hh / srcH;
  let cutIm = sharp(src.rgba, { raw: { width: src.W, height: src.Hh, channels: 4 } })
    .extract({ left: b.x0, top: b.y0, width: b.x1 - b.x0 + 1, height: srcH });
  if (!keep) cutIm = cutIm.resize({ height: H, kernel: 'lanczos3' });
  const cut = await cutIm.png().toBuffer();
  const meta = await sharp(cut).metadata();
  views.push({ name, file, flip, sourceHeight: srcH, scale: Number(k.toFixed(4)), buf: cut, w: meta.width, h: meta.height, sourceBackground: src.bg });
}

if (keep) H = Math.max(...views.map((v) => v.h));
const totalW = margin * 2 + views.reduce((s, v) => s + v.w, 0) + gap * (views.length - 1);
const totalH = margin * 2 + H;
let x = margin;
const comps = [];
for (const v of views) {
  v.x = x; v.y = margin + (H - v.h);
  comps.push({ input: v.buf, left: x, top: v.y });
  x += v.w + gap;
}
await sharp({ create: { width: totalW, height: totalH, channels: 3, background: { r: BG[0], g: BG[1], b: BG[2] } } })
  .composite(comps).png().toFile(out);
const rec = { out, size: [totalW, totalH], background: '#' + bgHex, figureHeight: H,
  views: views.map(({ buf, ...v }) => v) };
fs.writeFileSync(out.replace(/\.png$/, '.json'), JSON.stringify(rec, null, 1));
console.log(`${out} ${totalW}x${totalH}`);
for (const v of views) console.log(`  ${v.name.padEnd(6)} from ${v.sourceHeight}px tall, scale ${v.scale}, at x ${v.x} width ${v.w}`);
