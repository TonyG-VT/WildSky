// film.mjs: the grey box's films, frame by frame on the game clock (30 a second), in Chromium on WebGPU, served with
// no server and no port. Writes OUT/<name>.mp4 and runs the build-checks skill's shake check on it.
//
//   node engine-tests/greybox/film.mjs [--film opening|walk] [--time dawn|day|0..1] [--seconds N] [--out DIR]
//
// opening: the opening shot's camera move over Gale's shoulder to behind the child at the bow (10 s).
// walk:    from the player's eye: the real walking controller and the game's follow camera, from the roost's
//          plaza up the path into the long grass (the bot's route), the grass pressed aside where the child walks.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openPage, frames as waitFrames } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const film = opt('film', 'opening');
const time = opt('time', film === 'opening' ? 'dawn' : 'day');
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/films')));
const FPS = 30;
const name = `${film === 'opening' ? 'opening-shot' : 'walk-roost-long-grass'}-${time}`;
const framesDir = path.join(OUT, `${name}-frames`);
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });

const { browser, page, log, info } = await openPage({ query: `?time=${time}&still=1` });
if (!info.isWebGPU || info.failed) { console.log('not WebGPU or failed', JSON.stringify(info)); process.exit(2); }
let n;
if (film === 'opening') {
    n = FPS * Number(opt('seconds', '10'));
    await page.evaluate(() => window.__grey.openingSetup());
} else {
    const setup = await page.evaluate(() => window.__grey.walkSetup([[-1.0, 0, -8.5], [-2.5, 0, -17.5]], [-2.5, 0, 3.4], 180));
    console.log('walk:', JSON.stringify(setup));
    n = Math.min(FPS * Number(opt('seconds', '30')), Math.ceil(setup.seconds * FPS));
}
for (let i = 0; i < n; i++) {
    await page.evaluate(([k, f, isOpening]) => {
        window.__grey.step(1000 / f);
        return isOpening ? window.__grey.openingFrame(k, f, 10) : window.__grey.walkFrame(k, f);
    }, [i, FPS, film === 'opening']);
    await waitFrames(page, 2);
    await page.screenshot({ path: path.join(framesDir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
}
await browser.close();
const out = path.join(OUT, `${name}.mp4`);
execFileSync('/opt/homebrew/bin/ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(framesDir, '%04d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-r', String(FPS), out]);
console.log('wrote', out, 'frames', n, 'requests to other sites:', log.outside.length, 'page errors:', log.pageErrors.length);
let shake = '';
try { shake = execFileSync(path.join(process.env.HOME, '.local/opt/coacd-1.0.14/bin/python'), ['-I', path.join(process.env.HOME, '.claude/skills/build-checks/scripts/shake.py'), out, '--json']).toString(); }
catch (e) { shake = String(e.stdout ?? e); }
fs.writeFileSync(path.join(OUT, `${name}.shake.json`), shake);
console.log(shake.slice(0, 1200));
