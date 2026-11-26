// Gray levels of named boxes in a still or a film frame, for things with a body and a bright edge on top
// (a cup or bowl with a lit rim, a lamp, a sign): the body's mean gray and mean colour, the brightest 3 x 3
// spot in the box's top band (the rim), and the brightest 5 x 5 spot anywhere in the box (the peak).
//
//   node boxes.mjs PICTURE BOXES.json [--body=0.15,0.62,0.85,0.92] [--top=0.4] [--at=SECONDS] [--json]
//     BOXES.json  [{ "name": "cup-1", "x0": 100, "y0": 50, "x1": 160, "y1": 120 }, ...]
//                 ({ "name", "x", "y", "w", "h" } works too). Get the boxes from the game: project the
//                 thing's bounds to the screen in the same frame the picture was taken (see the skill).
//     --body      the body band as shares of the box: left, top, right, bottom (default 0.15,0.62,0.85,0.92)
//     --top       the rim band: the top share of the box (default 0.4)
//
// Gray is Rec. 709 luma of the sRGB values, % of white. Needs Node and ffmpeg/ffprobe. Writes nothing.
//
// From Riverheart's ~/ai-runs/riverheart/wed/fix2-math-work/cupgray.mjs (fix2-math lane, 2026-11-26), made
// general for the look-and-light skill on 2026-11-26: the boxes file is an argument with any names, the
// bands are options (their defaults are what the original code did; its header comment said other numbers).
// Proven: same numbers as the original on a Build 4 still (see the skill's Scripts part).
import fs from 'node:fs';
import { readRGB, grayOf, parseArgs } from './lib/picture.mjs';

const { opt, rest } = parseArgs(process.argv.slice(2));
const [file, boxFile] = rest;
if (!file || !boxFile) { console.error('usage: node boxes.mjs PICTURE BOXES.json [--body=l,t,r,b] [--top=0.4] [--at=S] [--json]'); process.exit(2); }
const boxes = JSON.parse(fs.readFileSync(boxFile, 'utf8'));
const [bl, bt, br, bb] = String(opt.body ?? '0.15,0.62,0.85,0.92').split(',').map(Number);
const topShare = Number(opt.top ?? 0.4);
const { W, H, rgb } = readRGB(file, { at: opt.at });
const gray = (x, y) => { x = Math.max(0, Math.min(W - 1, x)); y = Math.max(0, Math.min(H - 1, y)); const i = (y * W + x) * 3; return grayOf(rgb[i], rgb[i + 1], rgb[i + 2]); };
const patch = (x, y, r) => { let p = 0, n = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { p += gray(x + dx, y + dy); n++; } return p / n; };
const pct = (v) => (v * 100).toFixed(1).padStart(5);
const out = [];
boxes.forEach((b, k) => {
    const x0 = Math.round(b.x0 ?? b.x), y0 = Math.round(b.y0 ?? b.y);
    const x1 = Math.round(b.x1 ?? b.x + b.w), y1 = Math.round(b.y1 ?? b.y + b.h);
    const w = x1 - x0, h = y1 - y0, name = String(b.name ?? b.seat ?? k + 1);
    let sum = 0, n = 0; const c = [0, 0, 0];
    for (let y = Math.round(y0 + h * bt); y < y0 + h * bb; y++) for (let x = Math.round(x0 + w * bl); x < x0 + w * br; x++) {
        sum += gray(x, y); n++;
        const cx = Math.max(0, Math.min(W - 1, x)), cy = Math.max(0, Math.min(H - 1, y)), i = (cy * W + cx) * 3;
        c[0] += rgb[i]; c[1] += rgb[i + 1]; c[2] += rgb[i + 2];
    }
    const hex = '#' + c.map((v) => Math.round(v / Math.max(n, 1)).toString(16).padStart(2, '0')).join('');
    let top = 0; for (let y = y0; y < y0 + h * topShare; y++) for (let x = x0; x < x1; x++) top = Math.max(top, patch(x, y, 1));
    let peak = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) peak = Math.max(peak, patch(x, y, 2));
    out.push({ name, body: sum / Math.max(n, 1), colour: hex, top, peak, box: [x0, y0, w, h] });
});
if (opt.json) { console.log(JSON.stringify(out, null, 1)); process.exit(0); }
for (const o of out) console.log(`${o.name.padEnd(12)} body ${pct(o.body)} ${o.colour}  top ${pct(o.top)}  peak ${pct(o.peak)}  box ${o.box[0]},${o.box[1]} ${o.box[2]}x${o.box[3]}`);
