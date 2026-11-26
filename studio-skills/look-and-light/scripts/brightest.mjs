// Where the brightest places of a still are, in "gray" (Rec. 709 luma of the sRGB values, % of white).
// Answers "is the thing that must stand out the brightest?" and "what outshines it?" in seconds.
//
//   node brightest.mjs PICTURE [--cell=96] [--top=8] [--at=SECONDS]
//       the whole picture: its mean gray, then the brightest spot of each of the --top brightest cells
//       (the picture cut into --cell x --cell squares)
//   node brightest.mjs PICTURE x y w h        (or --box=x,y,w,h)
//       one rectangle: its mean gray and its brightest spot
//
// A "spot" is the mean of a 5 x 5 patch, so one stray pixel doesn't count; spots are tried every 2 pixels.
// Needs Node and ffmpeg/ffprobe. Writes nothing.
//
// From Riverheart's ~/ai-runs/riverheart/wed/visual-bar/work/gray.mjs (the visual bar job, 2026-11-24), made
// general for the look-and-light skill on 2026-11-26: cell size and count are arguments, films can be read,
// and the game's own words are gone. Proven: same output as the original (see the skill's Scripts part).
import { readRGB, grayOf, parseArgs, pct } from './lib/picture.mjs';

const { opt, rest } = parseArgs(process.argv.slice(2));
const [file, ...rect] = rest;
const box = opt.box ? String(opt.box).split(',') : rect;
if (!file || (box.length !== 0 && box.length !== 4) || box.some((v) => !Number.isFinite(Number(v)))) {
    console.error('usage: node brightest.mjs PICTURE [x y w h | --box=x,y,w,h] [--cell=96] [--top=8] [--at=S]');
    process.exit(2);
}
const { W, H, rgb } = readRGB(file, { at: opt.at });
const gray = (x, y) => { const i = (y * W + x) * 3; return grayOf(rgb[i], rgb[i + 1], rgb[i + 2]); };

// The mean of a rectangle, and its brightest spot as the mean of a 5 x 5 patch.
function measure(x0, y0, w, h) {
    let sum = 0, best = 0, bx = x0, by = y0;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) sum += gray(x, y);
    for (let y = y0 + 2; y < y0 + h - 2; y += 2) {
        for (let x = x0 + 2; x < x0 + w - 2; x += 2) {
            let p = 0;
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) p += gray(x + dx, y + dy);
            if (p / 25 > best) { best = p / 25; bx = x; by = y; }
        }
    }
    return { mean: sum / (w * h), best, bx, by };
}

if (box.length === 4) {
    const [x, y, w, h] = box.map((v) => Math.round(Number(v)));
    if (x < 0 || y < 0 || w < 5 || h < 5 || x + w > W || y + h > H) { console.error(`the rectangle must lie inside ${W} x ${H} and be at least 5 x 5`); process.exit(2); }
    const m = measure(x, y, w, h);
    console.log(`${file}  rectangle ${x},${y} ${w}x${h}`);
    console.log(`  mean gray ${pct(m.mean)}   brightest spot ${pct(m.best)} at ${m.bx},${m.by}`);
} else {
    const cell = Math.max(6, Number(opt.cell ?? 96)), top = Number(opt.top ?? 8);
    const whole = measure(0, 0, W, H);
    console.log(`${file}  ${W} x ${H}`);
    console.log(`  mean gray ${pct(whole.mean)}`);
    console.log(`  The ${top} brightest places (the brightest spot of each ${cell} x ${cell} square):`);
    const cells = [];
    for (let y = 0; y + cell <= H; y += cell) for (let x = 0; x + cell <= W; x += cell) cells.push(measure(x, y, cell, cell));
    cells.sort((p, q) => q.best - p.best);
    for (const c of cells.slice(0, top)) console.log(`    ${pct(c.best)} at ${c.bx},${c.by}`);
}
