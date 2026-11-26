// Shared by the look-and-light scripts: reads a still (PNG, JPEG, anything ffmpeg reads) or one frame of a
// film as 8-bit sRGB values through ffmpeg, so no npm package is needed. Also the two brightness measures
// the studio uses, percentiles, region shapes and writing a picture back out.
//
// Made for the look-and-light skill on 2026-11-26 from the reading code of Riverheart's
// ~/ai-runs/riverheart/wed/visual-bar/work/gray.mjs (ffmpeg) and checks/build-4/light/measure.mjs (sharp).
// ffmpeg and ffprobe default to /opt/homebrew/bin; set FFMPEG / FFPROBE to use others.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FFMPEG = process.env.FFMPEG ?? '/opt/homebrew/bin/ffmpeg';
export const FFPROBE = process.env.FFPROBE ?? '/opt/homebrew/bin/ffprobe';

/** Width and height of the first video stream (a still counts as one). */
export function size(file) {
    const out = execFileSync(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim();
    const [W, H] = out.split(',').map(Number);
    if (!(W > 0 && H > 0)) throw new Error(`can't read the size of ${file}`);
    return [W, H];
}

/** The picture as { W, H, rgb } (rgb24, row by row). `at` = seconds into a film. Alpha is dropped, not blended. */
export function readRGB(file, { at } = {}) {
    const [W, H] = size(file);
    const args = ['-v', 'error'];
    if (at !== undefined && at !== null) args.push('-ss', String(at));
    args.push('-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-');
    const rgb = execFileSync(FFMPEG, args, { maxBuffer: W * H * 3 + 4096 });
    if (rgb.length !== W * H * 3) throw new Error(`${file}: got ${rgb.length} bytes, wanted ${W * H * 3}`);
    return { W, H, rgb };
}

/**
 * Writes rgb24 bytes as a picture; the extension picks the format (.png, .jpg). The bytes go through a
 * temporary file, not a pipe: from a pipe ffmpeg cut the frame into 64 KB packets ("Truncating packet").
 */
export function writeRGB(file, W, H, rgb) {
    const tmp = path.join(os.tmpdir(), `look-and-light-${process.pid}-${Date.now()}.rgb`);
    fs.writeFileSync(tmp, rgb);
    try {
        const args = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-video_size', `${W}x${H}`, '-i', tmp, '-frames:v', '1'];
        if (/\.jpe?g$/i.test(file)) args.push('-q:v', '2');
        args.push(file);
        execFileSync(FFMPEG, args);
    } finally {
        fs.rmSync(tmp, { force: true });
    }
}

/** "Gray": Rec. 709 luma of the sRGB values, 0..1 (what a picture editor's desaturate shows). */
export const grayOf = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** sRGB value 0..255 to linear light 0..1. */
export const linOf = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
const LIN = Float64Array.from({ length: 256 }, (_, v) => linOf(v));
/** Linear-light luminance, 0..1: what legibility contrast is worked out on. */
export const lumOf = (r, g, b) => 0.2126 * LIN[r] + 0.7152 * LIN[g] + 0.0722 * LIN[b];

/** Contrast of two linear luminances, the WCAG way: (lighter + 0.05) / (darker + 0.05). */
export const contrastOf = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** p in 0..1 of an ascending array, picked as Riverheart's tools pick it: s[min(n-1, floor(p*n))]. */
export const pick = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

/** Gray of every pixel, 0..1. */
export function grayPlane({ W, H, rgb }) {
    const g = new Float32Array(W * H);
    for (let p = 0, i = 0; p < g.length; p++, i += 3) g[p] = grayOf(rgb[i], rgb[i + 1], rgb[i + 2]);
    return g;
}

function hull(pts) {
    pts = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cross(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.reverse()) { while (up.length >= 2 && cross(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
}
const insidePoly = (poly, x, y) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
};

/**
 * A region from text: "x,y,w,h" (a box), "box:x,y,w,h", "disc:cx,cy,r" or "poly:x1,y1,x2,y2,..." (the convex
 * hull of the points). Returns { x0, y0, x1, y1, test(x, y) } clipped to the picture.
 */
export function parseShape(text, W, H) {
    let kind = 'box', rest = text;
    const m = /^(box|disc|poly):(.*)$/s.exec(text);
    if (m) { kind = m[1]; rest = m[2]; }
    const n = rest.split(',').map(Number);
    if (n.some((v) => !Number.isFinite(v))) throw new Error(`bad region "${text}"`);
    if (kind === 'box') {
        if (n.length !== 4) throw new Error(`a box needs x,y,w,h: "${text}"`);
        const [x, y, w, h] = n;
        return { x0: Math.max(0, x), y0: Math.max(0, y), x1: Math.min(W, x + w), y1: Math.min(H, y + h), test: () => true };
    }
    if (kind === 'disc') {
        if (n.length !== 3) throw new Error(`a disc needs cx,cy,r: "${text}"`);
        const [cx, cy, r] = n;
        return {
            x0: Math.max(0, Math.round(cx - r)), y0: Math.max(0, Math.round(cy - r)), x1: Math.min(W, Math.round(cx + r)), y1: Math.min(H, Math.round(cy + r)),
            test: (x, y) => Math.hypot(x - cx, y - cy) <= r
        };
    }
    const pts = [];
    for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
    if (pts.length < 3) throw new Error(`a poly needs three points or more: "${text}"`);
    const poly = hull(pts);
    return {
        x0: Math.max(0, Math.floor(Math.min(...poly.map((p) => p[0])))), x1: Math.min(W, Math.ceil(Math.max(...poly.map((p) => p[0])))),
        y0: Math.max(0, Math.floor(Math.min(...poly.map((p) => p[1])))), y1: Math.min(H, Math.ceil(Math.max(...poly.map((p) => p[1])))),
        test: (x, y) => insidePoly(poly, x + 0.5, y + 0.5)
    };
}

/** Calls fn(x, y, i) for each pixel of a shape, i = the pixel's index in the picture. */
export function eachPixel(shape, W, fn) {
    for (let y = shape.y0; y < shape.y1; y++) for (let x = shape.x0; x < shape.x1; x++) if (shape.test(x, y)) fn(x, y, y * W + x);
}

/** --name=value options and the rest, in order. A bare --name counts as true. */
export function parseArgs(argv) {
    const opt = {}, rest = [];
    for (const a of argv) {
        if (a.startsWith('--')) { const t = a.slice(2), i = t.indexOf('='); if (i < 0) opt[t] = true; else opt[t.slice(0, i)] = t.slice(i + 1); }
        else rest.push(a);
    }
    return { opt, rest };
}

export const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
