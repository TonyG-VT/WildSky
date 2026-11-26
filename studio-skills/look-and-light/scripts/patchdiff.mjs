// What one thing does to a picture's darks: compares the same frame taken WITH it and WITHOUT it (a contact
// patch, a shadow, a glow), and measures the WITH picture where the two differ by more than --min % gray.
// Answers "does the patch go black?" (its p1/p5 and shares under dark limits), "how much darker does it make
// the ground?", and "does it ever make anything lighter?" (it should not, for a shadow).
//
//   node patchdiff.mjs WITH WITHOUT [--min=2] [--box=x,y,w,h] [--under=5,8,10] [--mark=OUT.png|.jpg] [--dark=8]
//     --min    gray difference (in % points) that counts as "changed" (default 2)
//     --box    only look inside this box (default: the whole picture)
//     --under  dark limits to report, in % gray (default 5,8,10)
//     --mark   also write WITH with the darkened pixels tinted cyan, and those left under --dark % magenta
//
// Prints: the count of pixels it made lighter, then the patch: its size and centre, p1 p5 p50 of WITH there,
// the shares under each limit, and the most it darkens. Needs Node and ffmpeg/ffprobe. Writes only --mark.
//
// From Riverheart's checks/build-4/light/patchdiff.mjs and patchmark.mjs (b4-light lane, 2026-11-26), made
// general for the look-and-light skill on 2026-11-26: ffmpeg instead of sharp, the box defaults to the whole
// picture (it was fixed at 1920x1080), the limits are arguments, and the marking is one option.
// Proven: same numbers as the original on Build 4's A/B pictures (see the skill's Scripts part).
import { readRGB, writeRGB, grayOf, pick, parseArgs } from './lib/picture.mjs';

const { opt, rest } = parseArgs(process.argv.slice(2));
const [a, b] = rest;
if (!a || !b) { console.error('usage: node patchdiff.mjs WITH WITHOUT [--min=2] [--box=x,y,w,h] [--under=5,8,10] [--mark=OUT.png] [--dark=8]'); process.exit(2); }
const A = readRGB(a), B = readRGB(b);
if (A.W !== B.W || A.H !== B.H) { console.error(`the two pictures differ in size: ${A.W}x${A.H} and ${B.W}x${B.H}`); process.exit(2); }
const W = A.W, H = A.H;
const min = Number(opt.min ?? 2), dark = Number(opt.dark ?? 8);
const limits = String(opt.under ?? '5,8,10').split(',').map(Number);
let [bx, by, bw, bh] = opt.box ? String(opt.box).split(',').map(Number) : [0, 0, W, H];
bx = Math.max(0, bx); by = Math.max(0, by); bw = Math.min(W - bx, bw); bh = Math.min(H - by, bh);
const g = (d, i) => grayOf(d[i], d[i + 1], d[i + 2]) * 100;
const vals = [], drops = [];
let lighter = 0, sx = 0, sy = 0;
const mark = opt.mark ? Buffer.from(A.rgb) : null;
for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) {
    const i = (y * W + x) * 3, la = g(A.rgb, i), lb = g(B.rgb, i);
    if (lb - la > min) {
        vals.push(la); drops.push(lb - la); sx += x; sy += y;
        if (mark) {
            if (la < dark) { mark[i] = 255; mark[i + 1] = 0; mark[i + 2] = 255; }
            else { mark[i] = Math.round(mark[i] * 0.6); mark[i + 1] = Math.min(255, mark[i + 1] + 60); mark[i + 2] = Math.min(255, mark[i + 2] + 60); }
        }
    }
    if (la - lb > min) lighter++;
}
if (mark) { writeRGB(String(opt.mark), W, H, mark); console.log(`marked: ${opt.mark}`); }
console.log(`lighter with it: ${lighter} px`);
if (!vals.length) { console.log('no patch found'); process.exit(0); }
const s = Float64Array.from(vals).sort(), q = (p) => pick(s, p).toFixed(1);
const under = (t) => ((100 * vals.filter((v) => v < t).length) / vals.length).toFixed(1);
console.log(`patch: ${vals.length} px around (${Math.round(sx / vals.length)}, ${Math.round(sy / vals.length)}); with it p1=${q(0.01)} p5=${q(0.05)} p50=${q(0.5)}%, ${limits.map((t) => `under${t}=${under(t)}%`).join(' ')}; darkens by up to ${drops.reduce((m, v) => (v > m ? v : m), 0).toFixed(1)}%`);
