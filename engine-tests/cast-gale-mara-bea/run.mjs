// Cast test runner (cast-gale-mara-bea): serves the page, the engine and the people's game files to Playwright's
// Chromium through context.route (no server, no port; every other address refused), launched with channel 'chromium'
// so WebGPU has a real adapter, at 1920 x 1080 and pixel ratio 1. The page fails unless the engine draws on WebGPU.
//
//   node engine-tests/cast-gale-mara-bea/run.mjs stills NAME OUT_DIR
//   node engine-tests/cast-gale-mara-bea/run.mjs talk NAME OUT_DIR LINE.wav CUES.json FACES.json [CLIP] [CAMERA: talk | face]
//   node engine-tests/cast-gale-mara-bea/run.mjs moves NAME OUT_DIR
// Films are made frame by frame on the page's own time (30 a second), joined by ffmpeg (H.264, the line's sound laid
// in at 0), then measured with the build-checks skill's shake check (24 fps or more, jitter, reversals, repeats).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { faceTrack } from './face-track.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const MODELS = process.env.CAST_MODELS || path.join(REPO, 'art', '3d', 'cast');
const ORIGIN = 'http://localhost';
const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const SHAKE = path.join(process.env.HOME, '.claude', 'skills', 'build-checks', 'scripts', 'shake.py');
const PY = path.join(process.env.HOME, '.local', 'opt', 'coacd-1.0.14', 'bin', 'python');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const FPS = 30;

function fileFor(urlPath) {
    const safe = (root, rel) => { const f = path.resolve(root, rel); return f.startsWith(path.resolve(root)) ? f : null; };
    if (urlPath.startsWith('/engine/')) return safe(path.join(REPO, 'node_modules', 'playcanvas', 'build'), urlPath.slice(8));
    if (urlPath.startsWith('/models/')) return safe(MODELS, urlPath.slice(8));
    if (urlPath.startsWith('/page/')) return safe(path.join(HERE, 'page'), urlPath.slice(6));
    return null;
}

export async function open({ width = 1920, height = 1080 } = {}) {
    const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const outside = [], missing = [];
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) { outside.push(url.href); return route.abort(); }
        const f = fileFor(url.pathname);
        if (!f || !fs.existsSync(f)) { missing.push(url.pathname); return route.fulfill({ status: 404, body: 'not found' }); }
        return route.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f), headers: { 'cache-control': 'no-store' } });
    });
    const page = await context.newPage();
    const logs = [];
    page.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
    await page.goto(ORIGIN + '/page/index.html');
    await page.waitForFunction(() => window.__cast && (window.__cast.ready || window.__cast.failed), null, { timeout: 60000 });
    const failed = await page.evaluate(() => window.__cast.failed ? window.__cast.errors : null);
    if (failed) throw new Error('page failed: ' + JSON.stringify(failed));
    return { browser, context, page, outside, missing, logs };
}

const ev = (s, fn, arg) => s.page.evaluate(fn, arg);
async function shot(s, file) {
    await ev(s, () => window.__cast.frame());
    await ev(s, () => window.__cast.frame());
    fs.writeFileSync(file, await s.page.screenshot({ type: file.endsWith('.png') ? 'png' : 'jpeg', quality: file.endsWith('.png') ? undefined : 94 }));
}

// cameras about her: she stands at the origin facing +Z; heights from her own size
function cams(H) {
    return {
        full: { pos: [0.85, 0.58 * H, 4.0], target: [0, 0.50 * H, 0], fov: 30 },
        front: { pos: [0, 0.55 * H, 4.8], target: [0, 0.52 * H, 0], fov: 30 },
        side: { pos: [4.8, 0.55 * H, 0], target: [0, 0.52 * H, 0], fov: 30 },
        talk: { pos: [0.42, 0.84 * H, 1.85], target: [0, 0.80 * H, 0], fov: 30 },
        face: { pos: [0.20, 0.90 * H, 1.25], target: [0, 0.885 * H, 0], fov: 30 },
    };
}

async function stills(s, who, out) {
    const info = await ev(s, (w) => window.__cast.load(w), who);
    const H = { gale: 1.72, mara: 1.66, bea: 1.52 }[who] || 1.6;
    const C = cams(H);
    const files = [];
    for (const [name, clip, t, cam] of [['full_stand', 'stand', 0.5, 'full'], ['front_stand', 'stand', 0.5, 'front'], ['side_stand', 'stand', 0.5, 'side'],
        ['face', 'stand', 0.5, 'face'], ['talk', 'talk', 1.0, 'talk'], ['point', 'point', 1.6, 'full'], ['gesture', 'gesture', 1.4, 'full'], ['walk', 'walk', 0.4, 'full']]) {
        await ev(s, (c) => { window.__cast.setClip(c.clip); window.__cast.setTime(c.t); window.__cast.setFace({ morphs: { 'expr_smile': 0 }, look: { h: 0, v: 0 } }); window.__cast.setCamera(c.cam); }, { clip, t, cam: C[cam] });
        const f = path.join(out, `${who}_${name}.png`);
        await shot(s, f); files.push(f);
    }
    return { info, files };
}

function encode(dir, film, wav, offset = 0) {
    const args = ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg')];
    if (wav) args.push('-itsoffset', String(offset), '-i', wav, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k');
    args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', '-movflags', '+faststart', film);
    const r = spawnSync(FFMPEG, args, { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('ffmpeg: ' + r.stderr);
}

function shake(film) {
    const r = spawnSync(PY, ['-I', SHAKE, film, '--json'], { encoding: 'utf8' });
    try { return { exit: r.status, ...JSON.parse(r.stdout) }; } catch { return { exit: r.status, raw: (r.stdout || '') + (r.stderr || '') }; }
}

async function talk(s, who, out, wav, cuesFile, facesFile, clip = 'talk', camName = 'talk') {
    await ev(s, (w) => window.__cast.load(w), who);
    const H = { gale: 1.72, mara: 1.66, bea: 1.52 }[who] || 1.6;
    const cues = JSON.parse(fs.readFileSync(cuesFile, 'utf8'));
    const faces = JSON.parse(fs.readFileSync(facesFile, 'utf8'));
    const dur = Number(spawnSync('/opt/homebrew/bin/ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }).stdout.trim());
    const lead = 0.6, tail = 0.8;                     // a still moment before she speaks and after
    const n = Math.round((lead + dur + tail) * FPS);
    const track = faceTrack({ cues, faces, frames: n, fps: FPS, start: lead, seed: who });
    const dir = path.join(out, `talk_${who}_frames`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    await ev(s, (c) => { window.__cast.setClip(c.clip); window.__cast.setCamera(c.cam); }, { clip, cam: cams(H)[camName] });
    for (let i = 0; i < n; i++) {
        await ev(s, (a) => { window.__cast.setTime(a.t); window.__cast.setFace(a.face); }, { t: i / FPS, face: track[i] });
        await shot(s, path.join(dir, String(i).padStart(5, '0') + '.jpg'));
    }
    const film = path.join(out, camName === 'talk' ? `${who}-talking.mp4` : `${who}-talking-${camName}.mp4`);
    encode(dir, film, wav, lead);
    const sh = shake(film);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.writeFileSync(path.join(out, `${who}-talking.track.json`), JSON.stringify({ frames: n, fps: FPS, lead, seconds: n / FPS, track: track.filter((_, i) => i % 3 === 0) }));
    return { film, frames: n, seconds: n / FPS, shake: sh };
}

async function moves(s, who, out) {
    const info = await ev(s, (w) => window.__cast.load(w), who);
    const H = { gale: 1.72, mara: 1.66, bea: 1.52 }[who] || 1.6;
    const C = cams(H);
    const speed = 0.95;
    const shots = [['stand', 3.0, C.full], ['talk', 4.0, C.full], ['gesture', 3.0, C.full], ['point', 3.2, C.full], ['walk', 4.0, { pos: [3.2, 0.6 * H, 1.2], target: [0, 0.5 * H, 1.2], fov: 34 }]];
    const dir = path.join(out, `moves_${who}_frames`);
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const black = path.join(dir, 'black.jpg');
    spawnSync(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=1920x1080', '-frames:v', '1', '-q:v', '2', black]);
    let k = 0;
    const cuts = [];
    for (const [si, [clip, secs, cam]] of shots.entries()) {
        if (si > 0) { fs.copyFileSync(black, path.join(dir, String(k++).padStart(5, '0') + '.jpg')); cuts.push(k - 1); }
        await ev(s, (c) => { window.__cast.setClip(c.clip); window.__cast.setCamera(c.cam); window.__cast.setFace({ look: { h: 0, v: 0 } }); }, { clip, cam });
        const n = Math.round(secs * FPS);
        for (let i = 0; i < n; i++) {
            const t = i / FPS;
            const z = clip === 'walk' ? -0.2 + speed * t - speed * secs / 2 + 1.2 : 0;
            await ev(s, (a) => { window.__cast.setPlace({ z: a.z }); window.__cast.setTime(a.t); window.__cast.setLabel(a.label); }, { t, z, label: '' });
            await shot(s, path.join(dir, String(k++).padStart(5, '0') + '.jpg'));
        }
        await ev(s, () => window.__cast.setPlace({ z: 0 }));
    }
    fs.rmSync(black);
    const film = path.join(out, `${who}-moves.mp4`);
    encode(dir, film, null);
    const sh = shake(film);
    fs.rmSync(dir, { recursive: true, force: true });
    return { film, frames: k, cuts, shake: sh, info };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [mode, who, out, ...rest] = process.argv.slice(2);
    fs.mkdirSync(out, { recursive: true });
    const s = await open();
    let res;
    try {
        if (mode === 'stills') res = await stills(s, who, out);
        else if (mode === 'talk') res = await talk(s, who, out, rest[0], rest[1], rest[2], rest[3], rest[4]);
        else if (mode === 'moves') res = await moves(s, who, out);
        else throw new Error('mode: stills | talk | moves');
        const errs = await ev(s, () => window.__cast.errors);
        res = { ok: errs.length === 0 && s.outside.length === 0, mode, who, device: await ev(s, () => window.__cast.device), errors: errs, outside: s.outside, missing: s.missing, ...res };
    } finally {
        await s.browser.close();
    }
    fs.writeFileSync(path.join(out, `${mode}-${who}.json`), JSON.stringify(res, null, 1));
    console.log(JSON.stringify({ ok: res.ok, mode, who, device: res.device, shake: res.shake && { pass: res.shake.pass, verdict: res.shake.verdict }, errors: res.errors.slice(0, 3), missing: res.missing }));
    process.exit(res.ok ? 0 : 1);
}
