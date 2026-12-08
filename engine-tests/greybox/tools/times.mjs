// times.mjs: the grey box's pictures at each time of day (src/world/sky/times.ts), from the art director's cameras
// (~/ai-runs/art-director/world/cameras.json) or the page's own shots, as JPEG (the disk is nearly full), in
// Chromium on WebGPU, served with no server and no port. One page, the clock held still and stepped by the tool
// (each picture --settle game seconds after the last), so a run gives the same pictures every time.
//
//   node engine-tests/greybox/tools/times.mjs --out DIR [--times dawn,midday,afternoon,golden-hour,dusk]
//        [--ad all|GROUP|name,name] [--shots name,name] [--clouds off|on|hold:X,Z] [--size 1920x1080] [--tier high|low]
//        [--quality 88] [--settle 3] [--at SECONDS] [--tune FILE.json] [--by time] [--camera-frames 6]
//
// --clouds: off (the default: the sun as the passed frames have it, for judging pieces), on (drifting with the game
//           clock), or hold:X,Z (held at that drift, metres, so a cloud shadow lies where a check wants it).
// --settle: game seconds stepped (at 10 frames a second) after each change, so the sky's light bake has glided in.
// --at:     the game time (seconds) every picture is taken at (default 60).
// --tune:   a JSON file of look changes per time ({ "dusk": { "sunIntensity": 0.9 } }), for trying numbers.
// --by time: every camera at one time, then the next time (quicker for many cameras: the light settles once per
//           time; each camera then gets --camera-frames frames for its shadows and grass to settle).
// Writes DIR/CAMERA--TIME.jpg and DIR/times.json (the light at each picture, and any errors).
import fs from 'node:fs';
import path from 'node:path';
import { openPage, frames } from '../serve.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('out', ''));
if (!opt('out', '')) { console.error('times: --out DIR is needed'); process.exit(2); }
const times = opt('times', 'dawn,midday,afternoon,golden-hour,dusk').split(',');
const [width, height] = opt('size', '1920x1080').split('x').map(Number);
const tier = opt('tier', 'high');
const quality = Number(opt('quality', '88'));
const settle = Number(opt('settle', '3'));
const at = Number(opt('at', '60'));
const clouds = opt('clouds', 'off');
const tune = opt('tune', null);
fs.mkdirSync(OUT, { recursive: true });

const { browser, page, log, info } = await openPage({ query: `?time=midday&still=1&tier=${tier}`, width, height });
if (info.failed || !info.isWebGPU) { console.log('page failed or not WebGPU', info); await browser.close(); process.exit(2); }
const warnings = [];
page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') warnings.push(`${m.type()}: ${m.text().slice(0, 400)}`); });
await page.evaluate(() => window.__grey.caption(false));
if (tune) await page.evaluate((p) => window.__grey.tuneTime(p), JSON.parse(fs.readFileSync(tune, 'utf8')));
if (clouds === 'off') await page.evaluate(() => window.__grey.clouds(false));
else if (clouds.startsWith('hold:')) {
    const [x, z] = clouds.slice(5).split(',').map(Number);
    await page.evaluate(([a, b]) => window.__grey.cloudsHold(a, b), [x, z]);
}

// the cameras
const AD = opt('ad', null);
const SHOTS = opt('shots', null);
let list = [];
let follow = null;
if (AD) {
    const cams = JSON.parse(fs.readFileSync(path.join(process.env.HOME, 'ai-runs/art-director/world/cameras.json'), 'utf8'));
    follow = cams.follow_camera;
    list = cams.views.filter((v) => AD === 'all' || v.group === AD || AD.split(',').includes(v.name)).map((v) => ({ name: v.name, ad: v }));
}
if (SHOTS) list = list.concat(SHOTS.split(',').map((name) => ({ name, ad: null })));
if (list.length === 0) { console.error('times: no cameras (--ad or --shots)'); await browser.close(); process.exit(2); }

const step = async (seconds) => {
    const n = Math.max(1, Math.round(seconds * 10));
    for (let i = 0; i < n; i++) {
        await page.evaluate(() => window.__grey.step(100));
        await frames(page, 1);
    }
};
// the game clock to the time every picture is taken at
const now0 = await page.evaluate(() => window.__grey.now());
if (at * 1000 > now0) await page.evaluate((ms) => window.__grey.step(ms), at * 1000 - now0);
const made = [];
const failed = [];
const putCamera = async (cam) => {
    try {
        if (cam.ad) await page.evaluate(([v, f]) => { window.__grey.view(v, f); window.__grey.caption(false); }, [cam.ad, follow]);
        else await page.evaluate((n) => { window.__grey.shot(n); window.__grey.caption(false); }, cam.name);
        return true;
    } catch (e) {
        failed.push({ camera: cam.name, error: String(e.message ?? e).slice(0, 300) });
        console.log('camera failed', cam.name, String(e.message ?? e).slice(0, 200));
        return false;
    }
};
const snap = async (cam, time) => {
    const gameMs = await page.evaluate(() => window.__grey.now());
    const file = path.join(OUT, `${cam.name}--${time}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality });
    const air = await page.evaluate(() => window.__grey.air());
    made.push({ camera: cam.name, time, file: path.basename(file), gameMs, sun: air.sun, sunIntensity: air.sunIntensity, position: air.time.position, clouds: air.clouds });
    console.log('wrote', file);
};
if (opt('by', 'camera') === 'time') {
    const camFrames = Number(opt('camera-frames', '6'));
    for (const time of times) {
        await page.evaluate((name) => window.__grey.setTime(name), time);
        await step(settle);
        for (const cam of list) {
            if (!(await putCamera(cam))) continue;
            await frames(page, camFrames);
            await snap(cam, time);
        }
    }
}
for (const cam of opt('by', 'camera') === 'time' ? [] : list) {
    if (!(await putCamera(cam))) continue;
    for (const time of times) {
        // the time of day set at once, then settled (the game clock goes on by --settle seconds each picture)
        await page.evaluate((name) => window.__grey.setTime(name), time);
        await step(settle);
        await frames(page, 3);
        await snap(cam, time);
    }
}
const state = await page.evaluate(() => ({ errors: window.__grey.errors }));
fs.writeFileSync(path.join(OUT, 'times.json'), JSON.stringify({ browser: `${browser.browserType().name()} ${browser.version()}`, size: [width, height], tier, clouds, times, info: { ...info, shots: undefined }, made, failed, warnings, errors: state.errors, log }, null, 1));
await browser.close();
console.log('pictures:', made.length, 'cameras failed:', failed.length, 'warnings:', warnings.length, 'page errors:', log.pageErrors.length, 'console errors:', log.consoleErrors.length, 'hook errors:', state.errors.length);
if (warnings.length) console.log(warnings.slice(0, 6).join('\n'));
