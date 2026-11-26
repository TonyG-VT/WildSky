// Legibility contrast of dark marks on a lighter ground (ink on glass, a numeral on a sign, text on a card)
// inside named regions, measured on the picture: the region's lighter part (default its 70th percentile of
// linear-light luminance) against its darkest few pixels (default its 4th percentile), as the WCAG ratio
// (lighter + 0.05) / (darker + 0.05). Draw each region round the mark and the ground right round it only.
//
//   node contrast.mjs PICTURE REGION [REGION ...] [--hi=0.70] [--lo=0.04] [--min=RATIO] [--at=SECONDS] [--json]
//     REGION   name:x,y,w,h   name:disc:cx,cy,r   name:poly:x1,y1,...
//     --hi/--lo the percentiles taken as the ground and as the mark
//     --min    the game's bar, if it has one: each line then says pass or FAIL, and the exit code is 1 on a FAIL
//
// Also prints the ground's gray (Rec. 709 luma of sRGB) at --hi, the number a grayscale copy shows.
// Needs Node and ffmpeg/ffprobe. Writes nothing.
//
// The numeral check of Riverheart's tools/look/look-test.mjs (measureFrame: glass = p70, ink = p04 of the
// wall around each numeral), lifted out of the game for the look-and-light skill on 2026-11-26.
// Proven by selftest.mjs on pictures of known values (see the skill's Scripts part).
import { readRGB, grayOf, lumOf, parseShape, eachPixel, pick, parseArgs } from './lib/picture.mjs';

const { opt, rest } = parseArgs(process.argv.slice(2));
const [file, ...regions] = rest;
if (!file || !regions.length) { console.error('usage: node contrast.mjs PICTURE name:x,y,w,h [...] [--hi=0.70] [--lo=0.04] [--min=RATIO] [--at=S] [--json]'); process.exit(2); }
const hi = Number(opt.hi ?? 0.7), lo = Number(opt.lo ?? 0.04), min = opt.min !== undefined ? Number(opt.min) : null;
const { W, H, rgb } = readRGB(file, { at: opt.at });
const out = [];
let failed = false;
for (const r of regions) {
    const i = r.indexOf(':');
    const name = r.slice(0, i), shape = parseShape(r.slice(i + 1), W, H);
    const lum = [], gray = [];
    eachPixel(shape, W, (x, y, p) => { const k = p * 3; lum.push(lumOf(rgb[k], rgb[k + 1], rgb[k + 2])); gray.push(grayOf(rgb[k], rgb[k + 1], rgb[k + 2])); });
    if (!lum.length) { out.push({ name, n: 0 }); continue; }
    const L = Float64Array.from(lum).sort(), G = Float64Array.from(gray).sort();
    const ground = pick(L, hi), mark = pick(L, lo), ratio = (ground + 0.05) / (mark + 0.05);
    const pass = min === null ? null : ratio >= min;
    if (pass === false) failed = true;
    out.push({ name, n: lum.length, groundLum: ground, markLum: mark, contrast: ratio, groundGray: pick(G, hi), pass });
}
if (opt.json) console.log(JSON.stringify(out, null, 1));
else for (const o of out) {
    if (!o.n) { console.log(`${o.name}: no pixels`); continue; }
    console.log(`${o.name}: n=${o.n} contrast ${o.contrast.toFixed(2)} to 1 (ground lum ${o.groundLum.toFixed(4)}, mark lum ${o.markLum.toFixed(4)}; ground gray ${(o.groundGray * 100).toFixed(1)}%)${o.pass === null ? '' : o.pass ? ' pass' : ` FAIL (under ${min})`}`);
}
if (failed) process.exitCode = 1;
