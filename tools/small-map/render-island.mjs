#!/usr/bin/env node
// The small map's island picture, made from the game's own island in one command:
//
//   node tools/small-map/render-island.mjs [--preview DIR]
//
// Run it again whenever the island changes. It starts this checkout's dev server on 127.0.0.1:5432 (AW_PORT names
// another port; the port must be free), opens engine-tests/small-map/render.html in headless Chromium on the Mac's
// GPU, and draws the island from straight above with the game's own stage, sun, sky light, tone and grade at
// midday (render.ts says what it leaves out and why). It draws the island twice, on black and on white, and works
// out each pixel's see-through amount from the two, so the island's edge blends into whatever the map puts behind
// it. Then it draws white discs at known world spots and finds them in the picture, to prove where the world lands
// in it. Last, a thin dark rim and a soft shadow round the island's edge, so the island's outline reads at a glance
// on the map's sky. It writes:
//   art/ui/small-map/haven-map.webp    the picture (north up, east right)
//   art/ui/small-map/haven-map.json    where the picture sits in the world, what it was made from, the spot check
// With --preview DIR it also saves the raw renders, the spot check and the picture on the map's sky, for looking.
// With --also /a.glb,/b.glb it draws more models too (served paths, in the world's frame): pieces the island
// gets later that the morning scene doesn't load yet.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, launchChromium, startServer, watchPage } from './serve.mjs';

// ---------------------------------------------------------------------------------------------- the picture's frame
/** World metres: the middle of the picture and half its width. It spans x -145..55 and z -115..85: the whole
 *  built world (layout.json built_world: x -127..34.4, z -104.2..72), the islet off the east coast and a margin. */
const FRAME = { x: -45, z: -15, half: 100 };
const SIZE = 1200;          // the picture's pixels a side: 6 a metre (the map shows at most about 2.6 CSS px a metre)
const SUPER = 2;            // drawn at twice the size and shrunk, for clean edges
const RIM = { px: 5, ink: [42, 32, 25], opacity: 0.82 };       // the caption card's ink (#2A2019), about 2 CSS px wide
const SHADOW = { sigma: 7, opacity: 0.28 };                     // a soft shade all round (the map turns, so no offset)
/** The sky colour the map shows round the island (src/ui/small-map.css uses the same), for the preview only. */
const SKY = [164, 190, 211];

/** Spots for the check: the layout's places (layout.json places) and the picture's four corners, 10 m in. */
const SPOTS = [
    ['roost', 0.9, -0.3], ['bakery', -22.2, 0.7], ['square', -64, 11.5], ['clock-tower', -83.4, 7.2],
    ['map-room', -63, 30.4], ['windmill', -85.3, -51.4], ['dock', 27.8, 14.1], ['way-in', 15.9, 13],
    ['north-west', -135, -105], ['north-east', 45, -105], ['south-west', -135, 75], ['south-east', 45, 75]
];

const args = process.argv.slice(2);
const previewDir = args.includes('--preview') ? path.resolve(args[args.indexOf('--preview') + 1]) : null;
const also = args.includes('--also') ? args[args.indexOf('--also') + 1].split(',').map((s) => s.trim()).filter(Boolean) : [];
for (const url of also) if (!url.startsWith('/')) throw new Error(`--also takes served paths that start with /, not ${url}`);
const OUT = path.join(ROOT, 'art', 'ui', 'small-map');

const west = FRAME.x - FRAME.half, east = FRAME.x + FRAME.half, north = FRAME.z - FRAME.half, south = FRAME.z + FRAME.half;
/** A world point's spot in a picture `size` pixels wide (pixel centres at i + 0.5). */
const spotOf = (x, z, size) => [((x - west) / (east - west)) * size, ((z - north) / (south - north)) * size];
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const round = (v, d = 3) => Math.round(v * 10 ** d) / 10 ** d;

// ------------------------------------------------------------------------------------------------- picture maths
/** The mean colour of the four corner patches (16 px a side): what the background became after tone and grade. */
function corners(px, w, h) {
    const sum = [0, 0, 0];
    let n = 0;
    for (const [cx, cy] of [[0, 0], [w - 16, 0], [0, h - 16], [w - 16, h - 16]]) {
        for (let y = cy; y < cy + 16; y++) for (let x = cx; x < cx + 16; x++) {
            const i = (y * w + x) * 4;
            sum[0] += px[i]; sum[1] += px[i + 1]; sum[2] += px[i + 2];
            n++;
        }
    }
    return sum.map((s) => s / n);
}

/** From the same picture on two backgrounds: each pixel's colour and how solid it is (straight alpha). */
function matte(black, white, w, h) {
    const b0 = corners(black, w, h), b1 = corners(white, w, h);
    const span = b1.map((v, c) => v - b0[c]);
    if (span.some((d) => d < 40)) throw new Error(`the two backgrounds came out too alike (${b0} and ${b1})`);
    const out = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h * 4; i += 4) {
        let a = 0;
        for (let c = 0; c < 3; c++) a += 1 - (white[i + c] - black[i + c]) / span[c];
        a = Math.max(0, Math.min(1, a / 3));
        for (let c = 0; c < 3; c++) {
            out[i + c] = a > 1 / 255 ? Math.max(0, Math.min(255, Math.round((black[i + c] - (1 - a) * b0[c]) / a))) : 0;
        }
        out[i + 3] = Math.round(a * 255);
    }
    return { rgba: out, backgrounds: { black: b0.map((v) => round(v, 1)), white: b1.map((v) => round(v, 1)) } };
}

/** Bright blobs in a picture: their light-weighted middles (pixel centres at i + 0.5). */
function blobs(px, w, h, floor = 96) {
    const lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) lum[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3;
    const seen = new Uint8Array(w * h);
    const found = [];
    for (let start = 0; start < w * h; start++) {
        if (seen[start] || lum[start] < floor) continue;
        let sx = 0, sy = 0, sw = 0, n = 0;
        const stack = [start];
        seen[start] = 1;
        while (stack.length) {
            const i = stack.pop();
            const x = i % w, y = (i - x) / w, v = lum[i];
            sx += (x + 0.5) * v; sy += (y + 0.5) * v; sw += v; n++;
            for (const j of [i - 1, i + 1, i - w, i + w]) {
                if (j < 0 || j >= w * h || seen[j] || lum[j] < floor / 4) continue;
                if (Math.abs((j % w) - x) > 1) continue;
                seen[j] = 1;
                stack.push(j);
            }
        }
        if (n >= 20) found.push({ x: sx / sw, y: sy / sw, n });
    }
    return found;
}

/** 1 for the see-through pixels joined to the picture's edge (the sky round the island), 0 elsewhere: holes
 *  inside the island (open building plots) stay 0, so the rim and the shade go round the coast only. */
function outsideOf(alpha, w, h, limit = 0.5) {
    const out = new Float32Array(w * h);
    const stack = [];
    const push = (i) => { if (!out[i] && alpha[i] < limit) { out[i] = 1; stack.push(i); } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (stack.length) {
        const i = stack.pop();
        const x = i % w;
        if (x > 0) push(i - 1);
        if (x < w - 1) push(i + 1);
        if (i >= w) push(i - w);
        if (i < w * (h - 1)) push(i + w);
    }
    return out;
}

/** A one-channel picture grown by a disc of `r` pixels (each pixel the most of its disc). sharp's own dilate
 *  treats black as the shape and answers in three channels, so this is done here. */
function grow(mask, w, h, r) {
    const out = new Float32Array(w * h);
    const offsets = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + r) offsets.push([dx, dy]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let m = 0;
        for (const [dx, dy] of offsets) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            const v = mask[yy * w + xx];
            if (v > m) m = v;
        }
        out[y * w + x] = m;
    }
    return out;
}

/** A one-channel picture blurred with a Gaussian of `sigma` pixels (rows, then columns). */
function soften(mask, w, h, sigma) {
    const r = Math.ceil(sigma * 3), k = [];
    let sum = 0;
    for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); sum += v; }
    for (let i = 0; i < k.length; i++) k[i] /= sum;
    const pass = (src, horizontal) => {
        const dst = new Float32Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            let acc = 0;
            for (let i = -r; i <= r; i++) {
                const xx = horizontal ? Math.max(0, Math.min(w - 1, x + i)) : x;
                const yy = horizontal ? y : Math.max(0, Math.min(h - 1, y + i));
                acc += src[yy * w + xx] * k[i + r];
            }
            dst[y * w + x] = acc;
        }
        return dst;
    };
    return pass(pass(mask, true), false);
}

/** Interior holes (a missing piece: alpha under a half, and not the sky outside the coast) take the ground colour
 *  beside them. Each pass grows that fill by one pixel. Anything still open after 400 passes throws. */
function fillHoles(px, alpha, outside, size) {
    const n = size * size;
    const hole = [];
    const pending = new Uint8Array(n);
    for (let p = 0; p < n; p++) {
        if (alpha[p] < 0.5 && outside[p] === 0) {
            hole.push(p);
            pending[p] = 1;
        }
    }
    let left = hole.length;
    for (let pass = 0; pass < 400 && left > 0; pass++) {
        const ready = [];
        for (const p of hole) {
            if (!pending[p]) continue;
            const x = p % size;
            let r = 0, g = 0, b = 0, k = 0;
            const near = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            for (const [dx, dy] of near) {
                const nx = x + dx, ny = ((p / size) | 0) + dy;
                if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
                const q = ny * size + nx;
                if (alpha[q] < 0.5) continue;
                const i = q * 4;
                r += px[i]; g += px[i + 1]; b += px[i + 2]; k++;
            }
            if (k) ready.push([p, Math.round(r / k), Math.round(g / k), Math.round(b / k)]);
        }
        if (!ready.length) break;
        for (const [p, r, g, b] of ready) {
            const i = p * 4;
            px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255;
            alpha[p] = 1;
            pending[p] = 0;
            left--;
        }
    }
    if (left > 0) throw new Error(`${left} map pixels are still open holes after filling from the ground around them`);
    return hole.length;
}

/** `top` over `under`, both straight-alpha RGBA floats 0..1 (written into `under`). */
function over(under, i, r, g, b, a) {
    const ua = under[i + 3], oa = a + ua * (1 - a);
    if (oa <= 0) return;
    under[i] = (r * a + under[i] * ua * (1 - a)) / oa;
    under[i + 1] = (g * a + under[i + 1] * ua * (1 - a)) / oa;
    under[i + 2] = (b * a + under[i + 2] * ua * (1 - a)) / oa;
    under[i + 3] = oa;
}

// ------------------------------------------------------------------------------------------------------------ run
async function main() {
    const started = Date.now();
    const server = await startServer();
    const browser = await launchChromium();
    try {
        const context = await browser.newContext({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: SUPER });
        const page = await context.newPage();
        const log = watchPage(page);
        const query = `?x=${FRAME.x}&z=${FRAME.z}&half=${FRAME.half}` + (also.length ? `&also=${encodeURIComponent(also.join(','))}` : '');
        await page.goto(`${server.origin}/engine-tests/small-map/render.html${query}`, { waitUntil: 'load' });
        await page.waitForFunction(() => {
            const h = window.__smallMapRender;
            return h && (h.ready || h.failed);
        }, null, { timeout: 240_000, polling: 250 });
        const state = await page.evaluate(() => ({ failed: window.__smallMapRender.failed, info: window.__smallMapRender.info }));
        if (state.failed) throw new Error(`the render page failed: ${state.failed}`);
        await page.waitForFunction(() => !document.querySelector('.aw-cover'), null, { timeout: 10_000 });
        const shoot = () => page.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' });

        await page.evaluate(() => window.__smallMapRender.setBackground([0, 0, 0]));
        const onBlack = await shoot();
        await page.evaluate(() => window.__smallMapRender.setBackground([1, 1, 1]));
        const onWhite = await shoot();
        const radius = 1;
        await page.evaluate(({ spots, radius }) => window.__smallMapRender.markers(spots, radius), { spots: SPOTS.map(([, x, z]) => [x, z]), radius });
        const discs = await shoot();
        const errors = await page.evaluate(() => window.__smallMapRender.errors);
        await context.close();

        const raw = async (png) => sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const black = await raw(onBlack), white = await raw(onWhite), marks = await raw(discs);
        const W = black.info.width, H = black.info.height;
        if (W !== SIZE * SUPER || H !== SIZE * SUPER) throw new Error(`the pictures came out ${W} x ${H}, not ${SIZE * SUPER} a side`);

        // ---- where the world lands: each disc's middle against where the frame says it should be
        const found = blobs(marks.data, W, H);
        const check = SPOTS.map(([name, x, z]) => {
            const [u, v] = spotOf(x, z, W);
            let best = null;
            for (const b of found) {
                const d = Math.hypot(b.x - u, b.y - v);
                if (!best || d < best.d) best = { d, b };
            }
            return { name, world: [x, z], expected_px: [round(u / SUPER, 2), round(v / SUPER, 2)],
                found_px: best ? [round(best.b.x / SUPER, 2), round(best.b.y / SUPER, 2)] : null,
                error_px: best ? round(best.d / SUPER, 3) : null };
        });
        const worst = Math.max(...check.map((c) => c.error_px ?? Infinity));
        if (found.length !== SPOTS.length || !(worst < 1)) {
            throw new Error(`the spot check failed: ${found.length} discs found for ${SPOTS.length} spots, worst ${worst} px\n${JSON.stringify(check, null, 1)}`);
        }

        // ---- the island, see-through round its edge, at the final size
        const { rgba, backgrounds } = matte(black.data, white.data, W, H);
        const small = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
            .resize(SIZE, SIZE, { kernel: 'lanczos3' }).raw().toBuffer();
        const alpha = new Float32Array(SIZE * SIZE);
        for (let i = 0; i < SIZE * SIZE; i++) alpha[i] = small[i * 4 + 3] / 255;
        // the rim and the shade only on the sky round the coast (reaching 2 px under the coast's soft edge)
        const outside = grow(outsideOf(alpha, SIZE, SIZE), SIZE, SIZE, 2);
        const grown = grow(alpha, SIZE, SIZE, RIM.px);
        const shade = soften(grown, SIZE, SIZE, SHADOW.sigma);
        const filled = fillHoles(small, alpha, outside, SIZE);
        let holes = 0;
        for (let p = 0; p < SIZE * SIZE; p++) if (alpha[p] < 0.5 && outside[p] === 0) holes++;
        if (holes !== 0) throw new Error(`${holes} open holes left after filling ${filled} from the ground around them`);
        const layers = new Float32Array(SIZE * SIZE * 4);
        for (let p = 0; p < SIZE * SIZE; p++) {
            const i = p * 4;
            over(layers, i, 0, 0, 0, shade[p] * outside[p] * SHADOW.opacity);
            over(layers, i, RIM.ink[0] / 255, RIM.ink[1] / 255, RIM.ink[2] / 255, grown[p] * outside[p] * RIM.opacity);
            over(layers, i, small[i] / 255, small[i + 1] / 255, small[i + 2] / 255, small[i + 3] / 255);
        }
        const finished = Buffer.alloc(SIZE * SIZE * 4);
        for (let i = 0; i < finished.length; i++) finished[i] = Math.round(Math.max(0, Math.min(1, layers[i])) * 255);
        const webp = await sharp(finished, { raw: { width: SIZE, height: SIZE, channels: 4 } })
            .webp({ quality: 88, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer();

        // ---- what it was made from
        const from = {};
        for (const key of ['island', 'tower', 'mill', 'water', 'tree', 'square', 'houses', 'bakery', 'wayIn']) {
            const res = await fetch(`${server.origin}/morning-assets/${key}.glb`);
            if (!res.ok) throw new Error(`morning-assets/${key}.glb: ${res.status}`);
            from[key] = { served: `morning-assets/${key}.glb (tools/morning/world-assets.mjs)`, sha256: sha256(Buffer.from(await res.arrayBuffer())) };
        }
        for (const url of also) {
            const res = await fetch(`${server.origin}${url}`);
            if (!res.ok) throw new Error(`${url}: ${res.status}`);
            from[url] = { served: url, sha256: sha256(Buffer.from(await res.arrayBuffer())) };
        }
        const town = fs.readFileSync(path.join(ROOT, 'art/3d/greybox/haven-greybox.glb'));
        from['haven-greybox'] = { file: 'art/3d/greybox/haven-greybox.glb', sha256: sha256(town), drawn: 'tree.* and orchard.* only, as the morning scene' };

        fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, 'haven-map.webp'), webp);
        const record = {
            format: 'aetherwild.small-map/1',
            made_by: 'tools/small-map/render-island.mjs',
            picture: 'haven-map.webp',
            width: SIZE, height: SIZE,
            west, east, north, south,
            metres_per_px: (east - west) / SIZE,
            axes: 'world metres, glTF axes (layout.json frame): the picture\'s top is north (-z), its right is east (+x)',
            look: {
                what: 'the morning scene\'s models (morning-assets: island, tower, mill, water, tree, square, houses, bakery, wayIn) and the grey box\'s trees and orchard. Water is a plain blue with off-white foam; glow, beads, mist and spray are hidden. Interior holes are filled from the ground beside them.',
                ground: 'island.ground drawn without its COLOR_0 grass amounts as colour, rock shade from engine-tests/greybox/page/island-look.mjs, as the walking island draws them; no grass blades',
                stage: 'src/stage/stage.ts (WebGPU), src/world/sky at midday, high tier: sun, shadows, sky light, tone and grade',
                left_out: 'the sky\'s own drawings, the haze, the cloud shadows, the bloom',
                drawn: `${SIZE * SUPER} px a side on black and on white, see-through worked out from the two, shrunk to ${SIZE}`,
                rim: `${RIM.px} px of rgb(${RIM.ink}) at ${RIM.opacity}, round the coast only`,
                shadow: `blur ${SHADOW.sigma} px at ${SHADOW.opacity}, no offset, round the coast only`,
                open_holes_m2: round(holes * ((east - west) / SIZE) ** 2, 1),
                holes_filled_px: filled,
                backgrounds_after_tone: backgrounds
            },
            from,
            spot_check: { radius_m: radius, worst_error_px: worst, spots: check },
            renderer: state.info.renderer, device: state.info.deviceType,
            page_errors: [...errors, ...log.pageErrors, ...log.consoleErrors, ...log.failed]
        };
        fs.writeFileSync(path.join(OUT, 'haven-map.json'), JSON.stringify(record, null, 2) + '\n');

        if (previewDir) {
            fs.mkdirSync(previewDir, { recursive: true });
            fs.writeFileSync(path.join(previewDir, 'render-on-black.png'), onBlack);
            fs.writeFileSync(path.join(previewDir, 'render-on-white.png'), onWhite);
            fs.writeFileSync(path.join(previewDir, 'render-spots.png'), discs);
            await sharp(webp).flatten({ background: { r: SKY[0], g: SKY[1], b: SKY[2] } }).png().toFile(path.join(previewDir, 'haven-map-on-sky.png'));
        }
        console.log(JSON.stringify({
            wrote: [path.relative(ROOT, path.join(OUT, 'haven-map.webp')), path.relative(ROOT, path.join(OUT, 'haven-map.json'))],
            bytes: webp.length, spot_check_worst_px: worst, renderer: state.info.renderer,
            page_errors: record.page_errors.length, seconds: round((Date.now() - started) / 1000, 1)
        }, null, 1));
    } finally {
        await browser.close().catch(() => {});
        server.stop();
    }
}

main().catch((err) => {
    console.error(err instanceof Error ? err.stack : err);
    process.exitCode = 1;
});
