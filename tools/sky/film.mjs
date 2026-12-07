// A frame-stepped film of the sky (the build-checks skill, films: "Frame-stepped for smoothness"): the game clock is
// held still and stepped exactly 1/60 s of game time per picture, so a jolt in the film is a jolt in the game,
// whatever the Mac is doing. It proves smoothness only: no sound, and its timing is game time.
//   node tools/sky/film.mjs OUT_DIR [--run dock|shot:NAME] [--seconds 42] [--tier low] [--setup "JS on g"]
// The dock run: the stand-in ferry comes in to dock over 40 s while dawn turns to day, then holds 2 s tied up.
// Writes OUT_DIR/frames/NNNNN.jpg, OUT_DIR/NAME.mp4 (H.264, 60 fps, 1920x1080) and OUT_DIR/NAME.json.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openGame } from './page.mjs';

const args = process.argv.slice(2);
const out = args[0];
if (!out) { console.error('usage: node tools/sky/film.mjs OUT_DIR [--run dock|shot:NAME] [--seconds S] [--name NAME] [--tier low] [--setup JS]'); process.exit(2); }
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const runKind = opt('run', 'dock');
const seconds = Number(opt('seconds', runKind === 'dock' ? '42' : '12'));
const tier = opt('tier', 'high');
const name = opt('name', runKind === 'dock' ? 'docking-dawn-to-day' : runKind.replace(':', '-'));
const setup = opt('setup', '');
const ffmpeg = process.env.FFMPEG ?? '/opt/homebrew/bin/ffmpeg';
const frames = join(out, 'frames');
rmSync(frames, { recursive: true, force: true });
mkdirSync(frames, { recursive: true });

const run = await openGame(`?place=sky-view&still=1&save=memory&tier=${tier}`);
const log = [];
try {
    await run.page.waitForFunction(() => !document.getElementById('aw-loading') && !document.querySelector('.aw-cover'), undefined, { timeout: 30_000 });
    const device = await run.game('(g) => g.device()');
    if (!device.isWebGPU) throw new Error(`not on WebGPU: ${device.type}`);
    if (runKind === 'dock') await run.game('(g) => g.sky.view.dock(40)');
    else await run.game(`(g) => g.sky.view.shot(${JSON.stringify(runKind.slice(5))})`);
    if (setup) await run.game(`(g) => { ${setup}; }`);
    await run.game('(g) => g.waitFrames(3)');
    const total = Math.round(seconds * 60);
    const step = 1000 / 60;
    for (let i = 0; i < total; i++) {
        await run.page.screenshot({ path: join(frames, `${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
        if (i % 30 === 0) {
            const s = await run.game('(g) => ({ now: g.now(), timeOfDay: g.sky.state().timeOfDay, progress: g.sky.view.progress() })');
            log.push({ frame: i, ...s });
        }
        await run.game(`(g) => { g.advance(${step}); return g.waitFrames(1); }`);
        if (i % 600 === 0) console.log(`frame ${i} of ${total}`);
    }
    const errors = [...run.errors, ...(await run.game('(g) => g.errors'))];
    const film = join(out, `${name}.mp4`);
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-framerate', '60', '-i', join(frames, '%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', '-movflags', '+faststart', film]);
    writeFileSync(join(out, `${name}.json`), JSON.stringify({ film, run: runKind, seconds, tier, device, errors, outside: run.outside, log }, null, 2));
    console.log(film);
} finally {
    await run.close();
}
