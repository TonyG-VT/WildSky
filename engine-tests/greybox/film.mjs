// film.mjs: record the greybox on the game clock at 30 frames per second (or --fps N) in Chromium on WebGPU.
// Uses a temporary loopback file server, writes OUT/<name>.mp4 and runs the build-checks shake check.
//
//   node engine-tests/greybox/film.mjs [--film opening|walk|glide|clouds] [--time dawn|day|0..1|NAME] [--seconds N]
//        [--shot NAME | --ad NAME] [--from NAME --to NAME] [--speed N] [--clouds on|off] [--out DIR] [--frames-dir DIR]
//
// opening: the opening shot's camera move over Gale's shoulder to behind the child at the bow (10 s).
// walk:    from the player's eye: the real walking controller and the game's follow camera, from the roost's
//          plaza up the path into the long grass (the bot's route), the grass pressed aside where the child walks.
// glide:   one of the page's shots (or the art director's cameras, --ad) held still while the light glides, for the
//          look-and-light skill's flicker check: the light must never jump from one frame to the next. Without
//          --from/--to, dawn turns to day (the time of day 0 to 1 over the film, eased); with them, the story's own
//          control glides from one time to the other (src/world/sky/times.ts), a second held at each end.
// clouds:  a camera held still while the cloud shadows drift over the island at the time given (--speed N: N game
//          seconds a film second, for a time-lapse; 1 is real time).
// --clouds: the drifting cloud shadows on or off (default on for clouds and walk, as the game has them; glides take
//          them as they come: by day they show, at a low sun they fade out by themselves).
// --frames-dir: where the frames go before they are joined (default beside the film); the frames are kept.
// --at:     the game time (seconds) the film starts at (the cloud shadows drift with it: pick a moment where a
//           shadow's edge crosses the view).
// --fps:    frames a second (default 30; the look-and-light skill films its flicker check, and its 0.3% bar, at 60).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openPage, frames as waitFrames } from './serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const film = opt('film', 'opening');
const from = opt('from', null);
const to = opt('to', null);
const time = opt('time', film === 'opening' ? 'dawn' : from ?? 'day');
const adName = opt('ad', null);
const speed = Number(opt('speed', '1'));
const cloudsOpt = opt('clouds', 'on');
const OUT = path.resolve(opt('out', path.join(process.env.HOME, 'ai-runs/aetherwild-demo/world-greybox/films')));
const FPS = Number(opt('fps', '30'));
const shotName = adName ?? opt('shot', 'afar-approach');
const name = film === 'glide'
    ? (from && to ? `glide-${from}-to-${to}-${shotName}` : `glide-dawn-to-day-${shotName}`)
    : film === 'clouds' ? `clouds-${time}-${shotName}${speed !== 1 ? `-x${speed}` : ''}`
        : `${film === 'opening' ? 'opening-shot' : 'walk-roost-long-grass'}-${time}${cloudsOpt === 'off' ? '-no-clouds' : ''}`;
const framesDir = path.join(path.resolve(opt('frames-dir', OUT)), `${name}-frames`);
fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

const { browser, page, log, info } = await openPage({ query: `?time=${time}&still=1` });
if (!info.isWebGPU || info.failed) { console.log('not WebGPU or failed', JSON.stringify(info)); process.exit(2); }
if (cloudsOpt === 'off') await page.evaluate(() => window.__grey.clouds(false));
const atSec = Number(opt('at', '0'));
if (atSec > 0) {
    const now0 = await page.evaluate(() => window.__grey.now());
    if (atSec * 1000 > now0) await page.evaluate((ms) => window.__grey.step(ms), atSec * 1000 - now0 - 1000);
}
/** Puts the camera on a page shot or one of the art director's cameras. */
const putCamera = async () => {
    if (adName) {
        const cams = JSON.parse(fs.readFileSync(path.join(process.env.HOME, 'ai-runs/art-director/world/cameras.json'), 'utf8'));
        const v = cams.views.find((x) => x.name === adName);
        if (!v) throw new Error(`no art director camera ${adName}`);
        await page.evaluate(([vv, f]) => { window.__grey.view(vv, f); window.__grey.caption(false); }, [v, cams.follow_camera]);
    } else await page.evaluate((s) => { window.__grey.shot(s); window.__grey.caption(false); }, shotName);
};
let n;
const story = film === 'glide' && from && to;
if (film === 'glide' && story) {
    n = FPS * Number(opt('seconds', '12'));
    await putCamera();
    await page.evaluate((f) => window.__grey.setTime(f), from);
    // settle the sky's light bake at the first time, the clock stepped as the film will step it
    for (let i = 0; i < FPS; i++) { await page.evaluate((f) => window.__grey.step(1000 / f), FPS); await waitFrames(page, 1); }
} else if (film === 'glide') {
    n = FPS * Number(opt('seconds', '12'));
    await putCamera();
    await page.evaluate(() => window.__grey.time(0));
    await waitFrames(page, 30);
} else if (film === 'clouds') {
    n = FPS * Number(opt('seconds', '10'));
    await putCamera();
    for (let i = 0; i < FPS; i++) { await page.evaluate((f) => window.__grey.step(1000 / f), FPS); await waitFrames(page, 1); }
} else if (film === 'opening') {
    n = FPS * Number(opt('seconds', '10'));
    await page.evaluate(() => window.__grey.openingSetup());
} else {
    const setup = await page.evaluate(() => window.__grey.walkSetup([[-1.0, 0, -8.5], [-2.5, 0, -17.5]], [-2.5, 0, 3.4], 180));
    console.log('walk:', JSON.stringify(setup));
    n = Math.min(FPS * Number(opt('seconds', '30')), Math.ceil(setup.seconds * FPS));
}
for (let i = 0; i < n; i++) {
    await page.evaluate(([k, f, mode, total, a, b, sp]) => {
        if (mode === 'story') {
            // a second held at the first time, the story's own glide over the middle, a second held at the end
            if (k === f) window.__grey.glideTime(b, (total - 2 * f) / f);
            window.__grey.step(1000 / f);
            return window.__grey.timeState();
        }
        if (mode === 'clouds') { window.__grey.step((1000 / f) * sp); return window.__grey.cloudsState(); }
        window.__grey.step(1000 / f);
        if (mode === 'glide') {
            const u = Math.min(1, k / Math.max(1, total - 1));
            return window.__grey.time(u * u * (3 - 2 * u));
        }
        return mode === 'opening' ? window.__grey.openingFrame(k, f, 10) : window.__grey.walkFrame(k, f);
    }, [i, FPS, story ? 'story' : film, n, from, to, speed]);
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
if (film === 'glide' || film === 'clouds') {
    const flicker = execFileSync(process.execPath, [path.join(process.env.HOME, '.claude/skills/look-and-light/scripts/flicker.mjs'), out]).toString();
    fs.writeFileSync(path.join(OUT, `${name}.flicker.txt`), flicker);
    console.log(flicker.slice(0, 1500));
}
