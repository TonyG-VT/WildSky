// Copy A's films, frame-stepped on the game clock with their sound laid in at each sound's own game time.
//
// The player bot (bot.js) plays inside the page through the game's own input while this steps the game clock 1/30 s
// a frame (?still=1: the game moves only when a check steps it) and takes a 1920 x 1080 picture of every frame, so
// the film plays back at the game's real speed with no repeated or dropped frames, whatever else the Mac is doing
// (the build-checks skill: a film anyone sees passes shake.py: 24 frames a second or more, no repeated frames).
// Everything in the roost runs on the game clock (the lesson, the captions, the voices, the moves), and the roost
// logs every voice line and sound it starts with its game time (window.__game.roost.soundLog()), so the sound is
// mixed afterwards at exactly those times: each recording decoded once with ffmpeg, summed at its offset and gain,
// loops repeated, and the mix kept under -1 dBFS.
//
//   node tools/game/copy-a/film.mjs --site DIR --out DIR --name NAME [--kind full|stuck|soundoff] [--order a,b,c]
//        [--fps 30] [--tail 8] [--max-minutes 12]
// --kind full      the whole lesson at a person's pace, with sound (the bot runs on long walks, as a child would)
// --kind stuck     the first count-up with a child who stops: Tassel's offer and every step of its help, with sound
//                  (the film starts a little before the child stops; what comes before is played but not filmed)
// --kind soundoff  the game's own sound off: from the start to the end of the first count-up, no sound track
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const SITE = resolve(opt('site', 'dist'));
const OUT = resolve(opt('out', '.'));
const NAME = opt('name', 'film');
const KIND = opt('kind', 'full');
const FPS = Number(opt('fps', '30'));
const TAIL = Number(opt('tail', '8'));
const MAX_MIN = Number(opt('max-minutes', '14'));
const ORDER = opt('order', KIND === 'soundoff' ? 'grass,roof,barrel' : 'roof,barrel,grass').split(',');
const ORIGIN = 'http://localhost';
const RATE = 48000;
mkdirSync(OUT, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.hdr': 'application/octet-stream', '.svg': 'image/svg+xml', '.ktx2': 'image/ktx2' };
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const outside = [];
await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== ORIGIN) {
        if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
        outside.push(url.href);
        return route.abort('blockedbyclient');
    }
    const file = normalize(join(SITE, decodeURIComponent(url.pathname)));
    if (!file.startsWith(SITE) || !existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: await readFile(file) });
});
const fileOf = (url) => normalize(join(SITE, decodeURIComponent(new URL(url, ORIGIN).pathname)));

async function open(query) {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${ORIGIN}/index.html${query}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.ready === true || (window.__game?.errors?.length ?? 0) > 0, undefined, { timeout: 180000 });
    return { page, errors };
}

// ---------- warm up once (every shader built, files in the cache), then film on a fresh page
{
    const { page } = await open('?save=memory&first=roost');
    await page.evaluate(() => window.__game.start.press());
    await page.evaluate(() => window.__game.start.press()).catch(() => undefined);
    await page.waitForFunction(() => window.__game.place() === 'roost', undefined, { timeout: 60000 });
    await page.waitForTimeout(3000);
    await page.close();
}
const { page, errors } = await open('?save=memory&first=roost&still=1');
if (KIND === 'soundoff') await page.evaluate(() => window.__game.settings.set({ sound: false }));
await page.evaluate(() => window.__game.start.press());
await page.evaluate(() => window.__game.start.press()).catch(() => undefined);
await page.waitForFunction(() => window.__game.place() === 'roost', undefined, { timeout: 60000 });
// the loading cover's fade is page time: let it go before the first picture
await page.waitForFunction(() => { const c = document.querySelector('.aw-cover'); const l = document.getElementById('aw-loading'); const gone = (n) => !n || getComputedStyle(n).visibility === 'hidden' || getComputedStyle(n).display === 'none' || Number(getComputedStyle(n).opacity) === 0; return gone(c) && gone(l); }, undefined, { timeout: 20000 }).catch(() => undefined);
await page.addScriptTag({ content: readFileSync(new URL('./bot.js', import.meta.url), 'utf8') });
await page.evaluate((o) => {
    window.__game.roost.runRoutes(o.run);
    window.__botResult = null; window.__botError = null;
    window.__copyABot(o).then((r) => { window.__botResult = r; }, (e) => { window.__botError = String(e && e.message || e); });
}, { teleport: false, order: ORDER, stuckAt: KIND === 'stuck' ? 'turn1' : null, run: KIND !== 'soundoff' || true });

// ---------- step the clock and take every frame
const picture = join(OUT, `${NAME}.picture.mp4`);
const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-vf', 'scale=1920:1080:flags=lanczos:in_range=full:out_range=limited,format=yuv420p', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-r', String(FPS), '-movflags', '+faststart', picture], { stdio: ['pipe', 'inherit', 'inherit'] });
const step = 1000 / FPS;
const state = () => page.evaluate(() => {
    const r = window.__game.roost;
    const s = r.state();
    const log = window.__botResult?.log ?? null;
    return { t: window.__game.now(), phase: s?.snapshot?.phase, done: !!window.__botResult, error: window.__botError, endCard: !!s?.endCard, mode: s?.child?.mode };
});
let frames = 0, recording = KIND !== 'stuck', recordFrom = null, endAt = null, t0 = null;
const startedReal = Date.now();
const phases = [];
for (;;) {
    const st = await state();
    if (st.phase && phases[phases.length - 1]?.phase !== st.phase) phases.push({ phase: st.phase, t: st.t, frame: frames });
    if (st.error) { console.error('bot error:', st.error); break; }
    if (KIND === 'stuck' && !recording) {
        // start the film a few seconds before the child stops tapping: at the first count-up turn
        if (st.phase === 'turn') { recording = true; recordFrom = st.t; }
    }
    if (KIND === 'soundoff' && endAt === null && phases.filter((p) => p.phase === 'turn').length > 0 && st.phase !== 'turn' && st.phase !== 'lineup') endAt = st.t + 3000;
    if (KIND === 'stuck' && endAt === null) {
        const stuckDone = await page.evaluate(() => (window.__botStuckDone ?? false));
        if (stuckDone || (recording && phases.filter((p) => p.phase === 'turn').length > 0 && st.phase !== 'turn' && st.phase !== 'lineup')) endAt = st.t + 3000;
    }
    if (KIND === 'full' && endAt === null && (st.done || st.endCard)) endAt = st.t + TAIL * 1000;
    if (endAt !== null && st.t >= endAt) break;
    if ((st.t - (t0 ?? st.t)) > MAX_MIN * 60000) { console.error('film too long: stopped'); break; }
    if (recording) {
        t0 ??= st.t;
        const jpg = await page.screenshot({ type: 'jpeg', quality: 90 });
        if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
        frames++;
        if (frames % (FPS * 30) === 0) console.log(`${(frames / FPS).toFixed(0)} s filmed (${st.phase}), ${((Date.now() - startedReal) / 1000).toFixed(0)} s real`);
    }
    await page.evaluate((ms) => window.__game.advance(ms), recording ? step : 100);
    await page.evaluate(() => window.__game.waitFrames(1));
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
const tEnd = (await state()).t;
const seconds = frames / FPS;

// ---------- the sound: every logged voice and sound at its own game time
const log = await page.evaluate(() => window.__game.roost.soundLog());
const botResult = await page.evaluate(() => window.__botResult);
const gameErrors = await page.evaluate(() => window.__game.errors);
let film = join(OUT, `${NAME}.mp4`);
let soundInfo = { tracks: 0 };
if (KIND !== 'soundoff' && log.length) {
    const n = Math.ceil(seconds * RATE);
    const mix = new Float32Array(n * 2);
    const decoded = new Map();
    const decode = (url) => {
        if (decoded.has(url)) return decoded.get(url);
        const f = fileOf(url);
        const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-f', 'f32le', '-ac', '2', '-ar', String(RATE), '-'], { maxBuffer: 1 << 30 });
        const pcm = r.status === 0 ? new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength / 4) : null;
        decoded.set(url, pcm);
        return pcm;
    };
    let placed = 0;
    for (const e of log) {
        const pcm = decode(e.url);
        if (!pcm) continue;
        const gain = e.kind === 'voice' ? 1.0 : e.gain * 0.85;
        let at = Math.round(((e.t - t0) / 1000) * RATE);
        const until = e.end !== undefined ? Math.round(((e.end - t0) / 1000) * RATE) : n;
        const frames2 = pcm.length / 2;
        let from = Math.round(((e.at ?? 0) / 1000) * RATE);
        if (at < 0) { if (!e.loop) from += -at; at = 0; }
        for (let i = at, k = from; i < Math.min(n, until); i++, k++) {
            if (k >= frames2) { if (e.loop) k = 0; else break; }
            mix[i * 2] += pcm[k * 2] * gain;
            mix[i * 2 + 1] += pcm[k * 2 + 1] * gain;
        }
        placed++;
    }
    let peak = 0;
    for (const v of mix) peak = Math.max(peak, Math.abs(v));
    const scale = peak > 0.89 ? 0.89 / peak : 1;
    if (scale !== 1) for (let i = 0; i < mix.length; i++) mix[i] *= scale;
    const raw = join(OUT, `${NAME}.sound.f32`);
    writeFileSync(raw, Buffer.from(mix.buffer));
    const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', picture, '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', raw,
        '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', seconds.toFixed(3), '-movflags', '+faststart', film]);
    if (r.status !== 0) console.error(String(r.stderr));
    spawnSync('rm', ['-f', raw, picture]);
    soundInfo = { tracks: placed, events: log.length, peakBeforeScale: +peak.toFixed(3), scaled: +scale.toFixed(3) };
} else {
    spawnSync('mv', [picture, film]);
    soundInfo = { tracks: 0, why: KIND === 'soundoff' ? 'the game\'s sound is off in this film' : 'nothing logged' };
}
const json = { name: NAME, kind: KIND, order: ORDER, fps: FPS, frames, seconds: +seconds.toFixed(2), gameFrom: t0, gameTo: tEnd, recordFrom, realSeconds: (Date.now() - startedReal) / 1000, phases, sound: soundInfo, pageErrors: errors, gameErrors, outside, bot: botResult ? { log: botResult.log } : null };
writeFileSync(join(OUT, `${NAME}.json`), JSON.stringify(json, null, 1));
console.log(JSON.stringify({ film, seconds: json.seconds, frames, sound: soundInfo, errors: gameErrors, pageErrors: errors, outside }, null, 1));
await browser.close();
