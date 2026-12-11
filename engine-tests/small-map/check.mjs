#!/usr/bin/env node
// The small map's measured checks, in one command:
//
//   node engine-tests/small-map/check.mjs --out DIR [--no-films] [--no-uncapped] [--only walk,cost,films,uncapped]
//
// It starts its own Vite on 127.0.0.1:5432 (AW_PORT changes the port) and headless Chromium (real WebGPU, no
// window), drives engine-tests/small-map/index.html through window.__smallMap, and stops both at the end. Into DIR
// it writes shots/ (pictures at 1024x768, 1180x820 and 1920x1080), films/ and logs/check.json with every number.
//
// What it measures, every frame of the scripted 20-second walk, at every size, in both turn modes:
//   star     the star's middle on the page against the place's world spot carried through the picture's own
//            transform (the browser's computed matrix, not the map's arithmetic): within 2 px; past the edge, the
//            way from the middle to the star against the way to the place: within 2 degrees
//   arrow    the arrow's turn (its computed transform) against the child's facing carried through the picture's
//            transform: within 2 degrees; and the arrow and the child's spot at the window's middle
//   steady   the map's box never moves; the picture sits where a child-centred map turned by the camera's way,
//            eased over 100 game ms, puts it, on 16 points round the rim (no motion but that one)
// On the drawn pictures (screenshots with the star or the arrow drawn and not drawn, inside the round window):
//   the star's middle within 2 px and the arrow's axis within 2 degrees of where the place and the facing are.
// Layout: tools/work-spots' check_frame_layout.py with the map (its rim point included, plus 8 px) as a cover over
//   the menu button, the caption line and the caption card at their biggest, the place name, the hint, the help
//   button, the touch stick, the jump button, the middle half of the picture and the child, at the three sizes and
//   two iPad portrait sizes; and the exact gaps.
// Cost: frame() timed in the page; the main thread's time a frame with the map told every tick against the map
//   gone (Chrome's own counters), bar 0.3 ms; and whole frames, uncapped, with the map against without it (every
//   stage, the GPU's included): alone and beside moving controls, bar 0.3 ms, and with the island, for information.
// Steadiness on screen: a 20-second film of the picture alone (north up, so it only slides) through the build-checks
//   skill's shake.py; and a camera that trembles 3 degrees a frame against the map's turn.
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { ROOT, startServer, launchChromium, watchPage } from '../../tools/small-map/serve.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const OUT = resolve(option('--out', join(ROOT, 'node_modules/.cache/small-map-check')));
const ONLY = option('--only', '');
/** --only walk,cost,films,uncapped runs just those parts (walk covers the pictures, the pixels and the layout). */
const want = (part) => !ONLY || ONLY.split(',').includes(part);
const FILMS = !flag('--no-films') && want('films');
const UNCAPPED = !flag('--no-uncapped') && want('uncapped');
for (const d of ['shots', 'logs', 'films']) mkdirSync(join(OUT, d), { recursive: true });

const PICTURE = JSON.parse(readFileSync(join(ROOT, 'art/ui/small-map/haven-map.json'), 'utf8'));
const LAYOUT_CHECK = join(homedir(), '.claude/skills/work-spots/scripts/check_frame_layout.py');
const SHAKE = join(homedir(), '.claude/skills/build-checks/scripts/shake.py');
const SHAKE_PY = join(homedir(), '.local/opt/coacd-1.0.14/bin/python');
const FFMPEG = '/opt/homebrew/bin/ffmpeg';

/** The sizes the job names (an iPad's two, a computer's), and two iPad portrait sizes for the layout. */
const SIZES = [
    { name: '1024x768', width: 1024, height: 768, dpr: 2, shots: true },
    { name: '1180x820', width: 1180, height: 820, dpr: 2, shots: true },
    { name: '1920x1080', width: 1920, height: 1080, dpr: 1, shots: true },
    // tall iPads: the walk and the layout, and a whole-screen picture at each moment to look at
    { name: '768x1024', width: 768, height: 1024, dpr: 2, shots: false, glance: true },
    { name: '820x1180', width: 820, height: 1180, dpr: 2, shots: false, glance: true }
];
/** Moments of the walk to picture (game seconds), and what each shows. */
const MOMENTS = [
    { at: 6.0, name: 'square-on-map', what: 'the square is the next place, on the map ahead' },
    { at: 10.0, name: 'windmill-past-edge', what: 'the windmill is the next place, past the edge: the star waits on the rim with the gold point' },
    { at: 13.5, name: 'no-place', what: 'no next place: no star' },
    { at: 16.5, name: 'bakery-on-map', what: 'the bakery is the next place, on the map to the right' }
];
const FRAME_MS = 1000 / 60;
const WALK_FRAMES = 1200;
const BAR = { starPx: 2, arrowDeg: 2, pinDeg: 2, pixelStarPx: 2, pixelArrowDeg: 2, gapPx: 8, costMs: 0.3, steadyPx: 0.5 };
/** The map's own sizes (src/core/small-map-math.ts). A pinned star is half size and sits inside the gold
 *  point by PIN_GAP px. The point's tip (4.6 units past the edge, plus half its 1.1 stroke) is what leaves the window. */
const RIM_PX = 4, STAR_BOX = 0.19, STAR_REACH = 11.6 / 24, PINNED_STAR = 0.5;
const TOWARD_BASE = 2.6, TOWARD_STROKE = 1.1, PIN_GAP = 3, POKE = (4.6 + 1.1 / 2) / 100;

const DEG = Math.PI / 180;
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
const r3 = (v) => Math.round(v * 1000) / 1000;
const stats = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? { n: s.length, max: r3(s[s.length - 1]), p95: r3(s[Math.floor(s.length * 0.95)]), median: r3(s[Math.floor(s.length / 2)]) } : { n: 0 };
};
const log = (...a) => console.log(...a);
const results = { started: new Date().toISOString(), out: OUT, picture: { west: PICTURE.west, east: PICTURE.east, north: PICTURE.north, south: PICTURE.south }, bars: BAR, sizes: {}, layout: {}, cost: {}, tremble: {}, films: {}, errors: [] };

// ------------------------------------------------------------------------------------------------ the geometry
/** From one measure: the page spot of a world point, through the picture's computed transform. */
function toScreen(m, x, z) {
    const su = m.img.w / (PICTURE.east - PICTURE.west), sv = m.img.h / (PICTURE.south - PICTURE.north);
    const u = (x - PICTURE.west) * su, v = (z - PICTURE.north) * sv;
    const [a, b, c, d, e, f] = m.img.m;
    return [m.win[0] + a * u + c * v + e, m.win[1] + b * u + d * v + f];
}
/** The way a world direction (a yaw) points on the page: degrees clockwise from up. */
function screenTurn(m, yaw) {
    const su = m.img.w / (PICTURE.east - PICTURE.west), sv = m.img.h / (PICTURE.south - PICTURE.north);
    const du = Math.sin(yaw * DEG) * su, dv = Math.cos(yaw * DEG) * sv;
    const [a, b, c, d] = m.img.m;
    return Math.atan2(a * du + c * dv, -(b * du + d * dv)) / DEG;
}
const middleOf = (m) => [m.win[0] + m.win[2] / 2, m.win[1] + m.win[3] / 2];
const edgeOf = (m) => m.win[2] / 2 - RIM_PX / 2;
const starReachPx = (size, scale) => size * STAR_BOX * scale * STAR_REACH;
/** Same ramp as drawnStar() in src/core/small-map-math.ts. */
function drawnOf(size, away) {
    const edge = size / 2 - RIM_PX / 2;
    const towardInner = (TOWARD_BASE + TOWARD_STROKE / 2) / 100 * size;
    const held = size / 2 - towardInner - PIN_GAP - starReachPx(size, PINNED_STAR);
    const fitted = edge - starReachPx(size, 1);
    if (!(away < edge)) return { radius: held, pinned: true };
    if (!(away > fitted)) return { radius: away, pinned: false };
    const t = (edge - away) / (edge - fitted);
    return { radius: held + (fitted - held) * t, pinned: false };
}
/** Where the star should be: the place through the transform, held inside the gold point when it lies past the brass. */
function starExpected(m) {
    if (!m.place) return null;
    const [cx, cy] = middleOf(m);
    const q = toScreen(m, m.place.pos[0], m.place.pos[2]);
    const dx = q[0] - cx, dy = q[1] - cy, away = Math.hypot(dx, dy), edge = edgeOf(m);
    const bearing = Math.atan2(dx, -dy) / DEG;
    const drawn = drawnOf(m.win[2], away);
    const k = away > 1e-6 ? drawn.radius / away : 0;
    return { spot: [cx + dx * k, cy + dy * k], pinned: drawn.pinned, bearing, away, edge, radius: drawn.radius };
}

/** Every frame's checks for one walk; `replay` carries the camera's way through the 100 ms ease. */
function judgeWalk(frames, mode, first) {
    const out = { frames: frames.length, star: [], pin: [], pinRadius: [], toward: [], arrow: [], arrowAt: [], child: [], turn: [], picture: [], box: 0, wrongShown: 0, pinnedFrames: 0, onMapFrames: 0 };
    let turn = mode === 'view' ? wrap(first.view - 180) : 0;
    const box0 = [...first.root, ...first.win];
    for (const m of frames) {
        const target = mode === 'view' ? wrap(m.view - 180) : 0;
        turn = wrap(turn + wrap(target - turn) * (1 - Math.exp(-FRAME_MS / 100)));
        const box = [...m.root, ...m.win];
        out.box = Math.max(out.box, ...box.map((v, i) => Math.abs(v - box0[i])));
        const [cx, cy] = middleOf(m);
        const c = toScreen(m, m.child.x, m.child.z);
        out.child.push(Math.hypot(c[0] - cx, c[1] - cy));
        out.arrowAt.push(Math.hypot(m.arrowAt[0] - cx, m.arrowAt[1] - cy));
        out.arrow.push(Math.abs(wrap(m.arrow - screenTurn(m, m.child.facing))));
        const rot = Math.atan2(m.img.m[1], m.img.m[0]) / DEG;
        out.turn.push(Math.abs(wrap(rot - turn)));
        // the picture against the ideal child-centred, eased map, on 16 points round the rim
        const s = m.win[2] / 2 / 48;
        let worst = 0;
        for (let k = 0; k < 16; k++) {
            const wx = m.child.x + 48 * Math.cos((k * Math.PI) / 8), wz = m.child.z + 48 * Math.sin((k * Math.PI) / 8);
            const u = (wx - m.child.x) * s, v = (wz - m.child.z) * s;
            const ideal = [cx + u * Math.cos(turn * DEG) - v * Math.sin(turn * DEG), cy + u * Math.sin(turn * DEG) + v * Math.cos(turn * DEG)];
            const got = toScreen(m, wx, wz);
            worst = Math.max(worst, Math.hypot(got[0] - ideal[0], got[1] - ideal[1]));
        }
        out.picture.push(worst);
        const e = starExpected(m);
        if ((e === null) !== (m.star === null)) out.wrongShown++;
        if (!e || !m.star) continue;
        if (Math.abs(e.away - e.edge) < 0.5) continue; // on the edge itself either way is right
        if (e.pinned !== (m.toward !== null)) out.wrongShown++;
        if (!e.pinned) {
            out.onMapFrames++;
            out.star.push(Math.hypot(m.star[0] - e.spot[0], m.star[1] - e.spot[1]));
        } else {
            out.pinnedFrames++;
            const got = Math.atan2(m.star[0] - cx, -(m.star[1] - cy)) / DEG;
            out.pin.push(Math.abs(wrap(got - e.bearing)));
            out.pinRadius.push(Math.abs(Math.hypot(m.star[0] - cx, m.star[1] - cy) - e.radius));
            if (m.toward !== null) out.toward.push(Math.abs(wrap(m.toward - e.bearing)));
        }
    }
    const summary = {
        frames: out.frames, onMapFrames: out.onMapFrames, pinnedFrames: out.pinnedFrames, wrongShown: out.wrongShown,
        boxMovedPx: r3(out.box),
        starPx: stats(out.star), pinDeg: stats(out.pin), pinRadiusPx: stats(out.pinRadius), towardDeg: stats(out.toward),
        arrowDeg: stats(out.arrow), arrowAtMiddlePx: stats(out.arrowAt), childAtMiddlePx: stats(out.child),
        turnVsEaseDeg: stats(out.turn), pictureVsIdealPx: stats(out.picture)
    };
    summary.pass = out.wrongShown === 0 && out.box === 0
        && (summary.starPx.max ?? 0) <= BAR.starPx && (summary.pinDeg.max ?? 0) <= BAR.pinDeg && (summary.towardDeg.max ?? 0) <= BAR.pinDeg
        && (summary.arrowDeg.max ?? 0) <= BAR.arrowDeg && summary.arrowAtMiddlePx.max <= BAR.steadyPx
        && summary.childAtMiddlePx.max <= BAR.steadyPx && summary.pictureVsIdealPx.max <= BAR.steadyPx;
    return summary;
}

// ------------------------------------------------------------------------------------------------ pixels
async function rawOf(buf) {
    const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
}
/** How much each pixel changed between two pictures, inside a circle (device pixels, from the clip's corner). */
function diffWeights(a, b, cx, cy, r) {
    const W = new Float32Array(a.w * a.h);
    for (let y = 0; y < a.h; y++) {
        for (let x = 0; x < a.w; x++) {
            if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > r) continue;
            const i = (y * a.w + x) * 3;
            const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
            if (d > 6) W[y * a.w + x] = d;
        }
    }
    return W;
}
function centroid(W, w, h) {
    let sx = 0, sy = 0, s = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = W[y * w + x];
        if (v) { sx += v * (x + 0.5); sy += v * (y + 0.5); s += v; }
    }
    return s ? [sx / s, sy / s, s] : null;
}
/** The arrow's axis from its drawn pixels: the line through the child's spot it is mirror-alike across, then which
 *  way along it the tip points: the arrowhead's wide back holds more of its ink, so the ink's middle lies behind
 *  the turning point. Degrees clockwise from up. */
function arrowAxis(W, w, h, cx, cy) {
    const pts = [];
    let top = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = W[y * w + x];
        if (v) { pts.push([x + 0.5 - cx, y + 0.5 - cy, v]); top = Math.max(top, v); }
    }
    const at = (x, y) => {
        const fx = x + cx - 0.5, fy = y + cy - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
        const g = (ii, jj) => (ii < 0 || jj < 0 || ii >= w || jj >= h ? 0 : W[jj * w + ii]);
        return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
    };
    const score = (deg) => {
        const ax = Math.sin(deg * DEG), ay = -Math.cos(deg * DEG);
        let s = 0;
        for (const [x, y, v] of pts) {
            const d = x * ax + y * ay;
            s += v * at(2 * d * ax - x, 2 * d * ay - y);
        }
        return s;
    };
    let best = 0, bestScore = -1;
    for (let d = 0; d < 180; d += 1) { const s = score(d); if (s > bestScore) { bestScore = s; best = d; } }
    for (let d = best - 1; d <= best + 1; d += 0.02) { const s = score(d); if (s > bestScore) { bestScore = s; best = d; } }
    const ax = Math.sin(best * DEG), ay = -Math.cos(best * DEG);
    let ink = 0, along = 0;
    for (const [x, y, v] of pts) {
        ink += v;
        along += v * (x * ax + y * ay);
    }
    return { deg: wrap(along > 0 ? best + 180 : best), points: pts.length, inkBehindPx: Math.abs(along / ink), top };
}

// ------------------------------------------------------------------------------------------------ the page
async function openPage(browser, size, query) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dpr });
    const page = await context.newPage();
    const watch = watchPage(page);
    await page.goto(`${server.origin}/engine-tests/small-map/index.html${query}`);
    await page.waitForFunction(() => window.__smallMap?.ready || window.__smallMap?.failed, null, { timeout: 300000 });
    const failed = await page.evaluate(() => window.__smallMap.failed);
    if (failed) throw new Error(`the test page failed: ${failed}`);
    return { page, context, watch };
}
const measure = (page) => page.evaluate(() => window.__smallMap.measure());
/** The map's fade is 160 ms. A timed round starts only once opacity is 0 or 1, so the fade is not in the cost. */
const mapSettled = (page) => page.waitForFunction(() => {
    const el = document.querySelector('.aw-small-map');
    if (!el) return false;
    const o = getComputedStyle(el).opacity;
    return o === '0' || o === '1';
}, null, { timeout: 3000 });
const runTo = async (page, seconds, frames) => {
    const now = await page.evaluate(() => window.__smallMap.measure().t);
    const n = Math.max(0, Math.round((seconds - now) * 60));
    if (n > 0) frames.push(...(await page.evaluate(([k, ms]) => window.__smallMap.run(k, ms, true), [n, FRAME_MS])));
};
/** The map's box on the page, with room for the rim point, in CSS pixels (whole pixels, inside the page). */
async function mapClip(page, size) {
    const m = await measure(page);
    const pad = Math.ceil(m.root[2] * POKE) + 4;
    const x = Math.max(0, Math.floor(m.root[0] - pad)), y = Math.max(0, Math.floor(m.root[1] - pad));
    const right = Math.min(size.width, Math.ceil(m.root[0] + m.root[2] + pad)), bottom = Math.min(size.height, Math.ceil(m.root[1] + m.root[3] + pad));
    return { x, y, width: right - x, height: bottom - y };
}
/** A picture of the page as drawn: two animation frames first, so the browser has drawn the last change (a picture
 *  taken straight after a change can catch a still picture drawn two slightly different ways in turn, which looks
 *  like shimmer that isn't on the page). */
async function shot(page, path, clip) {
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    return page.screenshot({ path, clip, animations: 'disabled', caret: 'hide', scale: 'device' });
}

/** The star and the arrow measured on the drawn picture, at the moment the page is at. */
async function pixelChecks(page, size, clip, name) {
    const m = await measure(page);
    const k = size.dpr;
    const [mx, my] = middleOf(m);
    const cx = (mx - clip.x) * k, cy = (my - clip.y) * k, r = (m.win[2] / 2) * k - 1;
    const out = { at: r3(m.t) };
    const both = await rawOf(await shot(page, undefined, clip));
    const e = starExpected(m);
    if (e) {
        await page.evaluate(() => window.__smallMap.show({ star: false }));
        const noStar = await rawOf(await shot(page, undefined, clip));
        await page.evaluate(() => window.__smallMap.show({ star: true }));
        // the star stays inside the window; the gold point is what leaves it, and the crop already includes that
        const past = 4 * k;
        const c = centroid(diffWeights(both, noStar, cx, cy, r + past), both.w, both.h);
        const want = [(e.spot[0] - clip.x) * k, (e.spot[1] - clip.y) * k];
        out.star = c ? { pinned: e.pinned, errorPx: r3(Math.hypot(c[0] - want[0], c[1] - want[1]) / k), pass: Math.hypot(c[0] - want[0], c[1] - want[1]) / k <= BAR.pixelStarPx } : { missing: true, pass: false };
    }
    await page.evaluate(() => window.__smallMap.show({ arrow: false }));
    const noArrow = await rawOf(await shot(page, undefined, clip));
    await page.evaluate(() => window.__smallMap.show({ arrow: true }));
    const W = diffWeights(both, noArrow, cx, cy, r);
    const axis = arrowAxis(W, both.w, both.h, cx, cy);
    const want = screenTurn(m, m.child.facing);
    out.arrow = { drawnDeg: r3(axis.deg), facingOnMapDeg: r3(want), errorDeg: r3(Math.abs(wrap(axis.deg - want))), points: axis.points };
    out.arrow.pass = out.arrow.errorDeg <= BAR.pixelArrowDeg;
    log(`  pixels ${name}: star ${out.star ? `${out.star.errorPx} px` : '-'}, arrow ${out.arrow.errorDeg} deg`);
    return out;
}

// ------------------------------------------------------------------------------------------------ the run
const server = await startServer();
log(`server ${server.origin} (pid ${server.pid})`);
const browser = await launchChromium();
const layoutFrames = [];
const gaps = [];
try {
    for (const size of want('walk') ? SIZES : []) {
        log(`\n${size.name} at ${size.dpr}x`);
        const entry = (results.sizes[size.name] = { width: size.width, height: size.height, dpr: size.dpr, modes: {}, pixels: {}, shots: [] });
        const dir = join(OUT, 'shots', size.name);
        mkdirSync(dir, { recursive: true });
        for (const mode of ['view', 'north']) {
            const { page, context, watch } = await openPage(browser, size, mode === 'north' ? '?turn=north' : '');
            const info = await page.evaluate(() => window.__smallMap.info);
            if (mode === 'view') entry.info = info;
            const first = await measure(page);
            const frames = [];
            for (const moment of MOMENTS) {
                await runTo(page, moment.at, frames);
                const wantShots = size.shots && (mode === 'view' || moment.at === 6.0 || moment.at === 10.0);
                const wantLayout = mode === 'view';
                if (!wantShots && !wantLayout) continue;
                await page.evaluate(() => window.__smallMap.settle(8));
                for (const hud of wantLayout ? ['morning', 'card'] : ['morning']) {
                    await page.evaluate((h) => window.__smallMap.hud(h), hud);
                    if (wantLayout) {
                        const l = await page.evaluate((g) => window.__smallMap.layout(g), BAR.gapPx);
                        layoutFrames.push({ name: `${size.name} ${moment.name} ${hud}`, picture: wantShots && hud === 'morning' ? `${size.name}/${moment.name}.png` : `(${hud} controls, no picture kept)`, things: l.things, covers: l.covers, circle: l.circle, size: size.name });
                    }
                    if (size.glance && mode === 'view' && hud === 'morning') {
                        await shot(page, join(dir, `${moment.name}.png`));
                        entry.shots.push({ file: `${size.name}/${moment.name}.png`, mode, hud, at: moment.at, what: moment.what });
                    }
                    if (wantShots && (hud === 'morning' || moment.at === 6.0)) {
                        const base = mode === 'north' ? `north-${moment.name}` : hud === 'card' ? `${moment.name}-caption-card` : moment.name;
                        await shot(page, join(dir, `${base}.png`));
                        const clip = await mapClip(page, size);
                        const crop = await shot(page, undefined, clip);
                        await sharp(crop).resize({ width: Math.round(clip.width * 2 * (2 / size.dpr)), kernel: 'lanczos3' }).png().toFile(join(dir, `${base}-map.png`));
                        entry.shots.push({ file: `${size.name}/${base}.png`, crop: `${size.name}/${base}-map.png`, mode, hud, at: moment.at, what: moment.what });
                    }
                }
                await page.evaluate(() => window.__smallMap.hud('morning'));
                if (size.shots && mode === 'view') {
                    entry.pixels[moment.name] = await pixelChecks(page, size, await mapClip(page, size), moment.name);
                }
            }
            if (size.shots && mode === 'view') {
                // a task's close view: the scene hides the map
                await page.evaluate(() => window.__smallMap.setHidden(true));
                await page.evaluate(() => window.__smallMap.settle(4));
                await shot(page, join(dir, 'hidden-for-close-view.png'));
                entry.shots.push({ file: `${size.name}/hidden-for-close-view.png`, mode, at: 16.5, what: 'the scene hid the map for a close view' });
                await page.evaluate(() => window.__smallMap.setHidden(false));
            }
            await runTo(page, 20, frames);
            entry.modes[mode] = judgeWalk(frames, mode, first);
            entry.modes[mode].pageErrors = watch.pageErrors.length + watch.consoleErrors.length + watch.failed.length;
            entry.modes[mode].errors = [...watch.pageErrors, ...watch.consoleErrors, ...watch.failed].slice(0, 5);
            writeFileSync(join(OUT, 'logs', `frames-${size.name}-${mode}.json`), JSON.stringify(frames));
            const s = entry.modes[mode];
            log(`  ${mode}: star max ${s.starPx.max ?? '-'} px (${s.onMapFrames} frames), past edge ${s.pinDeg.max ?? '-'} deg (${s.pinnedFrames}), arrow max ${s.arrowDeg.max} deg, picture vs ideal ${s.pictureVsIdealPx.max} px, box moved ${s.boxMovedPx} px, errors ${s.pageErrors} -> ${s.pass ? 'pass' : 'FAIL'}`);
            await context.close();
        }
    }

    // ---- the layout, through the work-spots checker, and the exact gaps
    const bySize = {};
    for (const f of layoutFrames) (bySize[f.size] ??= []).push(f);
    for (const [name, frames] of Object.entries(bySize)) {
        const size = SIZES.find((s) => s.name === name);
        const file = join(OUT, 'logs', `layout-${name}.json`);
        writeFileSync(file, JSON.stringify({ width: size.width, height: size.height, frames: frames.map(({ name: n, picture, things, covers }) => ({ name: n, picture, things, covers })) }, null, 1));
        const entry = { file, frames: frames.length };
        if (existsSync(LAYOUT_CHECK)) {
            const report = join(OUT, 'logs', `layout-${name}-report.json`);
            const run = spawnSync('/opt/homebrew/bin/python3', ['-I', LAYOUT_CHECK, file, '--out', report, '--spacing', 'off'], { encoding: 'utf8' });
            entry.exit = run.status;
            entry.summary = (run.stdout || '').trim().split('\n').slice(-6).join('\n');
            entry.report = report;
        } else entry.exit = 'not run: check_frame_layout.py is missing';
        // exact gaps between the map's circle (with its rim point, without the 8 px) and each thing
        let worst = { gap: Infinity };
        for (const f of frames) {
            const map = f.circle;
            const r = map.r - BAR.gapPx;
            for (const [id, t] of Object.entries(f.things)) {
                if (!t) continue;
                let gap;
                if ('r' in t) gap = Math.hypot(t.x - map.x, t.y - map.y) - t.r - r;
                else {
                    const dx = Math.max(t.left - map.x, 0, map.x - t.right), dy = Math.max(t.top - map.y, 0, map.y - t.bottom);
                    gap = Math.hypot(dx, dy) - r;
                }
                gaps.push({ size: name, frame: f.name, thing: id, gap: r3(gap) });
                if (gap < worst.gap) worst = { gap: r3(gap), thing: id, frame: f.name };
            }
            // the map itself inside the page
            if (map.x - r < 0 || map.y - r < 0 || map.x + r > size.width || map.y + r > size.height) entry.mapOffPage = (entry.mapOffPage ?? 0) + 1;
        }
        entry.closest = worst;
        entry.pass = entry.exit === 0 && worst.gap >= BAR.gapPx && !entry.mapOffPage;
        results.layout[name] = entry;
        log(`layout ${name}: checker exit ${entry.exit}, closest ${worst.gap} px (${worst.thing}, ${worst.frame}) -> ${entry.pass ? 'pass' : 'FAIL'}`);
    }
    writeFileSync(join(OUT, 'logs', 'layout-gaps.json'), JSON.stringify(gaps, null, 1));

    // ---- cost: frame() in the page, and the main thread with the map against without it
    if (want('cost')) {
        const size = SIZES[1];
        const { page, context } = await openPage(browser, size, '?world=0');
        await page.evaluate(() => window.__smallMap.run(60, 1000 / 60, false));
        const plain = await page.evaluate(() => window.__smallMap.cost(20000, false));
        const styled = await page.evaluate(() => window.__smallMap.cost(5000, true));
        const cdp = await context.newCDPSession(page);
        await cdp.send('Performance.enable');
        const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
        // still: nothing else on the page changes, so the map also pays the browser's own cost of running its
        // style and compositing steps at all; busy: the touch stick's thumb moves every frame as well, as the
        // morning scene's tap rings and stick do while the child plays, so only the map's own share is extra
        const rounds = [];
        for (let i = 0; i < 6; i++) {
            for (const busy of [false, true]) {
                for (const on of [true, false]) {
                    await page.evaluate((o) => window.__smallMap.attach(o), on);
                    await mapSettled(page);
                    await page.evaluate((b) => window.__smallMap.loop(30, true, b), busy);
                    const a = await metric();
                    const r = await page.evaluate((b) => window.__smallMap.loop(600, true, b), busy);
                    const b = await metric();
                    const per = (k) => ((b[k] - a[k]) / r.frames) * (k.endsWith('Duration') ? 1000 : 1);
                    rounds.push({ busy, on, frames: r.frames, taskMs: per('TaskDuration'), scriptMs: per('ScriptDuration'), styleMs: per('RecalcStyleDuration'), layoutMs: per('LayoutDuration'), layouts: per('LayoutCount'), styles: per('RecalcStyleCount') });
                }
            }
        }
        await page.evaluate(() => window.__smallMap.attach(true));
        const keys = ['taskMs', 'scriptMs', 'styleMs', 'layoutMs', 'layouts', 'styles'];
        const side = (busy) => {
            const med = (on, k) => stats(rounds.filter((x) => x.busy === busy && x.on === on).map((x) => x[k])).median;
            const withMap = Object.fromEntries(keys.map((k) => [k, med(true, k)]));
            const without = Object.fromEntries(keys.map((k) => [k, med(false, k)]));
            const extra = Object.fromEntries(keys.map((k) => [k, r3(withMap[k] - without[k])]));
            return { withMap, without, extra };
        };
        const still = side(false), busy = side(true);
        results.cost = {
            page: `${size.name} at ${size.dpr}x, no 3D (?world=0), 6 rounds of 600 frames each way, medians`,
            frameCallUs: r3(plain.usPerCall), frameCallWithStyleUs: r3(styled.usPerCall),
            mainThreadPerFrame: { still, busy, rounds },
            pass: still.extra.taskMs >= 0 && still.extra.taskMs <= BAR.costMs
                && busy.extra.taskMs >= 0 && busy.extra.taskMs <= BAR.costMs
                && still.withMap.layouts <= still.without.layouts + 0.001
        };
        log(`cost: frame() ${results.cost.frameCallUs} us, with its style ${results.cost.frameCallWithStyleUs} us; main thread extra a frame: ${still.extra.taskMs} ms on a still page (${still.withMap.taskMs} vs ${still.without.taskMs}), ${busy.extra.taskMs} ms on a busy one (${busy.withMap.taskMs} vs ${busy.without.taskMs}); layouts a frame ${still.withMap.layouts} -> ${results.cost.pass ? 'pass' : 'FAIL'}`);

        // a camera that trembles: up to 3 degrees of noise each frame on the camera's way
        const t = await page.evaluate(() => window.__smallMap.tremble(600, 3));
        const step = (xs) => xs.slice(1).map((v, i) => Math.abs(wrap(v - xs[i])));
        const input = step(t.map((x) => x.input - 180)), output = step(t.map((x) => x.turn));
        results.tremble = { frames: t.length, noiseDeg: 3, cameraStepDeg: stats(input), mapTurnStepDeg: stats(output) };
        log(`tremble: the camera's way jumps up to ${results.tremble.cameraStepDeg.max} deg a frame; the map turns at most ${results.tremble.mapTurnStepDeg.max} deg a frame`);
        await context.close();
    }

    // ---- films of the map alone (no 3D), for looking and for shake.py
    if (FILMS) {
        const size = SIZES[1];
        const film = async (name, query, parts, inner) => {
            const { page, context } = await openPage(browser, size, query);
            await page.evaluate((p) => window.__smallMap.show(p), parts);
            let clip = await mapClip(page, size);
            if (inner) {
                const m = await measure(page);
                const side = Math.floor(m.win[2] * 0.66 / 2) * 2, [cx, cy] = middleOf(m);
                clip = { x: Math.round(cx - side / 2), y: Math.round(cy - side / 2), width: side, height: side };
            }
            const path = join(OUT, 'films', `${name}.mp4`);
            const codec = inner ? ['-c:v', 'libx264', '-qp', '0', '-pix_fmt', 'yuv444p'] : ['-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p'];
            const ff = spawn(FFMPEG, ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', '60', '-i', '-', ...codec, '-r', '60', path], { stdio: ['pipe', 'inherit', 'inherit'] });
            const done = new Promise((ok, bad) => ff.on('close', (code) => (code === 0 ? ok() : bad(new Error(`ffmpeg ${code}`)))));
            for (let i = 0; i < WALK_FRAMES; i++) {
                await page.evaluate((ms) => window.__smallMap.run(1, ms, false), FRAME_MS);
                const png = await shot(page, undefined, clip);
                if (!ff.stdin.write(png)) await new Promise((ok) => ff.stdin.once('drain', ok));
            }
            ff.stdin.end();
            await done;
            await context.close();
            return path;
        };
        const still = await film('map-alone-north-shake', '?world=0&hud=0&turn=north', { star: false, arrow: false, toward: false, rim: false }, true);
        results.films.shake = { film: still, what: 'the picture alone, north up (it only slides), inside the round window, 20 s at 60 frames a second' };
        if (existsSync(SHAKE) && existsSync(SHAKE_PY)) {
            const run = spawnSync(SHAKE_PY, ['-I', SHAKE, still, '--json'], { encoding: 'utf8' });
            results.films.shake.exit = run.status;
            try { results.films.shake.report = JSON.parse(run.stdout); } catch { results.films.shake.report = (run.stdout || run.stderr).slice(0, 2000); }
            log(`shake.py on the picture alone: exit ${run.status}`);
        } else results.films.shake.exit = 'not run: shake.py is missing';
        results.films.view = { film: await film('map-view-up', '?world=0&hud=0', {}, false), what: 'the map as drawn, the camera\'s way up, 20 s' };
        results.films.north = { film: await film('map-north-up', '?world=0&hud=0&turn=north', {}, false), what: 'the map as drawn, north up, 20 s' };
        log('films written');
    }

    // ---- whole frames, uncapped (no vsync, no frame cap), with the map against without it. On ?world=0 the page
    // does not draw the island, so a frame there times the map's script and style, not a GPU present. The withIsland
    // pair does draw the island; its extra time is written down and is not part of the pass, because the island's
    // own time swamps the map's. Rounds go with, without, without, with (five times), and each round with the map
    // is set against the round without it beside it. Each attach waits out the map's fade first, so a timed round
    // never includes it and the extra time is not driven below zero by a fade that is still running.
    if (UNCAPPED) {
        const fast = await launchChromium({ uncapped: true });
        try {
            const size = SIZES[1];
            const paired = async (page, frames, busy) => {
                await page.evaluate((b) => window.__smallMap.loop(240, true, b), busy);
                const rounds = [];
                for (let i = 0; i < 5; i++) {
                    for (const on of [true, false, false, true]) {
                        await page.evaluate((o) => window.__smallMap.attach(o), on);
                        await mapSettled(page);
                        await page.evaluate((b) => window.__smallMap.loop(60, true, b), busy);
                        const r = await page.evaluate(([n, b]) => window.__smallMap.loop(n, true, b), [frames, busy]);
                        rounds.push({ on, msPerFrame: r3(r.ms / r.frames) });
                    }
                }
                const pairs = [];
                rounds.forEach((x, i) => {
                    if (!x.on) return;
                    const beside = [rounds[i - 1], rounds[i + 1]].filter((y) => y && !y.on);
                    if (beside.length) pairs.push(r3(x.msPerFrame - beside.reduce((a, y) => a + y.msPerFrame, 0) / beside.length));
                });
                const med = (on) => stats(rounds.filter((x) => x.on === on).map((x) => x.msPerFrame)).median;
                return { withMapMs: med(true), withoutMs: med(false), extraMs: stats(pairs).median,
                    extraRangeMs: [r3(Math.min(...pairs)), r3(Math.max(...pairs))], pairs, rounds, framesPerRound: frames };
            };
            const pages = [
                ['alone', '?world=0&hud=0', 1000, false, 'no island and no controls: the map is all that changes, so a frame is the map\'s whole cost'],
                ['besideControls', '?world=0', 1000, true, 'no island, the touch stick moving every frame (the browser makes a new frame anyway)'],
                ['withIsland', '', 400, false, 'the island drawn every frame (WebGPU); for information, as the island\'s own time swamps the map\'s']
            ];
            const whole = {};
            for (const [key, query, frames, busy, what] of pages) {
                const { page, context, watch } = await openPage(fast, size, query);
                whole[key] = { page: `${size.name} at ${size.dpr}x, ${what}`, ...(await paired(page, frames, busy)),
                    errors: watch.pageErrors.length + watch.consoleErrors.length + watch.failed.length };
                const w = whole[key];
                log(`whole frames, ${key}: with the map ${w.withMapMs} ms, without ${w.withoutMs} ms (medians); with against without beside it: ${w.extraMs} ms extra (median of ${w.pairs.length}; from ${w.extraRangeMs[0]} to ${w.extraRangeMs[1]})`);
                await context.close();
            }
            whole.pass = whole.alone.extraMs >= 0 && whole.alone.extraMs <= BAR.costMs
                && whole.besideControls.extraMs >= 0 && whole.besideControls.extraMs <= BAR.costMs
                && whole.alone.errors === 0 && whole.besideControls.errors === 0 && whole.withIsland.errors === 0;
            results.cost.wholeFrames = whole;
            log(`whole frames -> ${whole.pass ? 'pass' : 'FAIL'}`);
        } finally {
            await fast.close();
        }
    }
} catch (err) {
    results.errors.push(String(err?.stack ?? err));
    console.error(err);
} finally {
    await browser.close();
    server.stop();
}

// ------------------------------------------------------------------------------------------------ the verdict
const verdict = [];
for (const [name, s] of Object.entries(results.sizes)) {
    for (const [mode, w] of Object.entries(s.modes)) verdict.push([`walk ${name} ${mode}`, w.pass]);
    for (const [moment, p] of Object.entries(s.pixels)) {
        if (p.star) verdict.push([`drawn star ${name} ${moment}`, p.star.pass]);
        verdict.push([`drawn arrow ${name} ${moment}`, p.arrow.pass]);
    }
}
for (const [name, l] of Object.entries(results.layout)) verdict.push([`layout ${name}`, l.pass]);
if (want('cost')) verdict.push(['cost', results.cost.pass === true]);
if (FILMS) verdict.push(['shake.py, picture alone', results.films.shake?.exit === 0]);
if (UNCAPPED) verdict.push(['whole frames', results.cost.wholeFrames?.pass === true]);
verdict.push(['no errors', results.errors.length === 0]);
results.verdict = Object.fromEntries(verdict);
results.pass = verdict.every(([, ok]) => ok);
results.finished = new Date().toISOString();
writeFileSync(join(OUT, 'logs', 'check.json'), JSON.stringify(results, null, 1));
log(`\n${verdict.filter(([, ok]) => !ok).map(([k]) => `FAIL ${k}`).join('\n') || 'every check passed'}`);
log(`numbers: ${join(OUT, 'logs', 'check.json')}`);
process.exit(results.pass ? 0 : 1);
