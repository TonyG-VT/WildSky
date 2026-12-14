#!/usr/bin/env node
// Renders one or more work-spot layouts in headless Chromium (PlayCanvas 2.24 WebGPU)
// on a loopback server (Playwright blocks outside requests), generates clean 1920x1080 frames,
// composites exact annotated top-down.jpg via sharp, writes asks.json & layout-check.json,
// and runs work-spots/scripts/check_frame_layout.py on every rendered spot.
//
// Usage:
//   node engine-tests/staging/gearlings/layout/_kit/render-spot.mjs --probe <json>
//   node engine-tests/staging/gearlings/layout/_kit/render-spot.mjs <spot-spec.mjs> [...]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { measure } from './contacts.mjs';
import { writeGuides } from './plans.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LAYOUT_ROOT = path.resolve(HERE, '..');
const REPO = path.resolve(HERE, '..', '..', '..', '..', '..');
const PORT = Number(process.env.SPOTS_PORT || 5606);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const BOY_GLB = '/Users/tony.guillaro/ai-runs/char-child/clothes-lessons/build/work/skin/17b-wear.glb';
const BOY_LIB = '/Users/tony.guillaro/Code/nerdy-games/library/entries/char-child-outfit/files';
const CHECK_LAYOUT_PY = '/Users/tony.guillaro/.claude/skills/work-spots/scripts/check_frame_layout.py';

const GIT_GEARLINGS = {
    crawler: '3d323b2',
    lamp: '1a831e2',
    hopper: 'b3e2766',
};

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.glb': 'model/gltf-binary',
    '.wasm': 'application/wasm',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
};

const gitBlobCache = new Map();
function readGitBlob(slug, file) {
    const rev = GIT_GEARLINGS[slug];
    if (!rev) return null;
    if (!/^[a-z0-9._-]+$/i.test(file)) return null;
    const key = `${slug}/${file}`;
    if (gitBlobCache.has(key)) return gitBlobCache.get(key);
    const obj = `${rev}:engine-tests/gearlings/models/${slug}/${file}`;
    const buf = execFileSync('git', ['--no-optional-locks', 'cat-file', 'blob', obj], {
        cwd: REPO,
        maxBuffer: 64 * 1024 * 1024,
    });
    gitBlobCache.set(key, buf);
    return buf;
}

function safeFile(root, rel) {
    const f = path.normalize(path.join(root, decodeURIComponent(rel)));
    if (!f.startsWith(root + path.sep) && f !== root) return null;
    return f;
}

function resolveRoute(urlPath) {
    if (urlPath === '/03-mara-wood/open-gate.mjs') return {file: path.join(LAYOUT_ROOT,'03-mara-wood/open-gate.mjs')};
    if (urlPath.startsWith('/kit/')) return { file: safeFile(HERE, urlPath.slice(5)) };
    if (urlPath.startsWith('/engine/')) return { file: safeFile(path.join(REPO, 'node_modules/playcanvas/build'), urlPath.slice(8)) };
    if (urlPath.startsWith('/meshopt/')) return { file: safeFile(path.join(REPO, 'node_modules/meshoptimizer'), urlPath.slice(9)) };
    if (urlPath.startsWith('/vendor/basis/')) return { file: safeFile(path.join(REPO, 'dist/vendor/basis'), urlPath.slice(14)) };
    if (urlPath.startsWith('/morning-assets/')) return { file: safeFile(path.join(REPO, 'dist/morning-assets'), urlPath.slice(16)) };
    if (urlPath.startsWith('/library/')) return { file: safeFile(path.join(REPO, 'library'), urlPath.slice(9)) };
    if (urlPath.startsWith('/src/actors/gearlings/')) return { file: safeFile(path.join(REPO, 'src/actors/gearlings'), urlPath.slice(22)) };
    if (urlPath.startsWith('/art/standins/')) return { file: safeFile(path.join(REPO, 'art/3d/standins'), urlPath.slice(14)) };
    if (urlPath === '/boy/17b-wear.glb') return { file: BOY_GLB };
    if (urlPath === '/boy/filter-fabric16c.mjs') return { file: path.join(BOY_LIB, 'filter-fabric16c.mjs') };
    if (urlPath === '/boy/pose-clothing.mjs') return { file: path.join(BOY_LIB, 'pose-clothing.mjs') };
    if (urlPath.startsWith('/git-gearling/')) {
        const parts = urlPath.slice(14).split('/');
        if (parts.length === 2) {
            const buf = readGitBlob(parts[0], parts[1]);
            if (buf) return { buf, ext: path.extname(parts[1]) };
        }
    }
    return null;
}

async function openStage() {
    const outside = [], missing = [], consoleErrors = [];
    const server = http.createServer((req, res) => {
        try {
            const url = new URL(req.url, ORIGIN);
            const hit = resolveRoute(url.pathname);
            if (!hit) {
                missing.push(url.pathname);
                res.writeHead(404); res.end('not found'); return;
            }
            if (hit.buf) {
                res.writeHead(200, { 'content-type': MIME[hit.ext] || 'application/octet-stream', 'cache-control': 'no-store' });
                res.end(hit.buf);
                return;
            }
            if (!hit.file || !fs.existsSync(hit.file)) {
                missing.push(url.pathname);
                res.writeHead(404); res.end('not found'); return;
            }
            const stat = fs.statSync(hit.file);
            res.writeHead(200, {
                'content-type': MIME[path.extname(hit.file)] || 'application/octet-stream',
                'content-length': stat.size,
                'cache-control': 'no-store',
            });
            fs.createReadStream(hit.file).pipe(res);
        } catch (err) {
            missing.push(`${req.url}: ${err.message}`);
            res.writeHead(500); res.end(String(err.message));
        }
    });
    await new Promise((ok, bad) => {
        server.once('error', bad);
        server.listen(PORT, '127.0.0.1', () => ok());
    });

    const browser = await chromium.launch({
        headless: true,
        channel: 'chromium',
        args: ['--enable-unsafe-webgpu'],
    });
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) { outside.push(url.href); return route.abort(); }
        return route.continue();
    });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400)); });
    page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + String(e.message).slice(0, 400)));
    await page.goto(`${ORIGIN}/kit/index.html`);
    await page.waitForFunction(() => window.__layout && (window.__layout.ready || window.__layout.failed), null, { timeout: 120000 });
    const state = await page.evaluate(() => ({
        ready: window.__layout.ready,
        failed: !!window.__layout.failed,
        errors: window.__layout.errors,
        device: window.__layout.device,
    }));
    if (!state.ready) {
        await browser.close();
        server.close();
        throw new Error('Stage failed to boot: ' + JSON.stringify(state));
    }
    return { browser, server, context, page, outside, missing, consoleErrors, device: state.device };
}

function escXml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildTopDownSvg(ortho, topDownSpec, spotTitle, askCameras, boyMeasure) {
    const W = ortho.width, H = ortho.height;
    const cx = ortho.center[0], cz = ortho.center[2];
    const ppm = H / (2 * ortho.halfHeight); // pixels per metre
    const toPx = (wx, wz) => [
        W / 2 + (wx - cx) * ppm,
        H / 2 + (wz - cz) * ppm, // North (-Z) is up (-Y screen), South (+Z) is down (+Y screen)
    ];

    const els = [];
    // Subtle 1 m world grid
    const xMin = Math.floor(cx - ortho.halfWidth), xMax = Math.ceil(cx + ortho.halfWidth);
    const zMin = Math.floor(cz - ortho.halfHeight), zMax = Math.ceil(cz + ortho.halfHeight);
    const step = ortho.halfHeight > 8 ? 2 : 1;
    for (let x = Math.ceil(xMin / step) * step; x <= xMax; x += step) {
        const [px] = toPx(x, cz);
        els.push(`<line x1="${px.toFixed(1)}" y1="0" x2="${px.toFixed(1)}" y2="${H}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>`);
        els.push(`<text x="${(px + 4).toFixed(1)}" y="${H - 12}" fill="rgba(255,255,255,0.72)" font-size="13" font-family="Helvetica,Arial,sans-serif">x=${x}</text>`);
    }
    for (let z = Math.ceil(zMin / step) * step; z <= zMax; z += step) {
        const [, py] = toPx(cx, z);
        els.push(`<line x1="0" y1="${py.toFixed(1)}" x2="${W}" y2="${py.toFixed(1)}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>`);
        els.push(`<text x="10" y="${(py - 4).toFixed(1)}" fill="rgba(255,255,255,0.72)" font-size="13" font-family="Helvetica,Arial,sans-serif">z=${z}</text>`);
    }

    // Draw custom plan zones/boxes if provided
    for (const zbox of (topDownSpec.zones || [])) {
        const [x0, y0] = toPx(zbox.x0, zbox.z0);
        const [x1, y1] = toPx(zbox.x1, zbox.z1);
        const rx = Math.min(x0, x1), ry = Math.min(y0, y1), rw = Math.abs(x1 - x0), rh = Math.abs(y1 - y0);
        els.push(`<rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="${rh.toFixed(1)}" fill="${zbox.fill || 'rgba(255,214,102,0.16)'}" stroke="${zbox.stroke || '#ffd666'}" stroke-width="2.5" stroke-dasharray="${zbox.dash || '8,5'}"/>`);
    }

    // Draw task camera eyes + FOV frustums
    const camColors = ['#ff595e', '#1982c4', '#ffca3a', '#8ac926'];
    askCameras.forEach((c, idx) => {
        if (!c.eye || !c.aim || c.ortho) return;
        const col = camColors[idx % camColors.length];
        const [ex, ey] = toPx(c.eye[0], c.eye[2]);
        const [ax, ay] = toPx(c.aim[0], c.aim[2]);
        const dx = c.aim[0] - c.eye[0], dz = c.aim[2] - c.eye[2];
        const dist = Math.hypot(dx, dz) || 1;
        const vfovRad = ((c.vfov ?? 42) * Math.PI) / 180;
        const hfovRad = 2 * Math.atan(Math.tan(vfovRad / 2) * (16 / 9));
        const rayLen = Math.min(Math.max(dist * 1.15, 1.5), ortho.halfWidth * 1.1);
        const baseAng = Math.atan2(dz, dx);
        const [l1x, l1y] = toPx(c.eye[0] + Math.cos(baseAng - hfovRad / 2) * rayLen, c.eye[2] + Math.sin(baseAng - hfovRad / 2) * rayLen);
        const [l2x, l2y] = toPx(c.eye[0] + Math.cos(baseAng + hfovRad / 2) * rayLen, c.eye[2] + Math.sin(baseAng + hfovRad / 2) * rayLen);
        els.push(`<polygon points="${ex.toFixed(1)},${ey.toFixed(1)} ${l1x.toFixed(1)},${l1y.toFixed(1)} ${l2x.toFixed(1)},${l2y.toFixed(1)}" fill="${col}" fill-opacity="0.10" stroke="${col}" stroke-width="2" stroke-dasharray="6,4"/>`);
        els.push(`<line x1="${ex.toFixed(1)}" y1="${ey.toFixed(1)}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="${col}" stroke-width="2" stroke-opacity="0.7"/>`);
        els.push(`<circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="8" fill="${col}" stroke="#111" stroke-width="2"/>`);
        const lbl = c.label || `Cam ${idx + 1}`;
        els.push(`<rect x="${(ex + 10).toFixed(1)}" y="${(ey - 14).toFixed(1)}" width="${lbl.length * 8.5 + 14}" height="24" rx="4" fill="rgba(18,22,28,0.86)" stroke="${col}" stroke-width="1.5"/>`);
        els.push(`<text x="${(ex + 17).toFixed(1)}" y="${(ey + 3).toFixed(1)}" fill="#fff" font-size="14" font-weight="700" font-family="Helvetica,Arial,sans-serif">${escXml(lbl)}</text>`);
    });

    // Draw boy's BOTH shoulder reach arcs (measured easy arm tap 0.394 m, lean tap 0.52 m)
    const boyPoses = topDownSpec.boys || (boyMeasure ? [{
        pos: boyMeasure.origin,
        leftShoulder: boyMeasure.leftShoulder,
        rightShoulder: boyMeasure.rightShoulder,
        yaw: topDownSpec.boyYaw ?? 0,
        label: 'Boy (1.25 m)',
    }] : []);
    for (const bp of boyPoses) {
        const ls = bp.leftShoulder || [bp.pos[0] + 0.0935, bp.pos[1] + 0.85, bp.pos[2]];
        const rs = bp.rightShoulder || [bp.pos[0] - 0.0935, bp.pos[1] + 0.85, bp.pos[2]];
        for (const [sh, tag] of [[ls, 'L'], [rs, 'R']]) {
            const [sx, sy] = toPx(sh[0], sh[2]);
            const rEasy = 0.394 * ppm;
            const rLean = 0.52 * ppm;
            els.push(`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${rLean.toFixed(1)}" fill="rgba(56,189,248,0.08)" stroke="#38bdf8" stroke-width="2" stroke-dasharray="6,4"/>`);
            els.push(`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${rEasy.toFixed(1)}" fill="rgba(34,197,94,0.12)" stroke="#22c55e" stroke-width="2.2"/>`);
            els.push(`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="4" fill="#fff" stroke="#111" stroke-width="1.5"/>`);
        }
        // Boy facing arrow
        const [bx, by] = toPx(bp.pos[0], bp.pos[2]);
        const yawRad = ((bp.yaw || 0) * Math.PI) / 180;
        const [fx, fy] = toPx(bp.pos[0] + Math.sin(yawRad) * 0.45, bp.pos[2] + Math.cos(yawRad) * 0.45);
        els.push(`<line x1="${bx.toFixed(1)}" y1="${by.toFixed(1)}" x2="${fx.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="#facc15" stroke-width="3.5" stroke-linecap="round"/>`);
        els.push(`<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="5" fill="#facc15" stroke="#111" stroke-width="1.5"/>`);
    }

    // Draw labelled callouts for every piece & friend
    for (const lb of (topDownSpec.labels || [])) {
        const [px, py] = toPx(lb.pos[0], lb.pos[1]);
        const dx = lb.dx ?? 12, dy = lb.dy ?? -12;
        const tx = px + dx, ty = py + dy;
        const col = lb.colour || '#ffffff';
        const lines = String(lb.text).split('\n');
        const maxLen = Math.max(...lines.map((l) => l.length));
        const bw = Math.max(70, maxLen * 8.4 + 16);
        const bh = lines.length * 18 + 10;
        const boxX = dx >= 0 ? tx : tx - bw;
        const boxY = dy <= 0 ? ty - bh : ty;
        els.push(`<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${col}" stroke-width="2"/>`);
        els.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="${col}" stroke="#111" stroke-width="1.5"/>`);
        els.push(`<rect x="${boxX.toFixed(1)}" y="${boxY.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="5" fill="rgba(14,18,24,0.88)" stroke="${col}" stroke-width="1.5"/>`);
        lines.forEach((line, li) => {
            els.push(`<text x="${(boxX + 8).toFixed(1)}" y="${(boxY + 18 + li * 18).toFixed(1)}" fill="#f8fafc" font-size="14" font-weight="${li === 0 ? 700 : 400}" font-family="Helvetica,Arial,sans-serif">${escXml(line)}</text>`);
        });
    }

    // Title banner + Legend + Compass + 1 m scale bar
    const titleW = Math.max(760, spotTitle.length * 13 + 310);
    els.push(`<rect x="16" y="14" width="${titleW}" height="86" rx="8" fill="rgba(14,18,24,0.90)" stroke="rgba(255,255,255,0.32)" stroke-width="1.5"/>`);
    els.push(`<text x="32" y="44" fill="#ffffff" font-size="22" font-weight="700" font-family="Helvetica,Arial,sans-serif">${escXml(spotTitle)} — Top-Down Layout Plan</text>`);
    els.push(`<text x="32" y="68" fill="#cbd5e1" font-size="14" font-family="Helvetica,Arial,sans-serif">Game metres (+X east, +Z south, North up) · Green ring = easy arm tap (39 cm) · Blue dashed = lean (52 cm)</text>`);
    els.push(`<text x="32" y="88" fill="#94a3b8" font-size="13" font-family="Helvetica,Arial,sans-serif">Measured on passed 1.25 m boy (char-child-outfit@1.0.0) · Stand-ins at CHECK-FINAL cm targets</text>`);

    // Compass (top-right)
    const compX = W - 64, compY = 64;
    els.push(`<circle cx="${compX}" cy="${compY}" r="36" fill="rgba(14,18,24,0.86)" stroke="#94a3b8" stroke-width="1.5"/>`);
    els.push(`<polygon points="${compX},${compY - 26} ${compX - 7},${compY - 6} ${compX + 7},${compY - 6}" fill="#facc15"/>`);
    els.push(`<text x="${compX}" y="${compY + 14}" text-anchor="middle" fill="#fff" font-size="15" font-weight="700" font-family="Helvetica,Arial,sans-serif">N (-Z)</text>`);
    els.push(`<text x="${compX + 26}" y="${compY + 4}" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="Helvetica,Arial,sans-serif">E</text>`);

    // 1 m scale bar (bottom-right)
    const barM = ortho.halfHeight > 6 ? 2 : 1;
    const barPx = barM * ppm;
    const bx0 = W - 36 - barPx, by0 = H - 36;
    els.push(`<rect x="${(bx0 - 14).toFixed(1)}" y="${by0 - 28}" width="${(barPx + 28).toFixed(1)}" height="44" rx="6" fill="rgba(14,18,24,0.86)" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>`);
    els.push(`<line x1="${bx0.toFixed(1)}" y1="${by0}" x2="${(bx0 + barPx).toFixed(1)}" y2="${by0}" stroke="#fff" stroke-width="4"/>`);
    els.push(`<line x1="${bx0.toFixed(1)}" y1="${by0 - 7}" x2="${bx0.toFixed(1)}" y2="${by0 + 7}" stroke="#fff" stroke-width="2.5"/>`);
    els.push(`<line x1="${(bx0 + barPx).toFixed(1)}" y1="${by0 - 7}" x2="${(bx0 + barPx).toFixed(1)}" y2="${by0 + 7}" stroke="#fff" stroke-width="2.5"/>`);
    els.push(`<text x="${(bx0 + barPx / 2).toFixed(1)}" y="${by0 - 10}" text-anchor="middle" fill="#fff" font-size="14" font-weight="700" font-family="Helvetica,Arial,sans-serif">${barM}.00 m (${barM * 100} cm)</text>`);

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${els.join('\n')}</svg>`;
}

async function renderSpot(stage, specPath) {
    const mod = await import(pathToFileURL(path.resolve(specPath)).href);
    const spec = mod.default || mod.spot;
    const outDir = path.join(LAYOUT_ROOT, spec.folder);
    const framesDir = path.join(outDir, 'frames');
    fs.mkdirSync(framesDir, { recursive: true });

    const asksOut = [];
    const layoutFrames = [];
    const measurements = { spot: spec.folder, title: spec.title, device: stage.device, asks: {} };
    const askCamerasForTopDown = [];
    const kit = await stage.page.evaluate(() => window.__layout.kit);
    let missed = 0;

    for (const ask of spec.asks) {
        const {reaches,active} = spec.fixed ? measure(ask, kit) : {};
        const stand = active ? {...active.stand, pose: active.kind, side: active.side, contact: active.id} : ask.boy;
        const res = await stage.page.evaluate((a) => window.__layout.setupAsk(a), {
            worldPieces: ask.worldPieces ?? spec.worldPieces ?? [],
            mood: ask.mood ?? spec.mood ?? 'day',
            fixed: spec.fixed,
            gate: ask.gate,
            boy: stand,
            contact: active,
            reaches,
            props: ask.props,
            gearlings: ask.gearlings,
            extras: ask.extras,
            hideWorldNodes: ask.hideWorldNodes ?? spec.hideWorldNodes ?? [],
            camera: ask.camera,
            cameras: ask.cameras,
            targets: ask.targets,
        });
        if (spec.fixed) {
            res.reaches = reaches;
            missed += reaches.filter(r => !r.pass).length;
        }
        const pngBuf = await stage.page.screenshot({ type: 'png' });
        const frameRel = `frames/${ask.id}.jpg`;
        const frameAbs = path.join(outDir, frameRel);
        await sharp(pngBuf).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(frameAbs);

        if (ask.camera) askCamerasForTopDown.push({ ...ask.camera, label: ask.camLabel || ask.id });
        else if (ask.cameras) {
            ask.cameras.forEach((c, i) => askCamerasForTopDown.push({ ...c, label: c.label || `${ask.id}.${i + 1}` }));
        }

        const captionCover = ask.captionCover || { left: 192, top: 950, right: 1728, bottom: 1080 };
        const safeBox = ask.safe || { left: 0.03, top: 0.04, right: 0.97, bottom: 0.88 };

        asksOut.push({
            id: ask.id,
            title: ask.title,
            beat: ask.beat,
            frame: frameRel,
            caption: ask.caption,
            camera: ask.cameras ? { dual: ask.cameras } : ask.camera,
            safe: safeBox,
            boy: stand ? {yaw:0, pose:'stand', ...stand} : null,
            ...(spec.fixed ? {
                gate: ask.gate,
                targets: ask.targets.map(({stand, ...t}) => t),
                props: ask.props || [],
                extras: ask.extras || [],
                worldPieces: ask.worldPieces ?? spec.worldPieces ?? [],
            } : {}),
            friends: spec.fixed ? ask.gearlings || [] : (ask.gearlings || []).map((g) => ({ id: g.id || g.slug, slug: g.slug, pos: g.pos, yaw: g.yaw || 0, folded: !!g.folded })),
            reaches: res.reaches,
            occlusions: res.occlusions,
        });

        layoutFrames.push({
            name: ask.id,
            picture: frameRel,
            things: res.projected,
            covers: { caption: captionCover, ...(ask.extraCovers || {}) },
            safe: safeBox,
        });
        measurements.asks[ask.id] = res;
    }

    if (!spec.fixed) {
        // Top-down orthographic base render using the primary topDown ask scene
        const tdAskId = spec.topDown.fromAsk || spec.asks[0].id;
        const tdAsk = spec.asks.find((a) => a.id === tdAskId) || spec.asks[0];
        const tdSetup = await stage.page.evaluate((a) => window.__layout.setupAsk(a), {
            worldPieces: spec.topDown.worldPieces ?? tdAsk.worldPieces ?? spec.worldPieces ?? [],
            mood: 'day',
            boy: spec.topDown.boy !== undefined ? spec.topDown.boy : tdAsk.boy,
            props: spec.topDown.props ?? tdAsk.props,
            gearlings: spec.topDown.gearlings ?? tdAsk.gearlings,
            extras: spec.topDown.extras ?? tdAsk.extras,
            hideWorldNodes: spec.topDown.hideWorldNodes ?? [],
            camera: tdAsk.camera || (tdAsk.cameras && tdAsk.cameras[0]),
            targets: [],
        });
        const ortho = await stage.page.evaluate((td) => window.__layout.setOrthoTopDown(td), {
            center: spec.topDown.center,
            halfHeight: spec.topDown.halfHeight,
            y: spec.topDown.y ?? (spec.topDown.center[1] + 24),
            clipAboveY: spec.topDown.clipAboveY ?? null,
        });
        const tdPng = await stage.page.screenshot({ type: 'png' });
        const svg = buildTopDownSvg(ortho, { ...spec.topDown, boyYaw: tdAsk.boy?.yaw ?? 0 }, spec.title, askCamerasForTopDown, tdSetup.boy);
        await sharp(tdPng)
            .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
            .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
            .toFile(path.join(outDir, 'top-down.jpg'));
    }

    // Write asks.json, layout-check.json, measurements.json
    fs.writeFileSync(path.join(outDir, 'asks.json'), JSON.stringify({
        spot: spec.folder,
        title: spec.title,
        width: 1920,
        height: 1080,
        ...(spec.fixed ? {kit, plan: {zones:spec.topDown?.zones, route:spec.topDown?.route}} : {}),
        asks: asksOut,
    }, null, 2) + '\n');

    if (spec.fixed) await writeGuides(outDir);
    const checkPath = path.join(outDir, 'layout-check.json');
    fs.writeFileSync(checkPath, JSON.stringify({
        width: 1920,
        height: 1080,
        frames: layoutFrames,
    }, null, 2) + '\n');

    const spacingMode = spec.fixed ? 'all' : spec.checkSpacing || 'all';
    const pyArgs = ['-I', CHECK_LAYOUT_PY, checkPath, '--spacing', spacingMode, '--out', path.join(outDir, 'layout-check-report.json')];
    if (spec.checkCentre) pyArgs.push('--centre');
    const chk = spawnSync('/opt/homebrew/bin/python3', pyArgs, { encoding: 'utf8' });

    const occTotal = asksOut.reduce((s, a) => s + a.occlusions.length, 0);
    console.log(JSON.stringify({
        spot: spec.folder,
        frames: asksOut.map((a) => a.frame),
        checkExit: chk.status, missed,
        checkOut: (chk.stdout + chk.stderr).trim().slice(0, 600),
        occlusions: occTotal,
        reaches: asksOut.map((a) => ({ ask: a.id, rows: a.reaches.map((r) => `${r.id}:${r.dist3d}m(${r.status})`) })),
    }, null, 2));
    return { spot: spec.folder, checkExit: missed || chk.status, occlusions: occTotal, measurements };
}

async function main() {
    const args = process.argv.slice(2);
    const stage = await openStage();
    try {
        if (args[0] === '--probe') {
            const q = JSON.parse(args[1]);
            const hits = await stage.page.evaluate((x) => window.__layout.probeWorld(x), q);
            console.log(JSON.stringify(hits, null, 2));
            return;
        }
        let failures = 0;
        for (const p of args) {
            const r = await renderSpot(stage, p);
            if (r.checkExit !== 0) failures++;
        }
        const errs = await stage.page.evaluate(() => window.__layout.errors);
        if (errs.length || stage.consoleErrors.length || stage.outside.length || stage.missing.length) {
            failures++;
            console.error('STAGE DIAGNOSTICS:', JSON.stringify({ errs, consoleErrors: stage.consoleErrors, outside: stage.outside, missing: stage.missing }, null, 2));
        }
        process.exitCode = failures ? 1 : 0;
    } finally {
        await stage.browser.close();
        stage.server.close();
    }
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
