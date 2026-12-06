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
    for (let i = 0; i < n; i++) {
        await runPart(s.page, 'film', { name, phase: 'frame', i });
        // two of the engine's own frames, so the picture shows this pose
        await s.page.evaluate(() => window.__proof.frame());
        await s.page.evaluate(() => window.__proof.frame());
        const jpg = await s.page.screenshot({ type: 'jpeg', quality: 94 });
        fs.writeFileSync(path.join(dir, `${String(i).padStart(5, '0')}.jpg`), jpg);
    }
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
        const mid = acc + Math.floor(shot.frames / 2);
        const src = path.join(dir, `${String(mid).padStart(5, '0')}.jpg`);
        const dst = path.join(o.out, 'films', `${name}-shot${k + 1}.jpg`);
        if (fs.existsSync(src)) { fs.copyFileSync(src, dst); stills.push(path.relative(path.dirname(o.out), dst)); }
        acc += shot.frames;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    return { film: path.relative(path.dirname(o.out), film), frames: n, seconds: Math.round(n / 30 * 10) / 10, shots: setup.shots, capture_s: Math.round((Date.now() - t0) / 1000), shakeExit: shake.status, shake: shakeResult, stills };
}
