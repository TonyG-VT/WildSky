// "Is the thing that must stand out the brightest thing on screen?" For a still and the shapes the hero
// covers (the things the look says must read first), it reports: the frame's mean gray; the gray level the
// brightest --top share of pixels starts at; how much of that brightest share lies on the hero; the peak
// pixel and whether it is on the hero; and the brightest pixel off the hero, with where it is.
//
//   node hero.mjs PICTURE SHAPE [SHAPE ...] [--shapes=FILE.json] [--top=0.001] [--at=SECONDS] [--json]
//     SHAPE        name:disc:cx,cy,r   name:box:x,y,w,h (or name:x,y,w,h)   name:poly:x1,y1,...
//                  Draw each a little larger than the thing, to take in its own glow (the look test used
//                  1.75 x a cup's radius and 2.2 x a scale's).
//     --shapes     a JSON array of SHAPE strings, for many shapes
//     --top        the brightest share to check (default 0.001 = the top 0.1% of pixels)
//
// Gray is Rec. 709 luma of the sRGB values, 0..1 shown as %. Needs Node and ffmpeg/ffprobe. Writes nothing.
//
// The "brightest pixels" check of Riverheart's tools/look/look-test.mjs (measureFrame, the look lane,
// 2026-11-24), lifted out of the game for the look-and-light skill on 2026-11-26: the hero's shapes come
// from arguments instead of the game's page. Proven: it gives the look test's own numbers on the saved
// style frame, with the shapes rebuilt from its measure.json (see the skill's Scripts part).
import fs from 'node:fs';
import { readRGB, grayPlane, parseShape, eachPixel, parseArgs } from './lib/picture.mjs';

const { opt, rest } = parseArgs(process.argv.slice(2));
const [file, ...shapes] = rest;
if (opt.shapes) shapes.push(...JSON.parse(fs.readFileSync(String(opt.shapes), 'utf8')));
if (!file || !shapes.length) { console.error('usage: node hero.mjs PICTURE name:disc:cx,cy,r [...] [--shapes=FILE.json] [--top=0.001] [--at=S] [--json]'); process.exit(2); }
const pic = readRGB(file, { at: opt.at });
const { W, H } = pic;
const gray = grayPlane(pic);
const hero = new Uint8Array(W * H);
for (const s of shapes) {
    const i = s.indexOf(':');
    const shape = parseShape(i > 0 && !/^(box|disc|poly):/.test(s) ? s.slice(i + 1) : s, W, H);
    eachPixel(shape, W, (x, y, p) => { hero[p] = 1; });
}
const q = Number(opt.top ?? 0.001);
const sorted = Float32Array.from(gray).sort();
const top = sorted[Math.floor(sorted.length * (1 - q))];
let bright = 0, brightHero = 0, peak = 0, peakAt = 0, peakHero = false, outside = 0, outsideAt = 0, sum = 0, heroPx = 0;
for (let p = 0; p < gray.length; p++) {
    const v = gray[p];
    sum += v; heroPx += hero[p];
    if (v >= top) { bright++; if (hero[p]) brightHero++; }
    if (v > peak) { peak = v; peakAt = p; peakHero = !!hero[p]; }
    if (!hero[p] && v > outside) { outside = v; outsideAt = p; }
}
const at = (p) => `${p % W},${Math.floor(p / W)}`;
const r = {
    file, size: `${W}x${H}`, shapes: shapes.length, heroShare: heroPx / gray.length, meanGray: sum / gray.length,
    topShare: q, topStartsAt: top, brightPixels: bright, brightOnHero: brightHero / Math.max(1, bright),
    peakGray: peak, peakAt: at(peakAt), peakOnHero: peakHero, brightestOffHero: outside, brightestOffHeroAt: at(outsideAt)
};
if (opt.json) { console.log(JSON.stringify(r, null, 1)); process.exit(0); }
const pc = (v) => `${(v * 100).toFixed(1)}%`;
console.log(`${file}  ${W} x ${H}, ${shapes.length} hero shapes covering ${pc(r.heroShare)} of the picture`);
console.log(`  mean gray ${pc(r.meanGray)}`);
console.log(`  the brightest ${(q * 100).toFixed(2)}% of pixels start at ${pc(top)}; ${pc(r.brightOnHero)} of them are on the hero`);
console.log(`  peak ${pc(peak)} at ${r.peakAt}, ${peakHero ? 'on' : 'OFF'} the hero`);
console.log(`  brightest off the hero ${pc(outside)} at ${r.brightestOffHeroAt}`);
