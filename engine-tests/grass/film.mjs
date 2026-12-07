// Frame-stepped films of the grass (the build-checks skill, step 8): the page's clock stopped, then for each frame
// game time moves on 1/30 s, the walk and camera step once, and a picture is taken; ffmpeg joins them at 30 a second.
// Each film then goes through the build-checks skill's shake check.
//   node engine-tests/grass/film.mjs [names...]   (walk-in, ripple, jolt, found, wind; all when none named)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openPage } from './serve.mjs';

const FPS = 30;
const OUT = path.join(process.env.HOME, 'ai-runs/aetherwild-demo/shots/grass');
const WORK = path.join(process.env.HOME, 'ai-runs/aetherwild-demo/grass/frames');
const only = process.argv.slice(2);
const results = {};

async function film(name, query, setup, seconds, each) {
    const { browser, page } = await openPage({ query: `?still=1${query}` });
    const dir = path.join(WORK, name);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    await page.evaluate(setup);
    await page.evaluate(() => __grass.frames(4));
    const n = Math.round(seconds * FPS);
    for (let i = 0; i < n; i++) {
        if (each) await page.evaluate(each, i / FPS);
        await page.evaluate((dt) => __grass.advance(dt), 1 / FPS);
        await page.evaluate(() => __grass.frames(1));
        await page.screenshot({ path: path.join(dir, `f${String(i).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
    }
    await browser.close();
    const file = path.join(OUT, `grass-${name}.mp4`);
    execFileSync('/opt/homebrew/bin/ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%05d.jpg'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'slow', file]);
    let shake = '';
    try {
        shake = execFileSync(path.join(process.env.HOME, '.local/opt/coacd-1.0.14/bin/python'), ['-I', path.join(process.env.HOME, '.claude/skills/build-checks/scripts/shake.py'), file], { encoding: 'utf8' });
    } catch (e) { shake = String(e.stdout ?? '') + String(e.stderr ?? e.message); }
    results[name] = { file, frames: n, shake: shake.trim() };
    console.log(name, file, '\n', shake.trim());
    fs.rmSync(dir, { recursive: true, force: true });
}

const want = (n) => only.length === 0 || only.includes(n);

// the child walks in from the roost's path into the long grass, past Wag, the follow camera behind
if (want('walk-in')) await film('walk-in', '', () => {
    __grass.setTime(12);
    __grass.stand(-0.3, -9.5, 0, -14);
    __grass.walk([{ x: -0.3, z: -9.5 }, { x: 0.2, z: -13 }, { x: 0.9, z: -16.0 }, { x: 0.6, z: -19.5 }], 1.15);
}, 10);

// the child stands at the field's edge and asks the way: the ripple runs to Hike
if (want('ripple')) await film('ripple', '', () => {
    __grass.setTime(40);
    __grass.stand(0, -10.5, 1.5, -21);
}, 5, (t) => { if (Math.abs(t - 0.6) < 1e-6) __grass.ripple({ x: 0, z: -10.5 }, { x: 2, z: -21 }); });

// the windmill's jolt sweeps across the long grass, seen from its side
if (want('jolt')) await film('jolt', '', () => {
    __grass.setTime(70);
    __grass.lookFrom([13, 2.2, -10], [0, 0.2, -20]);
}, 8, (t) => { if (Math.abs(t - 1.0) < 1e-6) __grass.jolt(26, -20, 1.6, 3); });

// the child comes near Wag, who is found: the grass opens round it
// (the child stops beside it, so the camera behind the child sees it off to the right)
if (want('found')) await film('found', '', () => {
    __grass.setTime(90);
    __grass.stand(-0.4, -12.6, -0.1, -16);
    __grass.walk([{ x: -0.4, z: -12.6 }, { x: 0.0, z: -15.6 }], 1.0);
}, 7, (t) => { if (Math.abs(t - 3.4) < 1e-6) __grass.part(1, 1.5, 2.5); });

// the field in the island's wind: gusts pressing streaks through it
if (want('wind')) await film('wind', '', () => {
    __grass.setTime(22);
    __grass.lookFrom([9, 3.0, -6], [-1, 0, -20]);
}, 10);

fs.writeFileSync(path.join(process.env.HOME, 'ai-runs/aetherwild-demo/grass/films.json'), JSON.stringify(results, null, 1));
