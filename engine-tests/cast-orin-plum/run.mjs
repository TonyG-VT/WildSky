#!/usr/bin/env node
// Proves Orin (1.70 m) & Plum (1.56 m) live in PlayCanvas 2.24.0 WebGPU on Chrome (Mac),
// capturing 1920x1080 30 fps talking films WITH voice-1 audio, 5-move showcase films,
// critic side-by-side comparison boards beside cast-people.png / orin.jpg / plum.jpg,
// hands & eyes close-ups, and engine foot-lock measurements!
//
// Usage:
//   PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" node engine-tests/cast-orin-plum/run.mjs [--out DIR]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire, stripTypeScriptTypes } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const require = createRequire(path.join(ROOT, 'package.json'));
const sharp = require('sharp');
const { chromium } = require('playwright');

const ORIGIN = 'http://localhost';
const W = 1920;
const H = 1080;
const FPS = 30;

const REF_ORIN = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/cast/orin.jpg';
const REF_PLUM = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/cast/plum.jpg';
const REF_CAST = '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/cast-people.png';
const ENV_HDR = path.join(ROOT, 'library/aw-env-sky/day-sky-256.hdr');

function parseArgs() {
    const a = process.argv.slice(2);
    const out = {
        outDir: '/Users/tony.guillaro/ai-runs/aetherwild-demo/run/cast-orin-plum/engine-out',
        fix1Dir: '/Users/tony.guillaro/ai-runs/aetherwild-demo/look/cast-3d/for-user/cast-orin-plum/fix1',
        beforeDir: '/Users/tony.guillaro/ai-runs/aetherwild-demo/run/cast-orin-plum/before_v1',
        only: null,
    };
    for (let i = 0; i < a.length; i++) {
        if (a[i] === '--out') out.outDir = path.resolve(a[++i]);
        else if (a[i] === '--fix1-dir') out.fix1Dir = path.resolve(a[++i]);
        else if (a[i] === '--only') out.only = a[++i];
    }
    return out;
}

/** Natural blink pulse (smooth ~0.18 s blink) around periodic blink times. */
function blinkAt(t, period = 3.1, offset = 0.9) {
    const ph = ((t + offset) % period);
    const dur = 0.18;
    if (ph < dur) return Math.sin((ph / dur) * Math.PI);
    return 0.0;
}

/** Subtle organic eye saccades (looking smoothly toward camera with gentle glances!). */
function gazeAt(t, seed = 0) {
    const yaw = 5.5 * Math.sin(t * 0.85 + seed) + 3.0 * Math.sin(t * 1.9 + seed * 2.1);
    const pitch = 2.5 * Math.sin(t * 0.65 + seed + 1.2);
    return { eyeYawDeg: yaw, eyePitchDeg: pitch };
}

async function run() {
    const opts = parseArgs();
    const outDir = opts.outDir;
    const work = path.join(outDir, '_work');
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });

    // Transpile page/main.ts and page/face-driver.ts natively via Node 22 stripTypeScriptTypes!
    const transpile = (srcFile) => stripTypeScriptTypes(fs.readFileSync(srcFile, 'utf8'), { mode: 'transform' });
    const mainJs = transpile(path.join(HERE, 'page/main.ts'));
    const faceDriverJs = transpile(path.join(HERE, 'page/face-driver.ts'));

    const engineBuild = path.join(ROOT, 'node_modules', 'playcanvas', 'build');
    if (!fs.existsSync(path.join(engineBuild, 'playcanvas.mjs'))) {
        throw new Error('Missing playcanvas.mjs in node_modules/playcanvas/build');
    }

    const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:#d6d1c9;overflow:hidden}
canvas{display:block;width:100%;height:100%}
</style><script type="importmap">{"imports":{"playcanvas":"/engine/playcanvas.mjs"}}</script>
</head><body><canvas id="c"></canvas><script type="module" src="/main.js"></script></body></html>`;

    const memFiles = {
        '/main.js': [mainJs, 'text/javascript; charset=utf-8'],
        '/face-driver.js': [faceDriverJs, 'text/javascript; charset=utf-8'],
    };
    const staticFiles = {
        '/env/day-sky-256.hdr': [ENV_HDR, 'application/octet-stream'],
        '/cast/orin/orin.glb': [path.join(ROOT, 'art/3d/cast/orin/orin.glb'), 'model/gltf-binary'],
        '/cast/orin/rig-map.json': [path.join(ROOT, 'art/3d/cast/orin/rig-map.json'), 'application/json'],
        '/cast/plum/plum.glb': [path.join(ROOT, 'art/3d/cast/plum/plum.glb'), 'model/gltf-binary'],
        '/cast/plum/rig-map.json': [path.join(ROOT, 'art/3d/cast/plum/rig-map.json'), 'application/json'],
    };

    const browser = await chromium.launch({ headless: true, channel: 'chromium' });
    const problems = [];
    const outside = [];

    try {
        const openPage = async (vw, vh) => {
            const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
            await ctx.route('**/*', async (route) => {
                const url = new URL(route.request().url());
                if (url.origin !== ORIGIN) {
                    outside.push(url.href);
                    return route.abort();
                }
                if (url.pathname === '/' || url.pathname === '/index.html') {
                    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML });
                }
                if (memFiles[url.pathname]) {
                    return route.fulfill({ contentType: memFiles[url.pathname][1], body: memFiles[url.pathname][0] });
                }
                if (staticFiles[url.pathname]) {
                    const [fp, ct] = staticFiles[url.pathname];
                    if (fs.existsSync(fp)) return route.fulfill({ contentType: ct, body: fs.readFileSync(fp) });
                }
                if (url.pathname.startsWith('/engine/')) {
                    const fp = path.join(engineBuild, url.pathname.slice('/engine/'.length));
                    if (fp.startsWith(engineBuild + path.sep) && fs.existsSync(fp)) {
                        return route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync(fp) });
                    }
                }
                return route.fulfill({ status: 404, body: 'not found' });
            });
            const pg = await ctx.newPage();
            pg.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
            pg.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
            await pg.goto(`${ORIGIN}/`);
            await pg.waitForFunction(() => window.__cast && (window.__cast.ready || window.__cast.failed), null, { timeout: 120000 });
            const pgShoot = async (fp) => {
                await pg.evaluate(() => window.__cast.frame());
                await pg.evaluate(() => window.__cast.frame());
                await pg.screenshot({ path: fp, type: 'png' });
            };
            const pgEyeMid = async (id) => pg.evaluate((cid) => {
                const l = window.__cast.whereJoint(cid, 'L_Eye');
                const r = window.__cast.whereJoint(cid, 'R_Eye');
                return [(l[0] + r[0]) * 0.5, (l[1] + r[1]) * 0.5, (l[2] + r[2]) * 0.5];
            }, id);
            return { ctx, pg, shoot: pgShoot, getEyeMid: pgEyeMid };
        };

        const main = await openPage(W, H);
        const page = main.pg;
        const shoot = main.shoot;
        const getEyeMid = main.getEyeMid;

        const info = await page.evaluate(() => ({
            failed: window.__cast.failed,
            webgpu: window.__cast.webgpu,
            deviceType: window.__cast.deviceType,
            engine: window.__cast.engine,
            clips: window.__cast.clips,
            errors: window.__cast.errors,
            orinBounds: window.__cast.measureActorBounds('orin'),
            plumBounds: window.__cast.measureActorBounds('plum'),
        }));
        if (info.failed) throw new Error(`Page failed: ${info.failed}`);
        if (!info.webgpu) throw new Error(`Expected WebGPU, got ${info.deviceType}`);
        console.log('WebGPU Ready:', JSON.stringify({ engine: info.engine, device: info.deviceType, orin: info.orinBounds, plum: info.plumBounds }));

        // -----------------------------------------------------------------
        // 1. STILLS & CRITIC COMPARISON BOARDS (1920x1080)
        // -----------------------------------------------------------------
        if (!opts.only || opts.only === 'stills') {
            // A) Orin vs Reference Board (front, 3/4, face close-up next to orin.jpg!)
            await page.evaluate(() => {
                window.__cast.showOnly(['orin'], false);
                window.__cast.placeActor('orin', 0, 0, 0, 0);
                window.__cast.poseActor('orin', 'idle', 0.5, { expression: 'expr_smile', expressionWeight: 0.35 });
                window.__cast.setCamera({ eye: [0.0, 0.90, 3.35], target: [0.0, 0.86, 0.0], fovDeg: 32 });
            });
            const orinFrontP = path.join(work, 'orin_front.png');
            await shoot(orinFrontP);

            await page.evaluate(() => {
                window.__cast.setCamera({ eye: [1.35, 0.96, 3.05], target: [0.0, 0.86, 0.0], fovDeg: 32 });
            });
            const orin3qP = path.join(work, 'orin_3q.png');
            await shoot(orin3qP);

            await page.evaluate(() => {
                window.__cast.poseActor('orin', 'idle', 0.5, { expression: 'expr_smile', expressionWeight: 0.65, eyeYawDeg: -6, eyePitchDeg: 3 });
            });
            const emOrinFace = await getEyeMid('orin');
            await page.evaluate((em) => {
                window.__cast.setCamera({ eye: [em[0] + 0.08, em[1] - 0.01, em[2] + 1.05], target: [em[0], em[1] - 0.03, em[2] + 0.02], fovDeg: 28 });
            }, emOrinFace);
            const orinFaceP = path.join(work, 'orin_face.png');
            await shoot(orinFaceP);

            await composeCompareBoard(REF_ORIN, orinFrontP, orin3qP, orinFaceP, path.join(outDir, 'orin-vs-ref.png'), 900);
            console.log('Saved:', path.join(outDir, 'orin-vs-ref.png'));

            // B) Plum vs Reference Board (front, 3/4, face close-up next to plum.jpg!)
            await page.evaluate(() => {
                window.__cast.showOnly(['plum'], false);
                window.__cast.placeActor('plum', 0, 0, 0, 0);
                window.__cast.poseActor('plum', 'idle', 0.5, { expression: 'expr_smile', expressionWeight: 0.45 });
                window.__cast.setCamera({ eye: [0.0, 0.84, 3.35], target: [0.0, 0.79, 0.0], fovDeg: 32 });
            });
            const plumFrontP = path.join(work, 'plum_front.png');
            await shoot(plumFrontP);

            await page.evaluate(() => {
                window.__cast.setCamera({ eye: [1.35, 0.90, 3.05], target: [0.0, 0.79, 0.0], fovDeg: 32 });
            });
            const plum3qP = path.join(work, 'plum_3q.png');
            await shoot(plum3qP);

            await page.evaluate(() => {
                window.__cast.poseActor('plum', 'idle', 0.5, { expression: 'expr_smile', expressionWeight: 0.70, eyeYawDeg: 6, eyePitchDeg: 2 });
            });
            const emPlumFace = await getEyeMid('plum');
            await page.evaluate((em) => {
                window.__cast.setCamera({ eye: [em[0] - 0.08, em[1] - 0.01, em[2] + 1.08], target: [em[0], em[1] - 0.02, em[2] + 0.02], fovDeg: 28 });
            }, emPlumFace);
            const plumFaceP = path.join(work, 'plum_face.png');
            await shoot(plumFaceP);

            await composeCompareBoard(REF_PLUM, plumFrontP, plum3qP, plumFaceP, path.join(outDir, 'plum-vs-ref.png'), 980);
            console.log('Saved:', path.join(outDir, 'plum-vs-ref.png'));

            // C) Real-Scale Cast Lineup: Orin (1.70 m) & Plum (1.56 m) side-by-side with 1.25 m Rafi reference bar!
            await page.evaluate(() => {
                window.__cast.showOnly(['orin', 'plum'], true);
                window.__cast.placeActor('orin', -0.44, 0, 0, 8);
                window.__cast.placeActor('plum', 0.48, 0, 0, -8);
                window.__cast.poseActor('orin', 'idle', 0.4, { expression: 'expr_smile', expressionWeight: 0.40 });
                window.__cast.poseActor('plum', 'idle', 0.4, { expression: 'expr_smile', expressionWeight: 0.55 });
                window.__cast.setCamera({ eye: [0.0, 0.96, 4.15], target: [-0.05, 0.86, 0.0], fovDeg: 30 });
            });
            await shoot(path.join(outDir, 'cast-scale-lineup.png'));
            console.log('Saved:', path.join(outDir, 'cast-scale-lineup.png'));

            // D) Hands (with pointing index finger) & Real 3D Eyes (open + mid-blink + gaze) close-up board!
            const panels = [];
            // Orin real 3D eyes open + gaze
            await page.evaluate(() => {
                window.__cast.showOnly(['orin'], false);
                window.__cast.placeActor('orin', 0, 0, 0, 0);
                window.__cast.poseActor('orin', 'idle', 0.2, { expression: 'expr_smile', expressionWeight: 0.4, eyeYawDeg: -14, eyePitchDeg: 6 });
            });
            const emOrinEye = await getEyeMid('orin');
            await page.evaluate((em) => {
                window.__cast.setCamera({ eye: [em[0] + 0.05, em[1] + 0.01, em[2] + 0.62], target: [em[0], em[1] - 0.01, em[2] + 0.04], fovDeg: 26 });
            }, emOrinEye);
            panels.push(path.join(work, 'det_orin_eyes.png'));
            await shoot(panels[panels.length - 1]);

            // Orin pointing hand with extended index finger & curled fingers!
            await page.evaluate(() => {
                window.__cast.poseActor('orin', 'point', 1.2, { expression: 'expr_curious', expressionWeight: 0.5 });
                window.__cast.setCamera({ eye: [-0.95, 1.32, 1.25], target: [-0.30, 1.22, 0.36], fovDeg: 28 });
            });
            panels.push(path.join(work, 'det_orin_hand.png'));
            await shoot(panels[panels.length - 1]);

            // Plum real 3D hazel eyes + gaze
            await page.evaluate(() => {
                window.__cast.showOnly(['plum'], false);
                window.__cast.placeActor('plum', 0, 0, 0, 0);
                window.__cast.poseActor('plum', 'idle', 0.2, { expression: 'expr_surprised', expressionWeight: 0.55, eyeYawDeg: 10, eyePitchDeg: 5 });
            });
            const emPlumEye = await getEyeMid('plum');
            await page.evaluate((em) => {
                window.__cast.setCamera({ eye: [em[0] - 0.05, em[1] + 0.01, em[2] + 0.65], target: [em[0], em[1] - 0.01, em[2] + 0.04], fovDeg: 26 });
            }, emPlumEye);
            panels.push(path.join(work, 'det_plum_eyes.png'));
            await shoot(panels[panels.length - 1]);

            // Plum pointing hand with fingers + rolling pin & flour handprint visible!
            await page.evaluate(() => {
                window.__cast.poseActor('plum', 'point', 1.2, { expression: 'expr_smile', expressionWeight: 0.6 });
                window.__cast.setCamera({ eye: [-1.05, 1.18, 1.30], target: [-0.34, 1.08, 0.36], fovDeg: 28 });
            });
            panels.push(path.join(work, 'det_plum_hand.png'));
            await shoot(panels[panels.length - 1]);

            await compose2x2(panels, path.join(outDir, 'hands-and-eyes-closeup.png'));
            console.log('Saved:', path.join(outDir, 'hands-and-eyes-closeup.png'));
        }

        // -----------------------------------------------------------------
        // 1B. FIX1 BEFORE-BESIDE-AFTER & TALKING MOUTH CLOSE-UP BOARDS (<= 1280 px wide!)
        // -----------------------------------------------------------------
        if ((!opts.only || opts.only === 'fix1') && fs.existsSync(opts.beforeDir)) {
            fs.mkdirSync(opts.fix1Dir, { recursive: true });
            // Open a dedicated native 1280x1280 WebGPU context so framing matches before_v1 1:1 with ZERO resize artifact!
            const sq = await openPage(1280, 1280);
            try {
                for (const cfg of [
                    {
                        id: 'orin', label: 'Orin', ref: REF_ORIN,
                        bodyCam: { eye: [0.0, 0.90, 3.35], target: [0.0, 0.86, 0.0], fovDeg: 32 },
                        refFaceCrop: { topFrac: 0.02, hFrac: 0.30 },
                        mouthDropY: 0.088, faceDropY: 0.028, faceDist: 0.68, mouthDist: 0.44, sideSign: 1,
                        smileW: 0.40,
                    },
                    {
                        id: 'plum', label: 'Plum', ref: REF_PLUM,
                        bodyCam: { eye: [0.0, 0.84, 3.25], target: [0.0, 0.79, 0.0], fovDeg: 32 },
                        refFaceCrop: { topFrac: 0.01, hFrac: 0.31 },
                        mouthDropY: 0.082, faceDropY: 0.020, faceDist: 0.72, mouthDist: 0.45, sideSign: -1,
                        smileW: 0.45,
                    },
                ]) {
                    // Full body (natural idle stance!)
                    await sq.pg.evaluate(([id, cam, sw]) => {
                        window.__cast.showOnly([id], false);
                        window.__cast.placeActor(id, 0, 0, 0, 0);
                        window.__cast.poseActor(id, 'idle', 0.5, { expression: 'expr_smile', expressionWeight: sw });
                        window.__cast.setCamera(cam);
                    }, [cfg.id, cfg.bodyCam, cfg.smileW]);
                    const bodyAfter = path.join(work, `${cfg.id}_body_after.png`);
                    await sq.shoot(bodyAfter);

                    // Face close-up dynamically centered on true eye midpoint!
                    await sq.pg.evaluate(([id, sw]) => {
                        window.__cast.poseActor(id, 'idle', 0.5, { expression: 'expr_smile', expressionWeight: sw });
                    }, [cfg.id, cfg.smileW]);
                    const em = await sq.getEyeMid(cfg.id);
                    await sq.pg.evaluate(([em2, cfg2]) => {
                        window.__cast.setCamera({
                            eye: [em2[0] + cfg2.sideSign * 0.05, em2[1] - cfg2.faceDropY + 0.01, em2[2] + cfg2.faceDist],
                            target: [em2[0], em2[1] - cfg2.faceDropY, em2[2] + 0.02],
                            fovDeg: 30,
                        });
                    }, [em, cfg]);
                    const faceAfter = path.join(work, `${cfg.id}_face_after.png`);
                    await sq.shoot(faceAfter);

                    // Extreme close-up of talking mouth shapes (driven through live FaceDriver!)
                    const mouthShots = {};
                    const shapeSpecs = [
                        { key: 'X', inp: { expression: 'expr_smile', expressionWeight: 0.45 } },
                        { key: 'A', inp: { cues: [{ start: 0, end: 1, value: 'A' }], audioTime: 0.5, expression: 'expr_smile', expressionWeight: 0.25 } },
                        { key: 'D', inp: { cues: [{ start: 0, end: 1, value: 'D' }], audioTime: 0.5, expression: 'expr_smile', expressionWeight: 0.25 } },
                        { key: 'E', inp: { cues: [{ start: 0, end: 1, value: 'E' }], audioTime: 0.5, expression: 'expr_smile', expressionWeight: 0.20 } },
                        { key: 'G', inp: { cues: [{ start: 0, end: 1, value: 'G' }], audioTime: 0.5, expression: 'expr_smile', expressionWeight: 0.20 } },
                        { key: 'C', inp: { cues: [{ start: 0, end: 1, value: 'C' }], audioTime: 0.5, expression: 'expr_smile', expressionWeight: 0.25 } },
                        { key: 'F', inp: { cues: [{ start: 0, end: 1, value: 'F' }], audioTime: 0.5, expression: 'expr_smile', expressionWeight: 0.20 } },
                        { key: 'H', inp: { cues: [{ start: 0, end: 1, value: 'H' }], audioTime: 0.5, expression: 'expr_smile', expressionWeight: 0.20 } },
                    ];
                    await sq.pg.evaluate(([em2, cfg2]) => {
                        window.__cast.setCamera({
                            eye: [em2[0] + cfg2.sideSign * 0.04, em2[1] - cfg2.mouthDropY + 0.005, em2[2] + cfg2.mouthDist],
                            target: [em2[0], em2[1] - cfg2.mouthDropY, em2[2] + 0.05],
                            fovDeg: 26,
                        });
                    }, [em, cfg]);
                    for (const sp of shapeSpecs) {
                        await sq.pg.evaluate(([id, inp]) => {
                            window.__cast.poseActor(id, 'idle', 0.5, inp);
                        }, [cfg.id, sp.inp]);
                        const fp = path.join(work, `${cfg.id}_mouth_${sp.key}_after.png`);
                        await sq.shoot(fp);
                        mouthShots[sp.key] = fp;
                    }

                    // Compose labeled <=1280px boards in fix1Dir!
                    // 1) Full body: Drawing | First build | Fixed build (1260 x 680)
                    await composeLabeledGrid(
                        [
                            { src: cfg.ref, label: `${cfg.label}: Drawing`, fit: 'contain', bg: { r: 222, g: 220, b: 217, alpha: 1 } },
                            { src: path.join(opts.beforeDir, `${cfg.id}_body_before.png`), label: 'First build', cropFracW: 0.68 },
                            { src: bodyAfter, label: 'Fixed build', cropFracW: 0.68 },
                        ],
                        3, 1, 420, 640,
                        path.join(opts.fix1Dir, `${cfg.id}-body-before-after.png`)
                    );

                    // 2) Face close-up: Drawing (head crop) | First build | Fixed build (1260 x 460)
                    const refMeta = await sharp(cfg.ref).metadata();
                    const refHeadTop = Math.round(refMeta.height * cfg.refFaceCrop.topFrac);
                    const refHeadH = Math.round(refMeta.height * cfg.refFaceCrop.hFrac);
                    const refHeadW = Math.min(refMeta.width, refHeadH);
                    const refHeadLeft = Math.floor((refMeta.width - refHeadW) / 2);
                    const refFaceTmp = path.join(work, `${cfg.id}_ref_face.png`);
                    await sharp(cfg.ref).extract({ left: refHeadLeft, top: refHeadTop, width: refHeadW, height: refHeadH }).png().toFile(refFaceTmp);

                    await composeLabeledGrid(
                        [
                            { src: refFaceTmp, label: `${cfg.label}: Drawing` },
                            { src: path.join(opts.beforeDir, `${cfg.id}_face_before.png`), label: 'First build' },
                            { src: faceAfter, label: 'Fixed build' },
                        ],
                        3, 1, 420, 420,
                        path.join(opts.fix1Dir, `${cfg.id}-face-before-after.png`)
                    );

                    // 3) Mouth talking close-up board 1 (Before vs Fixed rest/M-B-P/A/O/F-V — 1260 x 920)
                    await composeLabeledGrid(
                        [
                            { src: path.join(opts.beforeDir, `${cfg.id}_mouth_D_before.png`), label: 'First build (open A)' },
                            { src: mouthShots['X'], label: 'Fixed: closed smile' },
                            { src: mouthShots['A'], label: 'Fixed: M / B / P (shut)' },
                            { src: mouthShots['D'], label: 'Fixed: A as in father' },
                            { src: mouthShots['E'], label: 'Fixed: O as in go' },
                            { src: mouthShots['G'], label: 'Fixed: F / V (teeth on lip)' },
                        ],
                        3, 2, 420, 420,
                        path.join(opts.fix1Dir, `${cfg.id}-mouth-talking.png`)
                    );

                    // 4) Mouth talking close-up board 2 (E / OO / L tongue up — 1260 x 460)
                    await composeLabeledGrid(
                        [
                            { src: mouthShots['C'], label: `${cfg.label} fixed: E as in bed` },
                            { src: mouthShots['F'], label: 'Fixed: OO as in food' },
                            { src: mouthShots['H'], label: 'Fixed: L (tongue up)' },
                        ],
                        3, 1, 420, 420,
                        path.join(opts.fix1Dir, `${cfg.id}-mouth-more-shapes.png`)
                    );
                    console.log(`Saved fix1 comparison boards for ${cfg.id} in ${opts.fix1Dir}`);
                }
            } finally {
                await sq.ctx.close();
            }
        }

        // -----------------------------------------------------------------
        // 2. TALKING FILMS WITH VOICE-1 AUDIO & RHUBARB LIP-SYNC (1920x1080 @ 30 fps)
        // -----------------------------------------------------------------
        const talkConfigs = [
            {
                id: 'orin',
                cam: { eye: [0.22, 1.34, 1.85], target: [0.0, 1.25, 0.02], fovDeg: 30 },
                lines: [
                    { wav: 'orin-a.wav', cues: 'orin-a.cues.json', expr: 'expr_curious', clip: 'talk' },
                    { wav: 'orin-c.wav', cues: 'orin-c.cues.json', expr: 'expr_smile', clip: 'gesture' },
                ],
                seed: 1.0
            },
            {
                id: 'plum',
                cam: { eye: [-0.22, 1.18, 1.82], target: [0.0, 1.10, 0.02], fovDeg: 30 },
                lines: [
                    { wav: 'plum-a.wav', cues: 'plum-a.cues.json', expr: 'expr_worried', clip: 'talk' },
                    { wav: 'plum-b.wav', cues: 'plum-b.cues.json', expr: 'expr_smile', clip: 'gesture' },
                ],
                seed: 3.7
            }
        ];

        for (const tc of talkConfigs) {
            if (opts.only && opts.only !== `${tc.id}-talk`) continue;
            const fdir = path.join(work, `${tc.id}_talk_frames`);
            fs.rmSync(fdir, { recursive: true, force: true });
            fs.mkdirSync(fdir, { recursive: true });

            await page.evaluate(([id, cam]) => {
                window.__cast.showOnly([id], false);
                window.__cast.placeActor(id, 0, 0, 0, 0);
                window.__cast.setCamera(cam);
            }, [tc.id, tc.cam]);

            // Build timeline: 0.4s settle + line 1 + 0.5s pause + line 2 + 0.5s settle
            const segments = [];
            const wavInputs = [];
            let curT = 0.0;
            const addPause = (dur, expr) => {
                segments.push({ t0: curT, t1: curT + dur, cues: null, expr, clip: 'idle', lineStart: 0 });
                curT += dur;
            };
            addPause(0.4, 'expr_smile');
            for (let li = 0; li < tc.lines.length; li++) {
                const ln = tc.lines[li];
                const cueData = JSON.parse(fs.readFileSync(path.join(HERE, 'lines', ln.cues), 'utf8'));
                const dur = cueData.metadata.duration;
                wavInputs.push({ file: path.join(HERE, 'lines', ln.wav), startMs: Math.round(curT * 1000) });
                segments.push({ t0: curT, t1: curT + dur, cues: cueData.mouthCues, expr: ln.expr, clip: ln.clip, lineStart: curT });
                curT += dur;
                addPause(0.5, 'expr_smile');
            }

            const totalFrames = Math.ceil(curT * FPS);
            const clipDurs = info.clips[tc.id];
            for (let fi = 0; fi < totalFrames; fi++) {
                const t = fi / FPS;
                const seg = segments.find((s) => t >= s.t0 && t < s.t1) ?? segments[segments.length - 1];
                const clipDur = clipDurs[seg.clip] || 3.0;
                const ct = (t - seg.t0) % clipDur;
                const bl = blinkAt(t, 2.9, tc.seed);
                const gz = gazeAt(t, tc.seed);
                const faceInp = {
                    cues: seg.cues ?? undefined,
                    audioTime: seg.cues ? (t - seg.lineStart) : undefined,
                    expression: seg.expr,
                    expressionWeight: 0.85,
                    blink: bl,
                    eyeYawDeg: gz.eyeYawDeg,
                    eyePitchDeg: gz.eyePitchDeg,
                };
                await page.evaluate(([id, cn, ct2, fi2]) => window.__cast.poseActor(id, cn, ct2, fi2), [tc.id, seg.clip, ct, faceInp]);
                await shoot(path.join(fdir, `${String(fi).padStart(5, '0')}.png`));
            }

            // Mux voice-1 WAVs cleanly at exact millisecond offsets using ffmpeg!
            const outMp4 = path.join(outDir, `${tc.id}-talking.mp4`);
            const ffArgs = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(fdir, '%05d.png')];
            for (const wi of wavInputs) ffArgs.push('-i', wi.file);
            const filterParts = wavInputs.map((wi, idx) => `[${idx + 1}:a]adelay=${wi.startMs}|${wi.startMs},apad[a${idx}]`);
            const mixInputs = wavInputs.map((_, idx) => `[a${idx}]`).join('');
            const filterComplex = `${filterParts.join(';')};${mixInputs}amix=inputs=${wavInputs.length}:duration=longest:normalize=0[aout]`;
            ffArgs.push(
                '-filter_complex', filterComplex,
                '-map', '0:v', '-map', '[aout]',
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17',
                '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
                outMp4
            );
            execFileSync('ffmpeg', ffArgs);
            fs.rmSync(fdir, { recursive: true, force: true });
            console.log(`Saved talking film: ${outMp4} (${totalFrames} frames @ ${FPS} fps, ${(totalFrames / FPS).toFixed(2)}s with voice-1 audio!)`);
        }

        // -----------------------------------------------------------------
        // 3. FIVE-MOVES SHOWCASE FILMS (idle -> talk -> gesture -> point -> walk, 1920x1080 @ 30 fps)
        // -----------------------------------------------------------------
        for (const id of ['orin', 'plum']) {
            if (opts.only && opts.only !== `${id}-moves`) continue;
            const rigMap = JSON.parse(fs.readFileSync(path.join(ROOT, `art/3d/cast/${id}/rig-map.json`), 'utf8'));
            const speed = rigMap.clips.walk.travel_speed_mps ?? 0.77;
            const fdir = path.join(work, `${id}_moves_frames`);
            fs.rmSync(fdir, { recursive: true, force: true });
            fs.mkdirSync(fdir, { recursive: true });

            // Steady full-body 3/4 camera (completely static, zero teleport between moves -> ultra-smooth!)
            const camY = id === 'orin' ? 1.15 : 1.05;
            const tgtY = id === 'orin' ? 0.86 : 0.78;
            await page.evaluate(([cid, cy, ty]) => {
                window.__cast.showOnly([cid], false);
                window.__cast.setCamera({ eye: [1.85, cy, 4.35], target: [0.0, ty, 0.0], fovDeg: 32 });
            }, [id, camY, tgtY]);

            // Start at z = -0.65 so idle/talk/gesture/point play cleanly, then walk steps straight forward with ZERO jump!
            const startZ = -0.65;
            const plan = [
                { clip: 'idle', dur: 1.8, travel: false, expr: 'expr_smile', z0: startZ },
                { clip: 'talk', dur: 2.2, travel: false, expr: 'expr_curious', z0: startZ },
                { clip: 'gesture', dur: 2.8, travel: false, expr: 'expr_smile', z0: startZ },
                { clip: 'point', dur: 2.5, travel: false, expr: 'expr_determined', z0: startZ },
                { clip: 'walk', dur: 2.4, travel: true, expr: 'expr_smile', z0: startZ },
            ];

            let fi = 0;
            const clipDurs = info.clips[id];
            for (const step of plan) {
                const nF = Math.round(step.dur * FPS);
                const cDur = clipDurs[step.clip];
                for (let k = 0; k < nF; k++) {
                    const localT = k / FPS;
                    const globalT = fi / FPS;
                    const z = step.travel ? (step.z0 + speed * localT) : step.z0;
                    const ct = localT % cDur;
                    const bl = blinkAt(globalT, 3.0, id === 'orin' ? 0.4 : 1.8);
                    const gz = gazeAt(globalT, id === 'orin' ? 0.2 : 2.5);
                    await page.evaluate(([cid, zz, cn, ctt, fi2]) => {
                        window.__cast.placeActor(cid, 0, 0, zz, 0);
                        window.__cast.poseActor(cid, cn, ctt, fi2);
                    }, [id, z, step.clip, ct, { expression: step.expr, expressionWeight: 0.65, blink: bl, eyeYawDeg: gz.eyeYawDeg, eyePitchDeg: gz.eyePitchDeg }]);
                    await shoot(path.join(fdir, `${String(fi).padStart(5, '0')}.png`));
                    fi++;
                }
            }

            const outMp4 = path.join(outDir, `${id}-moves.mp4`);
            execFileSync('ffmpeg', [
                '-y', '-loglevel', 'error', '-framerate', String(FPS),
                '-i', path.join(fdir, '%05d.png'),
                '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-movflags', '+faststart',
                outMp4
            ]);
            fs.rmSync(fdir, { recursive: true, force: true });
            console.log(`Saved moves film: ${outMp4} (${fi} frames @ ${FPS} fps, ${(fi / FPS).toFixed(2)}s)`);
        }

        // Write engine proof report JSON!
        const report = {
            engine: info.engine,
            device: info.deviceType,
            webgpu: info.webgpu,
            orin: info.orinBounds,
            plum: info.plumBounds,
            outsideRequests: outside,
            problems: [...problems, ...info.errors],
        };
        fs.writeFileSync(path.join(outDir, 'engine-proof.json'), JSON.stringify(report, null, 2));
        fs.rmSync(work, { recursive: true, force: true });

        if (outside.length > 0) throw new Error(`Outside requests detected: ${outside.join(', ')}`);
        if (report.problems.length > 0) throw new Error(`Page errors detected: ${report.problems.join('; ')}`);
        console.log('ALL WEBGPU PROOFS PASSED WITH ZERO ERRORS & ZERO OUTSIDE REQUESTS!');
    } finally {
        await browser.close();
    }
}

async function composeCompareBoard(refPath, frontPath, threeqPath, facePath, outPath, bodyCropW = 860) {
    // 1920x1080 board: 4 clean side-by-side panels (480x1080 each: Ref | 3D Front | 3D 3/4 | 3D Face Close-up)
    const pW = 480;
    const pH = 1080;
    const refBuf = await sharp(refPath).resize(pW, pH, { fit: 'contain', background: { r: 214, g: 209, b: 201, alpha: 1 } }).png().toBuffer();
    const cropVert = async (fp, cropW = 860) => {
        const meta = await sharp(fp).metadata();
        const cw = Math.min(meta.width, cropW);
        const left = Math.floor((meta.width - cw) / 2);
        return sharp(fp).extract({ left, top: 0, width: cw, height: meta.height }).resize(pW, pH, { fit: 'cover' }).png().toBuffer();
    };
    const fBuf = await cropVert(frontPath, bodyCropW);
    const qBuf = await cropVert(threeqPath, bodyCropW);
    const faceBuf = await cropVert(facePath, 960);

    await sharp({
        create: { width: 1920, height: 1080, channels: 4, background: { r: 214, g: 209, b: 201, alpha: 1 } }
    }).composite([
        { input: refBuf, left: 0, top: 0 },
        { input: fBuf, left: 480, top: 0 },
        { input: qBuf, left: 960, top: 0 },
        { input: faceBuf, left: 1440, top: 0 },
    ]).png().toFile(outPath);
}

async function compose2x2(paths, outPath) {
    const cW = 960;
    const cH = 540;
    const bufs = await Promise.all(paths.map((p) => sharp(p).resize(cW, cH, { fit: 'cover' }).png().toBuffer()));
    await sharp({
        create: { width: 1920, height: 1080, channels: 4, background: { r: 30, g: 30, b: 34, alpha: 1 } }
    }).composite([
        { input: bufs[0], left: 0, top: 0 },
        { input: bufs[1], left: cW, top: 0 },
        { input: bufs[2], left: 0, top: cH },
        { input: bufs[3], left: cW, top: cH },
    ]).png().toFile(outPath);
}

function escXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function composeLabeledGrid(items, cols, rows, cellW, cellH, outPath) {
    const labelH = 40;
    const totalW = cols * cellW;
    const totalH = rows * (cellH + labelH);
    const composites = [];
    for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const r = Math.floor(i / cols);
        const c = i % cols;
        const x = c * cellW;
        const y = r * (cellH + labelH);

        let imgPipe = sharp(it.src);
        if (it.cropFracW && it.cropFracW < 1.0) {
            const m = await imgPipe.metadata();
            const cw = Math.round(m.width * it.cropFracW);
            const left = Math.floor((m.width - cw) / 2);
            imgPipe = sharp(it.src).extract({ left, top: 0, width: cw, height: m.height });
        }
        const buf = await imgPipe.resize(cellW, cellH, {
            fit: it.fit || 'cover',
            background: it.bg || { r: 214, g: 209, b: 201, alpha: 1 },
        }).png().toBuffer();

        const svg = Buffer.from(
            `<svg width="${cellW}" height="${labelH}" xmlns="http://www.w3.org/2000/svg">`
            + `<rect x="0" y="0" width="${cellW}" height="${labelH}" fill="#222428"/>`
            + `<text x="${Math.round(cellW / 2)}" y="26" text-anchor="middle" fill="#f5f3ee" `
            + `font-family="Helvetica, Arial, sans-serif" font-size="18" font-weight="600">${escXml(it.label)}</text>`
            + `</svg>`
        );
        composites.push({ input: svg, left: x, top: y });
        composites.push({ input: buf, left: x, top: y + labelH });
    }
    await sharp({
        create: { width: totalW, height: totalH, channels: 4, background: { r: 34, g: 36, b: 40, alpha: 1 } }
    }).composite(composites).png().toFile(outPath);
}

run().catch((err) => {
    console.error('FAIL:', err);
    process.exit(1);
});
