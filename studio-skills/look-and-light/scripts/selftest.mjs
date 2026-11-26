// Self-test for the look-and-light scripts: makes small pictures and a short film of known values with
// ffmpeg, runs every script on them, and checks the numbers. Offline; writes only into a new temporary folder.
//
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node selftest.mjs [WORK_DIR]
//
// Ends with "selftest passed" (exit 0), or lists what failed (exit 1). Made 2026-11-26 for the skill.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeRGB, linOf, FFMPEG } from './lib/picture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const work = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'look-and-light-test-'));
fs.mkdirSync(work, { recursive: true });
const run = (script, ...args) => execFileSync(process.execPath, [path.join(here, script), ...args], { encoding: 'utf8' });
const fails = [];
const near = (what, got, want, tol) => { if (!(Math.abs(got - want) <= tol)) fails.push(`${what}: got ${got}, wanted ${want} (±${tol})`); };
const yes = (what, ok) => { if (!ok) fails.push(what); };
const num = (re, text) => { const m = re.exec(text); return m ? Number(m[1]) : NaN; };
const solid = (W, H, v) => Buffer.alloc(W * H * 3, v);
const paint = (buf, W, x0, y0, w, h, v) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) buf.fill(v, (y * W + x) * 3, (y * W + x) * 3 + 3); };

// 1. regions and patchdiff: 200 x 100, left half gray 128, right half white; WITH has a 20 x 20 patch of 10.
const W = 200, H = 100;
const without = solid(W, H, 255); paint(without, W, 0, 0, 100, 100, 128);
const withIt = Buffer.from(without); paint(withIt, W, 10, 10, 20, 20, 10);
const fWith = path.join(work, 'with.png'), fWithout = path.join(work, 'without.png');
writeRGB(fWith, W, H, withIt); writeRGB(fWithout, W, H, without);
{
    const out = run('regions.mjs', fWith, 'left:0,0,100,100', 'right:disc:150,50,5', '--under=10,5');
    const meanWant = (9600 * (128 / 255) + 400 * (10 / 255)) / 100;
    near('regions: left mean', num(/left: n=10000 mean=([\d.]+)%/, out), meanWant, 0.05);
    near('regions: left under10', num(/left:.* under10=([\d.]+)%/, out), 4, 0.001);
    let discN = 0; for (let y = 45; y < 55; y++) for (let x = 145; x < 155; x++) if (Math.hypot(x - 150, y - 50) <= 5) discN++;
    near('regions: disc pixel count', num(/right: n=(\d+)/, out), discN, 0);
    near('regions: disc mean', num(/right: n=\d+ mean=([\d.]+)%/, out), 100, 0.001);
    yes('regions: colour of the left box', /left:.* colour=#7b7b7b/.test(out));
}
{
    const mark = path.join(work, 'mark.png');
    const out = run('patchdiff.mjs', fWith, fWithout, `--mark=${mark}`);
    near('patchdiff: patch size', num(/patch: (\d+) px/, out), 400, 0);
    near('patchdiff: lighter', num(/lighter with it: (\d+) px/, out), 0, 0);
    near('patchdiff: under5', num(/under5=([\d.]+)%/, out), 100, 0);
    near('patchdiff: darkens by', num(/darkens by up to ([\d.]+)%/, out), ((128 - 10) / 255) * 100, 0.06);
    yes('patchdiff: mark written', fs.existsSync(mark));
}
// 2. brightest, hero, boxes: dark gray 51 with a white 7 x 7 spot at 60,40 and a gray 200 3 x 3 dot at 150,20.
const pic = solid(W, H, 51); paint(pic, W, 60, 40, 7, 7, 255); paint(pic, W, 150, 20, 3, 3, 200);
const fSpot = path.join(work, 'spot.png'); writeRGB(fSpot, W, H, pic);
{
    const out = run('brightest.mjs', fSpot, '--cell=96', '--top=2');
    near('brightest: first place', num(/\n {4}([\d.]+)% at 6[0-6],4[0-6]/, out), 100, 0.001);
    const box = run('brightest.mjs', fSpot, '100', '0', '100', '50');
    yes('brightest: box spot is the 200 dot', /brightest spot [\d.]+% at 15[0-2],2[0-2]/.test(box));
}
{
    const out = run('hero.mjs', fSpot, 'spot:disc:63,43,8', '--top=0.002');
    near('hero: share on the hero', num(/; ([\d.]+)% of them are on the hero/, out), 100, 0.001);
    yes('hero: peak on the hero', /, on the hero/.test(out));
    near('hero: brightest off the hero', num(/brightest off the hero ([\d.]+)%/, out), (200 / 255) * 100, 0.06);
}
{
    const boxes = path.join(work, 'boxes.json');
    fs.writeFileSync(boxes, JSON.stringify([{ name: 'cup', x: 50, y: 38, w: 30, h: 30 }]));
    const out = run('boxes.mjs', fSpot, boxes);
    near('boxes: top band brightest 3x3', num(/top +([\d.]+)/, out), 100, 0.001);
    near('boxes: body mean', num(/body +([\d.]+)/, out), 20, 0.05);
}
// 3. contrast: a 40 x 10 box, half ink (20) and half ground (230).
{
    const c = solid(W, H, 230); paint(c, W, 0, 0, 20, 10, 20);
    const f = path.join(work, 'ink.png'); writeRGB(f, W, H, c);
    const out = run('contrast.mjs', f, 'sign:0,0,40,10', '--min=7');
    const want = (linOf(230) + 0.05) / (linOf(20) + 0.05);
    near('contrast: ratio', num(/contrast ([\d.]+) to 1/, out), want, 0.006);
    yes('contrast: passes a bar of 7', / pass$/m.test(out));
    let code = 0; try { run('contrast.mjs', f, 'sign:0,0,40,10', '--min=99'); } catch (e) { code = e.status; }
    yes('contrast: exit 1 on a FAIL', code === 1);
}
// 4. flicker: 20 frames of 64 x 36, gray 100 then 110 from frame 10, lossless.
{
    const fw = 64, fh = 36, frames = [];
    for (let i = 0; i < 20; i++) frames.push(solid(fw, fh, i < 10 ? 100 : 110));
    const raw = path.join(work, 'film.rgb'), film = path.join(work, 'film.mkv');
    fs.writeFileSync(raw, Buffer.concat(frames));
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-video_size', `${fw}x${fh}`, '-framerate', '10', '-i', raw, '-c:v', 'ffv1', '-pix_fmt', 'bgr0', film]);
    const out = run('flicker.mjs', film, '--width=64');
    near('flicker: biggest jump', num(/next: ([\d.]+)% at/, out), (10 / 255) * 100, 0.01);
    near('flicker: at frame', num(/\(frame (\d+)\)/, out), 10, 0);
    near('flicker: frames', num(/: (\d+) frames at/, out), 20, 0);
}
if (fails.length) { console.log(`selftest FAILED (${fails.length}):\n  ${fails.join('\n  ')}\n(work folder: ${work})`); process.exit(1); }
fs.rmSync(work, { recursive: true, force: true });
console.log('selftest passed (regions, patchdiff, brightest, hero, boxes, contrast, flicker)');
