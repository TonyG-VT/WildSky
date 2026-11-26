// Does the light jump or flicker in a film? Reads every frame (scaled down), and reports how much the whole
// frame's brightness changes from one frame to the next, and how much of the frame changes ("busy").
// A light snap shows as a big jump in mean gray in one frame; flicker as jumps that repeat; camera motion
// as busy frames with little change in the mean. To tell light from camera motion, film the same move twice,
// once with the light held still, and run this on both (--compare).
//
//   node flicker.mjs FILM [--compare=FILM2] [--width=240] [--changed=2] [--top=5] [--from=S] [--to=S] [--json]
//     --width    frames are scaled to this width first (default 240; the height keeps the aspect)
//     --changed  a pixel counts as changed when its gray moves by more than this many % points (default 2)
//     --top      how many of the biggest jumps to list (default 5)
//     --from/--to  only this part of the film, in seconds
//
// Gray is Rec. 709 luma of the decoded sRGB values. Needs Node and ffmpeg/ffprobe. Writes nothing.
//
// Made for the look-and-light skill on 2026-11-26 from the method of Riverheart's Build 4 light check
// (checks/build-4/light/README.md: the sunrise filmed at 60 fps, "the biggest change in brightness from one
// frame to the next is 0.3%", and the same film with the sun held still). That lane's script wasn't kept;
// its frames were scaled to 240 x 136 gray. Proven: it gives 0.3% on that lane's own sunrise film.
import { spawn, execFileSync } from 'node:child_process';
import { FFMPEG, FFPROBE, grayOf, parseArgs } from './lib/picture.mjs';

const { opt, rest } = parseArgs(process.argv.slice(2));
const [film] = rest;
if (!film) { console.error('usage: node flicker.mjs FILM [--compare=FILM2] [--width=240] [--changed=2] [--top=5] [--from=S] [--to=S] [--json]'); process.exit(2); }

function probe(file) {
    const out = execFileSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', file]).toString().trim();
    const [w, h, rate] = out.split(',');
    const [a, b] = rate.split('/').map(Number);
    return { w: Number(w), h: Number(h), fps: b ? a / b : a };
}

function read(file) {
    return new Promise((resolve, reject) => {
        const { w, h, fps } = probe(file);
        const W = Number(opt.width ?? 240), H = Math.max(2, Math.round((h * W) / w / 2) * 2), n = W * H * 3;
        const args = ['-v', 'error'];
        if (opt.from !== undefined) args.push('-ss', String(opt.from));
        if (opt.to !== undefined) args.push('-to', String(opt.to));
        args.push('-i', file, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-');
        const ff = spawn(FFMPEG, args);
        const changedAt = Number(opt.changed ?? 2) / 100;
        let buf = Buffer.alloc(0), prev = null, index = 0;
        const frames = [];
        ff.stdout.on('data', (chunk) => {
            buf = Buffer.concat([buf, chunk]);
            while (buf.length >= n) {
                const f = buf.subarray(0, n);
                buf = buf.subarray(n);
                const g = new Float32Array(W * H);
                let sum = 0;
                for (let p = 0, i = 0; p < g.length; p++, i += 3) { g[p] = grayOf(f[i], f[i + 1], f[i + 2]); sum += g[p]; }
                const mean = sum / g.length;
                let changed = 0;
                if (prev) for (let p = 0; p < g.length; p++) if (Math.abs(g[p] - prev.g[p]) > changedAt) changed++;
                frames.push({ i: index, t: (opt.from ? Number(opt.from) : 0) + index / fps, mean, jump: prev ? mean - prev.mean : 0, busy: prev ? changed / g.length : 0 });
                prev = { g, mean };
                index++;
            }
        });
        let err = '';
        ff.stderr.on('data', (d) => { err += d; });
        ff.on('close', (code) => (code === 0 ? resolve({ file, fps, size: `${W}x${H}`, frames }) : reject(new Error(`ffmpeg failed on ${file}: ${err.slice(0, 300)}`))));
    });
}

function summary(r) {
    const f = r.frames.slice(1);
    const biggest = [...f].sort((a, b) => Math.abs(b.jump) - Math.abs(a.jump));
    const perSecond = [];
    for (const x of f) {
        const s = Math.floor(x.t);
        const row = perSecond[s] ?? (perSecond[s] = { second: s, jump: 0, busy: 0 });
        row.jump = Math.max(row.jump, Math.abs(x.jump));
        row.busy = Math.max(row.busy, x.busy);
    }
    return { file: r.file, fps: r.fps, size: r.size, frames: r.frames.length, biggestJump: biggest[0] ?? null, top: biggest.slice(0, Number(opt.top ?? 5)), perSecond: perSecond.filter(Boolean) };
}

const runs = [await read(film)];
if (opt.compare) runs.push(await read(String(opt.compare)));
const sums = runs.map(summary);
if (opt.json) { console.log(JSON.stringify(sums, null, 1)); process.exit(0); }
const pc = (v, d = 2) => `${(v * 100).toFixed(d)}%`;
for (const s of sums) {
    console.log(`${s.file}: ${s.frames} frames at ${s.fps.toFixed(2)} fps, read at ${s.size}`);
    if (!s.biggestJump) { console.log('  only one frame'); continue; }
    console.log(`  biggest change in mean gray from one frame to the next: ${pc(Math.abs(s.biggestJump.jump))} at ${s.biggestJump.t.toFixed(2)} s (frame ${s.biggestJump.i})`);
    console.log(`  the ${s.top.length} biggest: ${s.top.map((x) => `${pc(Math.abs(x.jump))} at ${x.t.toFixed(2)} s`).join(', ')}`);
}
console.log(`\nper second: the biggest jump in mean gray, and the busiest frame (share of pixels that changed by more than ${opt.changed ?? 2} points)`);
console.log(`  second  ${sums.map((s, k) => (k ? 'compare: jump   busy' : 'jump    busy')).join('   |   ')}`);
const seconds = Math.max(...sums.map((s) => s.perSecond.length ? s.perSecond.at(-1).second + 1 : 0));
for (let sec = 0; sec < seconds; sec++) {
    const cells = sums.map((s) => { const row = s.perSecond.find((x) => x.second === sec); return row ? `${pc(row.jump).padStart(6)}  ${pc(row.busy, 1).padStart(6)}` : '     -       -'; });
    console.log(`  ${String(sec).padStart(6)}  ${cells.join('   |   ')}`);
}
