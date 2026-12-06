#!/usr/bin/env node
// Films and measures Rafi's stand-in in PlayCanvas on WebGPU, frame by frame on a clock the runner owns.
//
//   node engine-tests/standins/rafi/run.mjs --rafi RAFI.glb --stick STICK.glb [--board BOARD.glb] \
//        --plan PLAN.json --out DIR --name NAME [--camera station|board|close|body|feet|head|JSON] \
//        [--station "x,y,z,yawDeg"] [--board-pose "x,y,z,yawDeg"] [--motion RAFI.motion.json] [--fps 30]
//        [--size 1920x1080] [--stills]
//
//   --station      Rafi's origin and yaw in the BOARD's frame (metres, degrees about +Y; his file faces +X).
//                  Left out: where today's game file's chalk clips expect the board (props.json, tally-area's
//                  rafi_chalk_anchor): 0.10759,0,0.37177,90.
//   --board-pose   the board in the world. Left out: the roost layout's 3.6,0,0.2,-15 (art/3d/m1/assembly.json).
//   --plan         a JSON list of steps, played one after another:
//                    { "clip": "chalk_mark" }                         the whole clip
//                    { "clip": "idle", "from": 0, "to": 1.5 }         part of one
//                    { "clip": "chalk_hold", "from": 0, "to": 0.4, "stick": true }   stick: is it in his hand in a
//                                                                     clip whose extras don't say (idle: false)
//                    { "clip": "walk", "loops": 2, "travel": true, "follow": true }   a looping clip played twice,
//                                                                     Rafi moved at the clip's recorded travel speed
//                                                                     (--motion, travel_speed_mps), the camera
//                                                                     keeping its place beside him
//                    { "camera": "close" }                            cut to another view (a preset or an object)
//   --stills       no film: one picture per step, at its "at" second (or its middle), named NAME-NN-CLIP.png
//   --foot-lock    no film: for every travelling step, measure in the engine how far each planted boot's ball
//                  joint (L_ToeBase, R_ToeBase) moves over the floor while the motion record says the ball is
//                  locked (--motion: each foot's contacts, from foot_flat to toe_pivot, or the whole contact),
//                  with Rafi moved at the clip's recorded speed. Writes DIR/NAME.footlock.json; fails over 3 mm,
//                  the kit's own limit for a locked point.
//
// It writes DIR/NAME.mp4 (or the stills), DIR/NAME.json (what it measured on every frame: is the stick held,
// how far the chalk's tip is off the slate during a stroke, how far the stick leans from square, the stick's
// size in the engine) and fails if the page did not draw with WebGPU, asked any other site for anything, or
// logged an error. The page is bundled from page/main.ts with esbuild; nothing is installed or served on a port.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const require = createRequire(path.join(ROOT, 'package.json'));
const ORIGIN = 'http://localhost';

const CAMERAS = {
    station: { frame: 'world', eye: [1.2, 2.3, 8.5], target: [1.3, 0.85, 0.1], fovDeg: 35 },
    board: { frame: 'board', eye: [0.2, 0.9, 3.6], target: [0.2, 0.62, 0.08], fovDeg: 30 },
    close: { frame: 'board', eye: [-0.3, 1.0, 1.25], target: [0.14, 0.78, 0.08], fovDeg: 28 },
    body: { frame: 'rafi', eye: [2.7, 0.95, 1.5], target: [0, 0.58, -0.1], fovDeg: 30 },
    front: { frame: 'rafi', eye: [3.4, 0.8, -0.13], target: [0, 0.58, -0.13], fovDeg: 28 },
    feet: { frame: 'rafi', eye: [0.25, 0.3, 1.7], target: [0.03, 0.1, -0.1], fovDeg: 20 },
    head: { frame: 'rafi', eye: [1.35, 1.08, 0.75], target: [0, 0.98, -0.1], fovDeg: 28 }
};

function args() {
    const a = process.argv.slice(2), o = { fps: 30, size: '1920x1080', camera: 'station', stills: false, footLock: false };
    for (let i = 0; i < a.length; i++) {
        const k = a[i];
        if (k === '--stills') o.stills = true;
        else if (k === '--foot-lock') o.footLock = true;
        else if (k.startsWith('--')) o[k.slice(2).replace(/-([a-z])/g, (_m, c) => c.toUpperCase())] = a[++i];
        else throw new Error(`what is ${k}?`);
    }
    for (const need of ['rafi', 'stick', 'plan', 'out', 'name']) if (!o[need]) throw new Error(`--${need} is needed`);
    return o;
}

const pose = (text, fallback) => {
    const v = (text ?? fallback).split(',').map(Number);
    if (v.length !== 4 || v.some((x) => !Number.isFinite(x))) throw new Error(`a pose is "x,y,z,yawDeg": ${text}`);
    return { at: v.slice(0, 3), yawDeg: v[3] };
};
const cameraOf = (c) => (typeof c === 'string' ? (CAMERAS[c] ?? JSON.parse(c)) : c);

const o = args();
const [W, H] = o.size.split('x').map(Number);
const fps = Number(o.fps);
const plan = JSON.parse(fs.readFileSync(o.plan, 'utf8'));
const motion = o.motion ? JSON.parse(fs.readFileSync(o.motion, 'utf8')) : null;
const outDir = path.resolve(o.out);
const work = path.join(outDir, `${o.name}-frames`);
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });

// The page, bundled; the engine stays the game's own package, loaded through an import map.
const esbuild = require('esbuild');
const bundle = path.join(work, 'page.js');
await esbuild.build({ entryPoints: [path.join(HERE, 'page/main.ts')], bundle: true, format: 'esm', target: 'es2022', external: ['playcanvas'], outfile: bundle, logLevel: 'warning' });
const engineBuild = path.join(ROOT, 'node_modules', 'playcanvas', 'build');
if (!fs.existsSync(path.join(engineBuild, 'playcanvas.mjs'))) throw new Error('no node_modules/playcanvas/build/playcanvas.mjs: install the engine first (npm install --no-save playcanvas@2.24.0)');
const opts = {
    board: pose(o.boardPose, '3.6,0,0.2,-15'),
    station: pose(o.station, '0.10759,0,0.37177,90'),
    slateZ: 0.0808,
    withBoard: Boolean(o.board)
};
const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{display:block;width:100%;height:100%}</style>
<script type="importmap">{"imports":{"playcanvas":"/engine/playcanvas.mjs"}}</script></head><body><canvas id="c"></canvas>
<script>window.__opts = ${JSON.stringify(opts)};</script><script type="module" src="/page.js"></script></body></html>`;
const files = {
    '/page.js': [bundle, 'text/javascript'],
    '/rafi.glb': [path.resolve(o.rafi), 'model/gltf-binary'],
    '/chalk-stick.glb': [path.resolve(o.stick), 'model/gltf-binary'],
    ...(o.board ? { '/chalk-board.glb': [path.resolve(o.board), 'model/gltf-binary'] } : {})
};

const { chromium } = require('playwright');
// channel 'chromium': the default headless shell has no WebGPU adapter (playcanvas-web, pitfall 2)
const browser = await chromium.launch({ headless: true, channel: 'chromium' });
const problems = [], outside = [];
let exit = 0;
try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) { outside.push(url.href); return route.abort(); }
        if (url.pathname === '/' || url.pathname === '/index.html') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML });
        if (files[url.pathname]) return route.fulfill({ contentType: files[url.pathname][1], body: fs.readFileSync(files[url.pathname][0]) });
        if (url.pathname.startsWith('/engine/')) {
            const file = path.join(engineBuild, url.pathname.slice('/engine/'.length));
            if (file.startsWith(engineBuild + path.sep) && fs.existsSync(file)) return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync(file) });
        }
        return route.fulfill({ status: 404, body: 'not found' });
    });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction(() => window.__rafi && (window.__rafi.ready || window.__rafi.failed), null, { timeout: 180000 });
    const info = await page.evaluate(() => ({ failed: window.__rafi.failed, webgpu: window.__rafi.webgpu, deviceType: window.__rafi.deviceType, engine: window.__rafi.engine, clips: window.__rafi.clips, chalkClips: window.__rafi.chalkClips, errors: window.__rafi.errors }));
    if (info.failed) throw new Error(`the page failed: ${info.failed}`);
    if (!info.webgpu) throw new Error(`the page drew with ${info.deviceType}, not WebGPU`);

    await page.evaluate((c) => window.__rafi.setCamera(c), cameraOf(o.camera));
    if (o.footLock) {
        if (!motion) throw new Error('--foot-lock needs --motion');
        const LOCK_MM = 3.0, results = [];
        for (const s of plan.filter((x) => x.clip && x.travel)) {
            const rec = motion.actions?.[s.clip];
            if (!rec?.feet) throw new Error(`the motion record has no feet for ${s.clip}`);
            const [e0, e1] = rec.export_frames, period = (e1 - e0), speed = rec.travel_speed_mps;
            for (const side of ['L', 'R']) {
                for (const c of rec.feet[side].contacts) {
                    // The ball of the foot is locked from the moment the boot lies flat until the toes themselves start
                    // to pivot (then the toe tip is the locked point, and the ball joint is meant to rise and move);
                    // a contact with no such events is taken whole. Frames run on across the loop's seam.
                    const ev = c.events_frame ?? {};
                    const from = ev.foot_flat ?? ev.heel_strike ?? c.start_frame;
                    let to = ev.toe_pivot ?? ev.heel_off ?? ev.toe_off ?? c.end_frame;
                    while (to < from) to += period;
                    const pts = [];
                    for (let f = Math.ceil(from); f <= Math.floor(to); f++) {
                        const played = (f - e0) / rec.fps;                       // seconds since the clip's start, unwrapped
                        const t = (((f - e0) % period) + period) % period / rec.fps;
                        await page.evaluate(([cl, tt, tr]) => window.__rafi.step(cl, tt, 'lock', tr, false), [s.clip, t, speed * played]);
                        const [p] = await page.evaluate((n) => window.__rafi.where(n), [`${side}_ToeBase`]);
                        pts.push({ frame: f, x: p[0], y: p[1], z: p[2] });
                    }
                    const mx = pts.reduce((a2, p) => a2 + p.x, 0) / pts.length, mz = pts.reduce((a2, p) => a2 + p.z, 0) / pts.length;
                    const drift = Math.max(...pts.map((p) => Math.hypot(p.x - mx, p.z - mz))) * 1000;
                    const lift = (Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))) * 1000;
                    results.push({ clip: s.clip, foot: side, frames: [Math.ceil(from), Math.floor(to)], samples: pts.length, speedMps: speed, driftMm: +drift.toFixed(2), ballHeightRangeMm: +lift.toFixed(2) });
                }
            }
        }
        const worst = Math.max(...results.map((r) => r.driftMm));
        fs.writeFileSync(path.join(outDir, `${o.name}.footlock.json`), JSON.stringify({ engine: info.engine, device: info.deviceType, rafi: path.resolve(o.rafi), limitMm: LOCK_MM, worstMm: worst, results, outsideRequests: outside, problems }, null, 1));
        for (const r of results) console.log(`  ${r.driftMm <= LOCK_MM ? 'ok  ' : 'FAIL'} ${r.clip} ${r.foot} frames ${r.frames[0]}-${r.frames[1]} (${r.samples} samples at ${r.speedMps} m/s): the planted ball joint moves ${r.driftMm} mm over the floor`);
        console.log(`foot lock in ${info.engine} on ${info.deviceType}: worst ${worst} mm (limit ${LOCK_MM} mm): ${worst <= LOCK_MM ? 'PASS' : 'FAIL'}`);
        fs.rmSync(work, { recursive: true, force: true });
        await browser.close();
        process.exit(worst <= LOCK_MM && !outside.length && !problems.length ? 0 : 1);
    }
    const rows = [];
    let n = 0, stepNo = 0;
    const shoot = async (file) => {
        await page.evaluate(() => window.__rafi.frame());
        await page.evaluate(() => window.__rafi.frame());
        await page.screenshot({ path: file, type: 'png' });
    };
    for (const s of plan) {
        if (s.camera) { await page.evaluate((c) => window.__rafi.setCamera(c), cameraOf(s.camera)); continue; }
        if (s.clearMarks) { await page.evaluate(() => window.__rafi.clearMarks()); continue; }
        const length = info.clips[s.clip];
        if (length === undefined) throw new Error(`the file has no clip named ${s.clip}; it has ${Object.keys(info.clips).join(', ')}`);
        if (s.stick !== undefined) await page.evaluate((h) => window.__rafi.holdStick(h), s.stick);
        stepNo++;
        const from = s.from ?? 0, to = s.to ?? length;
        if (o.stills) {
            const at = s.at ?? (from + to) / 2;
            rows.push(await page.evaluate(([c, t, k]) => window.__rafi.step(c, t, k), [s.clip, at, `s${stepNo}`]));
            await shoot(path.join(outDir, `${o.name}-${String(stepNo).padStart(2, '0')}-${s.clip}.png`));
            continue;
        }
        const loops = s.loops ?? 1;
        let speed = 0;
        if (s.travel) {
            speed = motion?.actions?.[s.clip]?.travel_speed_mps;
            if (typeof speed !== 'number') throw new Error(`"travel" needs --motion with a travel_speed_mps for ${s.clip}`);
        }
        const count = Math.max(1, Math.round((to - from) * loops * fps));
        for (let i = 0; i < count; i++) {
            const played = i / fps;
            const t = from + (loops > 1 ? played % (to - from) : played);
            const row = await page.evaluate(([c, tt, k, tr, fo]) => window.__rafi.step(c, tt, k, tr, fo), [s.clip, t, `s${stepNo}`, speed * played, Boolean(s.follow)]);
            rows.push({ frame: n, filmS: n / fps, ...row });
            await shoot(path.join(work, `${String(n).padStart(5, '0')}.png`));
            n++;
        }
    }
    const stickSize = await page.evaluate(() => window.__rafi.stickSize());
    const socketScale = await page.evaluate(() => window.__rafi.rafiScale());
    const strokes = rows.filter((r) => r.stroke !== undefined);
    const stickLongest = Math.max(...stickSize);
    const summary = {
        name: o.name, engine: info.engine, device: info.deviceType, webgpu: info.webgpu, fps, size: [W, H], frames: n,
        rafi: path.resolve(o.rafi), board: o.board ? path.resolve(o.board) : null, station: opts.station, boardPose: opts.board,
        clips: info.clips, chalkClips: info.chalkClips,
        stick: { boxInEngineM: stickSize, longestM: stickLongest, socketWorldScale: socketScale, keepsItsSize: stickLongest <= 0.0605 + 1e-4 },
        strokes: strokes.length ? {
            frames: strokes.length,
            tipOffSlateMm: [Math.min(...strokes.map((r) => r.tipOffSlateMm)), Math.max(...strokes.map((r) => r.tipOffSlateMm))],
            offSquareDegMax: Math.max(...strokes.map((r) => r.offSquareDeg))
        } : null,
        outsideRequests: outside, problems: [...problems, ...info.errors]
    };
    fs.writeFileSync(path.join(outDir, `${o.name}.json`), JSON.stringify({ summary, rows }, null, 1));
    if (!o.stills) {
        const film = path.join(outDir, `${o.name}.mp4`);
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(work, '%05d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-movflags', '+faststart', film]);
        fs.rmSync(work, { recursive: true, force: true });
        console.log(`film: ${film} (${n} frames at ${fps} a second)`);
    } else {
        fs.rmSync(work, { recursive: true, force: true });
    }
    console.log(JSON.stringify({ ...summary, clips: undefined, chalkClips: undefined }, null, 1));
    if (!summary.stick.keepsItsSize) { console.error('FAIL: the stick is not its own size in the engine'); exit = 1; }
    if (outside.length) { console.error(`FAIL: the page asked another site for ${outside.length} thing(s)`); exit = 1; }
    if (summary.problems.length) { console.error(`FAIL: ${summary.problems.length} error(s) on the page`); exit = 1; }
} catch (e) {
    console.error(`could not run: ${e.message}`);
    exit = 2;
} finally {
    await browser.close();
}
process.exit(exit);
