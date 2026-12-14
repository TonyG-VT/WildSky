#!/usr/bin/env node
// film.mjs: the staged proof film and picture for the "one beside" rule. One friend beside the boy, a second
// already at a stand-in post inside a named job, the stand-in caption on screen. Who stands where comes from the
// roster (content/game/crew-roster.json) through the rule (src/companions/one-beside.mjs), which the page asks;
// staging.json says where things stand and how the camera moves; models.json says where each id's files come from.
//
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" \
//   node engine-tests/companions/beside-proof/film.mjs --out DIR [--boy FILE] [--stills]
//
// It serves the page, the engine's ES build, the decoders, the game clock, the game's src (TypeScript stripped as
// it is served), the roster and the model files to Playwright's Chromium through context.route (no server, no
// port), launches it headless with channel 'chromium' so WebGPU has a real adapter, refuses every request to
// another address, and steps the game clock one frame at a time (1/30 s), one JPEG screenshot a frame piped into
// ffmpeg. Then: the build-checks shake verdict (shake.py) on the film as made and on a 1280x720 delivered copy,
// a frame strip (frames.py), the camera log measured with rh-camera-motion 1.0.0, and one picture at the last
// camera pose, 2560x1440, taken when both friends' eyes are open. Everything it found goes to DIR/film.json.
//
// --stills: no film; PNG stills at the camera keys, to check the framing.
// Exit 0 when everything passed, 1 when something failed (film.json says what), 2 when the run couldn't start.
// Nothing is written inside the repo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from '@playwright/test';
import { MonotoneCurve } from './library/rh-camera-curve/camera-curve.mjs';
import { measure } from './library/rh-camera-motion/camera-motion.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const ORIGIN = 'http://localhost';
const FPS = 30;
const FFMPEG = '/opt/homebrew/bin/ffmpeg';
const SKILLS = path.join(process.env.HOME, '.claude', 'skills');
const SHAKE = [path.join(process.env.HOME, '.local', 'opt', 'coacd-1.0.14', 'bin', 'python'), '-I', path.join(SKILLS, 'build-checks', 'scripts', 'shake.py')];
const FRAMES = ['/opt/homebrew/bin/python3', '-I', path.join(SKILLS, 'build-checks', 'scripts', 'frames.py')];
const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.ts': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.json': 'application/json',
    '.png': 'image/png', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2'
};
const r3 = (x) => Math.round(x * 1000) / 1000;
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function parseArgs(argv) {
    const o = { stills: false };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--stills') o.stills = true;
        else if (a === '--out') o.out = argv[++i];
        else if (a === '--boy') o.boy = argv[++i];
        else throw new Error(`unknown argument ${a}`);
    }
    if (!o.out) throw new Error('--out DIR is needed (nothing is written inside the repo)');
    o.out = path.resolve(o.out);
    if (o.out === REPO || o.out.startsWith(REPO + path.sep)) throw new Error(`--out ${o.out} is inside the repo; give a folder outside it`);
    return o;
}

// ---------------------------------------------------------------------------------------------------------
// Sources: each friend the roster names, from models.json; the boy from the game's own file.

function git(args, opts = {}) {
    const r = spawnSync('git', ['--no-optional-locks', '-C', REPO, ...args], { maxBuffer: 1 << 28, ...opts });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${String(r.stderr).trim().slice(0, 300)}`);
    return r.stdout;
}

function lockFile(lockPath, entry, version, filePath) {
    const lock = JSON.parse(fs.readFileSync(path.join(REPO, lockPath), 'utf8'));
    const e = lock.entries?.[entry];
    if (!e) throw new Error(`${lockPath} has no ${entry}`);
    if (e.version !== version) throw new Error(`${lockPath} has ${entry} ${e.version}, not ${version}`);
    const f = e.files.find((x) => x.path === filePath);
    if (!f) throw new Error(`${lockPath} ${entry} lists no ${filePath}`);
    return f;
}

function friendSources(ids, table) {
    const out = {};
    for (const id of ids) {
        const s = table[id];
        if (!s || id === 'about' || id === 'boy') throw new Error(`models.json has no source for ${id}`);
        const files = {};
        if (s.from === 'git') {
            git(['cat-file', '-e', `${s.commit}^{commit}`]);
            for (const [k, name] of Object.entries(s.files)) {
                const buf = git(['show', `${s.commit}:${s.dir}/${name}`]);
                files[name] = { buf, from: `git show ${s.commit.slice(0, 12)}:${s.dir}/${name}`, bytes: buf.length, sha256: sha256(buf), role: k };
            }
        } else if (s.from === 'library') {
            for (const [k, rel] of Object.entries(s.files)) {
                const buf = fs.readFileSync(path.join(REPO, rel));
                const want = lockFile(s.lock, s.entry, s.version, rel);
                const got = sha256(buf);
                if (got !== want.sha256 || buf.length !== want.bytes) throw new Error(`${rel} is not the ${s.entry} ${s.version} copy (${got.slice(0, 12)}, ${buf.length} bytes; the lock says ${want.sha256.slice(0, 12)}, ${want.bytes})`);
                files[path.basename(rel)] = { buf, from: `${rel} (${s.entry} ${s.version}, sha256 matches ${s.lock})`, bytes: buf.length, sha256: got, role: k };
            }
        } else throw new Error(`models.json ${id}: from ${s.from}`);
        const glb = Object.values(files).find((f) => f.role === 'glb');
        const rig = Object.values(files).find((f) => f.role === 'rig');
        // the page asks for /models/<id>/<id>.glb and /models/<id>/rig-map.json
        out[id] = { [`${id}.glb`]: glb, 'rig-map.json': rig };
    }
    return out;
}

function boySource(o, table) {
    const s = table.boy;
    const file = o.boy ? path.resolve(o.boy) : path.join(REPO, s.path);
    const buf = fs.readFileSync(file);
    const got = sha256(buf);
    const want = lockFile(s.lock, s.entry, s.version, s.lock_path);
    const same = got === want.sha256 && buf.length === want.bytes;
    if (!o.boy && !same) throw new Error(`${s.path} is not the ${s.entry} ${s.version} file the lock names (${got.slice(0, 12)})`);
    return { file, buf, bytes: buf.length, sha256: got, matches: same ? `${s.entry} ${s.version} (${s.lock})` : 'no lock entry (given with --boy)' };
}

// ---------------------------------------------------------------------------------------------------------
// The page, through routes.

function engineDir() {
    const dir = path.join(REPO, 'node_modules', 'playcanvas', 'build');
    if (!fs.existsSync(path.join(dir, 'playcanvas.mjs'))) throw new Error(`no ${dir}/playcanvas.mjs: run npm ci at the repo root`);
    const v = JSON.parse(fs.readFileSync(path.join(REPO, 'node_modules', 'playcanvas', 'package.json'), 'utf8')).version;
    if (!v.startsWith('2.24.')) throw new Error(`PlayCanvas ${v} is installed; this proof is for 2.24.x`);
    return { dir, version: v };
}

function safe(root, rel) {
    const f = path.normalize(path.join(root, decodeURIComponent(rel)));
    return f.startsWith(root + path.sep) ? f : null;
}

const stripped = new Map();
function body(f) {
    if (path.extname(f) !== '.ts') return fs.readFileSync(f);
    if (!stripped.has(f)) {
        const keep = process.emitWarning;
        process.emitWarning = (w, ...a) => { if (!String(w).includes('stripTypeScriptTypes')) keep.call(process, w, ...a); };
        try { stripped.set(f, stripTypeScriptTypes(fs.readFileSync(f, 'utf8'), { mode: 'strip' })); } finally { process.emitWarning = keep; }
    }
    return stripped.get(f);
}

async function openPage(src, { width, height }) {
    const engine = engineDir();
    const routes = [
        ['/page/', path.join(HERE, 'page')],
        ['/engine/', engine.dir],
        ['/meshopt/', path.join(REPO, 'node_modules', 'meshoptimizer')],
        ['/vendor/basis/', path.join(REPO, 'public', 'vendor', 'basis')],
        ['/clock/', path.join(REPO, 'library', 'rh-game-clock')],
        ['/library/aw-env-sky/', path.join(REPO, 'library', 'aw-env-sky')],
        ['/src/', path.join(REPO, 'src')]
    ];
    const fixed = {
        '/content/game/crew-roster.json': path.join(REPO, 'content', 'game', 'crew-roster.json')
    };
    const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--enable-unsafe-webgpu'] });
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const outside = [], missing = [], served = new Map();
    const headers = { 'cache-control': 'no-store', 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' };
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) { outside.push(url.href); return route.abort(); }
        const p = url.pathname;
        let buf = null, ext = path.extname(p);
        const m = /^\/models\/([a-z0-9-]+)\/([^/]+)$/.exec(p);
        if (m && src.friends[m[1]]?.[m[2]]) buf = src.friends[m[1]][m[2]].buf;
        else if (p === '/boy/child.glb') buf = src.boy.buf;
        else {
            let f = fixed[p] ?? null;
            if (!f) for (const [prefix, root] of routes) if (p.startsWith(prefix)) { f = safe(root, p.slice(prefix.length)); break; }
            if (f && fs.existsSync(f) && fs.statSync(f).isFile()) { buf = body(f); ext = path.extname(f); }
        }
        if (buf === null) { missing.push(p); return route.fulfill({ status: 404, body: 'not found' }); }
        served.set(p, buf.length);
        return route.fulfill({ status: 200, contentType: MIME[ext] || 'application/octet-stream', body: buf, headers });
    });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 400)); });
    page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 400)));
    await page.goto(`${ORIGIN}/page/index.html`);
    await page.waitForFunction(() => window.__bp && (window.__bp.ready || window.__bp.failed), null, { timeout: 240000 });
    const state = await page.evaluate(() => ({ ready: window.__bp.ready, failed: !!window.__bp.failed, errors: window.__bp.errors, device: window.__bp.device }));
    return { browser, context, page, engine, outside, missing, served, consoleErrors, state };
}

const run = (page, part, args = {}) => page.evaluate(async ([p, a]) => window.__bp.run(p, a), [part, args]);

// ---------------------------------------------------------------------------------------------------------
// The camera: orbit numbers (yaw, pitch, log distance, target) each on a monotone curve through the keys.

function orbit(keys, fov) {
    const ts = keys.map((k) => k.at);
    const c = (f) => new MonotoneCurve(ts, keys.map(f));
    const yaw = c((k) => k.yaw), pitch = c((k) => k.pitch), dist = c((k) => Math.log(k.distance));
    const tx = c((k) => k.target[0]), ty = c((k) => k.target[1]), tz = c((k) => k.target[2]);
    return (t) => ({ target: [tx.at(t), ty.at(t), tz.at(t)], yaw: yaw.at(t), pitch: pitch.at(t), distance: Math.exp(dist.at(t)), fov });
}

// ---------------------------------------------------------------------------------------------------------
// Film, checks, picture.

class Film {
    constructor(page, file) {
        this.page = page; this.file = file;
        this.ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-',
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', file],
        { stdio: ['pipe', 'ignore', 'pipe'] });
        this.err = '';
        this.ff.stderr.on('data', (d) => { this.err += d; });
        this.closed = new Promise((res) => this.ff.on('close', (code) => res(code)));
        this.poses = []; this.n = 0;
    }
    async frame(camera) {
        const r = await run(this.page, 'step', { camera });
        this.poses.push(r.pose);
        const buf = await this.page.screenshot({ type: 'jpeg', quality: 93 });
        if (!this.ff.stdin.write(buf)) await new Promise((res) => this.ff.stdin.once('drain', res));
        this.n++;
        return r;
    }
    async finish() {
        this.ff.stdin.end();
        const code = await this.closed;
        if (code !== 0) throw new Error(`ffmpeg: exit ${code}: ${this.err.trim().slice(-400)}`);
    }
}

function shake(file) {
    const sh = spawnSync(SHAKE[0], [...SHAKE.slice(1), file, '--json'], { encoding: 'utf8', timeout: 600000 });
    let result;
    try {
        const j = JSON.parse(sh.stdout);
        result = Array.isArray(j) ? j[0] : (j.films ? j.films[0] : j);
    } catch { result = { error: (sh.stdout + sh.stderr).trim().slice(-600) }; }
    return { exit: sh.status, pass: sh.status === 0, result };
}

function probe(file) {
    const r = spawnSync('/opt/homebrew/bin/ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=width,height,avg_frame_rate,nb_read_frames,codec_name,pix_fmt', '-of', 'json', file], { encoding: 'utf8' });
    return JSON.parse(r.stdout || '{}').streams?.[0] ?? null;
}

function pngSize(file) {
    const b = fs.readFileSync(file);
    if (b.readUInt32BE(12) !== 0x49484452) throw new Error(`${file} is not a PNG`);
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function loadavg() {
    return (spawnSync('sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' }).stdout || '').trim();
}

async function main() {
    const o = parseArgs(process.argv.slice(2));
    fs.mkdirSync(o.out, { recursive: true });
    const staging = JSON.parse(fs.readFileSync(path.join(HERE, 'staging.json'), 'utf8'));
    const table = JSON.parse(fs.readFileSync(path.join(HERE, 'models.json'), 'utf8'));
    const rosterFile = path.join(REPO, 'content', 'game', 'crew-roster.json');
    const roster = JSON.parse(fs.readFileSync(rosterFile, 'utf8'));
    const period = roster.periods?.[staging.period];
    if (!period) throw new Error(`the roster has no period ${staging.period}`);
    // which files to serve: the ids the roster names for this period (the page asks the rule who goes where)
    const ids = [period.road, ...Object.values(period.jobs ?? {})].filter(Boolean);
    const src = { friends: friendSources(ids, table), boy: boySource(o, table) };
    const report = {
        made: new Date().toISOString(), commit: String(git(['rev-parse', 'HEAD'])).trim(), dirty: String(git(['status', '--porcelain'])).trim() !== '',
        loadBefore: loadavg(), stills: o.stills,
        roster: { file: 'content/game/crew-roster.json', sha256: sha256(fs.readFileSync(rosterFile)), stand_in: roster.stand_in },
        sources: Object.fromEntries(Object.entries(src.friends).map(([id, fs_]) => [id, Object.fromEntries(Object.entries(fs_).map(([n, f]) => [n, { from: f.from, bytes: f.bytes, sha256: f.sha256 }]))])),
        boy: { file: path.relative(REPO, src.boy.file).startsWith('..') ? src.boy.file : path.relative(REPO, src.boy.file), bytes: src.boy.bytes, sha256: src.boy.sha256, matches: src.boy.matches },
        failures: []
    };
    const fail = (why) => { report.failures.push(why); };

    const size = { width: 1920, height: 1080 };
    const s = await openPage(src, size);
    report.engine = s.engine.version;
    report.device = s.state.device;
    try {
        if (!s.state.ready) throw new Error(`the page did not start: ${JSON.stringify(s.state.errors).slice(0, 600)}`);
        if (!s.state.device?.isWebGPU) fail(`the device is ${s.state.device?.type}, not WebGPU`);
        report.setup = await run(s.page, 'setup', { ...staging, caption: true });
        const want = [['beside', true], ['inside', true], ['at-the-job', true], ['one-already-beside', false], ['at-most-one-on-the-road', false], ['friends-yield', false]];
        const { asked } = report.setup;
        if (!Array.isArray(asked) || asked.length !== want.length) {
            fail(`expected ${want.length} rule answers, got ${asked?.length ?? 'no list'}`);
        } else {
            want.forEach(([reason, ok], k) => {
                const answer = asked[k]?.answer;
                if (answer?.reason !== reason || answer.ok !== ok) fail(`rule answer ${k + 1}: expected ${reason} (${ok}), got ${JSON.stringify(answer)}`);
            });
        }
        if (report.setup.standIn !== true) fail('the roster read through the rule does not say stand_in: true');
        report.looks = await run(s.page, 'script', staging.looks);

        const cam = orbit(staging.film.keys, staging.film.fov);
        const N = Math.round(staging.film.seconds * FPS);
        const margins = { left: Infinity, right: Infinity, top: Infinity, aboveCaption: Infinity };
        function checkFrame({ postMarginsPx }) {
            for (const edge of Object.keys(margins)) margins[edge] = Math.min(margins[edge], postMarginsPx[edge]);
        }
        const base = o.stills ? path.join(o.out, 'stills') : o.out;
        fs.mkdirSync(base, { recursive: true });
        if (o.stills) {
            const at = new Set(staging.film.keys.map((k) => Math.min(N - 1, Math.round(k.at * FPS))));
            report.stills = [];
            for (let k = 0; k < N; k++) {
                checkFrame(await run(s.page, 'step', { camera: cam(k / FPS) }));
                if (at.has(k)) {
                    const file = path.join(base, `still-${String(k).padStart(3, '0')}-${(k / FPS).toFixed(2)}s.png`);
                    fs.writeFileSync(file, await s.page.screenshot({ type: 'png' }));
                    report.stills.push(file);
                }
            }
        } else {
            const file = path.join(o.out, 'one-beside.mp4');
            const film = new Film(s.page, file);
            for (let k = 0; k < N; k++) checkFrame(await film.frame(cam(k / FPS)));
            await film.finish();
            report.film = { file, frames: film.n, seconds: r3(film.n / FPS), probe: probe(file) };
            fs.writeFileSync(path.join(o.out, 'one-beside-camera.json'), JSON.stringify(film.poses));
            const m = measure(film.poses);
            const w = (k, d = 3) => (m.worst[k]?.value === null || m.worst[k]?.value === undefined ? null : Math.round(m.worst[k].value * 10 ** d) / 10 ** d);
            report.camera = {
                mostTurnDegPerFrame: w('turn'), mostTurnChangeDeg: w('turnChange', 4), mostJoltM: w('jolt', 6), mostStepM: w('step', 5), mostFovChange: w('fovChange'),
                cuts: m.cuts.length, by: 'library rh-camera-motion 1.0.0 measure() on the per-frame camera log'
            };
            report.stateAfterFilm = await run(s.page, 'state');

            // the picture: the last camera pose, larger, when both friends' eyes are open
            await s.page.setViewportSize({ width: staging.picture.width, height: staging.picture.height });
            report.pictureCanvas = await run(s.page, 'resize');
            const last = cam(staging.film.seconds);
            let st = null;
            for (let k = 0; k < 120; k++) {
                await run(s.page, 'step', { camera: last });
                st = await run(s.page, 'state');
                if (k >= 3 && st.blink.road === 0 && st.blink.job === 0) break;
            }
            const picture = path.join(o.out, 'one-beside-picture.png');
            fs.writeFileSync(picture, await s.page.screenshot({ type: 'png' }));
            report.picture = { file: picture, ...pngSize(picture), T: st.T, blink: st.blink, camera: st.camera, looks: st.given };
            if (report.picture.width < 1920) fail(`the picture is ${report.picture.width} wide, under 1920`);
            if (st.blink.road !== 0 || st.blink.job !== 0) fail('no frame with both pairs of eyes open was found for the picture');
        }

        report.minPostMarginsPx = margins;
        for (const [edge, px] of Object.entries(margins)) {
            if (!Number.isFinite(px) || px <= 0) fail(`stand-in post outside the clear frame at ${edge} (${r3(px)} px)`);
        }

        // the page's own error log, and what the browser said
        const tail = await s.page.evaluate(() => ({ errors: window.__bp.errors, warnings: window.__bp.warnings }));
        report.errors = tail.errors;
        report.warnings = tail.warnings;
        report.consoleErrors = s.consoleErrors;
        report.outside = s.outside;
        report.missing = s.missing;
        report.served = Object.fromEntries([...s.served.entries()].sort());
        if (tail.errors.length) fail(`${tail.errors.length} page errors`);
        if (s.consoleErrors.length) fail(`${s.consoleErrors.length} console errors`);
        if (s.outside.length) fail(`${s.outside.length} requests to another address`);
        if (s.missing.length) fail(`${s.missing.length} requests for files that are not there: ${s.missing.join(', ')}`);
    } finally {
        await s.browser.close();
    }

    if (!o.stills) {
        const made = report.film.file;
        if (report.film.frames !== Math.round(staging.film.seconds * FPS)) fail(`the film has ${report.film.frames} frames`);
        report.shake = shake(made);
        if (!report.shake.pass) fail(`shake.py on the film as made: exit ${report.shake.exit}`);
        const delivered = path.join(o.out, 'one-beside-1280.mp4');
        const ff = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', made, '-vf', 'scale=1280:720:flags=lanczos', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', delivered], { encoding: 'utf8' });
        if (ff.status !== 0) fail(`ffmpeg delivered copy: exit ${ff.status} ${String(ff.stderr).trim().slice(-300)}`);
        report.delivered = { file: delivered, probe: probe(delivered), shake: shake(delivered) };
        if (!report.delivered.shake.pass) fail(`shake.py on the 1280x720 copy: exit ${report.delivered.shake.exit}`);
        const strip = path.join(o.out, 'one-beside-strip.jpg');
        const dur = report.film.frames / FPS;
        const st = spawnSync(FRAMES[0], [...FRAMES.slice(1), 'strip', made, '0', String(dur), String(16 / dur), strip, '--grid', '4x4', '--cell', '480:270'], { encoding: 'utf8', timeout: 300000 });
        report.strip = fs.existsSync(strip) ? strip : null;
        report.stripSays = (st.stdout || st.stderr || '').trim().split('\n').slice(-3);
        if (!report.strip) fail('no frame strip');
    }
    report.loadAfter = loadavg();
    report.pass = report.failures.length === 0;
    const out = path.join(o.out, o.stills ? 'stills.json' : 'film.json');
    fs.writeFileSync(out, JSON.stringify(report, null, 1));
    console.log(JSON.stringify({ pass: report.pass, failures: report.failures, film: report.film?.file ?? null, picture: report.picture?.file ?? null, stills: report.stills ?? null, shake: report.shake?.result ?? null, delivered: report.delivered?.shake?.result ?? null, camera: report.camera ?? null, report: out }, null, 1));
    process.exit(report.pass ? 0 : 1);
}

main().catch((e) => {
    console.error(`film.mjs: ${e.stack || e}`);
    process.exit(2);
});
