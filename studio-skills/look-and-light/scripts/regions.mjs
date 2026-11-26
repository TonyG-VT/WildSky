// Brightness in named regions of a still or a film frame: "gray" (Rec. 709 luma of the picture's own sRGB
// values) in %, with its spread, the share of the region under dark limits, and the region's mean colour.
// Use it to put numbers on "is this shade black?", "is the lit side apart from the shaded side?", and to
// compare a region before and after a change.
//
//   node regions.mjs PICTURE REGION [REGION ...] [--under=10,5] [--at=SECONDS] [--json]
//     REGION   name:x,y,w,h   name:box:x,y,w,h   name:disc:cx,cy,r   name:poly:x1,y1,x2,y2,...  (convex hull)
//     --under  the dark limits to report, in % gray (default 10,5)
//     --at     seconds into a film, when PICTURE is a film
//
// Prints one line per region: n, mean, p5 p25 p50 p75 p95, under<limit> shares, colour=#rrggbb.
// Needs Node and ffmpeg/ffprobe (/opt/homebrew/bin). Writes nothing.
//
// From Riverheart's checks/build-4/light/measure.mjs (b4-light lane, 2026-11-26), made general for the
// look-and-light skill on 2026-11-26: ffmpeg instead of sharp, disc regions, dark limits, films and JSON.
// Proven: gives the same numbers as the original on Build 4's A/B pictures (see the skill's Scripts part).
import { readRGB, grayOf, parseShape, eachPixel, pick, parseArgs } from './lib/picture.mjs';

const { opt, rest } = parseArgs(process.argv.slice(2));
const [file, ...regions] = rest;
if (!file || !regions.length) {
    console.error('usage: node regions.mjs PICTURE name:x,y,w,h [name:disc:cx,cy,r | name:poly:...] [--under=10,5] [--at=S] [--json]');
    process.exit(2);
}
const limits = String(opt.under ?? '10,5').split(',').map(Number);
const pic = readRGB(file, { at: opt.at });
const { W, H, rgb } = pic;
const out = [];
for (const r of regions) {
    const i = r.indexOf(':');
    if (i < 1) { console.error(`a region needs a name: "${r}"`); process.exit(2); }
    const name = r.slice(0, i), shape = parseShape(r.slice(i + 1), W, H);
    const v = [], sum = [0, 0, 0];
    eachPixel(shape, W, (x, y, p) => {
        const k = p * 3;
        v.push(grayOf(rgb[k], rgb[k + 1], rgb[k + 2]) * 100);
        sum[0] += rgb[k]; sum[1] += rgb[k + 1]; sum[2] += rgb[k + 2];
    });
    if (!v.length) { out.push({ name, n: 0 }); continue; }
    const s = Float64Array.from(v).sort();
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    const under = Object.fromEntries(limits.map((t) => [t, (100 * v.filter((l) => l < t).length) / v.length]));
    const colour = '#' + sum.map((c) => Math.round(c / v.length).toString(16).padStart(2, '0')).join('');
    out.push({ name, n: v.length, mean, p5: pick(s, 0.05), p25: pick(s, 0.25), p50: pick(s, 0.5), p75: pick(s, 0.75), p95: pick(s, 0.95), under, colour });
}
if (opt.json) { console.log(JSON.stringify({ file, size: `${W}x${H}`, regions: out }, null, 1)); process.exit(0); }
for (const o of out) {
    if (!o.n) { console.log(`${o.name}: no pixels`); continue; }
    const u = limits.map((t) => `under${t}=${o.under[t].toFixed(1)}%`).join(' ');
    console.log(`${o.name}: n=${o.n} mean=${o.mean.toFixed(1)}% p5=${o.p5.toFixed(1)} p25=${o.p25.toFixed(1)} p50=${o.p50.toFixed(1)} p75=${o.p75.toFixed(1)} p95=${o.p95.toFixed(1)} ${u} colour=${o.colour}`);
}
