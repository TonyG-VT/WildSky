// Makes one of the proof's films: the page poses each picture on the game clock (30 a second), the runner takes
// a 1920 x 1080 screenshot of it, ffmpeg joins them into an H.264 film at 30 frames a second, and the
// build-checks skill's shake check measures the camera (it must pass before anyone is shown the film).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runPart } from './run.mjs';

const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const SHAKE = path.join(process.env.HOME, '.claude', 'skills', 'build-checks', 'scripts', 'shake.py');
const PY = path.join(process.env.HOME, '.local', 'opt', 'coacd-1.0.14', 'bin', 'python');

export async function makeFilm(s, name, o) {
    const dir = path.join(o.out, 'films', name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const setup = await runPart(s.page, 'film', { name, phase: 'setup' });
    const n = setup.frames;
    const t0 = Date.now();
    // one black picture at each change of shot, so it is a hard cut the shake check can see (two shots of the same
    // ground and sky otherwise read as one huge camera jump)
    const black = path.join(dir, 'black.jpg');
    spawnSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=1920x1080', '-frames:v', '1', '-q:v', '2', black]);
    const starts = new Set();
    { let acc = 0; for (const shot of setup.shots) { if (acc > 0) starts.add(acc); acc += shot.frames; } }
    let out = 0;
    const where = [];
    for (let i = 0; i < n; i++) {
        if (starts.has(i)) fs.copyFileSync(black, path.join(dir, `${String(out++).padStart(5, '0')}.jpg`));
        await runPart(s.page, 'film', { name, phase: 'frame', i });
        // two of the engine's own frames, so the picture shows this pose
        await s.page.evaluate(() => window.__proof.frame());
        await s.page.evaluate(() => window.__proof.frame());
        const jpg = await s.page.screenshot({ type: 'jpeg', quality: 94 });
        where[i] = out;
        fs.writeFileSync(path.join(dir, `${String(out++).padStart(5, '0')}.jpg`), jpg);
    }
    fs.rmSync(black);
    await runPart(s.page, 'film', { name, phase: 'done' });
    const film = path.join(o.out, 'films', `${name}.mp4`);
    const enc = spawnSync(FFMPEG, ['-y', '-v', 'error', '-framerate', '30', '-i', path.join(dir, '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', '-movflags', '+faststart', film], { encoding: 'utf8' });
    if (enc.status !== 0) throw new Error(`ffmpeg: ${enc.stderr}`);
    const shake = spawnSync(PY, ['-I', SHAKE, film, '--json'], { encoding: 'utf8' });
    let shakeResult = null;
    try { shakeResult = JSON.parse(shake.stdout); } catch { shakeResult = { raw: (shake.stdout || '') + (shake.stderr || '') }; }
    // keep one still from the middle of each shot beside the film
    let acc = 0;
    const stills = [];
    for (const [k, shot] of setup.shots.entries()) {
        const mid = where[acc + Math.floor(shot.frames / 2)];
        const src = path.join(dir, `${String(mid).padStart(5, '0')}.jpg`);
        const dst = path.join(o.out, 'films', `${name}-shot${k + 1}.jpg`);
        if (fs.existsSync(src)) { fs.copyFileSync(src, dst); stills.push(path.relative(path.dirname(o.out), dst)); }
        acc += shot.frames;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    return { film: path.relative(path.dirname(o.out), film), frames: out, seconds: Math.round(out / 30 * 10) / 10, cutsAt: [...starts].map((i) => where[i] - 1), shots: setup.shots, capture_s: Math.round((Date.now() - t0) / 1000), shakeExit: shake.status, shake: shakeResult, stills };
}
